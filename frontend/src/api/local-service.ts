import { MODULE_BY_KEY } from '@/data/modules'
import { listRows, resetRows, saveRows } from '@/data/local-store'
import type {
  ActionResult,
  EntryRow,
  HandoffCredential,
  ModuleMeta,
  OverviewResult,
  PageResult,
} from '@/data/types'
import { domainFor } from '@/domain'
import {
  buildHandoffResult,
  credentialCsv,
  digestScope,
  getCredential,
  handoffStorage,
  listCredentials,
} from '@/domain/handoff'

// 会写进数据的「往回走」动作：命中就把这条记录标成异常态，看板上能一眼看出来。
const NEGATIVE_ACTIONS = ['撤回', '撤销', '作废', '拒绝', '驳回', '停用', '忽略', '下线', '回滚']

// 续办凭据校验隔离范围时，只取业务字段（剔除状态与系统字段）。
const SYSTEM_FIELDS = new Set(['id', 'status', 'pending', 'abnormal'])

export function moduleMeta(key: string): ModuleMeta {
  const meta = MODULE_BY_KEY.get(key)
  if (!meta) {
    throw new Error(`没有登记名为 ${key} 的业务模块`)
  }
  return meta
}

export function filterRows(rows: EntryRow[], filters: Record<string, string>): EntryRow[] {
  const pairs = Object.entries(filters).filter(([, value]) => value.trim() !== '')
  if (pairs.length === 0) {
    return rows
  }
  return rows.filter((row) =>
    pairs.every(([field, value]) => String(row[field] ?? '').includes(value.trim())),
  )
}

export function listEntries(key: string, filters: Record<string, string> = {}): PageResult {
  const matched = filterRows(listRows(key), filters)
  return { items: matched, total: matched.length, page: 1, size: matched.length }
}

export function createEntry(key: string, values: Record<string, string>): ActionResult {
  const meta = moduleMeta(key)
  const missing = domainFor(key).validate(values)
  if (missing.length) {
    return { ok: false, message: `缺少必填字段：${missing.join('、')}` }
  }
  const rows = listRows(key)
  const id = Math.max(0, ...rows.map((row) => Number(row.id) || 0)) + 1
  const entry: EntryRow = {
    id,
    ...Object.fromEntries(meta.fields.map((field) => [field, values[field]?.trim() ?? ''])),
    status: meta.statuses[0],
    pending: true,
    abnormal: false,
  }
  try {
    saveRows(key, [...rows, entry])
  } catch (error) {
    return { ok: false, message: storageMessage(error, '登记'), storageError: true }
  }
  return { ok: true, message: `${meta.entity}已登记` }
}

function storageMessage(error: unknown, verb: string): string {
  if (error instanceof DOMException && error.name === 'QuotaExceededError') {
    return `${verb}未能写入：站点存储容量已满，原记录保持原状态，可腾出空间后续办`
  }
  return error instanceof Error ? error.message : `${verb}写入失败，原记录保持原状态`
}

/** 计算一条记录当前业务范围，供凭据签发与续办核对。 */
export function entryScope(meta: ModuleMeta, row: EntryRow): Record<string, string> {
  const scope: Record<string, string> = {}
  for (const field of meta.fields) {
    if (!SYSTEM_FIELDS.has(field)) scope[field] = String(row[field] ?? '')
  }
  return scope
}

export function runAction(key: string, id: number, action: string): ActionResult {
  const meta = moduleMeta(key)
  const target = domainFor(key).actionTarget(action)
  if (!target) {
    return { ok: false, message: `${meta.entity}没有登记「${action}」这个动作` }
  }
  const rows = listRows(key)
  const index = rows.findIndex((row) => Number(row.id) === id)
  if (index < 0) {
    return { ok: false, message: `没有找到编号为 ${id} 的${meta.entity}` }
  }
  const hold = meta.hold
  if (hold && action === hold.action) {
    const link = rows[index][hold.match_field]
    if (!link || listRows(hold.source).some(row => row[hold.match_field] === link && row.status === hold.source_status)) {
      return { ok: false, message: hold.message }
    }
  }
  const lastStatus = meta.statuses[meta.statuses.length - 1]
  const updated: EntryRow = {
    ...rows[index],
    status: target,
    pending: target !== lastStatus && target !== '已确认',
    abnormal: NEGATIVE_ACTIONS.some((verb) => action.startsWith(verb)),
  }
  const next = [...rows]
  next[index] = updated
  try {
    // 原子落盘：抛错即整体失败，内存与存储都保留写入前的原状态。
    saveRows(key, next)
  } catch (error) {
    return { ok: false, message: storageMessage(error, action), storageError: true }
  }
  return { ok: true, message: `${meta.entity}已${action}，当前状态「${target}」` }
}

