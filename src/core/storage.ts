import type { LocalData, Policy } from './types.ts'
import { safeLink } from './importer.ts'
import { validTime } from './dates.ts'

const STORAGE = 'baoyan-pilot:local:v1'
const DB = 'baoyan-pilot-docs'
export const initialData = (): LocalData => ({
  profile: null,
  completed: [],
  notices: [],
  notifications: false,
})

export function readData(): LocalData {
  const json = localStorage.getItem(STORAGE)
  const data = json ? JSON.parse(json) : initialData()
  if (!checkData(data)) throw new Error('无法读取本地档案。')
  return data
}

export function saveData(data: LocalData) {
  localStorage.setItem(STORAGE, JSON.stringify(data))
}

let database: Promise<IDBDatabase> | undefined
function open() {
  if (!database)
    database = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1)
      req.onupgradeneeded = () => req.result.createObjectStore('policies', { keyPath: 'id' })
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  return database
}

async function transact<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await open()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction('policies', mode)
    const req = run(tx.objectStore('policies'))
    tx.oncomplete = () => resolve(req.result)
    tx.onabort = () => reject(tx.error)
    tx.onerror = () => reject(tx.error)
  })
}

export function readDocuments(): Promise<Policy[]> {
  return transact('readonly', (s) => s.getAll())
}

export function addDocument(p: Policy) {
  return transact('readwrite', (s) => s.put(p))
}

export function deleteDocument(id: string) {
  return transact('readwrite', (s) => s.delete(id))
}

export async function replaceDocuments(docs: Policy[]) {
  await transact('readwrite', (s) => {
    const req = s.clear()
    docs.forEach((doc) => s.put(doc))
    return req
  })
}

const isText = (s: unknown, max = 500) => typeof s === 'string' && s.length <= max
const isYear = (y: number) => Number.isInteger(y) && y >= 2000 && y <= 2099

function checkData(d: LocalData) {
  if (!d || !Array.isArray(d.notices) || !Array.isArray(d.completed) || typeof d.notifications !== 'boolean')
    return false
  const p = d.profile
  if (
    p !== null &&
    (!p ||
      !isText(p.school, 80) ||
      !isText(p.college, 80) ||
      !isYear(p.year) ||
      !Array.isArray(p.targets) ||
      !p.targets.every((t) => isText(t, 80)) ||
      !p.scores ||
      typeof p.scores !== 'object' ||
      !Object.entries(p.scores).every(
        ([k, v]) =>
          Number.isFinite(v) &&
          v >= 0 &&
          (k === 'gpa'
            ? v <= 10
            : ['rank', 'assessment'].includes(k)
              ? v <= 100 && v > 0
              : ['cet4', 'cet6'].includes(k) && v <= 710),
      ))
  )
    return false
  return (
    d.completed.every((s) => isText(s)) &&
    d.notices.every(
      (n) =>
        n &&
        isText(n.id) &&
        isText(n.title) &&
        isText(n.at) &&
        validTime(n.at) &&
        (!n.note || isText(n.note, 2000)) &&
        (!n.sourceId || isText(n.sourceId)) &&
        (n.done == null || typeof n.done === 'boolean'),
    )
  )
}

export function parseBackup(text: string): { data: LocalData; docs: Policy[] } {
  const { version, data, docs } = JSON.parse(text)
  if (version !== 1 || !checkData(data) || !Array.isArray(docs)) throw new Error('这不是可识别的备份文件。')
  const clean = docs.map((p: Policy): Policy => {
    if (
      !p ||
      !isText(p.id) ||
      !p.id.startsWith('local-') ||
      !isText(p.importedAt) ||
      !p.importedAt ||
      !isText(p.school, 80) ||
      !isText(p.college, 80) ||
      !isText(p.title, 100) ||
      (p.year !== null && !isYear(p.year)) ||
      !['home', 'target', 'national'].includes(p.kind) ||
      !Array.isArray(p.passages) ||
      !p.passages.length ||
      !p.passages.every((s) => s && isText(s.text, 700) && isText(s.section))
    )
      throw new Error('备份中的政策文件不完整。')
    return {
      id: p.id,
      importedAt: p.importedAt,
      title: p.title,
      school: p.school,
      college: p.college,
      kind: p.kind,
      year: p.year,
      url: safeLink(p.url),
      passages: p.passages.map((s) => ({ text: s.text, section: s.section })),
    }
  })
  if (new Set(clean.map((p) => p.id)).size !== clean.length) throw new Error('备份包含重复文件。')
  return { data: { ...data, notifications: false }, docs: clean }
}

export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
