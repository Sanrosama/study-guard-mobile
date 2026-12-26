import React from 'react'
import Svg, { Circle, Path } from 'react-native-svg'

export type TabIconName = 'focus' | 'chat' | 'tasks' | 'stats' | 'me'

/**
 * 底部页签图标。手绘的极简线性图标（参照 Feather 图标几何，MIT），
 * 不引图标库，只走已经装好的 react-native-svg。
 */
export default function TabIcon({
  name,
  color,
  size = 24,
}: {
  name: TabIconName
  color: string
  size?: number
}) {
  const line = {
    stroke: color,
    strokeWidth: 1.8,
    fill: 'none',
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'focus' && (
        <>
          <Circle cx={12} cy={12} r={9} {...line} />
          <Path d="M12 7.2V12l3.2 2" {...line} />
        </>
      )}
      {name === 'chat' && (
        <Path
          d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5z"
          {...line}
        />
      )}
      {name === 'tasks' && (
        <>
          <Circle cx={4} cy={6} r={1.1} fill={color} />
          <Circle cx={4} cy={12} r={1.1} fill={color} />
          <Circle cx={4} cy={18} r={1.1} fill={color} />
          <Path d="M9 6h11M9 12h11M9 18h11" {...line} />
        </>
      )}
      {name === 'stats' && (
        <>
          <Path d="M18 20V10M12 20V4M6 20v-6" {...line} />
          <Path d="M3 20h18" {...line} />
        </>
      )}
      {name === 'me' && (
        <>
          <Path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" {...line} />
          <Circle cx={12} cy={7} r={4} {...line} />
        </>
      )}
    </Svg>
  )
}
