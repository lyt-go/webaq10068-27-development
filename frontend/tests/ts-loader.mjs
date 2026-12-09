// 测试用 ESM 解析钩子：让 node:test 能识别项目里无扩展名 / .ts 的相对导入，
// 以及 '@/' 路径别名。生产构建仍由 Vite 处理，这个文件不进入 dist。
import { existsSync, statSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, isAbsolute, resolve as resolvePath } from 'node:path'

const root = resolvePath(dirname(fileURLToPath(import.meta.url)), '..')

export async function resolve(specifier, context, nextResolve) {
  let candidateBase
  if (specifier.startsWith('@/')) {
    candidateBase = resolvePath(root, 'src', specifier.slice(2))
  } else if (specifier.startsWith('./') || specifier.startsWith('../') || isAbsolute(specifier)) {
    const parent = context.parentURL ? fileURLToPath(context.parentURL) : root
    candidateBase = resolvePath(dirname(parent), specifier)
  } else {
    return nextResolve(specifier, context)
  }
  const candidates = [candidateBase, `${candidateBase}.ts`, resolvePath(candidateBase, 'index.ts')]
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return { url: pathToFileURL(candidate).href, shortCircuit: true }
    }
  }
  return nextResolve(specifier, context)
}
