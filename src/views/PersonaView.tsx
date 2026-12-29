import React, { useState } from 'react'
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { useStore } from '../store'
import { PERSONAS } from '../data/personas'
import type { Persona } from '../core/types'
import { C, S } from '../theme'
import { Btn } from '../components/Btn'
import { Avatar } from '../components/Avatar'
import MemoryCard from '../components/MemoryCard'

const COLORS = ['#ff6b8b', '#8b7cff', '#5ec8b8', '#f08a3c', '#ffb03a', '#4f6ef7']

export default function PersonaView() {
  const st = useStore()
  const [creating, setCreating] = useState(false)
  const all = [...PERSONAS, ...st.customPersonas]

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 110 }}>
      {/* 新建入口放最上面：内置角色有 5 个，放底部要滑到底才看得见 */}
      <Pressable
        onPress={() => setCreating(true)}
        style={{
          flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
          borderRadius: 14, paddingVertical: 13, marginBottom: 12,
          backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderStyle: 'dashed',
        }}
      >
        <Text style={{ fontSize: 15, fontWeight: '600', color: C.accent }}>＋ 熔炼新角色</Text>
      </Pressable>

      {all.map((p) => {
        const current = p.id === st.settings.personaId
        return (
          <View key={p.id} style={[S.card, current && { borderWidth: 2, borderColor: p.color }]}>
            {/* 整张卡就是「使用」按钮，不再单独放一个占高度的按钮 */}
            <Pressable
              onPress={() => st.selectPersona(p.id)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
            >
              <Avatar persona={p} size={52} />
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ fontSize: 16, fontWeight: '700', color: C.text }}>{p.name}</Text>
                  {p.custom && <Text style={{ fontSize: 11, color: p.color }}>自定义</Text>}
                </View>
                <Text style={[S.hint, { marginTop: 2 }]} numberOfLines={1}>「{p.catchphrase}」</Text>
                <Text style={[S.hint, { marginTop: 2 }]}>
                  严厉度 {'★'.repeat(p.strictness)}{'☆'.repeat(5 - p.strictness)}
                </Text>
              </View>
              <Text
                style={{
                  fontSize: 13, fontWeight: '600',
                  color: current ? p.color : C.sub,
                }}
              >
                {current ? '使用中' : '使用 ›'}
              </Text>
            </Pressable>
            {p.custom && (
              <Text
                onPress={() => st.removeCustomPersona(p.id)}
                style={{ alignSelf: 'flex-end', fontSize: 12, color: C.danger, marginTop: 10 }}
              >
                删除这个角色
              </Text>
            )}
          </View>
        )
      })}

      <MemoryCard />

      <Modal visible={creating} animationType="slide" transparent={false}>
        <Creator onClose={() => setCreating(false)} />
      </Modal>
    </ScrollView>
  )
}

// 熔炼：选一个内置人格当"语气底盘"，覆盖名字/口头禅/主题色/严厉度
function Creator({ onClose }: { onClose: () => void }) {
  const st = useStore()
  const [name, setName] = useState('')
  const [catchphrase, setCatchphrase] = useState('')
  const [baseId, setBaseId] = useState(PERSONAS[0].id)
  const [color, setColor] = useState(COLORS[0])
  const [strictness, setStrictness] = useState(3)

  const save = () => {
    const base = PERSONAS.find((p) => p.id === baseId)!
    const p: Persona = {
      ...base,
      id: `custom-${Date.now()}`,
      name: name.trim() || '我的督学',
      avatar: '',
      color,
      catchphrase: catchphrase.trim() || base.catchphrase,
      strictness,
      custom: true,
    }
    st.saveCustomPersona(p)
    onClose()
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, paddingTop: 60 }}>
      <Text style={{ fontSize: 22, fontWeight: '700', color: C.text, marginBottom: 16 }}>熔炼新角色</Text>

      <View style={S.card}>
        <Text style={S.ctitle}>名字</Text>
        <TextInput
          value={name} onChangeText={setName} placeholder="比如：猫娘·小雪"
          placeholderTextColor={C.sub}
          style={{ fontSize: 15, color: C.text, backgroundColor: C.bg, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 }}
        />
      </View>

      <View style={S.card}>
        <Text style={S.ctitle}>口头禅</Text>
        <TextInput
          value={catchphrase} onChangeText={setCatchphrase} placeholder="会被缀在台词后面"
          placeholderTextColor={C.sub}
          style={{ fontSize: 15, color: C.text, backgroundColor: C.bg, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 }}
        />
      </View>

      <View style={S.card}>
        <Text style={S.ctitle}>语气底盘（继承台词库和 AI 人设）</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {PERSONAS.map((p) => (
            <Text
              key={p.id} onPress={() => setBaseId(p.id)}
              style={{
                fontSize: 13, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, overflow: 'hidden',
                color: baseId === p.id ? '#fff' : C.text,
                backgroundColor: baseId === p.id ? p.color : C.line,
              }}
            >
              {p.name}
            </Text>
          ))}
        </View>
      </View>

      <View style={S.card}>
        <Text style={S.ctitle}>主题色</Text>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          {COLORS.map((c) => (
            <Text
              key={c} onPress={() => setColor(c)}
              style={{
                width: 36, height: 36, lineHeight: 36, textAlign: 'center', borderRadius: 18,
                overflow: 'hidden', backgroundColor: c,
                color: c, fontSize: 1,
                borderWidth: color === c ? 3 : 0, borderColor: C.text,
              }}
            >
              ·
            </Text>
          ))}
        </View>
      </View>

      <View style={S.card}>
        <Text style={S.ctitle}>严厉度：{'★'.repeat(strictness)}{'☆'.repeat(5 - strictness)}</Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Btn label="－" onPress={() => setStrictness((v) => Math.max(1, v - 1))} /></View>
          <View style={{ flex: 1 }}><Btn label="＋" onPress={() => setStrictness((v) => Math.min(5, v + 1))} /></View>
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 10, marginBottom: 40 }}>
        <View style={{ flex: 1 }}><Btn label="取消" onPress={onClose} /></View>
        <View style={{ flex: 1 }}><Btn label="熔炼！" primary onPress={save} /></View>
      </View>
    </ScrollView>
  )
}
