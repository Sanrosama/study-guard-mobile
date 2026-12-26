import React from 'react'
import { Platform, Text, View } from 'react-native'

/**
 * 轻量 Markdown 渲染：只处理聊天里真正会出现的三种语法
 *   - **加粗**  → 粗体
 *   - `代码`    → 等宽字体
 *   - 列表行     → 圆点/序号 + 悬挂缩进
 *
 * 目的不是做富文本编辑器，而是让 AI 不再被迫输出纯文本：
 * 它想用列表就用列表，界面上不会出现一堆裸露的 * 和 -。
 */

interface Props {
  text: string
  color: string
  size?: number
  /** 单行最大高度交给外层控制，这里只负责排版 */
  boldColor?: string
}

function Inline({ text, color, size, bold }: { text: string; color: string; size: number; bold?: boolean }) {
  // 先拆 **粗体** 与 `代码`，其余按普通文本
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter((p) => p !== '')
  return (
    <>
      {parts.map((p, i) => {
        if (p.length > 4 && p.startsWith('**') && p.endsWith('**')) {
          return (
            <Text key={i} style={{ color, fontSize: size, fontWeight: '700' }}>
              {p.slice(2, -2)}
            </Text>
          )
        }
        if (p.length > 2 && p.startsWith('`') && p.endsWith('`')) {
          return (
            <Text
              key={i}
              style={{
                color,
                fontSize: size - 1,
                fontWeight: bold ? '600' : '400',
                fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
              }}
            >
              {p.slice(1, -1)}
            </Text>
          )
        }
        return (
          <Text key={i} style={{ color, fontSize: size, fontWeight: bold ? '600' : '400' }}>
            {p}
          </Text>
        )
      })}
    </>
  )
}

const BULLET = /^(\s*)([-*•·]|\d+\s*[.、)）]|[（(]\d+[)）])\s+(.*)$/

export function RichText({ text, color, size = 15 }: Props) {
  const lines = text.replace(/\r/g, '').split('\n')
  const lineHeight = Math.round(size * 1.55)

  return (
    <View>
      {lines.map((raw, idx) => {
        const line = raw.replace(/\s+$/, '')
        if (!line.trim()) return <View key={idx} style={{ height: lineHeight * 0.45 }} />

        const m = line.match(BULLET)
        if (m) {
          const marker = /^[-*•·]$/.test(m[2]) ? '•' : m[2].replace(/\s+/g, '')
          return (
            <View key={idx} style={{ flexDirection: 'row', paddingLeft: 2 }}>
              <Text
                style={{
                  color,
                  fontSize: size,
                  lineHeight,
                  minWidth: marker === '•' ? 14 : 22,
                }}
              >
                {marker}
              </Text>
              <Text style={{ flex: 1, color, fontSize: size, lineHeight }}>
                <Inline text={m[3]} color={color} size={size} />
              </Text>
            </View>
          )
        }

        // 小标题：整行加粗，或 Markdown 的 ### 标题
        const head = line.match(/^#{1,6}\s+(.*)$/)
        if (head) {
          return (
            <Text key={idx} style={{ color, fontSize: size, lineHeight, fontWeight: '700', marginTop: 2 }}>
              <Inline text={head[1]} color={color} size={size} bold />
            </Text>
          )
        }

        return (
          <Text key={idx} style={{ color, fontSize: size, lineHeight }}>
            <Inline text={line} color={color} size={size} />
          </Text>
        )
      })}
    </View>
  )
}
