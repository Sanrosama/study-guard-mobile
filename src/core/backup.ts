import type { Persona, Session, Settings, Task } from './types'

/**
 * 全量数据备份文件的纯函数构建与解析校验（不依赖 RN/AsyncStorage，可在 Node 单测）。
 *
 * 安全约定：
 *   - 只认 _type === 'study-guard-full-backup'（或明确带任务/设置/人设字段的旧结构）；
 *   - 单个人设导出文件会明确报错并引导去人设页导入，防止拿人设文件当全量备份恢复；
 *   - 所有字段按 Settings / Persona / Task / Session 类型逐一清洗，绝不把原型链字段
 *     （__proto__ / constructor / prototype）或奇怪类型塞进 React 状态。
 */

export const FULL_BACKUP_TYPE = 'study-guard-full-backup'
export const BACKUP_VERSION = 1

export interface SnapshotEntry {
  at: number
  reason: 'overwrite' | 'delete'
  persona: Persona
}

export interface FullBackupData {
  settings: Settings
  customPersonas: Persona[]
  tasks: Task[]
  sessions: Session[]
  awayStats: { date: string; count: number }
  personaSnapshots: SnapshotEntry[]
}

export interface FullBackupFile {
  _type: typeof FULL_BACKUP_TYPE
  version: number
  exportedAt: number
  appVersion?: string
  data: FullBackupData
  chatHistory: { id: string; role: 'user' | 'assistant'; content: string }[]
}

export type ParseBackupResult =
  | { ok: true; backup: FullBackupFile }
  | { ok: false; error: string }

const isObj = (v: unknown): v is Record<string, any> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const str = (v: unknown, fallback: string, max = 20_000): string =>
  typeof v === 'string' ? v.slice(0, max) : fallback

const num = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback

const clampInt = (v: unknown, fallback: number, min: number, max: number): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : fallback
  return Math.max(min, Math.min(max, n))
}

const bool = (v: unknown, fallback: boolean): boolean =>
  typeof v === 'boolean' ? v : fallback

const strList = (v: unknown, fallback: string[], maxItems = 500): string[] =>
  Array.isArray(v)
    ? v.filter((x): x is string => typeof x === 'string').map((s) => s.slice(0, 300)).slice(0, maxItems)
    : fallback

/** 逐字段清洗 Settings，未知字段一律丢弃 */
export function cleanSettings(raw: unknown, defaults: Settings): Settings {
  const s = isObj(raw) ? raw : {}
  const studyMode =
    s.studyMode === 'light' || s.studyMode === 'whitelist' || s.studyMode === 'deep'
      ? s.studyMode
      : defaults.studyMode
  return {
    personaId: str(s.personaId, defaults.personaId, 100),
    focusMin: clampInt(s.focusMin, defaults.focusMin, 1, 600),
    breakMin: clampInt(s.breakMin, defaults.breakMin, 1, 180),
    longBreakMin: clampInt(s.longBreakMin, defaults.longBreakMin, 1, 600),
    longBreakEvery: clampInt(s.longBreakEvery, defaults.longBreakEvery, 1, 50),
    nudgeIntervalMin: clampInt(s.nudgeIntervalMin, defaults.nudgeIntervalMin, 1, 180),
    dailyGoalMin: clampInt(s.dailyGoalMin, defaults.dailyGoalMin, 1, 1440),
    lockEnabled: bool(s.lockEnabled, defaults.lockEnabled),
    studyMode,
    whitelist: strList(s.whitelist, defaults.whitelist, 2000),
    deepFailAfterSec: clampInt(s.deepFailAfterSec, defaults.deepFailAfterSec, 1, 3600),
    deepFailLimit: clampInt(s.deepFailLimit, defaults.deepFailLimit, 1, 100),
    aiEnabled: bool(s.aiEnabled, defaults.aiEnabled),
    aiBaseUrl: str(s.aiBaseUrl, defaults.aiBaseUrl, 500),
    aiKey: str(s.aiKey, defaults.aiKey, 500),
    aiModel: str(s.aiModel, defaults.aiModel, 200),
    memories: Array.isArray(s.memories)
      ? s.memories.filter((m): m is string => typeof m === 'string').map((m) => m.slice(0, 200)).filter(Boolean).slice(0, 40)
      : (defaults.memories ?? []),
    memoryAuto: bool(s.memoryAuto, defaults.memoryAuto ?? false),
    lastDailyGreetDate: str(s.lastDailyGreetDate, defaults.lastDailyGreetDate ?? '', 20),
  }
}

