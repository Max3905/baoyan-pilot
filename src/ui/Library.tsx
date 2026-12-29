import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
  AlarmClockPlus,
  ArrowRight,
  BookOpen,
  ChevronRight,
  ExternalLink,
  FileText,
  FileUp,
  Globe,
  Import,
  MessageSquareText,
  Search,
  ShieldCheck,
  Trash2,
  UploadCloud,
} from 'lucide-react'
import { kindLabels } from '../core/types.ts'
import type { Passage, Policy, Kind } from '../core/types.ts'
import { dateHints, extractFile, fromText, safeLink, suggestMeta } from '../core/importer.ts'
import { displayTime } from '../core/dates.ts'
import { shortlist } from '../core/search.ts'
import { reviewedOn } from '../data/policies.ts'
import { useApp } from './context.ts'
import { Modal, FileLabel, DocumentBadge } from './shared.tsx'

const filters = {
  all: '全部',
  mine: '与我相关',
  ...kindLabels,
  local: '我的导入',
}

export function Library() {
  const { docs, data, open } = useApp()
  const [filter, setFilter] = useState<keyof typeof filters>('all')
  const [term, setTerm] = useState('')
  const list = filter === 'mine' && data.profile ? shortlist(docs, data.profile) : docs
  const shown = list
    .filter(
      (p) => filter === 'all' || filter === 'mine' || (filter === 'local' ? p.importedAt : p.kind === filter),
    )
    .filter((p) => {
      const key = term.trim().toLowerCase().replace(/\s/g, '')
      const matches = (s: string) => s.toLowerCase().replace(/\s/g, '').includes(key)
      return (
        !key ||
        matches([p.school, p.college, p.title, ...(p.aliases ?? []), p.year, kindLabels[p.kind]].join(' ')) ||
        p.passages.some((s) => matches(s.text))
      )
    })
  const schools = new Set(docs.filter((p) => p.kind !== 'national').map((d) => d.school)).size
  const bring = () => open({ type: 'import' })
  return (
    <div className="library">
      <div className="page-head">
        <div>
          <h1>院校政策库</h1>
          <p>
            已收录 {schools} 所高校及研招网的 {docs.length} 份资料，支持添加自己的通知。
          </p>
        </div>
        <button className="primary" onClick={bring}>
          <FileUp size={18} />
          导入文件
        </button>
      </div>
      <section className="card library-card">
        <label className="search-box">
          <Search size={19} />
          <input
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            type="search"
            aria-label="搜索文件"
            placeholder="搜索学校、学院、届别或政策关键词"
          />
        </label>
        <div className="segmented">
          {(Object.keys(filters) as (keyof typeof filters)[]).map((key) =>
            key === 'mine' && !data.profile ? null : (
              <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
                {filters[key]}
              </button>
            ),
          )}
        </div>
        <div className="policy-list">
          {shown.map((p) => (
            <div key={p.id} className="policy-row">
              <button onClick={() => open({ type: 'document', doc: p })}>
                <span className={'policy-icon ' + p.kind}>
                  {p.importedAt ? (
                    <FileText size={23} />
                  ) : p.kind === 'national' ? (
                    <Globe size={23} />
                  ) : (
                    <BookOpen size={23} />
                  )}
                </span>
                <span className="doc-name">
                  <span>
                    <strong>
                      {p.school}
                      {p.college && ' · ' + p.college}
                    </strong>
                    <DocumentBadge doc={p} />
                  </span>
                  <small>{p.title}</small>
                </span>
                <FileLabel doc={p} />
                <ChevronRight size={18} />
              </button>
            </div>
          ))}
          {!shown.length && (
            <div className="empty">
              <BookOpen size={30} />
              <h3>没有匹配的文件</h3>
              <p>试试校名全称，或导入你找到的官方通知。</p>
              <button className="secondary" onClick={bring}>
                <Import size={17} />
                导入通知
              </button>
            </div>
          )}
        </div>
      </section>
      <p className="footnote">
        内置内容为公开通知的人工摘要，整理于 {reviewedOn}。往届材料用于了解流程，请以当届官网和附件为准。
      </p>
    </div>
  )
}

