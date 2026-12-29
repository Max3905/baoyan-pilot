import { test, expect } from '@playwright/test'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
// The production server runs as plain JavaScript without a compiler.
import { app } from '../server/app.mjs'

test('local opt-in preview sends only selected evidence and never reveals the server key', async ({
  page,
}) => {
  const calls: string[] = []
  const secret = 'fixture-server-value'
  const server = app({
    key: secret,
    request: async (_url, req) => {
      calls.push(String(req?.body))
      return Response.json({
        choices: [{ message: { content: JSON.stringify({ text: '先准备盖章的成绩单。', sources: [1] }) } }],
      })
    },
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
  try {
    await page.goto(base)
    await page.getByText('江南大学要交哪些材料？').click()
    await expect(page.getByText('请 DeepSeek 解读')).toBeVisible()
    await page.getByText('请 DeepSeek 解读').click()
    await expect(page.getByRole('dialog')).toContainText('片段 1')
    expect(calls).toEqual([])
    await page.getByText('确认发送').click()
    await expect(page.locator('.ai-text')).toContainText('先准备盖章的成绩单')
    expect(calls).toHaveLength(1)
    expect(calls[0]).not.toContain(secret)
    expect(await page.content()).not.toContain(secret)
    const opts = {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://example.invalid' },
    }
    expect((await fetch(base + '/api/explain', opts)).status).toBe(403)
    expect((await fetch(base + '/.env')).status).toBe(404)
    expect(
      (
        await fetch(base + '/api/explain', {
          ...opts,
          headers: { ...opts.headers, origin: base },
          body: '{}',
        })
      ).status,
    ).toBe(400)
    expect(calls).toHaveLength(1)
  } finally {
    server.close()
    server.closeAllConnections()
  }
})
