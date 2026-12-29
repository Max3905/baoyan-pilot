import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Bell,
  BookOpen,
  CalendarCheck,
  ChevronDown,
  CircleCheck,
  CloudOff,
  ExternalLink,
  MessageSquareText,
  ShieldCheck,
} from 'lucide-react'
import {
  addDocument,
  deleteDocument,
  initialData,
  readData,
  readDocuments,
  replaceDocuments,
  saveData,
} from './core/storage.ts'
import type { LocalData, Notice, Policy, Turn } from './core/types.ts'
import { chinaTime, displayTime, instant } from './core/dates.ts'
import { answerQuestion } from './core/search.ts'
import { exampleProfile, plan, suggestedNotices } from './core/plan.ts'
import { policies } from './data/policies.ts'
import { state } from './ui/context.ts'
import type { Layer, Page, State } from './ui/context.ts'
import { Home, TaskView } from './ui/Home.tsx'
import { Chat, Explain } from './ui/Chat.tsx'
import { DocumentView, ImportForm, Library } from './ui/Library.tsx'
import { ReminderForm, ReminderList } from './ui/Reminders.tsx'
import { ProfileForm, Settings } from './ui/Profile.tsx'
import { Modal } from './ui/shared.tsx'
import './styles.css'

const navigation = [
  { id: 'home', label: '我的计划', icon: CalendarCheck },
  { id: 'chat', label: '政策问答', icon: MessageSquareText },
  { id: 'library', label: '院校政策库', icon: BookOpen },
] as const

const route = (): Page => navigation.find((n) => '#' + n.id === location.hash)?.id || 'home'
const loadProfile = () => {
  try {
    return { data: readData(), error: '' }
  } catch {
    return { data: initialData(), error: '无法读取本机档案，请检查浏览器存储权限。' }
  }
}

function checkNotifications(notices: Notice[], now: string, sent: Set<string>) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return
  for (const n of notices) {
    if (n.done) continue
    const ms = instant(n.at) - instant(now)
    if (ms > 86400_000 || ms < -300_000) continue
    const when = ms <= 0 ? '时间到了' : ms <= 3600_000 ? '一小时内' : '一天内'
    const key = 'notice:' + n.id + ':' + n.at + when
    if (sent.has(key)) continue
    try {
      if (sessionStorage.getItem(key)) continue
      new Notification('保研航线 · ' + when, {
        body: n.title + '　' + displayTime(n.at),
        tag: key,
        icon: './mark.svg',
      })
      sent.add(key)
      sessionStorage.setItem(key, '1')
    } catch {
      return
    }
  }
}

