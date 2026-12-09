import type { ModuleMeta } from './types'

// 工作台从此处读取各模块的字段、状态和可执行操作。
// 18 个模块共享同一套状态/动作骨架，差异只在名称与字段，用工厂生成以控制脚本体积。
type ModuleSpec = {
  key: string
  name: string
  fields: string[]
  /** 确认类动作名称，默认「确认隔离」式的业务动词在各模块单独给出。 */
  confirm: string
}

const STATUSES = ['草稿', '待确认', '已确认', '已撤回']

const SPECS: ModuleSpec[] = [
  { key: 'filtr', name: '拦截规则', confirm: '启用规则', fields: ['规则名称', '匹配模式', '生效范围', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'domain', name: '跨域白名单', confirm: '登记白名单', fields: ['域名', '通配范围', '协议限制', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'script', name: '脚本标签', confirm: '确认标签', fields: ['标签来源', '脚本摘要', '哈希校验', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'csp', name: 'CSP策略', confirm: '部署策略', fields: ['策略名称', '允许来源', '报告端点', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'violation', name: '违规事件', confirm: '记录违规', fields: ['受侵资源', '违规类型', '发生时刻', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'inject', name: '注入检测', confirm: '启动检测', fields: ['检测规则', '目标元素', '检测时刻', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'sandbox', name: '沙箱隔离', confirm: '确认隔离', fields: ['隔离标识', '宿主页面', '隔离等级', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'iframe', name: '内嵌框架', confirm: '确认框架', fields: ['框架来源', '权限声明', '嵌套深度', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'cookie', name: 'Cookie策略', confirm: '确认策略', fields: ['站点范围', '跨站行为', '安全标记', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'redirect', name: '重定向链', confirm: '追踪跳转', fields: ['起始URL', '跳转次数', '最终目标', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'form', name: '表单提交', confirm: '确认提交', fields: ['表单编号', '提交目标', '字段加密', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'storage', name: '存储审计', confirm: '审计存储', fields: ['存储类型', '键名列表', '数据体积', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'worker', name: 'Worker审查', confirm: '审查Worker', fields: ['Worker脚本', '消息端口', '终止条件', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'eval', name: 'eval追踪', confirm: '追踪eval', fields: ['调用来源', '参数预览', '异常处理', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'nav', name: '导航策略', confirm: '确认导航', fields: ['目标URL', '打开方式', '来源验证', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'protoc', name: '协议检查', confirm: '检查协议', fields: ['请求URL', '协议版本', '证书链', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'hash', name: '资源哈希', confirm: '验证哈希', fields: ['资源路径', '算法名称', '哈希数值', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'sink', name: '污点汇集', confirm: '汇集污点', fields: ['汇点路径', '来源分支', '流经标记', '稿件标识', '经手编辑', '登记日期', '备注'] },
]

function buildMeta(spec: ModuleSpec): ModuleMeta {
  const actions = [spec.confirm, '提交确认', '撤回记录']
  return {
    key: spec.key,
    name: spec.name,
    entity: spec.name,
    desc: `编辑核对${spec.fields[0]}与${spec.fields[1]}后执行${spec.confirm}。`,
    fields: spec.fields,
    statuses: STATUSES,
    actions,
    hold: null,
    actionTargets: {
      [spec.confirm]: '已确认',
      提交确认: '待确认',
      撤回记录: '已撤回',
    },
    metrics: [`${spec.name}总数`, `待确认${spec.name}`, `已确认${spec.name}`],
  }
}

export const MODULES: ModuleMeta[] = SPECS.map(buildMeta)

export const MODULE_BY_KEY: Map<string, ModuleMeta> = new Map(
  MODULES.map((item) => [item.key, item]),
)

export function moduleMeta(key: string): ModuleMeta {
  const meta = MODULE_BY_KEY.get(key)
  if (!meta) throw new Error(`没有登记名为 ${key} 的业务模块`)
  return meta
}
