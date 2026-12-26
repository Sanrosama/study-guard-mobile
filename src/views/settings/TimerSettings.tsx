import React from 'react'
import { ScrollView, Switch, Text, View } from 'react-native'
import { useStore } from '../../../store'
import { C, S } from '../../theme'
import { Btn } from '../../components/Btn'
import { PAGE_PAD } from './shared'

/** 番茄钟与提醒（由「我的」进入） */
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