/**
 * 失败确认的接班办理：接班人持有效凭据，从原编号提交一次恢复。
 * 不另选记录、不修改隔离范围；沿用已核实的原确认请求完成办理。
 * 同一凭据重复提交不会产生第二笔确认，也不会误确认另一条记录。
 */
export function resumeWithCredential(
  code: string,
  by: string,
): ActionResult & { needsConfirmation?: boolean } {
  const credential = getCredential(code)
  if (!credential) {
    return { ok: false, message: `待办凭据 ${code} 不存在` }
  }
  if (credential.state === '已作废') {
    return { ok: false, message: `凭据 ${code} 已作废，不能再办理` }
  }
  const meta = moduleMeta(credential.moduleKey)
  const rows = listRows(credential.moduleKey)
  // 只定位原编号，不允许借凭据操作其他记录。
  const index = rows.findIndex((row) => Number(row.id) === credential.entryId)
  if (index < 0) {
    handoffStorage.appendAttempt(code, {
      at: new Date().toISOString(),
      by,
      result: '失败',
      reason: '原编号记录不存在',
    })
    return { ok: false, message: `原编号 ${credential.entryLabel} 的记录不存在` }
  }
  const current = rows[index]
  if (credential.state === '已完成') {
    // 幂等：已经办过就回传同一份结果，绝不重复确认第二笔。
    return {
      ok: true,
      message: `凭据 ${code} 已完成续办，原编号「${credential.entryLabel}」状态为「${current.status}」，无需重复办理`,
      needsConfirmation: false,
    }
  }
  const scope = entryScope(meta, current)
  if (digestScope(scope) !== credential.scopeDigest) {
    handoffStorage.appendAttempt(code, {
      at: new Date().toISOString(),
      by,
      result: '失败',
      reason: '隔离范围已被修改，凭据与现记录不一致',
    })
    return {
      ok: false,
      message: '隔离范围与凭据签发时不一致，已拒绝续办；请重新核实后再确认',
      storageError: false,
    }
  }
  const target = domainFor(credential.moduleKey).actionTarget(credential.action)
  if (!target) {
    return { ok: false, message: `原动作「${credential.action}」已不可用` }
  }
  // 记录已经是目标状态：直接把凭据收口为已完成，不制造第二次状态写入。
  if (current.status === target) {
    handoffStorage.markCompleted(code, by)
    return {
      ok: true,
      message: `原编号「${credential.entryLabel}」已是「${target}」，凭据 ${code} 收口完成`,
      needsConfirmation: false,
    }
  }
  const lastStatus = meta.statuses[meta.statuses.length - 1]
  const updated: EntryRow = {
    ...current,
    status: target,
    pending: target !== lastStatus && target !== '已确认',
    abnormal: NEGATIVE_ACTIONS.some((verb) => credential.action.startsWith(verb)),
  }
  const next = [...rows]
  next[index] = updated
  try {
    saveRows(credential.moduleKey, next)
  } catch (error) {
    handoffStorage.appendAttempt(code, {
      at: new Date().toISOString(),
      by,
      result: '失败',
      reason: storageMessage(error, '续办'),
    })
    return {
      ok: false,
      message: storageMessage(error, '续办'),
      storageError: true,
      needsConfirmation: true,
    }
  }
  handoffStorage.markCompleted(code, by)
  return {
    ok: true,
    message: `续办完成：原编号「${credential.entryLabel}」已按凭据确认，当前状态「${target}」`,
    needsConfirmation: false,
  }
}

