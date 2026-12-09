import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

import { renderWorkbench } from '../src/views/workbench.ts'
import { setStorageFull, useStorageDriver, invalidateCache } from '../src/data/local-store.ts'
import { listRows } from '../src/data/local-store.ts'
import { listHandoffs } from '../src/api/local-service.ts'
import { installDom, byTestId, clickByTestId, El } from './dom-stub.ts'
import { freshWindow } from './helpers.ts'

let root

beforeEach(() => {
  root = installDom()
  freshWindow('dom-window')
})

function rowStatus(id) {
  const row = byTestId(root, `row-${id}`)[0]
  return row.getAttribute('data-status')
}

function dataRows() {
  // 行本身是带 data-testid="row-N" 的 tr，行内按钮另有 action-/credential- 前缀。
  return root
    .querySelectorAll('[data-testid^="row-"]')
    .filter((el) => el.tagName === 'TR')
}

test('工作台渲染出查询控件、表格与沙箱续办面板', () => {
  renderWorkbench(root, 'sandbox')
  assert.ok(byTestId(root, 'query').length, '查询按钮存在')
  assert.ok(byTestId(root, 'filter-隔离标识').length, '首个查询控件存在')
  assert.ok(byTestId(root, 'handoff-panel').length, '续办面板存在')
  assert.ok(byTestId(root, 'export').length, '导出按钮存在')
  assert.equal(dataRows().length, listRows('sandbox').length)
})

test('写满时点击确认隔离：报错且界面第一条不冒报已确认，续办面板出现待恢复凭据', () => {
  renderWorkbench(root, 'sandbox')
  const target = listRows('sandbox').find((r) => r.status !== '已确认')
  const originalStatus = rowStatus(target.id)
  assert.notEqual(originalStatus, '已确认')

  setStorageFull(true)
  clickByTestId(root, `action-${target.id}-确认隔离`)

  // 错误提示出现
  const error = byTestId(root, 'error')[0]
  assert.ok(error.textContent.includes('容量已满') || error.textContent.includes('待办凭据'))
  // 行状态仍是原状态
  assert.equal(rowStatus(target.id), originalStatus)
  // 凭据已出现在续办面板，状态待恢复
  const credentials = listHandoffs('sandbox')
  assert.equal(credentials.length, 1)
  assert.equal(credentials[0].state, '待恢复')
  const handoffRow = byTestId(root, `handoff-${credentials[0].code}`)[0]
  assert.equal(handoffRow.getAttribute('data-state'), '待恢复')
  assert.equal(byTestId(root, `needs-${credentials[0].code}`)[0].textContent, '是')
  setStorageFull(false)
})

test('腾出空间后在面板凭原编号续办：行变已确认，凭据收口，重复提交不产生第二笔', () => {
  renderWorkbench(root, 'sandbox')
  const [first, second] = listRows('sandbox')
  setStorageFull(true)
  clickByTestId(root, `action-${first.id}-确认隔离`)
  const code = listHandoffs('sandbox')[0].code
  setStorageFull(false)

  // 接班人在（重开后的）面板上点续办
  invalidateCache()
  renderWorkbench(root, 'sandbox')
  clickByTestId(root, `resume-${code}`)

  assert.equal(rowStatus(first.id), '已确认')
  assert.equal(byTestId(root, `needs-${code}`)[0].textContent, '否')
  // 另一条不受影响
  assert.notEqual(rowStatus(second.id), '已确认')

  // 重开列表再点一次：凭据已收口，不再有续办按钮，也不新增确认
  const confirmedBefore = listRows('sandbox').filter((r) => r.status === '已确认').length
  renderWorkbench(root, 'sandbox')
  assert.equal(byTestId(root, `resume-${code}`).length, 0, '已完成凭据不再显示续办按钮')
  assert.equal(listRows('sandbox').filter((r) => r.status === '已确认').length, confirmedBefore)
})

test('非沙箱模块不显示续办面板，普通动作成功后状态更新', () => {
  renderWorkbench(root, 'filtr')
  assert.equal(byTestId(root, 'handoff-panel').length, 0)
  const target = listRows('filtr')[0]
  clickByTestId(root, `action-${target.id}-提交确认`)
  assert.equal(rowStatus(target.id), '待确认')
})

function rowCount() {
  return root
    .querySelectorAll('[data-testid^="row-"]')
    .filter((el) => el.tagName === 'TR').length
}

test('查询筛选只显示匹配记录，重置恢复全部', () => {
  renderWorkbench(root, 'sandbox')
  const input = byTestId(root, 'filter-隔离标识')[0]
  input.value = '样例1'
  // 触发提交走 form 的 submit 监听
  const form = root.querySelector('[data-testid="filter-form"]')
  form.dispatch('submit')
  const visible = root.querySelectorAll('[data-testid^="row-"]').filter((el) => el.tagName === 'TR')
  assert.ok(visible.every((el) => el.textContent.includes('样例1')))
  clickByTestId(root, 'reset')
  assert.equal(rowCount(), listRows('sandbox').length)
})

test('登记弹窗提交新记录后表格新增一行', () => {
  renderWorkbench(root, 'sandbox')
  const before = rowCount()
  clickByTestId(root, 'open-create')
  assert.ok(byTestId(root, 'create-modal').length)
  const values = { 隔离标识: 'SBX-UI', 宿主页面: 'https://ui.test', 隔离等级: 'strict' }
  for (const [field, value] of Object.entries(values)) {
    const input = byTestId(root, `create-${field}`)[0]
    input.value = value
  }
  const modal = byTestId(root, 'create-modal')[0]
  const form = modal.querySelector('form')
  form.dispatch('submit')
  assert.equal(rowCount(), before + 1)
  assert.ok(root.textContent.includes('SBX-UI'))
})

// 让 El 在断言里可被识别（保留导入占位，避免 tree-shake 类型）
void El
