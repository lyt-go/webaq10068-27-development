# 脚本拦截看板

登记跨域脚本拦截规则，核对启用前后的请求过滤及安全风险处置。

界面使用原生 TypeScript + Vite（不引入前端框架，以满足首屏脚本体积预算）。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 原生 TS + Vite 前端（唯一运行单元）
│   ├── src/main.ts           入口：外壳、路由与首屏渲染
│   ├── src/views/            workbench.ts（共享工作台）/ overview.ts（运营概览）
│   ├── src/ui/               dom.ts（极简 DOM 构造）/ router.ts（轻量 history 路由）
│   ├── src/domain/
│   │   ├── index.ts          轻量领域注册表：必填校验与动作目标
│   │   └── handoff.ts        失败确认的待办凭据与接班续办
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、续办、导出
│   ├── src/data/             模块元数据 / 示例数据（工厂生成）/ localStorage 持久化
│   ├── scripts/check-budget.mjs  生产预览首屏脚本体积预算（≤ 47000 B）
│   └── tests/                node:test 单元测试与 DOM 集成测试
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建与预览：

```bash
cd frontend
npm run build      # tsc 类型检查 + vite build + 体积预算校验
npm run preview
```

## 失败确认的接班办理（沙箱隔离）

存储容量异常时，确认隔离的写入会失败。数据层采用「先序列化、再一次性原子落盘」：写入抛错时
内存与存储都保留写入前的原状态，列表、导出和重开页面读到的是同一份真实结果，不会冒报已确认。

- **待办凭据**：确认请求前可取得一份凭据，指向原编号、当次已核实的隔离范围（摘要）与原操作者，
  存于独立存储键。另一窗口在业务键写满期间也能独立读回。
- **接班续办**：腾出空间且隔离范围未被修改时，接班人持有效凭据、从原编号提交一次恢复即可，
  不另选记录。系统沿用已核实的原确认请求完成办理；若仍需有权限的人再确认，续办结果会明确标注。
- **幂等与隔离**：同一凭据重复提交不会产生第二笔确认，另一条记录不会被误确认；隔离范围被改动后
  摘要对不上，续办被拒绝；凭据可作废。
- **清单摘要**：业务清单与续办结果清单各自带摘要，可用摘要不同的「原清单 / 恢复后清单」核对。
  发起确认但未写入时清单如实保留失败状态；恢复确实完成后，查询与新下载都只有一笔指向原记录的已确认。

测试可通过 `setStorageFull(true)` / `failNextWrites(n)` 注入配额耗尽故障，模拟写满与腾出空间。

## 测试与性能

```bash
cd frontend
npm test           # node:test：存储原子性、续办演练、服务逻辑、DOM 集成
npm run perf       # 生产预览首屏脚本体积预算（独立于功能测试复测）
```

生产预览（关闭 Chromium 缓存）在首个查询控件可用前，已收到的脚本总量不高于 **47000 B**；
当前约 29 KB，由 `scripts/check-budget.mjs` 在构建时强校验。

## 业务模块

| 模块 | 目录键 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 拦截规则 | `filtr` | 拦截规则 | 规则名称、匹配模式、生效范围 |
| 跨域白名单 | `domain` | 跨域白名单 | 域名、通配范围、协议限制 |
| 脚本标签 | `script` | 脚本标签 | 标签来源、脚本摘要、哈希校验 |
| CSP策略 | `csp` | CSP策略 | 策略名称、允许来源、报告端点 |
| 违规事件 | `violation` | 违规事件 | 受侵资源、违规类型、发生时刻 |
| 注入检测 | `inject` | 注入检测 | 检测规则、目标元素、检测时刻 |
| 沙箱隔离 | `sandbox` | 沙箱隔离 | 隔离标识、宿主页面、隔离等级 |
| 内嵌框架 | `iframe` | 内嵌框架 | 框架来源、权限声明、嵌套深度 |
| Cookie策略 | `cookie` | Cookie策略 | 站点范围、跨站行为、安全标记 |
| 重定向链 | `redirect` | 重定向链 | 起始URL、跳转次数、最终目标 |
| 表单提交 | `form` | 表单提交 | 表单编号、提交目标、字段加密 |
| 存储审计 | `storage` | 存储审计 | 存储类型、键名列表、数据体积 |
| Worker审查 | `worker` | Worker审查 | Worker脚本、消息端口、终止条件 |
| eval追踪 | `eval` | eval追踪 | 调用来源、参数预览、异常处理 |
| 导航策略 | `nav` | 导航策略 | 目标URL、打开方式、来源验证 |
| 协议检查 | `protoc` | 协议检查 | 请求URL、协议版本、证书链 |
| 资源哈希 | `hash` | 资源哈希 | 资源路径、算法名称、哈希数值 |
| 污点汇集 | `sink` | 污点汇集 | 汇点路径、来源分支、流经标记 |

## 约定

- 所有模块共享 `frontend/src/views/workbench.ts`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据由
  `frontend/src/data/seed.ts` 工厂生成，重置后回到初始三态（草稿 / 待确认 / 已确认）。
- 状态流转由 `local-service.ts` 统一落盘，必填校验和动作规则在
  `frontend/src/domain/index.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `script-guard-desk:entries` 这一项，或调用 `resetModule(模块)`。
