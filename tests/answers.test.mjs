import test from 'node:test'
import assert from 'node:assert/strict'
import { policies } from '../src/data/policies.ts'
import { answerQuestion, chunkText, explicitScores, matchHome } from '../src/core/search.ts'
import { exampleProfile } from '../src/core/plan.ts'
import { dateHints, fromText, safeLink, suggestMeta } from '../src/core/importer.ts'

const now = '2026-12-29T09:15'
const profile = exampleProfile(now)
const ask = (question, opts = {}) => answerQuestion({ question, profile, policies, now, ...opts })
const ids = (answer) => [...new Set(answer.evidence.map((e) => e.policy.id))]
const check = (text, id, pattern) => {
  const a = ask(text)
  assert.deepEqual(ids(a), [id], text)
  assert.match(a.text, pattern, text)
  return a
}

test('every built-in summary has a unique id, an official source and a section reference', () => {
  assert.equal(new Set(policies.map((p) => p.id)).size, policies.length)
  for (const p of policies) {
    assert.ok(new URL(p.url).hostname.endsWith('.edu.cn') || new URL(p.url).hostname === 'yz.chsi.com.cn')
    assert.ok(p.passages.length && !p.importedAt)
    for (const paragraph of p.passages) {
      assert.ok(paragraph.section && paragraph.text && paragraph.tags.length)
      if (paragraph.criteria)
        for (const target of Object.values(paragraph.criteria))
          assert.ok(paragraph.text.includes(String(target)))
    }
    if (p.review) assert.ok(p.passages[p.review.index].text)
  }
})

test('home selection and destination admissions do not substitute for each other', () => {
  check('我院的推免申请条件是什么？', 'hrbust-2027', /3\.0/)
  check('江南大学要交哪些材料？', 'jiangnan-2027', /学籍验证报告/)
  check('上海交大六级没过可以用雅思吗？', 'sjtu-2027', /6\.0/)
  check('上交材料的流程？', 'hrbust-2027', /申请表/)
  assert.deepEqual(ids(ask('哈理工预报名时间')), [])
  assert.deepEqual(ids(ask('江南大学的校内推荐资格')), [])
})

test('unknown schools, unknown departments, and unrelated topics give no invented rules', () => {
  for (const q of [
    '清华大学的保研要求',
    '浙江大学报名材料',
    '上海交通大学机械学院的排名要求',
    '今天食堂供应什么菜？',
    '有没有校园停车优惠？',
  ]) {
    assert.deepEqual(ids(ask(q)), [], q)
  }
  assert.deepEqual(ids(ask('我校保研要求', { profile: { ...profile, college: '建筑学院' } })), [])
  assert.deepEqual(ids(ask('哈理工保研条件', { scope: 'sjtu-2027' })), [])
})

test('year filters never backfill an explicitly requested cohort', () => {
  assert.deepEqual(ids(ask('哈理工2028届保研要求')), [])
  assert.deepEqual(ids(ask('本届我院的绩点要求')), [])
  assert.deepEqual(ids(ask('研招网2028届填报时间')), [])
  assert.match(ask('我校绩点要求').note, /届别与档案不同/)
  assert.match(ask('2027届研招网时间').note, /已过/)
  check('2027届研招网填报日期', 'chsi-2027', /10 月 18 日/)
})

test('2028 schedule changes cite examples and preserve college-specific conditions', () => {
  const shift = ask('2028 届推免时间提前了吗？', { profile: null })
  assert.equal(shift.evidence.length, 3)
  assert.match(shift.note, /不能.*全国统一/)
  check('华南农业大学人工智能与低空技术学院2028届英语成绩能补吗？', 'scau-2028', /来不及/)
  check('湖南大学2028届竞赛成果认定时间', 'hnu-2028', /6 月 30 日/)
  check('长沙理工大学2028届推免安排时间', 'csust-2028', /预告/)
  check('海南大学保研英语要求', 'hainanu-2028', /托福/)
})

