import { addDays, defaultYear } from './dates.ts'
import type { Notice, Policy, Profile } from './types.ts'

export type TaskAction = 'profile' | 'library' | 'ask' | 'import' | 'remind' | 'targets'
export interface Task {
  id: string
  title: string
  hint: string
  steps: string[]
  action: TaskAction
  question?: string
}

export interface Stage {
  key: string
  period: string
  name: string
  headline: string
  hint: string
  start: string
  tasks: Task[]
}

export function exampleProfile(now: string): Profile {
  return {
    year: defaultYear(now),
    school: '哈尔滨理工大学',
    college: '自动化学院',
    targets: ['江南大学', '上海交通大学'],
    scores: { rank: 16, gpa: 3.4, cet6: 452 },
  }
}

export const starterTasks: Task[] = [
  {
    id: 'start',
    title: '建立你的保研档案',
    hint: '填写毕业年份、学校和学院',
    action: 'profile',
    steps: ['用预计本科毕业的年份填写届别。', '填写学校和所在学院的全称。成绩和目标学校可以以后再补。'],
  },
  {
    id: 'find',
    title: '查清本校推免条件',
    hint: '找到学院细则，核对排名和加分规则',
    action: 'library',
    steps: ['在政策库里搜索本科院校。', '确认学院和毕业届别，优先核对当届通知。找不到时可以导入官网文件。'],
  },
  {
    id: 'target',
    title: '选出想去的目标院校',
    hint: '比较接收条件，记下预报名时间',
    action: 'targets',
    steps: [
      '先选研究方向，再看对应学院招收的专业。',
      '比较报名条件、材料和考核方式。每份预报名通知都要单独确认时间。',
    ],
  },
]

function task(
  id: string,
  title: string,
  hint: string,
  steps: string[],
  action: TaskAction,
  question?: string,
): Task {
  return { id, title, hint, steps, action, question }
}

