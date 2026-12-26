// 本地 mock OpenAI 兼容服务：验证 chatWithAgent / structurePlan 的请求格式与响应解析
// 用法：node scripts/mock-ai-server.mjs [port]
import http from 'node:http'

const port = Number(process.argv[2] || 8399)

// 督学聊天回复：自然的中文回答 + 普通列表（不再有 [PLAN] 标记）
const CHAT_REPLY = [
  '哼，总算知道来求我了。今晚就照这个来，别给我找借口：',
  '',
  '1. **背英语单词 50 个**（30 分钟）',
  '2. 数学第三章习题（45 分钟）',
  '3. 错题整理复盘（25 分钟）',
  '',
  '中间累了就歇 5 分钟，做完来跟我汇报。',
].join('\n')

// 计划整理器的返回：纯 JSON（故意包一层代码块，验证容错）
const STRUCT_REPLY =
  '```json\n{"tasks":[{"title":"背英语单词 50 个","minutes":30},{"title":"数学第三章习题","minutes":45},{"title":"错题整理复盘","minutes":25}]}\n```'

const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/v1/chat/completions') {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      const auth = req.headers.authorization || ''
      const parsed = JSON.parse(body)
      const system = String(parsed.messages?.[0]?.content || '')
      const lastUser = String(parsed.messages.at(-1)?.content || '')
      // FALLBACK 场景：结构化请求故意返回非 JSON，用来验证本地抽取兜底
      const isStruct = system.includes('计划整理器') && !lastUser.includes('FALLBACK')

      console.log('[mock] authorization:', auth)
      console.log('[mock] model:', parsed.model)
      console.log('[mock] 模式:', isStruct ? 'structure' : 'chat')
      console.log('[mock] 消息数:', parsed.messages.length)
      console.log('[mock] system#1 前 80 字:', system.slice(0, 80).replace(/\n/g, '⏎'))
      if (!isStruct) console.log('[mock] system#2(上下文):', parsed.messages[1]?.content)
      console.log('[mock] 最后一条用户消息:', String(parsed.messages.at(-1)?.content || '').slice(0, 120).replace(/\n/g, '⏎'))

      if (auth !== 'Bearer test-key-123') {
        res.writeHead(401, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: { message: 'Invalid API key' } }))
        return
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify({
          choices: [
            { message: { role: 'assistant', content: isStruct ? STRUCT_REPLY : CHAT_REPLY } },
          ],
        }),
      )
    })
  } else {
    res.writeHead(404)
    res.end()
  }
})

server.listen(port, '127.0.0.1', () => console.log(`[mock] 监听 http://127.0.0.1:${port}/v1`))
