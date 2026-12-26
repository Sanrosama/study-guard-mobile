import React, { useEffect, useState } from 'react'
import { FlatList, Modal, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useStore } from '../../store'
import { chatWithAgent } from '../../core/agent'
import {
  listApps,
  openOverlaySettings,
  openUsageSettings,
  type AppInfo,
} from '../focusGuard'
import { C, S } from '../theme'
import { Btn } from './FocusView'

/**
 * 设置拆成几个二级页面（由「我的」进入），每页只放一组相关项。
 * 之前 6 组卡片全堆在一页，要滑两屏才找得到学习模式。
 */

function modeList(deepSec: number, failLimit: number) {
  return [
    {
      key: 'light' as const,
      title: '轻度模式',
      desc: '只记录离开了多久，不拦截。',
    },
    {
      key: 'whitelist' as const,
      title: '白名单模式',
      desc: '只放行勾选过的应用，其他应用会被遮罩挡住。',
    },
    {
      key: 'deep' as const,
      title: '深度模式',
      desc: `切出去超过 ${deepSec} 秒本轮作废；破功 ${failLimit} 次清零今日进度。`,
    },
  ]
}

const PAGE_PAD = { padding: 16, paddingBottom: 110 }

/* ------------------------------ 番茄钟与提醒 ------------------------------ */

export function TimerSettings() {
  const st = useStore()
  const s = st.settings

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={PAGE_PAD}>
      <View style={S.card}>
        <Text style={S.ctitle}>番茄钟</Text>
        <Step label="专注时长" value={s.focusMin} unit="分钟" min={5} max={90} step={5} onChange={(v) => st.updateSettings({ focusMin: v })} />
        <Step label="短休息" value={s.breakMin} unit="分钟" min={1} max={30} step={1} onChange={(v) => st.updateSettings({ breakMin: v })} />
        <Step label="长休息" value={s.longBreakMin} unit="分钟" min={5} max={60} step={5} onChange={(v) => st.updateSettings({ longBreakMin: v })} />
        <Step label="每几轮长休" value={s.longBreakEvery} unit="轮" min={2} max={8} step={1} onChange={(v) => st.updateSettings({ longBreakEvery: v })} />
      </View>

      <View style={S.card}>
        <Text style={S.ctitle}>唠叨与目标</Text>
        <Step label="唠叨间隔" value={s.nudgeIntervalMin} unit="分钟" min={3} max={30} step={1} onChange={(v) => st.updateSettings({ nudgeIntervalMin: v })} />
        <Step label="每日目标" value={s.dailyGoalMin} unit="分钟" min={30} max={600} step={30} onChange={(v) => st.updateSettings({ dailyGoalMin: v })} />
      </View>

      <View style={S.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={{ fontSize: 15, color: C.text }}>专注时锁住本应用界面</Text>
            <Text style={[S.hint, { marginTop: 4 }]}>
              全屏遮罩 + 返回键拦截，退出要按住 3 秒。只管督学自己的界面，跨应用拦截在学习模式里。
            </Text>
          </View>
          <Switch
            value={s.lockEnabled}
            onValueChange={(v) => st.updateSettings({ lockEnabled: v })}
            trackColor={{ true: '#4f6ef7', false: '#d6dae4' }}
            thumbColor="#fff"
          />
        </View>
      </View>
    </ScrollView>
  )
}

/* ------------------------------ 学习模式 ------------------------------ */

