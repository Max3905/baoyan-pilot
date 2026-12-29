import { createContext, useContext } from 'react'
import type { Answer, LocalData, Notice, Policy, Turn } from '../core/types.ts'
import type { Task } from '../core/plan.ts'

export type Page = 'home' | 'chat' | 'library'
export type Layer =
  | { type: 'profile'; advanced?: boolean; personal?: boolean }
  | { type: 'noticeList' }
  | { type: 'notice'; draft: Partial<Notice>; back?: 'noticeList' | 'document' }
  | { type: 'task'; task: Task; key: string }
  | { type: 'import' }
  | { type: 'document'; doc: Policy; index?: number }
  | { type: 'settings' }
  | { type: 'explain'; turn: Turn }
  | { type: 'confirm'; title: string; detail: string; label: string; run: () => void | Promise<void> }

export type Updater = (next: Partial<LocalData>, personal?: boolean) => void
export interface State {
  data: LocalData
  docs: Policy[]
  now: string
  demo: boolean
  demoMode: (enabled: boolean) => void
  update: Updater
  open: (layer: Layer | null) => void
  go: (page: Page) => void
  ask: (q: string, scope?: string) => void
  scope: string
  setScope: (s: string) => void
  turns: Turn[]
  clear: () => void
  attach: (id: string, ai: string) => void
  addDoc: (doc: Policy) => Promise<void>
  removeDoc: (doc: Policy) => Promise<void>
  restore: (data: LocalData, docs: Policy[]) => Promise<void>
  reminders: Notice[]
  toast: (text: string) => void
}

export const state = createContext<State | null>(null)
export const useApp = () => useContext(state)!
export const actionLabels: Record<NonNullable<Answer['action']>, string> = {
  profile: '编辑档案',
  import: '导入通知',
  plan: '查看计划',
  library: '去政策库',
}
