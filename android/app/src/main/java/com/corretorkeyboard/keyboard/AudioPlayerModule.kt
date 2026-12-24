package com.corretorkeyboard.keyboard

import android.media.AudioAttributes
import android.media.MediaPlayer
import android.net.Uri
import android.os.Handler
import android.os.Looper
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/**
 * AudioPlayerModule
 * ---------------------------------------------------------------------------
 * Toca os áudios dos atalhos (ouvir antes e depois de salvar), no app e no
 * teclado, exposto ao JS como `NativeModules.KeyconAudioPlayer`.
 *
 * play(uri) aceita o arquivo recém-gravado (file://, content:// ou caminho) e o
 * link do áudio já salvo na nuvem (https). A promessa termina quando o áudio
 * acaba (true) ou é parado/trocado por outro (false). Um áudio por vez.
 * pause, resume, seek(ms) e status são da barra de tempo.
 */
class AudioPlayerModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "KeyconAudioPlayer"

    private val main = Handler(Looper.getMainLooper())
    private var player: MediaPlayer? = null
    private var pending: Promise? = null

    /** O MediaPlayer só aceita andar e pausar depois de abrir o áudio: até lá, o pedido espera. */
    private var ready = false
    private var paused = false
    private var startAt = 0

    @ReactMethod
    fun play(uri: String, promise: Promise) {
        main.post {
            finish(false)
            try {
                val p = MediaPlayer()
                p.setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build()
                )
                if (uri.startsWith("/")) p.setDataSource(uri)
                else p.setDataSource(reactApplicationContext, Uri.parse(uri))
                p.setOnPreparedListener {
                    if (player === it) {
                        ready = true
                        if (startAt > 0) it.seekTo(startAt)
                        if (!paused) it.start()
                    }
                }
                p.setOnCompletionListener { finish(true) }
                p.setOnErrorListener { _, _, _ ->
                    fail("Não foi possível tocar o áudio.")
                    true
                }
                player = p
                pending = promise
                p.prepareAsync()
            } catch (t: Throwable) {
                release()
                promise.reject("E_PLAY", t.message ?: "Não foi possível tocar o áudio.", t)
            }
        }
    }

    @ReactMethod
    fun stop(promise: Promise) {
        main.post {
            finish(false)
            promise.resolve(true)
        }
    }

    @ReactMethod
    fun pause(promise: Promise) {
        main.post {
            paused = true
            if (ready) player?.pause()
            promise.resolve(true)
        }
    }

    @ReactMethod
    fun resume(promise: Promise) {
        main.post {
            paused = false
            if (ready) player?.start()
            promise.resolve(true)
        }
    }

    @ReactMethod
    fun seek(ms: Double, promise: Promise) {
        main.post {
            startAt = ms.toInt().coerceAtLeast(0)
            if (ready) player?.seekTo(startAt)
            promise.resolve(true)
        }
    }

    @ReactMethod
    fun status(promise: Promise) {
        main.post {
            val p = player
            if (p == null) {
                promise.resolve(null)
                return@post
            }
            promise.resolve(Arguments.createMap().apply {
                putDouble("position", (if (ready) p.currentPosition else startAt).toDouble())
                putDouble("duration", (if (ready) p.duration.coerceAtLeast(0) else 0).toDouble())
            })
        }
    }

    /** Acabou (true) ou foi parado (false): avisa o JS e solta o tocador. */
    private fun finish(ended: Boolean) {
        val p = pending
        pending = null
        release()
        p?.resolve(ended)
    }

    private fun fail(message: String) {
        val p = pending
        pending = null
        release()
        p?.reject("E_PLAY", message)
    }

    private fun release() {
        player?.let {
            try {
                if (it.isPlaying) it.stop()
            } catch (_: Throwable) {
            }
            it.release()
        }
        player = null
        ready = false
        paused = false
        startAt = 0
    }

    override fun invalidate() {
        main.post { finish(false) }
        super.invalidate()
    }
}
