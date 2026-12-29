import test from 'node:test'
import assert from 'node:assert/strict'
import { policies } from '../src/data/policies.ts'
import { answerQuestion, chunkText, explicitScores, matchHome } from '../src/core/search.ts'
import { exampleProfile } from '../src/core/plan.ts'
import { rankPercent } from '../src/core/rank.ts'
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

test('unknown or ambiguous short names cannot fall through to a previous school or the profile', () => {
  const previous = ask('江南大学的截止时间').evidence
  for (const q of [
    '我想去北大保研排名要多少',
    '我想申请清华的推免，专业排名要求是多少',
    '想去电子科大，报名材料是什么？',
    '清华大学和江南大学报名时间？',
    '我是哈理工计算机学院，我有资格吗',
    '湖大报名材料',
    '江大需要什么材料？',
    '哈工大绩点要求呢？',
  ]) {
    const result = ask(q, { previous })
    assert.deepEqual(ids(result), [], q)
    assert.match(result.text, /全称/, q)
  }
  check('我校自动化学院有什么要求', 'hrbust-2027', /3\.0/)
  check('上海交大自动化与感知学院六级要求', 'sjtu-2027', /425/)
  assert.deepEqual(ids(ask('哈理工保研条件', { profile: { ...profile, college: '法学院' } })), [])
})

test('dates, admission cohorts and ambiguous years cannot silently fall back to a historical notice', () => {
  for (const q of [
    '哈理工自动化2028年有什么条件？',
    '研招网2028什么时候开始填报',
    '本校今年能保吗',
    '我2024级能申请吗',
    '哈理工2028年6月截止吗',
    '2027届和2028届各有什么材料要求',
  ]) {
    assert.deepEqual(ids(ask(q)), [], q)
  }
  check('2024级，预计2028届毕业，湖南大学认定时间', 'hnu-2028', /6 月 30 日/)
  check('2027年江南大学预报名时间', 'jiangnan-2027', /月/)
})

test('explicit grade supersedes a different academic phase even before onboarding', () => {
  for (const [question, header] of [
    ['我现在大一，应该做什么？', '大一 · 打好基础'],
    ['本人大三该准备什么', '大三 · 定位目标'],
    ['我今天大三下，怎样规划？', '大三下 · 准备材料'],
    ['现在大三，暑假需要干嘛？', '大三暑假 · 推荐与接收'],
    ['大四下需要做什么？', '大四下 · 确认结果'],
  ]) {
    for (const p of [null, profile]) {
      const answer = ask(question, { profile: p })
      assert.ok(answer.text.startsWith(header), question)
      assert.equal(answer.label, '规划建议')
    }
  }
})

test('rank fractions, assessment scores, incomplete and impossible ranks never borrow the profile rank', () => {
  for (const value of ['18/120', '１８／１２０', ' 18 / 120 ', '15.00%', '15％', '15']) {
    assert.equal(rankPercent(value), 15, value)
  }
  for (const value of ['0/16', '21/20', '0', '-5', '', '1/0', '101', '0.001', '2/3/4', '12e0']) {
    assert.equal(rankPercent(value), undefined, value)
  }
  assert.equal(rankPercent('2001/10000'), 20.01)
  assert.deepEqual(explicitScores('专业排名18/120，综测排名第12名，共78人，六级考了510分'), {
    rank: 15,
    assessment: 15.39,
    cet6: 510,
  })
  assert.match(ask('哈理工专业第20名，共100人可以吗').text, /20%，达到/)
  assert.match(ask('专业排名 21/100 能保研吗').text, /21%，未到/)
  for (const q of [
    '专业第18名能保研吗',
    '我排名第12名，能保研吗？',
    '专业排名48/39够不够',
    '综测排名第15名可以吗',
  ]) {
    assert.match(ask(q).text, /总人数/, q)
  }
  assert.equal(profile.scores.rank, 16)
})

test('concrete requests for documents, reference letters and test thresholds stay on topic', () => {
  assert.match(ask('预推免要准备什么材料').text, /学籍验证报告/)
  check('我想读直博，需要几封推荐信？', 'jiangnan-2027', /两名/)
  check('北京科技大学直博要推荐信吗？', 'ustb-2027', /两份/)
  assert.match(ask('江南大学有没有英语门槛').note, /未明确外语分数线/)
  assert.doesNotMatch(ask('上交大六级至少多少分').note, /未明确外语分数线/)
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
  for (const question of [
    '我绩点90能保研吗？',
    '我的排名前150%，能保研吗？',
    '英语六级850能申请上海交大吗？',
  ]) {
    assert.match(ask(question).text, /核对提问中的成绩/)
  }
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
  assert.deepEqual(ids(ask('哈理工2028届什么时候提交材料？', opts)), ['local-a'])
  const another = { ...local, college: '建筑学院', id: 'local-other' }
  const two = { policies: [...opts.policies, another] }
  assert.deepEqual(ids(ask('哈理工建筑学院什么时候提交材料？', two)), ['local-other'])
  assert.deepEqual(ids(ask('哈理工建筑学院什么时候提交材料？', { ...two, scope: local.id })), [])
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
