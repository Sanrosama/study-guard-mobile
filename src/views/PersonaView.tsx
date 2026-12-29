import React, { useState } from 'react'
import { Alert, Modal, Pressable, ScrollView, Share, Text, TextInput, View } from 'react-native'
import { useStore } from '../store'
import { PERSONAS } from '../data/personas'
import type { Persona } from '../core/types'
import { normalizeImportedPersona, serializePersonaFile } from '../core/personaTransfer'
import { C, S } from '../theme'
import { Btn } from '../components/Btn'
import { Avatar } from '../components/Avatar'
import MemoryCard from '../components/MemoryCard'

const COLORS = ['#ff6b8b', '#8b7cff', '#5ec8b8', '#f08a3c', '#ffb03a', '#4f6ef7']

export default function PersonaView() {
  const st = useStore()
  const [creating, setCreating] = useState(false)
  const [exportTarget, setExportTarget] = useState<Persona | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [importText, setImportText] = useState('')
  const [importErr, setImportErr] = useState('')
  const all = [...PERSONAS, ...st.customPersonas]

  const doImport = () => {
    setImportErr('')
    let raw: any
    try {
      raw = JSON.parse(importText.trim())
    } catch {
      setImportErr('不是合法的 JSON：请把导出的整段文字原样粘贴进来（包含开头的 { 和结尾的 }）。')
      return
    }
    const p = normalizeImportedPersona(raw, `custom-${Date.now()}-${Math.floor(Math.random() * 1000)}`)
    if (!p) {
      setImportErr('没识别出人设：JSON 里至少要有非空的 name 字段。')
      return
    }
    st.saveCustomPersona(p)
    setImportOpen(false)
    setImportText('')
    Alert.alert('导入成功', `已导入「${p.name}」并设为当前督学（作为新自建角色加入，未覆盖任何人设）。`)
  }

  const fmtSnapTime = (ms: number) => {
    const d = new Date(ms)
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getMonth() + 1}-${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
  }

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
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 18, marginTop: 10 }}>
              <Text
                onPress={() => setExportTarget(p)}
                style={{ fontSize: 12, color: C.accent, paddingHorizontal: 4 }}
              >
                导出这张卡
              </Text>
              {p.custom && (
                <Text
                  onPress={() => st.removeCustomPersona(p.id)}
                  style={{ fontSize: 12, color: C.danger, paddingHorizontal: 4 }}
                >
                  删除这个角色
                </Text>
              )}
            </View>
          </View>
        )
      })}

      <MemoryCard />

      {/* 人设导入导出 + 历史快照恢复 */}
      <View style={S.card}>
        <Text style={S.ctitle}>人设备份与分享</Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Btn label="导出当前人设" onPress={() => setExportTarget(st.persona)} />
          </View>
          <View style={{ flex: 1 }}>
            <Btn label="粘贴 JSON 导入" onPress={() => { setImportErr(''); setImportOpen(true) }} />
          </View>
        </View>
        <Text style={[S.hint, { marginTop: 8 }]}>
          导出后可调起系统分享发给自己；导出的 JSON 也能在 Windows 桌面版的「人设 → 导入朋友的人设」里直接导入。导入永远生成新角色，不会覆盖你现有的卡。
        </Text>

        <View style={{ marginTop: 14, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 12 }}>
          <Text style={{ fontSize: 14, fontWeight: '600', color: C.text, marginBottom: 6 }}>
            历史快照（最近 10 次覆盖/删除自动备份）
          </Text>
          {st.personaSnapshots.length === 0 ? (
            <Text style={S.hint}>还没有快照。在电脑或手机上覆盖保存、删除自建角色时会自动留底。</Text>
          ) : (
            st.personaSnapshots.map((s) => (
              <View key={s.at} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, gap: 8 }}>
                <Text style={{ flex: 1, fontSize: 13, color: C.text }} numberOfLines={1}>
                  {s.persona.name}
                  <Text style={{ fontSize: 12, color: C.sub }}>
                    {'  '}· {fmtSnapTime(s.at)} · {s.reason === 'delete' ? '删除前' : '覆盖前'}
                  </Text>
                </Text>
                <Btn
                  label="恢复"
                  onPress={() =>
                    Alert.alert('恢复这张人设快照？', `会把「${s.persona.name}」恢复为一个新的自建角色，不影响当前其他人设。`, [
                      { text: '取消', style: 'cancel' },
                      { text: '恢复', onPress: () => st.restorePersonaSnapshot(s.at) },
                    ])
                  }
                />
              </View>
            ))
          )}
        </View>
      </View>

      {/* 导出弹窗：展示完整 JSON + 系统分享 */}
      <Modal visible={!!exportTarget} transparent animationType="fade" onRequestClose={() => setExportTarget(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', padding: 20 }}>
          <View style={[S.card, { marginBottom: 0 }]}>
            <Text style={S.ctitle}>导出「{exportTarget?.name}」</Text>
            <Text style={[S.hint, { marginBottom: 8 }]}>
              点「系统分享」可发到微信/QQ/文件传输助手；电脑端把内容保存为 .json 文件即可导入。
            </Text>
            <TextInput
              multiline
              editable={false}
              value={exportTarget ? serializePersonaFile(exportTarget) : ''}
              style={{
                height: 200, backgroundColor: C.bg, borderRadius: 12, padding: 10,
                fontSize: 12, color: C.text, textAlignVertical: 'top', borderWidth: 1, borderColor: C.line,
              }}
            />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <View style={{ flex: 1 }}>
                <Btn label="关闭" onPress={() => setExportTarget(null)} />
              </View>
              <View style={{ flex: 1 }}>
                <Btn
                  primary
                  label="系统分享"
                  onPress={async () => {
                    if (!exportTarget) return
                    try {
                      await Share.share({
                        title: `督学人设-${exportTarget.name}`,
                        message: serializePersonaFile(exportTarget),
                      })
                    } catch {
                      Alert.alert('分享未完成', '当前应用不支持调起系统分享，可长按文本框复制内容。')
                    }
                  }}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {/* 导入弹窗：粘贴 JSON 导入 */}
      <Modal visible={importOpen} transparent animationType="fade" onRequestClose={() => setImportOpen(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', padding: 20 }}>
          <View style={[S.card, { marginBottom: 0 }]}>
            <Text style={S.ctitle}>导入人设卡</Text>
            <TextInput
              multiline
              value={importText}
              onChangeText={setImportText}
              placeholder="把导出的 JSON 整段粘贴到这里（包含开头的 { 和结尾的 }）"
              placeholderTextColor={C.sub}
              style={{
                height: 170, backgroundColor: C.bg, borderRadius: 12, padding: 10,
                fontSize: 12, color: C.text, textAlignVertical: 'top', borderWidth: 1, borderColor: C.line,
              }}
            />
            {!!importErr && <Text style={{ fontSize: 12, color: C.danger, marginTop: 8 }}>{importErr}</Text>}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <View style={{ flex: 1 }}>
                <Btn label="取消" onPress={() => setImportOpen(false)} />
              </View>
              <View style={{ flex: 1 }}>
                <Btn primary label="导入" onPress={doImport} />
              </View>
            </View>
          </View>
        </View>
      </Modal>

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
