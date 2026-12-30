# 督学 Study Guard · 移动端

一个本地优先的 Android 专注 / 自律辅助应用：用番茄钟组织学习节奏，靠人设台词陪着进入状态，并提供三档应用守护，在专注期间拦截离开行为。

> **开发说明**：本项目在开发过程中使用了 AI 辅助编程工具，参与部分代码编写、重构、调试与文档撰写；功能取舍、素材与最终代码由作者确认并负责。

## 功能

- **专注计时**：专注 / 短休 / 长休循环，支持暂停、跳过、重置；提供全屏专注界面。
- **督学人设**：多个人设可切换、可自定义，按场景（开场、开始、专注中、打断、结算）说不同台词；使用内置头像，代码同时预留了角色帧动画素材包的加载能力（仓库不随附第三方素材）。
- **AI 督学**：可配置兼容 Chat Completions 的接口与模型，未配置时给出引导；密钥只保存在本机。
- **语音输入与紧凑输入栏**：聊天页底部是圆角一体化输入盒（文字在上，右下小圆 `↑` 发送键 + 麦克风键）；麦克风调用系统 `SpeechRecognizer`（原生模块 `SGVoiceInput`，轮询取状态不依赖 bridgeless 事件通道），支持实时部分结果预览，识别文字先填进输入框确认后再发送。无系统识别服务或权限被拒时给出明确提示，也可直接用手机键盘自带的语音输入。
- **长期记忆与主动关心**：人设页可维护「她记住的事」（可选自动提炼）；聊天上下文自动附带今日专注、今日摸鱼次数与连续打卡天数；每天首次打开聊天发一条角色口吻的开局问候（按天去重）；最近 50 条聊天记录保存在本机重启不丢。
- **人设导入导出与历史快照**：人设卡支持导出 JSON（系统分享）与粘贴 JSON 导入（自动清洗校验、强制新建不覆盖原卡，格式与桌面版通用）；自建人设覆盖保存或删除前自动保留最近 10 份快照，可在人设页一键恢复。
- **一键清除缓存**：「我的 → 清除缓存」实时显示缓存大小并弹窗确认，仅清理 `cacheDir` / `externalCacheDir` 临时文件与图片内存缓存，绝不触碰 AsyncStorage 数据库（任务、人设、设置、聊天记录与记忆均保留）。
- **全量备份与恢复**：「我的 → 备份与恢复」可导出完整备份（设置含 API Key、自建人设含原 ID、任务、专注记录、摸鱼统计、人设快照与最近 50 条聊天）到系统文件，也支持复制/粘贴文本；恢复前自动留存「恢复前快照」，可一键找回并双向切换。
- **真实版本号与守护保活**：「我的 → 关于督学」读取系统 PackageInfo 的真实版本与构建号；学习模式设置内提供「忽略电池优化」一键弹窗与厂商自启动设置引导；守护前台服务改为 `START_STICKY` + 会话参数/截止时间持久化 + 5 秒心跳存活判断，被系统回收后按原剩余时间恢复，专注页能识别守护被停并一键重启。
- **任务清单**：添加、勾选、删除任务，可带预计时长，选定后开始专注。
- **统计**：今日专注时长、专注轮次与历史记录。
- **三档守护**（需开启「锁屏与守护」总开关）：

  | 模式 | 行为 | 是否常驻 |
  | --- | --- | --- |
  | 轻度模式 | 不拦截；回到应用时提示刚刚离开了多久 | 否 |
  | 白名单模式 | 非白名单应用切到前台时盖上遮罩；白名单内应用与桌面放行 | 是 |
  | 深度模式 | 与白名单相同，且离开超过阈值即判定本轮作废；累计达到上限会清掉当日专注记录 | 是 |

- **本地优先**：设置、任务、专注记录全部保存在本机，不上传服务器（AI 督学仅在用户主动提问时请求用户自行配置的接口）。

## 技术栈

- Expo 58 / React Native 0.88（新架构）/ React 19 / TypeScript（strict）
- `react-native-svg`、`react-native-safe-area-context`、`@react-native-async-storage/async-storage`
- Android 原生：Kotlin（前台服务 + `UsageStatsManager` + 悬浮窗遮罩）

## 目录结构

```
App.tsx                 入口与五个页签壳（专注 / 督学 / 任务 / 统计 / 我的）
src/store.tsx           全局状态：计时、任务、统计、存档、守护编排
src/views/              五个页面、锁屏遮罩；设置子页在 src/views/settings/
src/components/         通用按钮、头像、角色帧动画、Tab 图标、页头等
src/focusGuard.ts       学习模式守护 JS 侧原生桥与降级
src/cacheCleaner.ts     缓存统计与清理 JS 侧原生桥与降级
src/backupFile.ts       全量备份文件 SAF 读写原生桥（SGBackupFile）与降级
src/core/backup.ts      全量备份构建与逐字段清洗校验（纯函数，可在 Node 单测）
src/core/chatSync.ts    恢复备份后向常驻 ChatView 同步聊天记录的事件总线
src/core/               类型、台词、AI 请求、格式化、素材包规则
src/data/               内置人设与默认设置
assets/                 图标与头像
android/                Android 工程；原生守护在
                        android/app/src/main/java/com/anonymous/studyguardmobile/focus/
scripts/                开发辅助脚本（本地模拟 AI 服务、打包辅助等）
```

