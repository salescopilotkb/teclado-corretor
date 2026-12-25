package com.corretorkeyboard.keyboard

import android.content.Context
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Handler
import android.os.HandlerThread
import androidx.annotation.OptIn
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.FrameDropEffect
import androidx.media3.effect.Presentation
import androidx.media3.transformer.AudioEncoderSettings
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt

/**
 * VideoFit — o vídeo grande numa versão que cabe na conversa.
 * ---------------------------------------------------------------------------
 * O vídeo do Locker pode ter qualquer tamanho. Para a conversa vai uma versão em MP4
 * (H.264 + AAC) de até 26 MB; o original do Locker continua como está. As contas de
 * resolução e qualidade são as mesmas do iPhone (ios/Shared/KeyconVideoEncoder.m): a
 * maior resolução em que a imagem ainda recebe bits bastantes para a duração do vídeo.
 *
 * Usa o codificador do próprio celular, pelo Media3 (a biblioteca de vídeo do Google).
 */
@OptIn(UnstableApi::class)
object VideoFit {
    /** 26 MB contados por baixo (de mil em mil): em qualquer conta, o arquivo não passa disso. */
    const val LIMIT_BYTES = 26_000_000L

    private const val MIN_VIDEO_BPS = 40_000.0
    private const val TINY_VIDEO_BPS = 160_000.0
    private const val MIN_AUDIO_BPS = 32_000.0
    private const val ATTEMPTS = 5
    private const val POLL_MS = 250L
    /** Sem andar por tanto tempo, o codificador travou: tenta de outro jeito. */
    private const val STALL_MS = 45_000L

    class CancelledException : Exception("Envio cancelado")

    private class Info(
        val seconds: Double,
        val width: Int,
        val height: Int,
        val fps: Double,
        val videoBps: Double,
        val hasAudio: Boolean,
    )

    private class Plan(val width: Int, val height: Int, val videoBps: Double, val audioBps: Double, val fps: Double) {
        val shortSide get() = min(width, height)
    }

    /**
     * Grava em `target` a versão de `source` que cabe no limite. false = o celular não
     * conseguiu converter este vídeo. Erro com mensagem pronta quando ele é longo demais.
     * Demora: chamar FORA da main thread.
     */
    fun fit(
        context: Context,
        source: File,
        target: File,
        isCancelled: () -> Boolean,
        onProgress: (Float) -> Unit,
    ): Boolean {
        val info = read(source) ?: return false
        if (totalBps(info) < MIN_VIDEO_BPS + (if (info.hasAudio) MIN_AUDIO_BPS else 0.0)) {
            throw MediaFiles.MediaException("Este vídeo é longo demais para enviar pelo teclado. Escolha um mais curto.")
        }
        val tmp = File(target.parentFile, "${target.name}.${System.nanoTime()}.tmp")
        var ceiling = Double.MAX_VALUE
        var maxShort = 1080
        // Taxa constante: na variável, o Android 12+ impõe uma qualidade mínima e o arquivo
        // passa do tamanho pedido (até 24% num Galaxy). Sem ela no celular, vai a variável
        var constant = true
        val startedAt = System.currentTimeMillis()
        try {
            repeat(ATTEMPTS) { attempt ->
                val plan = planFor(info, ceiling, maxShort)
                // Se precisar de outra passada, a barra segue de onde parou (nunca volta)
                val left = 0.15f.pow(attempt)
                val done = encode(context, source, tmp, plan, info, constant, isCancelled) { onProgress(1 - left + left * 0.85f * it) }
                if (isCancelled()) throw CancelledException()
                val size = tmp.length()
                android.util.Log.i(
                    "KeyconVideo",
                    "de ${source.length() / 1_000_000} MB (${info.width}x${info.height}, ${info.seconds.toInt()} s) para " +
                        "${size / 1_000_000.0} MB (${plan.width}x${plan.height}, ${plan.videoBps.toInt() / 1000} kbps), " +
                        "${(System.currentTimeMillis() - startedAt) / 1000} s, tentativa ${attempt + 1}: $done",
                )
                if (done && size in 1..LIMIT_BYTES && isWhole(tmp, info)) return tmp.renameTo(target)
                if (done && size > LIMIT_BYTES) {
                    // O codificador gastou mais do que o pedido: pede menos, na proporção
                    ceiling = plan.videoBps * 0.95 * LIMIT_BYTES / size
                } else if (constant) {
                    constant = false
                } else {
                    // Não deu nesta resolução: tenta uma menor
                    maxShort = when {
                        plan.shortSide > 720 -> 720
                        plan.shortSide > 480 -> 480
                        else -> 360
                    }
                }
            }
            return false
        } finally {
            tmp.delete()
        }
    }