export function resetModule(key: string): PageResult {
  resetRows(key)
  return listEntries(key)
}

function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value)
  if (/^[=+@-]/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}

/** 清单摘要：同一批数据摘要稳定，数据变化后摘要必然不同，便于比对两份清单。 */
export function rowsDigest(meta: ModuleMeta, rows: EntryRow[]): string {
  const body = rows
    .map((row) =>
      [
        row.id,
        ...meta.fields.map((field) => String(row[field] ?? '')),
        row.status,
        row.pending ? '1' : '0',
        row.abnormal ? '1' : '0',
      ].join('|'),
    )
    .join('\n')
  return digestScope({ body })
}

export function exportEntries(
  key: string,
  filters: Record<string, string> = {},
): { filename: string; content: string; digest: string } {
  const meta = moduleMeta(key)
  const rows = filterRows(listRows(key), filters)
  const digest = rowsDigest(meta, rows)
  const header = ['id', ...meta.fields, 'status', 'pending', 'abnormal', '记录摘要']
  const lines = [header.map(csvCell).join(',')]
  for (const row of rows) {
    const single: Record<string, string> = { id: String(row.id), status: String(row.status) }
    for (const field of meta.fields) single[field] = String(row[field] ?? '')
    lines.push(
      [
        row.id,
        ...meta.fields.map((field) => row[field] ?? ''),
        row.status,
        row.pending ? '是' : '否',
        row.abnormal ? '是' : '否',
        digestScope(single),
      ]
        .map(csvCell)
        .join(','),
    )
  }
  lines.push(['#清单摘要', digest, `生成于 ${new Date().toISOString()}`].map(csvCell).join(','))
  return { filename: `${meta.key}.csv`, content: `﻿${lines.join('\n')}`, digest }
}

export function downloadEntries(key: string, filters: Record<string, string> = {}): string {
  const { filename, content, digest } = exportEntries(key, filters)
  triggerDownload(filename, content)
  return digest
}

/** 接班人第一次下载续办结果：凭据状态与「仍需确认」一目了然。 */
export function downloadHandoffResult(moduleKey?: string, code?: string): string {
  let credentials = listCredentials(moduleKey)
  if (code) credentials = credentials.filter((item) => item.code === code)
  const content = credentialCsv(credentials)
  triggerDownload('handoff-result.csv', content)
  return digestScope({ body: content })
}

export function handoffResultFor(code: string) {
  const credential = getCredential(code)
  if (!credential) return null
  const entry =
    listRows(credential.moduleKey).find((row) => Number(row.id) === credential.entryId) ?? null
  return buildHandoffResult(credential, entry)
}

export function listHandoffs(moduleKey?: string): HandoffCredential[] {
  return listCredentials(moduleKey)
}

function triggerDownload(filename: string, content: string): void {
  if (typeof document === 'undefined') return
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  URL.revokeObjectURL(url)
}

export function loadOverview(): OverviewResult {
  const rows = allModuleRows()
  const modules = [...MODULE_BY_KEY.values()].map((meta) => {
    const entries = rows[meta.key] ?? []
    return {
      name: meta.name,
      created: entries.length,
      pending: entries.filter((row) => row.pending).length,
      abnormal: entries.filter((row) => row.abnormal).length,
    }
  })
  const cards = [
    { label: '业务模块', value: modules.length },
    { label: '登记总量', value: modules.reduce((sum, item) => sum + item.created, 0) },
    { label: '待处理', value: modules.reduce((sum, item) => sum + item.pending, 0) },
    { label: '异常量', value: modules.reduce((sum, item) => sum + item.abnormal, 0) },
  ]
  return { cards, modules }
}

function allModuleRows(): Record<string, EntryRow[]> {
  // 经数据层统一读取，保证 storage 事件作废缓存后概览也是最新的。
  const result: Record<string, EntryRow[]> = {}
  for (const meta of MODULE_BY_KEY.values()) {
    result[meta.key] = listRows(meta.key)
  }
  return result
}
