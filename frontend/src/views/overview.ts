import { loadOverview } from '@/api/local-service'
import { h, mount } from '@/ui/dom'
import type { OverviewResult } from '@/data/types'

export function renderOverview(root: HTMLElement): void {
  const payload = loadOverview()
  mount(root, overviewNode(payload, () => renderOverview(root)))
}

function overviewNode(payload: OverviewResult, refresh: () => void) {
  return h('section', { class: 'page' },
    h('header', { class: 'page-head' },
      h('div', {},
        h('h2', {}, '运营概览'),
        h('p', { class: 'page-desc' }, '汇总各业务模块的关键指标，先看总量再看异常。'),
      ),
      h('div', { class: 'page-actions' },
        h('button', { class: 'btn', type: 'button', 'data-testid': 'overview-refresh', onclick: refresh }, '重新统计'),
      ),
    ),
    h('div', { class: 'stat-row' },
      payload.cards.map((card) =>
        h('article', { class: 'stat-card', key: card.label },
          h('span', { class: 'stat-label' }, card.label),
          h('strong', { class: 'stat-value' }, card.value),
        ),
      ),
    ),
    h('table', { class: 'data-table' },
      h('thead', {}, h('tr', {},
        h('th', {}, '业务模块'), h('th', {}, '记录总数'), h('th', {}, '待处理'), h('th', {}, '异常量'),
      )),
      h('tbody', {},
        payload.modules.map((row) =>
          h('tr', {},
            h('td', {}, row.name), h('td', {}, row.created), h('td', {}, row.pending), h('td', {}, row.abnormal),
          ),
        ),
      ),
    ),
    h('footer', { class: 'page-foot' },
      h('span', {}, '数据保存在本机浏览器里，换浏览器或清缓存会回到示例数据'),
    ),
  )
}