    /**
     * 8% de folga: índice do MP4 e a variação do codificador. Acertar de primeira evita
     * converter o vídeo duas vezes.
     */
    private fun totalBps(info: Info) = LIMIT_BYTES * 8.0 * 0.92 / max(1.0, info.seconds)

    private fun planFor(info: Info, ceiling: Double, maxShort: Int): Plan {
        val total = totalBps(info)
        val audio = when {
            !info.hasAudio -> 0.0
            total >= 1_200_000 -> 128_000.0
            total >= 600_000 -> 96_000.0
            total >= 280_000 -> 64_000.0
            else -> MIN_AUDIO_BPS
        }
        var video = max(min(total - audio, ceiling), MIN_VIDEO_BPS)
        val tiny = video < TINY_VIDEO_BPS
        val fps = min(if (info.fps >= 1) info.fps else 30.0, if (tiny) 15.0 else 30.0)

        val short = min(info.width, info.height).toDouble()
        val ratio = max(info.width, info.height) / short
        var chosen = min(min(if (tiny) 240.0 else 360.0, maxShort.toDouble()), short)
        for (tier in listOf(1080, 720, 480)) {
            val side = min(tier.toDouble(), short)
            if (tier <= maxShort && video >= 0.055 * side * side * ratio * fps) {
                chosen = max(chosen, side)
                break
            }
        }
        // Mais que isso não melhora a imagem que o app da conversa entrega
        video = min(video, if (chosen > 720) 8_000_000.0 else if (chosen > 480) 5_000_000.0 else 2_500_000.0)
        // Nem gasta muito mais que o original (o HEVC precisa de mais bits quando vira H.264)
        if (info.videoBps > 0) video = min(video, max(info.videoBps * 1.6, MIN_VIDEO_BPS))

        val factor = chosen / short
        return Plan(even(info.width * factor), even(info.height * factor), video, audio, fps)
    }

    /** Lados pares (exigência do H.264). */
    private fun even(value: Double) = max(2, (value / 2).roundToInt() * 2)

