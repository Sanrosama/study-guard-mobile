package com.anonymous.studyguardmobile.focus

import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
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
        promise.resolve(prefs.getBoolean(FocusWatchService.KEY_RUNNING, false))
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
