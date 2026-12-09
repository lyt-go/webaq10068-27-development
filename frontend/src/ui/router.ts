/** 轻量 history 路由：只用两个路由，概览与模块工作台，支持深链刷新。 */
export type Route =
  | { name: 'overview' }
  | { name: 'module'; moduleKey: string }

export function parseRoute(path: string): Route {
  const segment = path.split('?')[0].replace(/^\/+|\/+$/g, '')
  if (!segment || segment === 'index.html') return { name: 'overview' }
  return { name: 'module', moduleKey: decodeURIComponent(segment) }
}

export function navigate(path: string): void {
  window.history.pushState({}, '', path)
  dispatchRoute()
}

export type RouteListener = (route: Route) => void

const listeners = new Set<RouteListener>()

export function onRouteChange(listener: RouteListener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function dispatchRoute(): void {
  const route = parseRoute(window.location.pathname)
  for (const listener of listeners) listener(route)
}

export function startRouter(): void {
  window.addEventListener('popstate', dispatchRoute)
  // 侧边栏链接统一拦截成 pushState，避免整页刷新。
  document.addEventListener('click', (event) => {
    const link = (event.target as HTMLElement).closest('a[data-nav]')
    if (!link) return
    event.preventDefault()
    navigate(link.getAttribute('href') ?? '/')
  })
  dispatchRoute()
}

export function currentRoute(): Route {
  return parseRoute(window.location.pathname)
}
