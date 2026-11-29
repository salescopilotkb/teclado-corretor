package com.corretorkeyboard.keyboard

import android.content.Intent
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.modules.core.DeviceEventManagerModule

/**
 * Ditado por voz no teclado (Android): a pessoa fala e o texto vai para o campo da
 * conversa. Usa o reconhecimento de voz do próprio Android (SpeechRecognizer), com
 * preferência pelo modo sem internet quando o idioma está baixado no celular. O
 * KEYCON não grava nem guarda o áudio.
 *
 * Fica ouvindo frase após frase até a pessoa tocar em Parar (ou ficar em silêncio
 * duas vezes seguidas). Eventos para o JS ("onDictation"):
 *   { type: "listening" } · { type: "partial", text } · { type: "final", text }
 *   · { type: "stopped" } · { type: "error", code }
 */
class VoiceTypingModule(ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {

    override fun getName() = "KeyconVoiceTyping"

    private var recognizer: SpeechRecognizer? = null
    /** A pessoa quer continuar ditando (false depois de Parar). */
    private var active = false
    private var language = "pt-BR"
    /** Silêncios seguidos: no segundo, o ditado para sozinho. */
    private var silences = 0

    @ReactMethod
    fun isAvailable(promise: Promise) {
        val context = CustomKeyboardService.instance ?: reactApplicationContext
        promise.resolve(SpeechRecognizer.isRecognitionAvailable(context))
    }

    @ReactMethod
    fun start(lang: String, promise: Promise) {
        UiThreadUtil.runOnUiThread {
            try {
                language = lang
                active = true
                silences = 0
                promise.resolve(true)
                decideOfflineThenListen()
            } catch (t: Throwable) {
                active = false
                promise.reject("E_DICTATION", t.message ?: "Não foi possível começar o ditado.", t)
            }
        }
    }

    /** Parar: entrega o que já foi dito e não começa outra frase. */
    @ReactMethod
    fun stop() {
        UiThreadUtil.runOnUiThread {
            active = false
            recognizer?.stopListening()
            emit("stopped")
        }
    }

    /** Exigidos pelo NativeEventEmitter do JS. */
    @ReactMethod
    fun addListener(eventName: String) = Unit

    @ReactMethod
    fun removeListeners(count: Int) = Unit

    /**
     * Usar o reconhecimento sem internet só quando o idioma escolhido está baixado no
     * celular. Antes era sempre "prefira sem internet": com só o português baixado
     * (o idioma do celular), o Google ignorava o idioma pedido e transcrevia tudo em
     * português — inglês e espanhol não funcionavam.
     */
    private var preferOffline = false

    private fun sameLanguage(tag: String): Boolean =
        java.util.Locale.forLanguageTag(tag).language == java.util.Locale.forLanguageTag(language).language

    private fun recognizerFor(context: android.content.Context): SpeechRecognizer =
        recognizer ?: SpeechRecognizer.createSpeechRecognizer(context).also {
            it.setRecognitionListener(listener)
            recognizer = it
        }

    private fun intentFor(context: android.content.Context, offline: Boolean) =
        Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            // O idioma escolhido no teclado (pt-BR, en-US, es-US), nas três formas que os
            // reconhecedores leem: alguns só respeitam a "preferência"
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, language)
            putExtra(RecognizerIntent.EXTRA_ONLY_RETURN_LANGUAGE_PREFERENCE, language)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, offline)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
            putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, context.packageName)
        }

    /** Confere se o idioma está baixado (Android 13+) e começa a ouvir. */
    private fun decideOfflineThenListen() {
        val context = CustomKeyboardService.instance ?: reactApplicationContext
        // Até o Android 12 não dá para perguntar: sem internet só no idioma do celular
        preferOffline = sameLanguage(java.util.Locale.getDefault().toLanguageTag())
        if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.TIRAMISU) {
            listenAgain()
            return
        }
        checkInstalledThenListen(context)
    }

    @androidx.annotation.RequiresApi(android.os.Build.VERSION_CODES.TIRAMISU)
    private fun checkInstalledThenListen(context: android.content.Context) {
        var decided = false
        val go = { offline: Boolean ->
            if (!decided) {
                decided = true
                preferOffline = offline
                listenAgain()
            }
        }
        try {
            recognizerFor(context).checkRecognitionSupport(
                intentFor(context, false),
                androidx.core.content.ContextCompat.getMainExecutor(context),
                object : android.speech.RecognitionSupportCallback {
                    override fun onSupportResult(support: android.speech.RecognitionSupport) {
                        UiThreadUtil.runOnUiThread { go(support.installedOnDeviceLanguages.any { sameLanguage(it) }) }
                    }

                    override fun onError(error: Int) {
                        UiThreadUtil.runOnUiThread { go(false) }
                    }
                },
            )
            // Alguns celulares não respondem: depois de um instante começa com internet
            android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({ go(false) }, 800)
        } catch (_: Throwable) {
            go(false)
        }
    }

    private fun listen() {
        val context = CustomKeyboardService.instance ?: reactApplicationContext
        recognizerFor(context).startListening(intentFor(context, preferOffline))
    }

    private val listener = object : RecognitionListener {
        override fun onReadyForSpeech(params: Bundle?) = emit("listening")
        override fun onBeginningOfSpeech() = Unit
        override fun onRmsChanged(rmsdB: Float) = Unit
        override fun onBufferReceived(buffer: ByteArray?) = Unit
        override fun onEndOfSpeech() = Unit
        override fun onEvent(eventType: Int, params: Bundle?) = Unit

        override fun onPartialResults(partialResults: Bundle?) {
            val text = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
            if (!text.isNullOrBlank()) emit("partial", text)
        }

        override fun onResults(results: Bundle?) {
            val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
            if (!text.isNullOrBlank()) {
                silences = 0
                emit("final", text)
            }
            // Próxima frase, até a pessoa tocar em Parar
            if (active) UiThreadUtil.runOnUiThread { listenAgain() }
        }

        override fun onError(error: Int) {
            val silence = error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT
            if (active && silence && ++silences < 2) {
                UiThreadUtil.runOnUiThread { listenAgain() }
                return
            }
            val wasActive = active
            active = false
            if (silence || !wasActive) emit("stopped") else emitError(error)
        }
    }

    private fun listenAgain() {
        if (!active) return
        try {
            listen()
        } catch (_: Throwable) {
            active = false
            emit("stopped")
        }
    }

    private fun emit(type: String, text: String? = null) {
        val map = Arguments.createMap().apply {
            putString("type", type)
            if (text != null) putString("text", text)
        }
        send(map)
    }

    private fun emitError(code: Int) {
        val map = Arguments.createMap().apply {
            putString("type", "error")
            putInt("code", code)
        }
        send(map)
    }

    private fun send(map: com.facebook.react.bridge.WritableMap) {
        try {
            if (!reactApplicationContext.hasActiveReactInstance()) return
            reactApplicationContext
                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("onDictation", map)
        } catch (_: Throwable) {
        }
    }

    override fun invalidate() {
        UiThreadUtil.runOnUiThread {
            recognizer?.destroy()
            recognizer = null
        }
        super.invalidate()
    }
}
