import React, { useEffect, useState } from 'react'
import { ScrollView, Text, View } from 'react-native'
import { S } from '../../theme'
import { PAGE_PAD } from './shared'
import { getAppVersion, type AppVersionInfo } from '../../focusGuard'

function fmtDate(ms: number) {
  if (!ms) return ''
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 关于（由「我的」进入） */
export function AboutSettings() {
  const [info, setInfo] = useState<AppVersionInfo | null>(null)

  useEffect(() => {
    void getAppVersion().then(setInfo)
  }, [])

  const versionLabel = info ? `v${info.versionName}（构建号 ${info.versionCode}）` : 'v1.0.4'

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={PAGE_PAD}>
      <View style={S.card}>
        <Text style={S.ctitle}>督学 Study Guard · 移动端 {versionLabel}</Text>
        {!!info?.installedAt && (
          <Text style={[S.hint, { marginBottom: 8 }]}>本机安装/更新时间：{fmtDate(info.installedAt)}</Text>
        )}
        <Text style={[S.hint, { lineHeight: 19 }]}>
          番茄钟与软锁、任务清单、周统计、人设熔炼、动画角色、多档学习模式、AI 督学对话与计划制定。
          数据与密钥只保存在本机。
        </Text>
      </View>
    </ScrollView>
  )
}
