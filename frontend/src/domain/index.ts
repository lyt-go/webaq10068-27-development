import type { ModuleMeta } from '@/data/types'

/**
 * 轻量领域注册表：工作台只用到「必填校验」和「动作目标」两个能力，
 * 各模块的格式告警、跨模块校验、聚合快照等不进入首屏脚本。
 * 规则与各 domain/<模块>.ts 中的 REQUIRED_FIELDS / ACTION_RULES 保持一致。
 */
type DomainRules = {
  required: string[]
  actionTargets: Record<string, string>
}

const CONFIRM_ACTIONS: Record<string, string> = {
  filtr: '启用规则',
  domain: '登记白名单',
  script: '确认标签',
  csp: '部署策略',
  violation: '记录违规',
  inject: '启动检测',
  sandbox: '确认隔离',
  iframe: '确认框架',
  cookie: '确认策略',
  redirect: '追踪跳转',
  form: '确认提交',
  storage: '审计存储',
  worker: '审查Worker',
  eval: '追踪eval',
  nav: '确认导航',
  protoc: '检查协议',
  hash: '验证哈希',
  sink: '汇集污点',
}

// 各模块必填字段（对应 domain 文件里的 REQUIRED_FIELDS，均为前三个业务字段）。
const REQUIRED: Record<string, string[]> = {
  filtr: ['规则名称', '匹配模式', '生效范围'],
  domain: ['域名', '通配范围', '协议限制'],
  script: ['标签来源', '脚本摘要', '哈希校验'],
  csp: ['策略名称', '允许来源', '报告端点'],
  violation: ['受侵资源', '违规类型', '发生时刻'],
  inject: ['检测规则', '目标元素', '检测时刻'],
  sandbox: ['隔离标识', '宿主页面', '隔离等级'],
  iframe: ['框架来源', '权限声明', '嵌套深度'],
  cookie: ['站点范围', '跨站行为', '安全标记'],
  redirect: ['起始URL', '跳转次数', '最终目标'],
  form: ['表单编号', '提交目标', '字段加密'],
  storage: ['存储类型', '键名列表', '数据体积'],
  worker: ['Worker脚本', '消息端口', '终止条件'],
  eval: ['调用来源', '参数预览', '异常处理'],
  nav: ['目标URL', '打开方式', '来源验证'],
  protoc: ['请求URL', '协议版本', '证书链'],
  hash: ['资源路径', '算法名称', '哈希数值'],
  sink: ['汇点路径', '来源分支', '流经标记'],
}

const rulesCache = new Map<string, DomainRules>()

function rulesFor(key: string): DomainRules {
  const cached = rulesCache.get(key)
  if (cached) return cached
  const confirm = CONFIRM_ACTIONS[key]
  const rules: DomainRules = {
    required: REQUIRED[key] ?? [],
    actionTargets: {
      [confirm]: '已确认',
      提交确认: '待确认',
      撤回记录: '已撤回',
    },
  }
  rulesCache.set(key, rules)
  return rules
}

export type DomainApi = {
  validate(values: Record<string, string>): string[]
  actionTarget(action: string): string | undefined
}

export function domainFor(key: string): DomainApi {
  const rules = rulesFor(key)
  return {
    validate(values: Record<string, string>): string[] {
      return rules.required.filter((field) => !values[field]?.trim())
    },
    actionTarget(action: string): string | undefined {
      return rules.actionTargets[action]
    },
  }
}

export function requiredFields(key: string): string[] {
  return rulesFor(key).required
}

export type { ModuleMeta }
