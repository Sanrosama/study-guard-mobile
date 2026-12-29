package com.anonymous.studyguardmobile.cache

import com.facebook.drawee.backends.pipeline.Fresco
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File

/**
 * 应用缓存清理桥（模块名 CacheCleaner）。
 *
 * 与「清除数据」严格区分：
 *   - 只统计/删除 context.cacheDir 和 context.externalCacheDir 里面的子项；
 *   - 绝不触碰 databases/（AsyncStorage 存档与聊天记录）、shared_prefs/、files/ 和 code_cache/；
 *   - dataBytes 只用于界面展示「存档数据占了多少」，不作为清理目标。
 *
 * 目录遍历和删除放在后台线程，避免大缓存卡住 UI 线程。
 */
class CacheCleanerModule(private val ctx: ReactApplicationContext) :
    ReactContextBaseJavaModule(ctx) {

    override fun getName() = "CacheCleaner"

    @ReactMethod
    fun getStorageInfo(promise: Promise) {
        Thread {
            try {
                promise.resolve(
                    Arguments.createMap().apply {
                        putDouble("cacheBytes", cacheBytesNow().toDouble())
                        putDouble("dataBytes", dataBytesNow().toDouble())
                    }
                )
            } catch (e: Exception) {
                promise.reject("CACHE_STAT_FAILED", e.message, e)
            }
        }.start()
    }

    @ReactMethod
    fun clearCache(promise: Promise) {
        Thread {
            try {
                val before = cacheBytesNow()
                deleteChildren(ctx.cacheDir)
                deleteChildren(ctx.externalCacheDir)
                // 顺便释放图片加载库的内存位图缓存；未初始化或已释放时静默跳过
                try {
                    if (Fresco.hasBeenInitialized()) {
                        Fresco.getImagePipeline().clearMemoryCaches()
                    }
                } catch (_: Throwable) {
                    // 忽略
                }
                val after = cacheBytesNow()
                promise.resolve(
                    Arguments.createMap().apply {
                        putDouble("freedBytes", maxOf(0L, before - after).toDouble())
                        // 个别正被网络请求占用的文件可能删不掉，如实返回剩余缓存
                        putDouble("cacheBytes", after.toDouble())
                    }
                )
            } catch (e: Exception) {
                promise.reject("CACHE_CLEAR_FAILED", e.message, e)
            }
        }.start()
    }

    private fun cacheBytesNow(): Long {
        return dirSize(ctx.cacheDir) + dirSize(ctx.externalCacheDir)
    }

    /** AsyncStorage 数据库文件占用（新旧两版库名 RKStorage / AsyncStorage，含 WAL 日志文件） */
    private fun dataBytesNow(): Long {
        val dbDir = ctx.getDatabasePath("RKStorage").parentFile ?: return 0L
        val files = dbDir.listFiles() ?: return 0L
        return files.sumOf { f ->
            val name = f.name
            val isStorageDb = f.isFile && (
                name == "RKStorage" || name == "AsyncStorage" ||
                    name.startsWith("RKStorage-") || name.startsWith("AsyncStorage-")
                )
            if (isStorageDb) runCatching { f.length() }.getOrDefault(0L) else 0L
        }
    }

    private fun dirSize(dir: File?): Long {
        if (dir == null || !dir.exists()) return 0L
        return runCatching {
            dir.walkTopDown()
                .onFail { _, _ -> }
                .filter { it.isFile }
                .fold(0L) { acc, f -> acc + runCatching { f.length() }.getOrDefault(0L) }
        }.getOrDefault(0L)
    }

    private fun deleteChildren(dir: File?) {
        if (dir == null || !dir.isDirectory) return
        val children = runCatching { dir.listFiles() }.getOrNull() ?: return
        for (child in children) {
            runCatching { child.deleteRecursively() }
        }
    }
}
