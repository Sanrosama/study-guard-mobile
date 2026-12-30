import React, { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  ToastAndroid,
  View,
} from 'react-native'
import Svg, { Path } from 'react-native-svg'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useStore } from '../store'
import { onChatRestored } from '../core/chatSync'
import {
  cancelVoiceInput,
  isVoiceInputSupported,
  pollVoiceState,
  startVoiceInput,
  stopVoiceInput,
} from '../voiceInput'
import {
  buildDailyGreeting,
  chatWithAgent,
  extractMemories,
  parsePlan,
  structurePlan,
  type ChatMsg,
  type PlanItem,
} from '../core/agent'
import { C, S } from '../theme'
import { Avatar } from '../components/Avatar'
import { RichText } from '../components/RichText'
import PageHeader from '../components/PageHeader'
import { Btn } from '../components/Btn'

interface UIMsg extends ChatMsg {
  id: string
  plan?: PlanItem[]
  planImported?: boolean
  error?: boolean
  /** 本地系统提示（例如"已导入 3 项"），居中灰字 */
  notice?: boolean
}

let seq = 0
const nid = () => `m${Date.now()}_${seq++}`

const CHAT_STORAGE_KEY = 'study-guard-mobile-chat-v1'

function localDayStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const clampMin = (n: number) => Math.max(5, Math.min(240, Math.round(n) || 25))
/** 去掉标题尾部的「（30 分钟）」，用于查重 */
const normTitle = (s: string) => s.replace(/[（(]\s*\d+\s*分钟\s*[)）]\s*$/, '').replace(/\s/g, '')

