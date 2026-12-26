import React, { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context'
import { StoreProvider, useStore } from './src/store'
import FocusView from './src/views/FocusView'
import TasksView from './src/views/TasksView'
import StatsView from './src/views/StatsView'
import ChatView from './src/views/ChatView'
import MeView, { type MeSub } from './src/views/MeView'
import LockOverlay from './src/views/LockOverlay'
import TabIcon, { type TabIconName } from './src/components/TabIcon'
import { C } from './src/theme'

type TabKey = 'focus' | 'chat' | 'tasks' | 'stats' | 'me'

/**
 * 底部导航只留 5 个高频入口，并配上图标：
 * 原来 6 个纯文字页签，「人设」「设置」这两件低频事和「专注」抢同一排位置；
 * 现在人设、学习模式、番茄钟、AI 配置、关于都收进「我的」。
 */
const TABS: { key: TabKey; label: string; icon: TabIconName }[] = [
  { key: 'focus', label: '专注', icon: 'focus' },
  { key: 'chat', label: '督学', icon: 'chat' },
  { key: 'tasks', label: '任务', icon: 'tasks' },
  { key: 'stats', label: '统计', icon: 'stats' },
  { key: 'me', label: '我的', icon: 'me' },
]

function Shell() {
  const st = useStore()
  const [tab, setTab] = useState<TabKey>('focus')
  const [meSub, setMeSub] = useState<MeSub>(null)
  // 刘海 / 状态栏高度、底部手势条高度（Android 全面屏手势下约 24dp）
  const insets = useSafeAreaInsets()

  const goTab = (key: TabKey) => {
    // 再点一次「我的」回到它的首页，而不是停在上次的二级页
    if (key === 'me') setMeSub(null)
    setTab(key)
  }
  // 督学页未配置 AI 时，直接把人送到「我的 → AI 督学」
  const openAiSettings = () => {
    setMeSub('ai')
    setTab('me')
  }

  const pages: { key: TabKey; node: React.ReactNode }[] = [
    { key: 'focus', node: <FocusView onGoTasks={() => setTab('tasks')} /> },
    { key: 'chat', node: <ChatView onOpenAiSettings={openAiSettings} /> },
    { key: 'tasks', node: <TasksView /> },
    { key: 'stats', node: <StatsView /> },
    { key: 'me', node: <MeView sub={meSub} setSub={setMeSub} /> },
  ]

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {/* 专注锁屏时背景是深色，状态栏图标要转白，否则时间/电量看不见 */}
      <StatusBar style={st.phase === 'focus' && st.settings.lockEnabled ? 'light' : 'dark'} />

      {/* 五个页面都保持挂载，只切显隐：切走再回来不会丢聊天记录 / 输入到一半的任务 */}
      <View style={{ flex: 1 }}>
        {pages.map((p) => (
          <View key={p.key} style={{ flex: 1, display: p.key === tab ? 'flex' : 'none' }}>
            {p.node}
          </View>
        ))}
      </View>

      {/* 专注中的全屏软锁（盖住页签栏） */}
      {st.phase === 'focus' && st.settings.lockEnabled ? <LockOverlay /> : null}

      {/* 底部页签栏：图标 + 文字，安全区抬高手势条 */}
      <View
        style={{
          flexDirection: 'row',
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: C.line,
          backgroundColor: C.card,
          paddingBottom: insets.bottom,
        }}
      >
        {TABS.map((t) => {
          const active = t.key === tab
          const color = active ? C.accent : C.sub
          return (
            <Pressable
              key={t.key}
              onPress={() => goTab(t.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={{ flex: 1, alignItems: 'center', paddingTop: 8, paddingBottom: 7 }}
            >
              <TabIcon name={t.icon} color={color} />
              <Text
                style={{
                  fontSize: 11,
                  marginTop: 3,
                  color,
                  fontWeight: active ? '700' : '400',
                }}
              >
                {t.label}
              </Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <Shell />
      </StoreProvider>
    </SafeAreaProvider>
  )
}
