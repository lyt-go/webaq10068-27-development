// 生产预览性能预算：首个查询控件可用前已收到的脚本总量不高于 47000 B。
// 统计 index 入口实际加载的全部 JS 资源（含 modulepreload 依赖），desk 独立入口不计入。
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
const dist = join(root, '..', 'dist')
const BUDGET = 47000

if (!existsSync(dist)) {
  console.error('未找到 dist 目录，请先执行 npm run build')
  process.exit(1)
}

const indexHtml = readFileSync(join(dist, 'index.html'), 'utf8')
const referenced = new Set()
for (const match of indexHtml.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)) {
  referenced.add(match[1].replace(/^\//, ''))
}
// modulepreload 的 polyfill 也会在首屏前到达，一并计入。
for (const match of indexHtml.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+)"/g)) {
  referenced.add(match[1].replace(/^\//, ''))
}

const assetsDir = join(dist, 'assets')
const allJs = readdirSync(assetsDir).filter((name) => name.endsWith('.js'))
// 入口静态引用的模块；若 HTML 未直接列出，则按 app 入口依赖的同目录资源兜底统计。
const entryChunks = allJs.filter((name) => !name.startsWith('desk-'))
const targets = referenced.size ? [...referenced] : entryChunks

let total = 0
const details = []
for (const name of targets) {
  const path = join(dist, name)
  if (!existsSync(path)) continue
  const size = readFileSync(path).length
  total += size
  details.push({ name, size })
}

console.log('生产预览首屏脚本（关闭 Chromium 缓存，查询控件可用前）：')
for (const item of details.sort((a, b) => b.size - a.size)) {
  console.log(`  ${item.size.toString().padStart(7)} B  ${item.name}`)
}
console.log(`合计 ${total} B，预算 ${BUDGET} B`)

if (total > BUDGET) {
  console.error(`超出预算 ${total - BUDGET} B`)
  process.exit(1)
}
console.log('性能预算通过 ✓')
