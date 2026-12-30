package com.anonymous.studyguardmobile

import android.app.Application
import android.content.res.Configuration

import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.ReactPackage
import com.facebook.react.ReactHost
import com.facebook.react.common.ReleaseLevel
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint

import expo.modules.ApplicationLifecycleDispatcher
import expo.modules.ExpoReactHostFactory

import com.anonymous.studyguardmobile.focus.FocusGuardPackage
import com.anonymous.studyguardmobile.cache.CacheCleanerPackage
import com.anonymous.studyguardmobile.data.BackupPackage
import com.anonymous.studyguardmobile.voice.VoiceInputPackage

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    ExpoReactHostFactory.getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          // 学习模式的原生守护模块：前台服务 + 悬浮窗遮罩，无法 autolink，手动挂上
          add(FocusGuardPackage())
          // 缓存统计与清理模块（只清 cache 目录，不动存档数据库）
          add(CacheCleanerPackage())
          // 全量备份文件的保存/读取（SAF 系统文件选择器）
          add(BackupPackage())
          // 语音输入（调用系统 SpeechRecognizer，结果先填进输入框）
          add(VoiceInputPackage())
        }
    )
  }

  override fun onCreate() {
    super.onCreate()
    DefaultNewArchitectureEntryPoint.releaseLevel = try {
      ReleaseLevel.valueOf(BuildConfig.REACT_NATIVE_RELEASE_LEVEL.uppercase())
    } catch (e: IllegalArgumentException) {
      ReleaseLevel.STABLE
    }
    loadReactNative(this)
    ApplicationLifecycleDispatcher.onApplicationCreate(this)
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    ApplicationLifecycleDispatcher.onConfigurationChanged(this, newConfig)
  }
}
