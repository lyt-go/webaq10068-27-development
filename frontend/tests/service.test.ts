import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

import { invalidateCache, listRows, setStorageFull } from '../src/data/local-store.ts'
import {
  createEntry,
  exportEntries,
  filterRows,
  listEntries,
  loadOverview,
  runAction,
} from '../src/api/local-service.ts'
import { freshWindow, installDomStubs } from './helpers.ts'

beforeEach(() => {
  installDomStubs()
  freshWindow('window-A')
})

test('筛选保持包含匹配，空条件返回全部', () => {
  const rows = listRows('sandbox')
  assert.equal(filterRows(rows, {}).length, rows.length)
  const first = rows[0]
  const keyword = String(first['隔离标识']).slice(0, 4)
  const matched = filterRows(rows, { 隔离标识: keyword })
  assert.ok(matched.every((row) => String(row['隔离标识']).includes(keyword)))
  assert.ok(matched.length >= 1)
})

test('登记缺少必填字段被拒绝，不落盘', () => {
  const before = listRows('sandbox').length
  const result = createEntry('sandbox', { 隔离标识: '', 宿主页面: '', 隔离等级: '' })
  assert.equal(result.ok, false)
  assert.match(result.message, /缺少必填字段/)
  assert.equal(listRows('sandbox').length, before)
})

test('登记成功后重开缓存仍可读到新记录', () => {
  const result = createEntry('sandbox', {
    隔离标识: 'SBX-NEW',
    宿主页面: 'https://example.test',
    隔离等级: 'strict',
  })
  assert.equal(result.ok, true)
  invalidateCache()
  const found = listEntries('sandbox', { 隔离标识: 'SBX-NEW' })
  assert.equal(found.total, 1)
  assert.equal(found.items[0].status, '草稿')
})

test('存储写满时登记失败并返回容量错误，原数据不变', () => {
  const before = listRows('sandbox').length
  setStorageFull(true)
  const result = createEntry('sandbox', {
    隔离标识: 'SBX-FULL',
    宿主页面: 'https://example.test',
    隔离等级: 'strict',
  })
  assert.equal(result.ok, false)
  assert.equal(result.storageError, true)
  setStorageFull(false)
  invalidateCache()
  assert.equal(listRows('sandbox').length, before)
})

test('导出含每行摘要与整单摘要，同数据摘要稳定', () => {
  const first = exportEntries('sandbox')
  const second = exportEntries('sandbox')
  assert.equal(first.digest, second.digest)
  assert.ok(first.content.includes('#清单摘要'))
  assert.ok(first.content.includes('记录摘要'))
})

test('动作流转更新 pending 与 abnormal，撤回进入异常态', () => {
  const row = listRows('sandbox')[0]
  const withdraw = runAction('sandbox', Number(row.id), '撤回记录')
  assert.equal(withdraw.ok, true)
  const updated = listRows('sandbox').find((item) => item.id === row.id)
  assert.equal(updated.status, '已撤回')
  assert.equal(updated.abnormal, true)
})

test('概览统计与各模块行数一致', () => {
  const overview = loadOverview()
  const sandbox = overview.modules.find((item) => item.name === '沙箱隔离')
  assert.equal(sandbox.created, listRows('sandbox').length)
  assert.equal(overview.cards.length, 4)
})
