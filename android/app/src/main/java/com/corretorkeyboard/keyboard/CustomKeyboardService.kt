package com.corretorkeyboard.keyboard

import android.content.ClipDescription
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.content.ClipboardManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Outline
import android.graphics.Rect
import android.inputmethodservice.InputMethodService
import android.media.AudioManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.net.Uri
import android.text.TextUtils
import android.util.Log
import android.util.Size
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.ViewOutlineProvider
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InlineSuggestionsRequest
import android.view.inputmethod.InlineSuggestionsResponse
import android.view.inputmethod.InputMethodManager
import android.view.ContextThemeWrapper
import android.widget.Button
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.inline.InlinePresentationSpec
import androidx.annotation.RequiresApi
import androidx.autofill.inline.UiVersions
import androidx.autofill.inline.v1.InlineSuggestionUi
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.inputmethod.EditorInfoCompat
import androidx.core.view.inputmethod.InputConnectionCompat
import androidx.core.view.inputmethod.InputContentInfoCompat
import com.corretorkeyboard.R
import com.facebook.react.ReactApplication
import com.facebook.react.ReactInstanceManager
import com.facebook.react.ReactRootView
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.File
import java.lang.ref.WeakReference

/**
 * CustomKeyboardService
 * ---------------------------------------------------------------------------
 * Ponto de entrada do TECLADO no Android. O sistema cria esta classe quando o
 * usuário seleciona "KEYCON" e um campo de texto recebe foco em
 * QUALQUER app (ex.: WhatsApp).
 *
 * Arquitetura da ponte:
 *
 *   ┌──────────── WhatsApp (outro processo) ────────────┐
 *   │  EditText  ◄──── InputConnection (Binder IPC) ────┼──┐
 *   └───────────────────────────────────────────────────┘  │
 *                                                          │
 *   ┌──────────── Nosso processo ──────────────────────────┼──┐
 *   │ CustomKeyboardService (InputMethodService)  ─────────┘  │
 *   │    └─ onCreateInputView() → ReactRootView               │
 *   │          └─ JS: AppRegistry "CorretorKeyboard"          │
 *   │ KeyboardBridgeModule (NativeModule) ──► service.commit  │
 *   └─────────────────────────────────────────────────────────┘
 *
 * Reaproveitamos o MESMO ReactInstanceManager do MainApplication: o JS bundle
 * é carregado uma única vez e app + teclado compartilham MMKV/estado.
 *
 * NOTA (New Architecture / Bridgeless, RN ≥ 0.74 com newArchEnabled=true):
 * substitua ReactRootView por `reactHost.createSurface(this, MODULE_NAME, props)`
 * e use `surface.view`. O resto do ciclo de vida permanece igual.
 */
class CustomKeyboardService : InputMethodService() {

    companion object {
        /** Nome registrado via AppRegistry.registerComponent no index.js */
        const val MODULE_NAME = "CorretorKeyboard"

        /** Cantos de cima do teclado arredondados (combina com o cartão do menu). */
        private const val TOP_CORNER_DP = 20

        /** Altura total do teclado (toolbar + conteúdo + barra inferior) em pé. */
        private const val KEYBOARD_HEIGHT_DP = 350

        /**
         * Celular deitado: a tela tem ~360-410dp de altura, então os 350dp de em pé
         * cobririam quase tudo. Era metade da tela (~196dp): o menu e a barra de
         * sugestões comiam quase tudo e as teclas ficavam com ~10dp. Agora 60% da
         * tela (o JS usa o layout compacto: menu numa linha só), com piso e teto.
         */
        private const val LANDSCAPE_SCREEN_FRACTION = 0.6f
        private const val LANDSCAPE_MAX_FRACTION = 0.72f
        private const val MIN_LANDSCAPE_HEIGHT_DP = 210
        /** Tablet (menor lado de 600dp ou mais): teclas mais altas, proporcionais à tela. */
        private const val TABLET_EXTRA_DP = 60

        /**
         * Teclado expandido (CRM, Configurações, formulários) e o máximo da barrinha
         * de puxar: deixa uma faixa do app em cima, com o contato do cliente no
         * WhatsApp à vista (era 0.88; ficava atrás do teclado).
         */
        private const val EXPANDED_SCREEN_FRACTION = 0.85f
        /** Tamanho intermediário (Atalhos): metade da tela, nunca menor que o normal + 90 dp. */
        private const val TALL_SCREEN_FRACTION = 0.5f
        private const val TALL_EXTRA_DP = 90
        /** Esconder/mostrar o menu: a altura desliza neste tempo (o mesmo do JS, MenuToggle). */
        private const val HEIGHT_ANIMATION_MS = 320L
        /** Até esta diferença de altura (a do menu, com folga) o conteúdo fica encostado embaixo. */
        private const val ANCHOR_LIMIT_DP = 90f
        /** O menor teclado possível (só as letras, com o menu escondido e teclas pequenas). */
        private const val MIN_KEYBOARD_DP = 150f
        /** Tradução: o normal + a faixa da tradução (idiomas, texto e prévia), nada além. */
        private const val TRANSLATE_EXTRA_DP = 104

        /** Sugestões do preenchimento automático: altura do botão e largura mínima. */
        private const val AUTOFILL_CHIP_HEIGHT_DP = 34
        private const val AUTOFILL_CHIP_MIN_WIDTH_DP = 48

        /** Tamanhos do teclado pedidos pelo JS (KeyboardBridge.setHeightMode). */
        /** Tamanho das teclas (Configurações do teclado), gravado para abrir já no tamanho certo. */
        private const val PREFS_KEY_SIZE = "keycon_key_size"
        const val HEIGHT_NORMAL = 0
        const val HEIGHT_TALL = 1
        const val HEIGHT_EXPANDED = 2
        const val HEIGHT_TRANSLATE = 3

        /** Sem a tela do JS após esse tempo, o placeholder mostra o diagnóstico e os botões. */
        private const val LOAD_TIMEOUT_MS = 10_000L
        private const val TAG = "CustomKeyboardService"

        /**
         * Último erro JS reportado via KeyboardBridge.reportError. Fica no companion
         * porque o JS pode reportar antes de o serviço existir.
         */
        @Volatile
        var lastJsError: String? = null

        // Eventos emitidos ao JS
        const val EVENT_KEYBOARD_SHOW = "onKeyboardShow"
        const val EVENT_KEYBOARD_HIDE = "onKeyboardHide"
        const val EVENT_FOCUS_DEVICE_FIELD = "onFocusDeviceField"

        /**
         * Referência fraca para que o NativeModule encontre o serviço ativo
         * sem causar memory leak quando o sistema destruir o IME.
         */
        @Volatile
        private var instanceRef: WeakReference<CustomKeyboardService>? = null
        val instance: CustomKeyboardService? get() = instanceRef?.get()
    }

    private var rootContainer: KeyboardRootFrameLayout? = null
    private var reactRootView: ReactRootView? = null

    // Placeholder nativo exibido até a tela do JS aparecer
    private var loadingLayout: LinearLayout? = null
    private var loadingSubtitle: TextView? = null
    private var loadingProgress: ProgressBar? = null
    private var loadingActions: LinearLayout? = null

    /**
     * Tamanho pedido pelo JS (normal, intermediário ou tela grande). Volta ao
     * normal quando o teclado fecha; o JS pede de novo ao reabrir.
     */
    private var heightMode = HEIGHT_NORMAL

