import { readKey, tryWriteKey, writeKey } from '@/data/local-store'
import type { EntryRow, HandoffAttempt, HandoffCredential, HandoffResult } from '@/data/types'

// 凭据与业务清单分键存放：写满演练前已签发的凭据，
// 在业务键无法写入期间仍可被另一窗口独立读回。
const HANDOFF_KEY = 'script-guard-desk:handoffs'

export function currentOperator(): string {
  if (typeof window === 'undefined') return '接班人'
  const key = 'script-guard-desk:operator'
  let operator = window.localStorage.getItem(key)
  if (!operator) {
    operator = `操作员-${Math.random().toString(36).slice(2, 8)}`
    try {
      window.localStorage.setItem(key, operator)
    } catch {
      /* 存储满时用本次会话内的临时名 */
    }
  }
  return operator
}

/** 隔离范围摘要：范围任一字段被改动，摘要就对不上，续办拒绝执行。 */
export function digestScope(scope: Record<string, string>): string {
  const canonical = Object.keys(scope)
    .sort()
    .map((name) => `${name}=${String(scope[name] ?? '').trim()}`)
    .join('\n')
  // FNV-1a 32 位，输出 8 位十六进制；纯本地工具，无需抗碰撞强度。
  let hash = 0x811c9dc5
  for (let i = 0; i < canonical.length; i += 1) {
    hash ^= canonical.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  const hex = (hash >>> 0).toString(16).padStart(8, '0')
  return `sha1x:${hex}`
}

function loadAll(): HandoffCredential[] {
  const stored = readKey<HandoffCredential[]>(HANDOFF_KEY) ?? []
  // 写满期间落不了盘的凭据/失败尝试保留在内存里，与已持久化凭据合并呈现。
  if (pendingOverlay.size === 0) return stored
  const merged = stored.map((item) =>
    pendingOverlay.has(item.code) ? mergeOverlay(item, pendingOverlay.get(item.code) as HandoffCredential) : item,
  )
  const known = new Set(merged.map((item) => item.code))
  for (const [code, item] of pendingOverlay) {
    if (!known.has(code)) merged.push(item)
  }
  return merged
}

const pendingOverlay = new Map<string, HandoffCredential>()

function mergeOverlay(base: HandoffCredential, overlay: HandoffCredential): HandoffCredential {
  return {
    ...base,
    ...overlay,
    attempts: [...base.attempts, ...overlay.attempts.filter((a) => !base.attempts.some((b) => b.at === a.at && b.reason === a.reason))],
  }
}

function saveAll(items: HandoffCredential[]): void {
  writeKey(HANDOFF_KEY, items)
  pendingOverlay.clear()
}

/** 写满期间也要尽量留下失败尝试：写不进去时保留内存结果，不阻断办理。 */
function trySaveAll(items: HandoffCredential[]): boolean {
  const ok = tryWriteKey(HANDOFF_KEY, items)
  if (!ok) {
    for (const item of items) pendingOverlay.set(item.code, item)
  } else {
    pendingOverlay.clear()
  }
  return ok
}

function todayCode(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}${m}${d}`
}

/** 原操作者在确认请求前取得一份待办凭据。 */
export function issueCredential(input: {
  moduleKey: string
  entry: EntryRow
  scope: Record<string, string>
  action: string
  targetStatus: string
  operator?: string
}): HandoffCredential {
  const operator = input.operator ?? currentOperator()
  const items = loadAll()
  const seq = String(items.length + 1).padStart(4, '0')
  const credential: HandoffCredential = {
    code: `HD-${todayCode()}-${seq}`,
    moduleKey: input.moduleKey,
    entryId: Number(input.entry.id),
    entryLabel: String(input.entry['隔离标识'] ?? input.entry.id),
    scopeDigest: digestScope(input.scope),
    scope: { ...input.scope },
    operator,
    action: input.action,
    targetStatus: input.targetStatus,
    createdAt: new Date().toISOString(),
    state: '待恢复',
    attempts: [],
    completedAt: null,
    completedBy: null,
  }
  // 凭据要在确认请求前拿到：即使此刻存储已满，也先在内存留存，
  // 不允许因为签发写入失败而阻断后续的确认与接班办理。
  trySaveAll([...items, credential])
  return credential
}

export function listCredentials(moduleKey?: string): HandoffCredential[] {
  const items = loadAll()
  return moduleKey ? items.filter((item) => item.moduleKey === moduleKey) : items
}

export function getCredential(code: string): HandoffCredential | null {
  return loadAll().find((item) => item.code === code) ?? null
}

function appendAttempt(code: string, attempt: HandoffAttempt): HandoffCredential | null {
  const items = loadAll()
  const index = items.findIndex((item) => item.code === code)
  if (index < 0) return null
  items[index] = { ...items[index], attempts: [...items[index].attempts, attempt] }
  trySaveAll(items)
  return items[index]
}

export function markCompleted(code: string, by: string): HandoffCredential | null {
  const items = loadAll()
  const index = items.findIndex((item) => item.code === code)
  if (index < 0) return null
  const at = new Date().toISOString()
  items[index] = {
    ...items[index],
    state: '已完成',
    completedAt: at,
    completedBy: by,
    attempts: [...items[index].attempts, { at, by, result: '完成', reason: '续办写入成功' }],
  }
  saveAll(items)
  return items[index]
}

export function revokeCredential(code: string, by = currentOperator()): HandoffCredential | null {
  const items = loadAll()
  const index = items.findIndex((item) => item.code === code)
  if (index < 0) return null
  const at = new Date().toISOString()
  items[index] = {
    ...items[index],
    state: '已作废',
    attempts: [...items[index].attempts, { at, by, result: '作废', reason: '人工作废' }],
  }
  saveAll(items)
  return items[index]
}

/** 凭据状态转 CSV（续办结果清单），与业务清单摘要不同，便于对照。 */
export function credentialCsv(credentials: HandoffCredential[]): string {
  const header = [
    '凭据编号',
    '模块',
    '原编号',
    '记录ID',
    '隔离范围摘要',
    '原操作者',
    '目标动作',
    '目标状态',
    '凭据状态',
    '仍需确认',
    '签发时刻',
    '完成时刻',
    '接班人',
    '最近办理结果',
  ]
  const lines = [header.map(csvCell).join(',')]
  for (const item of credentials) {
    const last = item.attempts[item.attempts.length - 1]
    lines.push(
      [
        item.code,
        item.moduleKey,
        item.entryLabel,
        item.entryId,
        item.scopeDigest,
        item.operator,
        item.action,
        item.targetStatus,
        item.state,
        item.state === '待恢复' ? '是' : '否',
        item.createdAt,
        item.completedAt ?? '',
        item.completedBy ?? '',
        last ? `${last.result}：${last.reason}` : '',
      ]
        .map(csvCell)
        .join(','),
    )
  }
  return `﻿${lines.join('\n')}`
}

export function buildHandoffResult(credential: HandoffCredential, entry: EntryRow | null): HandoffResult {
  const needsConfirmation =
    credential.state === '待恢复' ||
    entry === null ||
    entry.status !== credential.targetStatus
  return { credential, needsConfirmation, entry }
}

export const handoffStorage = {
  key: HANDOFF_KEY,
  loadAll,
  saveAll,
  appendAttempt,
  markCompleted,
}

function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value)
  if (/^[=+@-]/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}
