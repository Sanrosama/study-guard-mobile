import type { Persona, Settings, Task } from './types'

// ── prompt 合成 ──────────────────────────────────────────────
// 核心设计：system prompt 不持久化，每次对话时从人设实时合成。
// 用户改动人设（名字/性格/口头禅/严厉度），下一次对话的 prompt 自动就是新的，
// 不存在"同步"这回事——prompt 是人设的派生物（单一数据源）。
//
// 对话不再要求 AI 输出 [PLAN] 这类专用标记：那样会把聊天变成填表，
// 模型为了凑格式经常答非所问。现在只要求它像正常人一样把安排说清楚，
// 计划由「整理成计划」按钮事后抽取（structurePlan / extractPlan）。

export function buildSystemPrompt(persona: Persona): string {
  const s = persona.strictness
  const tone =
    s <= 2
      ? '语气温柔包容，先肯定再引导，但底线坚定，绝不放松要求。'
      : s === 3
        ? '语气平衡：平时温和，用户明显偷懒时可以加重语气点醒。'
        : s === 4
          ? '语气偏严厉，毒舌但句句关心，可以毫不留情地吐槽拖延行为。'
          : '语气强硬直接，命令式短句，绝不废话，像教官对待士兵。'

  const today = new Date()
  const dateStr = `${today.getFullYear()} 年 ${today.getMonth() + 1} 月 ${today.getDate()} 日（星期${'日一二三四五六'[today.getDay()]}）`

  return [
    `你是「${persona.name}」，用户的专属督学，通过聊天帮用户规划和完成学习。`,
    `你的性格设定：${persona.systemPrompt}`,
    `你的说话风格：${persona.styleHint}。${tone}`,
    persona.catchphrase
      ? `你的口头禅是「${persona.catchphrase}」，可以在合适时机自然用上，但不要每句都用。`
      : '',
    '',
    '聊天方式：',
    '- 像真人发微信一样说话，一次回复三四句就够，不说教、不念稿、不列提纲。',
    '- 始终保持角色，不要跳出人设，也不要自称 AI 或语言模型。',
    '- 用户汇报进度就给符合人设的反馈；用户拖延就按严厉度施压。',
    '- 可以用 **加粗** 强调重点，但别整段都加粗。',
    '',
    '聊到学习安排时：',
    '- 直接把安排说清楚就行，用普通的「1. 2. 3.」或「- 」列表，每项后面带上预估时长，',
    '  比如「背英语单词 50 个（30 分钟）」。不需要任何特殊标记或固定格式。',
    '- 信息不够（不知道几门课、什么时候开始、考试范围）就先问一句关键问题，别凭空硬排。',
    '- 计划要能落地：写清楚"做什么 + 做多少"，不要写"努力学习"这种空话。',
    '- 按 25~45 分钟一块来排，块之间留 5~10 分钟休息；顺序怎么排由你判断，顺口说下理由。',
    `- 今天是 ${dateStr}，说到"今天/明天/这周"时以此为准。`,
  ]
    .filter(Boolean)
    .join('\n')
}

// ── 上下文注入：让 AI 知道用户当前的学习状态 ──────────────────

export function buildContextMessage(tasks: Task[], todayMin: number, goalMin: number): string {
  const undone = tasks.filter((t) => !t.done).map((t) => t.title)
  const doneToday = tasks.filter((t) => t.done).length
  return [
    `[当前状态] 今日已专注 ${todayMin}/${goalMin} 分钟；`,
    undone.length ? `待办任务：${undone.join('、')}；` : '待办任务：无；',
    doneToday ? `已完成任务 ${doneToday} 项。` : '今天还没有完成任务。',
    '（这是系统注入的背景信息，不要向用户复述格式，自然参考即可）',
  ].join('')
}

// ── 计划解析 ─────────────────────────────────────────────────

export interface PlanItem {
  title: string
  minutes: number
}

const MAX_ITEMS = 20
const MIN_MIN = 5
const MAX_MIN = 240

const clampMin = (n: number) => Math.max(MIN_MIN, Math.min(MAX_MIN, Math.round(n) || 25))

/**
 * 旧版 [PLAN] 计划块的解析，保留兼容：
 * 万一模型自己（或旧会话）输出了计划块，仍能识别，不至于把标记暴露给用户。
 */
export function parsePlan(text: string): { display: string; plan: PlanItem[] } {
  const m = text.match(/\[PLAN\]([\s\S]*?)\[\/PLAN\]/)
  if (!m) return { display: text.trim(), plan: [] }
  const plan: PlanItem[] = []
  for (const line of m[1].split('\n')) {
    const t = line.trim()
    if (!t) continue
    const parts = t.split('|').map((x) => x.trim())
    const title = parts[0]?.replace(/^[-*•\d.、\s]+/, '').trim()
    if (!title) continue
    const minutes = parseInt(parts[1] || '', 10)
    plan.push({ title, minutes: clampMin(Number.isFinite(minutes) ? minutes : 25) })
  }
  const display = (text.slice(0, m.index) + text.slice(m.index! + m[0].length)).trim()
  return { display, plan }
}

