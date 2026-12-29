import { useState } from 'react'
import type { FormEvent } from 'react'
import {
  AlarmClockCheck,
  Bell,
  CalendarPlus,
  CalendarRange,
  Check,
  ChevronRight,
  Download,
  Trash2,
} from 'lucide-react'
import { addDays, calendar, displayTime, instant, validTime } from '../core/dates.ts'
import { reminderTime } from '../core/plan.ts'
import type { Notice } from '../core/types.ts'
import { download } from '../core/storage.ts'
import { useApp } from './context.ts'
import { CheckButton, Modal } from './shared.tsx'

export function ReminderForm({ draft, back }: { draft: Partial<Notice>; back?: 'noticeList' | 'document' }) {
  const { data, now, open, docs, update, toast } = useApp()
  const [title, setTitle] = useState(draft.title || '')
  const [at, setAt] = useState(draft.at || reminderTime(now))
  const [note, setNote] = useState(draft.note || '')
  const [error, setError] = useState('')
  const source = docs.find((d) => d.id === draft.sourceId)
  const goBack = () => {
    if (back === 'document' && source) open({ type: 'document', doc: source })
    else if (back === 'noticeList') open({ type: 'noticeList' })
    else open(null)
  }
  const save = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) {
      setError('请写下要提醒的事。')
      return
    }
    if (!validTime(at) || at <= now || instant(at) <= Date.now()) {
      setError('请核对日期，选择未来的时间。')
      return
    }
    if (data.notices.some((n) => n.id !== draft.id && n.at === at && n.title === title.trim())) {
      setError('相同时间已有这条提醒。')
      return
    }
    const notice: Notice = {
      id: draft.id || crypto.randomUUID(),
      title: title.trim(),
      at,
      note: note.trim(),
      sourceId: draft.sourceId,
    }
    update({ notices: [...data.notices.filter((n) => n.id !== notice.id), notice] })
    toast(draft.id ? '提醒已更新' : '已添加提醒，可导入系统日历')
    open({ type: 'noticeList' })
  }
  return (
    <Modal title={draft.id ? '编辑提醒' : '添加提醒'} onBack={back && goBack}>
      {source && (
        <p className="notice-box">
          来自{source.school}
          {source.year && ' ' + source.year + ' 届'}。请对照原文核实年份和时刻，尤其注意没有明确时刻的日期。
        </p>
      )}
      <form className="form-stack" onSubmit={save}>
        <label className="field">
          <span>要做什么</span>
          <input
            maxLength={150}
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="例如，提交预报名材料"
          />
        </label>
        <label className="field">
          <span>提醒时间（北京时间）</span>
          <input
            type="datetime-local"
            required
            min={now}
            max="2099-12-31T23:59"
            value={at}
            onChange={(e) => setAt(e.target.value)}
          />
        </label>
        <div className="tags">
          <button type="button" onClick={() => setAt(reminderTime(now))}>
            明早 9 点
          </button>
          <button type="button" onClick={() => setAt(addDays(now, 3))}>
            三天后
          </button>
          <button type="button" onClick={() => setAt(addDays(now, 7))}>
            一周后
          </button>
        </div>
        <label className="field">
          <span>
            备注 <small>选填</small>
          </span>
          <textarea
            rows={3}
            maxLength={1000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="可以记下提交地点、网址或需要带的材料"
          />
        </label>
        <p className="field-note">保存后可下载日历文件。导入系统日历后，关掉网页也可接收日历提醒。</p>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="actions spread">
          {draft.id ? (
            <button
              type="button"
              className="danger-link"
              onClick={() =>
                open({
                  type: 'confirm',
                  title: '删除这条提醒？',
                  detail: '已导入系统日历的事件需另行删除。',
                  label: '删除提醒',
                  run: () => {
                    update({ notices: data.notices.filter((n) => n.id !== draft.id) })
                    toast('已删除提醒')
                  },
                })
              }
            >
              <Trash2 size={16} />
              删除提醒
            </button>
          ) : (
            <button type="button" className="secondary" onClick={goBack}>
              取消
            </button>
          )}
          <button className="primary">
            <Check size={18} />
            保存提醒
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function ReminderList() {
  const { data, update, open, now, reminders, toast, demo } = useApp()
  const [hint, setHint] = useState('')
  const active = reminders.filter((n) => !n.done && n.at > now)
  const previous = reminders.filter((n) => n.done || n.at <= now)
  const toggle = (notice: Notice) => {
    if (notice.id.startsWith('phase-')) {
      update({
        completed: notice.done
          ? data.completed.filter((k) => k !== notice.id)
          : [...data.completed, notice.id],
      })
    } else update({ notices: data.notices.map((n) => (n.id === notice.id ? { ...n, done: !n.done } : n)) })
  }
  const exportFile = (notices: Notice[]) => {
    const contents = calendar(notices)
    if (!contents.includes('BEGIN:VEVENT')) {
      toast('没有可以导出的未来提醒')
      return
    }
    download('保研航线-提醒.ics', contents, 'text/calendar;charset=utf-8')
    setHint('已下载 .ics。请用系统日历打开并允许事件提醒。修改网页中的时间后，请同步修改日历。')
  }
  const notify = async () => {
    if (data.notifications) {
      update({ notifications: false })
      return
    }
    if (!('Notification' in window) || !window.isSecureContext) {
      setHint('此浏览器不支持网页通知，请下载日历。')
      return
    }
    try {
      const response = await Notification.requestPermission()
      if (response === 'granted') {
        update({ notifications: true })
        setHint('页面打开时，临近截止会发送浏览器提醒。')
      } else setHint('未取得通知权限。你仍可以下载日历，在系统日历中提醒。')
    } catch {
      setHint('此设备暂不支持直接通知，请使用日历提醒。')
    }
  }
  const row = (n: Notice) => {
    const suggested = n.id.startsWith('phase-')
    return (
      <div key={n.id} className={'reminder-row' + (n.done ? ' done' : '')}>
        <CheckButton done={!!n.done} title={n.title} onClick={() => toggle(n)} />
        <button
          className="reminder-main"
          onClick={() =>
            open({
              type: 'notice',
              draft: suggested ? { title: n.title, at: n.at, note: n.note, sourceId: n.sourceId } : n,
              back: 'noticeList',
            })
          }
        >
          <strong>{n.title}</strong>
          <small>
            {displayTime(n.at, true)} ·{' '}
            {n.done ? '已完成' : n.at <= now ? '已到时间' : suggested ? '建议复盘' : '个人提醒'}
          </small>
        </button>
        {!n.done && n.at > now && (
          <button
            className="icon-btn"
            aria-label={'下载单条提醒　' + n.title}
            title="下载这条提醒"
            onClick={() => exportFile([n])}
          >
            <Download size={17} />
          </button>
        )}
        <ChevronRight className="row-chevron" size={15} />
      </div>
    )
  }
  return (
    <Modal title="我的提醒" wide>
      <p className="dialog-sub">均为北京时间。建议复盘日期按毕业年份生成，不代表学校截止日。</p>
      <div className="notice-actions">
        <button className="primary" onClick={() => open({ type: 'notice', draft: {}, back: 'noticeList' })}>
          <CalendarPlus size={17} />
          添加提醒
        </button>
        <button className="secondary" disabled={!active.length} onClick={() => exportFile(active)}>
          <CalendarRange size={17} />
          导出日历{active.length ? ' (' + active.length + ')' : ''}
        </button>
      </div>
      {active.length ? (
        <div className="reminder-list">{active.map(row)}</div>
      ) : (
        <div className="empty small-empty">
          <AlarmClockCheck size={27} />
          <h3>暂时没有新的提醒</h3>
          <p>添加一条任务，或先完善档案获取阶段提醒。</p>
        </div>
      )}
      {!!previous.length && (
        <details className="past">
          <summary>已到时间或已完成（{previous.length}）</summary>
          {previous.slice().reverse().map(row)}
        </details>
      )}
      <div className="notify-box">
        <div className="section-title">
          <h3>
            <Bell size={17} />
            网页通知
          </h3>
          <button className="text-btn" disabled={demo} onClick={notify}>
            {demo ? '示例中关闭' : data.notifications ? '关闭网页通知' : '开启网页通知'}
          </button>
        </div>
        <p>
          网页打开且获授权时可通知。想在关闭后收到提醒，请导出并导入系统日历。日历会请求提前一天、一小时和到点提醒，具体以日历设置为准。
        </p>
        {hint && (
          <p role="status" className="hint">
            {hint}
          </p>
        )}
      </div>
    </Modal>
  )
}
