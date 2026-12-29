import { kindLabels, metricLabels } from './types.ts'
import type { Answer, Evidence, Metric, Policy, Profile, Topic } from './types.ts'
import { plan, stageIndex } from './plan.ts'

const interests: Record<Topic, RegExp> = {
  时间: /时间|日期|什么时候|哪天|何时|几号|几点|截止|最晚|来得及|哪一?天|多久|几月|日程|期限|延期|提前|截至|ddl/,
  成绩: /排名|前百分|前\d+|名次|绩点|学分|成绩要求|挂科|补考|缓考|重修|综测|gpa|分数线|均分|学业|专业第/,
  英语: /外语|英语|四级|六级|四六级|雅思|托福|cet|toefl|ielts|语言/,
  名额: /名额|招生计划|多少个|几个名额|招多少|多少人|指标|招生人数/,
  加分: /加分|竞赛|科研|论文|奖励|专利|比赛|获奖|项目分|综合成绩|赋分|怎么算分/,
  录取: /待录取|拟录取|录取通知|确认几个|能接受几|能同时接受|确认后|取消录取|反悔/,
  复试: /复试|笔试|面试|考核|线下|线上|入围/,
  材料: /材料|提交什么|交什么|交哪些|准备什么|证明|证书|文档|文件格式|扫描件|盖章|推荐信|简历|申请表|清单|pdf|附件|上传|发到哪|递交|报送/,
  专业: /专业代码|方向|跨专业|跨考|哪些专业|什么专业|控制工程|人工智能|电气工程|学硕|专硕|招生专业/,
  资格: /资格|条件|要求|门槛|限制|标准|符合|竞争力|能保|能不能|有机会|差什么|能否|可以.*吗|要多少|保研条件|有希望|能申请/,
  流程: /步骤|流程|怎么报|如何报|哪里报|怎样报|网站|入口|途径|怎么申请|填报|志愿|预报名|预推免|报名方式|区别|怎么保研|是什么|办理/,
}

const clean = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
const mentions = (text: string, p: Policy) => {
  if (p.school && text.includes(clean(p.school))) return true
  // A short alias can be a verb ("上交材料") or part of a different school ("浙江大学").
  const terms = text.replace(/上交(?=材料|文件|证明|申请|成绩|表格)/g, '递交')
  return (
    p.aliases?.some(
      (name) =>
        name && terms.includes(clean(name)) && !(name.endsWith('大') && terms.includes(clean(name) + '学')),
    ) || false
  )
}
const uniq = <T>(items: T[]) => [...new Set(items)]

export function topicsOf(text: string): Topic[] {
  const q = clean(text)
  return (Object.keys(interests) as Topic[]).filter((t) => interests[t].test(q))
}

export function chunkText(text: string, section: string) {
  const chunks: { text: string; section: string }[] = []
  const parts = text.split(/(?<=[。！？；])|[\n\r]+/u)
  let buffer = ''
  const flush = () => {
    if (buffer) chunks.push({ text: buffer, section: section + ' · 第 ' + (chunks.length + 1) + ' 段' })
    buffer = ''
  }
  for (const part of parts) {
    const str = part.trim()
    if (!str) continue
    if (buffer.length + str.length > 210) flush()
    let i = 0
    for (; i + 340 < str.length; i += 280) {
      buffer = str.slice(i, i + 300)
      flush()
    }
    buffer += (buffer && !/[。；]$/.test(buffer) ? ' ' : '') + str.slice(i)
  }
  flush()
  return chunks
}

function grams(text: string) {
  const words = clean(text).replace(
    /请问|请帮我|我想知道|能不能|怎么样|怎么办|我的|学校|这个|是什么|有哪些|什么|需要|申请|保研|推免|一下|多少|怎么|可以|一个|[?？。，!！、]/g,
    ' ',
  )
  const result = new Set<string>()
  for (const part of words.split(/\s+/)) {
    for (let i = 0; i < part.length - 1; i++) result.add(part.slice(i, i + 2))
  }
  return result
}

