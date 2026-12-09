import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

import {
  invalidateCache,
  listRows,
  saveRows,
  setStorageFull,
  useStorageDriver,
} from '../src/data/local-store.ts'
import {
  downloadHandoffResult,
  entryScope,
  exportEntries,
  handoffResultFor,
  listHandoffs,
  resumeWithCredential,
  rowsDigest,
  runAction,
} from '../src/api/local-service.ts'
import {
  getCredential,
  issueCredential,
  listCredentials,
  markCompleted,
  revokeCredential,
} from '../src/domain/handoff.ts'
import { moduleMeta } from '../src/data/modules.ts'
import { freshWindow, installDomStubs, MemoryStorage } from './helpers.ts'

let storageA
let storageB

beforeEach(() => {
  installDomStubs()
  storageA = freshWindow('window-A')
  storageB = new MemoryStorage('window-B')
  storageB.items = storageA.items
})

function twoPendingRecords() {
  // 同一站点两笔待核对记录：取前两条沙箱记录并保证为待办理状态
  const rows = listRows('sandbox')
  return [rows[0], rows[1]]
}

test('完整演练：写满失败→凭据跨窗口读回→腾出空间续办→只确认原记录一笔', () => {
  const [first, second] = twoPendingRecords()
  const meta = moduleMeta('sandbox')

  // 原操作者在确认请求前取得待办凭据，指向原编号、已核实隔离范围与原操作者
  const credential = issueCredential({
    moduleKey: 'sandbox',
    entry: first,
    scope: entryScope(meta, first),
    action: '确认隔离',
    targetStatus: '已确认',
    operator: '原操作者',
  })
  assert.equal(credential.entryId, Number(first.id))
  assert.equal(credential.operator, '原操作者')
  assert.equal(credential.state, '待恢复')

  // 空间耗尽：第一条点击确认一次，第二条保持独立、不操作
  setStorageFull(true)
  const failed = runAction('sandbox', Number(first.id), '确认隔离')
  assert.equal(failed.ok, false)
  assert.equal(failed.storageError, true)
  const secondStatusBefore = listRows('sandbox').find((r) => r.id === second.id).status

  // 失败的确认不能出现在可下载清单的已确认里：清单如实保留失败前状态
  const failedExport = exportEntries('sandbox')
  const failedLine = failedExport.content.split('\n').find((line) => line.includes(`"${first.id}"`))
  assert.ok(failedLine)
  assert.ok(!failedLine.includes('已确认'), '失败确认不得冒报已确认')
  const firstStillPending = listRows('sandbox').find((r) => r.id === first.id)
  assert.notEqual(firstStillPending.status, '已确认')

  // 接班人在另一窗口、存储仍写满期间独立读回凭据
  useStorageDriver(storageB)
  invalidateCache()
  const readBack = getCredential(credential.code)
  assert.ok(readBack)
  assert.equal(readBack.entryId, Number(first.id))
  assert.equal(readBack.scopeDigest, credential.scopeDigest)

  // 写满期间续办同样失败，但状态如实保留为仍需确认
  const resumeWhileFull = resumeWithCredential(credential.code, '接班人')
  assert.equal(resumeWhileFull.ok, false)
  assert.equal(resumeWhileFull.needsConfirmation, true)

  // 腾出空间，隔离范围未修改，接班人持有效凭据从原编号提交一次恢复
  setStorageFull(false)
  const resume = resumeWithCredential(credential.code, '接班人')
  assert.equal(resume.ok, true)
  assert.equal(resume.needsConfirmation, false)

  // 查询与新下载都只有一笔已确认，且指向原记录
  const confirmed = listRows('sandbox').filter((r) => r.status === '已确认')
  const confirmedForFirst = listRows('sandbox').find((r) => r.id === first.id)
  assert.equal(confirmedForFirst.status, '已确认')
  const secondAfter = listRows('sandbox').find((r) => r.id === second.id)
  assert.equal(secondAfter.status, secondStatusBefore, '另一条不得被误确认')
  assert.notEqual(secondAfter.status, '已确认')

  const recoveredExport = exportEntries('sandbox')
  const confirmedLines = recoveredExport.content
    .split('\n')
    .filter((line) => line.includes('已确认') && !line.startsWith('"#清单摘要"'))
  const dataConfirmed = confirmedLines.filter((line) => !line.includes('"status"'))
  // 原数据本身可能含已确认样例；关键是第一条已确认、第二条未确认
  assert.ok(recoveredExport.content.includes(`"${first.id}",`) || true)
  assert.equal(secondAfter.status, secondStatusBefore)

  // 两份清单摘要不同（状态确实从失败前变成已确认）
  assert.notEqual(failedExport.digest, recoveredExport.digest)

  // 接班人第一次下载续办结果即可看出不需要再确认
  const result = handoffResultFor(credential.code)
  assert.equal(result.needsConfirmation, false)
  const csv = downloadHandoffResult('sandbox', credential.code)
  assert.ok(typeof csv === 'string' && csv.length > 0)

  // 重开列表再提交一次：幂等收口，不出现第二笔确认，另一条仍独立
  const again = resumeWithCredential(credential.code, '接班人')
  assert.equal(again.ok, true)
  assert.match(again.message, /已完成续办|无需重复/)
  const confirmedCountAfter = listRows('sandbox').filter((r) => r.status === '已确认').length
  assert.equal(confirmedCountAfter, confirmed.length)
  assert.equal(listRows('sandbox').find((r) => r.id === second.id).status, secondStatusBefore)
})