export function plan(profile: Profile, policies: Policy[]): Stage[] {
  const y = profile.year - 1
  const home = policies.filter(
    (p) =>
      p.kind === 'home' &&
      p.school === profile.school &&
      (p.college === profile.college || p.college === '全校'),
  )
  const current = home.some((p) => p.year === profile.year && p.college === profile.college)
  const updated = profile.year >= 2028
  const target = profile.targets[0]
  const track = task(
    'rule',
    current ? '核对本届推免细则' : '找到本院的推免细则',
    current
      ? '对照成绩、外语和补考要求'
      : home.some((p) => p.year === profile.year)
        ? '已收录校级通知，别忘了补充学院细则'
        : home.length
          ? '已收录其他届别，先查评分方式，再等本届通知'
          : '在学院官网查找，再导入政策库',
    [
      '在教务处和学院官网查找“推荐优秀应届本科毕业生免试攻读研究生”或“推免实施细则”。',
      '先确认学院、届别、适用专业，再查哪几学期、哪些课程计入排名，有没有补考或外语限制。',
      '往届规则只适合帮助准备。当届文件发布后，重新核对日期和条件。',
    ],
    home.length ? 'ask' : 'import',
    home.some((p) => p.year === profile.year && p.review)
      ? '我院的成绩和成果认定什么时候截止？'
      : '我院的推免申请条件是什么？',
  )
  const results = task(
    'rank',
    profile.scores.rank ? '对照专业排名找差距' : '确认你的专业排名',
    profile.scores.rank
      ? '已填专业前 ' + profile.scores.rank + '%，核对学校的计算口径'
      : '确认排名范围、绩点和学分权重',
    [
      '向学院教学办确认是按专业还是年级排名，是否只看必修课、首次成绩。',
      '把官方排名换算成百分比，记录在档案里。只录入数值，无需上传成绩单。',
      '列出学分较高、还有提升空间的课程，每周复盘一次。',
    ],
    profile.scores.rank && home.length ? 'ask' : 'profile',
    '我的排名能保研吗？',
  )
  const shortlist = task(
    'choose',
    target ? '核对' + target + '的接收要求' : '列一份目标院校清单',
    target ? '对照外语、专业限制和申请材料' : '从方向匹配的两三所学校开始',
    [
      '查找招生专业目录，区分学硕、专硕、直博和专项。',
      '核实对应学院接收细则、导师方向与培养地点。',
      '把准备申请的学校写入档案，后续按学校分别确认预报名。',
    ],
    target ? 'ask' : 'targets',
    target + '接收推免需要哪些条件？',
  )
  const materials = task(
    'files',
    '整理第一版申请材料',
    '成绩证明、简历和项目成果分开存放',
    [
      '申请一份成绩与排名证明，确认盖章、生效期和补开方式。',
      '写一页简历。每个项目写清任务、自己完成的部分和可验证的结果。',
      '把英语、论文、获奖凭证按时间归档。按目标学院通知核验文件顺序和大小，个人证件不要导入政策库。',
    ],
    target ? 'ask' : 'library',
    target + '要交什么申请材料？',
  )
  const practice = task(
    'practice',
    '做一次模拟面试',
    '练习自我介绍、项目追问和专业基础',
    [
      '用一分钟介绍研究兴趣和有代表性的经历。',
      '逐项解释项目中的问题、方法、个人贡献和结果。',
      '和同学模拟追问，记录答不清的专业概念，回到教材复习。',
    ],
    'remind',
  )
  const eligibility = task(
    'local',
    '确认本校推荐资格',
    '跟进申请、材料审核、名单公示和异议期限',
    [
      '核对学院推荐办法，按指定入口或地点提交材料，保留回执。',
      '留意学院和学校公示，有误时在规定期限内反馈。',
      '登录研招网核对最终备案的推荐资格。',
    ],
    'ask',
    '本校推荐需要交什么材料？',
  )
  const appointments = task(
    'apply',
    '核查每所院校的报名时间',
    '分别设置预报名、复试和回复提醒',
    [
      '逐个打开学院通知，找到截止时间、系统入口及附件。',
      '区分预报名和研招网正式填报，前者不能替代后者。',
      '按各通知的准确时间添加提醒，提交后保留报名编号。',
    ],
    'remind',
  )
  const portal = task(
    'portal',
    '核对研招网填报安排',
    '查资格、填志愿，确认复试与待录取',
    [
      '登录全国推免服务系统，查看资格和当年开放时间。',
      '核实志愿信息后提交，关注每个招生单位规定的回复期限。',
      '接受待录取前再确认学校、专业、项目和培养地点。',
    ],
    'ask',
    '研招网怎么填报志愿，什么时候确认待录取？',
  )
  return [
    {
      key: 'base',
      period: '大一至大二',
      name: '打好基础',
      start: y - 3 + '-09-01',
      headline: '先弄清保研看什么',
      hint: '看懂学院的评分方式，再分配学习和项目时间。',
      tasks: [
        track,
        results,
        task(
          'explore',
          '做一个能讲清楚的小项目',
          '选一门喜欢的课，试着解决一个具体问题',
          [
            '先复现课程实验，说明原理和测试方法。',
            '换一个参数或场景，记录结果与局限。',
            '保存代码、实验记录和自己负责的部分，后续及时归档。',
          ],
          'remind',
        ),
      ],
    },
    {
      key: 'check',
      period: '大三上',
      name: '定位目标',
      start: y - 1 + '-09-01',
      headline: '先看差距，再定目标',
      hint: '对照学院要求，看看哪些条件已经具备，哪些还需要准备。',
      tasks: [track, results, shortlist],
    },
    {
      key: 'prepare',
      period: '大三下',
      name: '准备材料',
      start: y + '-02-01',
      headline: '把经历变成申请材料',
      hint: '按目标院校的要求整理证明、简历和项目介绍。',
      tasks: [
        shortlist,
        materials,
        task(
          'camp',
          '关注夏令营和开放日',
          '订好查收通知的时间，留意不同的报名入口',
          [
            '查看目标学院官网的招生动态。',
            '确认活动与推免接收的关系，有些活动只做学术交流。',
            '按通知核对报名和推荐信时间。',
          ],
          'remind',
        ),
      ],
    },
    {
      key: 'summer',
      period: updated ? '大三春末' : '大三暑假',
      name: updated ? '核实时间' : '夏令营',
      start: y + (updated ? '-05-01' : '-06-01'),
      headline: '先核实校内遴选时间',
      hint: '提前查清成绩与成果认定期限，再安排各校的申请。',
      tasks: [updated ? eligibility : appointments, practice, materials],
    },
    {
      key: 'apply',
      period: updated ? '大三暑期' : '大四初',
      name: '推荐与接收',
      start: y + (updated ? '-06-01' : '-08-01'),
      headline: '别漏掉任何一个入口',
      hint: '同时跟进本校推荐、目标学院接收和全国系统的安排。',
      tasks: [eligibility, appointments, portal],
    },
    {
      key: 'confirm',
      period: '大四后续',
      name: '确认结果',
      start: y + (updated ? '-10-01' : '-11-01'),
      headline: '确认录取和后续安排',
      hint: '先查看系统状态，再逐项核实学校的后续要求。',
      tasks: [
        task(
          'offer',
          '确认系统中的录取状态',
          '未确认或状态异常，及时联系招生办',
          [
            '查看全国推免服务系统的记录，核对接收单位和专业。',
            '如果申请没有落实，尽快与学院沟通其他升学安排，不要默认还能补填。',
          ],
          'ask',
          '待录取能同时确认多个吗？',
        ),
        task(
          'post',
          '跟进接收单位后续通知',
          '有录取结果后，核对体检、政审与调档',
          ['查看学校研究生院及录取学院的网站和邮件。', '按要求核对收件地址，记录需提交材料和时间。'],
          'remind',
        ),
        task(
          'graduate',
          '核对本科毕业要求',
          '检查学分、毕业设计和学位要求',
          ['与教务老师核对剩余学分及毕业要求。', '查看接收单位是否有成绩、毕业或学位附加条件。'],
          'remind',
        ),
      ],
    },
  ]
}

