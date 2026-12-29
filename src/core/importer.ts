import { chunkText } from './search.ts'
import type { Kind, Passage, Policy, Profile } from './types.ts'
import { findDates } from './dates.ts'

const maxText = 300_000
const maxBytes = 15 * 1024 * 1024

function checked(text: string) {
  const clean = text.replace(/\0/g, '').trim()
  if (clean.length < 8) throw new Error('提取到的正文太少。扫描件请先识别文字，再粘贴正文。')
  if (clean.length > maxText) throw new Error('正文超过 30 万字，请拆成较小的文件。')
  return clean
}

function decode(bytes: Uint8Array) {
  if (bytes[0] === 255 && bytes[1] === 254) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes[0] === 254 && bytes[1] === 255) return new TextDecoder('utf-16be').decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('gb18030').decode(bytes)
  }
}

export async function extractFile(file: File): Promise<Passage[]> {
  if (file.size > maxBytes) throw new Error('单份文件不能超过 15 MB。请压缩或拆分后重试。')
  const ext = file.name.split('.').pop()?.toLowerCase()
  if (!ext || !['txt', 'md', 'docx', 'pdf'].includes(ext))
    throw new Error('支持 PDF、DOCX、TXT 和 MD。旧版 Word 请另存为 DOCX。')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (ext === 'txt' || ext === 'md') return chunkText(checked(decode(bytes)), '正文')
  if (ext === 'docx') {
    const { unzipSync } = await import('fflate')
    let xml: Uint8Array
    try {
      xml = unzipSync(bytes, {
        filter: (f) => f.name === 'word/document.xml' && f.originalSize <= 8_000_000,
      })['word/document.xml']
    } catch {
      throw new Error('Word 文档无法解压，请检查格式或改用粘贴正文。')
    }
    if (!xml || xml.byteLength > 8_000_000) throw new Error('未找到有效的 DOCX 正文或内容过大。')
    const doc = new DOMParser().parseFromString(decode(xml), 'application/xml')
    if (doc.querySelector('parsererror')) throw new Error('Word 文档格式异常，请试试粘贴文字。')
    const text = Array.from(doc.getElementsByTagNameNS('*', 'p'))
      .map((p) =>
        Array.from(p.getElementsByTagNameNS('*', 't'))
          .map((t) => t.textContent)
          .join(''),
      )
      .join('\n')
    return chunkText(checked(text), 'Word 正文')
  }
  const pdf = await import('pdfjs-dist')
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdf.GlobalWorkerOptions.workerSrc = worker.default
  const base = new URL(import.meta.env.BASE_URL + 'pdf/', document.baseURI).href
  const job = pdf.getDocument({
    data: bytes,
    cMapUrl: base + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: base + 'standard_fonts/',
    useWasm: false,
    useWorkerFetch: true,
    disableFontFace: true,
    isOffscreenCanvasSupported: false,
    verbosity: 0,
  })
  try {
    const doc = await job.promise
    if (doc.numPages > 180) throw new Error('PDF 页数超过 180 页，请先拆分。')
    const passages: Passage[] = []
    let size = 0
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      const content = await page.getTextContent()
      const text = content.items
        .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : ''))
        .join('')
        .replace(/([\u4e00-\u9fff]) +(?=[\u4e00-\u9fff])/g, '$1')
      size += text.trim().length
      if (size > maxText) throw new Error('正文超过 30 万字，请拆成较小的文件。')
      passages.push(...chunkText(text, '第 ' + n + ' 页'))
      page.cleanup()
    }
    if (size < 8 || !passages.length) throw new Error('没有读到 PDF 正文。扫描件请先做文字识别，再粘贴结果。')
    return passages
  } catch (error) {
    if (error instanceof Error) {
      if (error.name === 'PasswordException') throw new Error('这份 PDF 已加密，请使用可阅读的副本。')
      if (/[\u4e00-\u9fff]/.test(error.message)) throw error
    }
    throw new Error('PDF 无法读取，请确认文件完整，或直接粘贴通知正文。')
  } finally {
    await job.destroy()
  }
}

export function fromText(text: string) {
  return chunkText(checked(text), '正文')
}

export function suggestMeta(title: string, passages: Passage[], profile: Profile | null, docs: Policy[]) {
  const sample = (
    title +
    ' ' +
    passages
      .slice(0, 3)
      .map((p) => p.text)
      .join(' ')
  ).normalize('NFKC')
  const known = docs
    .filter((d) => d.kind !== 'national' && sample.includes(d.school))
    .sort((a, b) => b.school.length - a.school.length)[0]
  const inferred = sample.match(/[\u4e00-\u9fff]{2,16}大学/)?.[0].replace(/^关于|^根据|^转发/, '')
  const school = known?.school || inferred || profile?.school || ''
  const college =
    sample.match(/大学\s*([\u4e00-\u9fff]{2,18}?学院)/)?.[1] ||
    sample.match(/(?:^|[\s·-])([\u4e00-\u9fff]{2,15}?学院)/)?.[1] ||
    (school === profile?.school ? profile.college : '') ||
    (known && sample.includes(known.college) ? known.college : '')
  const year =
    Number(sample.match(/(20\d{2})\s*(?:届|年(?:接收|推荐|招收|推免)|级(?:接收|推荐|推免))/)?.[1]) || null
  const kind: Kind = /接收|预推免|预报名|招生简章|夏令营|招收|复试通知/.test(sample.slice(0, 120))
    ? 'target'
    : 'home'
  return { title: title.slice(0, 100), kind, year, school, college }
}

export function dateHints(passages: Passage[], year: number | null) {
  return passages.flatMap((p) => findDates(p.text, year, p.section)).slice(0, 60)
}

export function safeLink(url?: string) {
  if (!url?.trim()) return undefined
  try {
    const parsed = new URL(url)
    return ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password
      ? parsed.href
      : undefined
  } catch {
    return undefined
  }
}
