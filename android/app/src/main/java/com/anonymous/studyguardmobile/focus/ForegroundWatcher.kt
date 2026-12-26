package com.anonymous.studyguardmobile.focus

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Process

/**
 * 判定「此刻前台是哪个应用」。
 *
 * Android 没有公开 API 直接问「谁在前台」，唯一不需要无障碍服务的路径是
 * UsageStatsManager.queryEvents 取最近的 MOVE_TO_FOREGROUND 事件。
 * 代价是必须让用户手动授予「使用情况访问权限」，代码申请不了。
 */
object ForegroundWatcher {

    // 只回看最近 15 秒：查询窗口越大越耗电，15 秒足够覆盖切换
    private const val WINDOW_MS = 15_000L

    // 窗口内没有新事件时（比如一直停在某个 App），沿用上次结果
    private var lastPkg = ""

    fun current(context: Context): String {
        val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager
            ?: return lastPkg
        val end = System.currentTimeMillis()
        val events = usm.queryEvents(end - WINDOW_MS, end) ?: return lastPkg

        val e = UsageEvents.Event()
        var pkg = ""
        while (events.hasNextEvent()) {
            events.getNextEvent(e)
            if (e.eventType == UsageEvents.Event.MOVE_TO_FOREGROUND) {
                val name = e.packageName
                if (!name.isNullOrEmpty()) pkg = name
            }
        }
        if (pkg.isNotEmpty()) lastPkg = pkg
        return lastPkg
    }

    /** 桌面包名集合：用来区分「按了 Home 回桌面」和「打开了别的应用」。桌面不该被遮罩盖住 */
    fun homePackages(context: Context): Set<String> {
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        return context.packageManager
            .queryIntentActivities(intent, 0)
            .mapNotNull { it.activityInfo?.packageName }
            .toSet()
    }

    /** 使用情况访问权限是否已授予 */
    fun hasUsagePermission(context: Context): Boolean {
        val ops = context.getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager ?: return false
        val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ops.unsafeCheckOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                context.packageName
            )
        } else {
            @Suppress("DEPRECATION")
            ops.checkOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                context.packageName
            )
        }
        return mode == AppOpsManager.MODE_ALLOWED
    }
}