export function stageIndex(stages: Stage[], now: string) {
  return Math.max(
    0,
    stages.findLastIndex((stage) => stage.start <= now.slice(0, 10)),
  )
}

export function suggestedNotices(stages: Stage[], now: string, profile: Profile, docs: Policy[]): Notice[] {
  const next = stages.filter((s) => s.start >= now.slice(0, 10))
  const general = next.map((s) => ({
    id: 'phase-' + profile.year + '-' + s.key,
    title: '进入' + s.name + '阶段，' + s.tasks[0].title,
    at: s.start + 'T09:00',
    note: '个人规划建议，实际日期以当届通知为准。',
  }))
  const school = docs.flatMap((p) => {
    if (
      !p.review ||
      p.importedAt ||
      p.year !== profile.year ||
      p.school !== profile.school ||
      (p.college !== profile.college && p.college !== '全校') ||
      p.kind !== 'home'
    )
      return []
    const day = p.review.day + 'T09:00'
    if (day.slice(0, 10) < now.slice(0, 10)) return []
    const review = p.review
    return [addDays(day, -7), day]
      .filter((at) => at.slice(0, 10) >= now.slice(0, 10))
      .map((at) => ({
        id: 'phase-review-' + p.id + '-' + at.slice(0, 10),
        title: (at === day ? '今日再确认 · ' : '提前一周 · ') + p.school + ' · ' + review.title,
        at,
        sourceId: p.id,
        note: '个人复核建议。' + p.passages[review.index].text + ' ' + p.url,
      }))
  })
  return [...general, ...school]
}

export function reminderTime(now: string) {
  return addDays(now, 1).slice(0, 10) + 'T09:00'
}