export function StudyModeSettings() {
  const st = useStore()
  const s = st.settings
  const [pickerOpen, setPickerOpen] = useState(false)

  return (
    <>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={PAGE_PAD}>
        <View style={S.card}>
          <Text style={S.ctitle}>切出去时怎么办</Text>
          <View style={{ rowGap: 8 }}>
            {modeList(s.deepFailAfterSec, s.deepFailLimit).map((m) => {
              const active = s.studyMode === m.key
              return (
                <Pressable
                  key={m.key}
                  onPress={() => {
                    st.updateSettings({ studyMode: m.key })
                    void st.refreshPerm()
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    borderWidth: 1,
                    borderColor: active ? '#4f6ef7' : C.line,
                    backgroundColor: active ? '#f2f5ff' : '#fff',
                    borderRadius: 12,
                    padding: 12,
                  }}
                >
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={{ fontSize: 15, color: C.text, fontWeight: active ? '600' : '400' }}>
                      {m.title}
                    </Text>
                    <Text style={[S.hint, { marginTop: 3 }]}>{m.desc}</Text>
                  </View>
                  <View
                    style={{
                      width: 20, height: 20, borderRadius: 10, borderWidth: 2,
                      borderColor: active ? '#4f6ef7' : '#d6dae4',
                      alignItems: 'center', justifyContent: 'center',
                    }}
                  >
                    {active && (
                      <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: '#4f6ef7' }} />
                    )}
                  </View>
                </Pressable>
              )
            })}
          </View>
        </View>

        {s.studyMode !== 'light' && (
          <View style={S.card}>
            <Text style={S.ctitle}>拦截权限与白名单</Text>
            <Text style={[S.hint, { marginBottom: 12 }]}>
              两个权限缺一个就只能记账，拦不住人。
            </Text>
            <PermRow
              ok={st.perm.usage}
              title="使用情况访问"
              desc="读出当前前台是哪个应用"
              onPress={() => void openUsageSettings()}
            />
            <PermRow
              ok={st.perm.overlay}
              title="显示在其他应用上层"
              desc="在别的应用上面盖遮罩"
              onPress={() => void openOverlaySettings()}
            />
            <Pressable
              onPress={() => setPickerOpen(true)}
              style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2, paddingVertical: 4 }}
            >
              <Text style={{ flex: 1, fontSize: 15, color: C.text }}>白名单</Text>
              <Text style={{ fontSize: 13, color: C.accent }}>{s.whitelist.length} 个应用 ›</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>

      <WhitelistPicker
        visible={pickerOpen}
        whitelist={s.whitelist}
        onClose={() => setPickerOpen(false)}
        onChange={(list) => st.updateSettings({ whitelist: list })}
      />
    </>
  )
}

/* ------------------------------ AI 督学 ------------------------------ */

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

/* ------------------------------ 关于 ------------------------------ */

export function AboutSettings() {
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={PAGE_PAD}>
      <View style={S.card}>
        <Text style={S.ctitle}>督学 Study Guard · 移动端 v0.3</Text>
        <Text style={[S.hint, { lineHeight: 19 }]}>
          番茄钟与软锁、任务清单、周统计、人设熔炼、动画角色、多档学习模式、AI 督学对话与计划制定。
          数据与密钥只保存在本机。
        </Text>
      </View>
    </ScrollView>
  )
}

/* ------------------------------ 以下为内部小组件 ------------------------------ */

function PermRow({ ok, title, desc, onPress }: { ok: boolean; title: string; desc: string; onPress: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
      <View style={{ flex: 1, paddingRight: 10 }}>
        <Text style={{ fontSize: 15, color: C.text }}>{title}</Text>
        <Text style={[S.hint, { marginTop: 2 }]}>{desc}</Text>
      </View>
      <Text
        onPress={ok ? undefined : onPress}
        style={{ fontSize: 13, color: ok ? '#1a9d5a' : '#e5484d', fontWeight: '600' }}
      >
        {ok ? '已开启' : '去开启'}
      </Text>
    </View>
  )
}

/**
 * 白名单勾选。列应用必须走原生，Android 11+ 拿不到全量列表的话这里会只剩几个，
 * 所以加载失败时明确告诉用户，而不是显示一个空列表让人以为没装应用。
 */
