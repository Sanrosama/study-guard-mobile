// 安卓语音输入 JS 桥：原生 SGVoiceInput 模块的状态封装与降级（Expo Go / 旧包无此模块时安全返回 false）
import { NativeModules } from 'react-native'

export interface VoiceNativeState {
  status: 'idle' | 'listening' | 'processing' | 'done' | 'error' | 'cancelled'
  partial: string
  finalText: string
  error: string
  seq: number
}

export interface VoiceAvailability {
  available: boolean
  permissionGranted: boolean
}

interface SGVoiceNative {
  getStatus(): Promise<VoiceAvailability>
  getState(): Promise<VoiceNativeState>
  start(): Promise<VoiceNativeState>
  stop(): Promise<VoiceNativeState>
  cancel(): Promise<unknown>
}

const native: SGVoiceNative | undefined = (NativeModules as any).SGVoiceInput

export const isVoiceInputSupported = () => !!native

export async function getVoiceStatus(): Promise<VoiceAvailability | null> {
  if (!native) return null
  try { return await native.getStatus() } catch { return null }
}

export async function startVoiceInput(): Promise<VoiceNativeState | null> {
  if (!native) return null
  return native.start()
}

export async function stopVoiceInput(): Promise<VoiceNativeState | null> {
  if (!native) return null
  return native.stop()
}

export async function cancelVoiceInput(): Promise<void> {
  if (!native) return
  try { await native.cancel() } catch {}
}

export async function pollVoiceState(): Promise<VoiceNativeState | null> {
  if (!native) return null
  try { return await native.getState() } catch { return null }
}
