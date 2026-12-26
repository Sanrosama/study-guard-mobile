import React, { useEffect } from 'react'
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useStore } from '../../store'
import PageHeader from '../components/PageHeader'
import { Avatar } from '../components/Avatar'
import { C, S } from '../theme'
import PersonaView from './PersonaView'
import { AboutSettings, AiSettings, StudyModeSettings, TimerSettings } from './SettingsView'

/** 「我的」里可以进入的二级页；null = 停在「我的」首页 */
export type MeSub = null | 'persona' | 'mode' | 'timer' | 'ai' | 'about'

const MODE_LABEL: Record<string, string> = { light: '轻度', whitelist: '白名单', deep: '深度' }

/**
 * 「我的」：把原来分散在「人设」「设置」两个一级页签里的东西收进同一处，
 * 首页只留 4 个高频入口 + 当前人设卡，其余按需点进去。
 */
export default function MeView({ sub, setSub }: { sub: MeSub; setSub: (s: MeSub) => void }) {
  const st = useStore()
  const s = st.settings
  const aiReady = s.aiEnabled && s.aiKey.trim().length > 0
  const needPerm = s.studyMode !== 'light' && !(st.perm.usage && st.perm.overlay)

  // Android 返回键：在二级页里先退回「我的」首页，而不是直接退出应用
  useEffect(() => {
    if (!sub) return
    const h = BackHandler.addEventListener('hardwareBackPress', () => {
      setSub(null)
      return true
    })
    return () => h.remove()
  }, [sub, setSub])

  const back = () => setSub(null)

  if (sub === 'persona') return <Sub title="更换人设" onBack={back}><PersonaView /></Sub>
  if (sub === 'mode') return <Sub title="学习模式" onBack={back}><StudyModeSettings /></Sub>
  if (sub === 'timer') return <Sub title="番茄钟与提醒" onBack={back}><TimerSettings /></Sub>
  if (sub === 'ai') return <Sub title="AI 督学" onBack={back}><AiSettings /></Sub>
  if (sub === 'about') return <Sub title="关于" onBack={back}><AboutSettings /></Sub>

  return (
    <View style={{ flex: 1 }}>
      <PageHeader title="我的" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 110 }}>
        {/* 当前人设：点卡片换人设 */}
        <Pressable onPress={() => setSub('persona')} style={S.card}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Avatar persona={st.persona} size={56} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 17, fontWeight: '700', color: C.text }}>{st.persona.name}</Text>
              <Text style={[S.hint, { marginTop: 2 }]} numberOfLines={1}>
                「{st.persona.catchphrase}」
              </Text>
              <Text style={[S.hint, { marginTop: 2 }]}>
                严厉度 {'★'.repeat(st.persona.strictness)}{'☆'.repeat(5 - st.persona.strictness)}
              </Text>
            </View>
            <Text style={{ fontSize: 13, color: C.accent, fontWeight: '600' }}>更换 ›</Text>
          </View>
        </Pressable>

        <SectionTitle>学习</SectionTitle>
        <Group>
          <Row
            title="学习模式"
            value={`${MODE_LABEL[s.studyMode] ?? '轻度'}模式`}
            onPress={() => setSub('mode')}
          />
          <Row
            title="番茄钟与提醒"
            value={`${s.focusMin} / ${s.breakMin} 分钟`}
            onPress={() => setSub('timer')}
          />
          <Row
            title="AI 督学"
            value={aiReady ? '已配置' : '未配置'}
            onPress={() => setSub('ai')}
            last
          />
        </Group>

        {needPerm && (
          <Text
            onPress={() => setSub('mode')}
            style={{ fontSize: 12, color: C.danger, marginTop: 8, marginLeft: 4 }}
          >
            当前模式缺少拦截权限，点这里去开启 ›
          </Text>
        )}

        <SectionTitle>其他</SectionTitle>
        <Group>
          <Row title="关于督学" value="v0.3" onPress={() => setSub('about')} last />
        </Group>

        <Text style={[S.hint, { textAlign: 'center', marginTop: 18 }]}>
          今日已专注 {st.todayMin} 分钟 · 目标 {s.dailyGoalMin} 分钟
        </Text>
      </ScrollView>
    </View>
  )
}

function Sub({
  title,
  onBack,
  children,
}: {
  title: string
  onBack: () => void
  children: React.ReactNode
}) {
  return (
    <View style={{ flex: 1 }}>
      <PageHeader title={title} onBack={onBack} />
      <View style={{ flex: 1 }}>{children}</View>
    </View>
  )
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <Text
      style={{
        fontSize: 12, color: C.sub, fontWeight: '600',
        marginTop: 16, marginBottom: 8, marginLeft: 4,
      }}
    >
      {children}
    </Text>
  )
}

function Group({ children }: { children: React.ReactNode }) {
  return <View style={[S.card, { padding: 0, overflow: 'hidden', marginBottom: 0 }]}>{children}</View>
}

function Row({
  title,
  value,
  onPress,
  last,
}: {
  title: string
  value?: string
  onPress: () => void
  last?: boolean
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        flexDirection: 'row', alignItems: 'center',
        paddingHorizontal: 16, paddingVertical: 15,
        borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        borderBottomColor: C.line,
      }}
    >
      <Text style={{ flex: 1, fontSize: 15, color: C.text }}>{title}</Text>
      {!!value && <Text style={{ fontSize: 13, color: C.sub, marginRight: 6 }}>{value}</Text>}
      <Text style={{ fontSize: 18, color: '#c3c8d4', marginTop: -2 }}>›</Text>
    </Pressable>
  )
}