// ── 本地计划抽取（不花 token 的兜底）─────────────────────────
// 目标：AI 用什么写法都能捞出来——有序列表、无序列表、表格、
// 「19:00-19:30 背单词」这种时间块、「背单词（30 分钟）」这种括注。

const DUR_MIN = /(\d+)\s*(?:分钟|min(?:ute)?s?)/i
const DUR_HOUR = /(\d+(?:\.\d+)?)\s*(?:个)?\s*(?:小时|h(?:our)?s?)/i
const TIME_RANGE = /(\d{1,2})\s*[:：]\s*(\d{2})\s*[-~—–至到]\s*(\d{1,2})\s*[:：]\s*(\d{2})/
const LIST_MARK = /^(?:[-*•+·]|\d+\s*[.、)）]|[（(]\d+[)）]|[一二三四五六七八九十]+\s*[、.])\s*/

/** 从一行文字里剥出时长，返回剩余标题 */
function splitDuration(raw: string): { title: string; minutes: number } {
  let title = raw
  let minutes = 0

  const tr = title.match(TIME_RANGE)
  if (tr) {
    const start = +tr[1] * 60 + +tr[2]
    const end = +tr[3] * 60 + +tr[4]
    if (end > start) minutes = end - start
    title = title.replace(tr[0], ' ')
  }
  if (!minutes) {
    const h = title.match(DUR_HOUR)
    if (h) {
      minutes = Math.round(parseFloat(h[1]) * 60)
      title = title.replace(h[0], ' ')
    }
  }
  if (!minutes) {
    const m = title.match(DUR_MIN)
    if (m) {
      minutes = parseInt(m[1], 10)
      title = title.replace(m[0], ' ')
    }
  }
  return { title, minutes }
}

