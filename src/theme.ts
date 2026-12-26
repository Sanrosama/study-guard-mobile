import { StyleSheet, TextStyle, ViewStyle } from 'react-native'

// 统一主题：与桌面端风格一致的浅色界面
export const C = {
  bg: '#f5f6fa',
  card: '#ffffff',
  text: '#22242c',
  sub: '#8a8f9c',
  line: '#eceef5',
  danger: '#e5484d',
  // 导航与链接的固定主色：不跟人设换色，保证「哪里能点」始终是同一种颜色
  accent: '#4f6ef7',
}

export const S = StyleSheet.create({
  card: {
    backgroundColor: C.card,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#eef0f6',
    shadowColor: '#1a1d2e',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  } as ViewStyle,
  ctitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#3d4254',
    marginBottom: 12,
    letterSpacing: 0.2,
  } as TextStyle,
  btn: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#eef0f7',
    borderWidth: 1,
    borderColor: '#e3e6f2',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  } as ViewStyle,
  btnText: {
    fontSize: 15,
    color: C.text,
    fontWeight: '600',
  } as TextStyle,
  btnPrimary: {
    backgroundColor: '#4f6ef7',
    borderColor: '#4f6ef7',
  } as ViewStyle,
  btnPrimaryText: {
    color: '#fff',
  } as TextStyle,
  hint: {
    fontSize: 12,
    color: C.sub,
    lineHeight: 19,
  } as TextStyle,
})

export function fmt(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}