export default function ChatView({ onOpenAiSettings }: { onOpenAiSettings?: () => void }) {
  const st = useStore()
  const [msgs, setMsgs] = useState<UIMsg[]>([])
  const [chatLoaded, setChatLoaded] = useState(false)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  // 语音输入状态：listening（正在收音）→ processing（停止收音等最终结果）→ 填入输入框
  const [voiceState, setVoiceState] = useState<'idle' | 'listening' | 'processing'>('idle')
  const [voicePreview, setVoicePreview] = useState('')
  const [voiceHint, setVoiceHint] = useState('')
  const voiceTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const lastPartialRef = useRef('')
  const processStartRef = useRef(0)
  const [structuring, setStructuring] = useState(false)
  const [draft, setDraft] = useState<PlanItem[] | null>(null)
  const scrollRef = useRef<React.ElementRef<typeof ScrollView> | null>(null)
  const greetChecked = useRef(false)

  const p = st.persona
  const configured = st.settings.aiEnabled && st.settings.aiKey.trim().length > 0
  const hasUserMsg = msgs.some((m) => m.role === 'user')

  // 启动时恢复上次聊天记录（最近 50 条，不恢复系统提示与错误横幅）
  useEffect(() => {
    ;(async () => {
      try {
        const raw = await AsyncStorage.getItem(CHAT_STORAGE_KEY)
        if (raw) {
          const arr = JSON.parse(raw)
          if (Array.isArray(arr)) setMsgs(arr.slice(-50))
        }
      } catch {
        /* 本地缓存损坏就重新开场 */
      }
      setChatLoaded(true)
    })()
  }, [])

  // 全量备份恢复时，立即把界面上的聊天记录切到恢复后的版本（落盘由下面的持久化 effect 负责）
  useEffect(() => onChatRestored((items) => setMsgs(items)), [])

  // 语音输入轮询（与原生守护模块一致走轮询，避开 bridgeless 事件通道坑）
  const voiceDoneHandledRef = useRef(true)

  const appendVoiceText = (text: string) => {
    const t = text.trim()
    if (!t) return
    setInput((prev) => (prev.trim() ? prev.replace(/\s+$/, '') + ' ' : '') + t)
  }

  const finishVoice = (s: { status: string; finalText?: string; partial?: string; error?: string }) => {
    if (voiceDoneHandledRef.current) return
    voiceDoneHandledRef.current = true
    setVoiceState('idle')
    setVoicePreview('')
    if (s.status === 'done') {
      const text = (s.finalText || s.partial || '').trim()
      if (text) {
        appendVoiceText(text)
        setVoiceHint('')
      } else {
        const msg = s.error || '没听清刚才那句话，靠近麦克风再试一次吧'
        setVoiceHint(msg)
        ToastAndroid.show(msg, ToastAndroid.SHORT)
      }
    } else if (s.status === 'error') {
      const msg = s.error || '语音识别出错，建议直接用键盘自带的语音输入'
      setVoiceHint(msg)
      ToastAndroid.show(msg, ToastAndroid.SHORT)
    }
  }

  useEffect(() => {
    if (voiceState === 'idle') return
    let cancelled = false
    const timer = setInterval(async () => {
      const s = await pollVoiceState()
      if (cancelled || !s) return
      if (s.partial) {
        lastPartialRef.current = s.partial
        setVoicePreview(s.partial)
      }
      if (s.status === 'done' || s.status === 'cancelled' || s.status === 'error') {
        finishVoice(s)
      } else if (voiceState === 'processing' && Date.now() - processStartRef.current > 7000) {
        // 部分国产 ROM 的识别器在 stopListening 后不回调 onResults：拿最后一版实时结果兜底，绝不白说
        finishVoice({
          ...s,
          status: lastPartialRef.current ? 'done' : 'error',
          finalText: lastPartialRef.current,
          error: '等待识别结果超时，请再试一次（也可直接用键盘自带语音输入）',
        })
      }
    }, 150)
    return () => { cancelled = true; clearInterval(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voiceState])

  // 离开 App 时释放麦克风
  useEffect(() => () => { void cancelVoiceInput() }, [])

  const toggleVoice = async () => {
    if (!isVoiceInputSupported()) return
    if (voiceState === 'listening') {
      try {
        await stopVoiceInput()
      } catch (e: any) {
        setVoiceHint(String(e?.message || '停止语音识别失败'))
      }
      processStartRef.current = Date.now()
      setVoiceState('processing')
      return
    }
    if (voiceState === 'processing') return
    setVoiceHint('')
    setVoicePreview('')
    lastPartialRef.current = ''
    try {
      const s = await startVoiceInput()
      if (!s) return
      voiceDoneHandledRef.current = false
      setVoicePreview(s.partial || '')
      setVoiceState(s.status === 'processing' ? 'processing' : 'listening')
    } catch (e: any) {
      const msg = String(e?.message || '无法启动语音识别，可改用手机键盘自带的语音输入')
      setVoiceHint(msg)
      ToastAndroid.show(msg, ToastAndroid.LONG)
    }
  }

  const cancelVoice = async () => {
    voiceDoneHandledRef.current = true
    setVoiceState('idle')
    setVoicePreview('')
    setVoiceHint('')
    await cancelVoiceInput()
  }

  // 聊天记录落盘：切后台或重启 App 后对话还在
  useEffect(() => {
    if (!chatLoaded) return
    const keep = msgs.filter((m) => !m.notice && !m.error).slice(-50)
    AsyncStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(keep)).catch(() => {})
  }, [chatLoaded, msgs])

  // 每日第一次打开时以角色口吻发一条「今日开局问候」（本地模板零 token，按天去重）
  useEffect(() => {
    if (!chatLoaded || greetChecked.current) return
    greetChecked.current = true
    const today = localDayStr()
    if (st.settings.lastDailyGreetDate !== today) {
      const last = msgs.length ? msgs[msgs.length - 1] : undefined
      // 十分钟内刚聊过就不硬插问候，避免打断正聊的话题
      const msgAt = (last as any)?.at || 0
      if (!last || Date.now() - msgAt > 10 * 60_000) {
        setMsgs((prev) => [...prev, { id: nid(), role: 'assistant', content: buildDailyGreeting(p) }])
      }
      st.updateSettings({ lastDailyGreetDate: today })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatLoaded])

  const scrollToEnd = () => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80)

  const append = (m: UIMsg) => setMsgs((prev) => [...prev, m])

  const send = async () => {
    const text = input.trim()
    if (!text || busy || !configured) return
    setInput('')
    const userMsg: UIMsg = { id: nid(), role: 'user', content: text }
    setMsgs((m) => [...m, userMsg])
    setBusy(true)
    scrollToEnd()
    try {
      const history: ChatMsg[] = [...msgs, userMsg].map(({ role, content }) => ({ role, content }))
      const reply = await chatWithAgent(st.settings, p, history, st.tasks, st.todayMin, {
        awayTodayCount: st.todayAwayCount,
        streak: st.streak,
      })
      // 兼容旧版 [PLAN] 块：真出现了就拆出来，别把标记露给用户
      const { display, plan } = parsePlan(reply)
      append({
        id: nid(),
        role: 'assistant',
        content: display || '（计划已生成）',
        plan: plan.length ? plan : undefined,
      })
      // 长期记忆「自动记」默认关闭；开启后后台异步提炼新增条目，失败静默忽略
      if (st.settings.memoryAuto) {
        void extractMemories(st.settings, text, display || reply, st.settings.memories || [])
          .then((added) => { if (added.length) st.addMemories(added) })
          .catch(() => {})
      }
    } catch (e: any) {
      const raw = String(e?.message || e)
      const hint =
        raw.includes('abort') || raw.includes('Aborted')
          ? '请求超时（30 秒），检查网络后重试'
          : `调用失败：${raw.slice(0, 120)}`
      append({ id: nid(), role: 'assistant', content: hint, error: true })
    } finally {
      setBusy(false)
      scrollToEnd()
    }
  }

  // ── 把整段对话整理成计划草稿 ──
  const openPlan = async () => {
    if (structuring || busy || !hasUserMsg) return
    setStructuring(true)
    try {
      const history: ChatMsg[] = msgs.map(({ role, content }) => ({ role, content }))
      const { items, error } = await structurePlan(st.settings, history)
      if (!items.length) {
        append({
          id: nid(),
          role: 'assistant',
          notice: true,
          content: error
            ? `整理失败：${error.slice(0, 80)}`
            : '这段对话里还没看到具体安排，先让它排一个？',
        })
        scrollToEnd()
        return
      }
      setDraft(items)
    } finally {
      setStructuring(false)
    }
  }

  const patchDraft = (i: number, patch: Partial<PlanItem>) =>
    setDraft((d) => (d ? d.map((x, j) => (j === i ? { ...x, ...patch } : x)) : d))
  const removeDraft = (i: number) => setDraft((d) => (d ? d.filter((_, j) => j !== i) : d))
  const addDraft = () => setDraft((d) => [...(d || []), { title: '', minutes: 25 }])

  const importDraft = () => {
    const items = (draft || [])
      .map((x) => ({ title: x.title.trim(), minutes: clampMin(x.minutes) }))
      .filter((x) => x.title.length > 0)
    if (!items.length) {
      setDraft(null)
      return
    }
    const existing = new Set(st.tasks.map((t) => normTitle(t.title)))
    let added = 0
    for (const it of items) {
      if (existing.has(normTitle(it.title))) continue
      existing.add(normTitle(it.title))
      st.addTask(it.title, it.minutes)
      added++
    }
    setDraft(null)
    append({
      id: nid(),
      role: 'assistant',
      notice: true,
      content:
        added === items.length
          ? `已把 ${added} 项加进任务清单，去「任务」页看看。`
          : added > 0
            ? `已加入 ${added} 项，${items.length - added} 项清单里已有，跳过了。`
            : '这些任务清单里都已经有了。',
    })
    setTimeout(scrollToEnd, 60)
  }

  const importPlan = (msgId: string, items: PlanItem[]) => {
    for (const it of items) st.addTask(it.title, it.minutes)
    setMsgs((m) => m.map((x) => (x.id === msgId ? { ...x, planImported: true } : x)))
  }

  const totalMin = (draft || []).reduce((s, x) => s + clampMin(x.minutes), 0)

  if (!configured) {
    return (
      <View style={{ flex: 1 }}>
        <PageHeader title="督学" subtitle="AI 对话与计划" right={<Avatar persona={p} size={36} />} />
        <View style={{ flex: 1, padding: 16, justifyContent: 'center' }}>
          <View style={S.card}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: C.text }}>
              还没接上 AI 督学
            </Text>
            <Text style={[S.hint, { lineHeight: 20, marginTop: 8 }]}>
              配一个模型密钥，就能让{p.name}按你的情况排计划、答疑。
              推荐免费的智谱 GLM-4-Flash（open.bigmodel.cn 注册即领，不用绑卡），
              也可以接 DeepSeek、硅基流动或本地 Ollama。密钥只存在这台手机上。
            </Text>
            {!!onOpenAiSettings && (
              <View style={{ marginTop: 16 }}>
                <Btn label="去配置 AI 督学" primary large onPress={onOpenAiSettings} />
              </View>
            )}
          </View>
        </View>
      </View>
    )
  }

  return (
    <View style={{ flex: 1 }}>
      <PageHeader title="督学" subtitle={`${p.name} · AI 对话与计划`} right={<Avatar persona={p} size={36} />} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 8 }}
        onContentSizeChange={scrollToEnd}
      >
        {msgs.map((m) => {
          if (m.notice) {
            return (
              <Text
                key={m.id}
                style={{
                  fontSize: 12,
                  color: m.error ? C.danger : C.sub,
                  textAlign: 'center',
                  marginBottom: 14,
                  paddingHorizontal: 24,
                  lineHeight: 18,
                }}
              >
                {m.content}
              </Text>
            )
          }
          return (
            <View key={m.id} style={{ marginBottom: 14 }}>
              <View
                style={{
                  flexDirection: m.role === 'user' ? 'row-reverse' : 'row',
                  alignItems: 'flex-start',
                  gap: 8,
                }}
              >
                {m.role === 'assistant' && <Avatar persona={p} size={36} />}
                <View
                  style={{
                    maxWidth: '78%',
                    borderRadius: 14,
                    paddingVertical: 10,
                    paddingHorizontal: 13,
                    backgroundColor: m.role === 'user' ? p.color : C.card,
                    borderTopLeftRadius: m.role === 'assistant' ? 4 : 14,
                    borderTopRightRadius: m.role === 'user' ? 4 : 14,
                  }}
                >
                  {m.role === 'assistant' && !m.error ? (
                    <RichText text={m.content} color={C.text} size={15} />
                  ) : (
                    <Text
                      selectable
                      style={{
                        fontSize: 15,
                        lineHeight: 22,
                        color: m.role === 'user' ? '#fff' : m.error ? C.danger : C.text,
                      }}
                    >
                      {m.content}
                    </Text>
                  )}
                </View>
              </View>

              {/* 旧版计划块：AI 真按 [PLAN] 输出时的兼容展示 */}
              {m.plan && (
                <View style={[S.card, { marginTop: 8, marginLeft: 44, marginBottom: 0 }]}>
                  <Text style={S.ctitle}>📋 {p.name} 给你排的计划</Text>
                  {m.plan.map((it, i) => (
                    <View
                      key={i}
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        paddingVertical: 7,
                        borderTopWidth: i ? 1 : 0,
                        borderTopColor: C.line,
                      }}
                    >
                      <Text style={{ fontSize: 14, color: C.text, flex: 1 }}>{it.title}</Text>
                      <Text style={{ fontSize: 13, color: C.sub }}>{it.minutes} 分钟</Text>
                    </View>
                  ))}
                  <Text
                    onPress={() => !m.planImported && importPlan(m.id, m.plan!)}
                    style={[S.btn, { marginTop: 10, backgroundColor: m.planImported ? C.line : p.color }]}
                  >
                    <Text style={[S.btnText, { color: m.planImported ? C.sub : '#fff' }]}>
                      {m.planImported ? '✓ 已加入任务清单' : '一键加入任务清单'}
                    </Text>
                  </Text>
                </View>
              )}
            </View>
          )
        })}

        {(busy || structuring) && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <Avatar persona={p} size={36} />
            <View style={{ backgroundColor: C.card, borderRadius: 14, borderTopLeftRadius: 4, padding: 12 }}>
              <ActivityIndicator color={p.color} />
            </View>
            {structuring && <Text style={{ fontSize: 12, color: C.sub }}>正在把对话整理成任务…</Text>}
          </View>
        )}
      </ScrollView>

      {/* 输入区 */}
      <View style={{ backgroundColor: C.card, borderTopWidth: 1, borderTopColor: C.line }}>
        {hasUserMsg && (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: 12,
              paddingTop: 8,
            }}
          >
            <Text style={{ flex: 1, fontSize: 12, color: C.sub }}>
              聊完了？把上面的安排变成任务
            </Text>
            <Text
              onPress={openPlan}
              style={{
                fontSize: 13,
                fontWeight: '700',
                color: structuring ? C.sub : p.color,
                paddingVertical: 4,
                paddingHorizontal: 8,
              }}
            >
              {structuring ? '整理中…' : '📋 整理成计划'}
            </Text>
          </View>
        )}
        <View style={{ paddingHorizontal: 12, paddingBottom: 10, paddingTop: 4, backgroundColor: C.bg }}>
          {(voiceState !== 'idle' || !!voiceHint) && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6, paddingHorizontal: 4 }}>
              {voiceState !== 'idle' && (
                <View
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: 4,
                    backgroundColor: voiceState === 'listening' ? C.danger : C.accent,
                  }}
                />
              )}
              <Text
                style={{ flex: 1, fontSize: 12, color: voiceState !== 'idle' ? C.text : C.danger }}
                numberOfLines={2}
              >
                {voiceState === 'listening'
                  ? voicePreview
                    ? `听到：${voicePreview}`
                    : '正在听你说，说完点一下右侧麦克风…'
                  : voiceState === 'processing'
                    ? voicePreview
                      ? `识别中：${voicePreview}`
                      : '正在转成文字…'
                    : voiceHint}
              </Text>
              {voiceState !== 'idle' && (
                <Text onPress={cancelVoice} style={{ fontSize: 12, color: C.sub, paddingHorizontal: 6, paddingVertical: 2 }}>
                  取消
                </Text>
              )}
            </View>
          )}
          <View
            style={{
              backgroundColor: C.card,
              borderRadius: 22,
              borderWidth: 1,
              borderColor: voiceState === 'listening' ? '#f2b4b7' : '#e2e5ee',
              paddingHorizontal: 14,
              paddingTop: 8,
              paddingBottom: 6,
            }}
          >
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder={`和${p.name}聊聊，或让它排个计划…`}
              placeholderTextColor={C.sub}
              multiline
              style={{
                fontSize: 15,
                color: C.text,
                paddingVertical: 4,
                minHeight: 30,
                maxHeight: 100,
                textAlignVertical: 'top',
              }}
            />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 10, marginTop: 2 }}>
              {isVoiceInputSupported() && (
                <Pressable
                  onPress={toggleVoice}
                  disabled={busy}
                  accessibilityLabel={voiceState === 'listening' ? '停止语音输入' : '开始语音输入'}
                  style={({ pressed }) => ({
                    width: 32,
                    height: 32,
                    borderRadius: 16,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: voiceState !== 'idle' ? '#fff0f0' : pressed ? '#f2f4f9' : 'transparent',
                    opacity: busy ? 0.45 : 1,
                  })}
                >
                  <Svg
                    width={19}
                    height={19}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke={voiceState !== 'idle' ? C.danger : '#565d72'}
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <Path d="M9 5.5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 10.5a7 7 0 0 0 14 0M12 17.5V21" />
                  </Svg>
                </Pressable>
              )}
              <Pressable
                onPress={send}
                disabled={busy || !input.trim()}
                accessibilityLabel="发送"
                style={({ pressed }) => ({
                  width: 32,
                  height: 32,
                  borderRadius: 16,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: busy || !input.trim() ? '#e5e8f0' : '#202534',
                  opacity: pressed ? 0.85 : 1,
                })}
              >
                <Svg
                  width={16}
                  height={16}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke={busy || !input.trim() ? C.sub : '#ffffff'}
                  strokeWidth={2.4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <Path d="M12 19V5M5 12l7-7 7 7" />
                </Svg>
              </Pressable>
            </View>
          </View>
        </View>
      </View>

      {/* 计划草稿：导入前可以先改标题、改时长、删条目 */}
      <Modal
        visible={draft !== null}
        animationType="slide"
        transparent
        onRequestClose={() => setDraft(null)}
      >
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' }}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View
              style={{
                backgroundColor: C.bg,
                borderTopLeftRadius: 20,
                borderTopRightRadius: 20,
                padding: 16,
                paddingBottom: 24,
                maxHeight: '82%',
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                <Text style={{ flex: 1, fontSize: 17, fontWeight: '700', color: C.text }}>
                  整理出的计划
                </Text>
                <Text onPress={() => setDraft(null)} style={{ fontSize: 14, color: C.sub }}>
                  关闭
                </Text>
              </View>
              <Text style={{ fontSize: 12, color: C.sub, marginBottom: 10 }}>
                共 {(draft || []).filter((x) => x.title.trim()).length} 项 · 合计 {totalMin} 分钟 ·
                导入前可以直接改
              </Text>

              <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 380 }}>
                {(draft || []).map((it, i) => (
                  <View
                    key={i}
                    style={{
                      backgroundColor: C.card,
                      borderRadius: 12,
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      marginBottom: 8,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <Text style={{ fontSize: 12, color: C.sub, width: 16 }}>{i + 1}</Text>
                    <TextInput
                      value={it.title}
                      onChangeText={(v) => patchDraft(i, { title: v })}
                      placeholder="任务标题"
                      placeholderTextColor={C.sub}
                      style={{ flex: 1, fontSize: 14, color: C.text, paddingVertical: 6 }}
                    />
                    <TextInput
                      value={String(it.minutes)}
                      onChangeText={(v) => patchDraft(i, { minutes: parseInt(v.replace(/\D/g, ''), 10) || 0 })}
                      keyboardType="number-pad"
                      style={{
                        width: 44,
                        fontSize: 13,
                        color: C.text,
                        textAlign: 'center',
                        backgroundColor: C.bg,
                        borderRadius: 8,
                        paddingVertical: 4,
                      }}
                    />
                    <Text style={{ fontSize: 12, color: C.sub }}>分</Text>
                    <Text
                      onPress={() => removeDraft(i)}
                      style={{ fontSize: 15, color: C.sub, paddingHorizontal: 4 }}
                    >
                      ✕
                    </Text>
                  </View>
                ))}

                <Text
                  onPress={addDraft}
                  style={{ fontSize: 13, color: p.color, fontWeight: '600', paddingVertical: 8 }}
                >
                  ＋ 再加一项
                </Text>
              </ScrollView>

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                <Text onPress={() => setDraft(null)} style={[S.btn, { flex: 1, backgroundColor: C.line }]}>
                  <Text style={[S.btnText, { color: C.sub }]}>取消</Text>
                </Text>
                <Text onPress={importDraft} style={[S.btn, { flex: 2, backgroundColor: p.color }]}>
                  <Text style={[S.btnText, { color: '#fff' }]}>
                    导入 {(draft || []).filter((x) => x.title.trim()).length} 项任务
                  </Text>
                </Text>
              </View>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
      </KeyboardAvoidingView>
    </View>
  )
}