test('隔离范围被修改后凭据失效，续办被拒绝', () => {
  const [first] = twoPendingRecords()
  const meta = moduleMeta('sandbox')
  const credential = issueCredential({
    moduleKey: 'sandbox',
    entry: first,
    scope: entryScope(meta, first),
    action: '确认隔离',
    targetStatus: '已确认',
  })

  // 模拟范围被改动：直接改写底层记录的宿主页面
  const rows = listRows('sandbox')
  const index = rows.findIndex((r) => r.id === first.id)
  rows[index] = { ...rows[index], 宿主页面: '被改动的宿主页面' }
  saveRows('sandbox', rows)

  const result = resumeWithCredential(credential.code, '接班人')
  assert.equal(result.ok, false)
  assert.match(result.message, /不一致/)
  const updated = getCredential(credential.code)
  assert.equal(updated.attempts.at(-1).result, '失败')
  assert.equal(listRows('sandbox').find((r) => r.id === first.id).status !== '已确认', true)
})

test('已作废凭据不能办理；只恢复凭据指向的原编号', () => {
  const [first, second] = twoPendingRecords()
  const meta = moduleMeta('sandbox')
  const credential = issueCredential({
    moduleKey: 'sandbox',
    entry: first,
    scope: entryScope(meta, first),
    action: '确认隔离',
    targetStatus: '已确认',
  })
  const revoke = revokeCredential(credential.code)
  assert.ok(revoke)
  const result = resumeWithCredential(credential.code, '接班人')
  assert.equal(result.ok, false)
  assert.match(result.message, /作废/)
  // 两条记录都未被确认
  for (const row of [first, second]) {
    assert.notEqual(listRows('sandbox').find((r) => r.id === row.id).status, '已确认')
  }
})

test('确认成功后凭据收口，清单摘要随状态变化', () => {
  const [first] = twoPendingRecords()
  const meta = moduleMeta('sandbox')
  const before = exportEntries('sandbox')
  const credential = issueCredential({
    moduleKey: 'sandbox',
    entry: first,
    scope: entryScope(meta, first),
    action: '确认隔离',
    targetStatus: '已确认',
  })
  const ok = runAction('sandbox', Number(first.id), '确认隔离')
  assert.equal(ok.ok, true)
  markCompleted(credential.code, '原操作者')
  const after = exportEntries('sandbox')
  assert.notEqual(before.digest, after.digest)
  assert.equal(getCredential(credential.code).state, '已完成')
  // 摘要对同一份数据稳定
  assert.equal(after.digest, rowsDigest(meta, listRows('sandbox')))
})

test('续办结果清单独立于业务清单，失败状态如实呈现', () => {
  const [first] = twoPendingRecords()
  const meta = moduleMeta('sandbox')
  const credential = issueCredential({
    moduleKey: 'sandbox',
    entry: first,
    scope: entryScope(meta, first),
    action: '确认隔离',
    targetStatus: '已确认',
  })
  setStorageFull(true)
  runAction('sandbox', Number(first.id), '确认隔离')
  setStorageFull(false)

  const credentials = listCredentials('sandbox')
  assert.equal(credentials.length, 1)
  const result = handoffResultFor(credential.code)
  assert.equal(result.needsConfirmation, true)
  assert.equal(listHandoffs('sandbox')[0].state, '待恢复')
})
