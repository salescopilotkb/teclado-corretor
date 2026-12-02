package com.corretorkeyboard.reminders

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.corretorkeyboard.MainActivity
import com.corretorkeyboard.R
import org.json.JSONArray
import org.json.JSONObject

/**
 * Avisos da agenda no Android, sem depender do JS na hora de tocar:
 *  - a lista de avisos fica gravada aqui (SharedPreferences);
 *  - cada aviso é um alarme do AlarmManager que chama o ReminderReceiver;
 *  - depois de reiniciar o celular (ou atualizar o app) o ReminderRescheduleReceiver
 *    marca de novo os alarmes a partir da lista gravada.
 *
 * Alarme exato quando o Android deixa ("Alarmes e lembretes", Android 12+); senão,
 * um alarme aproximado (pode atrasar alguns minutos com o celular parado).
 */
object ReminderScheduler {
    const val CHANNEL_ID = "agenda"
    const val EXTRA_ID = "reminderId"
    private const val ACTION_FIRE = "com.corretorkeyboard.reminders.FIRE"
    private const val PREFS = "keycon_reminders"
    private const val KEY_LIST = "list"

    data class Reminder(val id: String, val at: Long, val title: String, val body: String)

    // ── Lista gravada ─────────────────────────────────────────────────────

    @Synchronized
    fun load(ctx: Context): MutableMap<String, Reminder> {
        val out = LinkedHashMap<String, Reminder>()
        val raw = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_LIST, null) ?: return out
        try {
            val arr = JSONArray(raw)
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                val r = Reminder(o.getString("id"), o.getLong("at"), o.optString("title"), o.optString("body"))
                out[r.id] = r
            }
        } catch (_: Exception) {
            // lista estragada: começa de novo
        }
        return out
    }

    @Synchronized
    private fun save(ctx: Context, map: Map<String, Reminder>) {
        val arr = JSONArray()
        for (r in map.values) {
            arr.put(JSONObject().put("id", r.id).put("at", r.at).put("title", r.title).put("body", r.body))
        }
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_LIST, arr.toString()).apply()
    }

    // ── O que o JS chama ──────────────────────────────────────────────────

    /** Troca a lista inteira: desmarca o que saiu e marca (ou remarca) o resto. */
    @Synchronized
    fun sync(ctx: Context, list: List<Reminder>) {
        val old = load(ctx)
        val next = LinkedHashMap<String, Reminder>()
        val now = System.currentTimeMillis()
        for (r in list) if (r.at > now) next[r.id] = r
        for (id in old.keys) if (!next.containsKey(id)) cancelAlarm(ctx, id)
        // Marca todos de novo (são poucos): "Forçar parada" apaga os alarmes sem avisar
        for (r in next.values) setAlarm(ctx, r)
        save(ctx, next)
    }

    @Synchronized
    fun schedule(ctx: Context, r: Reminder) {
        val map = load(ctx)
        if (r.at <= System.currentTimeMillis()) {
            if (map.remove(r.id) != null) cancelAlarm(ctx, r.id)
        } else {
            map[r.id] = r
            setAlarm(ctx, r)
        }
        save(ctx, map)
    }

    @Synchronized
    fun cancel(ctx: Context, id: String) {
        val map = load(ctx)
        map.remove(id)
        cancelAlarm(ctx, id)
        save(ctx, map)
    }

    @Synchronized
    fun cancelAll(ctx: Context) {
        for (id in load(ctx).keys) cancelAlarm(ctx, id)
        save(ctx, emptyMap())
    }

    /** Depois de reiniciar / atualizar / ganhar "Alarmes e lembretes": marca tudo de novo. */
    @Synchronized
    fun rescheduleAll(ctx: Context) {
        val now = System.currentTimeMillis()
        val map = load(ctx)
        val future = map.filterValues { it.at > now }
        for (r in future.values) setAlarm(ctx, r)
        if (future.size != map.size) save(ctx, future)
    }

    /** O alarme tocou: tira da lista e devolve o aviso (null = foi cancelado). */
    @Synchronized
    fun take(ctx: Context, id: String): Reminder? {
        val map = load(ctx)
        val r = map.remove(id) ?: return null
        save(ctx, map)
        return r
    }

    fun canScheduleExact(ctx: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true
        val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        return am.canScheduleExactAlarms()
    }

    // ── Alarmes ───────────────────────────────────────────────────────────

    /** Um PendingIntent por aviso: o id vai no "data" (é o que diferencia um do outro). */
    private fun fireIntent(ctx: Context, id: String, flags: Int): PendingIntent? {
        val intent = Intent(ctx, ReminderReceiver::class.java)
            .setAction(ACTION_FIRE)
            .setData(Uri.parse("keycon-reminder://agenda/" + Uri.encode(id)))
            .putExtra(EXTRA_ID, id)
        return PendingIntent.getBroadcast(ctx, id.hashCode(), intent, flags or PendingIntent.FLAG_IMMUTABLE)
    }

    private fun setAlarm(ctx: Context, r: Reminder) {
        val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val pi = fireIntent(ctx, r.id, PendingIntent.FLAG_UPDATE_CURRENT) ?: return
        try {
            if (canScheduleExact(ctx)) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, r.at, pi)
            } else {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, r.at, pi)
            }
        } catch (_: SecurityException) {
            // Permissão de alarme exato tirada no meio do caminho: vai o aproximado
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, r.at, pi)
        }
    }

    private fun cancelAlarm(ctx: Context, id: String) {
        val pi = fireIntent(ctx, id, PendingIntent.FLAG_NO_CREATE) ?: return
        val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        am.cancel(pi)
        pi.cancel()
    }

    // ── Notificação ───────────────────────────────────────────────────────

    fun ensureChannel(ctx: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (nm.getNotificationChannel(CHANNEL_ID) != null) return
        val channel = NotificationChannel(CHANNEL_ID, "Agenda", NotificationManager.IMPORTANCE_HIGH)
        channel.description = "Reuniões e tarefas"
        nm.createNotificationChannel(channel)
    }

    /** Mostra o aviso; tocar abre o app na Agenda (keycon://agenda). */
    @SuppressLint("MissingPermission")
    fun show(ctx: Context, r: Reminder) {
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return
        ensureChannel(ctx)
        val open = Intent(ctx, MainActivity::class.java).apply {
            action = Intent.ACTION_VIEW
            data = Uri.parse("keycon://agenda")
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val contentIntent = PendingIntent.getActivity(
            ctx,
            r.id.hashCode(),
            open,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notification = NotificationCompat.Builder(ctx, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification_agenda)
            .setContentTitle(r.title)
            .setContentText(r.body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(r.body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setAutoCancel(true)
            .setContentIntent(contentIntent)
            .build()
        NotificationManagerCompat.from(ctx).notify(r.id.hashCode(), notification)
    }
}
