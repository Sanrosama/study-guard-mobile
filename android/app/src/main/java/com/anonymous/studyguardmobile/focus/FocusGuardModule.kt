package com.anonymous.studyguardmobile.focus

import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import java.util.Locale
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import org.json.JSONArray

/**
 * JS 与守护服务之间的桥。
 *
 * 刻意不使用 NativeEventEmitter：新架构（bridgeless）下事件通道的兼容层不稳，
 * 而这里的数据本来就是「回到前台后补账」，轮询足够，还省掉一堆生命周期坑。
 */
class FocusGuardModule(private val ctx: ReactApplicationContext) :
    ReactContextBaseJavaModule(ctx) {

    override fun getName() = "FocusGuard"

    @ReactMethod
    fun checkPermissions(promise: Promise) {
        val usage = ForegroundWatcher.hasUsagePermission(ctx)
        val overlay = Settings.canDrawOverlays(ctx)
        val notification = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ctx.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) ==
                PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
        promise.resolve(
            Arguments.createMap().apply {
                putBoolean("usage", usage)
                putBoolean("overlay", overlay)
                putBoolean("notification", notification)
            }
        )
    }

    /** 跳「使用情况访问权限」设置页，用户必须在这里手动打开开关 */
    @ReactMethod
    fun openUsageSettings(promise: Promise) {
        val ok = try {
            val i = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            ctx.startActivity(i)
            true
        } catch (e: Exception) {
            try {
                val i = Intent(Settings.ACTION_SETTINGS)
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                ctx.startActivity(i)
                true
            } catch (e2: Exception) {
                false
            }
        }
        promise.resolve(ok)
    }

    /** 跳「显示在其他应用上层」设置页。注意这个权限只能手动给，且用户能随时撤回 */
    @ReactMethod
    fun openOverlaySettings(promise: Promise) {
        val ok = try {
            val i = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:${ctx.packageName}")
            )
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            ctx.startActivity(i)
            true
        } catch (e: Exception) {
            false
        }
        promise.resolve(ok)
    }

    /** 枚举可启动的应用，给白名单勾选用 */
    @ReactMethod
    fun listApps(promise: Promise) {
        try {
            val pm = ctx.packageManager
            val probe = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
            val resolved = pm.queryIntentActivities(probe, 0)
            val seen = HashSet<String>()
            val out = Arguments.createArray()
            for (ri in resolved) {
                val pkg = ri.activityInfo?.packageName ?: continue
                if (pkg == ctx.packageName) continue
                if (!seen.add(pkg)) continue
                val appInfo = ri.activityInfo.applicationInfo
                val label = try {
                    pm.getApplicationLabel(appInfo).toString()
                } catch (e: Exception) {
                    pkg
                }
                val system = (appInfo.flags and ApplicationInfo.FLAG_SYSTEM) != 0
                out.pushMap(
                    Arguments.createMap().apply {
                        putString("packageName", pkg)
                        putString("label", label)
                        putBoolean("system", system)
                    }
                )
            }
            promise.resolve(out)
        } catch (e: Exception) {
            promise.reject("list_failed", e)
        }
    }

    /**
     * 启动守护。轻度模式不起服务（省电，离开时长交给 JS 的 AppState 算），
     * 白名单/深度必须常驻，否则抓不到切出。
     */
    @ReactMethod
    fun start(config: ReadableMap, promise: Promise) {
        try {
            val mode = if (config.hasKey("mode")) config.getString("mode") ?: "light" else "light"
            if (mode == "light") {
                stopService()
                promise.resolve(false)
                return
            }

            val intent = Intent(ctx, FocusWatchService::class.java).apply {
                action = FocusWatchService.ACTION_START
                putExtra("mode", mode)
                putExtra("personaName", if (config.hasKey("personaName")) config.getString("personaName") else "督学")
                putExtra("remainMs", if (config.hasKey("remainMs")) config.getDouble("remainMs").toLong() else 25 * 60_000L)
                putExtra("failAfterSec", if (config.hasKey("failAfterSec")) config.getInt("failAfterSec") else 15)
                putExtra("failLimit", if (config.hasKey("failLimit")) config.getInt("failLimit") else 3)
                val wl = if (config.hasKey("whitelist")) config.getArray("whitelist") else null
                val list = ArrayList<String>()
                if (wl != null) {
                    for (i in 0 until wl.size()) {
                        wl.getString(i)?.let { list.add(it) }
                    }
                }
                putExtra("whitelist", list.toTypedArray())
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ctx.startForegroundService(intent)
            } else {
                ctx.startService(intent)
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("start_failed", e)
        }
    }

    @ReactMethod
    fun stop(promise: Promise) {
        stopService()
        promise.resolve(true)
    }

    private fun stopService() {
        try {
            ctx.stopService(Intent(ctx, FocusWatchService::class.java))
        } catch (e: Exception) {
            // 服务本来就没跑
        }
        val prefs = ctx.getSharedPreferences(FocusWatchService.PREFS, Context.MODE_PRIVATE)
        prefs.edit().putBoolean(FocusWatchService.KEY_RUNNING, false).apply()
    }

    @ReactMethod
    fun isRunning(promise: Promise) {
        val prefs = ctx.getSharedPreferences(FocusWatchService.PREFS, Context.MODE_PRIVATE)
        val flag = prefs.getBoolean(FocusWatchService.KEY_RUNNING, false)
        val hb = prefs.getLong(FocusWatchService.KEY_HEARTBEAT, 0L)
        // 心跳 5 秒内更新过才算真的活着：进程被强杀时 onDestroy 可能来不及跑，布尔值会残留 true
        val alive = flag && hb > 0L && System.currentTimeMillis() - hb < 5_000L
        if (flag && !alive) {
            prefs.edit().putBoolean(FocusWatchService.KEY_RUNNING, false).apply()
        }
        promise.resolve(alive)
    }

    /** 读取真实安装包版本与最近安装/更新时间（用来替代界面里写死的版本号） */
    @ReactMethod
    fun getAppInfo(promise: Promise) {
        try {
            val pi = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                ctx.packageManager.getPackageInfo(
                    ctx.packageName,
                    android.content.pm.PackageManager.PackageInfoFlags.of(0)
                )
            } else {
                @Suppress("DEPRECATION")
                ctx.packageManager.getPackageInfo(ctx.packageName, 0)
            }
            val code = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                pi.longVersionCode
            } else {
                @Suppress("DEPRECATION")
                pi.versionCode.toLong()
            }
            promise.resolve(
                Arguments.createMap().apply {
                    putString("versionName", pi.versionName ?: "")
                    putDouble("versionCode", code.toDouble())
                    putDouble("installedAt", pi.lastUpdateTime.toDouble())
                }
            )
        } catch (e: Exception) {
            promise.reject("app_info_failed", e)
        }
    }

    /** 电池优化白名单状态与厂商识别（自启动没有统一 API，只能按厂商引导） */
    @ReactMethod
    fun getKeepAliveStatus(promise: Promise) {
        val ignoring = try {
            val pm = ctx.getSystemService(Context.POWER_SERVICE) as? PowerManager
            pm?.isIgnoringBatteryOptimizations(ctx.packageName) == true
        } catch (e: Exception) {
            false
        }
        val brand = (Build.MANUFACTURER ?: "").lowercase(Locale.ROOT)
        val brandLabel = when {
            brand.contains("xiaomi") || brand.contains("redmi") -> "小米/红米"
            brand.contains("huawei") || brand.contains("honor") -> "华为/荣耀"
            brand.contains("oppo") || brand.contains("oneplus") || brand.contains("realme") -> "OPPO/一加/realme"
            brand.contains("vivo") || brand.contains("iqoo") -> "vivo/iQOO"
            brand.contains("samsung") -> "三星"
            else -> Build.MANUFACTURER ?: "Android"
        }
        promise.resolve(
            Arguments.createMap().apply {
                putBoolean("batteryOptIgnored", ignoring)
                putString("brandLabel", brandLabel)
            }
        )
    }

    /** 申请忽略电池优化（优先弹系统直达确认框，不支持则退到电池优化列表页） */
    @ReactMethod
    fun openBatterySettings(promise: Promise) {
        val pkgUri = Uri.parse("package:${ctx.packageName}")
        val candidates = listOf(
            Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkgUri),
            Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
        )
        var ok = false
        for (i in candidates) {
            try {
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                if (i.resolveActivity(ctx.packageManager) != null) {
                    ctx.startActivity(i)
                    ok = true
                    break
                }
            } catch (e: Exception) {
                // 换下一个兜底页
            }
        }
        promise.resolve(ok)
    }

    /** 尽量直达本机厂商的「自启动管理」，找不到则退回应用详情页 */
    @ReactMethod
    fun openAutoStartSettings(promise: Promise) {
        val brand = (Build.MANUFACTURER ?: "").lowercase(Locale.ROOT)
        val byBrand = when {
            brand.contains("xiaomi") || brand.contains("redmi") -> listOf(
                Intent().setClassName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity")
            )
            brand.contains("huawei") || brand.contains("honor") -> listOf(
                Intent().setClassName("com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"),
                Intent().setClassName("com.huawei.systemmanager", "com.huawei.systemmanager.appcontrol.activity.StartupAppControlActivity")
            )
            brand.contains("oppo") || brand.contains("oneplus") || brand.contains("realme") -> listOf(
                Intent().setClassName("com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"),
                Intent().setClassName("com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity"),
                Intent().setClassName("com.oplus.safecenter", "com.oplus.safecenter.permission.startup.StartupAppListActivity")
            )
            brand.contains("vivo") || brand.contains("iqoo") -> listOf(
                Intent().setClassName("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"),
                Intent().setClassName("com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity")
            )
            brand.contains("samsung") -> listOf(
                Intent().setClassName("com.samsung.android.lool", "com.samsung.android.sm.ui.battery.BatteryActivity")
            )
            else -> emptyList()
        }
        val fallback = Intent(
            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.parse("package:${ctx.packageName}")
        )
        val candidates = byBrand + fallback
        var ok = false
        for (i in candidates) {
            try {
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                if (i.resolveActivity(ctx.packageManager) != null) {
                    ctx.startActivity(i)
                    ok = true
                    break
                }
            } catch (e: Exception) {
                // 某些 ROM 隐藏了目标 Activity，继续尝试下一个
            }
        }
        promise.resolve(ok)
    }

    /** 取走累积的离开/破功事件，取完即清空 */
    @ReactMethod
    fun pollEvents(promise: Promise) {
        val prefs = ctx.getSharedPreferences(FocusWatchService.PREFS, Context.MODE_PRIVATE)
        val raw = prefs.getString(FocusWatchService.KEY_EVENTS, "[]") ?: "[]"
        prefs.edit().putString(FocusWatchService.KEY_EVENTS, "[]").apply()
        try {
            val src = JSONArray(raw)
            val out = Arguments.createArray()
            for (i in 0 until src.length()) {
                val o = src.getJSONObject(i)
                out.pushMap(
                    Arguments.createMap().apply {
                        putDouble("at", o.optLong("at").toDouble())
                        putDouble("awayMs", o.optLong("awayMs").toDouble())
                        putString("pkg", o.optString("pkg"))
                        putString("label", o.optString("label"))
                        putBoolean("fatal", o.optBoolean("fatal"))
                        putString("mode", o.optString("mode"))
                    }
                )
            }
            promise.resolve(out)
        } catch (e: Exception) {
            promise.resolve(Arguments.createArray())
        }
    }
}
