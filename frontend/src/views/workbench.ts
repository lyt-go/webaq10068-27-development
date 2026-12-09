import {
  createEntry,
  downloadEntries,
  downloadHandoffResult,
  entryScope,
  exportEntries,
  filterRows,
  handoffResultFor,
  listEntries,
  listHandoffs,
  moduleMeta,
  resumeWithCredential,
  runAction,
} from '@/api/local-service'
import { listRows } from '@/data/local-store'
import type { EntryRow, ModuleMeta } from '@/data/types'
import {
  currentOperator,
  issueCredential,
  markCompleted,
  revokeCredential,
} from '@/domain/handoff'
import { h, mount, type VNode } from '@/ui/dom'

const SANDBOX_KEY = 'sandbox'

type WorkbenchState = {
  filters: Record<string, string>
  errorMessage: string
  noticeMessage: string
  showCreate: boolean
  createValues: Record<string, string>
}

export function renderWorkbench(root: HTMLElement, moduleKey: string): void {
  const meta = moduleMeta(moduleKey)
  const state: WorkbenchState = {
    filters: Object.fromEntries(meta.fields.slice(0, 3).map((field) => [field, ''])),
    errorMessage: '',
    noticeMessage: '',
    showCreate: false,
    createValues: {},
  }

  function paint(): void {
    mount(root, pageNode(meta, state, actions))
  }

  const actions = {
    query() {
      state.errorMessage = ''
      paint()
    },
    reset() {
      state.filters = Object.fromEntries(meta.fields.slice(0, 3).map((field) => [field, '']))
      paint()
    },
    export() {
      try {
        const digest = downloadEntries(meta.key, state.filters)
        state.noticeMessage = `清单已下载，清单摘要 ${digest}`
      } catch (error) {
        state.errorMessage = error instanceof Error ? error.message : '导出失败'
      }
      paint()
    },
    openCreate() {
      state.showCreate = true
      state.createValues = Object.fromEntries(meta.fields.map((field) => [field, '']))
      paint()
    },
    closeCreate() {
      state.showCreate = false
      paint()
    },
    submitCreate() {
      const result = createEntry(meta.key, state.createValues)
      if (!result.ok) {
        state.errorMessage = result.message
      } else {
        state.showCreate = false
        state.noticeMessage = result.message
      }
      paint()
    },
    action(id: number, actionName: string) {
      // 沙箱确认隔离：确认请求前先取得待办凭据，写满失败后可凭它接班续办。
      if (meta.key === SANDBOX_KEY && actionName === '确认隔离') {
        runSandboxConfirm(meta, id, state, paint)
        return
      }
      const result = runAction(meta.key, id, actionName)
      if (!result.ok) {
        state.errorMessage = result.message
        if (result.storageError) state.noticeMessage = '写入失败，清单保留原状态，未冒报已办'
      } else {
        state.noticeMessage = result.message
      }
      paint()
    },
    issue(id: number) {
      issueForRow(meta, id, state, paint)
    },
    resume(code: string) {
      const result = resumeWithCredential(code, currentOperator())
      state.errorMessage = result.ok ? '' : result.message
      state.noticeMessage = result.ok
        ? `${result.message}${result.needsConfirmation ? '（仍需有权限的人再确认）' : ''}`
        : state.noticeMessage
      paint()
    },
    revoke(code: string) {
      revokeCredential(code)
      state.noticeMessage = `凭据 ${code} 已作废`
      paint()
    },
    downloadHandoff() {
      const digest = downloadHandoffResult(meta.key)
      state.noticeMessage = `续办结果已下载，摘要 ${digest}`
      paint()
    },
  }

  paint()
}

function runSandboxConfirm(
  meta: ModuleMeta,
  id: number,
  state: WorkbenchState,
  paint: () => void,
): void {
  const rows = listRows(meta.key)
  const row = rows.find((item) => Number(item.id) === id)
  if (!row) {
    state.errorMessage = `没有找到编号为 ${id} 的${meta.entity}`
    paint()
    return
  }
  // 确认请求前签发待办凭据：指向原编号、已核实隔离范围与原操作者。
  const scope = entryScope(meta, row)
  const credential = issueCredential({
    moduleKey: meta.key,
    entry: row,
    scope,
    action: '确认隔离',
    targetStatus: '已确认',
  })
  const result = runAction(meta.key, id, '确认隔离')
  if (!result.ok) {
    state.errorMessage = `${result.message}；待办凭据 ${credential.code} 已留存，可由接班人凭原编号续办`
    state.noticeMessage = '确认未写入：列表与导出仍显示原状态，重开页面仍是待办理'
  } else {
    // 写入成功即把凭据收口，避免日后重复确认。
    markCompleted(credential.code, currentOperator())
    state.noticeMessage = `${result.message}；凭据 ${credential.code} 同步收口`
  }
  paint()
}

