/** 工作台的记录、分页结果与操作回执。 */

export type EntryRow = {
  id: number
  status: string
  pending: boolean
  abnormal: boolean
  [field: string]: string | number | boolean
}

export type ModuleMeta = {
  key: string
  name: string
  entity: string
  desc: string
  fields: string[]
  statuses: string[]
  actions: string[]
  actionTargets: Record<string, string>
  hold?: { action: string; source: string; match_field: string; source_status: string; message: string } | null
  metrics: string[]
}

export type PageResult = {
  items: EntryRow[]
  total: number
  page: number
  size: number
}

export type ActionResult = {
  ok: boolean
  message: string
  /** 写入失败但尚未落盘的确认会留下待办凭据号，便于跨窗口接班续办。 */
  credentialCode?: string
  /** 容量异常导致的写入失败为 true，调用方应提示而非改状态。 */
  storageError?: boolean
}

export type OverviewResult = {
  cards: { label: string; value: number }[]
  modules: { name: string; created: number; pending: number; abnormal: number }[]
}

/**
 * 待办凭据：原操作者在确认请求前取得，指向原编号、当次已核实的
 * 隔离范围与原操作者，写入独立存储键，另一窗口在存储写满期间也能读回。
 */
export type HandoffCredential = {
  /** 凭据编号，例如 HD-20261209-0001 */
  code: string
  moduleKey: string
  /** 原记录编号 */
  entryId: number
  /** 原编号（隔离标识），与记录字段一致，便于人工核对 */
  entryLabel: string
  /** 当次已核实的隔离范围摘要，范围被改动后续办将被拒绝 */
  scopeDigest: string
  /** 凭据签发时记录的隔离范围原文 */
  scope: Record<string, string>
  operator: string
  action: string
  targetStatus: string
  createdAt: string
  /** 已发起确认但未写入：待恢复；已成功续办：已完成；被作废：已作废 */
  state: '待恢复' | '已完成' | '已作废'
  /** 历次办理尝试，含失败原因，清单可如实展示失败状态 */
  attempts: HandoffAttempt[]
  /** 续办完成的时刻，未完成时为空 */
  completedAt: string | null
  /** 完成续办的窗口/接班人 */
  completedBy: string | null
}

export type HandoffAttempt = {
  at: string
  by: string
  result: '失败' | '完成' | '作废'
  reason: string
}

/** 续办结果：接班人第一次下载即可看出是否仍需要确认。 */
export type HandoffResult = {
  credential: HandoffCredential
  /** true 表示该原编号仍是待办理，需要有权限的人再确认 */
  needsConfirmation: boolean
  entry: EntryRow | null
}