function cleanLines(raw: unknown): Persona['lines'] {
  const out: Record<string, string[]> = {}
  if (isObj(raw)) {
    for (const k of Object.keys(raw)) {
      const arr = raw[k]
      if (Array.isArray(arr)) {
        out[k] = arr.filter((x): x is string => typeof x === 'string').slice(0, 100)
      }
    }
  }
  return out as Persona['lines']
}

export function cleanCustomPersona(raw: unknown): Persona | null {
  if (!isObj(raw)) return null
  const id = str(raw.id, '', 100)
  const name = str(raw.name, '', 80).trim()
  if (!id || !name) return null
  return {
    id,
    name,
    avatar: str(raw.avatar, '📚', 20),
    ...(typeof raw.packId === 'string' && raw.packId ? { packId: str(raw.packId, '', 60) } : {}),
    color: str(raw.color, '#4f6ef7', 20),
    systemPrompt: str(raw.systemPrompt, '', 8000),
    styleHint: str(raw.styleHint, '', 2000),
    catchphrase: str(raw.catchphrase, '', 200),
    strictness: clampInt(raw.strictness, 3, 1, 5),
    ...(raw.world !== undefined ? { world: str(raw.world, '') } : {}),
    ...(raw.relationship !== undefined ? { relationship: str(raw.relationship, '') } : {}),
    ...(raw.callUser !== undefined ? { callUser: str(raw.callUser, '') } : {}),
    ...(raw.taboo !== undefined ? { taboo: str(raw.taboo, '') } : {}),
    ...(raw.samples !== undefined ? { samples: str(raw.samples, '') } : {}),
    lines: cleanLines(raw.lines),
    custom: true,
  }
}

function cleanTask(raw: unknown): Task | null {
  if (!isObj(raw)) return null
  const title = str(raw.title, '', 300).trim()
  if (!title) return null
  const createdAt = num(raw.createdAt, Date.now())
  return {
    id: str(raw.id, `${createdAt}-${Math.round(Math.random() * 1e6)}`, 80),
    title,
    done: bool(raw.done, false),
    createdAt,
    ...(typeof raw.doneAt === 'number' && Number.isFinite(raw.doneAt) ? { doneAt: raw.doneAt } : {}),
    ...(typeof raw.minutes === 'number' && Number.isFinite(raw.minutes) && raw.minutes > 0
      ? { minutes: clampInt(raw.minutes, 25, 1, 1440) }
      : {}),
  }
}

function cleanSession(raw: unknown): Session | null {
  if (!isObj(raw)) return null
  const minutes = num(raw.minutes, -1)
  if (minutes <= 0 || minutes > 24 * 60) return null
  const endAt = num(raw.endAt, Date.now())
  return {
    id: str(raw.id, String(endAt), 80),
    startAt: num(raw.startAt, endAt - minutes * 60_000),
    endAt,
    minutes,
    ...(typeof raw.taskId === 'string' ? { taskId: raw.taskId.slice(0, 80) } : {}),
    finished: bool(raw.finished, true),
  }
}

/** 构造全量备份 JSON 字符串 */
export function buildFullBackup(input: {
  settings: Settings
  customPersonas: Persona[]
  tasks: Task[]
  sessions: Session[]
  awayStats?: { date: string; count: number }
  personaSnapshots?: SnapshotEntry[]
  chatHistory?: unknown[]
}, appVersion?: string): string {
  const clean = parseFullBackup(
    {
      _type: FULL_BACKUP_TYPE,
      version: BACKUP_VERSION,
      exportedAt: Date.now(),
      appVersion,
      data: {
        settings: input.settings,
        customPersonas: input.customPersonas,
        tasks: input.tasks,
        sessions: input.sessions,
        awayStats: input.awayStats,
        personaSnapshots: input.personaSnapshots,
      },
      chatHistory: input.chatHistory ?? [],
    },
    input.settings
  )
  if (!clean.ok) throw new Error('error' in clean ? clean.error : '备份构建失败')
  return JSON.stringify(clean.backup, null, 2)
}