    /**
     * Altura exata pedida pelo JS, em dp (a barrinha de puxar das abas, a tradução
     * que cresce com o texto). 0 = a altura do heightMode. Fica sempre entre a do
     * teclado normal e a máxima (EXPANDED_SCREEN_FRACTION da tela).
     */
    private var customHeightDp = 0f

    // Sugestões do preenchimento automático (Android 11+): por cima da faixa do corretor
    private var autofillStrip: HorizontalScrollView? = null
    private var autofillRow: LinearLayout? = null
    /** Onde fica a faixa do corretor (px, informado pelo JS); null = teclado de letras fechado. */
    private var autofillArea: Rect? = null
    private var autofillColor: Int = Color.TRANSPARENT
    private var hasAutofillSuggestions = false
    /** Respostas chegam a cada letra: só a mais recente é desenhada. */
    private var autofillGeneration = 0

    /** O JS avisa (KeyboardBridge.notifyReady) quando a tela do teclado montou. */
    private var jsReady = false
    private val mainHandler = Handler(Looper.getMainLooper())
    private val loadTimeout = Runnable { showLoadProblem() }

    /** Pacote do app em foco (ex.: "com.whatsapp"). */
    var targetPackage: String? = null
        private set

    private val reactInstanceManager: ReactInstanceManager
        get() = (application as ReactApplication).reactNativeHost.reactInstanceManager

