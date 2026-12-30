import React, { useEffect, useState } from 'react'
import { Alert, BackHandler, Pressable, ScrollView, StyleSheet, Text, ToastAndroid, View } from 'react-native'
import { useStore } from '../store'
import PageHeader from '../components/PageHeader'
import { Avatar } from '../components/Avatar'
import { C, S } from '../theme'
import { formatBytes } from '../core/format'
import { clearAppCache, getCacheInfo, isCacheCleanerSupported, type CacheInfo } from '../cacheCleaner'
import PersonaView from './PersonaView'
import { AboutSettings, AiSettings, DataBackupSettings, StudyModeSettings, TimerSettings } from './settings'
import { getAppVersion } from '../focusGuard'

/** 「我的」里可以进入的二级页；null = 停在「我的」首页 */
export type MeSub = null | 'persona' | 'mode' | 'timer' | 'ai' | 'about' | 'data'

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

  const [cacheInfo, setCacheInfo] = useState<CacheInfo | null>(null)
  const [cacheFailed, setCacheFailed] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [verLabel, setVerLabel] = useState('v1.0.5')

  useEffect(() => {
    void getAppVersion().then((v) => {
      if (v?.versionName) setVerLabel(`v${v.versionName}`)
    })
  }, [])

  // 进入或从二级页退回「我的」首页时重新算一次缓存大小
  useEffect(() => {
    if (sub || !isCacheCleanerSupported) return
    let alive = true
    getCacheInfo().then((info) => {
      if (!alive) return
      setCacheInfo(info)
      setCacheFailed(!info)
    })
    return () => {
      alive = false
    }
  }, [sub])

  const cacheLabel = !isCacheCleanerSupported || cacheFailed
    ? '旧版不支持'
    : clearing
      ? '清理中…'
      : cacheInfo
        ? formatBytes(cacheInfo.cacheBytes)
        : '计算中…'

  const runClearCache = async () => {
    setClearing(true)
    const r = await clearAppCache()
    setClearing(false)
    if (!r) {
      Alert.alert('清理失败', '清理过程中出错，请稍后重试。')
      return
    }
    setCacheInfo((prev) => ({ cacheBytes: r.cacheBytes, dataBytes: prev?.dataBytes ?? 0 }))
    ToastAndroid.show(
      r.freedBytes > 0 ? `已清理 ${formatBytes(r.freedBytes)}` : '没有可释放的新缓存',
      ToastAndroid.SHORT
    )
  }

  const onPressClearCache = () => {
    if (!isCacheCleanerSupported) {
      Alert.alert('清除缓存', '当前安装包未包含缓存清理模块，安装最新打包的版本后即可使用。')
      return
    }
    if (clearing) return
    if (cacheInfo && cacheInfo.cacheBytes === 0) {
      ToastAndroid.show('当前没有可清理的缓存', ToastAndroid.SHORT)
      return
    }
    const sizeText = cacheInfo ? formatBytes(cacheInfo.cacheBytes) : '—'
    const dataText =
      cacheInfo && cacheInfo.dataBytes > 0
        ? `\n存档数据（任务/人设/设置/聊天记录）当前约 ${formatBytes(cacheInfo.dataBytes)}，不会被清理。`
        : ''
    Alert.alert(
      '清除缓存',
      `当前临时缓存约 ${sizeText}，主要是网络请求、图片加载等产生的临时文件。\n\n清理不会影响任务、人设、设置、长期记忆和聊天记录。${dataText}`,
      [
        { text: '取消', style: 'cancel' },
        { text: '清除', style: 'destructive', onPress: () => { void runClearCache() } },
      ]
    )
  }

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
  if (sub === 'data') return <Sub title="备份与恢复" onBack={back}><DataBackupSettings /></Sub>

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
          <Row title="清除缓存" value={cacheLabel} onPress={onPressClearCache} />
          <Row title="备份与恢复" value="全量数据" onPress={() => setSub('data')} />
          <Row title="关于督学" value={verLabel} onPress={() => setSub('about')} last />
        </Group>
        <Text style={[S.hint, { marginTop: 6, marginLeft: 4 }]}>
          只清临时缓存，不删任务、人设和聊天记录
        </Text>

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
