// dsh-attention-card —— 宿主半边（Node）。
//
// 1) 本地 HTTP 桥（127.0.0.1:47823）：浏览器半边把待处理项推过来，独立置顶小窗读它；
//    小窗上的点击回传成答复，浏览器半边再把它交给对应的 pending 交互。
// 2) 在宿主进程里起一个 WPF 小窗（overlay.ps1）：它 Topmost=true，永远压在其他应用上面，
//    有审批/提问时出现，没有时隐藏。宿主进程是普通权限，能够创建置顶窗口。
import { createServer } from 'node:http'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import os from 'node:os'
import fs from 'node:fs'

export const name = 'dsh-attention-card'

export const inject = []

const HOST = '127.0.0.1'
const PORT = 47823
const SCRIPT = fileURLToPath(new URL('./overlay.ps1', import.meta.url))
const POWERSHELL = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
const HOSTLOG = path.join(os.tmpdir(), 'dsh-attention-card-host.log')

function hostLog(text) {
  try { fs.appendFileSync(HOSTLOG, new Date().toISOString() + ' ' + text + '\n') } catch { /* noop */ }
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'cache-control': 'no-store',
}

function sendJson(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...CORS })
  res.end(body)
}

function readBody(req) {
  return new Promise((resolve) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > 1024 * 1024) { resolve(null); req.destroy(); return }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null')) } catch { resolve(null) }
    })
    req.on('error', () => resolve(null))
  })
}

export function apply(ctx) {
  hostLog('apply; TEMP=' + JSON.stringify(process.env.TEMP) + ' cwd=' + process.cwd())
  /** @type {{ items: unknown[], seq: number }} */
  let state = { items: [], seq: 0 }
  /** @type {{ scheme?: string } | null } */
  let theme = null
  /** @type {Array<{seq:number, key:string, kind?:string, outcome?:string, answers?:unknown[]}>} */
  const answers = []
  let answerSeq = 0
  const waiting = new Set()

  const server = createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1')
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS)
      res.end()
      return
    }
    try {
      if (req.method === 'GET' && url.pathname === '/state') {
        sendJson(res, 200, { ...state, theme })
        return
      }
      if (req.method === 'POST' && url.pathname === '/state') {
        const body = await readBody(req)
        const items = Array.isArray(body) ? body : []
        state = { items, seq: state.seq + 1 }
        sendJson(res, 200, { ok: true, seq: state.seq })
        return
      }
      if (req.method === 'POST' && url.pathname === '/theme') {
        const body = await readBody(req)
        theme = body && typeof body === 'object' ? body : null
        sendJson(res, 200, { ok: true })
        return
      }
      if (req.method === 'GET' && url.pathname === '/answers') {
        const since = Number(url.searchParams.get('since') || 0) || 0
        const respond = () => {
          waiting.delete(respond)
          sendJson(res, 200, { seq: answerSeq, answers: answers.filter(answer => answer.seq > since) })
        }
        if (url.searchParams.get('wait') === '1' && since === answerSeq && waiting.size < 32) {
          waiting.add(respond)
          const timeout = setTimeout(respond, 15000)
          res.once('close', () => {
            clearTimeout(timeout)
            waiting.delete(respond)
          })
        } else {
          respond()
        }
        return
      }
      if (req.method === 'POST' && url.pathname === '/answer') {
        const body = await readBody(req)
        if (!body || typeof body !== 'object' || typeof body.key !== 'string') {
          sendJson(res, 400, { ok: false })
          return
        }
        answerSeq += 1
        answers.push({ ...body, seq: answerSeq })
        if (answers.length > 100) answers.splice(0, answers.length - 100)
        for (const respond of waiting) respond()
        sendJson(res, 200, { ok: true })
        return
      }
      sendJson(res, 404, { ok: false })
    } catch (error) {
      try { sendJson(res, 500, { ok: false, error: String(error && error.message || error) }) } catch { /* noop */ }
    }
  })

  server.on('error', (error) => {
    console.error('[dsh-attention-card] bridge server error:', error && error.message || error)
  })
  server.listen(PORT, HOST)

  let disposed = false
  let child = null
  let restartTimer = null
  let restarts = 0

  function startHelper() {
    if (disposed || child) return
    if (restarts > 20) return
    restarts += 1
    try {
      hostLog('spawn helper #' + restarts + ' TEMP=' + JSON.stringify(process.env.TEMP) + ' cwd=' + path.dirname(SCRIPT))
      child = execFile(
        POWERSHELL,
        // 用 cwd + 纯 ASCII 的相对文件名：Windows PowerShell 5.1 对 -File 里的中文绝对路径会报“找不到文件”。
        ['-NoProfile', '-STA', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', 'overlay.ps1', '-Port', String(PORT)],
        { cwd: path.dirname(SCRIPT), windowsHide: true, timeout: 0, maxBuffer: 1024 * 1024 },
        (error, _stdout, stderr) => {
          hostLog('helper callback error=' + (error ? (error.code + ' ' + error.message) : 'none') + ' stderr=' + JSON.stringify(String(stderr || '').slice(-800)))
        },
      )
      child.on('error', (error) => { hostLog('helper error ' + (error && error.message)); if (child) { try { child.kill() } catch { /* noop */ } } })
      child.on('exit', (code, signal) => {
        hostLog('helper exit code=' + code + ' signal=' + signal)
        child = null
        if (!disposed) {
          // 小窗意外退出：几秒后重新拉起（有限次）。
          restartTimer = setTimeout(startHelper, 3000)
          if (restartTimer.unref) restartTimer.unref()
        }
      })
    } catch (error) {
      console.error('[dsh-attention-card] cannot start helper:', error && error.message || error)
    }
  }

  ctx.effect(() => {
    startHelper()
    return () => {
      disposed = true
      for (const respond of waiting) respond()
      if (restartTimer) clearTimeout(restartTimer)
      if (child) {
        try { child.kill() } catch { /* noop */ }
        child = null
      }
      try { server.close() } catch { /* noop */ }
    }
  }, 'dsh-attention-card: top window bridge and helper')
}
