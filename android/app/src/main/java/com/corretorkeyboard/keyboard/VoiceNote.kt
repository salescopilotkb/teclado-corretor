package com.corretorkeyboard.keyboard

import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.os.Build
import java.io.File
import java.io.OutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.random.Random

/**
 * VoiceNote — o áudio no formato que o WhatsApp trata como mensagem de voz.
 * ---------------------------------------------------------------------------
 * Em M4A ou MP3, o áudio chega como música, sem a velocidade 1x/1,5x/2x. Em OGG com
 * Opus, um canal (o formato do microfone do próprio WhatsApp), ele chega com ela.
 * Mesmo formato do iPhone: ver ios/Shared/KeyconVoiceNote.m.
 *
 * Usa os codecs do Android (Opus: Android 10 em diante) e monta as páginas do OGG aqui
 * (RFC 3533 e RFC 7845). Lê e grava aos poucos, sem guardar o áudio inteiro na memória.
 */
object VoiceNote {
    /** Opus trabalha sempre em 48 kHz; 20 ms por pacote, como o WhatsApp. */
    private const val RATE = 48_000
    private const val FRAMES = 960
    /** Boa também para música; 1 minuto dá menos de 0,5 MB. */
    private const val BIT_RATE = 64_000
    /** Quanto o codificador põe antes do som, quando ele não informa. */
    private const val DEFAULT_SKIP = 312
    private const val TIMEOUT_US = 5_000L
    /** Os codecs pararam de responder: desiste e o áudio original vai no lugar. */
    private const val STALL_MS = 8_000L

