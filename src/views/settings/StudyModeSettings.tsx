import React, { useEffect, useState } from 'react'
import { Alert, FlatList, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useStore } from '../../store'
import {
  listApps,
  openAutoStartSettings,
  openBatterySettings,
  openOverlaySettings,
  openUsageSettings,
  type AppInfo,
} from '../../focusGuard'
import { C, S } from '../../theme'
import { PAGE_PAD } from './shared'

function modeList(deepSec: number, failLimit: number) {
  return [
    {
      key: 'light' as const,
      title: '轻度模式',
      desc: '只记录离开了多久，不拦截。',
    },
    {
      key: 'whitelist' as const,
      title: '白名单模式',
      desc: '只放行勾选过的应用，其他应用会被遮罩挡住。',
    },
    {
      key: 'deep' as const,
      title: '深度模式',
      desc: `切出去超过 ${deepSec} 秒本轮作废；破功 ${failLimit} 次清零今日进度。`,
    },
  ]
}

/** 三档学习模式、拦截权限与白名单（由「我的」进入） */
export function StudyModeSettings() {
  const st = useStore()
  const s = st.settings
  const [pickerOpen, setPickerOpen] = useState(false)

  useEffect(() => {
    void st.refreshKeepAlive()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onBatteryPress = async () => {
    const ok = await openBatterySettings()
    if (!ok) {
      Alert.alert('请手动设置', '未找到系统电池优化设置页。请在手机「设置 → 电池 → 后台耗电管理」里找到督学，设为「无限制」。')
    }
  }

  const onAutoStartPress = () => {
    const brand = st.brandLabel ? `${st.brandLabel}手机` : '本机'
    Alert.alert(
      '开启自启动 / 允许后台运行',
      `${brand}会跳到厂商的「自启动管理」或应用详情页：\n\n1. 找到「督学 Study Guard」并允许自启动 / 后台运行；\n2. 如果跳到的是应用详情页，点「电池」或「耗电管理」，把后台限制改为「不限制」。`,
      [
        { text: '知道了', style: 'cancel' },
        {
          text: '去设置',
          onPress: () => {
            void openAutoStartSettings().then((ok) => {
              if (!ok) Alert.alert('未能自动跳转', '请手动去手机「设置 → 应用管理 → 督学 → 电池/自启动」开启后台权限。')
            })
          },
        },
      ]
    )
  }

  return (
    <>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={PAGE_PAD}>
        <View style={S.card}>
          <Text style={S.ctitle}>切出去时怎么办</Text>
          <View style={{ rowGap: 8 }}>
            {modeList(s.deepFailAfterSec, s.deepFailLimit).map((m) => {
              const active = s.studyMode === m.key
              return (
                <Pressable
                  key={m.key}
                  onPress={() => {
                    st.updateSettings({ studyMode: m.key })
                    void st.refreshPerm()
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    borderWidth: 1,
                    borderColor: active ? '#4f6ef7' : C.line,
                    backgroundColor: active ? '#f2f5ff' : '#fff',
                    borderRadius: 12,
                    padding: 12,
                  }}
                >
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={{ fontSize: 15, color: C.text, fontWeight: active ? '600' : '400' }}>
                      {m.title}
                    </Text>
                    <Text style={[S.hint, { marginTop: 3 }]}>{m.desc}</Text>
                  </View>
                  <View
                    style={{
                      width: 20, height: 20, borderRadius: 10, borderWidth: 2,
                      borderColor: active ? '#4f6ef7' : '#d6dae4',
                      alignItems: 'center', justifyContent: 'center',
                    }}
                  >
                    {active && (
                      <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: '#4f6ef7' }} />
                    )}
                  </View>
                </Pressable>
              )
            })}
          </View>
        </View>

        {s.studyMode !== 'light' && (
          <View style={S.card}>
            <Text style={S.ctitle}>拦截权限与白名单</Text>
            <Text style={[S.hint, { marginBottom: 12 }]}>
              两个权限缺一个就只能记账，拦不住人。
            </Text>
            <PermRow
              ok={st.perm.usage}
              title="使用情况访问"
              desc="读出当前前台是哪个应用"
              onPress={() => void openUsageSettings()}
            />
            <PermRow
              ok={st.perm.overlay}
              title="显示在其他应用上层"
              desc="在别的应用上面盖遮罩"
              onPress={() => void openOverlaySettings()}
            />
            <Pressable
              onPress={() => setPickerOpen(true)}
              style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2, paddingVertical: 4 }}
            >
              <Text style={{ flex: 1, fontSize: 15, color: C.text }}>白名单</Text>
              <Text style={{ fontSize: 13, color: C.accent }}>{s.whitelist.length} 个应用 ›</Text>
            </Pressable>
          </View>
        )}

        {s.studyMode !== 'light' && (
          <View style={S.card}>
            <Text style={S.ctitle}>防杀后台（锁机能不能一直生效的关键）</Text>
            <Text style={[S.hint, { marginBottom: 12 }]}>
              国产系统省电策略很激进，白名单/深度模式只靠「前台权限」还不够。把下面两项设好，专注时切出去守护服务才不会半路被系统杀掉。
            </Text>
            <PermRow
              ok={st.batteryOptIgnored}
              title="忽略电池优化"
              desc="允许守护服务在后台持续运行"
              onPress={() => void onBatteryPress()}
            />
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={{ fontSize: 15, color: C.text }}>自启动与后台运行</Text>
                <Text style={[S.hint, { marginTop: 2 }]}>
                  {st.brandLabel ? `当前设备：${st.brandLabel}` : '按手机品牌的自启动入口配置'}
                </Text>
              </View>
              <Text onPress={onAutoStartPress} style={{ fontSize: 13, color: C.accent, fontWeight: '600' }}>
                去设置 ›
              </Text>
            </View>
            <Text style={[S.hint, { marginTop: 4, color: C.sub }]}>
              设置完成后，即使开始专注后切到别的应用，手机通知栏也应一直保留「正在盯着前台应用」的通知；通知没了说明守护停了。
            </Text>
          </View>
        )}
      </ScrollView>

      <WhitelistPicker
        visible={pickerOpen}
        whitelist={s.whitelist}
        onClose={() => setPickerOpen(false)}
        onChange={(list) => st.updateSettings({ whitelist: list })}
      />
    </>
  )
}