function issueForRow(
  meta: ModuleMeta,
  id: number,
  state: WorkbenchState,
  paint: () => void,
): void {
  const row = listRows(meta.key).find((item) => Number(item.id) === id)
  if (!row) return
  const credential = issueCredential({
    moduleKey: meta.key,
    entry: row,
    scope: entryScope(meta, row),
    action: '确认隔离',
    targetStatus: '已确认',
  })
  state.noticeMessage = `已签发待办凭据 ${credential.code}，指向原编号「${credential.entryLabel}」`
  paint()
}

type PageActions = {
  query(): void
  reset(): void
  export(): void
  openCreate(): void
  closeCreate(): void
  submitCreate(): void
  action(id: number, name: string): void
  issue(id: number): void
  resume(code: string): void
  revoke(code: string): void
  downloadHandoff(): void
}

function pageNode(meta: ModuleMeta, state: WorkbenchState, actions: PageActions): VNode {
  const page = listEntries(meta.key, state.filters)
  const allForStats = listRows(meta.key)
  const filterFields = meta.fields.slice(0, 3)
  const confirmedKey = meta.statuses.includes('已确认')
    ? '已确认'
    : meta.statuses[meta.statuses.length - 1]
  const stats = [
    { label: meta.metrics[0], value: allForStats.length },
    { label: meta.metrics[1], value: allForStats.filter((row) => row.status === meta.statuses[1]).length },
    { label: meta.metrics[2], value: allForStats.filter((row) => row.status === confirmedKey).length },
  ]

  return h('section', { class: 'page', 'data-module': meta.key },
    h('header', { class: 'page-head' },
      h('div', {},
        h('h2', {}, meta.name),
        h('p', { class: 'page-desc' }, meta.desc),
      ),
      h('div', { class: 'page-actions' },
        h('button', { class: 'btn primary', 'data-testid': 'open-create', type: 'button', onclick: actions.openCreate }, `登记${meta.entity}`),
        h('button', { class: 'btn', 'data-testid': 'export', type: 'button', onclick: actions.export }, `导出${meta.name}清单`),
      ),
    ),
    h('div', { class: 'stat-row' },
      stats.map((item) =>
        h('article', { class: 'stat-card', key: item.label },
          h('span', { class: 'stat-label' }, item.label),
          h('strong', { class: 'stat-value' }, item.value),
        ),
      ),
    ),
    h('p', { class: 'status-legend' },
      meta.statuses.map((status) =>
        h('span', { class: 'legend-item', key: status },
          `${status}：${allForStats.filter((row) => String(row.status) === status).length}`,
        ),
      ),
    ),
    h('form', {
      class: 'filter-bar',
      'data-testid': 'filter-form',
      onsubmit(event: Event) {
        event.preventDefault()
        syncFilters(event, state.filters)
        actions.query()
      },
    },
      filterFields.map((field) =>
        h('label', { class: 'filter-item', key: field },
          h('span', {}, field),
          h('input', {
            'data-testid': `filter-${field}`,
            placeholder: `按${field}检索`,
            value: state.filters[field] ?? '',
            oninput(event: Event) {
              state.filters[field] = (event.target as HTMLInputElement).value
            },
          }),
        ),
      ),
      h('button', { class: 'btn', 'data-testid': 'query', type: 'submit' }, '查询'),
      h('button', { class: 'btn ghost', 'data-testid': 'reset', type: 'button', onclick: actions.reset }, '重置条件'),
    ),
    tableNode(meta, page.items, actions),
    meta.key === SANDBOX_KEY ? handoffPanelNode(actions) : null,
    state.showCreate ? createModalNode(meta, state, actions) : null,
    h('footer', { class: 'page-foot' },
      h('span', {}, `共 ${page.total} 条${meta.name}记录`),
      state.noticeMessage ? h('span', { class: 'notice-text', 'data-testid': 'notice' }, state.noticeMessage) : null,
      state.errorMessage ? h('span', { class: 'error-text', 'data-testid': 'error' }, state.errorMessage) : null,
    ),
  )
}

function syncFilters(event: Event, filters: Record<string, string>): void {
  const form = event.target as HTMLFormElement
  form.querySelectorAll<HTMLInputElement>('input[data-testid^="filter-"]').forEach((input) => {
    const field = input.dataset.testid?.replace('filter-', '') ?? ''
    filters[field] = input.value
  })
}

