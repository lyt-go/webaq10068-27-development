// 测试辅助：内存版 Storage，可模拟配额耗尽；两个实例代表两个浏览器窗口。
import { setStorageFull, useStorageDriver, invalidateCache, type StorageDriver } from '../src/data/local-store.ts'

export class MemoryStorage implements StorageDriver {
  name: string
  items: Map<string, string>
  full = false

  constructor(name = 'memory') {
    this.name = name
    this.items = new Map()
  }

  getItem(key: string): string | null {
    return this.items.has(key) ? (this.items.get(key) as string) : null
  }

  setItem(key: string, value: string): void {
    if (this.full) {
      throw new DOMException('QuotaExceededError', 'QuotaExceededError')
    }
    this.items.set(key, String(value))
  }

  removeItem(key: string): void {
    this.items.delete(key)
  }

  clear(): void {
    this.items.clear()
  }

  get length(): number {
    return this.items.size
  }

  key(index: number): string | null {
    return [...this.items.keys()][index] ?? null
  }
}

export function freshWindow(name: string): MemoryStorage {
  const storage = new MemoryStorage(name)
  setStorageFull(false)
  useStorageDriver(storage)
  invalidateCache()
  return storage
}

type MinimalDocument = {
  createElement: () => { click(): void; remove(): void }
  body: { appendChild(): void; removeChild(): void }
}

// 下载相关 DOM 在服务层会被调用，给最小桩件。
export function installDomStubs(): void {
  const g = globalThis as unknown as {
    document?: MinimalDocument
    URL?: typeof URL
    Blob?: typeof Blob
  }
  if (typeof g.document === 'undefined') {
    g.document = {
      createElement: () => ({ click() {}, remove() {} }),
      body: { appendChild() {}, removeChild() {} },
    }
  }
  if (typeof g.URL === 'undefined' || !g.URL.createObjectURL) {
    g.URL = class {
      static createObjectURL(): string {
        return 'blob:test'
      }
      static revokeObjectURL(): void {}
    } as unknown as typeof URL
  }
  if (typeof g.Blob === 'undefined') {
    g.Blob = class {
      parts: unknown[]
      constructor(parts: unknown[]) {
        this.parts = parts
      }
    } as unknown as typeof Blob
  }
}
