import React from 'react'
import { Text } from 'react-native'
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
    <Text
      onPress={onPress}
      numberOfLines={1}
      style={[S.btn, primary && S.btnPrimary, large && { paddingVertical: 15, borderRadius: 16 }]}
    >
      <Text style={[S.btnText, primary && S.btnPrimaryText, large && { fontSize: 17 }]}>{label}</Text>
    </Text>
  )
}
