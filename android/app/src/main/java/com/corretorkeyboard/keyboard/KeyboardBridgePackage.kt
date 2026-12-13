package com.corretorkeyboard.keyboard

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager
import com.corretorkeyboard.glass.LiquidGlassViewManager

/**
 * Registre em MainApplication.kt:
 *
 *   override fun getPackages(): List<ReactPackage> =
 *       PackageList(this).packages.apply {
 *           add(KeyboardBridgePackage())
 *       }
 */
class KeyboardBridgePackage : ReactPackage {
    override fun createNativeModules(ctx: ReactApplicationContext): List<NativeModule> =
        listOf(KeyboardBridgeModule(ctx), AudioRecorderModule(ctx), AudioPlayerModule(ctx), TranslatorModule(ctx), VoiceTypingModule(ctx), VideoThumbModule(ctx), FileChunkModule(ctx))

    // Liquid glass do app (barra de baixo que deforma o que passa por baixo, Android 13+)
    override fun createViewManagers(ctx: ReactApplicationContext): List<ViewManager<*, *>> =
        listOf(LiquidGlassViewManager())
}
