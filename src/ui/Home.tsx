import { useState } from 'react'
import {
  ArrowRight,
  Bell,
  BookOpenCheck,
  CalendarDays,
  Check,
  ChevronRight,
  CircleCheck,
  ClipboardCheck,
  Flag,
  GraduationCap,
  Info,
  ListChecks,
  Map,
  Play,
  Route,
  School,
  Settings2,
  Sparkles,
} from 'lucide-react'
import type { Task } from '../core/plan.ts'
import { plan, stageIndex, starterTasks } from '../core/plan.ts'
import { countdown, defaultYear, displayTime, instant, validTime } from '../core/dates.ts'
import { matchHome, scoreComparison } from '../core/search.ts'
import type { Policy } from '../core/types.ts'
import { useApp } from './context.ts'
import { AddNotice, AskCard, CheckButton, Modal } from './shared.tsx'

export function Home() {
  const { data, docs, now, open, demoMode, demo, reminders, update, go, toast } = useApp()
  const { profile, completed } = data
  const stages = plan(
    profile || { year: defaultYear(now), school: '', college: '', targets: [], scores: {} },
    docs,
  )
  const current = stageIndex(stages, now)
  const [view, setView] = useState<number | null>(null)
  const selected = view ?? current
  const stage = stages[selected]
  const date = new Date(now.slice(0, 10) + 'T12:00:00Z')
  const day = now.slice(5, 10).split('-').map(Number)
  const greeting = day[0] + '月' + day[1] + '日　星期' + '日一二三四五六'[date.getUTCDay()]
  const tasks = profile || view !== null ? stage.tasks : starterTasks
  const keys = tasks.map(
    (t) => (profile ? profile.year + ':' + profile.school + profile.college + ':' : 'guide:') + t.id,
  )
  const done = keys.filter((k) => completed.includes(k)).length
  const next = tasks.findIndex((_, i) => !completed.includes(keys[i]))
  const notices = reminders.filter(
    (n) => !n.done && validTime(n.at) && n.at >= now && !n.id.startsWith('phase-'),
  )
  const visible = [...notices, ...reminders.filter((n) => n.id.startsWith('phase-') && !n.done)].sort(
    (a, b) => a.at.localeCompare(b.at),
  )
  const ruleIcon = [ClipboardCheck, School, Flag]
  const seeTask = (i: number) => {
    if (!profile && view == null) {
      if (i === 1) go('library')
      else open({ type: 'profile', advanced: i === 2 })
    } else open({ type: 'task', task: tasks[i], key: keys[i] })
  }
  const mark = (i: number) => {
    if (!profile && i === 0 && view == null) {
      seeTask(i)
      return
    }
    const key = keys[i]
    const checked = completed.includes(key)
    update({ completed: checked ? completed.filter((k) => k !== key) : [...completed, key] })
    if (!checked) toast('已完成，可再次点击撤销')
  }
  const switchStage = (i: number) => {
    setView(i)
    if (window.innerWidth < 760) document.getElementById('tasks')?.scrollIntoView({ block: 'start' })
  }
  return (
    <div className="home">
      {demo && (
        <div className="demo-bar">
          <Info size={17} /> 示例档案 · 进度不会写入个人档案
          <button onClick={() => demoMode(false)}>退出示例</button>
        </div>
      )}
      <section className="hero">
        <div aria-hidden="true" className="sky" />
        <div className="hero-copy">
          <div className="date-row">
            <CalendarDays size={16} />
            {greeting}
            {profile && (
              <>
                <i />
                {profile.year} 届 · {stages[current].name}
              </>
            )}
          </div>
          <h1>
            {profile ? (
              stages[current].headline
            ) : (
              <>
                保研，<span>从哪一步开始？</span>
              </>
            )}
          </h1>
          <p>{profile ? stages[current].hint : '填一份简单的档案，获取适合你的保研计划。'}</p>
          <div className="hero-actions">
            {!profile ? (
              <>
                <button className="primary" onClick={() => open({ type: 'profile' })}>
                  定制我的计划 <ArrowRight size={18} />
                </button>
                <button
                  className="see-demo"
                  onClick={() => {
                    setView(null)
                    demoMode(true)
                  }}
                >
                  <Play size={15} fill="currentColor" />
                  看看示例
                </button>
              </>
            ) : (
              <>
                <button
                  className="primary"
                  onClick={() => {
                    if (demo) open({ type: 'profile', personal: true })
                    else if (next >= 0 && selected === current) seeTask(next)
                    else if (selected !== current) setView(null)
                    else open({ type: 'noticeList' })
                  }}
                >
                  {demo
                    ? '创建我的档案'
                    : selected !== current
                      ? '回到当前阶段'
                      : next >= 0
                        ? '开始下一项'
                        : '查看提醒'}{' '}
                  <ArrowRight size={18} />
                </button>
                <button className="see-demo" onClick={() => open({ type: 'profile', advanced: true })}>
                  <Settings2 size={17} />
                  {demo ? '调整示例' : '调整档案'}
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      {visible.length > 0 &&
        (visible[0].at <= now.slice(0, 10) + 'T23:59' ||
          instant(visible[0].at) - instant(now) <= 604800000) && (
          <button className="due-bar" onClick={() => open({ type: 'noticeList' })}>
            <Bell size={18} />
            <b>{countdown(visible[0].at, now)}</b>
            <span>{visible[0].title}</span>
            <ChevronRight size={17} />
          </button>
        )}

      <div className="dashboard">
        <section className="card tasks-card" id="tasks">
          <div className="section-title">
            <h2>
              <ListChecks size={23} />
              {!profile && view === null
                ? '保研起步清单'
                : selected === current && profile
                  ? '本阶段任务'
                  : stage.name + '清单'}
            </h2>
            <div className="progress-group" aria-label={'已完成 ' + done + ' 项，共 ' + tasks.length + ' 项'}>
              <span>
                <b>{done}</b> / {tasks.length}
              </span>
              <progress max={tasks.length} value={done} />
            </div>
          </div>
          <div className="task-list">
            {tasks.map((task, i) => {
              const Icon = ruleIcon[i]
              const checked = completed.includes(keys[i])
              return (
                <div className={'task-row' + (checked ? ' done' : '')} key={keys[i]}>
                  <CheckButton title={task.title} done={checked} onClick={() => mark(i)} />
                  <button className="task-main" onClick={() => seeTask(i)}>
                    <span className="task-copy">
                      <strong>{task.title}</strong>
                      <small>{task.hint}</small>
                    </span>
                    <span className={'type-tag color-' + i}>
                      <Icon size={14} />
                      {profile || view !== null
                        ? {
                            ask: '查政策',
                            library: '查文件',
                            profile: '个人档案',
                            targets: '选院校',
                            import: '导入',
                            remind: '提醒',
                          }[task.action]
                        : ['个人档案', '本校推荐', '院校接收'][i]}
                    </span>
                    <ChevronRight size={18} />
                  </button>
                </div>
              )
            })}
          </div>
          {view !== null && (
            <button className="text-btn reset-stage" onClick={() => setView(null)}>
              返回{profile ? '当前阶段' : '起步清单'}
            </button>
          )}
        </section>
        <AskCard />
      </div>

      {profile && <SchoolLinks />}
      <section className="card route-card">
        <div className="section-title">
          <h2>
            <Route size={22} />
            保研路线图
          </h2>
          <span className="aside-text">{profile ? '点击阶段切换任务' : '点选阶段，预览任务'}</span>
        </div>
        <div className="timeline">
          {stages.map((s, i) => (
            <button
              key={s.key}
              aria-pressed={i === selected && (!!profile || view !== null)}
              className={
                (i === selected && (profile || view !== null) ? 'chosen ' : '') +
                (profile && current > i ? 'passed ' : '')
              }
              onClick={() => switchStage(i)}
            >
              <span className="marker">{profile && current > i ? <Check size={13} /> : i + 1}</span>
              <span className="station">
                <strong>{s.name}</strong>
                <small>
                  {s.period}
                  {profile && current === i ? ' · 当前' : ''}
                </small>
              </span>
            </button>
          ))}
        </div>
        <div className="timeline-note">按常见四年制本科节奏规划，实际时间以当届通知为准。</div>
      </section>

      <section className="card notices-card">
        <div className="section-title">
          <h2>
            <Bell size={21} />
            近期提醒
          </h2>
          <AddNotice />
        </div>
        {!visible.length && <p className="subtle">还没有待办。可以手动添加提醒，也可以从通知中提取日期。</p>}
        {visible.slice(0, 3).map((n) => (
          <button className="simple-row" key={n.id} onClick={() => open({ type: 'noticeList' })}>
            <time>{displayTime(n.at)}</time>
            <span>{n.title}</span>
            <ChevronRight size={16} />
          </button>
        ))}
        <button className="text-btn" onClick={() => open({ type: 'noticeList' })}>
          管理提醒和日历 <ChevronRight size={16} />
        </button>
      </section>
    </div>
  )
}

function SchoolLinks() {
  const { data, docs, open, ask } = useApp()
  const p = data.profile
  if (!p) return null
  const groups = [
    { name: p.school + ' · ' + p.college, files: docs.filter((d) => matchHome(d, p)), home: true },
    ...p.targets.map((name) => ({
      name,
      files: docs.filter((d) => d.kind === 'target' && d.school === name),
      home: false,
    })),
  ]
  const order = (d: Policy) => (d.year === p.year ? 10000 : d.year || 0) + (d.importedAt ? 1 : 0)
  return (
    <section className="card links-card">
      <div className="section-title">
        <h2>
          <School size={21} />
          我的院校
        </h2>
        <button className="text-btn" onClick={() => open({ type: 'profile', advanced: true })}>
          <Settings2 size={15} />
          调整目标
        </button>
      </div>
      {groups.map((g) => {
        const list = g.files.sort((a, b) => order(b) - order(a))
        const current = list.filter((d) => d.year === p.year)
        const group = current.length ? current : list.filter((d) => d.year === list[0]?.year)
        return (
          <div key={(g.home ? 'home' : 'target') + g.name} className="school">
            <div className="school-head">
              <span className={'badge ' + (g.home ? 'home' : 'target')}>
                {g.home ? '本校推荐' : '院校接收'}
              </span>
              <strong>{g.name}</strong>
            </div>
            {group.map((doc) => {
              const checks = doc.passages.flatMap((h, index) =>
                scoreComparison({ ...h, index, policy: doc }, p),
              )
              const note = !current.length
                ? doc.year
                  ? doc.year + ' 届参考，尚缺本届通知'
                  : '届别待核对'
                : p.year + ' 届文件'
              return (
                <div className="school-info" key={doc.id}>
                  <div>
                    <p>
                      {note}
                      {' · '}
                      {doc.college || doc.title}
                    </p>
                    {checks.length > 0 && <small>{checks.join('。')}。仅核对已整理的单项条件。</small>}
                    {doc.review && current.length > 0 && <small>{doc.passages[doc.review.index].text}</small>}
                  </div>
                  <div className="school-ops">
                    <button className="text-btn" onClick={() => open({ type: 'document', doc })}>
                      看文件
                    </button>
                    <button
                      className="text-btn"
                      onClick={() =>
                        ask(
                          g.home
                            ? doc.review
                              ? '成绩和成果什么时候截止？'
                              : '文件要点有哪些？'
                            : '申请需要哪些材料？',
                          doc.id,
                        )
                      }
                    >
                      {g.home ? '查要点' : '查材料'}
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              )
            })}
            {!group.length && (
              <div className="school-info">
                <p>还没有对应的{g.home ? '学院推荐细则' : '接收通知'}，可从官网复制后导入。</p>
                <button className="text-btn" onClick={() => open({ type: 'import' })}>
                  导入通知 <ChevronRight size={14} />
                </button>
              </div>
            )}
          </div>
        )
      })}
    </section>
  )
}

export function TaskView({ task, taskKey }: { task: Task; taskKey: string }) {
  const { data, ask, update, open, go, toast } = useApp()
  const done = data.completed.includes(taskKey)
  const actions = {
    profile: ['完善档案', GraduationCap],
    library: ['去政策库', BookOpenCheck],
    ask: ['查询相关政策', Sparkles],
    import: ['导入文件', BookOpenCheck],
    remind: ['添加提醒', Bell],
    targets: ['添加目标院校', Map],
  } as const
  const [label, Icon] = actions[task.action]
  const act = () => {
    if (task.action === 'library') go('library')
    else if (task.action === 'remind') open({ type: 'notice', draft: { title: task.title } })
    else if (task.action === 'ask' && task.question) ask(task.question)
    else if (task.action === 'import') open({ type: 'import' })
    else open({ type: 'profile', advanced: true })
  }
  return (
    <Modal title={task.title}>
      <p className="dialog-sub">建议按以下顺序准备</p>
      <ol className="steps">
        {task.steps.map((s, i) => (
          <li key={s}>
            <span>{i + 1}</span>
            {s}
          </li>
        ))}
      </ol>
      <div className="actions">
        <button className="secondary" onClick={act}>
          <Icon size={17} />
          {label}
        </button>
        <button
          className="primary"
          onClick={() => {
            update({
              completed: done ? data.completed.filter((k) => k !== taskKey) : [...data.completed, taskKey],
            })
            toast(done ? '已撤销完成' : '已标记完成')
            open(null)
          }}
        >
          <CircleCheck size={17} />
          {done ? '撤销完成' : '标记完成'}
        </button>
      </div>
    </Modal>
  )
}
