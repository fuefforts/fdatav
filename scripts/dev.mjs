/**
 * 开发编排:同时拉起 API 服务与 Vite Dev Server。
 * 不引入 concurrently 之类的依赖,保持依赖树干净。
 *
 * API 会被守护:进程崩了 1.5 秒后自动拉起(60 秒内最多 10 次),
 * 这样前端不会因为 API 挂掉整页报「请求失败 (500)」;
 * 改了 server/ 下的文件也会自动重启 API(node 自带的 --watch 在崩溃后会停住等文件变化,不够用)。
 */
import { spawn } from 'node:child_process'
import { watch } from 'node:fs'

const useColor = process.stdout.isTTY
const color = (code, s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s)

let shuttingDown = false
const procs = []
const crashes = []

function pipe(name, child, tint) {
  const prefix = color(tint, `[${name}]`)
  const attach = (stream, isErr) => {
    let buf = ''
    stream.setEncoding('utf8')
    stream.on('data', (chunk) => {
      buf += chunk
      const lines = buf.split('\n')
      buf = lines.pop() || ''
      for (const line of lines) {
        if (line.trim()) console.log(`${prefix} ${isErr ? color(31, line) : line}`)
      }
    })
  }
  attach(child.stdout, false)
  attach(child.stderr, true)
  return prefix
}

function spawnProcess(name, cmd, args, tint) {
  const child = spawn(cmd, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, FORCE_COLOR: '1' },
    shell: process.platform === 'win32',
  })
  const prefix = pipe(name, child, tint)
  procs.push(child)
  return { child, prefix }
}

/* ------------------------------------------------------------------ *
 * API:崩溃自动重启
 * ------------------------------------------------------------------ */

let apiChild = null
let apiSpawnedAt = 0

function startApi() {
  const { child, prefix } = spawnProcess('api', process.execPath, ['server/index.js'], 35)
  apiChild = child
  apiSpawnedAt = Date.now()
  child.on('exit', (code) => {
    procs.splice(procs.indexOf(child), 1)
    if (shuttingDown || apiChild !== child) return
    apiChild = null
    // 起来不到 3 秒就退出的，算一次崩溃；稳定跑过 3 秒的重新计数
    if (Date.now() - apiSpawnedAt > 3000) crashes.length = 0
    crashes.push(Date.now())
    const recent = crashes.filter((t) => Date.now() - t < 60_000)
    if (recent.length > 10) {
      console.log(`${prefix} 连续崩溃超过 10 次，停止自动重启（检查 MySQL / 端口 3377）`)
      shutdown()
      return
    }
    console.log(`${prefix} 进程退出 (${code})，1.5 秒后自动重启…`)
    setTimeout(() => {
      if (!shuttingDown) startApi()
    }, 1500)
  })
}

function restartApi(reason) {
  if (!apiChild || shuttingDown) return
  console.log(color(35, `[api] ${reason}，重启中…`))
  apiChild.kill('SIGTERM')
}

/* ------------------------------------------------------------------ *
 * Web:Vite Dev Server
 * ------------------------------------------------------------------ */

function startWeb() {
  const { child, prefix } = spawnProcess('web', process.execPath, ['./node_modules/vite/bin/vite.js'], 36)
  child.on('exit', (code) => {
    procs.splice(procs.indexOf(child), 1)
    if (shuttingDown) return
    console.log(`${prefix} 进程退出 (${code})`)
    shutdown()
  })
}

function shutdown() {
  shuttingDown = true
  for (const p of procs) {
    if (!p.killed) p.kill('SIGTERM')
  }
  setTimeout(() => process.exit(0), 300)
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

console.log(color(36, '\n  ⚡ DataV Studio 开发模式\n'))

startApi()
startWeb()

// server/ 改动 → 重启 API
let watchTimer = null
watch('server', { recursive: true }, () => {
  clearTimeout(watchTimer)
  watchTimer = setTimeout(() => restartApi('server/ 有改动'), 150)
})
