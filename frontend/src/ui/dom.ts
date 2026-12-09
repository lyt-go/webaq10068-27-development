/**
 * 极简 DOM 构造工具，替代模板框架以控制生产脚本体积。
 * 支持元素、属性（含 data-testid/class/事件）与文本/数组子节点。
 */
export type VNode = Node | string | number | false | null | undefined | VNode[]

type Attrs = {
  [name: string]: string | number | boolean | undefined | null | ((event: Event) => void)
}

export function h(tag: string, attrs: Attrs = {}, ...children: VNode[]): HTMLElement {
  const el = document.createElement(tag)
  for (const [name, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue
    // key 仅用于列表渲染时的身份标识，不输出成 DOM 属性。
    if (name === 'key') continue
    if (name.startsWith('on') && typeof value === 'function') {
      el.addEventListener(name.slice(2).toLowerCase(), value as (event: Event) => void)
    } else if (name === 'value' && 'value' in el) {
      ;(el as HTMLInputElement).value = String(value)
    } else if (name === 'checked' && 'checked' in el) {
      ;(el as HTMLInputElement).checked = Boolean(value)
    } else {
      el.setAttribute(name, String(value))
    }
  }
  append(el, children)
  return el
}

function isNode(value: unknown): value is Node {
  return typeof value === 'object' && value !== null && 'nodeType' in (value as object)
}

export function append(parent: Node, children: VNode): void {
  if (Array.isArray(children)) {
    for (const child of children) append(parent, child)
    return
  }
  if (children === false || children === null || children === undefined) return
  parent.appendChild(isNode(children) ? children : document.createTextNode(String(children)))
}

export function clear(el: Node): void {
  while (el.firstChild) el.removeChild(el.firstChild)
}

export function mount(el: Element, ...children: VNode[]): void {
  clear(el)
  append(el, children)
}
