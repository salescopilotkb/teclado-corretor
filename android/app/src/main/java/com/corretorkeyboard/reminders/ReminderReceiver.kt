package com.corretorkeyboard.reminders

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** O alarme de um aviso tocou: mostra a notificação (sem precisar do JS). */
class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getStringExtra(ReminderScheduler.EXTRA_ID) ?: return
        // Fora da lista = o compromisso foi apagado ou mudou de aviso: não mostra
        val reminder = ReminderScheduler.take(context, id) ?: return
        ReminderScheduler.show(context, reminder)
    }
}

/**
 * Celular reiniciado, app atualizado ou "Alarmes e lembretes" ligado: o Android
 * apagou (ou pode melhorar) os alarmes, então eles são marcados de novo a partir
 * da lista gravada.
 */
class ReminderRescheduleReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            Intent.ACTION_BOOT_COMPLETED,
            Intent.ACTION_MY_PACKAGE_REPLACED,
            "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED" -> ReminderScheduler.rescheduleAll(context)
        }
    }
}
