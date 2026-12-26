import React from 'react'
import { ScrollView, Text, View } from 'react-native'
import { S } from '../../theme'
import { PAGE_PAD } from './shared'

/** 关于（由「我的」进入） */
export function AboutSettings() {
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={PAGE_PAD}>
      <View style={S.card}>
        <Text style={S.ctitle}>督学 Study Guard · 移动端 v0.3</Text>
        <Text style={[S.hint, { lineHeight: 19 }]}>
          番茄钟与软锁、任务清单、周统计、人设熔炼、动画角色、多档学习模式、AI 督学对话与计划制定。
          数据与密钥只保存在本机。
        </Text>
      </View>
    </ScrollView>
  )
}
