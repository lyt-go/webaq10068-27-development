import './styles/global.css'
import { MODULES } from '@/data/modules'
import { renderOverview } from '@/views/overview'
import { renderWorkbench } from '@/views/workbench'
import { h, mount } from '@/ui/dom'
import { currentRoute, onRouteChange, startRouter, type Route } from '@/ui/router'

const NAV = [{ label: '运营概览', path: '/' }, ...MODULES.map((meta) => ({ label: meta.name, path: `/${meta.key}` }))]
const app = document.querySelector('#app')
const main = document.createElement('div')
main.className = 'view-root'

function renderShell(): void {
  if (!app) return
  const route = currentRoute()
  const activePath = route.name === 'overview' ? '/' : `/${route.moduleKey}`
  mount(
    app,
    h('div', { class: 'app-shell' },
      h('aside', { class: 'app-side' },
        h('h1', { class: 'app-title' }, '脚本拦截看板'),
        h('nav', { class: 'nav-list' },
          NAV.map((item) =>
            h('a', {
              class: `nav-item${item.path === activePath ? ' router-link-active' : ''}`,
              href: item.path,
              'data-nav': item.path,
              'data-testid': `nav-${item.path.replace(/^\//, '') || 'overview'}`,
              key: item.path,
            }, item.label),
          ),
        ),
      ),
      h('main', { class: 'app-main' },
        h('header', { class: 'app-head' },
          h('span', { class: 'head-desc' }, '登记跨域脚本拦截规则，核对启用前后的请求过滤及安全风险处置。'),
        ),
        main,
      ),
    ),
  )
}

function render(route: Route): void {
  if (route.name === 'overview') {
    renderOverview(main)
  } else {
    renderWorkbench(main, route.moduleKey)
  }
}

startRouter()
onRouteChange((route) => {
  renderShell()
  render(route)
})
renderShell()
render(currentRoute())
