import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { strToU8, zipSync } from 'fflate'
import { AxeBuilder } from '@axe-core/playwright'

const content =
  '示例大学控制学院2028届推免工作细则。报名材料为成绩单、个人简历和课程设计报告。请于2027年9月4日下午三时前向教学办提交。'
const text = (p: Page, s: string) => p.getByText(s, { exact: true }).first()
const button = (p: Page, s: string) => p.getByRole('button', { name: s, exact: true }).first()
const modal = (p: Page) => p.getByRole('dialog')
const close = (p: Page) => button(p, '关闭窗口').click()
const selectFile = async (p: Page, name: string, buffer: Buffer, mimeType: string) => {
  await p.locator('input[type=file]').setInputFiles({ name, mimeType, buffer })
}
const errors = new WeakMap<Page, string[]>()
test.beforeEach(async ({ page }) => {
  const list: string[] = []
  errors.set(page, list)
  page.on('pageerror', (e) => list.push(e.message))
  await page.clock.setFixedTime(new Date('2026-12-29T09:15:00+08:00'))
  await page.goto('/')
  await expect(page.locator('h1')).toContainText('保研')
})
test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([])
})

test('demo, grade check, citation jump, exit and privacy boundary', async ({ page }) => {
  await text(page, '看看示例').click()
  await text(page, '我的排名能保研吗？').click()
  await expect(page.locator('.answer-text')).toContainText('专业排名前 16%')
  await expect(page.locator('.caution')).toContainText('届别与档案不同')
  await page.locator('.refs button').first().click()
  await expect(modal(page).locator('.highlight')).toContainText('20%')
  await expect(modal(page).getByRole('link')).toHaveAttribute('href', /hrbust\.edu\.cn/)
  await close(page)
  await text(page, '退出示例').click()
  await expect(text(page, '定制我的计划')).toBeVisible()
  await page.reload()
  await expect(text(page, '看看示例')).toBeVisible()
})

test('personal rank conversion, grade overrides and unmatched schools remain separate from the demo', async ({
  page,
}) => {
  await text(page, '定位目标').click()
  await expect(page.locator('#tasks')).toContainText('确认你的专业排名')
  await expect(page.locator('#tasks')).not.toContainText('16%')
  await text(page, '定制我的计划').click()
  await modal(page).getByLabel('本科院校').fill('哈尔滨理工大学')
  await modal(page).getByLabel('所在学院').fill('自动化学院')
  await modal(page).getByText('目标院校与成绩', { exact: false }).click()
  const rank = modal(page).getByLabel(/专业排名前/)
  await rank.fill('18/12')
  await text(page, '生成我的计划').click()
  await expect(modal(page).getByRole('alert')).toContainText('名次不能超过总人数')
  await rank.fill('18/120')
  await expect(modal(page)).toContainText('按前 15% 记录')
  await text(page, '生成我的计划').click()
  await page.reload()
  await text(page, '我的排名能保研吗？').click()
  await expect(page.locator('.answer-text').last()).toContainText('专业排名前 15%')
  for (const [q, result] of [
    ['我想申请清华的推免，排名要求是多少？', '请写清校名'],
    ['哈理工2028年有什么条件？', '没有该范围下 2028 届的文件'],
    ['我现在大一，应该做什么？', '大一 · 打好基础'],
  ]) {
    await page.getByLabel('输入保研问题').fill(q)
    await button(page, '发送问题').click()
    await expect(page.locator('.answer-text').last()).toContainText(result)
    await expect(page.locator('.reply').last().locator('.refs')).toHaveCount(0)
  }
})

test('create and persist personal plan, browse future phases, reload, backup and restore', async ({
  page,
}) => {
  await text(page, '定制我的计划').click()
  await modal(page).getByLabel('本科院校').fill('湖南大学')
  await modal(page).getByLabel('所在学院').fill('电气与信息工程学院')
  await modal(page).getByText('目标院校与成绩', { exact: false }).click()
  await modal(page).getByRole('button', { name: '江南大学' }).click()
  await modal(page).getByPlaceholder('如 15 代表前 15%').first().fill('12.5')
  await text(page, '生成我的计划').click()
  await expect(page.locator('.links-card')).toContainText('湖南大学')
  await expect(page.locator('.links-card')).toContainText('江南大学')
  await page.locator('.task-check').first().click()
  await page.reload()
  await expect(page.locator('progress')).toHaveAttribute('value', '1')
  await text(page, '核实时间').click()
  await expect(text(page, '做一次模拟面试')).toBeVisible()
  await button(page, '我的提醒').click()
  await expect(modal(page)).toContainText('2027年6月23日')
  await close(page)
  await page.locator('footer button').click()
  const wait = page.waitForEvent('download')
  await text(page, '导出我的备份').click()
  const backup = await readFile(await (await wait).path())
  const saved = JSON.parse(backup.toString('utf-8'))
  expect(saved.data.profile.scores.rank).toBe(12.5)
  await text(page, '清空我的数据').click()
  await text(page, '确认清空').click()
  await expect(text(page, '看看示例')).toBeVisible()
  await page.locator('footer button').click()
  await selectFile(page, 'test.json', backup, 'application/json')
  await text(page, '确认恢复').click()
  await expect(page.locator('.links-card')).toContainText('湖南大学')
})

