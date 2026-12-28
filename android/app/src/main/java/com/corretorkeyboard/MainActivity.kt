package com.corretorkeyboard

import android.content.Intent
import android.os.Bundle
import android.view.View
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate
import java.lang.ref.WeakReference

class MainActivity : ReactActivity() {

  /**
   * Returns the name of the main component registered from JavaScript.
   * "CorretorApp" renders the host app for login & data configuration.
   */
  override fun getMainComponentName(): String = "CorretorApp"

  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)

  /**
   * Android 15+ (API 35/36) desenha o app por baixo das barras do sistema. Em todas as
   * versões o app fica entre elas: a área do conteúdo ganha o espaço da barra de status
   * (em cima), da barra de navegação (embaixo) e do teclado do sistema quando ele abre.
   * A cor dessas faixas segue o tema do app (KeyboardBridge.setAppBackground).
   */
  override fun onCreate(savedInstanceState: Bundle?) {
    launchUrl = if (intent?.action == Intent.ACTION_VIEW) intent?.dataString else null
    super.onCreate(savedInstanceState)
    WindowCompat.setDecorFitsSystemWindows(window, false)
    val content = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
      val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
      view.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, ime.bottom))
      WindowInsetsCompat.CONSUMED
    }
    // Ao mostrar a barra de status, o React Native religa a margem do próprio sistema (Android 11
    // a 14). Ela se somava à de cima e sobrava uma faixa vazia no topo e embaixo: desliga de novo
    var undone = false
    content.addOnLayoutChangeListener { view, _, _, _, _, _, _, _, _ ->
      val place = IntArray(2)
      view.getLocationInWindow(place)
      if (place[1] <= 0) {
        undone = false
      } else if (!undone) {
        undone = true
        view.post { WindowCompat.setDecorFitsSystemWindows(window, false) }
      }
    }
  }

  override fun onResume() {
    front = WeakReference(this)
    super.onResume()
  }

  override fun onPause() {
    super.onPause()
    front = null
  }

  /**
   * O teclado divide o React Native com o app e, com outra tela na frente (a lista de apps
   * do envio), o deixa "ativo" sem tela nenhuma. Na volta, o onResume não corrige isso (para
   * o React Native ele já estava ativo) e os menus do app não abrem. Voltou o foco, vale esta.
   */
  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (!hasFocus || front?.get() !== this) return
    val context = reactInstanceManager?.currentReactContext ?: return
    if (context.currentActivity !== this) context.onHostResume(this)
  }

  companion object {
    /** A tela do app que está na frente (null = o app não está aberto na tela). */
    @Volatile
    var front: WeakReference<MainActivity>? = null
      private set

    /**
     * Link que abriu o app (null = aberto pelo ícone). O JS lê daqui, e não de
     * Linking.getInitialURL: com o teclado já ativo no processo, o React Native o chama
     * antes de ter a tela e fecha o app (ConcurrentModificationException no IntentModule).
     */
    @Volatile
    var launchUrl: String? = null
      private set
  }
}
