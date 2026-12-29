// 人设卡导入导出纯函数：桌面与安卓共用同一套格式（{ _type, version, persona }）。
// 只依赖 Persona 类型（编译后擦除，零运行时依赖），方便离线单测与双端一致性比对。

import type { Persona } from './types'

export const PERSONA_FILE_TYPE = 'study-guard-persona'
export const PERSONA_SNAPSHOT_LIMIT = 10

export function serializePersonaFile(p: Persona): string {
  const { id: _id, custom: _custom, ...rest } = p
  return JSON.stringify(
    { _type: PERSONA_FILE_TYPE, version: 1, persona: { ...rest, name: p.name } },
    null,
    2,
  )
}

function cleanStr(v: unknown, max = 4000): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : ''
}

/**
 * 把任意来源的 JSON（文件导入或粘贴文本）清洗成合法的自建人设。
 * 强制分配新 id、custom=true：绝不会因为文件里带了内置 id 而覆盖内置角色。
 * 解析不了名字时返回 null。
 */
export function normalizeImportedPersona(raw: any, newId: string): Persona | null {
  if (!raw || typeof raw !== 'object') return null
  const src = raw.persona && typeof raw.persona === 'object' ? raw.persona : raw
  const name = cleanStr(src.name, 30)
  if (!name) return null

  const rawLines = src.lines && typeof src.lines === 'object' && !Array.isArray(src.lines) ? src.lines : {}
  const lines: Record<string, string[]> = {}
  for (const [k, v] of Object.entries(rawLines)) {
    if (!Array.isArray(v)) continue
    const arr = v
      .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      .map((x) => x.trim().slice(0, 200))
      .slice(0, 30)
    if (arr.length) lines[k] = arr
  }

  const strictRaw = Number(src.strictness)
  const strictness = Number.isFinite(strictRaw) ? Math.min(5, Math.max(1, Math.round(strictRaw))) : 3
  const color = typeof src.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(src.color) ? src.color : '#ff6b8b'

  const out: Record<string, any> = {
    id: newId,
    name,
    avatar: typeof src.avatar === 'string' ? src.avatar : '',
    color,
    petStyle: cleanStr(src.petStyle, 30) || 'cat',
    systemPrompt: cleanStr(src.systemPrompt, 8000),
    styleHint: cleanStr(src.styleHint, 2000),
    catchphrase: cleanStr(src.catchphrase, 100),
    strictness,
    lines,
    custom: true,
  }
  if (typeof src.packId === 'string' && src.packId.trim()) out.packId = src.packId.trim().slice(0, 40)
  if (src.petRoam !== undefined) (out as any).petRoam = Boolean(src.petRoam)
  for (const k of ['world', 'relationship', 'callUser', 'taboo', 'samples'] as const) {
    const v = cleanStr(src[k], k === 'samples' ? 6000 : 2000)
    if (v) out[k] = v
  }
  return out as unknown as Persona
}
