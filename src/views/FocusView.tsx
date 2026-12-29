import React, { useEffect, useRef, useState } from 'react'
import { Linking, Pressable, ScrollView, Text, View } from 'react-native'
import Svg, { Circle } from 'react-native-svg'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useStore } from '../store'
import PetSprite from '../components/PetSprite'
import { Avatar } from '../components/Avatar'
import { openBatterySettings, openOverlaySettings, openUsageSettings } from '../focusGuard'
import { fmtAway } from '../core/format'
import { Btn } from '../components/Btn'
import { C, fmt, S } from '../theme'

const PHASE_LABEL: Record<string, string> = {
  idle: '待命',
  focus: '专注中',
  break: '短休息',
  longBreak: '长休息',
}

const MODE_NAME: Record<string, string> = {
  light: '轻度',
  whitelist: '白名单',
  deep: '深度',
}

export default function FocusView({ onGoTasks }: { onGoTasks?: () => void }) {
  const st = useStore()
  const [taskId, setTaskId] = useState('')
  const s = st.settings
  const insets = useSafeAreaInsets()

  // 完成一轮时让角色蹦一下（一次性动作，2.6 秒后回到常态）
  const [cheer, setCheer] = useState(false)
  const prevPhase = useRef(st.phase)
  useEffect(() => {
    const prev = prevPhase.current
    prevPhase.current = st.phase
    if (prev === 'focus' && (st.phase === 'break' || st.phase === 'longBreak')) {
      setCheer(true)
      const t = setTimeout(() => setCheer(false), 2600)
      return () => clearTimeout(t)
    }
  }, [st.phase])

  const petAction = cheer ? 'cheer' : st.phase === 'focus' ? 'focus' : 'idle'

  const total =
    st.phase === 'idle' || st.phase === 'focus' ? s.focusMin * 60000
    : st.phase === 'longBreak' ? s.longBreakMin * 60000
    : s.breakMin * 60000
  const left = st.phase === 'idle' ? total : st.remainingMs
  const pct = total > 0 ? Math.min(1, Math.max(0, 1 - left / total)) : 0
  const R = 80
  const CIRC = 2 * Math.PI * R
  const todo = st.tasks.filter((t) => !t.done)
  const goalPct = Math.min(100, Math.round((st.todayMin / Math.max(1, s.dailyGoalMin)) * 100))

  // 回到 App 时的离开记录，留一会儿就收掉，不长期占版面。
  // 专注中（还在锁屏遮罩里）先不清：那时候用户看不见这一页，清掉等于没提示。
  useEffect(() => {
    if (!st.lastAway) return
    if (st.running) return
    const t = setTimeout(() => st.clearAway(), 8000)
    return () => clearTimeout(t)
  }, [st.lastAway, st.running])

  // 白名单/深度：该拦的时候没拦住，必须让用户看见，否则是假守护
  const guardDown =
    st.running && st.phase === 'focus' && s.lockEnabled && s.studyMode !== 'light' && !st.watchAlive

  const fixPermission = async () => {
    const p = await st.refreshPerm()
    if (!p.usage) {
      await openUsageSettings()
      return
    }
    if (!p.overlay) await openOverlaySettings()
  }

  const openMusic = () =>
    Linking.openURL('orpheus://').catch(() => Linking.openURL('https://music.163.com'))

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingHorizontal: 16, paddingTop: insets.top + 10, paddingBottom: 110 }}
    >
      {/* 离开提示：轻度只记时长，白名单/深度还带上你去看的是哪个应用 */}
      {!!st.lastAway && (
        <Pressable
          onPress={st.clearAway}
          style={{
            backgroundColor: '#fff6e8',
            borderWidth: 1,
            borderColor: '#ffdca8',
            borderRadius: 12,
            paddingVertical: 11,
            paddingHorizontal: 13,
            marginBottom: 12,
          }}
        >
          <Text style={{ fontSize: 13, color: '#8a5a10', lineHeight: 19 }}>
            刚才离开了 {fmtAway(st.lastAway.ms)}
            {st.lastAway.label ? `，去看了「${st.lastAway.label}」` : ''}。
            {s.studyMode === 'light' ? ' 轻度模式只记账，这一轮照算。' : ''}
          </Text>
        </Pressable>
      )}

      {guardDown && (
        <View
          style={{
            backgroundColor: '#ffeded',
            borderWidth: 1,
            borderColor: '#ffc9c9',
            borderRadius: 12,
            padding: 13,
            marginBottom: 12,
          }}
        >
          <Text style={{ fontSize: 13, color: '#a12222', lineHeight: 19 }}>
            {!st.perm.usage || !st.perm.overlay
              ? '守护没起来：缺「使用情况访问」或「显示在其他应用上层」权限，现在切出去不会被拦。'
              : '守护服务被系统停止了（多半是后台省电限制），现在切出去不会被拦。'}
          </Text>
          <View style={{ flexDirection: 'row', gap: 18, marginTop: 8 }}>
            <Text
              onPress={() => {
                if (!st.perm.usage || !st.perm.overlay) void fixPermission()
                else void st.restartWatch()
              }}
              style={{ fontSize: 13, color: '#e5484d', fontWeight: '600' }}
            >
              {!st.perm.usage || !st.perm.overlay ? '去开启权限 →' : '立即重启守护 →'}
            </Text>
            <Text
              onPress={async () => {
                await openBatterySettings()
              }}
              style={{ fontSize: 13, color: C.accent, fontWeight: '600' }}
            >
              电池白名单设置 →
            </Text>
          </View>
        </View>
      )}

      {/* 角色问候：从一条占满宽的大气泡改成两行轻量文字，把首屏留给计时器 */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 }}>
        <Avatar persona={st.persona} size={40} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 13, color: C.sub }}>{st.persona.name}</Text>
          <Text style={{ fontSize: 14, color: C.text, marginTop: 2 }} numberOfLines={2}>
            {st.quote}
          </Text>
        </View>
      </View>

      {/* 角色立绘 + 计时环 */}
      <View style={{ alignItems: 'center' }}>
        {!!st.persona.packId && (
          <PetSprite packId={st.persona.packId} action={petAction} height={136} />
        )}
        <View>
          <Svg width={200} height={200}>
            <Circle cx={100} cy={100} r={R} fill="none" stroke={C.line} strokeWidth={13} />
            <Circle
              cx={100} cy={100} r={R} fill="none"
              stroke={st.persona.color} strokeWidth={13} strokeLinecap="round"
              strokeDasharray={CIRC} strokeDashoffset={CIRC * (1 - pct)}
              transform="rotate(-90 100 100)"
            />
          </Svg>
          <View
            style={{
              position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
              alignItems: 'center', justifyContent: 'center',
            }}
          >
            <Text
              style={{
                fontSize: 40, lineHeight: 46, fontWeight: '700', color: C.text,
                fontVariant: ['tabular-nums'],
              }}
            >
              {fmt(left)}
            </Text>
            <Text style={{ fontSize: 14, color: C.sub, marginTop: 2 }}>{PHASE_LABEL[st.phase]}</Text>
            <Text style={{ fontSize: 12, color: C.sub, marginTop: 2 }}>
              第 {st.round + 1} 轮 · {MODE_NAME[s.studyMode] ?? '轻度'}模式
            </Text>
          </View>
        </View>
      </View>

      {/* 主操作：紧贴计时环正下方，全页最显眼；跳过/重置降为文字链接 */}
      <View style={{ marginTop: 8 }}>
        {st.running ? (
          <Btn label="暂停" large onPress={st.pause} />
        ) : (
          <Btn
            label={st.phase === 'idle' ? '开始专注' : '继续'}
            primary large
            onPress={() => st.start(taskId || undefined)}
          />
        )}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 28, marginTop: 4 }}>
        <LinkBtn label="跳过本轮" onPress={st.skip} />
        <LinkBtn label="重置" onPress={st.reset} />
      </View>

      {/* 本轮任务 */}
      <View style={[S.card, { marginTop: 14 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
          <Text style={[S.ctitle, { marginBottom: 0, flex: 1 }]}>本轮任务</Text>
          {!!onGoTasks && (
            <Text onPress={onGoTasks} style={{ fontSize: 13, color: C.accent }}>
              管理任务 ›
            </Text>
          )}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Chip label="（不绑定任务）" active={taskId === ''} color={C.sub} onPress={() => setTaskId('')} />
          {todo.map((t) => (
            <Chip key={t.id} label={t.title} active={taskId === t.id} color={st.persona.color} onPress={() => setTaskId(t.id)} />
          ))}
        </View>
        {todo.length === 0 && (
          <Text onPress={onGoTasks} style={[S.hint, { marginTop: 8, color: C.accent }]}>
            还没有任务，点这里添加一条 ›
          </Text>
        )}
      </View>

      {/* 今日进度 */}
      <View style={S.card}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
          <Text style={[S.ctitle, { marginBottom: 0, flex: 1 }]}>今日进度</Text>
          <Text style={S.hint}>
            {st.todayMin} / {s.dailyGoalMin} 分钟（{goalPct}%）
          </Text>
        </View>
        <View style={{ height: 10, borderRadius: 5, backgroundColor: C.line, overflow: 'hidden', marginTop: 10 }}>
          <View style={{ height: 10, borderRadius: 5, width: `${goalPct}%`, backgroundColor: st.persona.color }} />
        </View>
        {s.studyMode === 'deep' && (
          <Text style={[S.hint, { marginTop: 8, color: st.failCount > 0 ? C.danger : C.sub }]}>
            {st.failCount > 0
              ? `今日破功 ${st.failCount}/${s.deepFailLimit}，再攒满就清零今日进度`
              : `深度模式：切出去超过 ${s.deepFailAfterSec} 秒，本轮当场作废`}
          </Text>
        )}
      </View>

      {/* 伴读音乐：压成一行，不再用整张卡讲原理 */}
      <View style={[S.card, { flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 15, color: C.text }}>伴读音乐</Text>
          <Text style={[S.hint, { marginTop: 2 }]}>去网易云放歌，切回来计时继续</Text>
        </View>
        <Pressable
          onPress={openMusic}
          style={{ backgroundColor: C.bg, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9 }}
        >
          <Text style={{ fontSize: 13, fontWeight: '600', color: C.text }}>打开网易云</Text>
        </Pressable>
      </View>
    </ScrollView>
  )
}

function Chip({ label, active, color, onPress }: { label: string; active: boolean; color: string; onPress: () => void }) {
  return (
    <Text
      onPress={onPress}
      style={{
        fontSize: 13,
        color: active ? '#fff' : C.text,
        backgroundColor: active ? color : C.line,
        borderRadius: 999,
        paddingVertical: 6,
        paddingHorizontal: 12,
        overflow: 'hidden',
        maxWidth: '100%',
      }}
      numberOfLines={1}
    >
      {label}
    </Text>
  )
}

/** 次要动作的文字链接（跳过 / 重置） */
function LinkBtn({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} style={{ paddingVertical: 8, paddingHorizontal: 6 }}>
      <Text style={{ fontSize: 13, color: C.sub }}>{label}</Text>
    </Pressable>
  )
}