function App() {
  const [loaded] = useState(loadProfile)
  const [warning, warn] = useState(loaded.error)
  const [data, setData] = useState(loaded.data)
  const [imports, setImports] = useState<Policy[]>([])
  const [example, setExample] = useState<LocalData | null>(null)
  const [sampleDocs, setSampleDocs] = useState<Policy[]>([])
  const [now, setNow] = useState(chinaTime)
  const [page, setPage] = useState(route)
  const [layer, open] = useState<Layer | null>(null)
  const [scope, setScope] = useState('')
  const [turns, setTurns] = useState<Turn[]>([])
  const [message, setMessage] = useState('')
  const timer = useRef<number | undefined>(undefined)
  const sent = useRef(new Set<string>())
  const active = example || data
  const docs = [...(example ? sampleDocs : imports), ...policies]
  const suggested = active.profile
    ? suggestedNotices(plan(active.profile, docs), now, active.profile, docs).map((n) => ({
        ...n,
        done: active.completed.includes(n.id),
      }))
    : []
  const reminders = [...active.notices, ...suggested].sort((a, b) => a.at.localeCompare(b.at))
  const urgent = reminders.some(
    (n) => !n.done && instant(n.at) - instant(now) <= 604800_000 && instant(now) - instant(n.at) <= 86400_000,
  )

  const loadDocs = async () => {
    try {
      const docs = await readDocuments()
      setImports(docs.sort((a, b) => (b.importedAt || '').localeCompare(a.importedAt || '')))
    } catch {
      warn('当前浏览器无法读取本地政策库。内置资料仍可使用。')
    }
  }
  useEffect(() => {
    void loadDocs()
    const tick = () => setNow(chinaTime())
    const change = () => {
      setPage(route())
      open(null)
      window.scrollTo(0, 0)
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'baoyan-pilot:local:v1') {
        setData(loadProfile().data)
        setTurns([])
        void loadDocs()
      }
    }
    const interval = window.setInterval(tick, 20_000)
    window.addEventListener('hashchange', change)
    window.addEventListener('focus', tick)
    window.addEventListener('storage', onStorage)
    return () => {
      clearInterval(interval)
      window.removeEventListener('hashchange', change)
      window.removeEventListener('focus', tick)
      window.removeEventListener('storage', onStorage)
    }
  }, [])
  useEffect(() => {
    if (!example && data.notifications) checkNotifications(reminders, now, sent.current)
  }, [now, example, data.notifications, data.notices, data.completed])
  useEffect(() => {
    document.title = '保研航线 · ' + navigation.find((n) => n.id === page)?.label
  }, [page])

  const toast = (text: string) => {
    setMessage(text)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setMessage(''), 3000)
  }
  const go = (where: Page) => {
    if (page !== where) window.history.pushState(null, '', '#' + where)
    setPage(where)
    open(null)
    window.scrollTo(0, 0)
  }
  const clear = () => setTurns([])
  const resetChat = () => {
    clear()
    setScope('')
  }
  const update: State['update'] = (patch, personal) => {
    if (example && !personal) {
      setExample((prev) => prev && { ...prev, ...patch })
      return
    }
    const next = { ...data, ...patch }
    setData(next)
    if (patch.profile) {
      resetChat()
      go('home')
    }
    try {
      saveData(next)
    } catch {
      warn('未能保存更改，刷新页面前请导出备份。')
    }
  }
  const demoMode = (enabled: boolean) => {
    resetChat()
    setSampleDocs([])
    setExample(enabled ? { ...initialData(), profile: exampleProfile(now) } : null)
    go('home')
  }
  const ask: State['ask'] = (question, filter = '') => {
    const context = page === 'chat' && filter === scope ? turns : []
    const answer = answerQuestion({
      question,
      profile: active.profile,
      policies: docs,
      now,
      scope: filter,
      previous: context.at(-1)?.answer.evidence,
    })
    setTurns([...context.slice(-29), { id: crypto.randomUUID(), question, answer, scope: filter }])
    setScope(filter)
    go('chat')
  }
  const attach: State['attach'] = (id, ai) =>
    setTurns((t) => t.map((turn) => (turn.id === id ? { ...turn, ai } : turn)))
  const addDoc = async (doc: Policy) => {
    if (example) setSampleDocs((prev) => [doc, ...prev])
    else {
      await addDocument(doc)
      setImports((prev) => [doc, ...prev])
    }
  }
  const removeDoc = async (doc: Policy) => {
    if (example) setSampleDocs((prev) => prev.filter((p) => p.id !== doc.id))
    else {
      await deleteDocument(doc.id)
      setImports((prev) => prev.filter((p) => p.id !== doc.id))
    }
    if (scope === doc.id) setScope('')
    setTurns((prev) => prev.filter((t) => !t.answer.evidence.some((e) => e.policy.id === doc.id)))
    update({
      notices: active.notices.map((n) => (n.sourceId === doc.id ? { ...n, sourceId: undefined } : n)),
    })
  }
  const restore = async (next: LocalData, files: Policy[]) => {
    await replaceDocuments(files)
    try {
      saveData(next)
    } catch (error) {
      await replaceDocuments(imports)
      throw error
    }
    setImports(files)
    setData(next)
    resetChat()
    go('home')
  }
  const context: State = {
    data: active,
    docs,
    now,
    demo: !!example,
    demoMode,
    open,
    update,
    go,
    ask,
    scope,
    setScope,
    turns,
    clear,
    attach,
    addDoc,
    removeDoc,
    restore,
    reminders,
    toast,
  }
  return (
    <state.Provider value={context}>
      <header className="topbar">
        <div className="wrap nav-wrap">
          <a
            href="#home"
            className="brand"
            onClick={(e) => {
              e.preventDefault()
              go('home')
            }}
          >
            <img src="./mark.svg" alt="" width="39" height="39" />
            <span>保研航线</span>
          </a>
          <nav aria-label="主导航">
            {navigation.map(({ id, label, icon: Icon }) => (
              <a
                key={id}
                href={'#' + id}
                aria-current={page === id ? 'page' : undefined}
                onClick={(e) => {
                  e.preventDefault()
                  go(id)
                }}
              >
                <Icon size={18} />
                <span>{label}</span>
              </a>
            ))}
          </nav>
          <div className="account">
            <button
              className="icon-btn bell"
              aria-label="我的提醒"
              onClick={() => open({ type: 'noticeList' })}
            >
              <Bell size={21} />
              {urgent && <i />}
            </button>
            <span className="divider" />
            <button className="profile-btn" onClick={() => open({ type: 'profile' })} aria-label="我的档案">
              <img width="34" height="34" src="./avatar.svg" alt="" />
              <span>{example ? '示例档案' : '我的档案'}</span>
              <ChevronDown size={15} />
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        {warning && (
          <div role="alert" className="warning local-note">
            <CloudOff size={17} />
            {warning}
          </div>
        )}
        {example && page !== 'home' && (
          <div className="demo-bar">
            示例体验 · 自行添加的内容仅临时保留<button onClick={() => demoMode(false)}>退出示例</button>
          </div>
        )}
        {page === 'home' ? (
          <Home key={(example ? 'demo' : 'mine') + active.profile?.year + active.profile?.school} />
        ) : page === 'library' ? (
          <Library />
        ) : (
          <Chat />
        )}
      </main>
      <footer className="wrap">
        <button onClick={() => open({ type: 'settings' })}>
          <ShieldCheck size={15} />
          浏览器本地存储 · 数据管理
        </button>
        <a href="https://github.com/Max3905/baoyan-pilot" target="_blank" rel="noreferrer">
          GitHub 开源项目 <ExternalLink size={14} />
        </a>
      </footer>
      {layer && <Overlay layer={layer} close={() => open(null)} />}
      {message && !layer && (
        <div className="toast" role="status">
          <CircleCheck size={17} />
          {message}
        </div>
      )}
    </state.Provider>
  )
}

function Overlay({ layer, close }: { layer: Layer; close: () => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  switch (layer.type) {
    case 'profile':
      return <ProfileForm advanced={layer.advanced} personal={layer.personal} />
    case 'noticeList':
      return <ReminderList />
    case 'notice':
      return <ReminderForm draft={layer.draft} back={layer.back} />
    case 'settings':
      return <Settings />
    case 'document':
      return <DocumentView doc={layer.doc} index={layer.index} />
    case 'import':
      return <ImportForm />
    case 'task':
      return <TaskView task={layer.task} taskKey={layer.key} />
    case 'explain':
      return <Explain turn={layer.turn} />
    case 'confirm':
      return (
        <Modal title={layer.title}>
          <p className="dialog-sub">{layer.detail}</p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="actions">
            <button className="secondary" onClick={close}>
              取消
            </button>
            <button
              className="primary danger"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  await layer.run()
                  close()
                } catch {
                  setError('本机操作失败，请检查存储空间和权限。')
                  setBusy(false)
                }
              }}
            >
              {layer.label}
            </button>
          </div>
        </Modal>
      )
  }
}

createRoot(document.getElementById('root')!).render(<App />)
