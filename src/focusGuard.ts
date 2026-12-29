import { NativeModules, PermissionsAndroid, Platform } from 'react-native'

/**
 * 学习模式的原生桥。
 *
 * 三档模式共用「当前前台是哪个应用」这一个信号，区别只在拿到信号之后怎么处理：
 *   light      —— JS 侧用 AppState 记离开时长，不常驻，省电
 *   whitelist  —— 原生前台服务盖遮罩，挡住非白名单应用
 *   deep       —— 同白名单，且离开超过阈值立刻判定本轮作废
 *
 * 所有方法都做了降级：拿不到原生模块（Expo Go、旧安装包）时返回安全默认值，
 * 不让 UI 直接崩掉。
 */

export interface PermState {
  usage: boolean
  overlay: boolean
  notification: boolean
}

export interface AppInfo {
  packageName: string
  label: string
  system: boolean
}

export interface AwayEvent {
  at: number
  awayMs: number
  pkg: string
  label: string
  fatal: boolean
  mode: string
}

export interface WatchConfig {
  mode: string
  whitelist: string[]
  personaName: string
  remainMs: number
  failAfterSec: number
  failLimit: number
}

interface FocusGuardNative {
  checkPermissions(): Promise<PermState>
  openUsageSettings(): Promise<boolean>
  openOverlaySettings(): Promise<boolean>
  listApps(): Promise<AppInfo[]>
  start(config: WatchConfig): Promise<boolean>
  stop(): Promise<boolean>
  isRunning(): Promise<boolean>
  pollEvents(): Promise<AwayEvent[]>
  getAppInfo?(): Promise<AppVersionInfo>
  getKeepAliveStatus?(): Promise<KeepAliveStatus>
  openBatterySettings?(): Promise<boolean>
  openAutoStartSettings?(): Promise<boolean>
}

export interface AppVersionInfo {
  versionName: string
  versionCode: number
  /** 最近一次安装/覆盖更新时间戳（毫秒） */
  installedAt: number
}

export interface KeepAliveStatus {
  batteryOptIgnored: boolean
  brandLabel: string
}

const native: FocusGuardNative | undefined = (NativeModules as Record<string, unknown>)
  .FocusGuard as FocusGuardNative | undefined

export const isSupported = !!native

export async function checkPermissions(): Promise<PermState> {
  if (!native) return { usage: false, overlay: false, notification: false }
  try {
    const r = await native.checkPermissions()
    return {
      usage: !!r?.usage,
      overlay: !!r?.overlay,
      notification: !!r?.notification,
    }
  } catch {
    return { usage: false, overlay: false, notification: false }
  }
}

export async function openUsageSettings(): Promise<boolean> {
  if (!native) return false
  try {
    return await native.openUsageSettings()
  } catch {
    return false
  }
}

export async function openOverlaySettings(): Promise<boolean> {
  if (!native) return false
  try {
    return await native.openOverlaySettings()
  } catch {
    return false
  }
}

/** Android 13+ 前台服务的通知必须拿到 POST_NOTIFICATIONS，否则服务起来也会被静默 */
export async function ensureNotificationPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true
  if (Number(Platform.Version) < 33) return true
  try {
    const granted = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)
    if (granted) return true
    const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)
    return res === PermissionsAndroid.RESULTS.GRANTED
  } catch {
    return false
  }
}

export async function listApps(): Promise<AppInfo[]> {
  if (!native) return []
  try {
    const list = await native.listApps()
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

/** 返回是否真的起了常驻服务。轻度模式不常驻，必然返回 false */
export async function startWatch(cfg: WatchConfig): Promise<boolean> {
  if (!native) return false
  try {
    return await native.start(cfg)
  } catch {
    return false
  }
}

export async function stopWatch(): Promise<void> {
  if (!native) return
  try {
    await native.stop()
  } catch {
    // 停不掉也就算了，下次 start 会覆盖
  }
}

export async function isRunning(): Promise<boolean> {
  if (!native) return false
  try {
    return await native.isRunning()
  } catch {
    return false
  }
}

export async function pollEvents(): Promise<AwayEvent[]> {
  if (!native) return []
  try {
    const list = await native.pollEvents()
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

/** 白名单模式下真正能不能拦住，取决于两个特殊权限 */
export function canEnforce(perm: PermState): boolean {
  return isSupported && perm.usage && perm.overlay
}

/** 旧安装包没有 getAppInfo 时返回 null，由界面显示兜底版本文案 */
export async function getAppVersion(): Promise<AppVersionInfo | null> {
  if (!native?.getAppInfo) return null
  try {
    return await native.getAppInfo()
  } catch {
    return null
  }
}

export async function getKeepAliveStatus(): Promise<KeepAliveStatus> {
  if (!native?.getKeepAliveStatus) return { batteryOptIgnored: false, brandLabel: '' }
  try {
    const r = await native.getKeepAliveStatus()
    return { batteryOptIgnored: !!r?.batteryOptIgnored, brandLabel: r?.brandLabel || '' }
  } catch {
    return { batteryOptIgnored: false, brandLabel: '' }
  }
}

export async function openBatterySettings(): Promise<boolean> {
  if (!native?.openBatterySettings) return false
  try {
    return await native.openBatterySettings()
  } catch {
    return false
  }
}

export async function openAutoStartSettings(): Promise<boolean> {
  if (!native?.openAutoStartSettings) return false
  try {
    return await native.openAutoStartSettings()
  } catch {
    return false
  }
}
