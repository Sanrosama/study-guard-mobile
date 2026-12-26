package com.anonymous.studyguardmobile.focus

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import java.util.Locale

/**
 * 全屏遮罩。
 *
 * 为什么用原生 WindowManager 而不是 RN 的 Modal：RN 的 Modal 只能在自家 Activity 里画，
 * 一旦用户切到浏览器就跟着退到后台了。只有 TYPE_APPLICATION_OVERLAY 才能跨应用盖住别人。
 */
class FocusOverlay(private val context: Context) {

    private val wm = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
    private var root: View? = null
    private var headView: TextView? = null
    private var bodyView: TextView? = null
    private var clockView: TextView? = null
    private var footView: TextView? = null
    private var target = ""

    fun isShowing(): Boolean = root != null

    /** 每秒刷新倒计时，不重建窗口 */
    fun tick(remainMs: Long) {
        clockView?.text = formatMs(remainMs)
    }

    fun show(
        appLabel: String,
        personaName: String,
        remainMs: Long,
        fatal: Boolean,
        failCount: Int,
        failLimit: Int
    ) {
        if (!Settings.canDrawOverlays(context)) return

        // 已经盖着：只换文案，避免重建窗口导致闪烁
        if (root != null) {
            applyText(appLabel, personaName, fatal, failCount, failLimit)
            tick(remainMs)
            return
        }

        val dp = context.resources.displayMetrics.density
        fun d(v: Int) = (v * dp).toInt()

        val wrap = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            // 必须是不透明色：0xF2 这种高 alpha 在部分渲染器上混合不到位，
            // 目标应用的字会隐隐透出来，既难看也容易让人以为没被拦住
            setBackgroundColor(0xFF13141A.toInt())
            setPadding(d(30), d(56), d(30), d(56))
            // 吃掉所有点击，避免漏到下面的应用
            isClickable = true
            isFocusable = true
        }

        val dot = View(context).apply {
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(0xFFE5484D.toInt())
            }
        }
        wrap.addView(dot, LinearLayout.LayoutParams(d(10), d(10)).apply { bottomMargin = d(22) })

        headView = TextView(context).apply {
            setTextColor(0xFFFFFFFF.toInt())
            textSize = 23f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            gravity = Gravity.CENTER
        }
        wrap.addView(headView)

        bodyView = TextView(context).apply {
            setTextColor(0xFFB9BECC.toInt())
            textSize = 14f
            gravity = Gravity.CENTER
            setLineSpacing(d(4).toFloat(), 1f)
        }
        wrap.addView(
            bodyView,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = d(12) }
        )

        clockView = TextView(context).apply {
            setTextColor(0xFFFFFFFF.toInt())
            textSize = 46f
            typeface = Typeface.MONOSPACE
            letterSpacing = 0.04f
            gravity = Gravity.CENTER
        }
        wrap.addView(
            clockView,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = d(26) }
        )

        val back = TextView(context).apply {
            text = "回到督学"
            setTextColor(0xFF13141A.toInt())
            textSize = 16f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            gravity = Gravity.CENTER
            setPadding(d(38), d(15), d(38), d(15))
            background = GradientDrawable().apply {
                cornerRadius = d(26).toFloat()
                setColor(0xFFFFFFFF.toInt())
            }
            setOnClickListener {
                hide()
                val intent = Intent(context, Class.forName("com.anonymous.studyguardmobile.MainActivity"))
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                try {
                    context.startActivity(intent)
                } catch (e: Exception) {
                    // 个别系统禁止后台拉起 Activity，忽略即可，用户自己点图标也能回
                }
            }
        }
        wrap.addView(
            back,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = d(34) }
        )

        footView = TextView(context).apply {
            setTextColor(0xFF6E7380.toInt())
            textSize = 12f
            gravity = Gravity.CENTER
        }
        wrap.addView(
            footView,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = d(26) }
        )

        // 状态栏/导航栏不在遮罩之上，靠 insets 让内容避开它们
        ViewCompat.setOnApplyWindowInsetsListener(wrap) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            v.setPadding(d(30), bars.top + d(40), d(30), bars.bottom + d(40))
            insets
        }

        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        else
            @Suppress("DEPRECATION") WindowManager.LayoutParams.TYPE_PHONE

        // 用绝对像素而不是 MATCH_PARENT：TYPE_APPLICATION_OVERLAY 在部分系统上会把
        // MATCH_PARENT 解释成内容高度，导致遮罩只盖住上半屏，底下露出目标应用
        val dm = context.resources.displayMetrics
        val params = WindowManager.LayoutParams(
            dm.widthPixels,
            dm.heightPixels,
            type,
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
            android.graphics.PixelFormat.TRANSLUCENT
        ).apply { gravity = Gravity.TOP or Gravity.START }

        applyText(appLabel, personaName, fatal, failCount, failLimit)
        tick(remainMs)

        try {
            wm.addView(wrap, params)
            root = wrap
            target = appLabel
        } catch (e: Exception) {
            root = null
        }
    }

    private fun applyText(appLabel: String, personaName: String, fatal: Boolean, failCount: Int, failLimit: Int) {
        headView?.text = if (fatal) "这一轮已经作废" else "现在还不该打开它"
        // 每行都压短：遮罩宽度只有一屏，写长了会折出半个字，非常难看
        bodyView?.text = if (fatal) {
            "$appLabel 不在白名单里，离开太久了\n本轮不记时长，回去重新开始"
        } else {
            "$appLabel 不在白名单里\n专注结束前，只放行你勾过的应用"
        }
        footView?.text = if (fatal) {
            "深度模式 · 破功 $failCount / $failLimit 次"
        } else {
            "白名单模式 · $personaName 在看着"
        }
        target = appLabel
    }

    fun hide() {
        val v = root ?: return
        try {
            wm.removeView(v)
        } catch (e: Exception) {
            // 窗口可能已被系统回收，忽略
        }
        root = null
    }

    private fun formatMs(ms: Long): String {
        val t = (ms / 1000).coerceAtLeast(0)
        return String.format(Locale.US, "%02d:%02d", t / 60, t % 60)
    }
}
