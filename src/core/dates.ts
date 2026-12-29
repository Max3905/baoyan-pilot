import type { Notice } from './types.ts'

const DAY = 86_400_000
const pad = (n: number) => String(n).padStart(2, '0')

// The national portal and college notices all use mainland China time.
export function chinaTime(date = new Date()) {
  return new Date(date.getTime() + 8 * 3600_000).toISOString().slice(0, 16)
}

export function instant(local: string) {
  return Date.parse(local + ':00+08:00')
}

export function validTime(local: string) {
  if (!/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return false
  const ms = instant(local)
  return Number.isFinite(ms) && chinaTime(new Date(ms)) === local
}

export function addDays(local: string, days: number) {
  return chinaTime(new Date(instant(local) + days * DAY))
}

export function daysBetween(start: string, end: string) {
  return (Date.parse(end.slice(0, 10)) - Date.parse(start.slice(0, 10))) / DAY
}

export function defaultYear(now: string) {
  return Number(now.slice(0, 4)) + (Number(now.slice(5, 7)) >= 9 ? 2 : 1)
}

export function displayTime(at: string, includeYear = false) {
  const [year, month, day] = at.slice(0, 10).split('-').map(Number)
  return (includeYear ? year + '年' : '') + month + '月' + day + '日 ' + at.slice(11)
}

export function countdown(at: string, now: string) {
  if (at < now) return '已过期'
  const diff = daysBetween(now, at)
  if (diff === 0) return '今天 ' + at.slice(11)
  if (diff === 1) return '明天 ' + at.slice(11)
  return diff <= 7 ? '还剩 ' + diff + ' 天' : displayTime(at)
}

export interface DateHint {
  at: string
  text: string
  context: string
  assumed: boolean
  section: string
}

export function findDates(text: string, cohort: number | null, section = ''): DateHint[] {
  const hints: DateHint[] = []
  const normalized = text.normalize('NFKC').replace(/([一二三四五六七八九十两]{1,3})(?=点|时)/g, (match) => {
    const words = '零一二三四五六七八九'
    const s = match.replace('两', '二')
    if (s.includes('十')) {
      const [a, b] = s.split('十')
      return String((a ? words.indexOf(a) : 1) * 10 + (b ? words.indexOf(b) : 0))
    }
    return s.length === 1 ? String(words.indexOf(s)) : s
  })
  const regex =
    /(?<![\d.])(?:(20\d{2})\s*[年.\/-]\s*)?(\d{1,2})\s*(?:月|[.\/-])\s*(\d{1,2})\s*(日|号)?(?:[ \t]*[（(]?(?:星期|周)[一二三四五六日天][)）]?)?(?:[ \t]*(上午|下午|中午|晚上|晚)?[ \t]*(\d{1,2})\s*[:时点]\s*(\d{1,2})?分?)?(?!\d)/g
  for (const match of normalized.matchAll(regex)) {
    const [raw, y, m, d, daySuffix, period, h, min] = match
    // Ignore decimal GPAs, version numbers and section numbers.
    if (!y && !daySuffix && !raw.includes('月')) continue
    if (!y && !cohort) continue
    let hour = h === undefined ? 9 : +h
    if (['下午', '晚上', '晚', '中午'].includes(period) && hour < 12) hour += 12
    const midnight = hour === 24 && !Number(min || 0)
    const year = y ? +y : Number(cohort) - 1
    let at =
      year + '-' + pad(+m) + '-' + pad(+d) + 'T' + pad(midnight ? 0 : hour) + ':' + pad(Number(min || 0))
    if (!validTime(at)) continue
    if (midnight) at = addDays(at, 1)
    const from = match.index ?? 0
    const context = normalized.slice(Math.max(0, from - 24), from + raw.length + 28).trim()
    if (!hints.some((item) => item.at === at && item.context === context)) {
      hints.push({ at, text: raw.trim(), assumed: !y || !h, context, section })
    }
    if (hints.length >= 60) break
  }
  return hints
}

function escapeCalendar(value: string) {
  return value
    .replaceAll('\\', '\\\\')
    .replace(/\r\n|\n|\r/g, '\\n')
    .replace(/[,;]/g, (c) => '\\' + c)
}

function fold(line: string) {
  const encoder = new TextEncoder()
  let length = 0
  let result = ''
  for (const c of line) {
    const size = encoder.encode(c).length
    if (length + size > 75) {
      result += '\r\n '
      length = 1
    }
    result += c
    length += size
  }
  return result
}

function stamp(date: Date) {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d+Z$/, 'Z')
}

export function calendar(notices: Notice[], now = new Date()) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Baoyan Pilot//CN', 'CALSCALE:GREGORIAN']
  for (const n of notices) {
    if (n.done || !validTime(n.at)) continue
    const start = instant(n.at)
    if (start <= now.getTime()) continue
    lines.push(
      'BEGIN:VEVENT',
      'UID:' + n.id.replace(/[^a-zA-Z0-9_-]/g, '') + '@baoyan-pilot',
      'DTSTAMP:' + stamp(now),
      'DTSTART:' + stamp(new Date(start)),
      'DTEND:' + stamp(new Date(start + 900_000)),
      'SUMMARY:' + escapeCalendar(n.title),
      'DESCRIPTION:' + escapeCalendar(n.note ?? '请以学校和学院最新通知为准。'),
    )
    for (const [ms, interval] of [
      [DAY, '-P1D'],
      [3600_000, '-PT1H'],
      [0, 'PT0M'],
    ] as const) {
      if (start - ms > now.getTime())
        lines.push(
          'BEGIN:VALARM',
          'ACTION:DISPLAY',
          'TRIGGER:' + interval,
          'DESCRIPTION:' + escapeCalendar(n.title),
          'END:VALARM',
        )
    }
    lines.push('END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}