test('paste a notice, verify deadline, export calendar, follow up and delete the document', async ({
  page,
}) => {
  await text(page, '院校政策库').click()
  await text(page, '导入文件').click()
  await text(page, '粘贴文字').click()
  await modal(page).getByRole('textbox').fill(content)
  await text(page, '识别文件信息').click()
  await expect(modal(page).getByLabel('发布学校或机构')).toHaveValue('示例大学')
  await expect(modal(page).getByLabel('学院', { exact: true })).toHaveValue('控制学院')
  await text(page, '保存到政策库').click()
  await expect(modal(page)).toContainText('2027年9月4日 15:00')
  await page.locator('.hint-row').first().click()
  await modal(page).getByLabel('要做什么').fill('给学院交申请')
  await text(page, '保存提醒').click()
  await expect(modal(page)).toContainText('给学院交申请')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: /导出日历/ }).click()
  const ics = await readFile(await (await download).path(), 'utf8')
  expect(ics).toContain('DTSTART:20270904T070000Z')
  expect(ics).toContain('TRIGGER:-P1D')
  await close(page)
  await page.reload()
  await text(page, '我的导入').click()
  await page.locator('.policy-row').first().click()
  await text(page, '问这份文件').click()
  await page.getByLabel('输入保研问题').fill('要提交哪些材料？')
  await button(page, '发送问题').click()
  await expect(page.locator('.answer-text').last()).toContainText('课程设计报告')
  await page.getByLabel('输入保研问题').fill('那几点前交呢？')
  await button(page, '发送问题').click()
  await expect(page.locator('.answer-text').last()).toContainText('下午三时')
  await page.locator('.refs button').first().click()
  await text(page, '删除本机文件').click()
  await text(page, '确认删除').click()
  await expect(page.locator('.answer-text')).toHaveCount(0)
  await button(page, '我的提醒').click()
  await expect(modal(page)).toContainText('给学院交申请')
})

test('read multi-page Chinese PDF, track page number, ignore empty or invalid files', async ({
  page,
  context,
}) => {
  const source = await context.newPage()
  await source.setContent(
    '<html lang="zh-CN"><meta charset="UTF-8"><p style="break-after:page">本校通知，请仔细核对所报专业信息。</p><p>' +
      content +
      '</p></html>',
  )
  const bytes = await source.pdf({ format: 'A4' })
  await source.close()
  await text(page, '院校政策库').click()
  await text(page, '导入文件').click()
  await selectFile(page, '空文件.txt', Buffer.alloc(0), 'text/plain')
  await expect(modal(page).getByRole('alert')).toContainText('正文太少')
  await selectFile(page, '示例大学控制学院2028届推免通知.pdf', bytes, 'application/pdf')
  await expect(modal(page)).toContainText('核对文件信息', { timeout: 15000 })
  await text(page, '保存到政策库').click()
  await expect(modal(page)).toContainText('第 2 页')
  await expect(modal(page)).toContainText('课程设计报告')
})

test('import a DOCX with a split run and then import Markdown in the same batch', async ({ page }) => {
  const docx = zipSync({
    'word/document.xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>示例大学控制学院2028届推免通知。</w:t></w:r><w:r><w:t>提交毕业设计开题报告。</w:t></w:r></w:p></w:body></w:document>',
    ),
  })
  await text(page, '院校政策库').click()
  await text(page, '导入文件').click()
  await page.locator('input[type=file]').setInputFiles([
    {
      name: '推免工作通知.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: Buffer.from(docx),
    },
    { name: '材料清单.md', mimeType: 'text/markdown', buffer: Buffer.from(content) },
  ])
  await expect(modal(page)).toContainText('另有 1 份待处理')
  await text(page, '保存并继续').click()
  await text(page, '保存到政策库').click()
  await close(page)
  await text(page, '我的导入').click()
  await expect(page.locator('.policy-row')).toHaveCount(2)
  await page.getByLabel('搜索文件').fill('开题报告')
  await expect(page.locator('.policy-row')).toHaveCount(1)
})

test('the static experience never sends policy questions or files to an external provider', async ({
  page,
}) => {
  const posts: string[] = []
  page.on('request', (r) => {
    if (r.method() !== 'GET' || !r.url().startsWith('http://127.0.0.1:4191')) posts.push(r.url())
  })
  await text(page, '2028 届推免时间提前了吗？').click()
  await expect(page.locator('.refs button')).toHaveCount(3)
  await expect(page.getByText('请 DeepSeek 解读')).toHaveCount(0)
  await page.getByLabel('输入保研问题').fill('清华大学2028届保研排名要求？')
  await button(page, '发送问题').click()
  await expect(page.locator('.turn').last()).toContainText('找不到')
  expect(posts).toEqual([])
})

test('main flows have no horizontal overflow or serious accessibility failures', async ({ page }) => {
  const audit = async () => {
    await page.evaluate(async () => {
      await Promise.allSettled(document.getAnimations().map((animation) => animation.finished))
    })
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    const issues = result.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => [v.id, v.nodes.slice(0, 5).map((n) => [n.target, n.failureSummary])])
    expect.soft(issues).toEqual([])
  }
  await audit()
  await text(page, '定制我的计划').click()
  await audit()
  await close(page)
  await text(page, '院校政策库').click()
  await audit()
  await text(page, '政策问答').click()
  await audit()
})
