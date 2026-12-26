// 角色包加载器：把自动生成的静态资源表和 pack.json 拼成组件能用的形态
import { actionTiming, framesOf, motionOf } from '../core/pack'
import type { FrameRef, PackMeta, SpriteMotion } from '../core/pack'
import { PACK_FRAMES, PACK_METAS } from './packs.generated'

export interface LoadedPack {
  id: string
  meta: PackMeta
  /** 某动作的全部帧，缺失时退回 idle */
  frames: (action: string) => FrameRef[]
  /** 某动作的播放参数 */
  timing: (action: string) => { fps: number; loop: boolean }
  /** 某动作的微动效 */
  motion: (action: string) => SpriteMotion
  /** 静态头像帧（圆形头像/列表用） */
  avatar: FrameRef | undefined
}

const cache = new Map<string, LoadedPack>()

export function hasPack(id?: string): boolean {
  return !!id && !!PACK_METAS[id]
}

export function getPack(id: string): LoadedPack | undefined {
  const hit = cache.get(id)
  if (hit) return hit
  const meta = PACK_METAS[id]
  const map = PACK_FRAMES[id]
  if (!meta || !map) return undefined
  const pack: LoadedPack = {
    id,
    meta,
    frames: (action) => framesOf(meta, map, action),
    timing: (action) => actionTiming(meta, action),
    motion: (action) => motionOf(meta, action),
    avatar: map[meta.avatar],
  }
  cache.set(id, pack)
  return pack
}

/** 全部可用角色包（人设页/设置页列出来给用户挑） */
export const ALL_PACKS: PackMeta[] = Object.values(PACK_METAS)
