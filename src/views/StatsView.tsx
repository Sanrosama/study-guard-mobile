import React from 'react'
import { ScrollView, Text, View } from 'react-native'
import { useStore } from '../../store'
import { C, S } from '../theme'
import PageHeader from '../components/PageHeader'

const WEEK_LABEL = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

function dateKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function StatsView() {
  const st = useStore()

  // 近 7 天每日专注分钟
  const days: { label: string; min: number; today: boolean }[] = []
  const now = new Date()
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now)
    d.setDate(d.getDate() - i)
    const key = dateKey(d)
    const min = st.sessions
      .filter((s) => dateKey(new Date(s.endAt)) === key)
      .reduce((a, s) => a + s.minutes, 0)
    days.push({ label: i === 0 ? '今天' : WEEK_LABEL[d.getDay()], min, today: i === 0 })
  }

  const weekTotal = days.reduce((a, d) => a + d.min, 0)
  const activeDays = days.filter((d) => d.min > 0).length
  const avg = activeDays ? Math.round(weekTotal / activeDays) : 0
  const best = Math.max(...days.map((d) => d.min))
  const weekAgo = Date.now() - 7 * 86400000
  const doneThisWeek = st.tasks.filter((t) => t.done && t.doneAt && t.doneAt >= weekAgo).length

  // 连续打卡：今天没学不打断 streak（从昨天起算），之后断一天清零
  let streak = 0
  for (let i = 0; i < 365; i++) {
    const d = new Date(now)
    d.setDate(d.getDate() - i)
    const key = dateKey(d)
    const min = st.sessions
      .filter((s) => dateKey(new Date(s.endAt)) === key)
      .reduce((a, s) => a + s.minutes, 0)
    if (min > 0) streak++
    else if (i === 0) continue
    else break
  }

  const maxMin = Math.max(1, best)

  return (
    <View style={{ flex: 1 }}>
      <PageHeader title="统计" />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 110 }}>
      {/* 本周总览 */}
      <View style={S.card}>
        <Text style={S.ctitle}>本周专注</Text>
        <Text style={{ fontSize: 40, fontWeight: '700', color: st.persona.color }}>
          {weekTotal}
          <Text style={{ fontSize: 16, fontWeight: '400', color: C.sub }}> 分钟</Text>
        </Text>
        <Text style={[S.hint, { marginTop: 4 }]}>
          {st.persona.name}看着你学了 {activeDays} 天 · 目标 {st.settings.dailyGoalMin} 分钟/天
        </Text>
      </View>

      {/* 近 7 天柱状图 */}
      <View style={S.card}>
        <Text style={S.ctitle}>近 7 天</Text>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 150, gap: 8 }}>
          {days.map((d, i) => (
            <View key={i} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end' }}>
              <Text style={{ fontSize: 10, color: C.sub, marginBottom: 4 }}>
                {d.min > 0 ? d.min : ''}
              </Text>
              <View
                style={{
                  width: '100%',
                  height: Math.max(4, (d.min / maxMin) * 118),
                  backgroundColor: d.today ? st.persona.color : d.min > 0 ? '#b8c1f5' : C.line,
                  borderRadius: 6,
                }}
              />
              <Text style={{ fontSize: 11, color: d.today ? st.persona.color : C.sub, marginTop: 6 }}>
                {d.label}
              </Text>
            </View>
          ))}
        </View>
      </View>

      {/* 关键数字 */}
      <View style={[S.card, { marginBottom: 40 }]}>
        <Text style={S.ctitle}>关键数字</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          <Stat label="连续打卡" value={`${streak} 天`} />
          <Stat label="日均（有学那天）" value={`${avg} 分钟`} />
          <Stat label="单日最高" value={`${best} 分钟`} />
          <Stat label="本周完成任务" value={`${doneThisWeek} 项`} />
        </View>
        {streak >= 3 && (
          <Text style={[S.hint, { marginTop: 10 }]}>连续 {streak} 天了，{st.persona.name}开始习惯你的存在了。</Text>
        )}
      </View>
      </ScrollView>
    </View>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ width: '50%', paddingVertical: 10 }}>
      <Text style={{ fontSize: 22, fontWeight: '700', color: C.text }}>{value}</Text>
      <Text style={{ fontSize: 12, color: C.sub, marginTop: 2 }}>{label}</Text>
    </View>
  )
}
