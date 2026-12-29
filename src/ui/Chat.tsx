import { useEffect, useRef, useState } from 'react'
import {
  AlarmClockPlus,
  ArrowRight,
  BookOpen,
  ChevronRight,
  CircleHelp,
  FileCheck2,
  FileUp,
  Info,
  ListRestart,
  MessageSquareText,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import type { Turn } from '../core/types.ts'
import { kindLabels } from '../core/types.ts'
import { policyTitle, shortlist } from '../core/search.ts'
import { actionLabels, useApp } from './context.ts'
import { ChatForm, Modal, Suggestions } from './shared.tsx'

const aiEnabled = document.querySelector('meta[name="deepseek-enabled"]')?.getAttribute('content') === 'on'

export function Chat() {
  const { docs, data, scope, setScope, turns, clear, open, go } = useApp()
  const end = useRef<HTMLDivElement>(null)
  const scoped = docs.find((p) => p.id === scope)
  useEffect(() => {
    const last = end.current
    const box = last?.parentElement
    if (last && box) box.scrollTop = last.offsetTop - box.offsetTop - 16
  }, [turns.length, turns.at(-1)?.id])
  const sorted = data.profile ? [...new Set([...shortlist(docs, data.profile), ...docs])] : docs
  const change = (id: string) => {
    clear()
    setScope(id)
  }
  const scopeSelect = (
    <label className="field">
      <span>查询范围</span>
      <select value={scope} onChange={(e) => change(e.target.value)}>
        <option value="">自动匹配</option>
        {sorted.map((p) => (
          <option key={p.id} value={p.id}>
            {policyTitle(p)} · {p.title}
          </option>
        ))}
      </select>
    </label>
  )
  return (
    <div className="chat">
      <section className="card chat-surface">
        <div className="chat-head">
          <h1>
            <Sparkles size={22} />
            政策问答
          </h1>
          <button className="text-btn muted-link" disabled={!turns.length} onClick={clear}>
            <ListRestart size={17} />
            新对话
          </button>
        </div>
        <div className="mobile-scope">{scopeSelect}</div>
        <div className="chat-body">
          {!turns.length ? (
            <div className="starter">
              <div className="assistant-mark">
                <img src="./mark.svg" width="44" alt="" />
              </div>
              <h2>{scoped ? '想核对文件里的哪一条？' : '想了解哪所学校的保研要求？'}</h2>
              <p>{scoped ? policyTitle(scoped) : '可以直接写学校名，也可以点下面的问题开始。'}</p>
              <Suggestions />
            </div>
          ) : (
            turns.map((t, i) => (
              <div key={t.id} className="turn" ref={i === turns.length - 1 ? end : undefined}>
                <div className="bubble">{t.question}</div>
                <Reply turn={t} />
              </div>
            ))
          )}
        </div>
        <div className="compose">
          <ChatForm />
          <small>本地检索 · 请对照当届官网原文核实，尤其是资格和截止时间。</small>
        </div>
      </section>
      <aside className="chat-aside">
        <section className="card">
          <h2>
            <BookOpen size={20} />
            查阅文件
          </h2>
          <div className="desktop-scope">{scopeSelect}</div>
          <p className="field-note">
            {scoped
              ? '只查询当前选中的文件。切换范围会开启新对话。'
              : '优先根据校名、届别和档案查找，也可以限定一份文件。'}
          </p>
          {scoped && (
            <button className="text-btn" onClick={() => open({ type: 'document', doc: scoped })}>
              查看文件 <ChevronRight size={15} />
            </button>
          )}
          <button className="secondary full" onClick={() => open({ type: 'import' })}>
            <FileUp size={17} />
            导入新通知
          </button>
          <button className="text-btn muted-link" onClick={() => go('library')}>
            查看全部 {docs.length} 份资料 <ArrowRight size={15} />
          </button>
        </section>
        <section className="card help-card">
          <h2>
            <CircleHelp size={20} />
            如何问得更准
          </h2>
          <p>写清目标学院、毕业届别和想查的内容。例如“上海交大自动化与感知学院 2027 届英语要求是什么？”</p>
          <p>没有当届文件时，往届资料只能帮助准备。切换学校时请带上新校名。</p>
          <button className="text-btn" onClick={() => open({ type: 'profile', advanced: true })}>
            补充个人档案 <ArrowRight size={15} />
          </button>
        </section>
      </aside>
    </div>
  )
}

function Reply({ turn }: { turn: Turn }) {
  const { open, go } = useApp()
  const { answer, ai } = turn
  const action = answer.action
  const act = () => {
    if (action === 'plan') go('home')
    else if (action === 'library') go('library')
    else if (action === 'profile') open({ type: 'profile' })
    else open({ type: 'import' })
  }
  return (
    <article className="reply">
      <div className="answer-label">
        <img src="./mark.svg" width="24" height="24" alt="" />
        <b>{answer.label}</b>
      </div>
      {!!answer.note && (
        <div className="caution">
          <Info size={16} />
          <span>{answer.note}</span>
        </div>
      )}
      <div className="answer-text">{answer.text}</div>
      {!!answer.evidence.length && (
        <div className="refs">
          <h4>
            <FileCheck2 size={16} />
            查看依据
          </h4>
          {answer.evidence.map(({ policy: p, index, section }, idx) => (
            <button key={p.id + index} onClick={() => open({ type: 'document', doc: p, index })}>
              <span className="ref-id">{idx + 1}</span>
              <span>
                {p.school} · {kindLabels[p.kind]}
                {p.year && ' · ' + p.year + ' 届'} · {section}
                {p.importedAt && '（本机）'}
              </span>
              <ChevronRight size={15} />
            </button>
          ))}
        </div>
      )}
      {ai && (
        <div className="ai-text">
          <h4>
            <Sparkles size={16} />
            DeepSeek 解读 · 请核对上方依据
          </h4>
          <p>{ai}</p>
        </div>
      )}
      <div className="answer-actions">
        {action && (
          <button className="text-btn" onClick={act}>
            {actionLabels[action]} <ArrowRight size={15} />
          </button>
        )}
        {!!answer.evidence.length && (
          <>
            <button
              className="text-btn"
              onClick={() =>
                open({
                  type: 'notice',
                  draft: {
                    title: answer.evidence[0].policy.school + ' · 核对' + answer.evidence[0].section,
                    sourceId: answer.evidence[0].policy.id,
                  },
                })
              }
            >
              <AlarmClockPlus size={16} />
              设提醒
            </button>
            {aiEnabled && !ai && (
              <button className="text-btn" onClick={() => open({ type: 'explain', turn })}>
                <Sparkles size={16} />请 DeepSeek 解读
              </button>
            )}
          </>
        )}
      </div>
    </article>
  )
}

export function Explain({ turn }: { turn: Turn }) {
  const { open, attach } = useApp()
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  const payload = {
    question: turn.question,
    sources: turn.answer.evidence.map((h) => policyTitle(h.policy) + '，' + h.section + '。' + h.text),
  }
  const send = async () => {
    if (working) return
    setWorking(true)
    try {
      const response = await fetch('./api/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(35000),
      })
      if (!response.ok) throw new Error()
      const result = await response.json()
      attach(turn.id, result.text)
      open(null)
    } catch {
      setError('未获得可核实的解读。请检查本机配置或稍后再试，原始检索仍可使用。')
    } finally {
      setWorking(false)
    }
  }
  return (
    <Modal title="发送给 DeepSeek？">
      <p className="dialog-sub">
        本次只发送下方问题与片段，可能产生 API 费用。请先确认没有姓名、电话和学号等隐私信息。
      </p>
      <div className="sections">
        <div>
          <small>问题</small>
          <p>{payload.question}</p>
        </div>
        {payload.sources.map((s, i) => (
          <div key={i}>
            <small>片段 {i + 1}</small>
            <p>{s}</p>
          </div>
        ))}
      </div>
      <p className="local-note">
        <ShieldCheck size={17} />
        不自动发送完整文件、其他对话或档案。
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button className="secondary" onClick={() => open(null)}>
          取消
        </button>
        <button className="primary" onClick={send} disabled={working}>
          <MessageSquareText size={17} />
          {working ? '解读中…' : '确认发送'}
        </button>
      </div>
    </Modal>
  )
}
