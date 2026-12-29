import { NativeModules } from 'react-native'

/**
 * 全量备份文件的系统保存/选择桥（原生模块 SGBackupFile，基于系统文件选择器）。
 * 旧安装包没有此模块时 supported=false，界面降级为「复制备份文本 / 粘贴 JSON 恢复」。
 */
interface BackupFileNative {
  saveTextFile(fileName: string, content: string): Promise<{ saved: boolean }>
  openTextFile(): Promise<{ canceled: boolean; content: string }>
}

const native: BackupFileNative | undefined = (NativeModules as Record<string, unknown>)
  .SGBackupFile as BackupFileNative | undefined

export const isBackupFileSupported = !!native

export type SaveFileResult =
  | { status: 'saved' }
  | { status: 'canceled' }
  | { status: 'unsupported' }
  | { status: 'error'; message: string }

export async function saveBackupToFile(fileName: string, content: string): Promise<SaveFileResult> {
  if (!native) return { status: 'unsupported' }
  try {
    const r = await native.saveTextFile(fileName, content)
    return r?.saved ? { status: 'saved' } : { status: 'canceled' }
  } catch (e: any) {
    return { status: 'error', message: e?.message || '保存文件失败，请换个人少的存储位置重试' }
  }
}

export type OpenFileResult =
  | { status: 'opened'; content: string }
  | { status: 'canceled' }
  | { status: 'unsupported' }
  | { status: 'error'; message: string }

export async function openBackupFromFile(): Promise<OpenFileResult> {
  if (!native) return { status: 'unsupported' }
  try {
    const r = await native.openTextFile()
    if (r?.canceled) return { status: 'canceled' }
    return { status: 'opened', content: String(r?.content || '') }
  } catch (e: any) {
    return { status: 'error', message: e?.message || '读取文件失败' }
  }
}
