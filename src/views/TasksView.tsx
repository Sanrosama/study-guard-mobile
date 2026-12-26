import React, { useState } from 'react'
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { useStore } from '../store'
import { C, S } from '../theme'
import { Btn } from '../components/Btn'
import PageHeader from '../components/PageHeader'

export default function TasksView() {
  const st = useStore()
  const [title, setTitle] = useState('')
  const todo = st.tasks.filter((t) => !t.done)
  const done = st.tasks.filter((t) => t.done)

  const add = () => {
    st.addTask(title)
    setTitle('')
  }

  return (
    <View style={{ flex: 1 }}>
      <PageHeader title="任务" subtitle={`${todo.length} 项进行中`} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 110 }}>
      <View style={S.card}>
        <Text style={S.ctitle}>新任务</Text>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="今天要啃下什么？"
            placeholderTextColor={C.sub}
            onSubmitEditing={add}
            style={{
              flex: 1, fontSize: 15, color: C.text,
              backgroundColor: C.bg, borderRadius: 12,
              borderWidth: 1, borderColor: '#e6e8f0',
              paddingHorizontal: 14, paddingVertical: 10,
            }}
          />
          <View><Btn label="添加" primary onPress={add} /></View>
        </View>
      </View>

      <View style={S.card}>
        <Text style={S.ctitle}>进行中（{todo.length}）</Text>
        {todo.length === 0 && (
          <View style={{ backgroundColor: C.bg, borderRadius: 10, padding: 12 }}>
            <Text style={S.hint}>清单是空的。先写一件最小的事，比什么都强。</Text>
          </View>
        )}
        {todo.map((t) => (
          <TaskRow key={t.id} title={t.title} minutes={t.minutes} done={false}
            onToggle={() => st.toggleTask(t.id)} onRemove={() => st.removeTask(t.id)} />
        ))}
      </View>

      {done.length > 0 && (
        <View style={S.card}>
          <Text style={S.ctitle}>已完成（{done.length}）</Text>
          {done.map((t) => (
            <TaskRow key={t.id} title={t.title} minutes={t.minutes} done={true}
              onToggle={() => st.toggleTask(t.id)} onRemove={() => st.removeTask(t.id)} />
          ))}
        </View>
      )}
      </ScrollView>
    </View>
  )
}

function TaskRow({ title, minutes, done, onToggle, onRemove }: {
  title: string; minutes?: number; done: boolean; onToggle: () => void; onRemove: () => void
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 4, gap: 6 }}>
      <Pressable
        onPress={onToggle}
        hitSlop={8}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
        accessibilityLabel={title}
        style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}
      >
        <View
          style={{
            width: 22, height: 22, borderRadius: 11, borderWidth: 2,
            borderColor: done ? '#4caf7d' : '#b7bcc9',
            backgroundColor: done ? '#4caf7d' : 'transparent',
            alignItems: 'center', justifyContent: 'center',
          }}
        >
          {done ? <Text style={{ color: '#fff', fontSize: 13, fontWeight: '700', lineHeight: 15 }}>✓</Text> : null}
        </View>
      </Pressable>
      <Pressable onPress={onToggle} style={{ flex: 1, paddingVertical: 8 }} accessibilityRole="button">
        <Text
          numberOfLines={2}
          style={{ fontSize: 15, color: done ? C.sub : C.text, textDecorationLine: done ? 'line-through' : 'none' }}
        >
          {title}
        </Text>
      </Pressable>
      {minutes ? (
        <Text style={{ fontSize: 11, color: C.sub, backgroundColor: C.bg, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 3 }}>
          {minutes} 分钟
        </Text>
      ) : null}
      <Pressable
        onPress={onRemove}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={`删除 ${title}`}
        style={({ pressed }) => ({
          paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8,
          backgroundColor: pressed ? '#fdecec' : 'transparent',
        })}
      >
        <Text style={{ fontSize: 13, color: C.danger }}>删</Text>
      </Pressable>
    </View>
  )
}
