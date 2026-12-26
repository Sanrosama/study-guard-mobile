import React, { useEffect, useRef, useState } from 'react'
import { Animated, BackHandler, Easing, Pressable, Text, View } from 'react-native'
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg'
import type { Persona } from '../../core/types'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useStore } from '../../store'
import PetSprite from '../components/PetSprite'
import { fmtAway } from '../../core/format'
import { Avatar } from '../components/Avatar'
import { fmt } from '../theme'

const HOLD_MS = 3000

// 专注中的全屏锁定遮罩：
// - 拦截 Android 返回键，防止误触退出
// - 紧急退出需要按住按钮 3 秒，防冲动
// - Expo Go 内的软锁：挡住本 App，挡不住切到其他 App（真锁机需原生构建）
export default function LockOverlay() {
  const st = useStore()
  const [holdPct, setHoldPct] = useState(0)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  // 返回键全部拦截
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true)
    return () => sub.remove()
  }, [])

  const stopHold = () => {
    if (timer.current) {
      clearInterval(timer.current)
      timer.current = null
    }
    setHoldPct(0)
  }

  const startHold = () => {
    if (timer.current) return
    const t0 = Date.now()
    timer.current = setInterval(() => {
      const pct = Math.min(1, (Date.now() - t0) / HOLD_MS)
      setHoldPct(pct)
      if (pct >= 1) {
        stopHold()
        st.skip() // 紧急退出 = 放弃本轮，回到待命（遮罩随 phase 变化消失）
      }
    }, 50)
  }

  // 卸载时清掉计时器
  useEffect(() => () => stopHold(), [])

  const color = st.persona.color
  const insets = useSafeAreaInsets()

  // 锁屏时角色也陪着：专注中坐着陪伴（sway 微摇），暂停时换待机（呼吸）
  const packId = st.persona.packId
  const action = st.running ? 'focus' : 'idle'

  // 角色高度跟着可用空间走：小屏收、矮屏再收，永远不把倒计时挤出去
  const [petH, setPetH] = useState(210)
  const onPetLayout = (h: number) => {
    const next = Math.max(110, Math.min(260, Math.floor(h) - 24))
    if (Math.abs(next - petH) > 4) setPetH(next)
  }

  return (
    <View
      style={{
        position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
        backgroundColor: '#101018',
        paddingTop: insets.top + 16, paddingBottom: insets.bottom + 20,
        elevation: 100, zIndex: 100,
      }}
    >
      {/* 角色陪伴区：占满剩余高度、底部对齐，角色站在倒计时上方 */}
      <View
        style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden' }}
        onLayout={(e) => onPetLayout(e.nativeEvent.layout.height)}
      >
        {/* 身后一圈真正的径向柔光（Svg RadialGradient，边缘完全淡出，没有圆环感） */}
        <View
          pointerEvents="none"
          style={{
            position: 'absolute', bottom: -petH * 0.3,
            width: petH * 2.2, height: petH * 2.2,
          }}
        >
          <Svg width={petH * 2.2} height={petH * 2.2}>
            <Defs>
              <RadialGradient id="lockGlow" cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor={color} stopOpacity="0.20" />
                <Stop offset="0.45" stopColor={color} stopOpacity="0.07" />
                <Stop offset="1" stopColor={color} stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Circle cx={petH * 1.1} cy={petH * 1.1} r={petH * 1.1} fill="url(#lockGlow)" />
          </Svg>
        </View>
        <View style={{ marginBottom: 10 }}>
          {packId ? (
            <PetSprite packId={packId} action={action} height={petH} />
          ) : (
            // 没配角色包的人设：静态头像 + 呼吸浮动，不要一块死图
            <BreathingAvatar persona={st.persona} size={Math.min(150, petH)} />
          )}
        </View>
      </View>

      {/* 数据区：名字 + 倒计时 + 台词 */}
      <View style={{ alignItems: 'center' }}>
        <Text style={{ fontSize: 15, color: '#9aa0b0', marginBottom: 6 }}>
          {st.persona.name} 正在看着你
        </Text>
        {/* 刚离开过就把账摊在这里：遮罩盖住了主页的横幅，只能在这儿说 */}
        {!!st.lastAway && (
          <Text style={{ fontSize: 12, color: '#d8a353', marginBottom: 6 }}>
            刚才离开了 {fmtAway(st.lastAway.ms)}
            {st.lastAway.label ? `，去看了「${st.lastAway.label}」` : ''}
          </Text>
        )}
        <Text
          style={{
            fontSize: 64, lineHeight: 74, fontWeight: '700', color: '#fff',
            fontVariant: ['tabular-nums'],
          }}
        >
          {fmt(st.remainingMs)}
        </Text>
        <View
          style={{
            marginTop: 10, marginHorizontal: 24, backgroundColor: '#1c1c28',
            borderRadius: 14, paddingVertical: 10, paddingHorizontal: 16,
            maxWidth: '84%', alignSelf: 'center',
          }}
        >
          <Text style={{ fontSize: 14, color: color, lineHeight: 20, textAlign: 'center' }}>
            {st.quote}
          </Text>
        </View>
      </View>

      {/* 底部操作区：两个按钮按流式排列，不再用绝对定位叠在一起 */}
      <View style={{ paddingHorizontal: 32, gap: 10, marginTop: 18 }}>
        {/* 暂停 / 继续 */}
        <Pressable
          onPress={() => (st.running ? st.pause() : st.start())}
          hitSlop={14}
          style={{ alignItems: 'center', paddingVertical: 14, paddingHorizontal: 28 }}
        >
          <Text style={{ fontSize: 14, color: '#9aa0b0' }}>
            {st.running ? '‖ 暂停' : '▶ 继续'}
          </Text>
        </Pressable>

        {/* 紧急退出：按住 3 秒 */}
        <Pressable onPressIn={startHold} onPressOut={stopHold}>
          <View
            style={{
              borderRadius: 14, overflow: 'hidden', backgroundColor: '#26262f',
              paddingVertical: 14, alignItems: 'center',
            }}
          >
            <View
              style={{
                position: 'absolute', left: 0, top: 0, bottom: 0,
                width: `${Math.round(holdPct * 100)}%`,
                backgroundColor: '#e5484d', opacity: 0.35,
              }}
            />
            <Text style={{ fontSize: 14, color: '#c9cdd8', fontWeight: '600' }}>
              {holdPct > 0 ? '再按住一会儿…' : `按住 ${HOLD_MS / 1000} 秒紧急退出`}
            </Text>
          </View>
        </Pressable>

        <Text style={{ fontSize: 11, color: '#5c6070', textAlign: 'center', marginTop: 2 }}>
          返回键已锁定 · 专注结束自动解锁
        </Text>
      </View>
    </View>
  )
}

/** 内置人设没有角色包：圆头像做轻微呼吸 + 摇摆，锁屏上也有「人还在」的感觉 */
function BreathingAvatar({ persona, size }: { persona: Persona; size: number }) {
  const t = useRef(new Animated.Value(0)).current

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(t, {
          toValue: 1, duration: 1700, easing: Easing.inOut(Easing.sin), useNativeDriver: true,
        }),
        Animated.timing(t, {
          toValue: 0, duration: 1700, easing: Easing.inOut(Easing.sin), useNativeDriver: true,
        }),
      ])
    )
    anim.start()
    return () => anim.stop()
  }, [t])

  return (
    <Animated.View
      style={{
        transform: [
          { translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, -8] }) },
          { rotate: t.interpolate({ inputRange: [0, 1], outputRange: ['-1.5deg', '1.5deg'] }) },
          { scale: t.interpolate({ inputRange: [0, 1], outputRange: [1, 1.02] }) },
        ],
      }}
    >
      <Avatar persona={persona} size={size} />
    </Animated.View>
  )
}
