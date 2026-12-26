import React from 'react'
import { Image, Text, View } from 'react-native'
import { getPack } from '../packs'
import type { Persona } from '../../core/types'

const AVATARS: Record<string, number> = {
  'builtin:tsundere': require('../../assets/avatars/tsundere.png'),
  'builtin:sarcastic': require('../../assets/avatars/sarcastic.png'),
  'builtin:gentle': require('../../assets/avatars/gentle.png'),
  'builtin:drill': require('../../assets/avatars/drill.png'),
  'builtin:genki': require('../../assets/avatars/genki.png'),
}

/**
 * 人设头像：有角色包用包里静态帧，内置人设用图片，其余用名字首字兜底。
 * 单独成文件，避免 FocusView ↔ PersonaView 互相引。
 */
export function Avatar({ persona, size = 56 }: { persona: Persona; size?: number }) {
  // 有角色包时用包里的静态帧当头像，保证列表缩略图和动画形象是同一个角色
  const pack = persona.packId ? getPack(persona.packId) : undefined
  if (pack?.avatar !== undefined) {
    return (
      <Image
        source={pack.avatar as never}
        style={{ width: size, height: size, borderRadius: size / 2 }}
        resizeMode="contain"
      />
    )
  }
  const src = AVATARS[persona.avatar]
  if (src) {
    return <Image source={src} style={{ width: size, height: size, borderRadius: size / 2 }} />
  }
  return (
    <View style={{
      width: size, height: size, borderRadius: size / 2,
      backgroundColor: persona.color, alignItems: 'center', justifyContent: 'center',
    }}>
      <Text style={{ color: '#fff', fontSize: size * 0.42, fontWeight: '700' }}>
        {persona.name.slice(0, 1)}
      </Text>
    </View>
  )
}
