# AGENTS.md

本文件给协作的 AI / 开发者说明本仓库的真实结构，**以本文件与 README.md 为准**（不要套用 Expo 默认模板的假设）。

## 项目速览

- Expo 58 / React Native 0.88 新架构 / React 19 / TypeScript strict；入口 `App.tsx`，业务源码集中在 `src/`（全局状态在 `src/store.tsx`，纯逻辑在 `src/core/`），只有 `App.tsx`、`index.js` 留在根目录。
- 导航是手写的 5 页签（专注 / 督学 / 任务 / 统计 / 我的），**不是 expo-router**，页面在 `src/views/`，常驻挂载用 `display` 切换。
- `android/` 已纳入版本管理，并且含**手写 Kotlin 原生模块**（`app/src/main/java/com/anonymous/studyguardmobile/focus/`：前台服务、使用情况检测、悬浮窗遮罩、React Native 桥；`.../cache/`：缓存统计与清理模块，只清 `cacheDir`/`externalCacheDir`，严禁删除数据库目录；`.../data/`：`SGBackupFile` 模块，用 SAF 系统文件选择器导入导出全量备份；`.../voice/`：`SGVoiceInput` 模块，封装系统 `SpeechRecognizer` 语音输入，需要 Manifest 的 `RECORD_AUDIO` 权限与 `<queries>` 里声明 `android.speech.RecognitionService`（Android 11+ 包可见性），且新架构下走 `getState` 轮询而非 `NativeEventEmitter`，必须在 `MainApplication.kt` 注册对应 Package）。不要删除或整体重新生成 `android/`；**禁止运行 `expo prebuild --clean` 或 `expo run:android`**（会触发 prebuild 模板同步），统一走 `npm run android`（Gradle `installDebug`）或 `npm run build:apk`（Gradle `assembleRelease`）。
- 本地存档：AsyncStorage，key 为 `study-guard-mobile-v1`（聊天 `study-guard-mobile-chat-v1`，恢复前安全快照 `sg-pre-restore-backup-v1`）；原生事件与运行标记在 SharedPreferences `focus_guard`。守护服务存活判定以 5 秒内 `heartbeat` 时间戳为准，不能只看 `running` 布尔值；`ActivityEventListener.onNewIntent(intent: Intent)` 参数是非空 `Intent`。
- CMake 暂存目录默认走 `D:\sg-cxx`（`build.gradle` 顶层 `externalNativeBuild.cmake.buildStagingDirectory`）配合 `-DCMAKE_OBJECT_PATH_MAX=200` 避免 Windows 260 字符路径报错；修改版本号需同时改 `app.json` 与 `android/app/build.gradle` 的 `versionCode` / `versionName`。
- 公开仓库：不要把 `local-miku` 等本地专有素材/人设并入提交，推送前先扫密钥。

## 命令

```bash
npm install
npm run typecheck      # tsc --noEmit 类型检查
npm run test:agent     # AI 模块本地测试（自带 mock 服务）
npm run start          # Expo 开发服务器（Debug 包调试 JS 时需要同时开着）
npm run build:apk      # Gradle assembleRelease 打独立 APK
npm run android        # Gradle installDebug 装到已连接设备
```

构建 Android 需要 JDK 17 与 Android SDK（`ANDROID_HOME` / `JAVA_HOME`）。模拟器或真机需手动授予「使用情况访问」和「显示在其他应用上层」两个特殊权限。

## 改动约定

- 改完先跑 `npm run typecheck`；改动 `src/core/agent.ts` 时再跑 `npm run test:agent`。
- 原生权限 / 服务行为改动后，用 `adb` 验证：`am start -n com.anonymous.studyguardmobile/.MainActivity`；需要点按 `Text` 的 onPress 时用 `input swipe x y x y 120` 而不是 `input tap`。
- 提交前确认 `git status` 不包含 `node_modules/`、`.expo/`、`android/app/build/`、`.gradle/`、`scripts/.agent-test-out/`。
- 本仓库开发过程中使用了 AI 辅助编程，说明见 README.md。
