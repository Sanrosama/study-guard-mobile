package com.anonymous.studyguardmobile.focus

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

/**
 * 专注守护的前台服务。
 *
 * 为什么必须是前台服务：用户切到浏览器时我们的 Activity 已经 paused，
 * 计时和判定必须由独立进程常驻执行，否则「深度模式切出即作废」根本抓不到。
 *
 * 判定逻辑全在原生侧，不依赖 JS —— App 被切走时 JS 逻辑不一定还在跑。
 */
class FocusWatchService : Service() {

    companion object {
        const val ACTION_START = "com.anonymous.studyguardmobile.focus.START"
        const val ACTION_STOP = "com.anonymous.studyguardmobile.focus.STOP"

        const val PREFS = "focus_guard"
        const val KEY_EVENTS = "events"
        const val KEY_RUNNING = "running"

        private const val CHANNEL_ID = "focus_guard_watch"
        private const val NOTIF_ID = 4701

        /** 小于这个时长的离开视为误触（切输入法、下拉通知栏），不记账 */
        private const val MIN_AWAY_MS = 3_000L
    }

    private val handler = Handler(Looper.getMainLooper())
    private lateinit var prefs: SharedPreferences
    private lateinit var overlay: FocusOverlay

    private var mode = "light"
    private var whitelist = emptySet<String>()
    private var homePkgs = emptySet<String>()
    private var personaName = "督学"
    private var failLimit = 3
    private var failAfterMs = 15_000L

    private var totalMs = 25 * 60_000L
    private var startedAt = 0L

    private var awaySince = 0L
    private var awayPkg = ""
    private var fatalLogged = false
    private var sessionFailed = false
    private var failCount = 0
    private var lastNotifKey = ""

    private val runnable = object : Runnable {
        override fun run() {
            tick()
            handler.postDelayed(this, 1000)
        }
    }

    override fun onCreate() {
        super.onCreate()
        prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        overlay = FocusOverlay(this)
        homePkgs = ForegroundWatcher.homePackages(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopSelf()
            return START_NOT_STICKY
        }

        mode = intent?.getStringExtra("mode") ?: "light"
        whitelist = intent?.getStringArrayExtra("whitelist")?.toSet() ?: emptySet()
        personaName = intent?.getStringExtra("personaName") ?: "督学"
        failLimit = intent?.getIntExtra("failLimit", 3) ?: 3
        failAfterMs = (intent?.getIntExtra("failAfterSec", 15) ?: 15) * 1000L
        totalMs = intent?.getLongExtra("remainMs", 25 * 60_000L) ?: 25 * 60_000L

        startedAt = System.currentTimeMillis()
        awaySince = 0L
        awayPkg = ""
        fatalLogged = false
        sessionFailed = false
        failCount = 0
        lastNotifKey = ""

        prefs.edit().putBoolean(KEY_RUNNING, true).apply()

        ensureChannel()
        startForegroundCompat(buildNotification(totalMs))

        handler.removeCallbacks(runnable)
        handler.post(runnable)
        return START_NOT_STICKY
    }