    /**
     * Container raiz do teclado com medição determinística de altura.
     * O Android InputMethodService injeta a view dentro de um container com WRAP_CONTENT.
     * Sem forçar MeasureSpec.EXACTLY no onMeasure, a ReactRootView (que ainda não tem filhos nativos
     * antes do JS carregar) colapsaria para 0 pixels de altura, tornando o teclado invisível.
     */
    private class KeyboardRootFrameLayout(
        context: android.content.Context,
        initialHeightPx: Int
    ) : FrameLayout(context) {
        /**
         * Recorta tudo (fundo, placeholder e React Native) com os cantos de cima curvos: atrás
         * deles aparece o fundo do app. O contorno passa da borda de baixo, que fica reta.
         */
        init {
            val corner = TOP_CORNER_DP * resources.displayMetrics.density
            outlineProvider = object : ViewOutlineProvider() {
                override fun getOutline(view: View, outline: Outline) {
                    outline.setRoundRect(0, 0, view.width, view.height + corner.toInt(), corner)
                }
            }
            clipToOutline = true
        }

        /** Pode mudar ao girar o celular; o filho (ReactRootView) acompanha via MATCH_PARENT. */
        var targetHeightPx: Int = initialHeightPx
            set(value) {
                if (field == value) return
                field = value
                applyHeight()
            }

        /**
         * Android 15+ (API 35/36): a janela do teclado vai até a borda da tela, por baixo
         * da barra de navegação (botões ou o traço dos gestos). O teclado fica acima dela:
         * a view ganha esse espaço embaixo (e dos lados, com o celular deitado).
         */
        private var insetBottomPx = 0

        fun setSystemInsets(left: Int, right: Int, bottom: Int) {
            if (insetBottomPx == bottom && paddingLeft == left && paddingRight == right) return
            insetBottomPx = bottom
            setPadding(left, 0, right, bottom)
            applyHeight()
        }

        private fun applyHeight() {
            val total = targetHeightPx + insetBottomPx
            minimumHeight = total
            layoutParams?.let { it.height = total; layoutParams = it }
            requestLayout()
        }

        override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
            val total = targetHeightPx + insetBottomPx
            val forcedHeightSpec = MeasureSpec.makeMeasureSpec(total, MeasureSpec.EXACTLY)
            super.onMeasure(widthMeasureSpec, forcedHeightSpec)
            setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), total)
        }
    }

    // -----------------------------------------------------------------------
    // Ciclo de vida do IME
    // -----------------------------------------------------------------------

    override fun onCreate() {
        super.onCreate()
        instanceRef = WeakReference(this)
        // Área de transferência: avisa o JS a cada cópia (a prévia aparece na faixa do corretor)
        try {
            clipboard.addPrimaryClipChangedListener(clipListener)
        } catch (_: Throwable) {}

        // Começa a carregar o JS já na criação do serviço, antes do primeiro campo pedir o teclado
        try {
            if (!reactInstanceManager.hasStartedCreatingInitialContext()) {
                reactInstanceManager.createReactContextInBackground()
            }
        } catch (t: Throwable) {
            Log.w(TAG, "Pré-carregamento do JS ignorado: ${t.message}")
        }
    }

    /**
     * Espaço embaixo do teclado (Android 15+), do tamanho certo em cada celular.
     *
     * Com 3 botões, a barra informada já é a que fica embaixo: usa ela como está.
     * Com gestos, o sistema desenha embaixo do teclado a faixa com "esconder teclado"
     * e "trocar teclado", que é mais alta que o traço dos gestos informado. Aí usa a
     * altura dessa faixa (a do próprio sistema, 48 dp no padrão).
     *
     * Antes era sempre o dobro do informado: certo com gestos (24 → 48), mas com
     * 3 botões virava 96 dp, um vão grande embaixo do teclado.
     *
     * Gestos: vale tanto o que o celular diz (navigation_mode) quanto uma barra
     * informada fina (menos de 40 dp é o traço dos gestos; botões têm 48). Não depende
     * de o celular dizer que desenha a faixa: várias marcas (Samsung...) não dizem e
     * desenham assim mesmo, e o teclado ficava com só o traço, a faixa cobrindo a última
     * fileira. Por fim, o ajuste da pessoa (Configurações do teclado), para mais ou menos.
     */
    private fun bottomBarSpace(reported: Int): Int {
        val density = resources.displayMetrics.density
        val extra = (bottomSpaceExtra() * density).toInt()
        if (reported <= 0) return maxOf(0, extra)
        val thinBar = reported < 40 * density
        val auto = if (gestureNavigation() || thinBar) {
            val frame = systemDimenPx("navigation_bar_frame_height")
                .takeIf { it > 0 } ?: (48 * density + 0.5f).toInt()
            maxOf(reported, frame)
        } else {
            reported
        }
        return maxOf(0, auto + extra)
    }

    /** A última barra informada pelo sistema (para refazer a conta quando o ajuste muda). */
    private var lastBars: IntArray? = null

    /** Ajuste do espaço de baixo (dp, Configurações do teclado): 0 = automático. */
    private var bottomSpaceExtraDp: Float = Float.NaN

    private fun bottomSpaceExtra(): Float {
        if (bottomSpaceExtraDp.isNaN()) {
            bottomSpaceExtraDp = getSharedPreferences(PREFS_KEY_SIZE, Context.MODE_PRIVATE).getFloat("bottomExtraDp", 0f)
        }
        return bottomSpaceExtraDp
    }

    /** Configurações do teclado → "Espaço embaixo do teclado". */
    fun setBottomSpaceExtra(dp: Float): Boolean {
        val value = dp.coerceIn(-48f, 64f)
        if (value == bottomSpaceExtra()) return true
        bottomSpaceExtraDp = value
        getSharedPreferences(PREFS_KEY_SIZE, Context.MODE_PRIVATE).edit().putFloat("bottomExtraDp", value).apply()
        lastBars?.let { (l, r, b) -> rootContainer?.setSystemInsets(l, r, bottomBarSpace(b)) }
        return true
    }

    /** Navegação por gestos (0 = 3 botões, 1 = 2 botões, 2 = gestos). */
    private fun gestureNavigation(): Boolean {
        val mode = try {
            android.provider.Settings.Secure.getInt(contentResolver, "navigation_mode", -1)
        } catch (_: Throwable) { -1 }
        if (mode >= 0) return mode == 2
        val id = android.content.res.Resources.getSystem()
            .getIdentifier("config_navBarInteractionMode", "integer", "android")
        return id != 0 && try { android.content.res.Resources.getSystem().getInteger(id) == 2 } catch (_: Throwable) { false }
    }

    private fun systemDimenPx(name: String): Int {
        val id = android.content.res.Resources.getSystem().getIdentifier(name, "dimen", "android")
        return if (id == 0) 0 else try {
            android.content.res.Resources.getSystem().getDimensionPixelSize(id)
        } catch (_: Throwable) { 0 }
    }

    /**
     * Força o sistema Android a SEMPRE exibir a visualização do teclado quando solicitado.
     */
    override fun onEvaluateInputViewShown(): Boolean = true

    /** Nunca usar modo "fullscreen" (landscape) — quebraria o layout RN. */
    override fun onEvaluateFullscreenMode(): Boolean = false

    /**
     * Chamado para criar ou obter a View do teclado.
     */
    override fun onCreateInputView(): View {
        // O sistema chama de novo ao girar a tela: reaproveita a view e só ajusta a altura
        rootContainer?.let { container ->
            (container.parent as? ViewGroup)?.removeView(container)
            container.targetHeightPx = keyboardHeightPx()
            return container
        }

        val themedContext = ContextThemeWrapper(this, R.style.AppTheme)
        val heightPx = keyboardHeightPx()

        val container = KeyboardRootFrameLayout(themedContext, heightPx).apply {
            layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, heightPx)
            minimumHeight = heightPx
            setBackgroundColor(Color.parseColor("#1A1D24"))
        }

        // Android 15+: o teclado fica acima da barra de navegação (antes, o sistema já fazia isso)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            ViewCompat.setOnApplyWindowInsetsListener(container) { view, insets ->
                val bars = insets.getInsets(WindowInsetsCompat.Type.navigationBars() or WindowInsetsCompat.Type.displayCutout())
                lastBars = intArrayOf(bars.left, bars.right, bars.bottom)
                (view as KeyboardRootFrameLayout).setSystemInsets(bars.left, bars.right, bottomBarSpace(bars.bottom))
                insets
            }
        }

        // 1) Placeholder nativo imediato: garante visualização visível mesmo durante cold-start do JS
        container.addView(buildLoadingLayout(themedContext))

        // 2) ReactRootView: sobrepõe o placeholder assim que renderizar o primeiro frame
        attachReactRootView(container)

        rootContainer = container
        return container
    }

    private fun buildLoadingLayout(context: android.content.Context): LinearLayout {
        val density = resources.displayMetrics.density
        val layout = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#1A1D24"))
            val pad = (16 * density).toInt()
            setPadding(pad, 0, pad, 0)
            layoutParams = FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
        }

        val titleView = TextView(context).apply {
            text = "KEYCON"
            setTextColor(Color.parseColor("#FFFFFF"))
            textSize = 15f
            typeface = android.graphics.Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
        }

        val subtitleView = TextView(context).apply {
            text = "Carregando catálogo e atalhos..."
            setTextColor(Color.parseColor("#8C93A1"))
            textSize = 12f
            gravity = Gravity.CENTER
            setPadding(0, (6 * density).toInt(), 0, (12 * density).toInt())
        }

        val progressBar = ProgressBar(context).apply {
            isIndeterminate = true
        }

        // Botões exibidos só quando o carregamento falha
        val actions = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            visibility = View.GONE
            addView(Button(context).apply {
                text = "Tentar novamente"
                setOnClickListener { reloadReactView() }
            })
            addView(Button(context).apply {
                text = "Trocar teclado"
                setOnClickListener { switchKeyboard() }
            })
        }

        layout.addView(titleView)
        layout.addView(subtitleView)
        layout.addView(progressBar)
        layout.addView(actions)

        loadingLayout = layout
        loadingSubtitle = subtitleView
        loadingProgress = progressBar
        loadingActions = actions
        return layout
    }

    /**
     * A janela muda de altura na hora, e o React Native só refaz o conteúdo um quadro depois.
     * Nesse quadro o conteúdo fica encostado embaixo: as teclas não saem do lugar (só a área
     * do menu aparece ou some). Com as alturas iguais, o deslocamento é zero. Só para o menu:
     * abrir uma tela grande (CRM, Agenda) muda muito mais a altura e continua pelo topo.
     */
    private fun anchorToBottom(rootView: ReactRootView) {
        val limit = ANCHOR_LIMIT_DP * resources.displayMetrics.density
        val align = {
            rootView.getChildAt(0)?.let { content ->
                val diff = (rootView.height - content.height).toFloat()
                val gap = if (content.height > 0 && rootView.height > 0 && kotlin.math.abs(diff) <= limit) diff else 0f
                if (content.translationY != gap) content.translationY = gap
            }
            Unit
        }
        rootView.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> align() }
        rootView.setOnHierarchyChangeListener(object : ViewGroup.OnHierarchyChangeListener {
            override fun onChildViewAdded(parent: View?, child: View?) {
                child?.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> align() }
            }

            override fun onChildViewRemoved(parent: View?, child: View?) = Unit
        })
    }

    private fun attachReactRootView(container: FrameLayout) {
        try {
            // ATENÇÃO: pegar o manager FORA do apply. Dentro dele, "reactInstanceManager"
            // seria a propriedade da própria ReactRootView (ainda nula), não a do serviço —
            // era isso que deixava o teclado preso em "Carregando...".
            val manager = this.reactInstanceManager
            val rootView = ReactRootView(container.context)
            rootView.startReactApplication(
                manager,
                MODULE_NAME,
                Bundle().apply { putString("platform", "android-ime") }
            )
            reactRootView = rootView
            anchorToBottom(rootView)
            container.addView(rootView, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        } catch (t: Throwable) {
            lastJsError = "Falha ao iniciar a view do teclado: ${t.message}"
            Log.e(TAG, "Falha ao inicializar ReactRootView do teclado", t)
        }
    }

    /**
     * O teclado ficou visível para um novo campo de texto.
     */
    override fun onStartInputView(info: EditorInfo?, restarting: Boolean) {
        super.onStartInputView(info, restarting)
        val newPackage = info?.packageName
        // Se mudou de app (outro pacote), volta ao tamanho normal
        if (targetPackage != null && newPackage != null && targetPackage != newPackage) {
            heightMode = HEIGHT_NORMAL
            customHeightDp = 0f
        }
        targetPackage = newPackage

        // Ajusta a altura do teclado à orientação atual. A JANELA do IME fica em
        // WRAP_CONTENT: nos Android recentes ela também desenha a barra de navegação
        // embaixo; travar a janela na altura do conteúdo fazia essa barra cobrir
        // (cortar) a parte de baixo do teclado.
        try {
            applyKeyboardHeight()
            window?.window?.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        } catch (_: Throwable) {}

        try {
            if (reactInstanceManager.lifecycleState != com.facebook.react.common.LifecycleState.RESUMED) {
                // Com o app aberto por trás, a tela dele continua sendo a atual (os menus dependem dela)
                reactInstanceManager.onHostResume(com.corretorkeyboard.MainActivity.front?.get())
            }
        } catch (t: Throwable) {
            Log.w(TAG, "onHostResume ignorado: ${t.message}")
        }

        // Se a tela do JS ainda não apareceu, mostra o diagnóstico após o tempo limite
        if (isKeyboardHealthy()) hidePlaceholderIfHealthy() else scheduleLoadTimeout()

        emitToJs(EVENT_KEYBOARD_SHOW, Arguments.createMap().apply {
            putString("targetPackage", targetPackage ?: "")
            putBoolean("restarting", restarting)
            putInt("inputType", info?.inputType ?: 0)
        })
    }

    override fun onFinishInputView(finishingInput: Boolean) {
        super.onFinishInputView(finishingInput)
        // Saiu do campo: as sugestões de preenchimento eram dele
        autofillGeneration++
        showAutofill(emptyList())
        // Ao reabrir, o teclado volta ao normal; o JS pede de novo o tamanho da tela aberta
        if (heightMode != HEIGHT_NORMAL || customHeightDp > 0f) {
            heightMode = HEIGHT_NORMAL
            customHeightDp = 0f
            applyKeyboardHeight()
        }
        try {
            emitToJs(EVENT_KEYBOARD_HIDE, Arguments.createMap())
        } catch (_: Throwable) {}
    }

    override fun onDestroy() {
        mainHandler.removeCallbacks(loadTimeout)
        try {
            clipboard.removePrimaryClipChangedListener(clipListener)
        } catch (_: Throwable) {}
        try {
            reactRootView?.unmountReactApplication()
        } catch (_: Throwable) {}
        reactRootView = null
        rootContainer = null
        autofillStrip = null
        autofillRow = null
        loadingLayout = null
        loadingSubtitle = null
        loadingProgress = null
        loadingActions = null
        if (instanceRef?.get() === this) instanceRef = null
        super.onDestroy()
    }

    // -----------------------------------------------------------------------
    // (B) INTERAÇÃO COM O CAMPO DE TEXTO — InputConnection
    // Todos os métodos abaixo DEVEM ser chamados na Main Thread.
    // -----------------------------------------------------------------------

    /**
     * Injeta texto no campo ativo do app em foco (WhatsApp).
     *
     * commitText(text, newCursorPosition = 1) → insere o texto na posição do
     * cursor (substituindo seleção, se houver) e posiciona o cursor ao final.
     * beginBatchEdit/endBatchEdit agrupam a operação, evitando que o app
     * receba vários callbacks intermediários (flicker / autocorreção).
     */
    fun commitText(text: String): Boolean {
        val ic = currentInputConnection ?: return false
        ic.beginBatchEdit()
        val ok = ic.commitText(text, 1)
        ic.endBatchEdit()
        return ok
    }

    /** Backspace: apaga a seleção, ou 1 caractere antes do cursor. */
    /** Tamanho (em chars) do último caractere visível do texto. */
    private fun lastGraphemeLength(text: String): Int {
        val it = android.icu.text.BreakIterator.getCharacterInstance()
        it.setText(text)
        val start = it.preceding(text.length)
        return if (start == android.icu.text.BreakIterator.DONE) 1 else (text.length - start).coerceAtLeast(1)
    }

    fun deleteBackward(): Boolean {
        val ic = currentInputConnection ?: return false
        val selected = ic.getSelectedText(0)
        if (!TextUtils.isEmpty(selected)) return ic.commitText("", 1)

        // Retorna false quando não há nada antes do cursor: o JS usa isso para
        // parar a repetição do ⌫ (antes ela seguia "apagando" para sempre).
        val before = ic.getTextBeforeCursor(32, 0)
        if (before != null && before.isEmpty()) return false

        // Apaga o último "caractere visível" inteiro: emojis compostos (❤️, 👍🏽,
        // bandeiras, 👨‍💼) têm vários códigos e não podem ficar pela metade
        val count = if (before.isNullOrEmpty()) 1 else lastGraphemeLength(before.toString())
        return ic.deleteSurroundingText(count, 0)
    }

    /**
     * Texto antes do cursor (até 200 caracteres) e o tipo do campo. O teclado
     * usa isso para a maiúscula automática e as sugestões de palavras.
     */
    fun inputContext(): com.facebook.react.bridge.WritableMap {
        val map = Arguments.createMap()
        val ic = currentInputConnection
        map.putString("before", ic?.getTextBeforeCursor(200, 0)?.toString() ?: "")
        // Cursor no meio de uma palavra: a correção troca a palavra inteira (antes + depois)
        map.putString("after", ic?.getTextAfterCursor(60, 0)?.toString() ?: "")
        map.putInt("inputType", currentInputEditorInfo?.inputType ?: 0)
        return map
    }

    /** Troca os `count` caracteres antes do cursor por `text` numa só edição (sugestões). */
    fun replaceTextBeforeCursor(count: Int, text: String): Boolean {
        val ic = currentInputConnection ?: return false
        ic.beginBatchEdit()
        if (count > 0) ic.deleteSurroundingText(count, 0)
        val ok = ic.commitText(text, 1)
        ic.endBatchEdit()
        return ok
    }

    /**
     * Espaço arrastado: anda com o cursor `offset` caracteres (negativo = esquerda),
     * sem parar no meio de um emoji. Sem o texto do campo, usa as setas do teclado.
     */
    fun moveCursor(offset: Int): Boolean {
        val ic = currentInputConnection ?: return false
        if (offset == 0) return true
        // Sem campo de texto em foco, nada anda (as setas mexeriam na tela do celular)
        if (!hasTextField()) return false
        val et = ic.getExtractedText(android.view.inputmethod.ExtractedTextRequest(), 0)
        val text = et?.text
        if (et != null && text != null && et.selectionEnd >= 0) {
            var pos = et.selectionEnd.coerceIn(0, text.length)
            repeat(kotlin.math.abs(offset)) {
                if (offset < 0 && pos > 0) {
                    pos -= if (pos > 1 && Character.isLowSurrogate(text[pos - 1]) && Character.isHighSurrogate(text[pos - 2])) 2 else 1
                } else if (offset > 0 && pos < text.length) {
                    pos += if (pos + 1 < text.length && Character.isHighSurrogate(text[pos])) 2 else 1
                }
            }
            val abs = et.startOffset + pos
            return ic.setSelection(abs, abs)
        }
        val code = if (offset < 0) android.view.KeyEvent.KEYCODE_DPAD_LEFT else android.view.KeyEvent.KEYCODE_DPAD_RIGHT
        return arrowsInsideText(code, offset < 0, kotlin.math.abs(offset))
    }

    /** Há um campo de texto de verdade em foco (não um botão ou uma tela sem campo). */
    private fun hasTextField(): Boolean {
        val info = currentInputEditorInfo ?: return false
        return (info.inputType and android.text.InputType.TYPE_MASK_CLASS) != android.text.InputType.TYPE_NULL
    }

    /**
     * Manda as setas uma a uma, mas só enquanto há texto naquela direção. No começo
     * (ou no fim) do texto a seta "sobraria", e o Android passaria o foco para outro
     * botão da tela — o cursor sairia da mensagem. Os pedidos ao campo seguem na
     * mesma fila das setas, então cada conferência já vê o cursor depois da anterior.
     */
    private fun arrowsInsideText(code: Int, backward: Boolean, times: Int): Boolean {
        val ic = currentInputConnection ?: return false
        var moved = false
        repeat(times) {
            val near = if (backward) ic.getTextBeforeCursor(1, 0) else ic.getTextAfterCursor(1, 0)
            if (near.isNullOrEmpty()) return moved
            sendDownUpKeyEvents(code)
            moved = true
        }
        return moved
    }

    /**
     * Espaço arrastado para cima/baixo: sobe ou desce `lines` linhas (negativo = sobe)
     * com as setas do sistema, que seguem as linhas como aparecem no campo (inclusive
     * as quebradas pela largura) e mantêm a coluna.
     */
    fun moveCursorLines(lines: Int): Boolean {
        currentInputConnection ?: return false
        if (lines == 0) return true
        if (!hasTextField()) return false
        // Na 1ª linha a seta para cima leva o cursor ao começo; já no começo, ela
        // sairia do campo — por isso só vai enquanto há texto naquela direção.
        val code = if (lines < 0) android.view.KeyEvent.KEYCODE_DPAD_UP else android.view.KeyEvent.KEYCODE_DPAD_DOWN
        return arrowsInsideText(code, lines < 0, kotlin.math.abs(lines))
    }

    /** O cursor mudou (digitação, toque no texto, colar...): o JS confere o contexto. */
    override fun onUpdateSelection(
        oldSelStart: Int, oldSelEnd: Int,
        newSelStart: Int, newSelEnd: Int,
        candidatesStart: Int, candidatesEnd: Int,
    ) {
        super.onUpdateSelection(oldSelStart, oldSelEnd, newSelStart, newSelEnd, candidatesStart, candidatesEnd)
        val params = Arguments.createMap()
        params.putInt("start", newSelStart)
        params.putInt("end", newSelEnd)
        emitToJs("onSelectionChange", params)
    }

    // -----------------------------------------------------------------------
    // Preenchimento automático (e-mails, endereços, senhas salvas) — Android 11+
    // -----------------------------------------------------------------------

    /**
     * Pede ao Android as sugestões do preenchimento automático para mostrar na
     * faixa do teclado, como o Gboard. Sem isso, o Android mostra uma caixinha
     * flutuante por cima do site ou do app.
     */
    @RequiresApi(Build.VERSION_CODES.R)
    override fun onCreateInlineSuggestionsRequest(uiExtras: Bundle): InlineSuggestionsRequest? {
        val metrics = resources.displayMetrics
        val heightPx = (AUTOFILL_CHIP_HEIGHT_DP * metrics.density).toInt()
        val styles = UiVersions.newStylesBuilder()
            .addStyle(InlineSuggestionUi.newStyleBuilder().build())
            .build()
        val spec = InlinePresentationSpec.Builder(
            Size((AUTOFILL_CHIP_MIN_WIDTH_DP * metrics.density).toInt(), heightPx),
            Size((metrics.widthPixels * 0.8f).toInt(), heightPx),
        ).setStyle(styles).build()
        return InlineSuggestionsRequest.Builder(listOf(spec)).build()
    }

    @RequiresApi(Build.VERSION_CODES.R)
    override fun onInlineSuggestionsResponse(response: InlineSuggestionsResponse): Boolean {
        val generation = ++autofillGeneration
        val suggestions = response.inlineSuggestions
        val context = rootContainer?.context ?: return false
        if (suggestions.isEmpty()) {
            showAutofill(emptyList())
            return true
        }
        val size = Size(ViewGroup.LayoutParams.WRAP_CONTENT, (AUTOFILL_CHIP_HEIGHT_DP * resources.displayMetrics.density).toInt())
        val views = arrayOfNulls<View>(suggestions.size)
        var pending = suggestions.size
        val done = {
            pending--
            if (pending == 0 && generation == autofillGeneration) showAutofill(views.filterNotNull())
        }
        suggestions.forEachIndexed { i, suggestion ->
            try {
                suggestion.inflate(context, size, mainExecutor) { view ->
                    views[i] = view
                    done()
                }
            } catch (t: Throwable) {
                Log.w(TAG, "Sugestão de preenchimento ignorada: ${t.message}")
                done()
            }
        }
        return true
    }

    /** O JS informa onde fica a faixa do corretor (ou null quando o teclado de letras sai da tela). */
    fun setAutofillArea(area: Rect?, color: Int) {
        autofillArea = area
        autofillColor = color
        updateAutofillStrip()
    }

    private fun showAutofill(views: List<View>) {
        hasAutofillSuggestions = views.isNotEmpty()
        val row = if (hasAutofillSuggestions) ensureAutofillStrip() else autofillRow
        row?.removeAllViews()
        val gap = (6 * resources.displayMetrics.density).toInt()
        views.forEach { view ->
            row?.addView(view, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                marginEnd = gap
                gravity = Gravity.CENTER_VERTICAL
            })
        }
        updateAutofillStrip()
    }

    private fun ensureAutofillStrip(): LinearLayout? {
        autofillRow?.let { return it }
        val container = rootContainer ?: return null
        val padding = (6 * resources.displayMetrics.density).toInt()
        val row = LinearLayout(container.context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(padding, 0, padding, 0)
        }
        val strip = HorizontalScrollView(container.context).apply {
            isHorizontalScrollBarEnabled = false
            visibility = View.GONE
            addView(row, FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.MATCH_PARENT))
        }
        container.addView(strip, FrameLayout.LayoutParams(0, 0))
        autofillStrip = strip
        autofillRow = row
        return row
    }

    /** Mostra a faixa só com sugestões e com o teclado de letras na tela, bem em cima da faixa do corretor. */
    private fun updateAutofillStrip() {
        val strip = autofillStrip ?: return
        val area = autofillArea
        if (area == null || !hasAutofillSuggestions) {
            strip.visibility = View.GONE
            return
        }
        strip.layoutParams = FrameLayout.LayoutParams(area.width(), area.height()).apply {
            leftMargin = area.left
            topMargin = area.top
        }
        strip.setBackgroundColor(autofillColor)
        strip.visibility = View.VISIBLE
        strip.bringToFront()
    }

    /**
     * A pessoa tocou no campo de texto do app (ex.: a mensagem do WhatsApp) com o
     * teclado aberto: o JS volta para o teclado de letras, em qualquer tela.
     */
    override fun onViewClicked(focusChanged: Boolean) {
        super.onViewClicked(focusChanged)
        if (isInputViewShown) emitToJs(EVENT_FOCUS_DEVICE_FIELD, Arguments.createMap())
    }

    /**
     * O JS tem para onde voltar (subtela, busca, pasta, seção, tradução): o
     * "voltar" do celular (botão ou gesto) volta uma tela no teclado em vez de
     * fechá-lo. Avisado pelo JS (KeyboardBridge.setBackEnabled).
     */
    @Volatile
    var jsHandlesBack = false

    override fun onKeyDown(keyCode: Int, event: KeyEvent): Boolean {
        if (keyCode == KeyEvent.KEYCODE_BACK && jsHandlesBack && isInputViewShown) {
            event.startTracking()
            return true
        }
        return super.onKeyDown(keyCode, event)
    }

    override fun onKeyUp(keyCode: Int, event: KeyEvent): Boolean {
        if (keyCode == KeyEvent.KEYCODE_BACK && jsHandlesBack && isInputViewShown && event.isTracking && !event.isCanceled) {
            emitToJs("onBackPressed", Arguments.createMap())
            return true
        }
        return super.onKeyUp(keyCode, event)
    }

    /**
     * Enter: se o campo define uma IME action (Send/Search/Go) dispara-a;
     * caso contrário (WhatsApp multiline) envia KEYCODE_ENTER → nova linha.
     */
    fun sendEnter(): Boolean {
        val ic = currentInputConnection ?: return false
        val ei = currentInputEditorInfo
        val action = (ei?.imeOptions ?: 0) and EditorInfo.IME_MASK_ACTION
        val noEnterAction = ((ei?.imeOptions ?: 0) and EditorInfo.IME_FLAG_NO_ENTER_ACTION) != 0

        return if (!noEnterAction &&
            action != EditorInfo.IME_ACTION_NONE &&
            action != EditorInfo.IME_ACTION_UNSPECIFIED
        ) {
            ic.performEditorAction(action)
        } else {
            sendDownUpKeyEvents(KeyEvent.KEYCODE_ENTER)
            true
        }
    }

    /**
     * Formatos de arquivo que o campo em foco aceita receber do teclado
     * (ex.: WhatsApp → image/gif, image/png...). Vazio = o campo só aceita texto.
     */
    fun acceptedContentMimeTypes(): Array<String> =
        currentInputEditorInfo?.let { EditorInfoCompat.getContentMimeTypes(it) } ?: emptyArray()

    /**
     * Entrega uma imagem já baixada direto na conversa — o mesmo recurso que o
     * Gboard usa para GIFs e figurinhas (commitContent). O app de destino recebe
     * permissão temporária de leitura do arquivo.
     */
    fun commitImage(media: MediaFiles.Downloaded, description: String, linkUrl: String?): Boolean {
        val ic = currentInputConnection ?: return false
        val editorInfo = currentInputEditorInfo ?: return false
        val uri = MediaFiles.uriFor(this, media.file)
        val info = InputContentInfoCompat(
            uri,
            ClipDescription(description, arrayOf(media.mimeType)),
            linkUrl?.let { Uri.parse(it) }
        )
        // No Android 7.0 (API 24) a permissão precisa ser concedida manualmente
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N_MR1) {
            grantUriPermission(editorInfo.packageName, uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        return InputConnectionCompat.commitContent(
            ic, editorInfo, info, InputConnectionCompat.INPUT_CONTENT_GRANT_READ_URI_PERMISSION, null
        )
    }

    /**
     * Tecla 🌐: volta ao teclado anterior (Gboard etc.) para digitação livre.
     * API 28+ possui switchToPreviousInputMethod(); abaixo disso, abre o picker.
     */
    fun switchKeyboard() {
        try {
            val switched = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                switchToPreviousInputMethod()
            } else false

            if (!switched) {
                val imm = getSystemService(INPUT_METHOD_SERVICE) as? InputMethodManager
                imm?.showInputMethodPicker()
            }
        } catch (t: Throwable) {
            Log.w(TAG, "Não foi possível alternar método de entrada: ${t.message}")
        }
    }

    // -----------------------------------------------------------------------
    // Diagnóstico de carregamento
    // -----------------------------------------------------------------------

    /** Chamado pelo KeyboardBridgeModule quando a tela do JS montou. */
    fun markJsReady() {
        jsReady = true
        // As views nativas chegam logo depois do useEffect do JS
        mainHandler.postDelayed({ hidePlaceholderIfHealthy() }, 300)
    }

    /** Esconde o placeholder (que pode ter ido para a frente ao mostrar o diagnóstico). */
    private fun hidePlaceholderIfHealthy() {
        if (isKeyboardHealthy()) {
            mainHandler.removeCallbacks(loadTimeout)
            loadingLayout?.visibility = View.GONE
        }
    }

    /** O JS montou a tela e a ReactRootView já tem views nativas desenhadas. */
    private fun isKeyboardHealthy(): Boolean = jsReady && (reactRootView?.childCount ?: 0) > 0

    private fun scheduleLoadTimeout() {
        mainHandler.removeCallbacks(loadTimeout)
        mainHandler.postDelayed(loadTimeout, LOAD_TIMEOUT_MS)
    }

    /** Troca o "Carregando..." por uma mensagem com o ponto onde parou e os botões de ação. */
    private fun showLoadProblem() {
        if (isKeyboardHealthy()) return
        val ctx = try { reactInstanceManager.currentReactContext } catch (_: Throwable) { null }
        val details = buildString {
            append("JS: ").append(if (ctx != null) "carregado" else "não carregado")
            append(" • tela: ").append(if (jsReady) "montada" else "não montada")
            append(" • views: ").append(reactRootView?.childCount ?: -1)
            append(" • estado: ").append(try { reactInstanceManager.lifecycleState } catch (_: Throwable) { "?" })
            lastJsError?.let { append("\nErro: ").append(it.take(300)) }
        }
        Log.e(TAG, "Teclado não carregou: $details")

        loadingSubtitle?.text = "Não foi possível carregar o teclado.\n$details"
        loadingProgress?.visibility = View.GONE
        loadingActions?.visibility = View.VISIBLE
        // A ReactRootView vazia fica por cima e capturaria os toques nos botões
        loadingLayout?.bringToFront()
    }

    /** Botão "Tentar novamente": recria a ReactRootView (e o contexto JS, se ele nunca subiu). */
    private fun reloadReactView() {
        val container = rootContainer ?: return
        reactRootView?.let { old ->
            try { old.unmountReactApplication() } catch (_: Throwable) {}
            container.removeView(old)
        }
        reactRootView = null
        jsReady = false
        lastJsError = null

        loadingLayout?.visibility = View.VISIBLE
        loadingSubtitle?.text = "Carregando catálogo e atalhos..."
        loadingProgress?.visibility = View.VISIBLE
        loadingActions?.visibility = View.GONE

        try {
            if (reactInstanceManager.currentReactContext == null &&
                reactInstanceManager.hasStartedCreatingInitialContext()
            ) {
                reactInstanceManager.recreateReactContextInBackground()
            }
        } catch (t: Throwable) {
            Log.w(TAG, "Recriação do contexto JS ignorada: ${t.message}")
        }

        attachReactRootView(container)
        scheduleLoadTimeout()
    }

    // -----------------------------------------------------------------------
    // Helpers
    // -----------------------------------------------------------------------

    /**
     * Expande o teclado para quase a tela toda (ou volta ao normal). O app de
     * baixo continua com o campo de texto em foco: o que o JS inserir vai
     * direto para a conversa.
     */
    /**
     * Vibração curta de "pegou o item" (segurar um botão do menu para arrastar).
     * Segue a vibração ao toque do Android e não precisa de permissão.
     */
    /** dp a mais (ou a menos) no teclado de letras; NaN = ainda não leu do aparelho. */
    private var keySizeExtraDp: Float = Float.NaN

    private fun keySizeExtra(): Float {
        if (keySizeExtraDp.isNaN()) {
            keySizeExtraDp = getSharedPreferences(PREFS_KEY_SIZE, Context.MODE_PRIVATE).getFloat("extraDp", 0f)
        }
        return keySizeExtraDp
    }

    /** Tamanho das teclas: o teclado de letras cresce (ou diminui) junto. */
    fun setKeySizeExtra(dp: Float): Boolean {
        val value = dp.coerceIn(-80f, 200f)
        if (value == keySizeExtra()) return true
        keySizeExtraDp = value
        getSharedPreferences(PREFS_KEY_SIZE, Context.MODE_PRIVATE).edit().putFloat("extraDp", value).apply()
        applyKeyboardHeight()
        return true
    }

    /**
     * Ajuste do topo do teclado, em dp (pedido pelo JS): a faixa da setinha que esconde o
     * menu (+) e, com o menu escondido, menos a altura dele (-). Gravado para o teclado já
     * abrir no tamanho certo, sem pular.
     */
    private var topAdjustDp: Float = Float.NaN

    private fun topAdjust(): Float {
        if (topAdjustDp.isNaN()) {
            topAdjustDp = getSharedPreferences(PREFS_KEY_SIZE, Context.MODE_PRIVATE).getFloat("topAdjustDp", 0f)
        }
        return topAdjustDp
    }

    fun setTopAdjust(dp: Float): Boolean {
        val value = dp.coerceIn(-240f, 80f)
        if (value == topAdjust()) return true
        topAdjustDp = value
        getSharedPreferences(PREFS_KEY_SIZE, Context.MODE_PRIVATE).edit().putFloat("topAdjustDp", value).apply()
        // Esconder/mostrar o menu: a altura muda de uma vez (o menu desliza e esmaece no JS,
        // com as teclas travadas). Deslizar a altura refazia o teclado e a conversa de trás
        // a cada quadro e a animação agarrava.
        applyKeyboardHeight(animate = false)
        return true
    }

    /** Animação da altura (menu escondido/à vista). */
    private var heightAnimator: android.animation.ValueAnimator? = null

    /**
     * Aplica a altura do teclado. `animate`: desliza até ela em HEIGHT_ANIMATION_MS (mesmo
     * tempo da animação do menu no JS); senão, na hora (cancela a que estiver em curso).
     */
    private fun applyKeyboardHeight(animate: Boolean = false) {
        val container = rootContainer ?: return
        heightAnimator?.cancel()
        heightAnimator = null
        val target = keyboardHeightPx()
        if (!animate || !container.isShown || container.targetHeightPx == target) {
            container.targetHeightPx = target
            return
        }
        heightAnimator = android.animation.ValueAnimator.ofInt(container.targetHeightPx, target).apply {
            duration = HEIGHT_ANIMATION_MS
            interpolator = android.view.animation.PathInterpolator(0.4f, 0f, 0.2f, 1f)
            addUpdateListener { container.targetHeightPx = it.animatedValue as Int }
            start()
        }
    }

    /** Altura do teclado de letras em pé, com o tamanho das teclas escolhido e o ajuste do topo. */
    private fun portraitHeightPx(): Int {
        val tablet = if (resources.configuration.smallestScreenWidthDp >= 600) TABLET_EXTRA_DP else 0
        val dp = (KEYBOARD_HEIGHT_DP + tablet + keySizeExtra() + topAdjust()).coerceAtLeast(MIN_KEYBOARD_DP)
        return (dp * resources.displayMetrics.density).toInt()
    }

    /** Vibração (0 nenhuma, 1 fraca, 2 média, 3 forte) e som de uma tecla ("" = sem som). */
    fun keyFeedback(level: Int, sound: String): Boolean {
        val view = rootContainer ?: return false
        if (sound.isNotEmpty()) {
            val fx = when (sound) {
                "delete" -> AudioManager.FX_KEYPRESS_DELETE
                "space" -> AudioManager.FX_KEYPRESS_SPACEBAR
                "enter" -> AudioManager.FX_KEYPRESS_RETURN
                else -> AudioManager.FX_KEYPRESS_STANDARD
            }
            (getSystemService(Context.AUDIO_SERVICE) as? AudioManager)?.playSoundEffect(fx, -1f)
        }
        if (level > 0) {
            val constant = when (level) {
                1 -> HapticFeedbackConstants.KEYBOARD_TAP
                2 -> HapticFeedbackConstants.VIRTUAL_KEY
                else -> HapticFeedbackConstants.LONG_PRESS
            }
            view.performHapticFeedback(constant, HapticFeedbackConstants.FLAG_IGNORE_VIEW_SETTING)
        }
        return true
    }

    fun hapticLongPress(): Boolean {
        val view = rootContainer ?: return false
        return view.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS, HapticFeedbackConstants.FLAG_IGNORE_VIEW_SETTING)
    }

    /**
     * Vibração do modo cursor: NÃO segue a vibração das teclas (Configurações do teclado,
     * que pode estar desligada) nem o ajuste da própria tela. O ajuste global do sistema
     * só é ignorado até o Android 12 (depois disso o Android não deixa).
     */
    @Suppress("DEPRECATION")
    private val hapticIgnoreSettings =
        HapticFeedbackConstants.FLAG_IGNORE_VIEW_SETTING or HapticFeedbackConstants.FLAG_IGNORE_GLOBAL_SETTING

    /**
     * Vibrador direto, quando o app tem a permissão VIBRATE (aí vale mesmo com o
     * "retorno tátil" do sistema desligado). Sem ela: null, e usa o retorno tátil da tela.
     */
    private fun cursorVibrator(): android.os.Vibrator? {
        if (checkSelfPermission(android.Manifest.permission.VIBRATE) != android.content.pm.PackageManager.PERMISSION_GRANTED) return null
        val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? android.os.VibratorManager)?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            getSystemService(Context.VIBRATOR_SERVICE) as? android.os.Vibrator
        }
        return vibrator?.takeIf { it.hasVibrator() }
    }

    /**
     * Modo cursor ligado (espaço segurado e arrastado): uma vibração FIRME, como no
     * iPhone, para a pessoa sentir que pode arrastar. Sempre, mesmo com a vibração das
     * teclas desligada.
     */
    fun hapticCursorMode(): Boolean {
        val vibrator = cursorVibrator()
        if (vibrator != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            vibrator.vibrate(android.os.VibrationEffect.createPredefined(android.os.VibrationEffect.EFFECT_HEAVY_CLICK))
            return true
        }
        val view = rootContainer ?: return false
        return view.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS, hapticIgnoreSettings)
    }

    /**
     * Tique leve a cada passo do cursor no modo cursor (como o teclado da Apple). O JS
     * já limita a um tique por passo e no máximo um a cada ~25 ms. Sempre, mesmo com a
     * vibração das teclas desligada.
     */
    @Suppress("DEPRECATION")
    fun hapticTick(): Boolean {
        val vibrator = cursorVibrator()
        if (vibrator != null) {
            when {
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ->
                    vibrator.vibrate(android.os.VibrationEffect.createPredefined(android.os.VibrationEffect.EFFECT_TICK))
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.O ->
                    vibrator.vibrate(android.os.VibrationEffect.createOneShot(8, 40))
                else -> vibrator.vibrate(8)
            }
            return true
        }
        val view = rootContainer ?: return false
        // "Alça do texto andou": o retorno tátil que o próprio Android usa ao mover o cursor
        val constant = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) HapticFeedbackConstants.TEXT_HANDLE_MOVE else HapticFeedbackConstants.CLOCK_TICK
        return view.performHapticFeedback(constant, hapticIgnoreSettings) ||
            view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK, hapticIgnoreSettings)
    }

    fun setExpanded(value: Boolean): Boolean {
        return setHeightMode(if (value) HEIGHT_EXPANDED else HEIGHT_NORMAL)
    }

    /** Normal, intermediário (Atalhos) ou tela grande (formulários, CRM, Agenda). */
    fun setHeightMode(mode: Int): Boolean {
        heightMode = mode.coerceIn(HEIGHT_NORMAL, HEIGHT_TRANSLATE)
        applyKeyboardHeight()
        return true
    }

    /** Altura exata em dp (barrinha de puxar, tradução que cresce); 0 = volta à do heightMode. */
    fun setCustomHeight(dp: Float): Boolean {
        customHeightDp = if (dp > 0f) dp else 0f
        applyKeyboardHeight()
        return true
    }

    /** Altura mínima (teclado normal) e máxima, em dp, para o JS limitar a barrinha. */
    fun heightsDp(): Pair<Float, Float> {
        val density = resources.displayMetrics.density
        return normalHeightPx() / density to maxHeightPx() / density
    }

    /**
     * Mostra o teclado de novo depois que a galeria, a câmera ou o pedido de
     * permissão (abertos pelo próprio teclado) fecham: o campo da conversa
     * continua em foco, mas o Android não reabre o teclado sozinho. Tenta logo
     * e mais uma vez, para dar tempo de a conversa voltar para a frente.
     */
    fun showAgainSoon() {
        val attempt = Runnable {
            if (isInputViewShown) return@Runnable
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    requestShowSelf(0)
                } else {
                    val token = window?.window?.attributes?.token ?: return@Runnable
                    @Suppress("DEPRECATION")
                    (getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).showSoftInputFromInputMethod(token, 0)
                }
            } catch (_: Throwable) {
                // Sem campo em foco (a pessoa saiu da conversa): fica fechado
            }
        }
        mainHandler.postDelayed(attempt, 350)
        mainHandler.postDelayed(attempt, 900)
    }

    /** Altura do teclado em pixels para a orientação atual da tela. */
    private fun keyboardHeightPx(): Int {
        val metrics = resources.displayMetrics
        val portraitPx = portraitHeightPx()
        if (customHeightDp > 0f) {
            return (customHeightDp * metrics.density).toInt().coerceIn(normalHeightPx(), maxHeightPx())
        }
        if (heightMode == HEIGHT_EXPANDED) {
            return maxHeightPx()
        }
        if (heightMode == HEIGHT_TRANSLATE) {
            val translatePx = portraitPx + (TRANSLATE_EXTRA_DP * metrics.density).toInt()
            return translatePx.coerceAtMost((metrics.heightPixels * EXPANDED_SCREEN_FRACTION).toInt())
        }
        if (heightMode == HEIGHT_TALL) {
            val minTall = normalHeightPx() + (TALL_EXTRA_DP * metrics.density).toInt()
            return (metrics.heightPixels * TALL_SCREEN_FRACTION).toInt().coerceAtLeast(minTall).coerceAtMost(maxHeightPx())
        }
        return normalHeightPx()
    }

    /** Teclado normal (de letras) na orientação atual: o mínimo da barrinha de puxar. */
    private fun normalHeightPx(): Int {
        val metrics = resources.displayMetrics
        val portraitPx = portraitHeightPx()
        if (resources.configuration.orientation != Configuration.ORIENTATION_LANDSCAPE) {
            return portraitPx
        }
        // Menu escondido (ajuste do topo negativo): deitado, o mínimo também desce
        val minPx = ((MIN_LANDSCAPE_HEIGHT_DP + minOf(topAdjust(), 0f)).coerceAtLeast(MIN_KEYBOARD_DP) * metrics.density).toInt()
        // Tamanho das teclas: deitado, metade do acréscimo (a tela é baixa); o ajuste do topo inteiro
        val extraPx = ((keySizeExtra() * 0.5f + topAdjust()) * metrics.density).toInt()
        val fractionPx = (metrics.heightPixels * LANDSCAPE_SCREEN_FRACTION).toInt() + extraPx
        val capPx = minOf(portraitPx, (metrics.heightPixels * LANDSCAPE_MAX_FRACTION).toInt())
        return fractionPx.coerceIn(minPx, maxOf(minPx, capPx))
    }

    /**
     * O maior que o teclado pode ficar: deixa uma faixa do app visível em cima. Em pé,
     * nunca menos que o teclado normal; deitado, nunca mais que a tela (era o que fazia
     * as abas maiores passarem da tela e o teclado tremer).
     */
    private fun maxHeightPx(): Int {
        val metrics = resources.displayMetrics
        val fraction = (metrics.heightPixels * EXPANDED_SCREEN_FRACTION).toInt()
        val portraitPx = portraitHeightPx()
        return if (resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE) {
            fraction.coerceAtLeast(normalHeightPx())
        } else {
            fraction.coerceAtLeast(portraitPx)
        }
    }

    /**
     * Cor da faixa embaixo do teclado (atrás da barra de navegação do Android 15+), a mesma
     * do fundo do teclado, e os ícones da barra claros ou escuros conforme essa cor.
     */
    fun setBottomColor(color: Int) {
        rootContainer?.setBackgroundColor(color)
        val dialogWindow = window?.window ?: return
        val light = androidx.core.graphics.ColorUtils.calculateLuminance(color) > 0.5
        WindowCompat.getInsetsController(dialogWindow, dialogWindow.decorView).isAppearanceLightNavigationBars = light
    }

    // -----------------------------------------------------------------------
    // Área de transferência: a prévia do que foi copiado, na faixa do corretor
    // -----------------------------------------------------------------------

    private val clipboard by lazy { getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager }

    private val clipListener = ClipboardManager.OnPrimaryClipChangedListener {
        clipboardSnapshot()?.let { emitToJs("onClipboard", it) }
    }

    /**
     * O que está copiado agora: { kind: "text" | "image", text?, preview? (miniatura,
     * file://), sensitive, at (quando foi copiado, ms) }. null = nada copiado. Como teclado
     * em uso, o KEYCON pode ler a área de transferência sem o aviso do Android. Nada sai
     * do celular. Conteúdo marcado como sensível (senha copiada) não tem prévia.
     */
    fun clipboardSnapshot(): WritableMap? {
        val clip = try { clipboard.primaryClip } catch (_: Throwable) { null } ?: return null
        if (clip.itemCount == 0) return null
        val description = clip.description
        val item = clip.getItemAt(0)
        val map = Arguments.createMap()
        val at = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) description.timestamp else System.currentTimeMillis()
        map.putDouble("at", at.toDouble())
        val sensitive = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            description.extras?.getBoolean(ClipDescription.EXTRA_IS_SENSITIVE) == true
        map.putBoolean("sensitive", sensitive)
        val uri = item.uri
        val isImage = uri != null && (0 until description.mimeTypeCount).any { description.getMimeType(it).startsWith("image/") }
        if (isImage) {
            map.putString("kind", "image")
            if (!sensitive) clipPreview(uri!!, at)?.let { map.putString("preview", it) }
        } else {
            val text = try { item.coerceToText(this)?.toString()?.trim() } catch (_: Throwable) { null }
            if (text.isNullOrEmpty()) return null
            map.putString("kind", "text")
            map.putString("text", if (sensitive) "" else text.take(2000))
        }
        return map
    }

    /** Miniatura da imagem copiada (até 256 px) no cache do app. */
    private fun clipPreview(uri: Uri, at: Long): String? = try {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        var sample = 1
        while (bounds.outWidth / sample > 256 || bounds.outHeight / sample > 256) sample *= 2
        val bitmap = contentResolver.openInputStream(uri)?.use {
            BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample })
        }
        if (bitmap == null) {
            null
        } else {
            // Um arquivo por cópia (a imagem na tela troca junto); as antigas saem
            cacheDir.listFiles { f -> f.name.startsWith("clip-preview-") }?.forEach { it.delete() }
            val file = File(cacheDir, "clip-preview-$at.jpg")
            file.outputStream().use { bitmap.compress(Bitmap.CompressFormat.JPEG, 80, it) }
            "file://${file.absolutePath}"
        }
    } catch (_: Throwable) {
        null
    }

    /** Cola o que foi copiado, como o "Colar" do Android (texto, ou imagem onde o app aceita). */
    fun pasteClipboard(): Boolean {
        val ic = currentInputConnection ?: return false
        if (ic.performContextMenuAction(android.R.id.paste)) return true
        val text = try { clipboard.primaryClip?.getItemAt(0)?.coerceToText(this)?.toString() } catch (_: Throwable) { null }
        return !text.isNullOrEmpty() && ic.commitText(text, 1)
    }

    private fun emitToJs(event: String, params: Any) {
        try {
            val ctx: ReactContext = reactInstanceManager.currentReactContext ?: return
            if (!ctx.hasActiveReactInstance()) return
            ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit(event, params)
        } catch (_: Throwable) {}
    }
}
