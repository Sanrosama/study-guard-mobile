// 直接调用 android/ 下的 Gradle，绕过 expo run:android 的 prebuild 模板同步，
// 避免覆盖手写的原生守护模块、权限声明与 Manifest 配置。
// 用法：node scripts/build-android.mjs assembleRelease | installDebug
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const androidDir = path.join(root, 'android')
const tasks = process.argv.slice(2)

if (tasks.length === 0) {
  console.error('用法: node scripts/build-android.mjs <gradle任务> [参数...]，例如 assembleRelease 或 installDebug')
  process.exit(1)
}

const isWin = process.platform === 'win32'
const child = spawn(isWin ? 'gradlew.bat' : './gradlew', tasks, {
  cwd: androidDir,
  stdio: 'inherit',
  shell: isWin,
})

child.on('error', (err) => {
  console.error('启动 Gradle 失败：', err.message)
  process.exit(1)
})

child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal)
  else process.exit(code ?? 1)
})
