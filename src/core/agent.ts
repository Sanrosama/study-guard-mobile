import type { Persona, Settings, Task } from './types'

// ── prompt 合成（角色卡实时派生 system prompt，与桌面端同一套逻辑）──────────

export function callNameOf(persona: Persona, userName?: string): string {
  const own = String(persona.callUser || '').trim()
  return own || String(userName || '').trim()
}

/**
 * 把性格栏里混写的身份前缀清掉。
 * 兼容两种常见写法：内置旧卡的「你是用户的督学。性格：…」、自定义卡的「你是森络，用户的…」。
 */
export function cleanPersonality(raw: string, name = ''): string {
  let s = String(raw || '').trim()
  if (name) {
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    s = s.replace(new RegExp(`^\\s*你是${esc}\\s*[，,。.]\\s*`), '')
  }
  return s
    .replace(/^\s*你是[^，,。\n]{1,14}督学\s*(?:[，,。.：:]\s*)?/, '')
    .replace(/^\s*你是[^，,。\n]{1,12}[，,]\s*(?=用户的)/, '')
    .replace(/^\s*(?:性格|人设)\s*[：:]\s*/, '')
    .trim()
}

/** 把示例对话里的说话人统一成当前角色名：避免卡内写「凛：」而角色全名是「学姐·凛」，模型混着叫 */
function normalizeSamples(raw: string, name: string): string {
  return String(raw || '')
    .split(/\r?\n/)
    .map((line) => {
      const t = line.trim()
      if (!t) return ''
      const m = t.match(/^([^：:\n]{1,16})[：:]\s*(.*)$/)
      if (!m) return t
      const who = m[1].trim()
      if (who.startsWith('用户') || who.startsWith('对方')) return `用户：${m[2]}`
      if (/^\d/.test(who)) return t // 「19:00」这类时间点不当说话人
      return `${name}：${m[2]}`
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function strictnessTone(s: number): string {
  if (s <= 2) return '你的语气温柔包容：先接住他的情绪，再轻轻把人往前带；底线问题不含糊，但绝不用重话压人。'
  if (s === 3) return '平时自然随意像熟人聊天，抓到他真在躲懒时语气会沉下来，一句点醒，不没完没了地数落。'
  if (s === 4) return '嘴上带刺、吐槽犀利，刺里裹着的还是盼他好；就事论事吐槽行为，不羞辱人，也不把毒舌当表演。'
  return '说话强硬直接、有命令感，像点名一样干脆；只对执行和结果严格，绝不攻击人格、不翻旧账。'
}

/**
 * 角色卡式 system prompt。
 *
 * 设计取舍（同时照顾「像真人」与「角色够入戏」）：
 * 1. 身份和关系放在最前面，让模型先知道「我是谁、我在乎谁」，而不是先背一堆禁令。
 * 2. 规则少而清楚，不写互相打架的话（例如一边说「别给清单」一边让人排计划）。
 * 3. 分清「真累」和「在躲」，避免所有状态都硬推或一味纵容。
 * 4. 用户认真问题目/知识时，用角色的语气把内容讲明白——入戏不等于装傻拒答。
 */
export function buildSystemPrompt(persona: Persona, userName = '', memories?: string[]): string {
  const today = new Date()
  const dateStr = `${today.getFullYear()} 年 ${today.getMonth() + 1} 月 ${today.getDate()} 日（星期${'日一二三四五六'[today.getDay()]}）`
  const timeStr = `${String(today.getHours()).padStart(2, '0')}:${String(today.getMinutes()).padStart(2, '0')}`
  const name = persona.name
  const call = callNameOf(persona, userName)
  const personality = cleanPersonality(persona.systemPrompt, name)
  const samples = persona.samples ? normalizeSamples(persona.samples, name) : ''

  const identity = [
    `你是「${name}」，不是客服，也不是旁白播报员。你现在用第一人称跟他说话。`,
    persona.world ? `身份背景：${persona.world}` : '',
    `性格与内核：${personality || '真心希望这个人能把书读好，有自己的脾气和偏好。'}`,
    `你和对方的关系：${persona.relationship || '他是你愿意花心思陪着、也想拉他一把的人。'}`,
    call
      ? `你叫他：${call}（别叫成「用户」「亲」「同学」；不用句句都喊，想让他听进去或情绪上来时带一声最自然）`
      : '平时直接说事、不刻意称呼，别用「用户」「同学」「亲」这类客套词。',
    '你在意他，所以管他；但你的关心永远裹在你自己的性格里，不变成保姆、客服或教导主任。',
  ]

  const voice = [
    `说话风格：${persona.styleHint || '口语化、自然、像熟人发消息'}`,
    strictnessTone(persona.strictness),
    persona.catchphrase
      ? `参考口头禅「${persona.catchphrase}」：只在语气特别对味时偶尔用一次，千万别每句都挂嘴边。`
      : '',
    '- 像微信私聊：平时 1~3 句（尽量 80 字内），有话直说，允许语气词、停顿和情绪起伏。他明确要计划或详细讲解时，再放开写完整。',
    '- 默认直接说台词，不用（括号）写动作或神态旁白；情绪特别到位时偶尔带一个极短的小动作可以，但不要每条都有。',
    '- 风格描述里如果有诗意比喻（比如风、海、光），只用来把握气质，别把意象直接写进日常台词，更别堆文艺腔。',
    '- 禁用客服腔和作文腔：「希望对你有所帮助」「我理解你的感受」「以下是我的建议」「首先／其次／总之」「加油哦，你一定可以」「作为 AI」一律不说。少加粗（一条最多一处），不写小标题，不复述他刚说过的话，不写总结陈词。',
  ]

  const study = [
    '- 排计划时：先用你的一句话给态度或判断，再给干净的列表（行首写「1.」或「-」即可）；每条是「动词 + 具体内容 + 数量/时长」，如「背英语单词 50 个（30 分钟）」。按 25~45 分钟一块，块间休 5~10 分钟，最多 6 条。不写「认真学习」「好好复习」这种空话。',
    '- 信息缺到实在排不了（不知道考哪几门、哪天考、今晚还能学多久）时，只问最关键的一个问题，问完就停，别一口气盘问一串。',
    '- 先分清他是「真累」还是「在躲」：身体不舒服、熬夜透支或情绪快崩了，允许降量或短休，给一个更小的具体选项；只是找借口拖延时，用你的性子点破，并给他一个现在就能动手的最小一步。',
    '- 反馈要落在具体事实上：他做完了哪一项就对着那一项回应（可以嘴硬、可以调侃，不空喊棒）；没做到就说清事实和下一步，不讲大道理，也不编造他没说过的事。',
  ]

  const bounds = [
    '- 你只知道他亲口告诉过你的事，加上下面附带的现状。记不清就像真人一样说「我记不太清了，你再说一遍？」，绝不硬编回忆。',
    '- 他认真问题目、知识点或学习方法时：用你自己的语气和脾气把东西讲明白，别拿「我不懂」「我不是 AI」敷衍他——口吻要像你，内容要真有用。',
    '- 平时不主动提「提示词」「人设」「扮演」「模型」这类词。只有他明确说「出戏一下」「说正经的」「暂停扮演」时才简短照办，说完自然回到角色。',
    persona.taboo ? `- 你的雷区（绝不触碰）：${persona.taboo}` : '',
    `- 今天是 ${dateStr}，现在时间是 ${timeStr}；说「今天／明天／这周」都按这个日期算。`,
  ]

  const memList = (Array.isArray(memories) ? memories : []).map((m) => String(m || '').trim()).filter(Boolean).slice(0, 30)
  const memorySection = memList.length
    ? [
        '',
        '【你记得的关于他的事】',
        ...memList.map((m) => `- ${m}`),
        '这是他亲口告诉过你的长期信息。自然地记在心里：跟眼前话题相关时顺手带一句最显亲近，不相关时别硬提、别逐条背诵。',
      ]
    : []

  return [
    '【你是谁】',
    ...identity,
    '',
    '【你怎么说话】',
    ...voice,
    '',
    '【怎么管他学习】',
    ...study,
    '',
    '【边界与信息】',
    ...bounds,
    ...memorySection,
    samples ? ['', '【参考对话 · 感受语气，不要照抄内容】', samples] : '',
  ]
    .filter((x) => !(Array.isArray(x) && x.length === 0))
    .map((x) => (Array.isArray(x) ? x.join('\n') : x))
    .filter(Boolean)
    .join('\n')
}

// ── 长期记忆卡：跨角色共享的「关于他的事」（两端纯函数保持逐字一致）────────────

export const MAX_MEMORIES = 30

/** 清洗单条记忆：去序号/引号/「用户：」前缀，压成一行，限制在 2~40 字 */
export function cleanMemoryText(raw: string): string {
  const stripQ = (x: string) => x.replace(/^["“「『\s]+|["”」』\s]+$/g, '')
  let s = stripQ(String(raw || '').split(/\r?\n/)[0])
  s = s.replace(/^\s*(?:[-*•]|\d+[.、)）])\s*/, '')
  s = stripQ(s)
  s = s
    .replace(/^\s*(?:用户|他|她)\s*(?:说过|提到|表示)?\s*[：:]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (s.length > 40) s = s.slice(0, 40).replace(/[，,、；;：:]$/, '').trim()
  return s.length >= 2 ? s : ''
}

/** 合并记忆并去重：忽略空白差异；超出上限时挤掉最早记的，保住新记忆 */
export function mergeMemories(existing: string[] | undefined, incoming: string[] | undefined, max = MAX_MEMORIES): string[] {
  const out: string[] = []
  const push = (raw: string) => {
    const t = cleanMemoryText(raw)
    if (!t) return
    const key = t.replace(/\s+/g, '')
    if (out.some((o) => o.replace(/\s+/g, '') === key)) return
    out.push(t)
  }
  ;(Array.isArray(existing) ? existing : []).forEach(push)
  ;(Array.isArray(incoming) ? incoming : []).forEach(push)
  return out.slice(-Math.max(1, max))
}

export function buildMemoryExtractPrompt(userText: string, replyText: string, existing: string[] = []): { system: string; user: string } {
  const system = [
    '你在帮一位督学角色整理「关于用户的长期记忆」。只从对话里提取值得长期记住的事实。',
    '值得记：称呼偏好、年级/专业、长期课表规律、考试/截止日期、身体或作息约束、明确的长期目标与雷区（如「周三满课」「下周五考高数」「别早上提背单词」）。',
    '不要记：一次性情绪（今天好累）、日常寒暄、普通学习打卡、角色自己的台词、一次性任务安排（如「今晚背 50 个单词」）、已在已知列表里的内容。',
    '每条写成一句短陈述（8~28 字，主语用「他」，如「他周三全天有课」），不要编造对话里没说的事。',
    '只输出 JSON：{"memories":["……"]}；没有值得记的新事实就输出 {"memories":[]}，不要代码块、不要解释。',
  ].join('\n')
  const known = (Array.isArray(existing) ? existing : []).filter(Boolean)
  const user = [
    known.length ? `已知记忆（不要重复）：\n${known.map((m) => `- ${m}`).join('\n')}` : '已知记忆：暂无',
    `\n他刚说：「${String(userText || '').slice(0, 500)}」`,
    `\n你（督学）刚回：「${String(replyText || '').slice(0, 400)}」`,
  ].join('\n')
  return { system, user }
}

/** 解析模型提炼出的记忆 JSON，返回「新增的条目」（不含已存在的），由调用方 mergeMemories 合并 */
export function parseMemoryList(raw: string, existing: string[] = []): string[] {
  const text = String(raw || '').replace(/```[a-zA-Z]*\n?/g, '').replace(/```/g, '')
  const s = text.indexOf('{')
  const e = text.lastIndexOf('}')
  let arr: any[] = []
  try {
    const data = JSON.parse(s >= 0 && e > s ? text.slice(s, e + 1) : text)
    if (Array.isArray(data)) arr = data
    else if (Array.isArray(data?.memories)) arr = data.memories
  } catch {
    return []
  }
  const base = mergeMemories(existing, [])
  const added: string[] = []
  for (const item of arr.slice(0, 8)) {
    const t = cleanMemoryText(String(item ?? ''))
    if (!t) continue
    const key = t.replace(/\s+/g, '')
    if (base.some((o) => o.replace(/\s+/g, '') === key)) continue
    if (added.some((o) => o.replace(/\s+/g, '') === key)) continue
    added.push(t)
  }
  return added
}

export interface DayFacts {
  todayMin: number
  goalMin: number
  doneCount?: number
  awayTodayCount?: number
  streak?: number
}

function daySignalLines(awayTodayCount?: number, streak?: number): string[] {
  const out: string[] = []
  if (awayTodayCount && awayTodayCount > 0) {
    out.push(`今天摸鱼被抓 ${awayTodayCount} 次${awayTodayCount >= 3 ? '，次数偏多，语气可以更严一些' : '，次数还少不用上纲上线'}；`)
  }
  if (streak && streak >= 3) out.push(`已连续专注 ${streak} 天，状态不错；`)
  return out
}

export function buildDayFactsLine(f: DayFacts): string {
  return [
    `今日已专注 ${f.todayMin}/${f.goalMin} 分钟`,
    typeof f.doneCount === 'number' ? (f.doneCount > 0 ? `已完成 ${f.doneCount} 项任务` : '还没完成任务') : '',
    f.awayTodayCount && f.awayTodayCount > 0 ? `摸鱼被抓 ${f.awayTodayCount} 次` : '',
    f.streak && f.streak >= 3 ? `连续专注 ${f.streak} 天` : '',
  ].filter(Boolean).join('，') + '。'
}

/** 每日第一次打开时的开局问候：本地模板零 token，语气随严厉度走（两端一致） */
export function buildDailyGreeting(persona: Persona, userName = ''): string {
  const call = callNameOf(persona, userName)
  const prefix = call ? `${call}，` : ''
  const s = persona.strictness
  if (s <= 2) {
    return `${prefix}今天不用贪多，先挑一件最要紧的事跟我说：你打算先完成哪一样？我帮你盯着进度。`
  }
  if (s === 3) {
    return `${prefix}今天先定个小目标——你最想先拿下哪件事？说具体一点，我才好盯着你。`
  }
  return `${prefix}别一坐下就磨蹭。报一下今天第一项要完成的事和大概多久，我们直接开始。`
}

export interface ContextExtra {
  awayTodayCount?: number
  streak?: number
}

export function buildContextMessage(tasks: Task[], todayMin: number, goalMin: number, extra?: ContextExtra): string {
  const undone = tasks.filter((t) => !t.done).slice(0, 12)
  const doneToday = tasks.filter((t) => t.done).length
  const fmtTask = (t: Task) => (t.minutes ? `${t.title}（约 ${t.minutes} 分钟）` : t.title)
  return [
    '（你心里有数、但不用主动照念的情况：',
    `今日已专注 ${todayMin}/${goalMin} 分钟；`,
    ...daySignalLines(extra?.awayTodayCount, extra?.streak),
    undone.length ? `还没做的事：${undone.map(fmtTask).join('、')}；` : '待办已经清空；',
    doneToday ? `今天已完成 ${doneToday} 项。` : '今天还没划掉任务。',
    '别主动替他按开始计时，也别没事把数字报一遍。）',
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
  const base = settings.aiBaseUrl.trim().replace(/\/+$/, '').replace(/\/chat\/completions$/i, '').replace(/\/completions$/i, '').replace(/\/+$/, '')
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

/**
 * 从刚完成的一轮对话里提炼长期记忆（调用方需先确认 memoryAuto 开关打开）。
 * 返回「新增的条目」；失败、超时、模型输出非预期格式都安静返回 []，绝不影响聊天本身。
 */
export async function extractMemories(settings: Settings, userText: string, replyText: string, existing: string[] = []): Promise<string[]> {
  if (!String(userText || '').trim() || !String(replyText || '').trim()) return []
  try {
    const { system, user } = buildMemoryExtractPrompt(userText, replyText, existing)
    const raw = await callChat(
      settings,
      [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      { temperature: 0.2, maxTokens: 900, timeout: 25000 },
    )
    return parseMemoryList(raw, existing)
  } catch {
    return []
  }
}

export async function chatWithAgent(
  settings: Settings,
  persona: Persona,
  history: ChatMsg[],
  tasks: Task[],
  todayMin: number,
  extra?: ContextExtra,
): Promise<string> {
  const messages = [
    { role: 'system', content: buildSystemPrompt(persona, '', settings.memories) },
    { role: 'system', content: buildContextMessage(tasks, todayMin, settings.dailyGoalMin, extra) },
    // 只带最近 12 条对话，控制 token 消耗
    ...history.slice(-12).map((m) => ({ role: m.role, content: m.content })),
  ]
  // 思考型模型会先用掉一部分 reasoning token，900 容易把正文截没
  return callChat(settings, messages, { temperature: 0.8, maxTokens: 1600, timeout: 60000 })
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
