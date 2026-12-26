import type { Persona, Scene } from './types'

// 台词引擎：按场景从人设台词库里随机抽一条，并把 {min} {task} {n} {goal} {done} 占位符填上
export function pickLine(
  persona: Persona,
  scene: Scene,
  vars: { min?: number; task?: string; n?: number; goal?: number; done?: number; away?: string } = {}
): string {
  const bank = persona.lines[scene]
  if (!bank || bank.length === 0) return persona.catchphrase
  let line = bank[Math.floor(Math.random() * bank.length)]
  line = line
    .replace(/\{min\}/g, String(vars.min ?? ''))
    .replace(/\{task\}/g, vars.task ?? '任务')
    .replace(/\{n\}/g, String(vars.n ?? ''))
    .replace(/\{goal\}/g, String(vars.goal ?? ''))
    .replace(/\{done\}/g, String(vars.done ?? ''))
    .replace(/\{away\}/g, vars.away ?? '一会儿')
  // 30% 概率把口头禅缀在后面，增加角色辨识度
  if (persona.catchphrase && Math.random() < 0.3 && !line.includes(persona.catchphrase)) {
    line = `${line} ${persona.catchphrase}`
  }
  return line
}