export function scoreComparison(item: Evidence, profile: Profile | null) {
  if (!profile || !item.criteria) return []
  const p = item.policy
  if (p.kind === 'home' && (p.school !== profile.school || p.college !== profile.college)) return []
  return Object.entries(item.criteria).map(([key, max]) => {
    const metric = key as Metric
    const value = profile.scores[metric]
    const rank = key === 'rank' || key === 'assessment'
    if (value == null) return metricLabels[metric].replace('排名前', '排名') + '尚未填写'
    const meets = rank ? value <= max : value >= max
    return (
      metricLabels[metric] +
      ' ' +
      value +
      (rank ? '%' : '') +
      (meets ? '，达到该项参考线' : '，未到该项参考线')
    )
  })
}

export function policyTitle(p: Policy) {
  return p.school + (p.college ? ' · ' + p.college : '') + (p.year ? ' · ' + p.year + ' 届' : '')
}

export function matchHome(p: Policy, profile: Profile) {
  return (
    p.kind === 'home' &&
    p.school === profile.school &&
    (p.college === profile.college || p.college === '全校')
  )
}

export function shortlist(docs: Policy[], profile: Profile) {
  return docs.filter(
    (p) =>
      matchHome(p, profile) ||
      (p.kind === 'target' && profile.targets.includes(p.school)) ||
      p.kind === 'national',
  )
}

function missing(text: string, action: Answer['action'] = 'import'): Answer {
  return { label: '需要补充信息', text, evidence: [], action }
}

function earlySchedule(docs: Policy[]): Answer {
  const examples = [
    { id: 'hnu-2028', index: 0 },
    { id: 'scau-2028', index: 1 },
    { id: 'csust-2028', index: 0 },
  ].flatMap(({ id, index }) => {
    const policy = docs.find((d) => d.id === id)
    return policy ? [{ ...policy.passages[index], policy, index }] : []
  })
  if (examples.length !== 3) return missing('请查看本校教务处针对 2028 届的推免日程通知。')
  return {
    label: '2028 届 · 校内遴选时间',
    text: '部分高校已通知提前。湖南大学安排在 2027 年 6 月下旬启动、7 月底前完成。华南农业大学人工智能与低空技术学院把成果认定截止日定在 6 月 30 日。长沙理工大学也预告拟在 7 月完成校内遴选。\n\n现在就查本校教务处和学院的当届通知，分别记下成绩录入、成果认定、材料提交三个日期。还要单独关注目标院校与研招网的开放时间。',
    note: '以下是院校实例，不能把某校的日期当作全国统一报名期限。',
    action: 'library',
    evidence: examples,
  }
}

export function explicitScores(question: string): Profile['scores'] {
  const q = clean(question)
  const scores: Profile['scores'] = {}
  const patterns: [Metric, RegExp, number][] = [
    ['gpa', /(?:gpa|绩点)(?:是|为|达|:)?(\d(?:\.\d+)?)(?![\d%])/, 10],
    ['rank', /(?<!综测|综合测评|测评)(?:专业|专业排名|排名|专业排)(?:是|为|:)?前?(\d{1,3}(?:\.\d+)?)%/, 100],
    ['assessment', /(?:综测|综合测评)(?:排名)?(?:是|为|:)?前?(\d{1,3}(?:\.\d+)?)%/, 100],
    ['cet4', /(?:四级|cet-?4)(?:是|为|:)?(\d{3})(?!\d)/, 710],
    ['cet6', /(?:六级|cet-?6)(?:是|为|:)?(\d{3})(?!\d)/, 710],
  ]
  for (const [key, regex, ceiling] of patterns) {
    const value = Number(q.match(regex)?.[1])
    if (value > 0 && value <= ceiling) scores[key] = value
  }
  return scores
}

function genericAnswer(q: string, docs: Policy[]): Answer | undefined {
  const p = docs.find((p) => p.id === 'chsi-2027')
  if (!p) return
  if (
    /预推免.*(区别|什么|等于|代替)|推免和|什么是(推免|保研)|推免是什么|保研是什么|(?:怎么|如何|怎样)(?:才能|申请)?保研|推免流程|保研流程|预报名.*(还|替代|正式)|夏令营.*(保研|稳|录取)/.test(
      q,
    )
  ) {
    return {
      label: '流程说明',
      text: '保研通常指推免。先争取本科院校的推荐资格，同时按目标学院通知申请。预推免通常是目标院校提前筛选，夏令营或预报名结果不能代替正式录取。拿到资格后还要到研招网填志愿、确认复试和待录取。',
      evidence: [{ ...p.passages[0], index: 0, policy: p }],
      note: '这里解释一般流程，具体步骤和开放时间按当届通知核对。',
      action: 'plan',
    }
  }
}