function WhitelistPicker({
  visible,
  whitelist,
  onClose,
  onChange,
}: {
  visible: boolean
  whitelist: string[]
  onClose: () => void
  onChange: (list: string[]) => void
}) {
  const [apps, setApps] = useState<AppInfo[]>([])
  const [q, setQ] = useState('')
  const [loading, setLoading] = useState(false)
  const insets = useSafeAreaInsets()

  useEffect(() => {
    if (!visible) return
    setLoading(true)
    void listApps().then((list) => {
      const sorted = list.slice().sort((a, b) => {
        // 用户装的排前面，系统应用堆后面：白名单里很少有系统应用
        if (a.system !== b.system) return a.system ? 1 : -1
        return a.label.localeCompare(b.label, 'zh')
      })
      setApps(sorted)
      setLoading(false)
    })
  }, [visible])

  const kw = q.trim().toLowerCase()
  const filtered = kw
    ? apps.filter(
        (a) => a.label.toLowerCase().includes(kw) || a.packageName.toLowerCase().includes(kw)
      )
    : apps

  const toggle = (pkg: string) => {
    onChange(whitelist.includes(pkg) ? whitelist.filter((x) => x !== pkg) : [...whitelist, pkg])
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      {/* 全屏弹层自己占一屏，安全区得手算：不留 top inset 的话「完成」会被状态栏压住点不到 */}
      <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top + 8 }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 16,
            paddingBottom: 12,
          }}
        >
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 18, fontWeight: '600', color: C.text }}>白名单</Text>
            <Text style={[S.hint, { marginTop: 2 }]}>
              已勾选 {whitelist.length} 个 · 没装的应用不会出现在下面
            </Text>
          </View>
          <Pressable
            onPress={onClose}
            hitSlop={12}
            style={{ paddingVertical: 8, paddingHorizontal: 6 }}
          >
            <Text style={{ fontSize: 15, color: '#4f6ef7', fontWeight: '600' }}>完成</Text>
          </Pressable>
        </View>

        <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="搜应用名或包名"
            placeholderTextColor={C.sub}
            style={{
              backgroundColor: '#fff',
              borderRadius: 10,
              paddingHorizontal: 12,
              paddingVertical: 9,
              fontSize: 14,
              color: C.text,
            }}
          />
        </View>

        {loading && <Text style={[S.hint, { paddingHorizontal: 16 }]}>正在读取已安装应用…</Text>}
        {!loading && apps.length === 0 && (
          <Text style={[S.hint, { paddingHorizontal: 16 }]}>
            一个应用都没读到。多半是原生模块没打进来（用了 Expo Go 或旧安装包）。
          </Text>
        )}

        <FlatList
          data={filtered}
          keyExtractor={(item) => item.packageName}
          contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
          renderItem={({ item }) => {
            const on = whitelist.includes(item.packageName)
            return (
              <Pressable
                onPress={() => toggle(item.packageName)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingVertical: 12,
                  paddingHorizontal: 16,
                  backgroundColor: '#fff',
                  borderBottomWidth: 1,
                  borderBottomColor: C.line,
                }}
              >
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={{ fontSize: 15, color: C.text }} numberOfLines={1}>
                    {item.label}
                  </Text>
                  <Text style={{ fontSize: 11, color: C.sub, marginTop: 2 }} numberOfLines={1}>
                    {item.packageName}
                  </Text>
                </View>
                <View
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 6,
                    borderWidth: 2,
                    borderColor: on ? '#4f6ef7' : '#d6dae4',
                    backgroundColor: on ? '#4f6ef7' : 'transparent',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {on && (
                    <Text style={{ color: '#fff', fontSize: 13, fontWeight: '700', lineHeight: 16 }}>
                      ✓
                    </Text>
                  )}
                </View>
              </Pressable>
            )
          }}
        />
      </View>
    </Modal>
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

function Step({ label, value, unit, min, max, step, onChange }: {
  label: string; value: number; unit: string; min: number; max: number; step: number; onChange: (v: number) => void
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8 }}>
      <Text style={{ flex: 1, fontSize: 15, color: C.text }}>{label}</Text>
      <View style={{ width: 44 }}><Btn label="－" onPress={() => onChange(Math.max(min, value - step))} /></View>
      <Text
        numberOfLines={1}
        style={{ width: 92, textAlign: 'center', fontSize: 16, fontWeight: '700', color: C.text }}
      >
        {value} {unit}
      </Text>
      <View style={{ width: 44 }}><Btn label="＋" onPress={() => onChange(Math.min(max, value + step))} /></View>
    </View>
  )
}
