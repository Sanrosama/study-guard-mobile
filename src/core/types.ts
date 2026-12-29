// 移动端核心类型 —— 与桌面端同构，方便以后抽共享包

// 台词分类：每个场景一捆台词，引擎按场景随机抽取
export type Scene =
  | 'greet'      // 启动/回到界面时的招呼
  | 'start'      // 开始专注
  | 'focus'      // 专注中的随机唠叨
  | 'breakStart' // 进入休息
  | 'breakOver'  // 休息超时
  | 'taskDone'   // 完成一项任务
  | 'idle'       // 摸鱼被抓
  | 'lock'       // 触发锁机
  | 'settle'     // 睡前清算
  | 'praise'     // 一天达标时的夸奖

export type LineBank = Record<Scene, string[]>

export interface Persona {
  id: string
  name: string
  /** 立绘：内置 key 或本地图片 uri */
  avatar: string
  /**
   * 角色包 id（sg-pack/1）。指定后形象改用序列帧动画，
   * avatar 退化成静态兜底（列表缩略图等）。
   */
  packId?: string
  /** 主题色 */
  color: string
  /** 人设描述，接 AI 时作为 system prompt */
  systemPrompt: string
  /** 说话风格摘要，给 AI 用的语气锚点 */
  styleHint: string
  /** 口头禅，会被拼进台词 */
  catchphrase: string
  /** 严厉程度 1-5：影响唠叨频率、锁机强度 */
  strictness: number
  /** 可选角色卡：身份背景（不填则由性格描述承担） */
  world?: string
  /** 可选角色卡：与用户的关系 */
  relationship?: string
  /** 可选角色卡：对用户的专属称呼（优先于其他默认叫法） */
  callUser?: string
  /** 可选角色卡：雷区（绝不会做的事） */
  taboo?: string
  /** 可选角色卡：示例对话（「用户：」「名字：」分行） */
  samples?: string
  lines: LineBank
  custom?: boolean
}

export interface Task {
  id: string
  title: string
  done: boolean
  createdAt: number
  doneAt?: number
  /** 预计时长（分钟）。AI 计划导入时带上，手动新建可不填 */
  minutes?: number
}

export interface Session {
  id: string
  startAt: number
  endAt: number
  minutes: number
  taskId?: string
  finished: boolean
}

/** 学习模式三档：判定信号相同（当前前台包名），区别只在处理强度 */
export type StudyMode =
  | 'light'      // 轻度：只记录离开行为，回来提示时长，不阻断
  | 'whitelist'  // 白名单：非白名单应用被全屏遮罩盖住，可一键跳回
  | 'deep'       // 深度：离开超过阈值即判定本轮中断

/** 一次离开记录。轻度只记时长；深度在超过阈值时 fatal = true */
export interface Interrupt {
  id: string
  at: number
  /** 离开了多久（毫秒） */
  awayMs: number
  /** 离开时切到的应用包名，桌面/系统界面时为空 */
  pkg?: string
  mode: StudyMode
  /** 是否已判定本轮作废 */
  fatal: boolean
}

export interface Settings {
  personaId: string
  focusMin: number
  breakMin: number
  longBreakMin: number
  longBreakEvery: number
  /** 专注中每隔多少分钟唠叨一次 */
  nudgeIntervalMin: number
  dailyGoalMin: number
  /** 专注时全屏锁定遮罩（移动端软锁） */
  lockEnabled: boolean
  /** 学习模式（三档强度） */
  studyMode: StudyMode
  /** 白名单应用的包名，白名单模式下只有这些应用不被遮罩 */
  whitelist: string[]
  /** 深度模式：离开超过多少秒判定破功 */
  deepFailAfterSec: number
  /** 深度模式：一轮内破功累计多少次，今日进度清零 */
  deepFailLimit: number
  /** 内置智能体（AI 对话 + 制定计划） */
  aiEnabled: boolean
  /** OpenAI 兼容接口地址，如 https://api.openai.com/v1 或 https://api.deepseek.com/v1 */
  aiBaseUrl: string
  aiKey: string
  aiModel: string
  /** 长期记忆卡：她记住的关于你的事（跨角色共享，拼进聊天 system prompt） */
  memories?: string[]
  /** 是否自动从每轮聊天里提炼新的长期记忆（默认关） */
  memoryAuto?: boolean
  /** 每日开局问候最后发送日期（本地 YYYY-MM-DD），防止同一天反复发 */
  lastDailyGreetDate?: string
}

export interface Stats {
  todayMin: number
  weekMin: number
  streak: number
  doneToday: number
  daily: { date: string; minutes: number }[]
}
