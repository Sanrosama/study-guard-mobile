import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Animated, Easing, Image, View } from 'react-native'
import type { StyleProp, ViewStyle } from 'react-native'
import { widthForHeight } from '../../core/pack'
import type { SpriteMotion } from '../../core/pack'
import { getPack } from '../packs'

interface Props {
  /** 角色包 id，为空时组件不渲染（调用方应自行退回静态立绘） */
  packId?: string
  /** 场景动作：idle / focus / caught / cheer / walk */
  action?: string
  /** 显示高度（dp）；宽度按单帧宽高比自动算 */
  height?: number
  style?: StyleProp<ViewStyle>
}

/**
 * 角色帧渲染。一帧一个 require 资源。
 *
 * 每个动作通常只有 1 张底图：这类素材的动作列表多是「静态立绘 + 表情差分」，
 * 按 fps 轮播等于每秒闪好几张不同的画。单帧时不排定时器，
 * 活力由 motion 的微动效（呼吸/轻摇/颠步）补上，幅度很小、缓入缓出。
 *
 * 注意 hooks 全部写在提前 return 之前 —— 桌面端踩过 React #310 的坑
 * （useRef 放在 if (!st) return null 之后，导致桌宠整个白屏）。
 */
const MOTION: Record<
  SpriteMotion,
  { ms: number; ty?: [number, number]; tx?: [number, number]; rot?: [number, number]; sc?: [number, number] }
> = {
  none: { ms: 0 },
  breathe: { ms: 3800, ty: [0, -2], sc: [1, 1.012] },
  sway: { ms: 5600, ty: [0, -1], rot: [-0.9, 0.9] },
  bob: { ms: 1100, ty: [0, -6], rot: [-1, 1] },
  shake: { ms: 420, tx: [-2, 2], rot: [-1.5, 1.5] },
  bounce: { ms: 900, ty: [0, -10], sc: [1, 1.03] },
}

export default function PetSprite({ packId, action = 'idle', height = 180, style }: Props) {
  const pack = useMemo(() => (packId ? getPack(packId) : undefined), [packId])
  const frames = useMemo(() => (pack ? pack.frames(action) : []), [pack, action])
  const timing = useMemo(
    () => (pack ? pack.timing(action) : { fps: 8, loop: true }),
    [pack, action]
  )
  const motion = useMemo<SpriteMotion>(
    () => (pack ? pack.motion(action) : 'none'),
    [pack, action]
  )

  const [i, setI] = useState(0)

  // 微动效进度 0 → 1 → 0 无限往返
  const t = useRef(new Animated.Value(0)).current
  useEffect(() => {
    t.setValue(0)
    const m = MOTION[motion]
    if (!m || !m.ms) return
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(t, {
          toValue: 1,
          duration: m.ms / 2,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(t, {
          toValue: 0,
          duration: m.ms / 2,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    )
    anim.start()
    return () => anim.stop()
  }, [motion, t])

  // 换动作 / 换角色：从第一帧重新开始
  useEffect(() => {
    setI(0)
  }, [packId, action])

  // 逐帧推进（多帧动作才需要）。一次性动作停到最后一帧就不再排定时器，避免空转
  useEffect(() => {
    if (frames.length <= 1) return
    if (!timing.loop && i >= frames.length - 1) return
    const step = Math.max(40, Math.round(1000 / Math.max(1, timing.fps)))
    const t = setTimeout(() => {
      setI((v) => {
        const next = v + 1
        // 循环动作必须回到 0，否则索引会一路加到末帧后被 clamp 住，动画就卡死了
        if (next < frames.length) return next
        return timing.loop ? 0 : frames.length - 1
      })
    }, step)
    return () => clearTimeout(t)
  }, [i, frames.length, timing.fps, timing.loop])

  if (!pack || frames.length === 0) return null

  const w = widthForHeight(pack.meta, height)
  const idx = Math.min(i, frames.length - 1)
  const m = MOTION[motion]
  const lerp = (r: [number, number]) => t.interpolate({ inputRange: [0, 1], outputRange: r })

  const transform = m && m.ms
    ? [
        ...(m.ty ? [{ translateY: lerp(m.ty) }] : []),
        ...(m.tx ? [{ translateX: lerp(m.tx) }] : []),
        ...(m.rot ? [{ rotate: t.interpolate({ inputRange: [0, 1], outputRange: [`${m.rot[0]}deg`, `${m.rot[1]}deg`] }) }] : []),
        ...(m.sc ? [{ scale: lerp(m.sc) }] : []),
      ]
    : undefined

  return (
    <Animated.View style={[style, { transform }]} pointerEvents="none">
      <Image
        source={frames[idx] as never}
        style={{ width: w, height }}
        resizeMode="contain"
        fadeDuration={0}
      />
    </Animated.View>
  )
}
