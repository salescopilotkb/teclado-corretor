package com.corretorkeyboard.keyboard

import android.net.Uri
import android.provider.OpenableColumns
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.io.InputStream
import java.io.RandomAccessFile
import java.util.UUID
import java.util.concurrent.Executors

/**
 * FileChunkModule
 * ---------------------------------------------------------------------------
 * Envio de arquivos grandes do Locker (app e teclado), exposto ao JS como
 * `NativeModules.KeyconFileChunk`. O JS manda o arquivo em partes (multipart do R2)
 * e, para não carregar um vídeo de vários GB inteiro na memória, pede aqui um pedaço
 * por vez: `chunk(uri, offset, length)` copia só aquele trecho para um arquivo
 * temporário no cache e devolve "file://...". Depois de enviado, `remove(path)`.
 * Aceita file:// e content:// (o que os seletores devolvem).
 */
class FileChunkModule(ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {

    override fun getName() = "KeyconFileChunk"

    @ReactMethod
    fun size(uri: String, promise: Promise) {
        worker.execute {
            try {
                promise.resolve(sizeOf(uri).toDouble())
            } catch (t: Throwable) {
                promise.reject("chunk_size", t.message ?: "Não foi possível ler o arquivo.", t)
            }
        }
    }

    @ReactMethod
    fun chunk(uri: String, offset: Double, length: Double, promise: Promise) {
        worker.execute {
            try {
                val dir = File(reactApplicationContext.cacheDir, DIR).apply { mkdirs() }
                val out = File(dir, "${UUID.randomUUID()}.part")
                val start = offset.toLong()
                var left = length.toLong()
                val buffer = ByteArray(256 * 1024)
                out.outputStream().use { target ->
                    if (uri.startsWith("file://") || uri.startsWith("/")) {
                        RandomAccessFile(pathOf(uri), "r").use { file ->
                            file.seek(start)
                            while (left > 0) {
                                val n = file.read(buffer, 0, minOf(buffer.size.toLong(), left).toInt())
                                if (n < 0) break
                                target.write(buffer, 0, n)
                                left -= n
                            }
                        }
                    } else {
                        val input = reactApplicationContext.contentResolver.openInputStream(Uri.parse(uri))
                            ?: throw IllegalStateException("Não foi possível ler o arquivo.")
                        input.use { stream ->
                            skipFully(stream, start)
                            while (left > 0) {
                                val n = stream.read(buffer, 0, minOf(buffer.size.toLong(), left).toInt())
                                if (n < 0) break
                                target.write(buffer, 0, n)
                                left -= n
                            }
                        }
                    }
                }
                promise.resolve("file://${out.absolutePath}")
            } catch (t: Throwable) {
                promise.reject("chunk_read", t.message ?: "Não foi possível ler o arquivo.", t)
            }
        }
    }

    @ReactMethod
    fun remove(path: String, promise: Promise) {
        try {
            val file = File(pathOf(path))
            // Só apaga os pedaços temporários (nunca o arquivo da pessoa)
            if (file.parentFile?.name == DIR) file.delete()
            promise.resolve(true)
        } catch (t: Throwable) {
            promise.resolve(false)
        }
    }

    private fun pathOf(uri: String) = Uri.decode(uri.removePrefix("file://"))

    private fun sizeOf(uri: String): Long {
        if (uri.startsWith("file://") || uri.startsWith("/")) return File(pathOf(uri)).length()
        val resolver = reactApplicationContext.contentResolver
        resolver.query(Uri.parse(uri), arrayOf(OpenableColumns.SIZE), null, null, null)?.use { c ->
            if (c.moveToFirst() && !c.isNull(0)) return c.getLong(0)
        }
        resolver.openFileDescriptor(Uri.parse(uri), "r")?.use { return it.statSize }
        return -1
    }

    private fun skipFully(stream: InputStream, count: Long) {
        var left = count
        while (left > 0) {
            val skipped = stream.skip(left)
            if (skipped <= 0) {
                if (stream.read() < 0) return
                left--
            } else {
                left -= skipped
            }
        }
    }

    companion object {
        private const val DIR = "upload-chunks"
        private val worker = Executors.newSingleThreadExecutor()
    }
}
