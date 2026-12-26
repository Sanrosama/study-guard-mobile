/** 把毫秒格式化成「N 秒 / N 分 N 秒 / N 分钟」的中文时长文本 */
export function fmtAway(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000))
  if (total < 60) return `${total} 秒`
  const m = Math.floor(total / 60)
  const s = total % 60
  return s > 0 ? `${m} 分 ${s} 秒` : `${m} 分钟`
}
