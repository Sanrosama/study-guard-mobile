// agent.ts 全链路测试：prompt 合成 → 自由格式计划抽取 → mock 对话 → 结构化整理 → 错误路径
// 运行：node scripts/test-agent.mjs（脚本内自动编译 agent.ts 并启动 mock 服务）
import { execSync, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outDir = path.join(root, 'scripts', '.agent-test-out')

// 1. 编译 agent.ts（import type 会被擦除，产物无 RN 依赖，可直接在 Node 跑）
// 用独立 tsconfig：项目 tsconfig 带 RN 类型，和在命令行直接指定文件会冲突（TS5112）
execSync(`npx tsc -p scripts/tsconfig.agent.json`, { cwd: root, stdio: 'pipe' })
const { createRequire } = await import('node:module')
const require = createRequire(import.meta.url)
const agent = require(path.join(outDir, 'agent.js'))

let pass = 0, fail = 0
const check = (name, ok, extra = '') => {
  console.log(`${ok ? '✅' : '❌'} ${name}${extra ? ' —— ' + extra : ''}`)
  ok ? pass++ : fail++
}

// ── 2. prompt 合成（人设 → prompt 实时派生）──
const strictPersona = {
  id: 't1', name: '测试学姐', strictness: 5,
  systemPrompt: '退伍教官转型督学，信奉令行禁止。',
  styleHint: '短句、命令式、偶尔毒舌',
  catchphrase: '别废话，坐下。',
}
const p1 = agent.buildSystemPrompt(strictPersona)
check('prompt 含人设名', p1.includes('测试学姐'))
check('prompt 含性格设定', p1.includes('退伍教官'))
check('prompt 含口头禅', p1.includes('别废话，坐下。'))
check('strictness=5 → 强硬语气', p1.includes('强硬直接'))
check('prompt 不再要求 [PLAN] 专用格式', !p1.includes('[PLAN]'))
check('prompt 允许普通列表 + 时长写法', p1.includes('（30 分钟）') && p1.includes('列表'))
check('prompt 注入了今天日期（相对时间可用）', /今天是 \d{4} 年 \d{1,2} 月 \d{1,2} 日/.test(p1))

const p2 = agent.buildSystemPrompt({ ...strictPersona, name: '小满', strictness: 1, catchphrase: '' })
check('strictness=1 → 温柔语气', p2.includes('温柔包容'))
check('无口头禅时该句被剔除', !p2.includes('口头禅'))
check('改人设 → prompt 立即不同（自动同步）', p2.includes('小满') && !p2.includes('测试学姐'))

// ── 3. 旧版 [PLAN] 兼容解析 ──
const legacy = '给你排好了，照做。\n\n[PLAN]\n背单词 | 30\n- 数学卷子一套 | 45\n无分钟数的任务\n[/PLAN]\n有问题再叫我。'
const legacyParsed = agent.parsePlan(legacy)
check('旧格式仍能解析（3 项）', legacyParsed.plan.length === 3)
check('旧格式分钟数正确', legacyParsed.plan[0].minutes === 30 && legacyParsed.plan[1].minutes === 45)
check('旧格式默认 25 分钟', legacyParsed.plan[2].minutes === 25)
check('旧格式标记不残留在展示文本', !legacyParsed.display.includes('[PLAN]'))

// ── 4. 自由格式抽取：这是"对话格式不用规定那么死"的核心 ──
const freeform = [
  '行，今晚这样安排：',
  '',
  '1. **背英语单词 50 个**（30 分钟）',
  '2. 数学第三章习题 45分钟',
  '3. 整理错题，1 小时',
  '',
  '| 任务 | 时长 |',
  '| --- | --- |',
  '| 背政治大题 | 20 分钟 |',
  '',
  '19:00-19:40 做英语阅读',
  '- 复习今天的课堂笔记（15 分钟）',
  '- 复习今天的课堂笔记（15 分钟）',
  '',
  '总结：今天先这样，加油。',
].join('\n')

const free = agent.extractPlan(freeform)
const titles = free.map((x) => x.title)
console.log('   抽取结果:', free.map((x) => `${x.title}|${x.minutes}`).join('  '))
check('有序列表被抽取', titles.some((t) => t.includes('背英语单词 50 个')))
check('** 加粗标记被清掉', !titles.some((t) => t.includes('*')))
check('括号里的时长被识别（30）', free.find((x) => x.title.includes('背英语单词'))?.minutes === 30)
check('紧贴数字的分钟被识别（45）', free.find((x) => x.title.includes('数学第三章'))?.minutes === 45)
check('小时换算成分钟（60）', free.find((x) => x.title.includes('整理错题'))?.minutes === 60)
check('Markdown 表格被抽取（20）', free.find((x) => x.title.includes('背政治大题'))?.minutes === 20)
check('时间块换算时长（40）', free.find((x) => x.title.includes('做英语阅读'))?.minutes === 40)
check('重复项被去掉', free.filter((x) => x.title.includes('课堂笔记')).length === 1)
check('总结/鼓励不被当成任务', !titles.some((t) => t.includes('总结') || t.includes('加油')))
check('没有计划的闲聊 → 0 项', agent.extractPlan('今天天气不错，随便聊聊。').length === 0)

// ── 5. mock 服务全链路对话 ──
const mock = spawn(process.execPath, [path.join(root, 'scripts', 'mock-ai-server.mjs'), '8399'], { stdio: ['ignore', 'pipe', 'pipe'] })
const mockLog = []
mock.stdout.on('data', (d) => mockLog.push(String(d)))
mock.stderr.on('data', (d) => mockLog.push('[err] ' + d))
await new Promise((r) => setTimeout(r, 800))

const settings = {
  aiBaseUrl: 'http://127.0.0.1:8399/v1',
  aiKey: 'test-key-123',
  aiModel: 'deepseek-chat',
  dailyGoalMin: 120,
}
const tasks = [
  { id: 'a', title: '背单词', done: false, createdAt: 0 },
  { id: 'b', title: '数学卷子', done: false, createdAt: 1 },
]

const reply = await agent.chatWithAgent(settings, strictPersona, [{ role: 'user', content: '帮我安排今晚的学习计划' }], tasks, 35)
check('拿到回复', typeof reply === 'string' && reply.length > 10)
check('回复里没有 [PLAN] 标记', !reply.includes('[PLAN]'))

const fromReply = agent.extractPlan(reply)
check('自然回复里能抽出 3 项计划', fromReply.length === 3, fromReply.map((x) => `${x.title}|${x.minutes}`).join(' '))
check('计划项标题干净（去掉加粗）', fromReply[0].title === '背英语单词 50 个')

const log = mockLog.join('')
check('mock 收到正确鉴权头', log.includes('Bearer test-key-123'))
check('mock 收到模型名', log.includes('deepseek-chat'))
check('system#1 是人设 prompt', log.includes('测试学姐'))
check('system#2 注入了当前状态（待办任务）', log.includes('背单词') && log.includes('数学卷子'))
check('最后一条是用户消息', log.includes('帮我安排今晚的学习计划'))

// ── 6. 结构化整理（重点功能）──
const history = [
  { role: 'assistant', content: `${strictPersona.name}上线。今天想学点什么？` },
  { role: 'user', content: '帮我安排今晚的学习计划' },
  { role: 'assistant', content: reply },
]
const structured = await agent.structurePlan(settings, history)
console.log('   结构化结果:', structured.items.map((x) => `${x.title}|${x.minutes}`).join('  '))
check('结构化返回 3 项', structured.items.length === 3)
check('JSON 代码块被正确剥离', structured.items[0].title === '背英语单词 50 个')
check('结构化保留原时长', structured.items[1].minutes === 45)
check('结构化拼接了对话全文', mockLog.join('').includes('督学：') && mockLog.join('').includes('用户：'))

// ── 7. 结构化失败 → 本地抽取兜底 ──
const fb = await agent.structurePlan(settings, [
  { role: 'user', content: 'FALLBACK 帮我排一下' },
  { role: 'assistant', content: reply },
])
check('结构化失败时走本地兜底（仍有 3 项）', fb.items.length === 3, fb.items.map((x) => x.title).join('/'))

// ── 8. 错误路径：密钥错误应抛出带 HTTP 状态的错误 ──
let errMsg = ''
try {
  await agent.chatWithAgent({ ...settings, aiKey: 'wrong-key' }, strictPersona, [{ role: 'user', content: 'hi' }], tasks, 0)
} catch (e) {
  errMsg = String(e.message)
}
check('错误密钥 → 抛出 HTTP 401', errMsg.includes('401'), errMsg.slice(0, 60))

const bad = await agent.structurePlan({ ...settings, aiKey: 'wrong-key' }, [
  { role: 'assistant', content: reply },
])
check('整理时鉴权失败 → 返回 error 而不是抛异常', !!bad.error && bad.items.length === 3)

// ── 9. 本地台词引擎：最近不重复 + 口头禅硬拼收敛 ──
const quotes = require(path.join(outDir, 'quotes.js'))
{
  quotes._resetRecentLines()
  const bank4 = ['甲句', '乙句', '丙句', '丁句']
  // rand 恒为 0：若不去重会永远抽第 1 句；开启去重后前 4 次应依次拿满 4 句
  const seq = []
  for (let i = 0; i < 4; i++) {
    seq.push(quotes.pickNoRepeat(bank4, seq, 3, () => 0).line)
  }
  check('pickNoRepeat：4 句库第一轮 4 句各出现一次', new Set(seq).size === 4, seq.join('/'))

  // 极值边界：只剩 2 句时 rand 恒为 0 也应交替出现，不会死磕第一句
  const pairSeq = []
  let h = []
  for (let i = 0; i < 4; i++) {
    const r = quotes.pickNoRepeat(['左', '右'], h, 3, () => 0)
    h = r.recent
    pairSeq.push(r.line)
  }
  check('pickNoRepeat：只剩 2 句时也不连着重复', pairSeq[0] !== pairSeq[1] && pairSeq[1] !== pairSeq[2], pairSeq.join('/'))

  const testP = { id: 't-poke', name: '测试学姐', catchphrase: '口头禅在此。', lines: { lock: ['立刻归位，现在'], idle: ['走开 {away} 了。'] } }
  quotes._resetRecentLines()
  // 在 lock 场景强制触发 rand=0（低于 8%），也绝不缀口头禅（威慑场景不串味）
  const lockLine = quotes.pickLine(testP, 'lock', {}, { rand: () => 0 })
  check('锁机威慑场景不硬拼口头禅', lockLine === '立刻归位，现在', lockLine)

  quotes._resetRecentLines()
  // greet 场景没有标点结尾的原句：触发口头禅时自动补句号分隔
  const greetP = { ...testP, lines: { greet: ['今天也交给我吧'] } }
  const greetLine = quotes.pickLine(greetP, 'greet', {}, { rand: () => 0 })
  check('轻松场景偶发缀口头禅时标点分隔干净', greetLine === '今天也交给我吧。 口头禅在此。', greetLine)

  quotes._resetRecentLines()
  // 偶发概率 < 8% 之外不缀：rand 返回 0.5（>= 0.08）时原句保持原样
  const plainLine = quotes.pickLine(greetP, 'greet', {}, { rand: () => 0.5 })
  check('口头禅硬拼概率收敛到 8% 以下', plainLine === '今天也交给我吧', plainLine)
}

const { formatBytes } = require(path.join(outDir, 'format.js'))
check('formatBytes：0 / 负值 / 非法值显示 0 B', formatBytes(0) === '0 B' && formatBytes(-5) === '0 B' && formatBytes(NaN) === '0 B')
check('formatBytes：B 与 KB 边界', formatBytes(512) === '512 B' && formatBytes(1024) === '1 KB' && formatBytes(1536) === '1.5 KB')
check('formatBytes：MB 与 GB 边界', formatBytes(3.5 * 1024 * 1024) === '3.5 MB' && formatBytes(32 * 1024 * 1024) === '32 MB' && formatBytes(1024 ** 3) === '1 GB')

// ── 全量备份构建与恢复校验（core/backup.ts）──
const bk = require(path.join(outDir, 'backup.js'))
const defSettings = {
  personaId: 'lin', focusMin: 25, breakMin: 5, longBreakMin: 15, longBreakEvery: 4,
  nudgeIntervalMin: 10, dailyGoalMin: 120, lockEnabled: true, studyMode: 'deep',
  whitelist: ['com.android.settings'], deepFailAfterSec: 15, deepFailLimit: 3,
  aiEnabled: true, aiBaseUrl: 'https://api.deepseek.com', aiKey: 'sk-default', aiModel: 'deepseek-chat',
  memories: ['默认记忆'], memoryAuto: false, lastDailyGreetDate: '',
}
const customP = {
  id: 'custom-keep-me', name: '自建学姐', avatar: '🌙', color: '#123456', systemPrompt: '温柔但严格',
  styleHint: '短句', catchphrase: '加油', strictness: 4, lines: { idle: ['去学习'] }, custom: true,
}

// 1. 正常构建 + 解析往返：自定义人设原 id 保留（区别于分享导入强制换 id）
const goodJson = bk.buildFullBackup({
  settings: { ...defSettings, focusMin: 45, aiKey: 'sk-user-secret' },
  customPersonas: [customP],
  tasks: [{ id: 't1', title: '写论文', done: false, createdAt: 1000, minutes: 30 }, { id: 't2', title: '完成', done: true, createdAt: 2000, doneAt: 3000 }],
  sessions: [{ id: 's1', startAt: 1000, endAt: 1510000, minutes: 25, finished: true }],
  awayStats: { date: '2026-12-29', count: 2 },
  chatHistory: [
    { id: 'm1', role: 'user', content: '我今天想学 3 小时' },
    { id: 'sys', role: 'assistant', content: '已生成计划', notice: true },
    { id: 'err', role: 'assistant', content: '接口超时', error: true },
    { id: 'm2', role: 'assistant', content: '好，先列个清单' },
  ],
}, '1.0.4')
const parsedGood = bk.parseFullBackup(goodJson, defSettings)
check('全量备份：合法构建→解析往返成功', parsedGood.ok)
if (parsedGood.ok) {
  check('全量备份：设置、API Key 与自定义人设原 id 保留',
    parsedGood.backup.data.settings.focusMin === 45 &&
    parsedGood.backup.data.settings.aiKey === 'sk-user-secret' &&
    parsedGood.backup.data.customPersonas[0]?.id === 'custom-keep-me')
  check('全量备份：任务、记录与摸鱼统计完整恢复',
    parsedGood.backup.data.tasks.length === 2 &&
    parsedGood.backup.data.sessions.length === 1 &&
    parsedGood.backup.data.awayStats.count === 2)
  check('全量备份：聊天过滤系统提示与报错横幅，只留纯对话',
    parsedGood.backup.chatHistory.length === 2 && parsedGood.backup.chatHistory[1].id === 'm2')
}

// 2. 脏数据清洗：数值夹紧、非法类型回退默认、未知字段与 __proto__ 丢弃
const dirty = JSON.parse(JSON.stringify({
  _type: 'study-guard-full-backup',
  version: 1,
  data: {
    settings: {
      focusMin: 999999, breakMin: '五分钟', studyMode: 'nuclear', lockEnabled: 'yes',
      memories: ['有效记忆', 123, '', '另一条'], unknownEvilKey: true,
    },
    customPersonas: [customP, { id: '', name: '缺id' }, { name: '缺id2' }, customP],
    tasks: [{ title: '  正常任务  ', done: '是' }, { title: '   ' }, '不是对象'],
    sessions: [{ minutes: -5, endAt: 1 }, { minutes: 5000, endAt: 1 }, { minutes: 40, endAt: 200 }],
  },
}))
Object.defineProperty(dirty.data.settings, '__proto__', { value: { polluted: true }, enumerable: true })
const dirtyRes = bk.parseFullBackup(JSON.stringify(dirty), defSettings)
check('全量备份：脏 JSON 清洗通过且可恢复', dirtyRes.ok)
if (dirtyRes.ok) {
  const s = dirtyRes.backup.data.settings
  check('全量备份：越界 focusMin 夹紧到 600、非法类型回退默认值',
    s.focusMin === 600 && s.breakMin === defSettings.breakMin && s.studyMode === 'deep' && s.lockEnabled === true)
  check('全量备份：未知字段与原型链字段绝不进入 settings',
    !Object.prototype.hasOwnProperty.call(s, 'unknownEvilKey') &&
    !Object.prototype.hasOwnProperty.call(s, '__proto__') && !s.polluted)
  check('全量备份：记忆卡只保留非空字符串且数量受限', s.memories.length === 2)
  check('全量备份：重复/残缺人设去重丢弃，残缺任务与非法时长丢弃',
    dirtyRes.backup.data.customPersonas.length === 1 &&
    dirtyRes.backup.data.tasks.length === 1 && dirtyRes.backup.data.tasks[0].title === '正常任务' &&
    dirtyRes.backup.data.tasks[0].done === false &&
    dirtyRes.backup.data.sessions.length === 1)
}

// 3. 聊天只取最近 50 条且过滤 notice/error
const manyMsgs = Array.from({ length: 80 }, (_, i) => ({ id: `m${i}`, role: 'user', content: `第${i}条` }))
const manyRes = bk.parseFullBackup({ settings: defSettings, chatHistory: manyMsgs }, defSettings)
check('全量备份：聊天最多恢复最近 50 条', manyRes.ok && manyRes.backup.chatHistory.length === 50 && manyRes.backup.chatHistory[0].id === 'm30')

// 4. 错误输入拦截：非 JSON、数组/null、人设分享文件、未知 _type、空壳对象
check('全量备份：非 JSON 字符串明确报错', bk.parseFullBackup('{broken json', defSettings).ok === false)
check('全量备份：数组 / null 拒绝', !bk.parseFullBackup('[]', defSettings).ok && !bk.parseFullBackup('null', defSettings).ok)
const personaShare = bk.parseFullBackup(JSON.stringify({ _type: 'study-guard-persona', persona: customP }), defSettings)
check('全量备份：单个人设分享文件被拦截并提示去人设页导入',
  !personaShare.ok && personaShare.error.includes('人设备份与分享'))
const unknownType = bk.parseFullBackup(JSON.stringify({ _type: 'other-app-backup', data: { settings: {} } }), defSettings)
check('全量备份：未知 _type 拦截', !unknownType.ok)
check('全量备份：完全不含设置/任务/人设的陌生 JSON 拦截', !bk.parseFullBackup('{"hello":123}', defSettings).ok)

await new Promise((r) => setTimeout(r, 300))

console.log(`\n结果：${pass} 通过 / ${fail} 失败`)
process.exit(fail ? 1 : 0)
