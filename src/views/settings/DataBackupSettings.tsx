import React, { useEffect, useState } from 'react'
import { ActivityIndicator, Alert, Modal, ScrollView, Text, TextInput, View } from 'react-native'
import { useStore } from '../../store'
import { Btn } from '../../components/Btn'
import { S, C } from '../../theme'
import { DEFAULT_SETTINGS } from '../../data/personas'
import { parseFullBackup } from '../../core/backup'
import { openBackupFromFile, saveBackupToFile } from '../../backupFile'
import { getAppVersion } from '../../focusGuard'
import { PAGE_PAD } from './shared'

function stampName(d = new Date()) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`
}

/** 全量数据备份与恢复（由「我的 → 备份与恢复」进入） */
export function DataBackupSettings() {
  const st = useStore()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [okMsg, setOkMsg] = useState(true)
  const [ver, setVer] = useState('')
  // 原生选文件不可用时的兜底：文本导出复制 / 文本粘贴恢复
  const [textModal, setTextModal] = useState<null | { mode: 'export' | 'import'; text: string }>(null)

  useEffect(() => {
    void getAppVersion().then((v) => {
      if (v?.versionName) setVer(v.versionName)
    })
  }, [])

  const tell = (ok: boolean, text: string) => {
    setOkMsg(ok)
    setMsg(text)
  }

  const doExportFile = async () => {
    if (busy) return
    setBusy(true)
    try {
      const json = await st.exportFullBackup(ver || undefined)
      const r = await saveBackupToFile(`study-guard-backup-${stampName()}.json`, json)
      if (r.status === 'saved') {
        tell(true, '备份文件已保存。可以在手机「文件」应用里搜 study-guard-backup 找到它。')
      } else if (r.status === 'unsupported') {
        setTextModal({ mode: 'export', text: json })
        tell(false, '当前安装包不支持系统文件保存，已改为文本备份：全选复制下方 JSON 保存到备忘录/电脑即可。')
      } else if (r.status === 'error') {
        tell(false, `保存失败：${r.message}`)
      } else {
        tell(true, '已取消保存备份。')
      }
    } catch (e: any) {
      tell(false, `备份失败：${e?.message || '未知错误'}`)
    } finally {
      setBusy(false)
    }
  }

  const doExportText = async () => {
    try {
      const json = await st.exportFullBackup(ver || undefined)
      setTextModal({ mode: 'export', text: json })
    } catch (e: any) {
      tell(false, `生成备份文本失败：${e?.message || '未知错误'}`)
    }
  }

  const runRestore = async (rawText: string) => {
    const parsed = parseFullBackup(rawText, DEFAULT_SETTINGS)
    if (!parsed.ok) {
      tell(false, parsed.error)
      Alert.alert('不能恢复这个文件', parsed.error)
      return
    }
    const b = parsed.backup
    const timeStr = b.exportedAt ? new Date(b.exportedAt).toLocaleString() : '未记录'
    setTextModal(null)
    Alert.alert(
      '确认从备份恢复？',
      `备份时间：${timeStr}\n内容：任务 ${b.data.tasks.length} 项、自建人设 ${b.data.customPersonas.length} 个、专注记录 ${b.data.sessions.length} 条、聊天 ${b.chatHistory.length} 条。\n\n恢复会替换当前这些数据并暂停正在进行的计时（含 API 设置）。\n\n放心：恢复前的当前数据会自动存一份「恢复前备份」，后悔了可一键找回。`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '确认恢复',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setBusy(true)
              try {
                const r = await st.restoreFullBackup(rawText)
                tell(r.ok, r.message)
              } finally {
                setBusy(false)
              }
            })()
          },
        },
      ]
    )
  }

  const doPickFile = async () => {
    if (busy) return
    setBusy(true)
    try {
      const r = await openBackupFromFile()
      if (r.status === 'opened') await runRestore(r.content)
      else if (r.status === 'unsupported') setTextModal({ mode: 'import', text: '' })
      else if (r.status === 'error') tell(false, `读取失败：${r.message}`)
    } finally {
      setBusy(false)
    }
  }

  const doUndoRestore = async () => {
    if (busy) return
    setBusy(true)
    try {
      const r = await st.restorePreRestoreBackup()
      tell(r.ok, r.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={{ flex: 1 }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={PAGE_PAD}>
        {busy && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <ActivityIndicator color={C.accent} />
            <Text style={S.hint}>正在处理，请稍候…</Text>
          </View>
        )}
        {!!msg && (
          <View
            style={[
              S.card,
              {
                backgroundColor: okMsg ? '#f1faf4' : '#fff3f3',
                borderColor: okMsg ? '#cdeed9' : '#f7cfcf',
              },
            ]}
          >
            <Text style={{ fontSize: 13, lineHeight: 19, color: okMsg ? '#1f7a44' : C.danger }}>{msg}</Text>
          </View>
        )}

        <View style={S.card}>
          <Text style={S.ctitle}>导出完整备份</Text>
          <Text style={[S.hint, { marginBottom: 12 }]}>
            打包保存：任务清单、专注记录、全部自建人设与历史快照、设置（含长期记忆）、最近聊天记录。{'\n'}
            注意：备份里包含你的 AI 接口地址和 API Key，请自己妥善保管，不要发给陌生人或发到公开群。
          </Text>
          <Btn label="保存备份文件到手机" primary large onPress={doExportFile} />
          <View style={{ height: 10 }} />
          <Btn label="复制备份文本（备用方式）" onPress={doExportText} />
        </View>

        <View style={S.card}>
          <Text style={S.ctitle}>从备份恢复</Text>
          <Text style={[S.hint, { marginBottom: 12 }]}>
            选择之前导出的 study-guard-backup-….json 文件。恢复前会先给你看备份摘要确认，不会静默覆盖；「单个人设」分享文件会被自动识别拦截，请去人设页导入。
          </Text>
          <Btn label="选择备份文件恢复" primary onPress={doPickFile} />
          <View style={{ height: 10 }} />
          <Btn label="粘贴备份文本恢复" onPress={() => setTextModal({ mode: 'import', text: '' })} />
        </View>

        <View style={S.card}>
          <Text style={S.ctitle}>后悔药：找回恢复前的数据</Text>
          <Text style={[S.hint, { marginBottom: 12 }]}>
            每次「从备份恢复」前，软件都会自动把当时的全部数据存一份安全副本。点下面按钮就能切回恢复前那份；再次点击还能切回来。
          </Text>
          <Btn label="找回恢复前的数据" onPress={doUndoRestore} />
        </View>

        <Text style={[S.hint, { textAlign: 'center' }]}>当前版本：v{ver || '1.0.5'}</Text>
      </ScrollView>

      <Modal
        visible={!!textModal}
        transparent
        animationType="fade"
        onRequestClose={() => setTextModal(null)}
      >
        <View
          style={{
            flex: 1, backgroundColor: 'rgba(0,0,0,0.45)',
            justifyContent: 'center', padding: 20,
          }}
        >
          <View style={{ backgroundColor: '#fff', borderRadius: 16, padding: 16, maxHeight: '80%' }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: C.text, marginBottom: 8 }}>
              {textModal?.mode === 'export' ? '复制下方备份文本' : '粘贴备份 JSON 文本'}
            </Text>
            <Text style={[S.hint, { marginBottom: 8 }]}>
              {textModal?.mode === 'export'
                ? '长按输入框 → 全选 → 复制，然后粘贴保存到电脑或备忘录。'
                : '把之前复制保存的备份 JSON 全文粘贴进来，点「校验并恢复」。'}
            </Text>
            <TextInput
              multiline
              value={textModal?.text || ''}
              editable={textModal?.mode === 'import'}
              onChangeText={(t) => setTextModal((prev) => (prev ? { ...prev, text: t } : prev))}
              style={{
                minHeight: 220, maxHeight: 360,
                borderWidth: 1, borderColor: C.line, borderRadius: 10,
                padding: 10, fontSize: 11, color: C.text,
                fontFamily: 'monospace', textAlignVertical: 'top',
                backgroundColor: textModal?.mode === 'export' ? '#f7f8fb' : '#fff',
              }}
            />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <View style={{ flex: 1 }}>
                <Btn label="关闭" onPress={() => setTextModal(null)} />
              </View>
              {textModal?.mode === 'import' && (
                <View style={{ flex: 1 }}>
                  <Btn label="校验并恢复" primary onPress={() => void runRestore(textModal.text)} />
                </View>
              )}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  )
}
