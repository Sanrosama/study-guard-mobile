import React, { useState } from 'react'
import { Switch, Text, TextInput, View } from 'react-native'
import { useStore } from '../store'
import { C, S } from '../theme'
import { Btn } from './Btn'

const MAX_MEM = 30

/** 长期记忆卡：跨角色共享，立即写入 settings 并持久化，不走新建人设的草稿状态 */
export default function MemoryCard() {
  const st = useStore()
  const mems: string[] = Array.isArray(st.settings.memories) ? st.settings.memories! : []
  const auto = !!st.settings.memoryAuto
  const [input, setInput] = useState('')
  const [tip, setTip] = useState('')

  const add = () => {
    const t = input.trim().replace(/\s+/g, ' ')
    if (!t) return
    if (mems.some((m) => m.trim() === t)) {
      setTip('这条已经在记忆里了。')
      return
    }
    st.updateSettings({ memories: [...mems, t.slice(0, 40)].slice(-MAX_MEM) })
    setInput('')
    setTip('')
  }

  const removeAt = (idx: number) => {
    st.updateSettings({ memories: mems.filter((_, i) => i !== idx) })
  }

  return (
    <View style={S.card}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
        <Text style={[S.ctitle, { marginBottom: 0 }]}>她记住的事</Text>
        <Text style={[S.hint, { fontSize: 11 }]}>所有角色共享</Text>
      </View>
      <Text style={[S.hint, { marginBottom: 10 }]}>
        会写进每次 AI 聊天的背景里：课表规律、考试日期、身体情况、不想被提起的事。最多 {MAX_MEM} 条。
      </Text>

      {mems.length === 0 ? (
        <Text style={[S.hint, { marginBottom: 10, color: C.text }]}>还没有记住的事。先手动加一条试试，或打开下方「自动从聊天里记」。</Text>
      ) : (
        mems.map((m, i) => (
          <View key={`${i}-${m}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: C.line }}>
            <Text style={{ flex: 1, fontSize: 14, color: C.text, lineHeight: 20 }}>{m}</Text>
            <Text onPress={() => removeAt(i)} style={{ fontSize: 13, color: C.danger, paddingHorizontal: 8, paddingVertical: 4 }}>删</Text>
          </View>
        ))
      )}

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 }}>
        <TextInput
          value={input}
          onChangeText={setInput}
          maxLength={40}
          placeholder="例如：周三满课 / 下周五考高数"
          placeholderTextColor={C.sub}
          style={{
            flex: 1, fontSize: 14, color: C.text, backgroundColor: C.bg,
            borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8,
          }}
        />
        <View style={{ width: 76 }}>
          <Btn label="记住" primary onPress={add} />
        </View>
      </View>
      {tip ? <Text style={[S.hint, { marginTop: 6 }]}>{tip}</Text> : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: C.line }}>
        <View style={{ flex: 1, paddingRight: 10 }}>
          <Text style={{ fontSize: 14, fontWeight: '600', color: C.text }}>自动从聊天里记</Text>
          <Text style={[S.hint, { marginTop: 2 }]}>聊完一轮后台悄悄提炼新事实（多一次小请求，默认关）；记错了点上方「删」。</Text>
        </View>
        <Switch
          value={auto}
          onValueChange={(v) => st.updateSettings({ memoryAuto: v })}
          trackColor={{ true: '#4f6ef7', false: '#d6dae4' }}
          thumbColor="#fff"
        />
      </View>
    </View>
  )
}
