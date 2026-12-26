import React, { useState } from 'react'
import { ScrollView, Switch, Text, TextInput, View } from 'react-native'
import { useStore } from '../../../store'
import { chatWithAgent } from '../../../core/agent'
import { C, S } from '../../theme'
import { Btn } from '../../components/Btn'
import { PAGE_PAD } from './shared'

/** AI 督学开关与接口配置（由「我的」进入） */
export function AiSettings() {
  const st = useStore()
  const s = st.settings

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={PAGE_PAD}>
      <View style={S.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
          <Text style={{ flex: 1, fontSize: 15, color: C.text }}>启用 AI 督学</Text>
          <Switch
            value={s.aiEnabled}
            onValueChange={(v) => st.updateSettings({ aiEnabled: v })}
            trackColor={{ true: '#4f6ef7', false: '#d6dae4' }}
            thumbColor="#fff"
          />
        </View>
        <Text style={S.hint}>
          让{st.persona.name}陪你聊、按你的情况排学习计划，提示词跟着人设走。
        </Text>

        {s.aiEnabled && (
          <>
            <Text style={[S.hint, { marginTop: 14, marginBottom: 6 }]}>选一个平台（自动填地址和模型）</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
              {PRESETS.map((pp) => {
                const active = s.aiBaseUrl === pp.base && s.aiModel === pp.model
                return (
                  <Text
                    key={pp.key}
                    onPress={() => st.updateSettings({ aiBaseUrl: pp.base, aiModel: pp.model })}
                    style={{
                      paddingVertical: 7,
                      paddingHorizontal: 12,
                      borderRadius: 999,
                      fontSize: 13,
                      fontWeight: '600',
                      backgroundColor: active ? st.persona.color : C.bg,
                      color: active ? '#fff' : C.text,
                      borderWidth: 1,
                      borderColor: active ? st.persona.color : C.line,
                    }}
                  >
                    {pp.label}
                  </Text>
                )
              })}
            </View>
            <Field
              label="接口地址"
              value={s.aiBaseUrl}
              placeholder="https://open.bigmodel.cn/api/paas/v4"
              onChange={(v) => st.updateSettings({ aiBaseUrl: v })}
            />
            <Field
              label="API 密钥"
              value={s.aiKey}
              placeholder="sk-..."
              secret
              onChange={(v) => st.updateSettings({ aiKey: v })}
            />
            <Field
              label="模型"
              value={s.aiModel}
              placeholder="glm-4-flash"
              onChange={(v) => st.updateSettings({ aiModel: v })}
            />
            <Text style={[S.hint, { marginBottom: 10 }]}>
              密钥只存在这台手机上，只发给上面填的平台。
            </Text>
            <TestConnection />
          </>
        )}
      </View>
    </ScrollView>
  )
}

/** 常用平台预设：点一下填好地址 + 模型，省去查文档 */
const PRESETS = [
  { key: 'zhipu', label: '智谱 GLM-4-Flash（免费）', base: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash' },
  { key: 'deepseek', label: 'DeepSeek（付费·便宜）', base: 'https://api.deepseek.com/v1', model: 'deepseek-v4-flash' },
  { key: 'sf', label: '硅基流动（送额度）', base: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen2.5-7B-Instruct' },
  { key: 'ollama', label: '本地 Ollama', base: 'http://192.168.1.100:11434/v1', model: 'qwen2.5:7b' },
]

function Field({ label, value, placeholder, secret, onChange }: {
  label: string; value: string; placeholder?: string; secret?: boolean; onChange: (v: string) => void
}) {
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={[S.hint, { marginBottom: 5 }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={C.sub}
        secureTextEntry={secret}
        autoCapitalize="none"
        autoCorrect={false}
        style={{
          backgroundColor: C.bg,
          borderRadius: 10,
          paddingHorizontal: 12,
          paddingVertical: 9,
          fontSize: 14,
          color: C.text,
        }}
      />
    </View>
  )
}

/** 连通性测试：发一条最小对话，验证地址/密钥/模型三项配置 */
function TestConnection() {
  const st = useStore()
  const [state, setState] = useState<'idle' | 'testing' | 'ok' | 'fail'>('idle')
  const [detail, setDetail] = useState('')

  const run = async () => {
    setState('testing')
    setDetail('')
    try {
      const reply = await chatWithAgent(
        st.settings,
        st.persona,
        [{ role: 'user', content: '用一句话打个招呼' }],
        st.tasks,
        st.todayMin,
      )
      setState('ok')
      setDetail(reply.slice(0, 60))
    } catch (e: any) {
      setState('fail')
      setDetail(String(e?.message || e).slice(0, 120))
    }
  }

  return (
    <View style={{ marginTop: 2 }}>
      <Btn label={state === 'testing' ? '测试中…' : '测试连接'} onPress={() => state !== 'testing' && run()} />
      {state === 'ok' && (
        <Text style={[S.hint, { marginTop: 8, color: '#3a9d6e' }]}>✓ 连接成功，{st.persona.name} 说：{detail}</Text>
      )}
      {state === 'fail' && (
        <Text style={[S.hint, { marginTop: 8, color: C.danger }]}>✗ {detail}</Text>
      )}
    </View>
  )
}