export function ImportForm() {
  const { docs, data, addDoc, open, toast, demo } = useApp()
  const input = useRef<HTMLInputElement>(null)
  const [mode, setMode] = useState<'file' | 'paste'>('file')
  const [drag, setDrag] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState<Policy | null>(null)
  const [queue, setQueue] = useState<File[]>([])
  const [saved, setSaved] = useState(0)

  const prepare = (title: string, content: Passage[]) => {
    const meta = suggestMeta(title, content, data.profile, docs)
    setDraft({
      ...meta,
      passages: content,
      id: 'local-' + crypto.randomUUID(),
      importedAt: new Date().toISOString(),
    })
    setError('')
  }
  const openFiles = async (items: File[]) => {
    if (!items.length || busy) return
    const [file, ...rest] = items
    setQueue(rest)
    setError('')
    setBusy(true)
    setDraft(null)
    try {
      prepare(file.name.replace(/\.[^.]+$/, ''), await extractFile(file))
    } catch (e) {
      setError(file.name + '　' + (e instanceof Error ? e.message : '文件读取失败。'))
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }
  const paste = () => {
    try {
      prepare(text.trim().split(/\r?\n/)[0].slice(0, 55), fromText(text))
    } catch (e) {
      setError(e instanceof Error ? e.message : '文字内容无效。')
    }
  }
  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!draft || busy) return
    const p: Policy = {
      ...draft,
      title: draft.title.trim(),
      school: draft.school.trim(),
      college: draft.college.trim(),
      url: safeLink(draft.url),
    }
    if (p.kind === 'national' && !p.school) p.school = '全国系统'
    if (!p.title || !p.school || (p.kind !== 'national' && !p.college)) {
      setError('请填写文件名、学校和学院。校级通知可写“全校”。')
      return
    }
    if (draft.url?.trim() && !p.url) {
      setError('请使用 http 或 https 开头的公开来源链接。')
      return
    }
    const same = docs.find(
      (d) =>
        d.importedAt &&
        d.school === p.school &&
        d.college === p.college &&
        d.year === p.year &&
        d.kind === p.kind &&
        d.passages.map((x) => x.text).join('') === p.passages.map((x) => x.text).join(''),
    )
    if (same) {
      setError('这份内容已在政策库里，无需重复导入。')
      return
    }
    setBusy(true)
    try {
      await addDoc(p)
      if (queue.length) {
        setSaved(saved + 1)
        await openFiles(queue)
      } else {
        open({ type: 'document', doc: p })
        toast('已导入 ' + (saved + 1) + ' 份文件')
      }
    } catch {
      setError('浏览器未能保存文件，请检查本机存储空间和隐私设置。')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={draft ? '核对文件信息' : '导入政策文件'}>
      {draft ? (
        <form className="form-stack" onSubmit={save}>
          <div className="notice-box">
            已提取 {draft.passages.length} 段正文。请对照原文确认学校、学院和适用届别。
            {queue.length > 0 && ' 另有 ' + queue.length + ' 份待处理。'}
          </div>
          <label className="field">
            <span>文件名</span>
            <input
              required
              maxLength={100}
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
          </label>
          <div className="dual">
            <label className="field">
              <span>文件用途</span>
              <select
                value={draft.kind}
                onChange={(e) => setDraft({ ...draft, kind: e.target.value as Kind })}
              >
                {Object.entries(kindLabels).map(([v, n]) => (
                  <option value={v} key={v}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>适用毕业届别</span>
              <input
                type="number"
                placeholder="例 2028，未知可空"
                min={2000}
                max={2099}
                value={draft.year ?? ''}
                onChange={(e) => setDraft({ ...draft, year: e.target.value ? Number(e.target.value) : null })}
              />
            </label>
          </div>
          <div className="dual">
            <label className="field">
              <span>发布学校或机构</span>
              <input
                required={draft.kind !== 'national'}
                maxLength={80}
                placeholder="请输入全称"
                value={draft.school}
                onChange={(e) => setDraft({ ...draft, school: e.target.value })}
              />
            </label>
            <label className="field">
              <span>学院</span>
              <input
                required={draft.kind !== 'national'}
                maxLength={80}
                placeholder="校级通知填全校"
                value={draft.college}
                onChange={(e) => setDraft({ ...draft, college: e.target.value })}
              />
            </label>
          </div>
          <label className="field">
            <span>
              原文链接 <small>选填</small>
            </span>
            <input
              type="url"
              maxLength={1500}
              placeholder="https://"
              value={draft.url || ''}
              onChange={(e) => setDraft({ ...draft, url: e.target.value })}
            />
          </label>
          <details className="preview">
            <summary>预览提取的文字</summary>
            {draft.passages.slice(0, 10).map((p, i) => (
              <p key={i}>{p.text}</p>
            ))}
            {draft.passages.length > 10 && <p>其余内容保存后可查看</p>}
          </details>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="actions spread">
            <button
              type="button"
              className="text-btn muted-link"
              onClick={() => {
                if (queue.length) void openFiles(queue)
                else {
                  setDraft(null)
                  setError('')
                }
              }}
            >
              {queue.length ? '跳过本份' : '重新选择'}
            </button>
            <button className="primary" disabled={busy}>
              {queue.length ? '保存并继续' : '保存到政策库'}
              <ArrowRight size={17} />
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="segmented">
            {(['file', 'paste'] as const).map((key) => (
              <button
                key={key}
                disabled={busy}
                aria-pressed={mode === key}
                onClick={() => {
                  setMode(key)
                  setError('')
                }}
              >
                {key === 'file' ? '上传文件' : '粘贴文字'}
              </button>
            ))}
          </div>
          {mode === 'file' ? (
            <>
              <input
                type="file"
                ref={input}
                multiple
                hidden
                accept=".pdf,.txt,.md,.docx"
                aria-label="选择政策文件"
                onChange={(e) => void openFiles(Array.from(e.target.files || []))}
              />
              <button
                className={'dropzone' + (drag ? ' dragging' : '')}
                disabled={busy}
                onClick={() => input.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDrag(true)
                }}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDrag(false)
                  void openFiles(Array.from(e.dataTransfer.files))
                }}
              >
                <UploadCloud size={35} />
                <strong>{busy ? '正在本机提取正文…' : '选择或拖入学院通知'}</strong>
                <span>PDF、DOCX、TXT、MD · 可多选 · 单份 ≤ 15 MB</span>
              </button>
              <p className="field-note">
                支持可复制文字的 PDF。扫描件请先识别成文字。表格、公式和图片请逐项核对原件。
              </p>
            </>
          ) : (
            <>
              <label className="field">
                <span>通知正文</span>
                <textarea
                  rows={7}
                  maxLength={300000}
                  placeholder="从官网复制通知标题和内容，保留发布单位、年份与截止时间。"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
              </label>
              <button className="primary full" onClick={paste} disabled={!text.trim()}>
                识别文件信息 <ArrowRight size={17} />
              </button>
            </>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {!busy && error && queue.length > 0 && (
            <button className="text-btn" onClick={() => void openFiles(queue)}>
              跳过并继续导入
            </button>
          )}
          <div className="local-note">
            <ShieldCheck size={18} />
            {demo
              ? '示例中导入的文件仅临时保留。'
              : '只在本浏览器保存文字。请勿导入身份证、个人成绩单或含学生名单的公示。'}
          </div>
        </>
      )}
    </Modal>
  )
}

export function DocumentView({ doc, index }: { doc: Policy; index?: number }) {
  const { now, open, go, removeDoc, toast, data, setScope, clear } = useApp()
  const [term, setTerm] = useState('')
  const [limit, setLimit] = useState(index == null ? 40 : index + 41)
  const ref = useRef<HTMLDivElement>(null)
  const dates = dateHints(doc.passages, doc.year)
  const mismatch = !!(data.profile && doc.year && data.profile.year !== doc.year)
  const old = !!(doc.year && now.slice(0, 10) >= doc.year - 1 + '-11-01')
  const url = safeLink(doc.url)
  useEffect(() => {
    if (index !== undefined) ref.current?.scrollIntoView({ block: 'center' })
  }, [index])
  const sections = doc.passages
    .map((p, i) => ({ ...p, i }))
    .filter((p) => !term || p.text.includes(term) || p.section.includes(term))
  return (
    <Modal title={doc.importedAt ? '导入的文件' : '政策详情'} wide>
      <div className="meta">
        <DocumentBadge doc={doc} />
        <FileLabel doc={doc} />
      </div>
      <h3 className="doc-title">
        {doc.school} {doc.college}
      </h3>
      <p className="doc-sub">{doc.title}</p>
      {(old || mismatch) && (
        <p className="notice-box warning">
          {old && '该批次常规申请期已过。'}
          {mismatch && '文件届别与个人档案不同。'}请勿照搬时间和门槛。
        </p>
      )}
      <div className="doc-actions">
        <button
          className="primary"
          onClick={() => {
            clear()
            setScope(doc.id)
            go('chat')
          }}
        >
          <MessageSquareText size={17} />
          问这份文件
        </button>
        {url && (
          <a className="secondary" href={url} target="_blank" rel="noopener noreferrer">
            <ExternalLink size={16} />
            {doc.importedAt ? '来源链接' : '官网原文'}
          </a>
        )}
        <button
          className="secondary"
          onClick={() =>
            open({
              type: 'notice',
              back: 'document',
              draft: { sourceId: doc.id, title: doc.school + ' · 核对通知' },
            })
          }
        >
          <AlarmClockPlus size={17} />
          设提醒
        </button>
      </div>
      {doc.importedAt && dates.length > 0 && (
        <section className="date-hints">
          <h4>识别到 {dates.length} 处日期</h4>
          <p className="field-note">逐条核对原文，点击后可修改时间。不会自动添加到日历。</p>
          {dates.map((d, i) => (
            <button
              key={i}
              className="hint-row"
              disabled={d.at < now && !d.assumed}
              onClick={() =>
                open({
                  type: 'notice',
                  back: 'document',
                  draft: {
                    sourceId: doc.id,
                    title: doc.school + ' · ' + doc.title.slice(0, 45),
                    at: d.at,
                    note: d.context,
                  },
                })
              }
            >
              <span>
                <strong>
                  {displayTime(d.at, true)} {d.assumed ? ' · 时间需核对' : d.at < now ? ' · 已过期' : ''}
                </strong>
                <small>{d.context}</small>
              </span>
              {(d.at >= now || d.assumed) && <AlarmClockPlus size={18} />}
            </button>
          ))}
        </section>
      )}
      <h4>{doc.importedAt ? '提取的正文' : '要点摘要'}</h4>
      {doc.passages.length > 8 && (
        <input
          className="inside-search"
          type="search"
          placeholder="在文件中搜索"
          aria-label="在文件中搜索"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
      )}
      <div className="sections">
        {sections.slice(0, limit).map((p) => (
          <div key={p.i} ref={p.i === index ? ref : undefined} className={p.i === index ? 'highlight' : ''}>
            <small>{p.section}</small>
            <p>{p.text}</p>
          </div>
        ))}
        {!sections.length && <p>未找到匹配的正文。</p>}
        {sections.length > limit && (
          <button className="text-btn" onClick={() => setLimit(limit + 40)}>
            再显示 40 段
          </button>
        )}
      </div>
      {doc.importedAt ? (
        <button
          className="danger-link"
          onClick={() =>
            open({
              type: 'confirm',
              title: '删除这份文件？',
              detail: '将移除本机的文件文字及关联的问答记录。已设置的个人提醒保留。',
              label: '确认删除',
              run: async () => {
                await removeDoc(doc)
                toast('文件已删除')
              },
            })
          }
        >
          <Trash2 size={16} />
          删除本机文件
        </button>
      ) : (
        <p className="field-note">
          依据官网公开信息整理于 {reviewedOn}。摘要不涵盖所有条款和附件，请核对官网原文。
        </p>
      )}
    </Modal>
  )
}