    private fun encode(
        context: Context,
        source: File,
        output: File,
        plan: Plan,
        info: Info,
        constant: Boolean,
        isCancelled: () -> Boolean,
        onProgress: (Float) -> Unit,
    ): Boolean {
        output.delete()
        val thread = HandlerThread("keycon-video").apply { start() }
        val handler = Handler(thread.looper)
        val finished = CountDownLatch(1)
        var ok = false
        var transformer: Transformer? = null
        val holder = ProgressHolder()
        var percent = -1
        var movedAt = System.currentTimeMillis()

        try {
            handler.post {
                try {
                    val video = VideoEncoderSettings.Builder()
                        .setBitrate(plan.videoBps.toInt())
                        .setBitrateMode(
                            if (constant) MediaCodecInfo.EncoderCapabilities.BITRATE_MODE_CBR
                            else MediaCodecInfo.EncoderCapabilities.BITRATE_MODE_VBR,
                        )
                        .setiFrameIntervalSeconds(2f)
                        .build()
                    val encoders = DefaultEncoderFactory.Builder(context).setRequestedVideoEncoderSettings(video)
                    if (info.hasAudio) {
                        encoders.setRequestedAudioEncoderSettings(AudioEncoderSettings.Builder().setBitrate(plan.audioBps.toInt()).build())
                    }
                    val effects = mutableListOf<Effect>()
                    if (info.fps > plan.fps + 1) effects += FrameDropEffect.createDefaultFrameDropEffect(plan.fps.toFloat())
                    effects += Presentation.createForWidthAndHeight(plan.width, plan.height, Presentation.LAYOUT_SCALE_TO_FIT)

                    val item = EditedMediaItem.Builder(MediaItem.fromUri(Uri.fromFile(source)))
                        .setEffects(Effects(emptyList(), effects))
                        .build()
                    // HDR (iPhone e celulares novos) vira cor comum: o H.264 não leva HDR
                    val composition = Composition.Builder(EditedMediaItemSequence.Builder(item).build())
                        .setHdrMode(Composition.HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_OPEN_GL)
                        .build()
                    transformer = Transformer.Builder(context)
                        .setLooper(thread.looper)
                        .setVideoMimeType(MimeTypes.VIDEO_H264)
                        .setAudioMimeType(MimeTypes.AUDIO_AAC)
                        .setEncoderFactory(encoders.build())
                        .addListener(object : Transformer.Listener {
                            override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                                ok = true
                                finished.countDown()
                            }

                            override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
                                android.util.Log.w("KeyconVideo", "conversão ${plan.width}x${plan.height}: ${exportException.errorCodeName}", exportException)
                                finished.countDown()
                            }
                        })
                        .build()
                        .also { it.start(composition, output.absolutePath) }
                } catch (t: Throwable) {
                    android.util.Log.w("KeyconVideo", "a conversão não começou", t)
                    finished.countDown()
                }
            }
            while (!finished.await(POLL_MS, TimeUnit.MILLISECONDS)) {
                if (isCancelled() || System.currentTimeMillis() - movedAt > STALL_MS) {
                    val stopped = CountDownLatch(1)
                    handler.post {
                        runCatching { transformer?.cancel() }
                        stopped.countDown()
                    }
                    stopped.await(5, TimeUnit.SECONDS)
                    return false
                }
                handler.post {
                    val now = transformer ?: return@post
                    if (now.getProgress(holder) != Transformer.PROGRESS_STATE_AVAILABLE || holder.progress == percent) return@post
                    percent = holder.progress
                    movedAt = System.currentTimeMillis()
                    onProgress(percent / 100f)
                }
            }
            return ok
        } finally {
            thread.quitSafely()
        }
    }

    /** A versão nova tem a duração do original (não parou no meio)? */
    private fun isWhole(file: File, info: Info): Boolean {
        val result = read(file) ?: return false
        return abs(result.seconds - info.seconds) <= max(1.0, info.seconds * 0.03)
    }

    private fun read(file: File): Info? {
        val meta = MediaMetadataRetriever()
        val extractor = MediaExtractor()
        try {
            meta.setDataSource(file.absolutePath)
            fun number(key: Int) = meta.extractMetadata(key)?.toDoubleOrNull() ?: 0.0
            val seconds = number(MediaMetadataRetriever.METADATA_KEY_DURATION) / 1000
            val width = number(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH).toInt()
            val height = number(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT).toInt()
            if (seconds <= 0 || width <= 0 || height <= 0) return null
            val sideways = number(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION).toInt() % 180 != 0

            extractor.setDataSource(file.absolutePath)
            var fps = 0.0
            for (i in 0 until extractor.trackCount) {
                val format = extractor.getTrackFormat(i)
                if (format.getString(MediaFormat.KEY_MIME)?.startsWith("video/") != true) continue
                // Uns arquivos guardam o número inteiro, outros com vírgula
                if (format.containsKey(MediaFormat.KEY_FRAME_RATE)) {
                    fps = runCatching { format.getInteger(MediaFormat.KEY_FRAME_RATE).toDouble() }
                        .getOrElse { runCatching { format.getFloat(MediaFormat.KEY_FRAME_RATE).toDouble() }.getOrDefault(0.0) }
                }
                break
            }
            return Info(
                seconds = seconds,
                width = if (sideways) height else width,
                height = if (sideways) width else height,
                fps = fps,
                videoBps = file.length() * 8 / seconds,
                hasAudio = meta.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO) == "yes",
            )
        } catch (_: Exception) {
            return null
        } finally {
            runCatching { extractor.release() }
            runCatching { meta.release() }
        }
    }
}
