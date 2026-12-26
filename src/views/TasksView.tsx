import React, { useState } from 'react'
import { ScrollView, Text, TextInput, View } from 'react-native'
import { useStore } from '../../store'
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
              paddingHorizontal: 14, paddingVertical: 10,
            }}
          />
          <View><Btn label="添加" primary onPress={add} /></View>
        </View>
      </View>

      <View style={S.card}>
        <Text style={S.ctitle}>进行中（{todo.length}）</Text>
        {todo.length === 0 && <Text style={S.hint}>都清空了？干得漂亮。</Text>}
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
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, gap: 10 }}>
      <Text onPress={onToggle} style={{ fontSize: 22, color: done ? '#4caf7d' : C.sub }}>
        {done ? '●' : '○'}
      </Text>
      <Text
        onPress={onToggle}
        numberOfLines={2}
        style={{ flex: 1, fontSize: 15, color: done ? C.sub : C.text, textDecorationLine: done ? 'line-through' : 'none' }}
      >
        {title}
      </Text>
      {minutes ? (
        <Text style={{ fontSize: 11, color: C.sub, backgroundColor: C.bg, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 3 }}>
          {minutes} 分钟
        </Text>
      ) : null}
      <Text onPress={onRemove} style={{ fontSize: 13, color: C.danger, paddingHorizontal: 6 }}>删</Text>
    </View>
  )
}
