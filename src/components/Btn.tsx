import React from 'react'
import { Pressable, Text } from 'react-native'
import { S } from '../theme'

export function Btn({
  label,
  primary,
  onPress,
  large,
}: {
  label: string
  primary?: boolean
  onPress: () => void
  large?: boolean
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label === '－' ? '减少' : label === '＋' ? '增加' : label}
      android_ripple={{
        color: primary ? 'rgba(255,255,255,0.24)' : 'rgba(79,110,247,0.12)',
        borderless: false,
      }}
      style={({ pressed }) => [
        S.btn,
        primary && S.btnPrimary,
        large && { paddingVertical: 15, borderRadius: 16 },
        pressed && { opacity: 0.8, transform: [{ scale: 0.98 }] },
      ]}
    >
      <Text numberOfLines={1} style={[S.btnText, primary && S.btnPrimaryText, large && { fontSize: 17 }]}>
        {label}
      </Text>
    </Pressable>
  )
}
