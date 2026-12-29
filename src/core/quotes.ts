import type { Persona, Scene } from './types'

// 按「角色 + 场景」记忆最近抽过的原句，避免几句台词里连着抽中同一句
const recentMap = new Map<string, string[]>()

// 测试用：清空模块内的抽取记忆，保证测试用例之间互不影响
export function _resetRecentLines() {
  recentMap.clear()
}

/**
 * 最近不重复抽取：避开 recent 末尾最近 keep 句。
 * 库存不足时自动收窄回避范围（如只剩 2 句时退化为两句交替），永远有得选。
 */
export function pickNoRepeat(
  bank: string[],
  recent: string[] = [],
  keep = 3,
  rand: () => number = Math.random,
): { line: string; recent: string[] } {
  const clean = (Array.isArray(bank) ? bank : []).filter((s) => typeof s === 'string' && s.trim())
  const history = Array.isArray(recent) ? recent : []
  if (!clean.length) return { line: '', recent: history }

  const cap = Math.max(0, Math.min(keep, clean.length - 1))
  const tail = cap > 0 ? history.slice(-cap) : []
  const fresh = tail.length ? clean.filter((s) => !tail.includes(s)) : clean
  const pool = fresh.length ? fresh : clean

  const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(rand() * pool.length)))
  const line = pool[idx]
  const nextRecent = [...history.filter((s) => clean.includes(s)), line].slice(-Math.max(cap, 8))
  return { line, recent: nextRecent }
}

// 只有语气轻松的日常场景才偶发缀一句口头禅；锁机威慑、抓摸鱼、深夜收束保持利落不串味
const CATCHPHRASE_SCENES = new Set<Scene>(['greet', 'focus', 'breakStart', 'breakOver', 'taskDone', 'praise'])
const CATCHPHRASE_RATE = 0.08 // 原先是 30% 硬拼，太聒噪；台词库本身已带角色口癖，8% 点到为止

// 台词引擎：按场景抽取（最近几句不重复），并把 {min} {task} {n} {goal} {done} {away} 占位符填上
export function pickLine(
  persona: Persona,
  scene: Scene,
  vars: { min?: number; task?: string; n?: number; goal?: number; done?: number; away?: string } = {},
  opts: { rand?: () => number } = {},
): string {
  const rand = opts.rand || Math.random
  const rawBank = Array.isArray(persona.lines?.[scene]) ? persona.lines[scene] : []
  const bank = rawBank.filter((s) => typeof s === 'string' && s.trim())
  if (!bank.length) return persona.catchphrase

  const key = `${persona.id}:${scene}`
  const { line: rawTemplate, recent } = pickNoRepeat(bank, recentMap.get(key) || [], 3, rand)
  recentMap.set(key, recent)

  let line = rawTemplate
    .replace(/\{min\}/g, String(vars.min ?? ''))
    .replace(/\{task\}/g, vars.task ?? '任务')
    .replace(/\{n\}/g, String(vars.n ?? ''))
    .replace(/\{goal\}/g, String(vars.goal ?? ''))
    .replace(/\{done\}/g, String(vars.done ?? ''))
    .replace(/\{away\}/g, vars.away ?? '一会儿')

  const cp = (persona.catchphrase || '').trim()
  if (cp && CATCHPHRASE_SCENES.has(scene) && rand() < CATCHPHRASE_RATE && !line.includes(cp)) {
    const base = line.trim()
    // 原句末尾没有句号/感叹号/问号/省略号时先补个句号，避免两句直接黏在一起
    const sep = /[。！？!?…~～]$/.test(base) ? '' : '。'
    line = `${base}${sep} ${cp}`
  }
  return line
}