export function parseFullBackup(rawInput: string | unknown, defaults: Settings): ParseBackupResult {
  let raw: unknown = rawInput
  if (typeof rawInput === 'string') {
    try {
      raw = JSON.parse(rawInput)
    } catch {
      return { ok: false, error: '文件不是有效的 JSON，可能选错了文件或文件已损坏。' }
    }
  }
  if (!isObj(raw)) {
    return { ok: false, error: '文件内容格式不对（不是 JSON 对象），不是督学的全量备份。' }
  }
  if (raw._type === 'study-guard-persona') {
    return { ok: false, error: '这是「单个人设」的分享文件，请去「更换人设 → 人设备份与分享」里导入人设；这里恢复的是全量数据备份。' }
  }
  if (raw._type !== undefined && raw._type !== FULL_BACKUP_TYPE) {
    return { ok: false, error: `不认识这个备份文件的类型（${_typeLabel(raw._type)}）。` }
  }

  const src = isObj(raw.data) ? raw.data : raw
  const hasSettings = isObj(src.settings)
  const hasTasks = Array.isArray(src.tasks)
  const hasPersonas = Array.isArray(src.customPersonas)
  const hasSessions = Array.isArray(src.sessions)
  if (!hasSettings && !hasTasks && !hasPersonas && !hasSessions) {
    return { ok: false, error: '文件里找不到任务、专注记录、人设或设置字段，不像督学的全量备份。' }
  }

  const settings = cleanSettings(src.settings, defaults)
  const customPersonas: Persona[] = []
  const seenIds = new Set<string>()
  if (Array.isArray(src.customPersonas)) {
    for (let i = 0; i < src.customPersonas.length && customPersonas.length < 500; i++) {
      const p = cleanCustomPersona(src.customPersonas[i])
      if (p && !seenIds.has(p.id)) {
        seenIds.add(p.id)
        customPersonas.push(p)
      }
    }
  }
  const tasks = (Array.isArray(src.tasks) ? src.tasks : [])
    .map(cleanTask)
    .filter((t): t is Task => !!t)
    .slice(0, 5000)
  const sessions = (Array.isArray(src.sessions) ? src.sessions : [])
    .map(cleanSession)
    .filter((s): s is Session => !!s)
    .slice(0, 50_000)
  const awayStats =
    isObj(src.awayStats) && typeof src.awayStats.date === 'string'
      ? { date: src.awayStats.date.slice(0, 20), count: clampInt(src.awayStats.count, 0, 0, 1_000_000) }
      : { date: '', count: 0 }
  const personaSnapshots: SnapshotEntry[] = []
  if (Array.isArray(src.personaSnapshots)) {
    for (const item of src.personaSnapshots.slice(0, 10)) {
      if (!isObj(item)) continue
      const p = cleanCustomPersona(item.persona)
      if (!p) continue
      personaSnapshots.push({
        at: num(item.at, Date.now()),
        reason: item.reason === 'delete' ? 'delete' : 'overwrite',
        persona: p,
      })
    }
  }

  // 聊天记录：只恢复文本（role + content），去掉系统提示/报错横幅/计划按钮快照，最多最近 50 条
  const chatHistory: { id: string; role: 'user' | 'assistant'; content: string }[] = []
  if (Array.isArray(raw.chatHistory)) {
    const arr = raw.chatHistory as unknown[]
    for (let i = Math.max(0, arr.length - 50); i < arr.length; i++) {
      const m = arr[i]
      if (!isObj(m) || (m.notice || m.error)) continue
      if ((m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string' || !m.content.trim()) continue
      chatHistory.push({ id: str(m.id, `r-${i}`), role: m.role, content: m.content.slice(0, 20_000) })
    }
  }

  return {
    ok: true,
    backup: {
      _type: FULL_BACKUP_TYPE,
      version: typeof raw.version === 'number' ? raw.version : 1,
      exportedAt: num(raw.exportedAt, 0),
      ...(typeof raw.appVersion === 'string' ? { appVersion: raw.appVersion } : {}),
      data: { settings, customPersonas, tasks, sessions, awayStats, personaSnapshots },
      chatHistory,
    },
  }
}

function _typeLabel(v: unknown): string {
  if (typeof v === 'string') return v.slice(0, 60)
  return typeof v
}