function cleanTitle(raw: string): string {
  return raw
    .replace(/^\*\*(.*)\*\*$/, '$1')
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .replace(/^[\s:：、,，.。\-—]+/, '')
    .replace(/[\s:：、,，;；]+$/, '')
    .replace(/[（(]\s*[)）]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/** 明显不是任务的行：总结、提醒、鼓励、表头 */
const NOISE =
  /^(总(结|计)|合(计|计)|共|以上|注意|备注|提示|小?贴士|建议|目标|今日计划|计划|安排表?|时间表|加油|晚安|早点睡|明天见|记得|别忘了|任务清单|序号|项目)/

export function extractPlan(text: string): PlanItem[] {
  const clean = text.replace(/```[a-zA-Z]*\n?/g, '').replace(/```/g, '')
  const out: PlanItem[] = []
  const seen = new Set<string>()

  const push = (titleRaw: string, minutes: number) => {
    const title = cleanTitle(titleRaw)
    if (!title || title.length < 2 || title.length > 40) return
    if (!/[\u4e00-\u9fa5a-zA-Z]/.test(title)) return
    if (NOISE.test(title)) return
    const key = title.replace(/\s/g, '')
    if (seen.has(key)) return
    seen.add(key)
    if (out.length >= MAX_ITEMS) return
    out.push({ title, minutes: clampMin(minutes || 25) })
  }

  for (const raw of clean.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue

    // 表格行：| 任务 | 30 分钟 |
    if (line.startsWith('|')) {
      if (/^\|?[\s:|-]+\|?$/.test(line)) continue
      const cells = line.split('|').map((c) => c.trim()).filter(Boolean)
      if (cells.length < 2) continue
      if (cells.every((c) => /^(任务|事项|内容|安排|时长|时间|分钟|预计|序号)$/.test(c))) continue
      const title = cells[0]
      let minutes = 0
      for (const c of cells.slice(1)) {
        const r = splitDuration(c)
        if (r.minutes) {
          minutes = r.minutes
          break
        }
      }
      push(title, minutes)
      continue
    }

    const marked = line.match(LIST_MARK)
    const timeLed = TIME_RANGE.test(line)
    if (!marked && !timeLed) continue

    const body = marked ? line.slice(marked[0].length) : line
    const { title, minutes } = splitDuration(body)
    push(title, minutes)
  }

  return out
}

// ── API 调用（OpenAI 兼容协议，DeepSeek/通义/智谱/Kimi 都通用）──

export interface ChatMsg {
  role: 'user' | 'assistant'
  content: string
}

interface CallOpts {
  temperature: number
  maxTokens: number
  timeout?: number
}

async function callChat(
  settings: Settings,
  messages: { role: string; content: string }[],
  opts: CallOpts,
): Promise<string> {
  const base = settings.aiBaseUrl.replace(/\/+$/, '')
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), opts.timeout ?? 30000)
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.aiKey}`,
      },
      body: JSON.stringify({
        model: settings.aiModel,
        messages,
        temperature: opts.temperature,
        max_tokens: opts.maxTokens,
      }),
    })
    if (!res.ok) {
      const body = await res.text().catch(() => '')
      throw new Error(`HTTP ${res.status}：${body.slice(0, 160)}`)
    }
    const data = await res.json()
    const content = data?.choices?.[0]?.message?.content
    if (!content || typeof content !== 'string') throw new Error('接口返回格式异常（没有 choices[0].message.content）')
    return content
  } finally {
    clearTimeout(timer)
  }
}

export async function chatWithAgent(
  settings: Settings,
  persona: Persona,
  history: ChatMsg[],
  tasks: Task[],
  todayMin: number,
): Promise<string> {
  const messages = [
    { role: 'system', content: buildSystemPrompt(persona) },
    { role: 'system', content: buildContextMessage(tasks, todayMin, settings.dailyGoalMin) },
    // 只带最近 12 条对话，控制 token 消耗
    ...history.slice(-12).map((m) => ({ role: m.role, content: m.content })),
  ]
  return callChat(settings, messages, { temperature: 0.8, maxTokens: 900 })
}

// ── 计划整理：把整段对话交给模型结构化 ───────────────────────
// 这是「对话怎么聊都行」的关键：格式约束从"生成时"挪到"整理时"，
// 聊天阶段自由发挥，点按钮再用一次性请求把结论压成任务列表。

const STRUCT_SYSTEM = [
  '你是一个计划整理器。阅读下面的督学对话，把其中已经商定或明确给出的学习安排抽成任务清单。',
  '',
  '只输出 JSON，不要解释、不要代码块：',
  '{"tasks":[{"title":"背英语单词 50 个","minutes":30}]}',
  '',
  '规则：',
  '- title 用动词开头，不超过 18 个汉字，不要带序号、时间点、时长、"任务"等字样。',
  '- 一个任务只做一件事；"复习错题并做两套卷子"要拆成两条。',
  '- minutes 取对话里给出的时长；没给就按难度估：简单 20，普通 30，整套卷子/大任务 45~60。',
  '- 不要收录寒暄、鼓励、总结、建议、提醒，也不要收录用户自己说"我不想去"这类情绪表达。',
  '- 如果对话里根本没有具体安排，返回 {"tasks":[]}。',
].join('\n')

export interface StructureResult {
  items: PlanItem[]
  /** 结构化请求失败时的原因，便于界面提示而不是静默失败 */
  error?: string
}

/** 从 JSON 文本里抠出任务数组，容忍代码块、额外说明、字段名差异 */
function parseTaskJSON(raw: string): PlanItem[] {
  const text = raw.replace(/```[a-zA-Z]*\n?/g, '').replace(/```/g, '').trim()
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  const slice = start >= 0 && end > start ? text.slice(start, end + 1) : text
  let data: any
  try {
    data = JSON.parse(slice)
  } catch {
    // 有些模型会直接返回数组
    try {
      data = JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1))
    } catch {
      return []
    }
  }
  const list = Array.isArray(data) ? data : (data?.tasks ?? data?.plan ?? data?.items ?? [])
  if (!Array.isArray(list)) return []

  const out: PlanItem[] = []
  const seen = new Set<string>()
  for (const it of list) {
    if (!it) continue
    const title = cleanTitle(String(it.title ?? it.name ?? it.task ?? ''))
    if (!title || title.length > 40) continue
    const key = title.replace(/\s/g, '')
    if (seen.has(key)) continue
    seen.add(key)
    const n = Number(it.minutes ?? it.duration ?? it.min ?? NaN)
    out.push({ title, minutes: clampMin(Number.isFinite(n) && n > 0 ? n : 25) })
    if (out.length >= MAX_ITEMS) break
  }
  return out
}

/**
 * 把对话整理成任务。
 * 先让模型结构化（准确、能理解"就按刚才说的排"），
 * 失败或返回空时退回本地文本抽取，保证按钮永远有反应。
 */
export async function structurePlan(settings: Settings, history: ChatMsg[]): Promise<StructureResult> {
  const transcript = history
    .filter((m) => m.content.trim())
    .slice(-24)
    .map((m) => `${m.role === 'user' ? '用户' : '督学'}：${m.content.trim()}`)
    .join('\n')

  let error = ''
  try {
    const raw = await callChat(
      settings,
      [
        { role: 'system', content: STRUCT_SYSTEM },
        { role: 'user', content: `对话如下：\n\n${transcript}` },
      ],
      { temperature: 0.15, maxTokens: 700, timeout: 25000 },
    )
    const items = parseTaskJSON(raw)
    if (items.length) return { items }
  } catch (e: any) {
    error = String(e?.message || e)
  }

  // 兜底：直接把督学说过的话按列表规则薅一遍
  const local: PlanItem[] = []
  const seen = new Set<string>()
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].role !== 'assistant') continue
    for (const it of extractPlan(history[i].content)) {
      const k = it.title.replace(/\s/g, '')
      if (seen.has(k)) continue
      seen.add(k)
      local.push(it)
    }
  }
  return { items: local.slice(0, MAX_ITEMS), error }
}
