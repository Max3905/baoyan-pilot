import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
  ArrowRight,
  Check,
  ChevronDown,
  Database,
  Download,
  FileUp,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react'
import { defaultYear } from '../core/dates.ts'
import { rankPercent } from '../core/rank.ts'
import { initialData, parseBackup, download } from '../core/storage.ts'
import type { Profile, Metric } from '../core/types.ts'
import { metricLabels } from '../core/types.ts'
import { useApp } from './context.ts'
import { Modal } from './shared.tsx'

export function ProfileForm({ advanced, personal }: { advanced?: boolean; personal?: boolean }) {
  const { data, now, docs, open, update, toast, demo, demoMode } = useApp()
  const current = demo && personal ? null : data.profile
  const baseYear = defaultYear(now)
  const [year, setYear] = useState(current?.year || baseYear)
  const [school, setSchool] = useState(current?.school || '')
  const [college, setCollege] = useState(current?.college || '')
  const [more, setMore] = useState(!!advanced)
  const [targets, setTargets] = useState(current?.targets || [])
  const [target, setTarget] = useState('')
  const [error, setError] = useState('')
  const [scores, setScores] = useState<Profile['scores']>(current?.scores || {})
  const [ranks, setRanks] = useState({
    rank: String(current?.scores.rank ?? ''),
    assessment: String(current?.scores.assessment ?? ''),
  })
  const schools = [...new Set(docs.filter((d) => d.kind === 'home').map((d) => d.school))]
  const colleges = [
    ...new Set(
      docs
        .filter((d) => d.school === school.trim() && d.kind === 'home')
        .map((d) => d.college)
        .filter((c) => c && c !== '全校'),
    ),
  ]
  const choices = [...new Set(docs.filter((d) => d.kind === 'target').map((d) => d.school))].filter(
    (s) => !targets.includes(s),
  )
  const years = [...new Set([...Array.from({ length: 7 }, (_, i) => baseYear - 1 + i), year])].sort()
  const add = (name: string) => {
    if (name.trim() && !targets.includes(name.trim())) setTargets([...targets, name.trim()])
    setTarget('')
  }
  const save = (e: FormEvent) => {
    e.preventDefault()
    if (!school.trim() || !college.trim()) {
      setError('请填入本科院校和学院全称。')
      return
    }
    const list = [...new Set([...targets, target.trim()].filter(Boolean))]
    const normalizedScores = { ...scores }
    for (const key of ['rank', 'assessment'] as const) {
      const percent = rankPercent(ranks[key])
      if (ranks[key].trim() && percent === undefined) {
        setError(
          metricLabels[key].replace('前', '') +
            '请填 0 到 100 之间的正数（最多两位小数），或填名次/总人数，例如 18/120。名次不能超过总人数。',
        )
        setMore(true)
        return
      }
      normalizedScores[key] = percent
    }
    const profile = {
      year,
      school: school.trim(),
      college: college.trim(),
      targets: list,
      scores: normalizedScores,
    }
    if (demo && personal) demoMode(false)
    update({ profile }, personal)
    open(null)
    toast(current ? '档案与计划已更新' : '你的保研计划已生成')
  }
  return (
    <Modal title={current ? (demo ? '编辑示例档案' : '我的档案') : '定制我的计划'}>
      <p className="dialog-sub">
        {demo && current ? '仅体验用，退出示例后修改将丢弃。' : '先填这三项，其他信息可以以后再补。'}
      </p>
      <form className="form-stack" onSubmit={save}>
        <label className="field">
          <span>本科毕业年份</span>
          <select aria-label="本科毕业年份" value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {years.map((y) => (
              <option key={y} value={y}>
                {y} 届
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>本科院校</span>
          <input
            required
            maxLength={80}
            autoComplete="off"
            list="home-schools"
            placeholder="输入校名，例如哈尔滨理工大学"
            value={school}
            onChange={(e) => {
              setSchool(e.target.value)
              if (colleges.includes(college)) setCollege('')
            }}
          />
          <datalist id="home-schools">
            {schools.map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span>所在学院</span>
          <input
            required
            maxLength={80}
            list="home-colleges"
            placeholder="请输入学院全称，如自动化学院"
            value={college}
            onChange={(e) => setCollege(e.target.value)}
          />
          <datalist id="home-colleges">
            {colleges.map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
        </label>
        {colleges.length > 0 && !colleges.includes(college) && (
          <div className="tags">
            {colleges.map((c) => (
              <button type="button" key={c} onClick={() => setCollege(c)}>
                {c}
              </button>
            ))}
          </div>
        )}
        <button type="button" className="expand" aria-expanded={more} onClick={() => setMore(!more)}>
          <span>
            目标院校与成绩 <small>选填</small>
          </span>
          <ChevronDown className={more ? 'flip' : ''} size={18} />
        </button>
        <div hidden={!more}>
          <div className="form-stack">
            <div className="field">
              <label htmlFor="target-school">目标院校</label>
              <div className="inline-input">
                <input
                  id="target-school"
                  placeholder="输入校名，可以添加多所"
                  maxLength={80}
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      add(target)
                    }
                  }}
                />
                <button
                  type="button"
                  className="secondary"
                  aria-label="添加目标院校"
                  onClick={() => add(target)}
                >
                  <Plus size={18} />
                </button>
              </div>
              <div className="tags">
                {targets.map((name) => (
                  <button
                    type="button"
                    className="chosen"
                    key={name}
                    onClick={() => setTargets(targets.filter((t) => t !== name))}
                  >
                    {name}
                    <X size={14} />
                  </button>
                ))}
                {choices.slice(0, 4).map((name) => (
                  <button type="button" key={name} onClick={() => add(name)}>
                    <Plus size={13} />
                    {name}
                  </button>
                ))}
              </div>
            </div>
            <div className="score-grid">
              {(Object.keys(metricLabels) as Metric[]).map((key) => {
                if (key === 'rank' || key === 'assessment') {
                  const percentage = rankPercent(ranks[key])
                  return (
                    <label key={key} className="field">
                      <span>{metricLabels[key]}（%）</span>
                      <input
                        type="text"
                        maxLength={18}
                        placeholder="如 15 代表前 15%"
                        value={ranks[key]}
                        onChange={(e) => {
                          setError('')
                          setRanks({ ...ranks, [key]: e.target.value })
                        }}
                      />
                      <span className="field-note" aria-live="polite">
                        {percentage !== undefined && ranks[key].normalize('NFKC').includes('/')
                          ? '按前 ' + percentage + '% 记录'
                          : '也可填名次/总人数，如 18/120'}
                      </span>
                    </label>
                  )
                }
                return (
                  <label key={key} className="field">
                    <span>{metricLabels[key]}</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      placeholder={key === 'gpa' ? '如 3.5' : '0 到 710'}
                      max={key === 'gpa' ? 10 : 710}
                      min={0}
                      step={key.startsWith('cet') ? 1 : 0.01}
                      value={scores[key] ?? ''}
                      onInvalid={() => setMore(true)}
                      onChange={(e) =>
                        setScores({
                          ...scores,
                          [key]: e.target.value === '' ? undefined : e.target.valueAsNumber,
                        })
                      }
                    />
                  </label>
                )
              })}
            </div>
            <p className="field-note">请使用本院认定的排名和绩点。仅对照文件中明确的指标，不预测录取概率。</p>
          </div>
        </div>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="local-note">
          <ShieldCheck size={16} />
          档案只保存在此浏览器，不需要姓名或学号。
        </div>
        <div className="actions spread">
          <button type="button" className="text-btn muted-link" onClick={() => open({ type: 'settings' })}>
            <Database size={16} />
            数据管理
          </button>
          <button className="primary" type="submit">
            {current ? '保存修改' : '生成我的计划'}
            {current ? <Check size={18} /> : <ArrowRight size={18} />}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function Settings() {
  const { data, docs, restore, open, now, toast, demo } = useApp()
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const local = docs.filter((doc) => doc.importedAt)
  const backup = () => {
    download(
      '保研航线-' + now.slice(0, 10) + '.json',
      JSON.stringify({ version: 1, data, docs: local }),
      'application/json',
    )
    toast('已导出备份，请妥善保管')
  }
  const load = async (file?: File) => {
    if (!file) return
    try {
      if (file.size > 100 * 1024 * 1024) throw new Error()
      const copy = parseBackup(await file.text())
      open({
        type: 'confirm',
        title: '恢复本地备份？',
        detail:
          '将用备份中的档案、' +
          copy.docs.length +
          ' 份文件和 ' +
          copy.data.notices.length +
          ' 条提醒替换当前数据。替换前请确认已备份。',
        label: '确认恢复',
        run: async () => {
          await restore(copy.data, copy.docs)
          toast('已恢复备份')
        },
      })
    } catch {
      setError('无法识别这份备份。请使用本应用导出的 JSON 文件（100 MB 以内）。')
    } finally {
      if (input.current) input.current.value = ''
    }
  }
  return (
    <Modal title="数据管理">
      <p className="dialog-sub">
        档案、进度、提醒和导入的政策文字只保存在此浏览器。换设备或清理浏览器前，记得导出备份。对话仅在当前页面保留。
      </p>
      {demo ? (
        <button className="secondary" onClick={() => open(null)}>
          退出示例后再管理个人数据
        </button>
      ) : (
        <div className="form-stack">
          <p className="notice-box">
            备份包含你填写的成绩和导入的文件正文，请保存在个人设备。请勿导入身份证、成绩单等个人材料。
          </p>
          <button className="secondary" onClick={backup}>
            <Download size={17} />
            导出我的备份
          </button>
          <button className="secondary" onClick={() => input.current?.click()}>
            <FileUp size={17} />
            从备份恢复
          </button>
          <input
            ref={input}
            type="file"
            hidden
            accept=".json"
            onChange={(e) => void load(e.target.files?.[0])}
          />
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button
            className="danger-link"
            onClick={() =>
              open({
                type: 'confirm',
                title: '清空此浏览器中的数据？',
                detail:
                  '将清空档案、任务进度、个人提醒、问答和全部导入文件。内置官网摘要保留。此操作无法撤销。',
                label: '确认清空',
                run: async () => {
                  await restore(initialData(), [])
                  toast('本机数据已清空')
                },
              })
            }
          >
            <Trash2 size={16} />
            清空我的数据
          </button>
        </div>
      )}
    </Modal>
  )
}
