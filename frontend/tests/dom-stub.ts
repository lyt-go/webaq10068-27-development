// 轻量 DOM 桩：只实现工作台渲染与事件用到的 API，避免引入 jsdom 依赖。
type ChildNode = El | string
type EventLike = { target?: El; preventDefault?: () => void; [key: string]: unknown }
type Listener = (event: EventLike) => void

export class El {
  tagName: string
  nodeType = 1
  children: ChildNode[] = []
  attributes = new Map<string, string>()
  eventListeners: Record<string, Listener[]> = {}
  parentNode: El | null = null
  private _text = ''
  private _value = ''

  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase()
  }

  get value(): string {
    return this._value
  }
  set value(next: string) {
    this._value = String(next)
    this.attributes.set('value', this._value)
  }

  get dataset(): Record<string, string> {
    const out: Record<string, string> = {}
    for (const name of this.attributes.keys()) {
      if (!name.startsWith('data-')) continue
      const key = name.slice(5).replace(/-([a-z])/g, (_match: string, c: string) => c.toUpperCase())
      const value = this.attributes.get(name)
      if (value !== undefined) out[key] = value
    }
    return out
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value))
    if (name === 'value') this._value = String(value)
  }
  getAttribute(name: string): string | null {
    return this.attributes.has(name) ? (this.attributes.get(name) as string) : null
  }
  addEventListener(type: string, fn: Listener): void {
    ;(this.eventListeners[type] ??= []).push(fn)
  }
  dispatch(type: string, event: EventLike = {}): void {
    for (const fn of this.eventListeners[type] ?? []) fn({ target: this, ...event, preventDefault() {} })
  }
  click(): void {
    this.dispatch('click')
  }
  get firstChild(): ChildNode | null {
    return this.children[0] ?? null
  }
  get lastChild(): ChildNode | null {
    return this.children[this.children.length - 1] ?? null
  }
  appendChild(child: ChildNode): ChildNode {
    this.children.push(child)
    if (child instanceof El) child.parentNode = this
    return child
  }
  append(...nodes: ChildNode[]): void {
    for (const node of nodes) this.appendChild(node)
  }
  removeChild(child: ChildNode): void {
    const i = this.children.indexOf(child)
    if (i >= 0) this.children.splice(i, 1)
  }
  replaceChildren(...nodes: ChildNode[]): void {
    this.children = []
    this.append(...nodes)
  }
  querySelectorAll(selector: string): El[] {
    return collect(this).filter((el) => matches(el, selector))
  }
  querySelector(selector: string): El | null {
    return this.querySelectorAll(selector)[0] ?? null
  }
  closest(selector: string): El | null {
    let node: El | null = this
    while (node) {
      if (matches(node, selector)) return node
      node = node.parentNode
    }
    return null
  }
  contains(node: El): boolean {
    return node === this || collect(this).includes(node)
  }
  get textContent(): string {
    if (this.children.length === 0) return this._text
    return this.children.map((c) => (c instanceof El ? c.textContent : String(c))).join('')
  }
  set textContent(value: string) {
    this.children = []
    this._text = String(value)
  }
  get className(): string {
    return this.getAttribute('class') ?? ''
  }
  set className(value: string) {
    this.setAttribute('class', value)
  }
}

function collect(root: El): El[] {
  const out: El[] = [root]
  for (const child of root.children) {
    if (child instanceof El) out.push(...collect(child))
  }
  return out
}

function matchAttr(el: El, body: string): boolean {
  const prefixMatch = body.match(/^([a-zA-Z-]+)\^="([^"]*)"/)
  if (prefixMatch) {
    const [, attr, prefix] = prefixMatch
    const value = el.getAttribute(attr)
    return value !== null && value.startsWith(prefix)
  }
  const exactMatch = body.match(/^([a-zA-Z-]+)="([^"]*)"/)
  if (exactMatch) {
    const [, attr, expected] = exactMatch
    return el.getAttribute(attr) === expected
  }
  return el.attributes.has(body)
}

function matches(el: El, selector: string): boolean {
  // 复合选择器：标签 + 若干属性/类，例如 input[data-testid^="filter-"]
  const tagMatch = selector.match(/^[a-zA-Z]+/)
  if (tagMatch && el.tagName !== tagMatch[0].toUpperCase()) return false
  const rest = tagMatch ? selector.slice(tagMatch[0].length) : selector
  if (!rest) return true
  const parts = rest.match(/\[.*?\]|\.[\w-]+/g) ?? []
  return parts.every((part) => {
    if (part.startsWith('[')) return matchAttr(el, part.slice(1, -1))
    return el.className.split(/\s+/).includes(part.slice(1))
  })
}

type StubDocument = {
  createElement: (tag: string) => El
  querySelector: (selector: string) => El | null
  body: El
  createTextNode: (text: string) => string
}

export function installDom(): El {
  const root = new El('div')
  const g = globalThis as unknown as { document?: StubDocument; URL?: typeof URL; Blob?: typeof Blob }
  g.document = {
    createElement: (tag: string) => new El(tag),
    querySelector: (selector: string) => (selector === '#app' ? root : root.querySelector(selector)),
    body: new El('body'),
    createTextNode: (text: string) => text,
  }
  g.URL = class {
    static createObjectURL(): string {
      return 'blob:test'
    }
    static revokeObjectURL(): void {}
  } as unknown as typeof URL
  g.Blob = class {
    parts: unknown[]
    constructor(parts: unknown[]) {
      this.parts = parts
    }
  } as unknown as typeof Blob
  return root
}

export function byTestId(root: El, id: string): El[] {
  return collect(root).filter((el) => el.getAttribute('data-testid') === id)
}

export function clickByTestId(root: El, id: string): El {
  const el = byTestId(root, id)[0]
  if (!el) throw new Error(`找不到 data-testid=${id}`)
  el.click()
  return el
}
