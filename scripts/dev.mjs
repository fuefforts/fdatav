/**
 * 开发编排:同时启动 API 服务(--watch 热重启)与 Vite Dev Server。
 * 不引入 concurrently 之类的依赖,保持依赖树干净。
 */
import { spawn } from 'node:child_process'

const procs = []
const useColor = process.stdout.isTTY
const color = (code, s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s)

function run(name, cmd, args, tint) {
  const child = spawn(cmd, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, FORCE_COLOR: '1' },
    shell: process.platform === 'win32',
  })
  const prefix = color(tint, `[${name}]`)
  const pipe = (stream, isErr) => {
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
  pipe(child.stdout, false)
  pipe(child.stderr, true)
  child.on('exit', (code) => {
    console.log(`${prefix} 进程退出 (${code})`)
    shutdown()
  })
  procs.push(child)
  return child
}

function shutdown() {
  for (const p of procs) {
    if (!p.killed) p.kill('SIGTERM')
  }
  process.exit(0)
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

console.log(color(36, '\n  ⚡ DataV Studio 开发模式\n'))

run('api', process.execPath, ['--watch', 'server/index.js'], 35)
run('web', process.execPath, ['./node_modules/vite/bin/vite.js'], 36)
