package com.anonymous.studyguardmobile.voice

import android.Manifest
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.PermissionAwareActivity
import com.facebook.react.modules.core.PermissionListener

/**
 * 语音输入模块（模块名 SGVoiceInput）：直接调用 Android 系统 SpeechRecognizer。
 *
 * 与守护模块一致，刻意不用 NativeEventEmitter（bridgeless 新架构下事件通道兼容层不稳），
 * 而是原生保存当前状态（status / partial / final / error + 递增 seq），JS 每 150ms 轮询一次。
 * 识别结果由前端填进输入框，绝不自动发送。
 */
class VoiceInputModule(private val ctx: ReactApplicationContext) :
    ReactContextBaseJavaModule(ctx), PermissionListener {

    companion object {
        const val MODULE_NAME = "SGVoiceInput"
        private const val REQ_RECORD_AUDIO = 0x5A31
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private var recognizer: SpeechRecognizer? = null

    // 以下状态变量统一在主线程读写
    private var status = "idle" // idle | listening | processing | done | error | cancelled
    private var partial = ""
    private var finalText = ""
    private var errorMsg = ""
    private var seq = 0L
    private var pendingStartPromise: Promise? = null

    override fun getName(): String = MODULE_NAME

    private fun bump(s: String) {
        status = s
        seq++
    }

    private fun hasRecordPermission(): Boolean =
        ContextCompat.checkSelfPermission(ctx, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED

    @ReactMethod
    fun getStatus(promise: Promise) {
        mainHandler.post {
            val avail = try {
                SpeechRecognizer.isRecognitionAvailable(ctx)
            } catch (_: Throwable) {
                false
            }
            val map = Arguments.createMap()
            map.putBoolean("available", avail)
            map.putBoolean("permissionGranted", hasRecordPermission())
            promise.resolve(map)
        }
    }

    @ReactMethod
    fun getState(promise: Promise) {
        mainHandler.post {
            promise.resolve(buildStateMap())
        }
    }

    private fun buildStateMap() = Arguments.createMap().apply {
        putString("status", status)
        putString("partial", partial)
        putString("finalText", finalText)
        putString("error", errorMsg)
        putDouble("seq", seq.toDouble())
    }

    @ReactMethod
    fun start(promise: Promise) {
        mainHandler.post {
            if (status == "listening" || status == "processing") {
                promise.reject("busy", "已经在录音了，请先说完整句话或点停止")
                return@post
            }
            if (!hasRecordPermission()) {
                val activity = ctx.currentActivity
                if (activity is PermissionAwareActivity) {
                    pendingStartPromise = promise
                    try {
                        activity.requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQ_RECORD_AUDIO, this)
                    } catch (e: Exception) {
                        pendingStartPromise = null
                        promise.reject("permission_request_failed", "无法弹出麦克风权限请求：${e.message}", e)
                    }
                } else {
                    promise.reject("mic_permission_denied", "缺少麦克风权限，请在系统设置里允许本应用使用麦克风")
                }
                return@post
            }
            beginListening(promise)
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<String>,
        grantResults: IntArray
    ): Boolean {
        if (requestCode != REQ_RECORD_AUDIO) return false
        val p = pendingStartPromise ?: return true
        pendingStartPromise = null
        if (grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            mainHandler.post { beginListening(p) }
        } else {
            promiseResolveDenied(p)
        }
        return true
    }

    private fun promiseResolveDenied(p: Promise) {
        p.reject("mic_permission_denied", "麦克风权限被拒绝：语音输入需要麦克风权限（可在系统设置中开启）")
    }

    private fun createSessionRecognizer(): SpeechRecognizer {
        val sr = SpeechRecognizer.createSpeechRecognizer(ctx)
        recognizer = sr
        sr.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) { bump("listening") }
            override fun onBeginningOfSpeech() { bump("listening") }
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {
                // 仍在等最终结果；如果已是取消态不要覆盖
                if (status == "listening") bump("processing")
            }

            override fun onError(error: Int) {
                val msg = when (error) {
                    SpeechRecognizer.ERROR_NO_MATCH -> "没听清说了什么，靠近一点说清楚再试一次"
                    SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "没听到声音，可能说话太短了"
                    SpeechRecognizer.ERROR_AUDIO -> "麦克风录音异常，可能被其他应用占用"
                    SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT ->
                        "语音服务连不上网络（部分手机系统识别走云端），请检查网络或改用键盘自带语音输入"
                    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "缺少麦克风权限，请在系统设置中允许"
                    SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "语音识别服务忙，稍等一下再点"
                    SpeechRecognizer.ERROR_SERVER, SpeechRecognizer.ERROR_SERVER_DISCONNECTED ->
                        "本机系统语音识别服务不可用，建议直接用手机键盘上的麦克风语音输入"
                    SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED, SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE ->
                        "本机语音服务暂不支持中文识别，建议用键盘自带语音输入"
                    SpeechRecognizer.ERROR_CLIENT -> {
                        // 主动 cancel/stop 有时也会回调 CLIENT；若已有文字则不算错误
                        if (finalText.isNotEmpty() || partial.isNotEmpty()) return
                        "语音识别已中断"
                    }
                    else -> "语音识别出错（错误码 $error），建议用键盘自带的麦克风输入"
                }
                errorMsg = msg
                bump("error")
                cleanupRecognizer()
            }

            override fun onResults(results: Bundle?) {
                val t = extractBest(results)
                if (!t.isNullOrBlank()) {
                    finalText = t
                    partial = t
                    bump("done")
                } else if (partial.isNotBlank()) {
                    finalText = partial
                    bump("done")
                } else {
                    errorMsg = "没听清刚才那句话，靠近一点再试一次吧"
                    bump("error")
                }
                cleanupRecognizer()
            }

            override fun onPartialResults(partialResults: Bundle?) {
                val t = extractBest(partialResults)
                if (!t.isNullOrBlank()) {
                    partial = t
                    seq++
                }
            }

            override fun onEvent(eventType: Int, params: Bundle?) {}
        })
        return sr
    }

    private fun extractBest(bundle: Bundle?): String? {
        val list = bundle?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
        return list?.firstOrNull { !it.isNullOrBlank() }
    }

    private fun beginListening(promise: Promise) {
        try {
            if (!SpeechRecognizer.isRecognitionAvailable(ctx)) {
                promise.reject(
                    "asr_unavailable",
                    "这台手机没有可用的系统语音识别服务（精简 ROM 较常见），可以直接用手机键盘自带的麦克风输入。"
                )
                return
            }
            cleanupRecognizer()
            partial = ""
            finalText = ""
            errorMsg = ""
            val sr = createSessionRecognizer()
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, "zh-CN")
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "zh-CN")
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, ctx.packageName)
            }
            sr.startListening(intent)
            bump("listening")
            promise.resolve(buildStateMap())
        } catch (e: ActivityNotFoundException) {
            cleanupRecognizer()
            promise.reject("asr_unavailable", "本机找不到语音识别服务，请用键盘自带的语音输入", e)
        } catch (e: Exception) {
            cleanupRecognizer()
            promise.reject("asr_start_failed", "启动语音识别失败：${e.message ?: "未知原因"}", e)
        }
    }

    @ReactMethod
    fun stop(promise: Promise) {
        mainHandler.post {
            try {
                if (recognizer != null && status == "listening") {
                    bump("processing")
                    recognizer?.stopListening()
                }
                promise.resolve(buildStateMap())
            } catch (e: Exception) {
                promise.reject("stop_failed", e.message ?: "停止语音识别失败", e)
            }
        }
    }

    @ReactMethod
    fun cancel(promise: Promise) {
        mainHandler.post {
            pendingStartPromise = null
            try { recognizer?.cancel() } catch (_: Exception) {}
            cleanupRecognizer()
            partial = ""
            finalText = ""
            bump("cancelled")
            promise.resolve(true)
        }
    }

    private fun cleanupRecognizer() {
        try { recognizer?.destroy() } catch (_: Exception) {}
        recognizer = null
    }

    override fun invalidate() {
        pendingStartPromise = null
        mainHandler.post {
            try { recognizer?.cancel() } catch (_: Exception) {}
            cleanupRecognizer()
        }
        super.invalidate()
    }
}