export interface Request {
  question: string
  profile: Profile | null
  policies: Policy[]
  now: string
  scope?: string
  previous?: Evidence[]
}

export function answerQuestion({ question, profile, policies, now, scope, previous = [] }: Request): Answer {
  const q = clean(question)
  if (!q) return missing('写下想核对的学校、届别或问题。', 'library')
  if (
    !scope &&
    /(现阶段|这个阶段|当前|现在|今天|本周|这周|下周|最近|接下来|下一步|大[一二三四])[^？。]{0,10}(做什么|该做|准备|该干|怎么做|做啥|规划|计划|安排)|如何规划|怎么规划|保研规划/.test(
      q,
    )
  ) {
    if (!profile) return missing('填好你的毕业年份、学校和学院，我就可以给出当前阶段的三项任务。', 'profile')
    const stages = plan(profile, policies)
    const stage = stages[stageIndex(stages, now)]
    return {
      label: '规划建议',
      text:
        profile.year +
        ' 届 · ' +
        stage.name +
        '\n' +
        stage.tasks.map((t, i) => i + 1 + '. ' + t.title + '。' + t.hint + '。').join('\n'),
      evidence: [],
      action: 'plan',
      note: '按你的毕业年份推算，具体日期请查学院通知。',
    }
  }
  const year =
    Number(q.match(/(20\d{2})(?=届|级(?:接收|推免|预推免)|年(?:接收|入学|推荐|推免|保研))/)?.[1]) ||
    (/(我这届|本届|当届|我们这届)/.test(q) ? profile?.year : undefined)
  const named = policies.filter((p) => mentions(q, p))
  const subject = named.reduce(
    (s, p) => s.replaceAll(clean(p.school), '').replaceAll(clean(p.college), ''),
    q,
  )
  const topics = topicsOf(subject)
  const specific = topics.filter((t) => !['流程', '资格'].includes(t))
  const keyTopics = specific.length ? specific : topics
  const home = /我校|我的学校|本校|本科院校|我院|本院|我们学校|校内|我的学院|推荐资格|遴选/.test(q)
  const target = /目标|报考|预报名|预推免|接收|申请外校/.test(q)
  const system = /研招网|推免服务系统|全国系统|填报志愿|待录取|推免系统|几个志愿|填志愿/.test(q)
  const explicit = named.filter((p) => p.kind !== 'national')
  const unknownPlace = q
    .replace(/大学生|本科大学|全国高校|大学英语/g, '')
    .match(/[\u4e00-\u9fff]{2,14}(?:大学|学院)(?!生)/)
  const pronoun = /^(我|那|这个|该|它|上面|这份|该校|还|那么|刚才|这里|如果)|呢$|呢[?？]$/.test(q)
  const scopeDoc = policies.find((p) => p.id === scope)
  if (scope && !scopeDoc) return missing('所选文件已移除，请重新选择。', 'library')
  if (scopeDoc && /^(这份)?文件(要点|主要内容)(有哪些|是什么)?[?]?$/.test(q)) {
    const evidence = scopeDoc.passages.slice(0, 3).map((p, index) => ({ ...p, policy: scopeDoc, index }))
    const notes = [
      scopeDoc.importedAt
        ? '按原文顺序展示开头片段，请查看全文和附件。'
        : '节选文件要点，完整条件以原件为准。',
    ]
    if (scopeDoc.year && profile && profile.year !== scopeDoc.year) notes.push('届别与档案不同，仅作参考。')
    if (scopeDoc.year && now.slice(0, 10) >= scopeDoc.year - 1 + '-11-01')
      notes.push('所列批次常规申请期已过。')
    return {
      label: policyTitle(scopeDoc),
      text: evidence.map((p) => p.text).join('\n\n'),
      evidence,
      note: notes.join(''),
    }
  }
  if (
    scopeDoc &&
    (explicit.some((p) => p.school !== scopeDoc.school) || (year && scopeDoc.year && year !== scopeDoc.year))
  ) {
    return missing('你的问题与限定文件的学校或届别不一致。请切换为“自动匹配”或选择对应文件。', 'library')
  }
  if (
    !explicit.length &&
    unknownPlace &&
    !/(我|本|该|这个|所在|目标|哪个|哪些|自己|所有|对应|本科)学院/.test(q)
  ) {
    return missing('暂时找不到这所学校或学院的对应文件。导入该学院的当届通知后再问，避免套用其他学院的规定。')
  }
  if (
    !scopeDoc &&
    !named.length &&
    !home &&
    !target &&
    !system &&
    (year === 2028 || (!year && /提前/.test(q))) &&
    /推免|保研|遴选/.test(q) &&
    /提前|调整|变化|改了|变了|什么时候|时间/.test(q)
  )
    return earlySchedule(policies)
  if (!scopeDoc && !named.length && !year) {
    const generic = genericAnswer(q, policies)
    if (generic) return generic
  }

  let pool: Policy[]
  if (scopeDoc) pool = [scopeDoc]
  else if (explicit.length) {
    pool = explicit
    const byCollege = pool.filter((p) => p.college && q.includes(clean(p.college)))
    if (byCollege.length) pool = byCollege
    else if (/(?:大学|大)[\u4e00-\u9fff]{2,12}学院/.test(q)) {
      return missing('库里有这所学校的部分文件，但没有匹配到你提到的学院。请补充相应学院通知。')
    }
    const group = home && !target ? 'home' : target && !home ? 'target' : undefined
    if (group) {
      pool = pool.filter((p) => p.kind === group)
      if (!pool.length)
        return missing('这所学校暂缺“' + kindLabels[group] + '”类文件。推荐和接收的条件不能互用。')
    }
  } else if (system || named.length) {
    pool = policies.filter((p) => p.kind === 'national')
  } else if (
    previous.length &&
    (pronoun || q.length <= 12) &&
    !home &&
    (!target || previous.every((h) => h.policy.kind === 'target')) &&
    !/^(我|本人).*(排名|条件|资格|成绩|机会|保研)/.test(q)
  ) {
    const ids = previous.map((e) => e.policy.id)
    pool = policies.filter((p) => ids.includes(p.id))
  } else if (target || (!home && (topics.includes('复试') || topics.includes('专业')))) {
    pool = policies.filter((p) => p.kind === 'target' && profile?.targets.includes(p.school))
    if (!pool.length)
      return missing(
        '先告诉我目标学校，例如“江南大学的复试怎么考？”。也可以在档案中添加目标院校。',
        'profile',
      )
  } else {
    if (!profile)
      return missing(
        '你想查哪所学校？直接在问题中写校名，或先建档案。查询全国流程可以问“什么是保研？”。',
        'profile',
      )
    pool = policies.filter((p) => matchHome(p, profile))
    if (!pool.length)
      return missing(
        '还没有' + profile.school + profile.college + '的本校推荐文件。请导入本院细则，我会按文件找依据。',
      )
  }
  if (year) {
    pool = pool.filter((p) => p.year === year)
    if (!pool.length)
      return missing('目前没有该范围下 ' + year + ' 届的文件。请导入当届通知，其他届别的要求和日期不沿用。')
  } else if (!scopeDoc) {
    // A matching cohort supersedes old summaries within the same college and category.
    pool = pool.filter((p) => {
      if (!p.year) return true
      const related = pool.filter(
        (d) => d.kind === p.kind && d.school === p.school && d.college === p.college,
      )
      if (profile && related.some((d) => d.year === profile.year)) return p.year === profile.year
      return p.year === Math.max(...related.map((d) => d.year || 0))
    })
  }

  if (!pool.length) return missing('没有相符的文件，请补充对应学校或学院的通知。')
  const queryTerms = grams(subject)
  const candidates: { item: Evidence; score: number }[] = []
  for (const policy of pool) {
    for (const [index, p] of policy.passages.entries()) {
      const text = clean(p.text)
      const found = p.tags ?? topicsOf(text)
      if (!p.tags && found.some((t) => t === '成绩' || t === '英语') && !found.includes('资格'))
        found.push('资格')
      const matches = keyTopics.filter((t) => found.includes(t))
      let overlap = 0
      for (const term of queryTerms) if (text.includes(term)) overlap++
      const dateLike = /[0-9]月|时间|截止|日期|\d{4}[-/.]\d+|时限|期限/.test(text)
      const timeMatch = !p.tags && dateLike && topics.includes('时间')
      const exact = [...queryTerms].filter(
        (term) =>
          !/材料|要求|排名|文件|报名|时间|条件|资格|录取|通知|专业|政策/.test(term) && text.includes(term),
      )
      if (!matches.length && !timeMatch && (!exact.length || keyTopics.length)) continue
      if (keyTopics.length === 1 && keyTopics[0] === '时间' && !dateLike) continue
      let score = matches.length * 6 + overlap * 1.5 + (timeMatch ? 5 : 0)
      if (found.includes(keyTopics[0])) score += 3
      if (profile && policy.year === profile.year) score += 2
      if (p.criteria && topics.some((t) => ['资格', '成绩', '英语'].includes(t))) score += 2
      if (p.tags?.includes('录取') && !policy.year && !topics.includes('时间')) score += 6
      if (/补考|重修|挂科/.test(q) && /补考|重修|不及格/.test(text)) score += 10
      if (/清单|什么材料|哪些材料|哪些申请材料|材料.*准备/.test(q) && /成绩单|申请表|扫描件/.test(text))
        score += 8
      candidates.push({ item: { ...p, index, policy }, score })
    }
  }
  candidates.sort((a, b) => b.score - a.score)
  if (!candidates.length)
    return missing(
      '在' +
        uniq(pool.map((p) => p.school)).join('、') +
        '的匹配文件中没有找到直接依据。不能据此判断没有限制。请查阅原文、补充附件或向学院确认。',
      'library',
    )
  const hits: Evidence[] = []
  for (const { item } of candidates) {
    if (!hits.some((h) => h.policy.id === item.policy.id)) hits.push(item)
    if (hits.length >= 4) break
  }
  for (const { item } of candidates) {
    if (hits.length >= 4) break
    if (!hits.includes(item) && hits.filter((h) => h.policy.id === item.policy.id).length < 2) hits.push(item)
  }
  const mixed = uniq(hits.map((h) => h.policy.id)).length > 1
  const different = hits.some((h) => profile && h.policy.year && h.policy.year !== profile.year)
  const dated = hits.some((h) => h.policy.year && now.slice(0, 10) >= h.policy.year - 1 + '-11-01')
  const notes: string[] = []
  if (different) notes.push('届别与档案不同，仅作参考。')
  if (dated) notes.push('所列批次常规申请期已过，请查当届新通知。')
  if (hits.some((h) => h.policy.importedAt)) notes.push('导入内容来自本机文件，请核对原件及附件。')
  if (mixed || pool.some((p) => p.id === 'ncut-2027' && topics.includes('时间')))
    notes.push('分别核实各条规定。如有冲突，请向发布单位确认。')
  const values = explicitScores(q)
  const asked = Object.keys(values).length > 0
  const baseline =
    profile ||
    (asked && !mixed
      ? {
          school: hits[0].policy.school,
          college: hits[0].policy.college,
          scores: {},
          year: hits[0].policy.year || 0,
          targets: [],
        }
      : null)
  const personal = baseline && { ...baseline, scores: { ...baseline.scores, ...values } }
  const compare = uniq(hits.flatMap((h) => scoreComparison(h, personal)))
  const lines = hits.map((h) => (mixed ? policyTitle(h.policy) + '　' : '') + h.text)
  if (compare.length)
    lines.push(
      (asked ? '按本次提问补充数值' : '对照档案') + '（仅比较所列指标）\n' + compare.join('。') + '。',
    )
  if (topics.some((t) => ['成绩', '资格', '英语'].includes(t)))
    notes.push('单项对照不能确定最终推免资格或录取结果。')
  return {
    label: mixed ? '多份文件对照' : policyTitle(hits[0].policy),
    text: lines.join('\n\n'),
    evidence: hits,
    note: notes.join(''),
    action: hits.some((h) => h.criteria) && !compare.length && !profile ? 'profile' : undefined,
  }
}
