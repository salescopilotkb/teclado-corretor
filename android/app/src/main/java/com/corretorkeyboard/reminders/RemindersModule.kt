package com.corretorkeyboard.reminders

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.uimanager.ViewManager

/**
 * Avisos da agenda, exposto ao JS como `NativeModules.KeyconReminders` (mesma API
 * do ios/Shared/KeyconReminders.m). Funciona no app e no teclado (o mesmo processo).
 * A permissão de notificação (Android 13+) é pedida pelo JS (PermissionsAndroid).
 */
class RemindersModule(ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {

    override fun getName() = "KeyconReminders"

    @ReactMethod
    fun schedule(id: String, at: Double, title: String, body: String, promise: Promise) {
        try {
            ReminderScheduler.schedule(reactApplicationContext, ReminderScheduler.Reminder(id, at.toLong(), title, body))
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("E_REMINDER", e.message, e)
        }
    }

    @ReactMethod
    fun cancel(id: String, promise: Promise) {
        try {
            ReminderScheduler.cancel(reactApplicationContext, id)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("E_REMINDER", e.message, e)
        }
    }

    @ReactMethod
    fun cancelAll(promise: Promise) {
        try {
            ReminderScheduler.cancelAll(reactApplicationContext)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("E_REMINDER", e.message, e)
        }
    }

    /** A lista inteira de avisos ([{ id, at, title, body }]). */
    @ReactMethod
    fun sync(list: ReadableArray, promise: Promise) {
        try {
            val items = ArrayList<ReminderScheduler.Reminder>()
            for (i in 0 until list.size()) {
                val m = list.getMap(i) ?: continue
                if (!m.hasKey("id") || !m.hasKey("at")) continue
                val id = m.getString("id") ?: continue
                items.add(
                    ReminderScheduler.Reminder(
                        id,
                        m.getDouble("at").toLong(),
                        if (m.hasKey("title")) m.getString("title") ?: "" else "",
                        if (m.hasKey("body")) m.getString("body") ?: "" else "",
                    ),
                )
            }
            ReminderScheduler.sync(reactApplicationContext, items)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("E_REMINDER", e.message, e)
        }
    }

    /** As notificações do app estão ligadas? (o pedido em si é feito pelo JS) */
    @ReactMethod
    fun requestPermission(promise: Promise) {
        ReminderScheduler.ensureChannel(reactApplicationContext)
        promise.resolve(NotificationManagerCompat.from(reactApplicationContext).areNotificationsEnabled())
    }

    @ReactMethod
    fun canScheduleExact(promise: Promise) {
        promise.resolve(ReminderScheduler.canScheduleExact(reactApplicationContext))
    }

    /** Android 12+: abre a tela "Alarmes e lembretes" do KEYCON. */
    @ReactMethod
    fun openExactAlarmSettings(promise: Promise) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            promise.resolve(false)
            return
        }
        try {
            val intent = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM)
                .setData(Uri.parse("package:" + reactApplicationContext.packageName))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            reactApplicationContext.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.resolve(false)
        }
    }

    /** Só no iPhone (no Android o toque abre o app pelo link keycon://agenda). */
    @ReactMethod
    fun consumeTap(promise: Promise) {
        promise.resolve(false)
    }
}

/** Registrado em MainApplication.kt. */
class RemindersPackage : ReactPackage {
    override fun createNativeModules(ctx: ReactApplicationContext): List<NativeModule> = listOf(RemindersModule(ctx))

    override fun createViewManagers(ctx: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