    /**
     * Converte `source` para `target`. false = não deu (o áudio original continua valendo).
     * Demora: chamar FORA da main thread.
     */
    fun convert(source: File, target: File): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false
        val tmp = File(target.parentFile, "${target.name}.${System.nanoTime()}.tmp")
        val done = try {
            tmp.outputStream().buffered().use { run(source, it) }
        } catch (_: Exception) {
            false
        }
        if (done && tmp.renameTo(target)) return true
        tmp.delete()
        return false
    }

    private fun run(source: File, out: OutputStream): Boolean {
        val extractor = MediaExtractor()
        var decoder: MediaCodec? = null
        var encoder: MediaCodec? = null
        try {
            extractor.setDataSource(source.absolutePath)
            val track = (0 until extractor.trackCount).firstOrNull {
                extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true
            } ?: return false
            extractor.selectTrack(track)
            val input = extractor.getTrackFormat(track)
            decoder = MediaCodec.createDecoderByType(input.getString(MediaFormat.KEY_MIME)!!)
            decoder.configure(input, null, null, 0)
            decoder.start()

            val opus = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_OPUS, RATE, 1).apply {
                setInteger(MediaFormat.KEY_BIT_RATE, BIT_RATE)
                setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, FRAMES * 2)
            }
            encoder = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_OPUS)
            encoder.configure(opus, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            encoder.start()
            return Work(extractor, decoder, encoder, OggWriter(out)).run()
        } finally {
            runCatching { decoder?.stop() }
            runCatching { decoder?.release() }
            runCatching { encoder?.stop() }
            runCatching { encoder?.release() }
            extractor.release()
        }
    }

    private class Work(
        private val extractor: MediaExtractor,
        private val decoder: MediaCodec,
        private val encoder: MediaCodec,
        private val ogg: OggWriter,
    ) {
        private val info = MediaCodec.BufferInfo()
        private var resampler: Resampler? = null
        private var channels = 1
        private var float = false
        /** Som em 48 kHz, um canal, esperando o codificador. */
        private val pcm = ShortQueue()
        private var fed = 0L
        private var skip = DEFAULT_SKIP
        private var headed = false
        private var written = 0L
        private var packets = 0L

        fun run(): Boolean {
            var inputDone = false
            var decoded = false
            var closing = false
            var last = System.currentTimeMillis()
            while (true) {
                var moved = false
                if (!inputDone) {
                    val i = decoder.dequeueInputBuffer(0)
                    if (i >= 0) {
                        val size = extractor.readSampleData(decoder.getInputBuffer(i)!!, 0)
                        if (size < 0) {
                            decoder.queueInputBuffer(i, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                            inputDone = true
                        } else {
                            decoder.queueInputBuffer(i, 0, size, extractor.sampleTime, 0)
                            extractor.advance()
                        }
                        moved = true
                    }
                }
                // Só decodifica mais quando o codificador já levou quase tudo: a memória não cresce
                if (!decoded && pcm.size < RATE) {
                    val o = decoder.dequeueOutputBuffer(info, if (pcm.size < FRAMES) TIMEOUT_US else 0)
                    if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                        if (!formatChanged(decoder.outputFormat)) return false
                        moved = true
                    } else if (o >= 0) {
                        if (info.size > 0) {
                            if (resampler == null && !formatChanged(decoder.outputFormat)) return false
                            take(decoder.getOutputBuffer(o)!!)
                        }
                        decoder.releaseOutputBuffer(o, false)
                        if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) {
                            resampler?.finish(pcm)
                            decoded = true
                        }
                        moved = true
                    }
                }
                while (!closing && (pcm.size >= FRAMES || decoded)) {
                    val i = encoder.dequeueInputBuffer(0)
                    if (i < 0) break
                    val buffer = encoder.getInputBuffer(i)!!.order(ByteOrder.nativeOrder())
                    buffer.clear()
                    val n = min(pcm.size, FRAMES)
                    val at = fed * 1_000_000 / RATE
                    // O último pacote é completado com silêncio, e mais um leva o que o codificador
                    // ainda segura; o fim de verdade vai marcado na última página
                    if (n > 0 || packets * FRAMES < fed + skip) {
                        repeat(n) { buffer.putShort(pcm.poll()) }
                        repeat(FRAMES - n) { buffer.putShort(0) }
                        encoder.queueInputBuffer(i, 0, FRAMES * 2, at, 0)
                        fed += n
                        packets++
                    } else {
                        encoder.queueInputBuffer(i, 0, 0, at, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                        closing = true
                    }
                    moved = true
                }
                while (true) {
                    val o = encoder.dequeueOutputBuffer(info, 0)
                    if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                        header(encoder.outputFormat.getByteBuffer("csd-0"))
                        moved = true
                        continue
                    }
                    if (o < 0) break
                    val data = encoder.getOutputBuffer(o)!!
                    data.position(info.offset).limit(info.offset + info.size)
                    if (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG != 0) {
                        header(data)
                    } else if (info.size > 0) {
                        header(null)
                        val packet = ByteArray(info.size).also { data.get(it) }
                        written += samplesIn(packet)
                        ogg.add(packet, written)
                    }
                    val end = info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0
                    encoder.releaseOutputBuffer(o, false)
                    moved = true
                    if (end) {
                        if (fed == 0L || written == 0L) return false
                        ogg.finish(min(written, fed + skip))
                        return true
                    }
                }
                val now = System.currentTimeMillis()
                if (moved) last = now else if (now - last > STALL_MS) return false
            }
        }

        /** Os primeiros pacotes do OGG: o que é o áudio e quanto pular no começo. */
        private fun header(config: ByteBuffer?) {
            if (headed) return
            headed = true
            // "OpusHead" pode vir dentro de um pacote maior do Android (AOPUSHDR)
            val bytes = config?.duplicate()?.let { b -> ByteArray(b.remaining()).also { b.get(it) } } ?: ByteArray(0)
            val at = String(bytes, Charsets.ISO_8859_1).indexOf("OpusHead")
            skip = if (at >= 0 && bytes.size >= at + 12) {
                (bytes[at + 10].toInt() and 0xff) or ((bytes[at + 11].toInt() and 0xff) shl 8)
            } else {
                DEFAULT_SKIP
            }
            ogg.add("OpusHead".toByteArray() + le(1, 1) + le(1, 1) + le(skip.toLong(), 2) + le(RATE.toLong(), 4) + le(0, 3), 0)
            ogg.flush()
            ogg.add("OpusTags".toByteArray() + le(6, 4) + "KEYCON".toByteArray() + le(0, 4), 0)
            ogg.flush()
        }

        private fun formatChanged(format: MediaFormat): Boolean {
            channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
            val encoding = if (format.containsKey(MediaFormat.KEY_PCM_ENCODING)) format.getInteger(MediaFormat.KEY_PCM_ENCODING)
            else AudioFormat.ENCODING_PCM_16BIT
            float = encoding == AudioFormat.ENCODING_PCM_FLOAT
            if (!float && encoding != AudioFormat.ENCODING_PCM_16BIT) return false
            val rate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)
            if (channels < 1 || rate < 1) return false
            // Alguns arquivos mudam de taxa no meio: o que já entrou termina na taxa antiga
            if (resampler?.rate != rate) {
                resampler?.finish(pcm)
                resampler = Resampler(rate)
            }
            return true
        }

        /** Junta os canais num só e passa para 48 kHz. */
        private fun take(data: ByteBuffer) {
            data.position(info.offset).limit(info.offset + info.size)
            data.order(ByteOrder.nativeOrder())
            val frames = info.size / (channels * if (float) 4 else 2)
            val mono = FloatArray(frames)
            for (f in 0 until frames) {
                var sum = 0f
                repeat(channels) { sum += if (float) data.float else data.short / 32768f }
                mono[f] = sum / channels
            }
            resampler!!.add(mono, pcm)
        }
    }

    /** Quantas amostras (de 48 kHz) há no pacote: está no 1º byte dele (RFC 6716, 3.1). */
    private fun samplesIn(packet: ByteArray): Int {
        val toc = packet[0].toInt() and 0xff
        val config = toc shr 3
        val frame = when {
            config < 12 -> intArrayOf(480, 960, 1920, 2880)[config and 3]
            config < 16 -> intArrayOf(480, 960)[config and 1]
            else -> intArrayOf(120, 240, 480, 960)[config and 3]
        }
        return frame * when (toc and 3) {
            0 -> 1
            1, 2 -> 2
            else -> if (packet.size > 1) packet[1].toInt() and 0x3f else 1
        }
    }

    private fun le(value: Long, bytes: Int) = ByteArray(bytes) { (value shr (8 * it)).toByte() }

    /** Troca a taxa para 48 kHz com um filtro sinc janelado (sem chiado nem perda de agudos). */
    private class Resampler(val rate: Int) {
        private val step = rate.toDouble() / RATE
        private val cutoff = min(1.0, 1 / step)
        private val half = max(16, (16 / cutoff).toInt())
        private val phases = 512
        private val table = FloatArray((phases + 1) * half * 2).also { t ->
            for (p in 0..phases) {
                val frac = p.toDouble() / phases
                var sum = 0.0
                for (k in 0 until half * 2) {
                    val x = k - half + 1 - frac
                    val window = if (abs(x) >= half) 0.0 else 0.5 + 0.5 * cos(PI * x / half)
                    val sinc = if (abs(x) < 1e-9) cutoff else sin(PI * x * cutoff) / (PI * x)
                    t[p * half * 2 + k] = (sinc * window).toFloat()
                    sum += sinc * window
                }
                for (k in 0 until half * 2) t[p * half * 2 + k] = (t[p * half * 2 + k] / sum).toFloat()
            }
        }
        /** Começa com silêncio, para a 1ª amostra cair no meio do filtro. */
        private var buffer = FloatArray(half - 1)
        private var position = (half - 1).toDouble()
        private var taken = 0L
        private var made = 0L

        fun add(samples: FloatArray, out: ShortQueue) {
            taken += samples.size
            if (rate == RATE) {
                samples.forEach { out.add(toShort(it)) }
                made += samples.size
                return
            }
            buffer += samples
            pull(out, Long.MAX_VALUE)
        }

        fun finish(out: ShortQueue) {
            if (rate == RATE) return
            buffer += FloatArray(half + 1)
            pull(out, taken * RATE / rate)
        }

        private fun pull(out: ShortQueue, limit: Long) {
            while (made < limit && position.toInt() + half < buffer.size) {
                val base = position.toInt()
                val row = ((position - base) * phases + 0.5).toInt() * half * 2
                var sum = 0f
                val from = base - half + 1
                for (k in 0 until half * 2) sum += buffer[from + k] * table[row + k]
                out.add(toShort(sum))
                made++
                position += step
            }
            val drop = position.toInt() - half + 1
            if (drop > 0) {
                buffer = buffer.copyOfRange(min(drop, buffer.size), buffer.size)
                position -= drop
            }
        }

        private fun toShort(v: Float) = (v * 32767f).coerceIn(-32768f, 32767f).toInt().toShort()
    }

    /** Fila de amostras que reaproveita o próprio espaço. */
    private class ShortQueue {
        private var data = ShortArray(RATE * 2)
        private var head = 0
        var size = 0
            private set

        fun add(v: Short) {
            if (size == data.size) {
                val bigger = ShortArray(data.size * 2)
                for (i in 0 until size) bigger[i] = data[(head + i) % data.size]
                data = bigger
                head = 0
            }
            data[(head + size) % data.size] = v
            size++
        }

        fun poll(): Short {
            val v = data[head]
            head = (head + 1) % data.size
            size--
            return v
        }
    }

    /** Escreve as páginas do OGG, com 1 segundo cada uma. */
    private class OggWriter(private val out: OutputStream) {
        private val serial = Random.nextInt()
        private var page = 0
        private val packets = ArrayList<ByteArray>()
        private var segments = 0
        private var granule = 0L

        fun add(packet: ByteArray, end: Long) {
            val n = packet.size / 255 + 1
            if (packets.isNotEmpty() && (packets.size >= 50 || segments + n > 255)) flush()
            packets += packet
            segments += n
            granule = end
        }

        fun finish(end: Long) {
            granule = end
            flush(last = true)
        }

        fun flush(last: Boolean = false) {
            val lacing = ByteArray(segments)
            var i = 0
            for (p in packets) {
                var left = p.size
                while (left >= 255) {
                    lacing[i++] = 255.toByte()
                    left -= 255
                }
                lacing[i++] = left.toByte()
            }
            val flags = (if (page == 0) 2 else 0) or (if (last) 4 else 0)
            var bytes = "OggS".toByteArray() + le(0, 1) + le(flags.toLong(), 1) + le(granule, 8) +
                le(serial.toLong(), 4) + le((page++).toLong(), 4) + le(0, 4) + le(segments.toLong(), 1) + lacing
            packets.forEach { bytes += it }
            le(crc(bytes).toLong(), 4).copyInto(bytes, 22)
            out.write(bytes)
            packets.clear()
            segments = 0
        }

        private fun crc(bytes: ByteArray): Int {
            var crc = 0
            for (b in bytes) crc = (crc shl 8) xor TABLE[((crc ushr 24) xor (b.toInt() and 0xff)) and 0xff]
            return crc
        }

        private companion object {
            val TABLE = IntArray(256) { i ->
                var r = i shl 24
                repeat(8) { r = if (r < 0) (r shl 1) xor 0x04c11db7 else r shl 1 }
                r
            }
        }
    }
}