## 运行

环境：Node.js 18+、Android 端需要 JDK 17 与 Android SDK，并配置好 `JAVA_HOME`、`ANDROID_HOME`。

原生守护模块是手写的 Kotlin 代码，直接保存在 `android/` 目录里。因此请统一走下面的 Gradle 脚本构建：**不要执行 `expo prebuild --clean`，也不要直接运行 `expo run:android`**，避免 Expo 模板同步覆盖手改的原生配置。Expo Go 不含这些原生模块，不能使用。

检查与本地测试：

```bash
npm install
npm run typecheck    # TypeScript 类型检查
npm run test:agent   # AI prompt、计划抽取与本地台词抽取的测试（自动启动 mock 服务，不需要真实密钥）
npm run test:parity  # 与同级目录 study-guard 做提示词/记忆纯函数逐字一致性自检（需两端在同一父目录）
```

方式一：打独立 Release APK（不依赖电脑上的开发服务器，日常自用推荐）

```bash
npm run build:apk
# 产物在 android/app/build/outputs/apk/release/app-release.apk，用 adb install -r 安装即可
```

- **真机与模拟器通用**：`android/gradle.properties` 默认配置 `reactNativeArchitectures=arm64-v8a,x86_64`，打出的 APK 同时包含真机（ARM64）与模拟器（x86_64）原生库；如需单架构减小体积可临时改为 `-PreactNativeArchitectures=arm64-v8a`。
- **Windows 长路径已自动规避**：`android/app/build.gradle` 在 Windows 且工程路径较深时自动把 CMake 暂存目录放到短路径 `D:\sg-cxx`（可用 `-PsgCxxDir=...` 或环境变量 `SG_CXX_BUILD_DIR` 覆盖），同时 `defaultConfig` 传入 `-DCMAKE_OBJECT_PATH_MAX=200` 让 CMake 对过长对象文件路径做哈希缩短，无需手动把工程拷到短目录，也无需开启系统 `LongPathsEnabled` 或管理员权限。
- 当前 Release 使用 `signingConfigs.debug` 签名，覆盖安装旧版本时签名一致，直接安装不会丢数据；若之前装过签名不同的包需先卸载（卸载会清空本地数据，卸载前请先在 App 内导出全量备份）。

方式二：连接模拟器 / 真机调试 JS（Debug 包运行时要连着 Metro）

```bash
npm run start        # 终端 A：先启动 Expo 开发服务器
npm run android      # 终端 B：通过 Gradle 构建 Debug 包并安装到已连接的设备
```

## Android 权限

| 权限 | 用途 | 说明 |
| --- | --- | --- |
| 使用情况访问（`PACKAGE_USAGE_STATS`） | 判断当前前台应用 | 需在系统设置「使用情况访问」中手动开启 |
| 显示在其他应用上层（`SYSTEM_ALERT_WINDOW`） | 显示守护遮罩 | 需在系统设置「显示在其他应用上层」中手动开启 |
| 通知（`POST_NOTIFICATIONS`，Android 13+） | 前台服务常驻通知 | 应用内申请 |
| 查询已安装应用（`QUERY_ALL_PACKAGES`） | 白名单勾选应用列表 | 安装时授予 |
| 请求忽略电池优化（`REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`） | 在设置页一键拉起系统白名单授权弹窗，降低守护服务被省电策略杀死的概率 | 用户在系统弹窗确认授予 |
| 录音（`RECORD_AUDIO`） | 聊天页语音输入调用系统语音识别 | 点麦克风时弹窗申请 |

当「使用情况访问」或「悬浮窗」任一未开启时，白名单与深度模式不会启动守护，应用内会如实显示未在守护状态，不做假守护。

## 使用边界

- 本应用面向**自律**场景，防的是手滑切到别的应用，**不是对抗性的家长管控**：强行停止、多任务划掉、清除应用数据、撤销权限、小窗 / 分屏、系统级弹窗等都可以绕过。
- 不同厂商 ROM 的后台保活策略会影响守护服务的存活，长时间离开前建议先在真机上确认。
- 深度模式的离开阈值（默认 15 秒）、破功次数上限（默认 3 次）与最短离开时长（3 秒）为内置默认值。
- 当前为个人自用版本：AI 模块有本地测试脚本（`npm run test:agent`），计时与界面尚未接入自动化测试，也未配置正式发布签名；数据仅保存在本机。

## 声明

**AI 辅助开发**：本项目在开发过程中使用了 AI 辅助编程工具，参与部分代码编写、重构、调试与文档撰写。功能取舍、数据与最终代码均由作者确认并负责；AI 工具本身不对项目内容主张任何权利。

**非商业性质**：本项目为个人学习与自用作品，不提供付费内容、广告或内购，不构成商业运营。代码部分以 MIT 许可开源，详见 [LICENSE](LICENSE)。

**第三方素材**：本仓库不包含任何第三方角色素材或素材包；`assets/` 下仅为项目自带的图标与头像。

## 许可

代码采用 MIT 许可，详见 [LICENSE](LICENSE)。
