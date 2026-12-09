import type { EntryRow } from './types'

// 示例数据：首次打开时播种，之后浏览器里的改动优先，重置才会回到这份。
// 用工厂生成，避免 18 个模块 × 3 条样板的重复字面量撑大生产脚本；
// 字段、状态顺序与初始取值和旧版逐字一致。
type SeedSpec = {
  key: string
  fields: string[]
  /** 个别模块第三字段需要固定形态（如表单编号），其余统一用「模块名样例N」。 */
  fixed?: Record<string, string[]>
}

const SPECS: SeedSpec[] = [
  { key: 'filtr', fields: ['规则名称', '匹配模式', '生效范围', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'domain', fields: ['域名', '通配范围', '协议限制', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'script', fields: ['标签来源', '脚本摘要', '哈希校验', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'csp', fields: ['策略名称', '允许来源', '报告端点', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'violation', fields: ['受侵资源', '违规类型', '发生时刻', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'inject', fields: ['检测规则', '目标元素', '检测时刻', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'sandbox', fields: ['隔离标识', '宿主页面', '隔离等级', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'iframe', fields: ['框架来源', '权限声明', '嵌套深度', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'cookie', fields: ['站点范围', '跨站行为', '安全标记', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'redirect', fields: ['起始URL', '跳转次数', '最终目标', '稿件标识', '经手编辑', '登记日期', '备注'] },
  {
    key: 'form',
    fields: ['表单编号', '提交目标', '字段加密', '稿件标识', '经手编辑', '登记日期', '备注'],
    fixed: { 表单编号: ['FORM-0001', 'FORM-0002', 'FORM-0003'] },
  },
  { key: 'storage', fields: ['存储类型', '键名列表', '数据体积', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'worker', fields: ['Worker脚本', '消息端口', '终止条件', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'eval', fields: ['调用来源', '参数预览', '异常处理', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'nav', fields: ['目标URL', '打开方式', '来源验证', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'protoc', fields: ['请求URL', '协议版本', '证书链', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'hash', fields: ['资源路径', '算法名称', '哈希数值', '稿件标识', '经手编辑', '登记日期', '备注'] },
  { key: 'sink', fields: ['汇点路径', '来源分支', '流经标记', '稿件标识', '经手编辑', '登记日期', '备注'] },
]

const STATUSES = ['草稿', '待确认', '已确认']
const DATES = ['2026-09-01', '2026-09-02', '2026-09-03']
const ENTITY_NAME: Record<string, string> = {
  filtr: '拦截规则', domain: '跨域白名单', script: '脚本标签', csp: 'CSP策略',
  violation: '违规事件', inject: '注入检测', sandbox: '沙箱隔离', iframe: '内嵌框架',
  cookie: 'Cookie策略', redirect: '重定向链', form: '表单提交', storage: '存储审计',
  worker: 'Worker审查', eval: 'eval追踪', nav: '导航策略', protoc: '协议检查',
  hash: '资源哈希', sink: '污点汇集',
}

function seedRows(spec: SeedSpec): EntryRow[] {
  const name = ENTITY_NAME[spec.key]
  return [1, 2, 3].map((seq) => {
    const row: EntryRow = {
      id: seq,
      status: STATUSES[seq - 1],
      pending: seq !== 3,
      abnormal: seq === 2,
    }
    for (const field of spec.fields) {
      if (field === '登记日期') {
        row[field] = DATES[seq - 1]
      } else if (spec.fixed?.[field]) {
        row[field] = spec.fixed[field][seq - 1]
      } else {
        row[field] = `${name}样例${seq}`
      }
    }
    return row
  })
}

export const SEED_ROWS: Record<string, EntryRow[]> = Object.fromEntries(
  SPECS.map((spec) => [spec.key, seedRows(spec)]),
)