function PermRow({ ok, title, desc, onPress }: { ok: boolean; title: string; desc: string; onPress: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
      <View style={{ flex: 1, paddingRight: 10 }}>
        <Text style={{ fontSize: 15, color: C.text }}>{title}</Text>
        <Text style={[S.hint, { marginTop: 2 }]}>{desc}</Text>
      </View>
      <Text
        onPress={ok ? undefined : onPress}
        style={{ fontSize: 13, color: ok ? '#1a9d5a' : '#e5484d', fontWeight: '600' }}
      >
        {ok ? '已开启' : '去开启'}
      </Text>
    </View>
  )
}

/**
 * 白名单勾选。列应用必须走原生，Android 11+ 拿不到全量列表的话这里会只剩几个，
 * 所以加载失败时明确告诉用户，而不是显示一个空列表让人以为没装应用。
 */
function WhitelistPicker({
  visible,
  whitelist,
  onClose,
  onChange,
}: {
  visible: boolean
  whitelist: string[]
  onClose: () => void
  onChange: (list: string[]) => void
}) {
  const [apps, setApps] = useState<AppInfo[]>([])
  const [q, setQ] = useState('')
  const [loading, setLoading] = useState(false)
  const insets = useSafeAreaInsets()

  useEffect(() => {
    if (!visible) return
    setLoading(true)
    void listApps().then((list) => {
      const sorted = list.slice().sort((a, b) => {
        // 用户装的排前面，系统应用堆后面：白名单里很少有系统应用
        if (a.system !== b.system) return a.system ? 1 : -1
        return a.label.localeCompare(b.label, 'zh')
      })
      setApps(sorted)
      setLoading(false)
    })
  }, [visible])

  const kw = q.trim().toLowerCase()
  const filtered = kw
    ? apps.filter(
        (a) => a.label.toLowerCase().includes(kw) || a.packageName.toLowerCase().includes(kw)
      )
    : apps

  const toggle = (pkg: string) => {
    onChange(whitelist.includes(pkg) ? whitelist.filter((x) => x !== pkg) : [...whitelist, pkg])
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      {/* 全屏弹层自己占一屏，安全区得手算：不留 top inset 的话「完成」会被状态栏压住点不到 */}
      <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top + 8 }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 16,
            paddingBottom: 12,
          }}
        >
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 18, fontWeight: '600', color: C.text }}>白名单</Text>
            <Text style={[S.hint, { marginTop: 2 }]}>
              已勾选 {whitelist.length} 个 · 没装的应用不会出现在下面
            </Text>
          </View>
          <Pressable
            onPress={onClose}
            hitSlop={12}
            style={{ paddingVertical: 8, paddingHorizontal: 6 }}
          >
            <Text style={{ fontSize: 15, color: '#4f6ef7', fontWeight: '600' }}>完成</Text>
          </Pressable>
        </View>

        <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="搜应用名或包名"
            placeholderTextColor={C.sub}
            style={{
              backgroundColor: '#fff',
              borderRadius: 10,
              paddingHorizontal: 12,
              paddingVertical: 9,
              fontSize: 14,
              color: C.text,
            }}
          />
        </View>

        {loading && <Text style={[S.hint, { paddingHorizontal: 16 }]}>正在读取已安装应用…</Text>}
        {!loading && apps.length === 0 && (
          <Text style={[S.hint, { paddingHorizontal: 16 }]}>
            一个应用都没读到。多半是原生模块没打进来（用了 Expo Go 或旧安装包）。
          </Text>
        )}

        <FlatList
          data={filtered}
          keyExtractor={(item) => item.packageName}
          contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
          renderItem={({ item }) => {
            const on = whitelist.includes(item.packageName)
            return (
              <Pressable
                onPress={() => toggle(item.packageName)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingVertical: 12,
                  paddingHorizontal: 16,
                  backgroundColor: '#fff',
                  borderBottomWidth: 1,
                  borderBottomColor: C.line,
                }}
              >
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={{ fontSize: 15, color: C.text }} numberOfLines={1}>
                    {item.label}
                  </Text>
                  <Text style={{ fontSize: 11, color: C.sub, marginTop: 2 }} numberOfLines={1}>
                    {item.packageName}
                  </Text>
                </View>
                <View
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 6,
                    borderWidth: 2,
                    borderColor: on ? '#4f6ef7' : '#d6dae4',
                    backgroundColor: on ? '#4f6ef7' : 'transparent',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {on && (
                    <Text style={{ color: '#fff', fontSize: 13, fontWeight: '700', lineHeight: 16 }}>
                      ✓
                    </Text>
                  )}
                </View>
              </Pressable>
            )
          }}
        />
      </View>
    </Modal>
  )
}
