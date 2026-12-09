import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

import {
  failNextWrites,
  invalidateCache,
  listRows,
  setStorageFull,
  useStorageDriver,
} from '../src/data/local-store.ts'
import { runAction, listEntries } from '../src/api/local-service.ts'
import { freshWindow, installDomStubs, MemoryStorage } from './helpers.ts'

let storage

beforeEach(() => {
  installDomStubs()
  storage = freshWindow('window-A')
})

test('写满后确认隔离报错，内存与存储都保留原状态', () => {
  const before = listRows('sandbox')
  const target = before.find((row) => row.status !== '已确认')
  assert.ok(target, '需要一条非已确认的沙箱记录')
  const originalStatus = target.status

  setStorageFull(true)
  const result = runAction('sandbox', Number(target.id), '确认隔离')
  assert.equal(result.ok, false)
  assert.equal(result.storageError, true)

  // 内存缓存里的状态没有被改成已确认
  const cached = listRows('sandbox').find((row) => row.id === target.id)
  assert.equal(cached.status, originalStatus)

  // 存储里也没有任何已确认写入
  const raw = JSON.parse(storage.getItem('script-guard-desk:entries'))
  const persisted = raw.sandbox.find((row) => row.id === target.id)
  assert.equal(persisted.status, originalStatus)

  // 作废缓存模拟重开页面：仍是原状态（待办理），不冒报已确认
  invalidateCache()
  const reopened = listEntries('sandbox').items.find((row) => row.id === target.id)
  assert.equal(reopened.status, originalStatus)
  assert.notEqual(reopened.status, '已确认')
  setStorageFull(false)
})

test('写入失败后腾出空间，正常保存可成功落盘并被重开读到', () => {
  const target = listRows('sandbox')[0]
  failNextWrites(1)
  const failed = runAction('sandbox', Number(target.id), '确认隔离')
  assert.equal(failed.ok, false)

  const ok = runAction('sandbox', Number(target.id), '确认隔离')
  assert.equal(ok.ok, true)
  invalidateCache()
  const reopened = listRows('sandbox').find((row) => row.id === target.id)
  assert.equal(reopened.status, '已确认')
})

test('两个窗口共享存储：接班人窗口能独立读回原窗口写入', () => {
  const windowB = new MemoryStorage('window-B')
  // 让 B 与 A 指向同一份底层数据，模拟同源 localStorage
  windowB.items = storage.items
  const target = listRows('sandbox')[0]
  runAction('sandbox', Number(target.id), '提交确认')

  useStorageDriver(windowB)
  invalidateCache()
  const seenByB = listRows('sandbox').find((row) => row.id === target.id)
  assert.equal(seenByB.status, '待确认')
})
