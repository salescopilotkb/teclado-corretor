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
      // Teclado KEYCON em tela grande (Agenda, CRM, barrinha puxada até em cima) chega a
      // 85% da tela: o app encolhia até sumir e o campo em foco perdia o foco, fechando o
      // teclado. Em pé, o app fica com pelo menos MIN_APP_SHARE da tela; o resto do teclado
      // fica por cima dele (deitado o teclado normal já passa disso: segue como antes).
      val screen = view.rootView.height.takeIf { it > 0 } ?: resources.displayMetrics.heightPixels
      val portrait = resources.configuration.orientation != android.content.res.Configuration.ORIENTATION_LANDSCAPE
      val cap = screen - bars.top - (screen * MIN_APP_SHARE).toInt()
      val imeBottom = if (portrait && cap > bars.bottom) minOf(ime.bottom, cap) else ime.bottom
      view.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, imeBottom))
      WindowInsetsCompat.CONSUMED
    }
  }

  companion object {
    /** Em pé, o menor espaço do app com o teclado aberto (fração da tela); o normal deixa mais. */
    private const val MIN_APP_SHARE = 0.4f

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
