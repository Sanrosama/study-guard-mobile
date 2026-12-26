// 角色帧动画素材索引。Metro 只认静态路径，新增素材包时在此登记（结构见 core/pack.ts）。
// 本仓库不随附任何第三方角色素材包。
import type { PackFrameMap, PackMeta } from '../core/pack'

export const PACK_METAS: Record<string, PackMeta> = {}

export const PACK_FRAMES: Record<string, PackFrameMap> = {}
