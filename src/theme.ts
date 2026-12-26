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
  } as ViewStyle,
  ctitle: {
    fontSize: 14,
    fontWeight: '600',
    color: C.sub,
    marginBottom: 10,
  } as TextStyle,
  btn: {
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: C.line,
    alignItems: 'center',
    justifyContent: 'center',
  } as ViewStyle,
  btnText: {
    fontSize: 15,
    color: C.text,
    fontWeight: '600',
  } as TextStyle,
  btnPrimary: {
    backgroundColor: '#4f6ef7',
  } as ViewStyle,
  btnPrimaryText: {
    color: '#fff',
  } as TextStyle,
  hint: {
    fontSize: 12,
    color: C.sub,
    lineHeight: 18,
  } as TextStyle,
})

export function fmt(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}
