import { readFileSync, writeFileSync } from 'node:fs'
import { policies, reviewedOn } from '../src/data/policies.ts'
import { kindLabels } from '../src/core/types.ts'

const file = new URL('../docs/sources.md', import.meta.url)
const out = [
  '# 公开资料索引',
  '',
  '整理日期为 ' +
    reviewedOn +
    '。每个链接均指向发布单位。项目只整理部分要点，原文、附件与后续更正由发布单位维护。',
  '',
  '同一学校的不同学院、校区、专项或届别可能有不同要求。校内推荐与接收报名要分别核对。研招网服务页可能随年度更新。',
  '',
]
for (const [kind, label] of Object.entries(kindLabels)) {
  out.push('## ' + label, '', '| 发布单位 | 届别 | 原文与摘要对应位置 |', '| --- | --- | --- |')
  for (const p of policies.filter((p) => p.kind === kind)) {
    if (!p.url || !p.url.startsWith('https://')) throw new Error('Missing official link for ' + p.id)
    const unit = [p.school, p.college].filter(Boolean).join(' · ')
    const locations = p.passages.map((s) => s.section).join('、')
    out.push(
      '| ' + unit + ' | ' + (p.year || '通用') + ' | [' + p.title + '](' + p.url + ')<br>' + locations + ' |',
    )
  }
  out.push('')
}
out.push('请通过[贡献指南](../CONTRIBUTING.md)补充来源或报告内容过期。', '')
const generated = out.join('\n')
if (process.argv.includes('--check')) {
  if (generated !== readFileSync(file, 'utf8').replace(/\r\n/g, '\n')) {
    console.error('资料索引需要更新，请执行 pnpm sources。')
    process.exitCode = 1
  }
} else writeFileSync(file, generated)
