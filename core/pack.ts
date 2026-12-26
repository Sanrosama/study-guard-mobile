// 角色包（sg-pack/1）—— 跨端中立的形象资产定义
//
// 设计要点：
// 1. 角色包只描述「形象」，不包含性格/台词。人格是 Persona，形象是 Pack，两者解耦。
// 2. 一个包 = pack.json（元信息 + 动作编排）+ frames/（只保留用得到的帧）。
// 3. 动作按「督学场景」命名，不复用桌面宠物那套行为树：
//      idle   待机（等你开始）
//      focus  专注中陪伴
//      caught 摸鱼被抓
//      cheer  完成一轮
//      walk   走动（桌面桌宠用）
// 4. 帧数组里允许重复同一张图（例如走路 1-2-1-3），编排即数据，不用额外逻辑。
// 5. 帧的引用是相对包根的路径，实际资源由各端解析：手机是 require()，桌面是 URL。

export type PackActionName =
  | 'idle' | 'focus' | 'caught' | 'rest' | 'walk'
  | 'drag1' | 'drag2' | 'drag3'
  | 'fall' | 'land' | 'jump' | 'cheer'

/**
 * 程序化微动效。这类序列帧素材通常每个动作只有一张底图（动作列表多为表情差分，
 * 不能当序列帧轮播，否则就是几个人物立绘在闪），生命感由渲染端补。
 */
export type SpriteMotion = 'none' | 'breathe' | 'sway' | 'bob' | 'shake' | 'bounce'

/** 帧资源句柄：RN 是 require() 返回的数字 id，Web/Electron 是 URL 字符串 */
export type FrameRef = number | string

/** 包内路径（如 frames/shime1.png）→ 当前平台可用的资源句柄 */
export type PackFrameMap = Record<string, FrameRef>

export interface PackAction {
  /** 播放帧率 */
  fps: number
  /** 是否循环；false 时播完停在最后一帧（用于夸奖、被抓这类一次性动作） */
  loop: boolean
  /** 帧路径，按播放顺序 */
  frames: string[]
  /** 微动效，缺省 none（纯静态） */
  motion?: SpriteMotion
}

export interface PackMeta {
  format: 'sg-pack/1'
  id: string
  name: string
  author?: string
  source?: string
  /** 版权/使用范围说明，分享角色包时要带出去 */
  license?: string
  /** 该角色的主题色，切人设时可以直接用 */
  accent: string
  /** 帧已放大倍数：逻辑尺寸 = 像素尺寸 / scale */
  scale: number
  /** 单帧像素尺寸 */
  size: { w: number; h: number }
  /** 单帧逻辑尺寸（dp/pt） */
  logicalSize: { w: number; h: number }
  /** 锚点（0-1），[0.5, 1] = 底部居中，与常见桌面宠物素材的锚点语义一致 */
  anchor: [number, number]
  /** 静态头像用的帧（圆形头像、列表缩略图） */
  avatar: string
  actions: Record<string, PackAction>
}

/** 取出某个动作的帧序列；动作不存在时退回 idle，再没有就返回空数组 */
export function framesOf(meta: PackMeta, map: PackFrameMap, action: string): FrameRef[] {
  const a = meta.actions[action] ?? meta.actions.idle
  if (!a) return []
  const out: FrameRef[] = []
  for (const f of a.frames) {
    const ref = map[f]
    if (ref !== undefined) out.push(ref)
  }
  return out
}

/** 某个动作的播放参数，含缺省兜底 */
export function actionTiming(meta: PackMeta, action: string): { fps: number; loop: boolean } {
  const a = meta.actions[action] ?? meta.actions.idle
  return { fps: a?.fps ?? 8, loop: a?.loop ?? true }
}

/** 某个动作的微动效；单帧动作靠它获得生命感 */
export function motionOf(meta: PackMeta, action: string): SpriteMotion {
  const a = meta.actions[action] ?? meta.actions.idle
  return a?.motion ?? 'none'
}

/** 按高度换算显示宽度，保持单帧宽高比 */
export function widthForHeight(meta: PackMeta, height: number): number {
  const r = meta.size.h > 0 ? meta.size.w / meta.size.h : 1
  return Math.round(height * r)
}
