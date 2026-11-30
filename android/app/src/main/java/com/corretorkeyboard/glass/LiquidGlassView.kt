package com.corretorkeyboard.glass

import android.content.Context
import android.graphics.RenderEffect
import android.graphics.RuntimeShader
import android.os.Build
import android.util.Log
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.views.view.ReactViewGroup
import com.facebook.react.views.view.ReactViewManager

/**
 * View que envolve o fundo e as telas do app e desenha as peças de liquid glass (a
 * barra de baixo e a bolha) por cima do que está nela, pela GPU: um RenderEffect com o
 * shader LIQUID_GLASS_AGSL, que lê o conteúdo da própria View a cada quadro.
 *
 * Por isso o vidro deforma de verdade o que rola por baixo dele, liso e sem custo para
 * o JavaScript: nada de fotos da tela. O JS só manda onde estão as peças (`shapes`),
 * e só quando elas mudam (a bolha escorrendo de um item para outro).
 *
 * Android 13+ (API 33, RuntimeShader). Antes disso a View é uma View comum e o app usa
 * o vidro do Skia de sempre (ver src/app/glass/nativeGlass.ts).
 */
class LiquidGlassView(context: Context) : ReactViewGroup(context) {

    private data class Shape(
        val x: Float, val y: Float, val width: Float, val height: Float,
        val radius: Float, val depth: Float, val rounding: Float, val dome: Float,
        val ior: Float, val frost: Float, val chroma: Float, val shadow: Float,
        val tint: FloatArray, val press: Float,
    )

    private var shapes: List<Shape> = emptyList()
    private val shader: Any? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) createShader() else null

    @androidx.annotation.RequiresApi(Build.VERSION_CODES.TIRAMISU)
    private fun createShader(): Any? = try {
        RuntimeShader(LIQUID_GLASS_AGSL)
    } catch (t: Throwable) {
        // Shader recusado pelo aparelho: fica a tela sem o vidro (o JS cai no Skia)
        Log.w(TAG, "liquid glass shader unavailable", t)
        null
    }

    fun setShapes(list: ReadableArray?) {
        val next = mutableListOf<Shape>()
        if (list != null) {
            for (i in 0 until minOf(list.size(), MAX_SHAPES)) {
                val m = list.getMap(i) ?: continue
                next += Shape(
                    x = m.f("x"), y = m.f("y"), width = m.f("width"), height = m.f("height"),
                    radius = m.f("radius"), depth = m.f("depth"), rounding = m.f("rounding"), dome = m.f("dome"),
                    ior = m.f("ior", 1.38f), frost = m.f("frost"), chroma = m.f("chroma"), shadow = m.f("shadow", 1f),
                    tint = m.getArray("tint")?.let { a -> FloatArray(4) { j -> if (j < a.size()) a.getDouble(j).toFloat() else 0f } }
                        ?: floatArrayOf(1f, 1f, 1f, 0f),
                    press = m.f("press"),
                )
            }
        }
        shapes = next
        Log.i(TAG, "setShapes: recebeu ${list?.size() ?: 0}, shader=${shader != null}")
        applyEffect()
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        applyEffect()
    }

    private fun applyEffect() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
        val s = shader as? RuntimeShader
        if (s == null) {
            Log.w(TAG, "applyEffect: sem shader")
            return
        }
        try {
            applyEffectWith(s)
        } catch (t: Throwable) {
            // Registro para o teste automático (logcat): o vidro não pode derrubar o app
            Log.e(TAG, "applyEffect falhou", t)
            setRenderEffect(null)
        }
    }

    @androidx.annotation.RequiresApi(Build.VERSION_CODES.TIRAMISU)
    private fun applyEffectWith(s: RuntimeShader) {
        if (shapes.isEmpty() || width <= 0 || height <= 0) {
            Log.i(TAG, "vidro: sem peças ou sem tamanho (peças=${shapes.size}, view ${width}x${height})")
            setRenderEffect(null)
            return
        }
        val density = resources.displayMetrics.density
        s.setFloatUniform("uSize", width.toFloat(), height.toFloat())
        s.setFloatUniform("uDensity", density)
        s.setFloatUniform("uCount", shapes.size.toFloat())
        for (i in 0 until MAX_SHAPES) {
            val shape = shapes.getOrNull(i) ?: shapes[0]
            s.setFloatUniform("uRect$i", shape.x + shape.width / 2f, shape.y + shape.height / 2f, shape.width / 2f, shape.height / 2f)
            s.setFloatUniform("uShape$i", shape.radius, shape.depth, shape.rounding, shape.dome)
            s.setFloatUniform("uLook$i", shape.ior, shape.frost, shape.chroma, shape.shadow)
            s.setFloatUniform("uTint$i", shape.tint[0], shape.tint[1], shape.tint[2], shape.tint[3])
            s.setFloatUniform("uPress$i", shape.press)
        }
        // Um efeito novo a cada mudança: o Android redesenha a camada com os uniforms novos
        setRenderEffect(RenderEffect.createRuntimeShaderEffect(s, "content"))
        val first = shapes[0]
        Log.i(TAG, "vidro: ${shapes.size} peça(s), view ${width}x${height}px, densidade $density, peça0 x=${first.x} y=${first.y} ${first.width}x${first.height}dp, hw=$isHardwareAccelerated")
    }

    private fun ReadableMap.f(key: String, fallback: Float = 0f): Float =
        if (hasKey(key) && !isNull(key)) getDouble(key).toFloat() else fallback

    companion object {
        private const val TAG = "LiquidGlass"
        const val MAX_SHAPES = 2
        /** O aparelho desenha o vidro de verdade (Android 13+ e o shader compilou)? */
        val supported: Boolean by lazy {
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && try {
                RuntimeShader(LIQUID_GLASS_AGSL)
                true
            } catch (t: Throwable) {
                Log.w(TAG, "liquid glass shader unavailable", t)
                false
            }
        }
    }
}

/** <KeyconLiquidGlass shapes={[...]}>: uma View comum do React Native, com o vidro por cima. */
class LiquidGlassViewManager : ReactViewManager() {
    override fun getName(): String = NAME

    override fun createViewInstance(context: ThemedReactContext): ReactViewGroup = LiquidGlassView(context)

    @ReactProp(name = "shapes")
    fun setShapes(view: ReactViewGroup, shapes: ReadableArray?) {
        (view as? LiquidGlassView)?.setShapes(shapes)
    }

    override fun getExportedViewConstants(): Map<String, Any>? = mapOf("supported" to LiquidGlassView.supported)

    companion object {
        const val NAME = "KeyconLiquidGlass"
    }
}
