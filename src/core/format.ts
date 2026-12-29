/** 把毫秒格式化成「N 秒 / N 分 N 秒 / N 分钟」的中文时长文本 */
export function fmtAway(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000))
  if (total < 60) return `${total} 秒`
  const m = Math.floor(total / 60)
  const s = total % 60
  return s > 0 ? `${m} 分 ${s} 秒` : `${m} 分钟`
}

/** 字节数转「0 B / 2 KB / 3.5 MB / 1.2 GB」，整数不带多余的 .0 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  const trim = (v: string) => v.replace(/\.0$/, '')
  const kb = bytes / 1024
  if (kb < 1024) return `${trim(kb < 10 ? kb.toFixed(1) : String(Math.round(kb)))} KB`
  const mb = kb / 1024
  if (mb < 1024) return `${trim(mb < 10 ? mb.toFixed(1) : String(Math.round(mb)))} MB`
  return `${trim((mb / 1024).toFixed(1))} GB`
}
