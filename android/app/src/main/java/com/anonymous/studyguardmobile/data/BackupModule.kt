package com.anonymous.studyguardmobile.data

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.ByteArrayOutputStream
import java.io.OutputStreamWriter

/**
 * 全量备份文件读写桥（模块名 SGBackupFile）。
 *
 * 用 Android 系统文件选择器（SAF）让用户自己选保存位置和要恢复的 .json 文件：
 *   - 零第三方依赖、不需要存储读写权限；
 *   - 写文件用 "wt" 截断模式，避免覆盖旧文件时残留旧尾巴导致 JSON 解析失败；
 *   - 读文件上限 20MB，防止误选超大文件撑爆内存；
 *   - 读写在后台线程执行，Promise 在主线程回调。
 */
class BackupModule(private val ctx: ReactApplicationContext) :
    ReactContextBaseJavaModule(ctx), ActivityEventListener {

    companion object {
        private const val REQ_SAVE = 0x5B71
        private const val REQ_OPEN = 0x5B72
        private const val MAX_READ_BYTES = 20 * 1024 * 1024
    }

    private var pendingSave: Promise? = null
    private var pendingSaveContent: String = ""
    private var pendingOpen: Promise? = null
    private val mainHandler = Handler(Looper.getMainLooper())

    init {
        ctx.addActivityEventListener(this)
    }

    override fun getName() = "SGBackupFile"

    override fun invalidate() {
        try {
            ctx.removeActivityEventListener(this)
        } catch (_: Exception) {
        }
        pendingSave?.reject("canceled", "模块已释放")
        pendingSave = null
        pendingOpen?.reject("canceled", "模块已释放")
        pendingOpen = null
        super.invalidate()
    }

    @ReactMethod
    fun saveTextFile(fileName: String, content: String, promise: Promise) {
        if (pendingSave != null || pendingOpen != null) {
            promise.reject("busy", "上一个文件操作还没完成，请稍后再试")
            return
        }
        val activity = ctx.currentActivity
        if (activity == null) {
            promise.reject("no_activity", "当前窗口不可用，请稍后再试")
            return
        }
        pendingSave = promise
        pendingSaveContent = content
        mainHandler.post {
            try {
                val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "application/json"
                    putExtra(Intent.EXTRA_TITLE, fileName)
                }
                activity.startActivityForResult(intent, REQ_SAVE)
            } catch (e: Exception) {
                val p = pendingSave
                pendingSave = null
                p?.reject("open_save_failed", e)
            }
        }
    }

    @ReactMethod
    fun openTextFile(promise: Promise) {
        if (pendingSave != null || pendingOpen != null) {
            promise.reject("busy", "上一个文件操作还没完成，请稍后再试")
            return
        }
        val activity = ctx.currentActivity
        if (activity == null) {
            promise.reject("no_activity", "当前窗口不可用，请稍后再试")
            return
        }
        pendingOpen = promise
        mainHandler.post {
            try {
                val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    // 部分设备把 .json 标成 application/octet-stream，放宽类型保证备份文件一定点得开
                    type = "*/*"
                }
                activity.startActivityForResult(intent, REQ_OPEN)
            } catch (e: Exception) {
                val p = pendingOpen
                pendingOpen = null
                p?.reject("open_picker_failed", e)
            }
        }
    }

    override fun onNewIntent(intent: Intent) {}

    override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
        when (requestCode) {
            REQ_SAVE -> {
                val p = pendingSave ?: return
                val text = pendingSaveContent
                pendingSave = null
                pendingSaveContent = ""
                val uri: Uri? = data?.data
                if (resultCode != Activity.RESULT_OK || uri == null) {
                    p.resolve(Arguments.createMap().apply { putBoolean("saved", false) })
                    return
                }
                Thread {
                    try {
                        ctx.contentResolver.openOutputStream(uri, "wt")?.use { out ->
                            OutputStreamWriter(out, Charsets.UTF_8).use { it.write(text) }
                        } ?: throw IllegalStateException("无法打开保存位置")
                        p.resolve(Arguments.createMap().apply { putBoolean("saved", true) })
                    } catch (e: Exception) {
                        p.reject("save_failed", e.message ?: "写入文件失败", e)
                    }
                }.start()
            }
            REQ_OPEN -> {
                val p = pendingOpen ?: return
                pendingOpen = null
                val uri: Uri? = data?.data
                if (resultCode != Activity.RESULT_OK || uri == null) {
                    p.resolve(Arguments.createMap().apply {
                        putBoolean("canceled", true)
                        putString("content", "")
                    })
                    return
                }
                Thread {
                    try {
                        val bytes = readLimited(uri)
                        p.resolve(Arguments.createMap().apply {
                            putBoolean("canceled", false)
                            putString("content", String(bytes, Charsets.UTF_8))
                        })
                    } catch (e: Exception) {
                        p.reject("read_failed", e.message ?: "读取文件失败", e)
                    }
                }.start()
            }
        }
    }

    private fun readLimited(uri: Uri): ByteArray {
        val input = ctx.contentResolver.openInputStream(uri)
            ?: throw IllegalStateException("无法读取所选文件")
        input.use { ins ->
            val buf = ByteArray(16 * 1024)
            val out = ByteArrayOutputStream()
            var total = 0
            while (true) {
                val n = ins.read(buf)
                if (n < 0) break
                total += n
                if (total > MAX_READ_BYTES) throw IllegalStateException("文件太大（超过 20MB），不像是督学的备份文件")
                out.write(buf, 0, n)
            }
            return out.toByteArray()
        }
    }
}
