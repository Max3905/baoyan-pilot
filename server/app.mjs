import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { explain, validRequest } from './explain.mjs'

const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const types = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.bcmap': 'application/octet-stream',
  '.pfb': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
}

/** @param {{key?: string, model?: string, request?: typeof fetch, root?: string}} [options] */
export function app({ key = '', model = 'deepseek-flash', request, root = dist } = {}) {
  const recent = []
  return createServer(async (req, res) => {
    const port = req.socket.localPort
    const host = req.headers.host
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    )
    const respond = (code, data = {}) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(data))
    }
    if (!['localhost:' + port, '127.0.0.1:' + port].includes(host)) return respond(403)
    const path = req.url.split('?')[0]
    if (path === '/api/explain') {
      if (!key) return respond(503)
      if (req.method !== 'POST') return respond(405)
      if (req.headers.origin !== 'http://' + host) return respond(403)
      if (req.headers['content-type']?.split(';')[0] !== 'application/json') return respond(415)
      if (+req.headers['content-length'] > 24_576) return respond(413)
      let payload
      try {
        const chunks = []
        let size = 0
        for await (const chunk of req) {
          size += chunk.length
          if (size > 24_576) return respond(413)
          chunks.push(chunk)
        }
        payload = JSON.parse(Buffer.concat(chunks).toString('utf-8'))
        if (!validRequest(payload)) return respond(400)
      } catch {
        return respond(400)
      }
      while (recent.length && recent[0] <= Date.now() - 60_000) recent.shift()
      if (recent.length >= 8) return respond(429)
      recent.push(Date.now())
      try {
        return respond(200, await explain(payload, key, model, request))
      } catch {
        return respond(502)
      }
    }
    if (!['GET', 'HEAD'].includes(req.method)) return respond(405)
    if (!/^\/(?:[\w-]+\/)*[\w.-]*$/.test(path) || path.includes('..')) return respond(404)
    const file = resolve(root, path === '/' ? 'index.html' : path.slice(1))
    const type = types[extname(file)]
    if (!type || !file.startsWith(resolve(root) + sep)) return respond(404)
    try {
      let content = await readFile(file)
      if (key && extname(file) === '.html') {
        content = content
          .toString('utf8')
          .replace('name="deepseek-enabled" content="off"', 'name="deepseek-enabled" content="on"')
      }
      res.writeHead(200, { 'Content-Type': type })
      res.end(req.method === 'HEAD' ? undefined : content)
    } catch {
      respond(404)
    }
  })
}
