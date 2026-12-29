// 全量备份恢复后同步刷新常驻挂载的 ChatView 聊天列表（不重启 Activity、不丢屏幕状态）
export interface RestoredChatItem {
  id: string
  role: 'user' | 'assistant'
  content: string
}

type ChatListener = (items: RestoredChatItem[]) => void
const listeners = new Set<ChatListener>()

export function onChatRestored(fn: ChatListener): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function emitChatRestored(items: RestoredChatItem[]): void {
  for (const fn of Array.from(listeners)) fn(items)
}
