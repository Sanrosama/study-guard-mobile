import React from 'react'
import { Pressable, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { C } from '../theme'

/**
 * 页面顶部统一标题栏：自己处理状态栏/刘海高度，页面内容不再自己算 insets.top。
 * 带 onBack 时显示返回，用于「我的」里的二级设置页。
 */
export default function PageHeader({
  title,
  subtitle,
  onBack,
  right,
}: {
  title: string
  subtitle?: string
  onBack?: () => void
  right?: React.ReactNode
}) {
  const insets = useSafeAreaInsets()
  return (
    <View
      style={{
        paddingTop: insets.top + 8,
        paddingBottom: 8,
        paddingHorizontal: 16,
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      {!!onBack && (
        <Pressable onPress={onBack} hitSlop={10} style={{ paddingVertical: 6, paddingRight: 14 }}>
          <Text style={{ fontSize: 16, color: C.accent, fontWeight: '600' }}>‹ 返回</Text>
        </Pressable>
      )}
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 22, fontWeight: '700', color: C.text }}>{title}</Text>
        {!!subtitle && (
          <Text style={{ fontSize: 12, color: C.sub, marginTop: 2 }}>{subtitle}</Text>
        )}
      </View>
      {right}
    </View>
  )
}
