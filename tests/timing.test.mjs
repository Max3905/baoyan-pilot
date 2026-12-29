import test from 'node:test'
import assert from 'node:assert/strict'
import { chinaTime, defaultYear, validTime, addDays, findDates, calendar } from '../src/core/dates.ts'
import { exampleProfile, plan, stageIndex, suggestedNotices } from '../src/core/plan.ts'
import { policies } from '../src/data/policies.ts'
import { initialData, parseBackup } from '../src/core/storage.ts'

const now = '2026-12-29T09:15'
const p = exampleProfile(now)

test('Chinese wall time, invalid dates, rollover and leap days', () => {
  assert.equal(chinaTime(new Date('2026-12-31T16:00Z')), '2027-01-01T00:00')
  assert.equal(defaultYear(now), 2028)
  assert.equal(defaultYear('2027-01-01'), 2028)
  assert.equal(defaultYear('2027-09-01'), 2029)
  assert.ok(!validTime('2027-02-29T12:00'))
  assert.ok(!validTime('2027-10-01T24:05'))
  assert.ok(validTime('2028-02-29T22:00'))
  assert.equal(addDays('2028-03-01T10:00', -1), '2028-02-29T10:00')
})

test('date parser handles Chinese, full-width punctuation, omitted year and 24:00', () => {
  const cases = [
    ['２０２７年９月４日１７：３０前', '2027-09-04T17:30', false],
    ['2027年9月4日（周六）下午三时', '2027-09-04T15:00', false],
    ['2027-09-13 16:30', '2027-09-13T16:30', false],
    ['2027年 9 月 3 日 24 点', '2027-09-04T00:00', false],
    ['9月4日13:00', '2027-09-04T13:00', true],
    ['2027年9月4日', '2027-09-04T09:00', true],
  ]
  for (const [text, at, assumed] of cases) {
    const h = findDates(text, 2028)[0]
    assert.equal(h?.at, at, text)
    assert.equal(h.assumed, assumed)
  }
  for (const raw of ['GPA3.50', '2027年2月30日', '10月40日', '2027-13-20', '第 3.4 节'])
    assert.equal(findDates(raw, 2028).length, 0, raw)
  assert.equal(findDates('9月3日', null).length, 0)
  assert.equal(findDates('2027年9月7日和2027年9月8日', null).length, 2)
})

test('stage transitions use the graduation cohort and move local review before summer', () => {
  const s = plan(p, policies)
  assert.equal(s.length, 6)
  assert.equal(s[stageIndex(s, now)].key, 'check')
  assert.equal(s[stageIndex(s, '2027-02-01')].key, 'prepare')
  assert.equal(s[stageIndex(s, '2027-05-20')].key, 'summer')
  assert.equal(s[stageIndex(s, '2027-06-05')].key, 'apply')
  assert.equal(s[stageIndex(s, '2027-11-01')].key, 'confirm')
  assert.equal(plan({ ...p, year: 2027 }, policies)[4].start, '2026-08-01')
  assert.ok(s.every((stage) => stage.tasks.length === 3 && stage.tasks.every((t) => t.steps.length)))
})

test('school-specific reminders require a matching campus, department and year', () => {
  const scau = { ...p, school: '华南农业大学', college: '人工智能与低空技术学院' }
  const reviews = (x, when = now) =>
    suggestedNotices(plan(x, policies), when, x, policies).filter((n) => n.sourceId)
  assert.equal(reviews(scau)[0].at, '2027-06-23T09:00')
  assert.equal(reviews({ ...scau, year: 2029 }).length, 0)
  assert.equal(reviews({ ...scau, college: '农学院' }).length, 0)
  assert.equal(reviews(p).length, 0)
  assert.equal(reviews({ ...p, school: '湖南大学' })[0].sourceId, 'hnu-2028')
  assert.equal(reviews(scau, '2027-07-19T09:00').length, 0)
})

test('calendar escapes content, preserves Chinese text, and excludes past or completed events', () => {
  const n = {
    id: 'abc',
    title: '提交材料,'.repeat(13) + '\r\nEND:VEVENT',
    at: '2027-09-04T15:00',
    note: '工学院;2,3\\4',
  }
  const output = calendar(
    [n, { ...n, id: 'past', at: '2026-01-01T00:00' }, { ...n, id: 'done', done: true }],
    new Date('2026-12-29T00:00Z'),
  )
  assert.equal(output.match(/BEGIN:VEVENT/g).length, 1)
  assert.equal(output.match(/BEGIN:VALARM/g).length, 3)
  assert.match(output, /DTSTART:20270904T070000Z/)
  assert.match(output, /TRIGGER:-P1D/)
  assert.ok(output.split('\r\n').every((line) => Buffer.byteLength(line) <= 75))
  assert.ok(output.replaceAll('\r\n ', '').includes('提交材料\\,'.repeat(13) + '\\nEND:VEVENT'))
  assert.equal(output.split('\r\n').filter((s) => s === 'END:VEVENT').length, 1)
})

test('restore rejects malformed data, drops imported criteria, disables notifications', () => {
  const data = { ...initialData(), profile: p, notifications: true }
  const doc = {
    ...policies.find((x) => x.id === 'hrbust-2027'),
    id: 'local-test',
    importedAt: now,
    url: 'javascript:alert(1)',
  }
  const file = JSON.stringify({ data, version: 1, docs: [doc] })
  const restored = parseBackup(file)
  assert.equal(restored.data.notifications, false)
  assert.equal(restored.docs[0].url, undefined)
  assert.equal(restored.docs[0].passages[0].criteria, undefined)
  assert.throws(() => parseBackup('{}'))
  assert.throws(() => parseBackup(file.replace('local-test', 'official')))
  assert.throws(() => parseBackup(file.replace('2028', '1999')))
})
