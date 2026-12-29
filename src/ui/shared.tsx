import { useEffect, useRef, useState } from 'react'
import type { ReactNode, FormEvent } from 'react'
import { ArrowUp, ArrowUpRight, Check, ChevronRight, FileText, Globe, Plus, X, Sparkles } from 'lucide-react'
import type { Policy } from '../core/types.ts'
import { kindLabels } from '../core/types.ts'
import { useApp } from './context.ts'

export function Modal({
  children,
  title,
  wide = false,
  onBack,
}: {
  title: string
  children: ReactNode
  wide?: boolean
  onBack?: () => void
}) {
  const { open } = useApp()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    const body = document.body
    const previous = body.style.overflow
    body.style.overflow = 'hidden'
    return () => {
      dialog.close()
      body.style.overflow = previous
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : ''}
      aria-labelledby="modal-title"
      onCancel={(e) => {
        e.preventDefault()
        open(null)
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) open(null)
      }}
    >
      <div className="dialog-inner">
        <div className="dialog-heading">
          {onBack && (
            <button type="button" className="back" onClick={onBack}>
              返回
            </button>
          )}
          <h2 id="modal-title">{title}</h2>
          <button className="icon-btn" type="button" aria-label="关闭窗口" onClick={() => open(null)}>
            <X size={21} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function DocumentBadge({ doc }: { doc: Policy }) {
  return <span className={'badge ' + doc.kind}>{kindLabels[doc.kind]}</span>
}

export function FileLabel({ doc }: { doc: Policy }) {
  return (
    <span className="file-label">
      {doc.importedAt ? <FileText size={14} /> : <Globe size={14} />}
      {doc.importedAt ? '本机导入' : '官网摘要'}
      {doc.year ? ' · ' + doc.year + ' 届' : ''}
    </span>
  )
}

export function CheckButton({ done, title, onClick }: { done: boolean; title: string; onClick: () => void }) {
  return (
    <button
      className={'task-check' + (done ? ' checked' : '')}
      type="button"
      aria-pressed={done}
      aria-label={(done ? '撤销完成　' : '标记完成　') + title}
      onClick={onClick}
    >
      <span>{done && <Check size={15} strokeWidth={3.2} />}</span>
    </button>
  )
}

export function ChatForm({ compact = false }: { compact?: boolean }) {
  const { ask, scope } = useApp()
  const [value, setValue] = useState('')
  const input = useRef<HTMLTextAreaElement>(null)
  const submit = (e?: FormEvent) => {
    e?.preventDefault()
    const question = value.trim()
    if (!question) {
      input.current?.focus()
      return
    }
    ask(question, compact ? '' : scope)
    setValue('')
  }
  return (
    <form className={'chat-form' + (compact ? ' compact' : '')} onSubmit={submit}>
      <textarea
        aria-label="输入保研问题"
        ref={input}
        placeholder={compact ? '输入你的保研问题…' : '例如，江南大学预报名要交什么材料？'}
        rows={1}
        value={value}
        maxLength={400}
        onChange={(e) => setValue(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            submit()
          }
        }}
      />
      <button type="submit" aria-label="发送问题" className="send">
        <ArrowUp size={20} strokeWidth={2.4} />
      </button>
    </form>
  )
}

export function Suggestions({ compact = false }: { compact?: boolean }) {
  const { ask, scope, data, docs } = useApp()
  const scoped = !compact && docs.find((d) => d.id === scope)
  const school = data.profile?.targets[0] || '江南大学'
  const examples = scoped
    ? ['文件要点有哪些？', '具体什么时候截止？', '申请需要准备哪些材料？']
    : data.profile
      ? ['我的排名能保研吗？', school + '要交哪些材料？', '研招网什么时候填志愿？']
      : ['2028 届推免时间提前了吗？', '哈理工保研排名要多少？', '江南大学要交哪些材料？']
  return (
    <div className="questions">
      {examples.map((q, i) => (
        <button key={q} onClick={() => ask(q, scoped ? scope : '')}>
          <span className={'q-dot q-' + i} />
          <span>{q}</span>
          <ArrowUpRight size={16} />
        </button>
      ))}
    </div>
  )
}

export function AskCard() {
  const { go } = useApp()
  return (
    <section className="card ask-card">
      <div className="section-title">
        <h2>
          <span className="spark">
            <Sparkles size={21} />
          </span>
          政策问答
        </h2>
        <button className="text-btn muted-link" onClick={() => go('chat')}>
          更多提问 <ChevronRight size={15} />
        </button>
      </div>
      <p className="subtle">按学校和届别查找，附文件出处</p>
      <Suggestions compact />
      <ChatForm compact />
    </section>
  )
}

export function AddNotice({
  className = 'text-btn',
  text = '添加提醒',
}: {
  className?: string
  text?: string
}) {
  const { open } = useApp()
  return (
    <button className={className} onClick={() => open({ type: 'notice', draft: {} })}>
      <Plus size={17} />
      {text}
    </button>
  )
}