    private fun tick() {
        // 权限被用户在设置里关掉：继续跑没意义，直接停，避免假守护
        if (!ForegroundWatcher.hasUsagePermission(this)) {
            stopSelf()
            return
        }

        val now = System.currentTimeMillis()
        val remain = (totalMs - (now - startedAt)).coerceAtLeast(0L)
        val pkg = ForegroundWatcher.current(this)
        val inStudy = pkg == packageName || whitelist.contains(pkg)

        if (inStudy) {
            if (awaySince > 0L) {
                val away = now - awaySince
                // 深度模式超时那次已经记过 fatal，回来不重复记账
                if (!fatalLogged && away >= MIN_AWAY_MS) {
                    logEvent(away, awayPkg, false)
                }
                awaySince = 0L
                awayPkg = ""
                fatalLogged = false
                overlay.hide()
            }
        } else {
            if (awaySince == 0L) {
                awaySince = now
                awayPkg = if (isHomeOrSystem(pkg)) "" else pkg
            }
            val away = now - awaySince
            val shouldCover = mode != "light" && !isHomeOrSystem(pkg)

            if (shouldCover) {
                overlay.show(
                    labelOf(pkg),
                    personaName,
                    remain,
                    fatal = sessionFailed,
                    failCount = failCount,
                    failLimit = failLimit
                )
            } else {
                // 按 Home 回桌面 / 拉下通知栏：遮罩必须撤掉，否则连桌面都被糊住
                overlay.hide()
            }

            // 深度模式：离开超过阈值，本轮当场作废
            if (mode == "deep" && !fatalLogged && away >= failAfterMs) {
                fatalLogged = true
                sessionFailed = true
                failCount += 1
                logEvent(away, awayPkg, true)
                if (shouldCover) {
                    overlay.show(labelOf(pkg), personaName, remain, true, failCount, failLimit)
                }
            }
        }

        overlay.tick(remain)
        updateNotification(remain)
    }

    private fun isHomeOrSystem(pkg: String): Boolean =
        pkg.isEmpty() || homePkgs.contains(pkg) || pkg.startsWith("com.android.systemui")

    private fun labelOf(pkg: String): String = try {
        val ai = packageManager.getApplicationInfo(pkg, 0)
        packageManager.getApplicationLabel(ai).toString()
    } catch (e: Exception) {
        pkg
    }

    private fun logEvent(awayMs: Long, pkg: String, fatal: Boolean) {
        try {
            val arr = JSONArray(prefs.getString(KEY_EVENTS, "[]"))
            arr.put(
                JSONObject().apply {
                    put("at", System.currentTimeMillis())
                    put("awayMs", awayMs)
                    put("pkg", pkg)
                    put("label", if (pkg.isEmpty()) "" else labelOf(pkg))
                    put("fatal", fatal)
                    put("mode", mode)
                }
            )
            prefs.edit().putString(KEY_EVENTS, arr.toString()).apply()
        } catch (e: Exception) {
            // 存档坏了就丢掉这一条，不能因为记账失败把服务搞崩
        }
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = getSystemService(NotificationManager::class.java) ?: return
        if (nm.getNotificationChannel(CHANNEL_ID) == null) {
            val ch = NotificationChannel(CHANNEL_ID, "专注守护", NotificationManager.IMPORTANCE_LOW)
            ch.description = "专注期间常驻检测当前前台应用"
            ch.setShowBadge(false)
            nm.createNotificationChannel(ch)
        }
    }

    private fun buildNotification(remainMs: Long): Notification {
        val t = (remainMs / 1000).coerceAtLeast(0)
        val clock = String.format(Locale.US, "%02d:%02d", t / 60, t % 60)
        val modeName = when (mode) {
            "whitelist" -> "白名单模式"
            "deep" -> "深度模式"
            else -> "轻度模式"
        }
        val title = if (sessionFailed) "本轮已作废 · $failCount/$failLimit" else personaName
        val text = if (sessionFailed) {
            "$clock · $modeName · 回到督学重新开始"
        } else {
            "$clock · $modeName · 正在盯着前台应用"
        }
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_idle_lock)
            .setContentTitle(title)
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }

    private fun updateNotification(remainMs: Long) {
        // 每秒刷新通知太浪费，只在「分钟数 / 破功状态」变化时才发
        val key = "${if (sessionFailed) "F" else "N"}|${(remainMs / 60_000).toInt()}|$failCount"
        if (key == lastNotifKey) return
        lastNotifKey = key
        val nm = getSystemService(NotificationManager::class.java) ?: return
        try {
            nm.notify(NOTIF_ID, buildNotification(remainMs))
        } catch (e: Exception) {
            // 通知被用户关掉也不影响检测
        }
    }

    private fun startForegroundCompat(n: Notification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIF_ID, n)
        }
    }

    override fun onDestroy() {
        handler.removeCallbacks(runnable)
        overlay.hide()
        prefs.edit().putBoolean(KEY_RUNNING, false).apply()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