test('scores compare each metric separately with boundary values', () => {
  const a = ask('哈理工绩点3.0、专业排名前20%能保研吗？')
  assert.equal(a.text.match(/达到该项参考线/g).length, 2)
  const b = ask('哈理工绩点2.9、专业前15%能保研吗？')
  assert.match(b.text, /2.9，未到/)
  assert.match(b.text, /15%，达到/)
  assert.match(b.note, /不能确定/)
  assert.equal(profile.scores.gpa, 3.4)
  assert.deepEqual(explicitScores('综测排名前40%，专业排名前21%，GPA 3.5，四级480，六级431'), {
    rank: 21,
    assessment: 40,
    gpa: 3.5,
    cet4: 480,
    cet6: 431,
  })
  assert.deepEqual(explicitScores('绩点是90，排名前150%，英语四级850'), {})
  assert.match(ask('华北电力大学（保定）四级要求').text, /尚未填写/)
})

test('single-campus conflict is visible with both sections', () => {
  const a = check('北方工业大学什么时候交材料？', 'ncut-2027', /16:30/)
  assert.match(a.text, /17 时/)
  assert.match(a.note, /冲突/)
})

test('the previous question scopes a follow-up but not a different named college', () => {
  const a = ask('江南大学的申请材料清单')
  assert.deepEqual(ids(ask('那什么时候截止呢？', { previous: a.evidence })), ['jiangnan-2027'])
  assert.deepEqual(ids(ask('上海交大的六级要求？', { previous: a.evidence })), ['sjtu-2027'])
  assert.deepEqual(ids(ask('我校能补考吗？', { previous: a.evidence })), ['hrbust-2027'])
})

test('planning advice and national information are distinguished', () => {
  for (const q of ['如何保研？', '怎么保研？', '推免和预推免有什么区别？', '什么是保研？']) {
    assert.equal(ask(q, { profile: null }).label, '流程说明')
  }
  assert.equal(ask('我现在该做什么？').label, '规划建议')
  assert.equal(ask('我现在该做什么？', { profile: null }).action, 'profile')
  assert.match(ask('可以同时确认几个待录取？').text, /最多接受一份/)
})

test('a user document supports institution inference, source trace and priority over old year', () => {
  const p = fromText('示例大学控制学院2028届推免工作细则。请于2027年9月4日下午三时前向教学办提交材料。')
  const meta = suggestMeta('推免细则', p, null, policies)
  assert.equal(meta.school, '示例大学')
  assert.equal(meta.college, '控制学院')
  assert.equal(meta.year, 2028)
  assert.equal(dateHints(p, meta.year)[0].at, '2027-09-04T15:00')
  const local = {
    ...meta,
    school: profile.school,
    college: profile.college,
    id: 'local-a',
    passages: p,
    importedAt: now,
  }
  const opts = { policies: [...policies, local] }
  const a = ask('我校什么时候提交材料？', opts)
  assert.deepEqual(ids(a), ['local-a'])
  assert.match(a.evidence[0].section, /第 1 段/)
  assert.match(a.note, /本机/)
  assert.deepEqual(ids(ask('哈理工2027届成绩要求', opts)), ['hrbust-2027'])
  assert.equal(matchHome({ ...local, college: '全校' }, profile), true)
})

test('untrusted links, blank scans, oversized documents and large paragraphs', () => {
  for (const x of [
    'javascript:alert(1)',
    'file:///x',
    'data:text/html,hello',
    'https://login:pass@example.org',
  ])
    assert.equal(safeLink(x), undefined)
  assert.equal(safeLink('https://example.org'), 'https://example.org/')
  assert.throws(() => fromText('   \n'))
  assert.throws(() => fromText('中'.repeat(300001)))
  assert.ok(chunkText('正'.repeat(1500) + '提交确认回执。', '第 2 页').some((s) => s.text.includes('回执')))
})
