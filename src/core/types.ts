export const kindLabels = {
  home: '本校推荐',
  target: '院校接收',
  national: '全国系统',
} as const

export type Kind = keyof typeof kindLabels
export type Topic =
  '资格' | '成绩' | '英语' | '加分' | '材料' | '时间' | '名额' | '复试' | '录取' | '流程' | '专业'
export type Metric = 'rank' | 'assessment' | 'gpa' | 'cet4' | 'cet6'
export const metricLabels: Record<Metric, string> = {
  rank: '专业排名前',
  assessment: '综测排名前',
  gpa: '平均绩点',
  cet4: '英语四级',
  cet6: '英语六级',
}

export interface Profile {
  year: number
  school: string
  college: string
  targets: string[]
  scores: Partial<Record<Metric, number>>
}

export interface Passage {
  section: string
  text: string
  tags?: Topic[]
  // Only manually reviewed summaries can have machine-comparable thresholds.
  criteria?: Partial<Record<Metric, number>>
}

export interface Policy {
  id: string
  title: string
  kind: Kind
  school: string
  college: string
  year: number | null
  url?: string
  aliases?: string[]
  review?: { day: string; title: string; index: number }
  passages: Passage[]
  importedAt?: string
}

export interface Notice {
  id: string
  title: string
  // Wall time in Asia/Shanghai, to minute precision.
  at: string
  sourceId?: string
  note?: string
  done?: boolean
}

export interface LocalData {
  profile: Profile | null
  notices: Notice[]
  completed: string[]
  notifications: boolean
}

export interface Evidence extends Passage {
  policy: Policy
  index: number
}

export interface Answer {
  text: string
  evidence: Evidence[]
  note?: string
  action?: 'profile' | 'import' | 'plan' | 'library'
  label: string
}

export interface Turn {
  id: string
  question: string
  answer: Answer
  scope?: string
  ai?: string
}
