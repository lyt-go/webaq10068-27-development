import { SEED_ROWS } from './seed'
import type { EntryRow } from './types'

// 本地持久化：数据放在 localStorage 里，刷新、关掉再打开都在。
const STORAGE_KEY = 'script-guard-desk:entries'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/**
 * 存储驱动。真实浏览器走 localStorage；测试可注入内存实现，
 * 也可以把 failWrites 打开，模拟站点存储被写满（QuotaExceededError）。
 */
export interface StorageDriver {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

class LocalStorageDriver implements StorageDriver {
  getItem(key: string): string | null {
    return window.localStorage.getItem(key)
  }
  setItem(key: string, value: string): void {
    window.localStorage.setItem(key, value)
  }
  removeItem(key: string): void {
    window.localStorage.removeItem(key)
  }
}

class MemoryDriver implements StorageDriver {
  private readonly items = new Map<string, string>()

  getItem(key: string): string | null {
    return this.items.has(key) ? (this.items.get(key) as string) : null
  }
  setItem(key: string, value: string): void {
    this.items.set(key, value)
  }
  removeItem(key: string): void {
    this.items.delete(key)
  }
}

let driver: StorageDriver =
  typeof window !== 'undefined' && window.localStorage
    ? new LocalStorageDriver()
    : new MemoryDriver()

/** 替换存储驱动，主要给单元测试和演练脚本用。 */
export function useStorageDriver(next: StorageDriver): void {
  driver = next
  cache = null
}

/** 打开后所有写入都会抛 QuotaExceededError，模拟本机站点存储写满。 */
export function setStorageFull(full: boolean): void {
  pendingFailCount = full ? Number.POSITIVE_INFINITY : 0
}

/** 只让接下来的 count 次写入失败，便于构造「先失败、腾出空间后成功」的演练。 */
export function failNextWrites(count = 1): void {
  pendingFailCount = count
}

let pendingFailCount = 0

function writeStorage(key: string, value: string): void {
  if (pendingFailCount > 0) {
    pendingFailCount = Number.isFinite(pendingFailCount) ? pendingFailCount - 1 : pendingFailCount
    const error = new DOMException('站点存储容量已满，写入被拒绝', 'QuotaExceededError')
    throw error
  }
  driver.setItem(key, value)
}

function readStorage(): Record<string, EntryRow[]> {
  const fallback = clone(SEED_ROWS)
  let raw: string | null = null
  try {
    raw = driver.getItem(STORAGE_KEY)
  } catch {
    return fallback
  }
  if (!raw) {
    // 首次播种也可能撞上满存储：写不进去就只在内存里用，不能让页面崩。
    try {
      writeStorage(STORAGE_KEY, JSON.stringify(fallback))
    } catch {
      /* 留到下一次有空间时再落盘 */
    }
    return fallback
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, EntryRow[]>
    return { ...clone(SEED_ROWS), ...parsed }
  } catch {
    try {
      writeStorage(STORAGE_KEY, JSON.stringify(fallback))
    } catch {
      /* 忽略播种失败 */
    }
    return fallback
  }
}

let cache: Record<string, EntryRow[]> | null = null

export function allRows(): Record<string, EntryRow[]> {
  if (cache === null) {
    cache = readStorage()
  }
  return cache
}

export function listRows(key: string): EntryRow[] {
  return allRows()[key] ?? []
}

/** 作废内存缓存，下次读取重新从存储取数（跨窗口 storage 事件和测试用）。 */
export function invalidateCache(): void {
  cache = null
}

/**
 * 原子落盘：先完整序列化，再一次性写入。
 * 写入抛错（容量异常等）时内存缓存保持写入前的状态并向上抛，
 * 调用方据此返回失败，列表、导出和重开页面读到的都是同一份真实结果。
 */
export function saveRows(key: string, rows: EntryRow[]): void {
  const next = { ...allRows(), [key]: rows }
  // 先完整序列化再一次性写入；写失败会抛错，cache 仍停留在写入前状态。
  const serialized = JSON.stringify(next)
  writeStorage(STORAGE_KEY, serialized)
  cache = next
}

export function readKey<T>(key: string): T | null {
  try {
    const raw = driver.getItem(key)
    return raw === null ? null : (JSON.parse(raw) as T)
  } catch {
    return null
  }
}

/** 写入独立键：容量异常时原样抛错，调用方决定如何告知接班办理。 */
export function writeKey(key: string, value: unknown): void {
  writeStorage(key, JSON.stringify(value))
}

/**
 * 尽力写入独立键：容量异常时返回 false 而不抛错。
 * 续办失败尝试等审计信息不能反过来阻断「仍需确认」的办理反馈。
 */
export function tryWriteKey(key: string, value: unknown): boolean {
  try {
    writeStorage(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export function resetRows(key: string): EntryRow[] {
  const rows = clone(SEED_ROWS[key] ?? [])
  saveRows(key, rows)
  return rows
}

export function storageKey(): string {
  return STORAGE_KEY
}

// 同一浏览器的另一个窗口落盘后，本窗口作废内存缓存，
// 下一次查询/导出读到的就是接班人写回的真实状态。
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('storage', (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      invalidateCache()
    }
  })
}
