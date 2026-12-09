// 跨窗口接班续办演练（无需浏览器）：
//   node --loader ./tests/ts-loader.mjs tests/drill.mts
// 两个 MemoryStorage 共享同一份底层数据，代表同源的两个浏览器窗口。
import {
  invalidateCache,
  listRows,
  setStorageFull,
  useStorageDriver,
} from '../src/data/local-store.ts'
import {
  entryScope,
  exportEntries,
  handoffResultFor,
  resumeWithCredential,
  rowsDigest,
  runAction,
} from '../src/api/local-service.ts'
import { getCredential, issueCredential } from '../src/domain/handoff.ts'
import { moduleMeta } from '../src/data/modules.ts'
import { freshWindow, installDomStubs, MemoryStorage } from './helpers.ts'

installDomStubs()
const log = (step: string): void => console.log(`\n— ${step}`)

// 窗口 A：原操作者
const storageA = freshWindow('window-A')
const meta = moduleMeta('sandbox')
const recordA = listRows('sandbox')[0]
const recordB = listRows('sandbox')[1]

log('1) 原操作者在确认请求前取得待办凭据')
const credential = issueCredential({
  moduleKey: 'sandbox',
  entry: recordA,
  scope: entryScope(meta, recordA),
  action: '确认隔离',
  targetStatus: '已确认',
  operator: '原操作者',
})
console.log('凭据', credential.code, '指向原编号', credential.entryLabel, '摘要', credential.scopeDigest)

log('2) 站点存储写满，对第一条确认一次，第二条保持独立')
setStorageFull(true)
const failed = runAction('sandbox', Number(recordA.id), '确认隔离')
console.log('确认结果 ok =', failed.ok, '|', failed.message)
const beforeDigest = exportEntries('sandbox').digest
console.log(
  '第一条状态 =', listRows('sandbox').find((r) => r.id === recordA.id)?.status, '（未冒报已确认）',
  '；第二条状态 =', listRows('sandbox').find((r) => r.id === recordB.id)?.status, '（保持独立）',
)

log('3) 接班人在另一窗口、存储仍满期间独立读回凭据')
const storageB = new MemoryStorage('window-B')
storageB.items = storageA.items
useStorageDriver(storageB)
invalidateCache()
const readBack = getCredential(credential.code)
console.log('另一窗口读回凭据 =', readBack?.code, '原编号 =', readBack?.entryLabel, '操作者 =', readBack?.operator)

log('4) 写满期间续办失败，但如实标注仍需确认')
const blocked = resumeWithCredential(credential.code, '接班人')
console.log('续办 ok =', blocked.ok, '| 仍需确认 =', blocked.needsConfirmation)

log('5) 腾出空间，隔离范围未改，接班人凭原编号提交一次恢复')
setStorageFull(false)
const resumed = resumeWithCredential(credential.code, '接班人')
console.log('续办 ok =', resumed.ok, '| 仍需确认 =', resumed.needsConfirmation, '|', resumed.message)

log('6) 核对查询与清单：只有一笔已确认且指向原记录，另一条未被误确认')
console.log('第一条 =', listRows('sandbox').find((r) => r.id === recordA.id)?.status)
console.log('第二条 =', listRows('sandbox').find((r) => r.id === recordB.id)?.status, '（未被误确认）')
const after = exportEntries('sandbox')
console.log('原清单摘要 =', beforeDigest)
console.log('恢复后摘要 =', after.digest, '| 摘要不同 =', beforeDigest !== after.digest)
console.log('整单摘要自洽 =', after.digest === rowsDigest(meta, listRows('sandbox')))

log('7) 接班人第一次下载续办结果即可看出是否仍需确认')
const result = handoffResultFor(credential.code)!
console.log('凭据状态 =', result.credential.state, '| 仍需确认 =', result.needsConfirmation)

log('8) 重开列表再提交一次：幂等，不出现第二笔确认')
invalidateCache()
const again = resumeWithCredential(credential.code, '接班人')
const confirmedCount = listRows('sandbox').filter((r) => r.status === '已确认').length
console.log('重复提交 =', again.ok, '|', again.message)
console.log('已确认总数保持 =', confirmedCount)