function tableNode(
  meta: ModuleMeta,
  rows: EntryRow[],
  actions: { action(id: number, name: string): void; issue(id: number): void },
): VNode {
  return h('div', { class: 'table-scroll' },
    h('table', { class: 'data-table' },
      h('thead', {}, h('tr', {},
        ...meta.fields.map((column) => h('th', { key: column }, column)),
        h('th', {}, '当前状态'),
        h('th', {}, '可执行动作'),
      )),
      h('tbody', {},
        rows.length
          ? rows.map((row) =>
              h('tr', {
                key: String(row.id),
                'data-testid': `row-${row.id}`,
                'data-status': String(row.status),
              },
                ...meta.fields.map((column) => h('td', { key: column }, String(row[column] ?? '—'))),
                h('td', {}, String(row.status)),
                h('td', { class: 'row-actions' },
                  ...meta.actions.map((actionName) =>
                    h('button', {
                      class: 'link',
                      type: 'button',
                      key: actionName,
                      'data-testid': `action-${row.id}-${actionName}`,
                      onclick: () => actions.action(Number(row.id), actionName),
                    }, actionName),
                  ),
                  meta.key === SANDBOX_KEY
                    ? h('button', {
                        class: 'link handoff-link',
                        type: 'button',
                        'data-testid': `credential-${row.id}`,
                        onclick: () => actions.issue(Number(row.id)),
                      }, '开具待办凭据')
                    : null,
                ),
              ),
            )
          : [h('tr', { key: 'empty' }, h('td', { class: 'empty-state', colspan: meta.fields.length + 2 }, `暂无${meta.name}数据，可先登记${meta.entity}`))],
      ),
    ),
  )
}

function handoffPanelNode(
  actions: { resume(code: string): void; revoke(code: string): void; downloadHandoff(): void },
): VNode {
  const credentials = listHandoffs(SANDBOX_KEY)
  return h('section', { class: 'handoff-panel', 'data-testid': 'handoff-panel' },
    h('header', { class: 'handoff-head' },
      h('h3', {}, '失败确认接班办理'),
      h('button', {
        class: 'btn',
        type: 'button',
        'data-testid': 'download-handoff',
        onclick: actions.downloadHandoff,
      }, '下载续办结果'),
    ),
    h('p', { class: 'page-desc' }, '凭据指向原编号与已核实隔离范围；存储写满期间另一窗口也能独立读回，腾出空间后凭原编号提交一次恢复。'),
    credentials.length
      ? h('table', { class: 'data-table handoff-table' },
          h('thead', {}, h('tr', {},
            h('th', {}, '凭据编号'), h('th', {}, '原编号'), h('th', {}, '隔离范围摘要'),
            h('th', {}, '原操作者'), h('th', {}, '凭据状态'), h('th', {}, '仍需确认'), h('th', {}, '办理'),
          )),
          h('tbody', {},
            credentials.map((item) => {
              const result = handoffResultFor(item.code)
              const needs = result?.needsConfirmation ? '是' : '否'
              return h('tr', { key: item.code, 'data-testid': `handoff-${item.code}`, 'data-state': item.state },
                h('td', {}, item.code),
                h('td', {}, `${item.entryLabel}（#${item.entryId}）`),
                h('td', { class: 'digest-cell' }, item.scopeDigest),
                h('td', {}, item.operator),
                h('td', {}, item.state),
                h('td', { 'data-testid': `needs-${item.code}` }, needs),
                h('td', { class: 'row-actions' },
                  item.state === '待恢复'
                    ? h('button', {
                        class: 'link',
                        type: 'button',
                        'data-testid': `resume-${item.code}`,
                        onclick: () => actions.resume(item.code),
                      }, '凭原编号续办')
                    : null,
                  item.state !== '已作废'
                    ? h('button', {
                        class: 'link',
                        type: 'button',
                        'data-testid': `revoke-${item.code}`,
                        onclick: () => actions.revoke(item.code),
                      }, '作废')
                    : null,
                ),
              )
            }),
          ),
        )
      : h('p', { class: 'empty-state' }, '暂无待办凭据：在确认隔离前可对记录开具凭据。'),
  )
}

function createModalNode(
  meta: ModuleMeta,
  state: WorkbenchState,
  actions: { closeCreate(): void; submitCreate(): void },
): VNode {
  return h('div', { class: 'modal-backdrop', 'data-testid': 'create-modal' },
    h('form', {
      class: 'modal',
      onsubmit(event: Event) {
        event.preventDefault()
        const form = event.target as HTMLFormElement
        const values: Record<string, string> = {}
        form.querySelectorAll<HTMLInputElement>('input[data-testid^="create-"]').forEach((input) => {
          const field = input.dataset.testid?.replace('create-', '') ?? ''
          values[field] = input.value
        })
        state.createValues = values
        actions.submitCreate()
      },
    },
      h('h3', {}, `登记${meta.entity}`),
      ...meta.fields.map((field, index) =>
        h('label', { class: 'create-field', key: field },
          h('span', {}, field),
          h('input', {
            'data-testid': `create-${field}`,
            required: index < 3,
            value: state.createValues[field] ?? '',
            oninput(event: Event) {
              state.createValues[field] = (event.target as HTMLInputElement).value
            },
          }),
        ),
      ),
      h('div', { class: 'page-actions' },
        h('button', { class: 'btn', type: 'button', onclick: actions.closeCreate }, '取消'),
        h('button', { class: 'btn primary', 'data-testid': 'submit-create', type: 'submit' }, '确认登记'),
      ),
    ),
  )
}

// 导出供测试复用筛选与清单摘要语义。
export { filterRows, exportEntries, listHandoffs }
