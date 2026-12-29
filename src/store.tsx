import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { AppState } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import type { Persona, Scene, Session, Settings, Task } from './core/types'
import { DEFAULT_SETTINGS, PERSONAS } from './data/personas'
import { pickLine } from './core/quotes'
import { mergeMemories } from './core/agent'
import { fmtAway } from './core/format'
import {
  checkPermissions,
  ensureNotificationPermission,
  getKeepAliveStatus,
  isRunning,
  isSupported,
  pollEvents,
  startWatch,
  stopWatch,
  type AwayEvent,
  type PermState,
} from './focusGuard'
import { buildFullBackup, parseFullBackup, type FullBackupFile } from './core/backup'
import { emitChatRestored } from './core/chatSync'

const STORAGE_KEY = 'study-guard-mobile-v1'
const CHAT_STORAGE_KEY = 'study-guard-mobile-chat-v1'
const PRE_RESTORE_KEY = 'sg-pre-restore-backup-v1'

// 批量导入时同一毫秒会连续 addTask 多次，纯 Date.now() 会撞 id（渲染重复 key、勾选串台）
let taskSeq = 0
const nextTaskId = () => `${Date.now().toString(36)}-${(taskSeq++).toString(36)}`

export type Phase = 'idle' | 'focus' | 'break' | 'longBreak'

export interface PersonaSnapshotItem {
  at: number
  reason: 'overwrite' | 'delete'
  persona: Persona
}

interface PersistState {
  settings: Settings
  customPersonas: Persona[]
  tasks: Task[]
  sessions: Session[]
  awayStats?: { date: string; count: number }
  personaSnapshots?: PersonaSnapshotItem[]
}

interface Store extends PersistState {
  persona: Persona
  // 计时器
  phase: Phase
  running: boolean
  remainingMs: number
  round: number
  // 台词气泡
  quote: string
  start: (taskId?: string) => void
  pause: () => void
  skip: () => void
  reset: () => void
  addTask: (title: string, minutes?: number) => void
  toggleTask: (id: string) => void
  removeTask: (id: string) => void
  updateSettings: (patch: Partial<Settings>) => void
  addMemories: (items: string[]) => void
  selectPersona: (id: string) => void
  saveCustomPersona: (p: Persona) => void
  removeCustomPersona: (id: string) => void
  restorePersonaSnapshot: (at: number) => void
  personaSnapshots: PersonaSnapshotItem[]
  todayMin: number
  /** 今日摸鱼/切出被抓次数（按自然日统计） */
  todayAwayCount: number
  /** 连续专注天数（今天已学计入，今天未学不打断） */
  streak: number
  // 学习模式
  /** 本轮拿走断的累计次数（深度模式） */
  failCount: number
  /** 刚回到 App 时的一次离开，用于顶部横幅提示，5 秒后自动消失 */
  lastAway: { ms: number; label: string } | null
  clearAway: () => void
  /** 两个特殊权限的状态，白名单/深度没它就等于没拦 */
  perm: PermState
  refreshPerm: () => Promise<PermState>
  /** 当前这一轮守护是否真的在跑（原生服务） */
  watchAlive: boolean
  /** 手动重新拉起守护（权限补齐或服务被系统停止后点「重新开启」） */
  restartWatch: () => Promise<void>
  /** 电池优化白名单与厂商品牌信息（防杀后台引导） */
  batteryOptIgnored: boolean
  brandLabel: string
  refreshKeepAlive: () => Promise<void>
  /** 全量数据备份与恢复（导出/恢复为 JSON 字符串，供原生文件选择器存取） */
  exportFullBackup: (appVersion?: string) => Promise<string>
  restoreFullBackup: (rawText: string) => Promise<{ ok: boolean; message: string }>
  restorePreRestoreBackup: () => Promise<{ ok: boolean; message: string }>
}

const StoreCtx = createContext<Store | null>(null)

function todayStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [loaded, setLoaded] = useState(false)
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [customPersonas, setCustomPersonas] = useState<Persona[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [sessions, setSessions] = useState<Session[]>([])
  const [awayStats, setAwayStats] = useState<{ date: string; count: number }>({ date: '', count: 0 })
  const [personaSnapshots, setPersonaSnapshots] = useState<PersonaSnapshotItem[]>([])

  const [phase, setPhase] = useState<Phase>('idle')
  const [running, setRunning] = useState(false)
  const [remainingMs, setRemainingMs] = useState(DEFAULT_SETTINGS.focusMin * 60000)
  const [round, setRound] = useState(0)
  const [quote, setQuote] = useState('')

  // 学习模式相关
  const [failCount, setFailCount] = useState(0)
  const [lastAway, setLastAway] = useState<{ ms: number; label: string } | null>(null)
  const [perm, setPerm] = useState<PermState>({ usage: false, overlay: false, notification: false })
  const [watchAlive, setWatchAlive] = useState(false)
  const [batteryOptIgnored, setBatteryOptIgnored] = useState(false)
  const [brandLabel, setBrandLabel] = useState('')

  const activeTaskId = useRef<string | undefined>(undefined)
  const nudgeCount = useRef(0)
  const phaseEndAt = useRef(0)

  // 会话序号：start 里的 await 可能被 pause 打断，靠它判断这一轮还算不算数
  const sessionSeq = useRef(0)
  const awayStart = useRef(0)
  const failRef = useRef(0)

  // 首次启动：读本地存档，说开场白
  useEffect(() => {
    ;(async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY)
        if (raw) {
          const saved = JSON.parse(raw) as PersistState
          if (saved.settings) setSettings({ ...DEFAULT_SETTINGS, ...saved.settings })
          if (saved.customPersonas) setCustomPersonas(saved.customPersonas)
          if (saved.tasks) setTasks(saved.tasks)
          if (saved.sessions) setSessions(saved.sessions)
          if (saved.awayStats) setAwayStats(saved.awayStats)
          if (Array.isArray(saved.personaSnapshots)) setPersonaSnapshots(saved.personaSnapshots)
        }
      } catch (e) {
        console.warn('读取存档失败', e)
      }
      setLoaded(true)
    })()
  }, [])

  // 存档变化时写盘
  useEffect(() => {
    if (!loaded) return
    AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ settings, customPersonas, tasks, sessions, awayStats, personaSnapshots })
    ).catch(() => {})
  }, [loaded, settings, customPersonas, tasks, sessions, awayStats, personaSnapshots])

  const allPersonas = useMemo(() => [...PERSONAS, ...customPersonas], [customPersonas])
  const persona = useMemo(
    () => allPersonas.find((p) => p.id === settings.personaId) ?? PERSONAS[0],
    [allPersonas, settings.personaId]
  )

  // 给 AppState 回调读最新状态，避免闭包拿到旧值
  const latest = useRef({ running, settings, persona, phase, remainingMs, failCount })
  latest.current = { running, settings, persona, phase, remainingMs, failCount }

  const say = (scene: Scene, vars: Record<string, any> = {}) => {
    setQuote(pickLine(persona, scene, vars))
  }

  // 开场白（人设就绪后说一次）
  useEffect(() => {
    if (loaded && persona) say('greet')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, persona.id])

  const phaseDuration = (p: Phase) =>
    p === 'focus' ? settings.focusMin * 60000
    : p === 'break' ? settings.breakMin * 60000
    : p === 'longBreak' ? settings.longBreakMin * 60000
    : settings.focusMin * 60000

  // 记一段专注时长
  const recordSession = (minutes: number) => {
    if (minutes <= 0) return
    const now = Date.now()
    const s: Session = {
      id: `${now}`,
      startAt: now - minutes * 60000,
      endAt: now,
      minutes,
      taskId: activeTaskId.current,
      finished: true,
    }
    setSessions((prev) => [...prev.slice(-199), s])
  }

  // ---------- 学习模式：守护的启停与补账 ----------

  /**
   * 起守护。轻度模式刻意不起服务：离开时长用 AppState 在 JS 里算就够了，
   * 少一个常驻进程，省电也少一处可能出问题的地方。
   */
  const beginWatch = async (remainMs: number, seq: number) => {
    const s = latest.current.settings
    if (!s.lockEnabled || s.studyMode === 'light') {
      await stopWatch()
      setWatchAlive(false)
      return
    }

    const p = await checkPermissions()
    setPerm(p)
    // await 期间用户可能已经暂停或重置了，这一轮不算数
    if (seq !== sessionSeq.current) return

    if (!isSupported || !p.usage || !p.overlay) {
      // 权限不齐就干脆不起服务。宁可显示「没在拦」，也不做假守护
      await stopWatch()
      setWatchAlive(false)
      return
    }

    await ensureNotificationPermission()
    if (seq !== sessionSeq.current) return

    const ok = await startWatch({
      mode: s.studyMode,
      whitelist: s.whitelist,
      personaName: latest.current.persona.name,
      remainMs,
      failAfterSec: s.deepFailAfterSec,
      failLimit: s.deepFailLimit,
    })
    setWatchAlive(ok)
  }

  /** 深度模式判定破功：本轮当场作废，不记时长 */
  const failRound = (events: AwayEvent[]) => {
    const s = latest.current.settings
    const n = Math.max(1, events.length)
    const away = events.reduce((a, e) => a + e.awayMs, 0)

    sessionSeq.current += 1
    void stopWatch()
    setWatchAlive(false)
    setRunning(false)
    setPhase('idle')
    setRemainingMs(s.focusMin * 60000)
    nudgeCount.current = 0
    setLastAway({ ms: away, label: events[0]?.label || '' })

    const next = failRef.current + n
    if (next >= s.deepFailLimit) {
      // 攒够次数就抹掉今天的账。这是深度模式唯一真实的代价
      failRef.current = 0
      setFailCount(0)
      const today = todayStr()
      setSessions((prev) => prev.filter((x) => todayStr(new Date(x.endAt)) !== today))
      setQuote(pickLine(latest.current.persona, 'settle', { goal: s.dailyGoalMin }))
    } else {
      failRef.current = next
      setFailCount(next)
      setQuote(pickLine(latest.current.persona, 'lock', { n: next }))
    }
  }

  const bumpAwayCount = (n: number) => {
    if (n <= 0) return
    const td = todayStr()
    setAwayStats((prev) => ({ date: td, count: (prev.date === td ? prev.count : 0) + n }))
  }

  /** 回到 App 时补账。实时拦截在原生侧已经做完了，这里只负责记录与交代 */
  const onReturn = async (awayMs: number) => {
    if (!latest.current.running) return
    const s = latest.current.settings
    if (!s.lockEnabled) return

    if (s.studyMode === 'light') {
      if (awayMs >= 3000) {
        bumpAwayCount(1)
        setLastAway({ ms: awayMs, label: '' })
        setQuote(pickLine(latest.current.persona, 'idle', { away: fmtAway(awayMs) }))
      }
      return
    }

    if (latest.current.phase !== 'focus') return

    // 服务可能因为权限被撤回、或被系统清掉而停了，别让守护静默失效
    const alive = await isRunning()
    if (!alive) {
      void beginWatch(latest.current.remainingMs, sessionSeq.current)
    }

    const events = await pollEvents()
    if (events.length === 0) return
    bumpAwayCount(events.length)

    const fatal = events.filter((e) => e.fatal)
    const normal = events.filter((e) => !e.fatal)

    if (normal.length > 0) {
      const total = normal.reduce((a, e) => a + e.awayMs, 0)
      const last = normal[normal.length - 1]
      setLastAway({ ms: total, label: last.label })
      if (s.studyMode === 'whitelist') {
        setQuote(
          pickLine(latest.current.persona, 'idle', {
            away: fmtAway(total),
            task: last.label || undefined,
          })
        )
      }
    }

    if (fatal.length > 0) failRound(fatal)
  }

  // 切后台/回前台：轻度靠这条算离开时长，白名单和深度靠它触发补账
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background' || state === 'inactive') {
        if (latest.current.running && awayStart.current === 0) {
          awayStart.current = Date.now()
        }
        return
      }
      if (state === 'active') {
        const started = awayStart.current
        awayStart.current = 0
        void onReturn(started > 0 ? Date.now() - started : 0)
        // 从系统电池/自启动设置页回来时，同步最新白名单状态
        void getKeepAliveStatus().then((k) => {
          setBatteryOptIgnored(k.batteryOptIgnored)
          setBrandLabel(k.brandLabel)
        })
      }
    })
    return () => sub.remove()
    // onReturn 内部全部读 latest.current，无需把它放进依赖
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 只有「专注中且正在跑」才需要守护；暂停、休息、结束一律停掉
  useEffect(() => {
    if (!running || phase !== 'focus') {
      void stopWatch()
      setWatchAlive(false)
    }
  }, [running, phase])

  // 专注中定期核对原生守护心跳：服务若被系统省电杀掉，4 秒内就把 watchAlive 置 false 提示用户
  useEffect(() => {
    if (!running || phase !== 'focus' || !settings.lockEnabled || settings.studyMode === 'light') return
    let aliveFlag = true
    const check = async () => {
      const ok = await isRunning()
      if (aliveFlag) setWatchAlive(ok)
    }
    void check()
    const t = setInterval(() => { void check() }, 4000)
    return () => {
      aliveFlag = false
      clearInterval(t)
    }
  }, [running, phase, settings.lockEnabled, settings.studyMode])

  const refreshKeepAlive = async () => {
    const k = await getKeepAliveStatus()
    setBatteryOptIgnored(k.batteryOptIgnored)
    setBrandLabel(k.brandLabel)
  }

  useEffect(() => {
    if (loaded) void refreshKeepAlive()
  }, [loaded])

  const restartWatch = async () => {
    const p = await checkPermissions()
    setPerm(p)
    if (!p.usage || !p.overlay) return
    await beginWatch(latest.current.remainingMs, sessionSeq.current)
  }

  const refreshPerm = async () => {
    const p = await checkPermissions()
    setPerm(p)
    return p
  }

  const clearAway = () => setLastAway(null)

  // 首次启动读一遍权限状态，设置页直接显示
  useEffect(() => {
    if (!loaded) return
    void checkPermissions().then(setPerm)
  }, [loaded])


  // 计时循环：用绝对时间戳校准，避免后台被节流后计时变慢
  useEffect(() => {
    if (!running) return
    phaseEndAt.current = Date.now() + remainingMs
    const t = setInterval(() => {
      const left = phaseEndAt.current - Date.now()
      if (left > 0) {
        setRemainingMs(left)
        // 专注中的定时唠叨
        if (phase === 'focus') {
          const elapsed = phaseDuration('focus') - left
          const shouldNudge = elapsed > (nudgeCount.current + 1) * settings.nudgeIntervalMin * 60000
          if (shouldNudge) {
            nudgeCount.current += 1
            const task = tasks.find((x) => x.id === activeTaskId.current)
            say('focus', { n: nudgeCount.current, task: task?.title ?? '' })
          }
        }
        return
      }
      // 当前阶段结束
      if (phase === 'focus') {
        recordSession(phaseDuration('focus') / 60000)
        const nextRound = round + 1
        setRound(nextRound)
        if (nextRound % settings.longBreakEvery === 0) {
          setPhase('longBreak')
          setRemainingMs(settings.longBreakMin * 60000)
          phaseEndAt.current = Date.now() + settings.longBreakMin * 60000
          say('breakStart', { min: settings.longBreakMin })
        } else {
          setPhase('break')
          setRemainingMs(settings.breakMin * 60000)
          phaseEndAt.current = Date.now() + settings.breakMin * 60000
          say('breakStart', { min: settings.breakMin })
        }
      } else {
        // 休息结束，回到待命（不自动开下一轮，把主动权交回用户）
        setPhase('idle')
        setRunning(false)
        setRemainingMs(settings.focusMin * 60000)
        say('greet')
      }
    }, 1000)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, phase, round, settings])

  const todayMin = useMemo(() => {
    const td = todayStr()
    return sessions
      .filter((s) => todayStr(new Date(s.endAt)) === td)
      .reduce((acc, s) => acc + s.minutes, 0)
  }, [sessions])

  const todayAwayCount = awayStats.date === todayStr() ? awayStats.count : 0

  const streak = useMemo(() => {
    const now = new Date()
    let n = 0
    for (let i = 0; i < 365; i++) {
      const d = new Date(now)
      d.setDate(d.getDate() - i)
      const key = todayStr(d)
      const min = sessions.filter((s) => todayStr(new Date(s.endAt)) === key).reduce((a, s) => a + s.minutes, 0)
      if (min > 0) n++
      else if (i === 0) continue
      else break
    }
    return n
  }, [sessions])

  const start = (taskId?: string) => {
    activeTaskId.current = taskId
    nudgeCount.current = 0
    let remain = remainingMs
    if (phase === 'idle') {
      // 只有从待命发起才进入专注；暂停后的恢复保持原阶段
      setPhase('focus')
      remain = settings.focusMin * 60000
      setRemainingMs(remain)
      const task = tasks.find((x) => x.id === taskId)
      say('start', { min: settings.focusMin, task: task?.title ?? '' })
    }
    setRunning(true)
    sessionSeq.current += 1
    void beginWatch(remain, sessionSeq.current)
  }

  const pause = () => {
    setRunning(false)
    sessionSeq.current += 1
    void stopWatch()
    setWatchAlive(false)
  }

  const skip = () => {
    sessionSeq.current += 1
    void stopWatch()
    setWatchAlive(false)
    if (phase === 'focus') {
      const doneMin = Math.round((phaseDuration('focus') - remainingMs) / 60000)
      recordSession(doneMin)
      setRunning(false)
      setPhase('idle')
      setRemainingMs(settings.focusMin * 60000)
      say('greet')
    } else {
      setRunning(false)
      setPhase('idle')
      setRemainingMs(settings.focusMin * 60000)
      say('greet')
    }
  }

  const reset = () => {
    sessionSeq.current += 1
    void stopWatch()
    setWatchAlive(false)
    setRunning(false)
    setPhase('idle')
    setRemainingMs(settings.focusMin * 60000)
    nudgeCount.current = 0
  }

  const addTask = (title: string, minutes?: number) => {
    const t: Task = {
      id: nextTaskId(),
      title: title.trim(),
      done: false,
      createdAt: Date.now(),
      ...(minutes && minutes > 0 ? { minutes: Math.round(minutes) } : {}),
    }
    if (!t.title) return
    setTasks((prev) => [...prev, t])
  }

  const toggleTask = (id: string) => {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t
        const done = !t.done
        if (done && !t.done) {
          say('taskDone', { task: t.title })
        }
        return { ...t, done, doneAt: done ? Date.now() : undefined }
      })
    )
  }

  const removeTask = (id: string) => setTasks((prev) => prev.filter((t) => t.id !== id))

  const updateSettings = (patch: Partial<Settings>) =>
    setSettings((prev) => ({ ...prev, ...patch }))

  // 函数式合并：自动提炼在后台回来时，即使中间手动加过记忆也不会被旧快照覆盖
  const addMemories = (items: string[]) =>
    setSettings((prev) => ({ ...prev, memories: mergeMemories(prev.memories, items) }))

  const selectPersona = (id: string) => {
    updateSettings({ personaId: id })
  }

  const pushSnapshot = (snap: PersonaSnapshotItem) =>
    setPersonaSnapshots((prev) => [snap, ...prev.filter((x) => x.at !== snap.at)].slice(0, 10))

  const saveCustomPersona = (p: Persona) => {
    const existing = customPersonas.find((x) => x.id === p.id)
    if (existing) pushSnapshot({ at: Date.now(), reason: 'overwrite', persona: existing })
    setCustomPersonas((prev) => {
      const idx = prev.findIndex((x) => x.id === p.id)
      if (idx >= 0) {
        const next = [...prev]
        next[idx] = p
        return next
      }
      return [...prev, p]
    })
    updateSettings({ personaId: p.id })
  }

  const removeCustomPersona = (id: string) => {
    const target = customPersonas.find((p) => p.id === id)
    if (target) pushSnapshot({ at: Date.now(), reason: 'delete', persona: target })
    setCustomPersonas((prev) => prev.filter((p) => p.id !== id))
    if (settings.personaId === id) updateSettings({ personaId: PERSONAS[0].id })
  }

  const restorePersonaSnapshot = (at: number) => {
    const snap = personaSnapshots.find((s) => s.at === at)
    if (!snap) return
    setPersonaSnapshots((prev) => prev.filter((s) => s.at !== at))
    const restored: Persona = JSON.parse(JSON.stringify(snap.persona))
    restored.custom = true
    // id 冲突时换新 id，恢复成一张独立卡，绝不覆盖当前正在用的人设
    if (allPersonas.some((p) => p.id === restored.id)) {
      restored.id = `custom-${Date.now()}-${Math.floor(Math.random() * 1000)}`
    }
    setCustomPersonas((prev) => [...prev, restored])
    updateSettings({ personaId: restored.id })
  }

  // ---------- 全量数据备份与恢复 ----------

  const latestPersist = useRef({ settings, customPersonas, tasks, sessions, awayStats, personaSnapshots })
  latestPersist.current = { settings, customPersonas, tasks, sessions, awayStats, personaSnapshots }

  const buildCurrentFullJson = async (appVersion?: string): Promise<string> => {
    let chatArr: unknown[] = []
    try {
      const raw = await AsyncStorage.getItem(CHAT_STORAGE_KEY)
      const parsed = raw ? JSON.parse(raw) : []
      if (Array.isArray(parsed)) chatArr = parsed
    } catch {
      // 聊天记录读取失败不阻塞主数据备份
    }
    const p = latestPersist.current
    return buildFullBackup({ ...p, chatHistory: chatArr }, appVersion)
  }

  const applyFullBackupData = async (b: FullBackupFile): Promise<void> => {
    // 先停掉正在跑的计时与守护，避免恢复后旧计时器用新设置继续走
    sessionSeq.current += 1
    await stopWatch()
    setWatchAlive(false)
    setRunning(false)
    setPhase('idle')
    setRound(0)
    setRemainingMs(b.data.settings.focusMin * 60000)
    nudgeCount.current = 0
    failRef.current = 0
    setFailCount(0)

    const persist = {
      settings: b.data.settings,
      customPersonas: b.data.customPersonas,
      tasks: b.data.tasks,
      sessions: b.data.sessions,
      awayStats: b.data.awayStats,
      personaSnapshots: b.data.personaSnapshots,
    }
    // 直接落盘 + 更新内存 state 双写，保证退出重开或界面立即看到的数据一致
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(persist))
    await AsyncStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(b.chatHistory.slice(-50)))

    setSettings(b.data.settings)
    setCustomPersonas(b.data.customPersonas)
    setTasks(b.data.tasks)
    setSessions(b.data.sessions)
    setAwayStats(b.data.awayStats)
    setPersonaSnapshots(b.data.personaSnapshots)
    emitChatRestored(b.chatHistory.slice(-50))
  }

  const exportFullBackup = (appVersion?: string) => buildCurrentFullJson(appVersion)

  const restoreFullBackup = async (rawText: string): Promise<{ ok: boolean; message: string }> => {
    const parsed = parseFullBackup(rawText, DEFAULT_SETTINGS)
    if (!parsed.ok) return { ok: false, message: parsed.error }
    try {
      // 后悔药：先把当前完整状态存到独立的恢复前备份里
      const beforeJson = await buildCurrentFullJson()
      await AsyncStorage.setItem(PRE_RESTORE_KEY, JSON.stringify({ at: Date.now(), raw: beforeJson }))
      await applyFullBackupData(parsed.backup)
      const d = parsed.backup.data
      return {
        ok: true,
        message: `已恢复：任务 ${d.tasks.length} 项、自建人设 ${d.customPersonas.length} 个、专注记录 ${d.sessions.length} 条、聊天记录 ${parsed.backup.chatHistory.length} 条。恢复前的状态已自动留存，可随时找回。`,
      }
    } catch (e: any) {
      return { ok: false, message: `恢复过程中出错，原数据未覆盖完成：${e?.message || '未知错误'}` }
    }
  }

  const restorePreRestoreBackup = async (): Promise<{ ok: boolean; message: string }> => {
    try {
      const raw = await AsyncStorage.getItem(PRE_RESTORE_KEY)
      if (!raw) {
        return { ok: false, message: '还没有可找回的「恢复前自动备份」。执行过一次「从备份恢复」后，这里会自动保留恢复前的数据。' }
      }
      const item = JSON.parse(raw)
      const parsed = parseFullBackup(item?.raw || '', DEFAULT_SETTINGS)
      if (!parsed.ok) return { ok: false, message: '恢复前备份文件损坏，无法找回。' }
      // 找回前也把当前状态再存一份，允许来回切换，绝不单向丢数据
      const curJson = await buildCurrentFullJson()
      await AsyncStorage.setItem(PRE_RESTORE_KEY, JSON.stringify({ at: Date.now(), raw: curJson }))
      await applyFullBackupData(parsed.backup)
      return { ok: true, message: '已找回恢复前的数据（再次点击可在两份之间切换）。' }
    } catch (e: any) {
      return { ok: false, message: `找回失败：${e?.message || '未知错误'}` }
    }
  }

  const store: Store = {
    settings, customPersonas, tasks, sessions,
    persona, phase, running, remainingMs, round, quote,
    start, pause, skip, reset,
    addTask, toggleTask, removeTask,
    updateSettings, addMemories, selectPersona, saveCustomPersona, removeCustomPersona,
    restorePersonaSnapshot, personaSnapshots,
    todayMin, todayAwayCount, streak,
    failCount, lastAway, clearAway, perm, refreshPerm, watchAlive,
    restartWatch, batteryOptIgnored, brandLabel, refreshKeepAlive,
    exportFullBackup, restoreFullBackup, restorePreRestoreBackup,
  }

  if (!loaded) return null
  return <StoreCtx.Provider value={store}>{children}</StoreCtx.Provider>
}

export function useStore(): Store {
  const st = useContext(StoreCtx)
  if (!st) throw new Error('useStore 必须在 StoreProvider 内使用')
  return st
}
