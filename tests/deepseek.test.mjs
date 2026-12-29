import test from 'node:test'
import assert from 'node:assert/strict'
import { explain, validRequest, validatedAnswer } from '../server/explain.mjs'

const sources = ['示例大学。2028 届申请者于 2027 年 6 月 20 日前提交成绩单。']
const payload = { question: '要交哪些材料？', sources }
test('optional DeepSeek sends only the question and listed evidence to the documented endpoint', async () => {
  const reply = await explain(
    { ...payload, profile: '不应发送', token: '本机内容' },
    'fixture-only',
    'deepseek-flash',
    async (url, opts) => {
      assert.equal(url, 'https://api.deepseek.com/chat/completions')
      assert.equal(opts.headers.Authorization, 'Bearer fixture-only')
      const body = JSON.parse(opts.body)
      assert.equal(body.model, 'deepseek-flash')
      assert.equal(body.response_format.type, 'json_object')
      assert.ok(!opts.body.includes('不应发送') && !opts.body.includes('本机内容'))
      assert.equal(body.messages.length, 2)
      const requested = JSON.parse(body.messages[1].content)
      assert.deepEqual(requested.sources, [{ id: 1, text: sources[0] }])
      assert.equal(requested.question, payload.question)
      return Response.json({
        choices: [{ message: { content: JSON.stringify({ text: '需要提交成绩单。', sources: [1] }) } }],
      })
    },
  )
  assert.match(reply.text, /依据片段 1/)
})

test('empty, malformed, unrelated or unsupported model answers leave the local result intact', async () => {
  const bad = [
    '',
    'bad',
    '  ',
    '{}',
    '{"text":"9 月 19 日截止。","sources":[1]}',
    '{"text":"录取。","sources":[2]}',
    '{"text":"保证录取","sources":[1]}',
    '{"text":"https://example.org","sources":[1]}',
  ]
  for (const s of bad) assert.throws(() => validatedAnswer(s, sources), s)
  const params = [payload, 'fixture-only', 'deepseek-flash']
  await assert.rejects(explain(...params, async () => new Response('', { status: 429 })))
  await assert.rejects(explain(...params, async () => Response.json({ choices: [] })))
  await assert.rejects(
    explain(...params, async () => {
      throw new Error('Offline')
    }),
  )
})

test('model gateway limits the amount of text sent to the provider', () => {
  assert.ok(validRequest(payload))
  for (const value of [
    null,
    {},
    { ...payload, question: ' ' },
    { ...payload, question: '问'.repeat(401) },
    { ...payload, sources: [] },
    { ...payload, sources: [null] },
    { ...payload, sources: ['字'.repeat(1001)] },
    { ...payload, sources: Array(5).fill('字') },
  ])
    assert.ok(!validRequest(value))
})
