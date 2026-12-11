package expo.modules.nightusage

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Process
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * How the phone was used during a sleep window, from Android's usage events (needs "Usage access").
 * Everything is worked out on the phone; the app decides what, if anything, leaves it.
 */
class NightUsageModule : Module() {
  private val context: Context?
    get() = appContext.reactContext

  override fun definition() = ModuleDefinition {
    Name("NightUsage")

    Function("hasAccess") {
      hasAccess()
    }

    Function("openAccessSettings") {
      val ctx = context ?: return@Function false
      val forApp = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS, Uri.parse("package:${ctx.packageName}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      val general = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      try {
        ctx.startActivity(forApp)
      } catch (e: Exception) {
        ctx.startActivity(general) // some phones only open the list
      }
      true
    }

    AsyncFunction("nightUsage") { startMs: Double, endMs: Double ->
      usage(startMs.toLong(), endMs.toLong())
    }
  }

  private fun hasAccess(): Boolean {
    val ctx = context ?: return false
    val ops = ctx.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
    val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
    } else {
      @Suppress("DEPRECATION")
      ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
    }
    return mode == AppOpsManager.MODE_ALLOWED
  }

  private fun usage(start: Long, end: Long): Map<String, Any?> {
    val ctx = context ?: throw IllegalStateException("No app context")
    if (!hasAccess()) throw IllegalStateException("Usage access is off")
    val usm = ctx.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
    val events = usm.queryEvents(start, end)
    val event = UsageEvents.Event()

    // Screen on/off events exist from Android 9. Before that, app time stands in for screen time.
    val screenEvents = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
    val screenOn = mutableListOf<LongArray>()
    var onSince: Long? = null
    val appMs = HashMap<String, Long>()
    var fgPkg: String? = null
    var fgSince = 0L
    val own = ctx.packageName

    fun closeApp(at: Long) {
      val pkg = fgPkg ?: return
      if (pkg != own) appMs[pkg] = (appMs[pkg] ?: 0L) + (at - fgSince).coerceAtLeast(0L)
      fgPkg = null
    }

    while (events.hasNextEvent()) {
      events.getNextEvent(event)
      val t = event.timeStamp.coerceIn(start, end)
      when (event.eventType) {
        15 -> if (onSince == null) onSince = t // SCREEN_INTERACTIVE
        16 -> { // SCREEN_NON_INTERACTIVE
          onSince?.let { screenOn.add(longArrayOf(it, t)) }
          onSince = null
          closeApp(t)
        }
        1 -> { // ACTIVITY_RESUMED (MOVE_TO_FOREGROUND)
          closeApp(t)
          fgPkg = event.packageName
          fgSince = t
        }
        2, 23 -> if (event.packageName == fgPkg) closeApp(t) // ACTIVITY_PAUSED, ACTIVITY_STOPPED
      }
    }
    onSince?.let { screenOn.add(longArrayOf(it, end)) }
    closeApp(end)

    val onMs = if (screenEvents) screenOn.sumOf { it[1] - it[0] } else appMs.values.sum()
    // A pickup is the screen on for 20 seconds or more: a notification lighting it up doesn't count.
    val pickups = screenOn.count { it[1] - it[0] >= 20_000 }
    var longestDark = 0L
    var cursor = start
    for (iv in screenOn.sortedBy { it[0] }) {
      longestDark = maxOf(longestDark, iv[0] - cursor)
      cursor = maxOf(cursor, iv[1])
    }
    longestDark = maxOf(longestDark, end - cursor)

    val pm = ctx.packageManager
    val apps = appMs.entries
      .filter { it.value >= 60_000 }
      .sortedByDescending { it.value }
      .take(5)
      .map { (pkg, ms) ->
        val label = try {
          pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
        } catch (e: Exception) {
          pkg
        }
        mapOf("package" to pkg, "label" to label, "minutes" to (ms / 60_000).toInt())
      }

    return mapOf(
      "screenMinutes" to (onMs / 60_000).toInt(),
      "pickups" to pickups,
      "longestDarkMinutes" to (longestDark / 60_000).toInt(),
      "apps" to apps,
      "screenEvents" to screenEvents,
    )
  }
}
