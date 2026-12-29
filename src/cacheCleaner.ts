import { NativeModules } from 'react-native'

/**
 * 缓存统计与清理的原生桥。
 *
 * 与守护模块一样做降级处理：Expo Go 或尚未包含 CacheCleaner 的旧安装包里返回 null，
 * 由界面提示「需安装最新版本」，绝不假装清理成功。
 */
export interface CacheInfo {
  /** 系统缓存目录占用（网络 http-cache、图片磁盘缓存、调试 bundle 临时文件等） */
  cacheBytes: number
  /** AsyncStorage 数据库存档占用（任务/人设/设置/聊天记录），仅供展示，不会被清理 */
  dataBytes: number
}

export interface ClearResult {
  /** 实际释放的字节数 */
  freedBytes: number
  /** 清理后仍剩余的缓存字节数（个别正在使用的临时文件可能暂时删不掉） */
  cacheBytes: number
}

interface CacheCleanerNative {
  getStorageInfo(): Promise<CacheInfo>
  clearCache(): Promise<ClearResult>
}

const native: CacheCleanerNative | undefined = (NativeModules as Record<string, unknown>)
  .CacheCleaner as CacheCleanerNative | undefined

export const isCacheCleanerSupported = !!native

export async function getCacheInfo(): Promise<CacheInfo | null> {
  if (!native) return null
  try {
    const r = await native.getStorageInfo()
    return {
      cacheBytes: Number.isFinite(r?.cacheBytes) ? Math.max(0, r.cacheBytes) : 0,
      dataBytes: Number.isFinite(r?.dataBytes) ? Math.max(0, r.dataBytes) : 0,
    }
  } catch {
    return null
  }
}

export async function clearAppCache(): Promise<ClearResult | null> {
  if (!native) return null
  try {
    const r = await native.clearCache()
    return {
      freedBytes: Number.isFinite(r?.freedBytes) ? Math.max(0, r.freedBytes) : 0,
      cacheBytes: Number.isFinite(r?.cacheBytes) ? Math.max(0, r.cacheBytes) : 0,
    }
  } catch {
    return null
  }
}
