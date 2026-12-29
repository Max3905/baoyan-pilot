import { existsSync } from 'node:fs'
import { app } from './app.mjs'

const port = Number(process.env.PORT || 4173)
const key = process.env.DEEPSEEK_API_KEY?.trim()
const model = process.env.DEEPSEEK_MODEL?.trim() || 'deepseek-flash'
if (!existsSync(new URL('../dist/index.html', import.meta.url))) {
  console.error('还没有生成网页，请先执行 pnpm build。')
  process.exit(1)
}
const server = app({ key, model })
server.on('error', (err) => {
  console.error(err.code === 'EADDRINUSE' ? '端口被占用，请在 .env 中更改 PORT。' : '本地服务启动失败。')
  process.exitCode = 1
})
server.listen(port, '127.0.0.1', () => {
  console.log('保研航线   http://127.0.0.1:' + server.address().port + '/')
  console.log(key ? 'DeepSeek 可选解读已启用，发送前会展示片段。' : '本地检索模式，不需要 API 密钥。')
})
