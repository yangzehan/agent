# Feishu Codex Dashboard

这个项目现在是一套基于 TypeScript 的本地控制台，用来把第三方机器人接入本地 Codex。

当前这一轮只内置了 `Feishu` provider，但整体入口已经切成 dashboard 形态：

- 首页是卡片式总览页
- `Providers` 页面展示可接入的平台
- `Feishu` provider 页面管理多个独立实例
- 每个实例都有独立的配置、运行状态、Web Chat、Feishu History

飞书接入默认使用 **长连接 / WebSocket**，不要求公网回调地址。

## 技术栈

- 前端：React 19、TypeScript、Vite、React Router、TanStack Query、Tailwind CSS
- 后端：Fastify、TypeScript、Zod
- 存储：本地 JSON 文件
- 测试：Vitest、Testing Library

## 整体架构

项目可以看成 5 层：

1. Dashboard UI
2. Fastify API / 编排层
3. Provider Runtime 层
4. Codex Bridge 层
5. 本地存储与保留策略层

### 1. Dashboard UI

对应目录：

- `client/src/components`
- `client/src/pages`
- `client/src/app`

职责：

- 提供首页、Providers 页、Feishu 实例页
- 在实例页里编辑 Feishu / Codex 配置
- 直接在网页里和指定实例的 Codex 会话对话
- 查看该实例最近保留的 Feishu 历史消息

### 2. Fastify API / 编排层

对应目录：

- `server/src/app.ts`
- `server/src/routes`
- `server/src/services`

职责：

- 提供 dashboard/provider/instance/chat/history API
- 统一做实例级别的创建、修改、复制、删除、启动、停止、检查
- 协调 Feishu runtime、Codex bridge、聊天会话、历史记录

### 3. Provider Runtime 层

对应目录：

- `server/src/providers`
- `server/src/runtime`

职责：

- 管理 Feishu 长连接实例
- 保证一个后端进程里可以同时运行多个 Feishu 实例
- 每个实例单独维护连接状态、错误信息、最近事件时间、排队会话数

### 4. Codex Bridge 层

对应文件：

- `server/src/lib/codex.ts`

职责：

- 调用本地 `codex` CLI
- 维护实例级 Web Chat / Feishu 会话对应的 Codex thread
- 把每轮 assistant 输出落盘，供网页和飞书历史查看

### 5. 本地存储与保留策略层

对应目录：

- `server/src/repositories`
- `server/src/lib`

职责：

- 保存 provider 实例定义
- 保存会话与消息
- 保存 runtime 状态
- 在查询 Feishu History 时执行按实例 retention 的清理

默认保留策略是 **4 天**。

## 当前支持的能力

- 首页 Dashboard
- Providers 列表
- Feishu provider 多实例管理
- 单实例配置编辑
- 单实例 `Start / Stop / Check`
- 单实例 `Duplicate / Delete`
- 单实例 Web Chat
- 单实例 Feishu History
- 历史消息 4 天保留
- 旧单实例配置自动迁移到默认 Feishu 实例

## 路由

页面路由：

- `/`
- `/providers`
- `/providers/feishu`
- `/providers/feishu/:instanceId`

核心 API：

- `GET /api/dashboard`
- `GET /api/providers`
- `GET /api/providers/feishu/instances`
- `POST /api/providers/feishu/instances`
- `GET /api/providers/feishu/instances/:instanceId`
- `PATCH /api/providers/feishu/instances/:instanceId`
- `DELETE /api/providers/feishu/instances/:instanceId`
- `POST /api/providers/feishu/instances/:instanceId/start`
- `POST /api/providers/feishu/instances/:instanceId/stop`
- `POST /api/providers/feishu/instances/:instanceId/check`
- `GET /api/providers/feishu/instances/:instanceId/chat`
- `POST /api/providers/feishu/instances/:instanceId/chat`
- `POST /api/providers/feishu/instances/:instanceId/chat/reset`
- `GET /api/providers/feishu/instances/:instanceId/history`

## 本地数据文件

运行时数据默认写在项目根目录下的 `.data/`：

- `.data/instances.json`
- `.data/sessions.json`
- `.data/messages.json`

如果项目根目录下还存在旧版 `.data/runtime-config.json`，并且当前还没有任何 Feishu 实例，启动时会自动迁移出一个：

- 名称：`Default Feishu`
- provider：`feishu`
- retention：`4` 天

## 启动方式

安装依赖：

```bash
npm install
```

开发模式：

```bash
npm run dev
```

这会启动：

- Fastify API
- 由 Fastify 托管的 Vite 前端入口

默认端口：

```text
http://127.0.0.1:3000
```

如果要换端口：

```bash
PORT=3310 npm run dev
```

生产式本地启动：

```bash
npm run build
npm start
```

其中：

- `npm run build` 会构建前端静态产物到 `dist/client`
- `npm start` 会用 Fastify 托管 `dist/client`

## 如何接入飞书

1. 在飞书开放平台创建企业自建应用
2. 开启机器人能力
3. 在“事件与回调”里选择 **长连接接收事件**
4. 订阅事件 `im.message.receive_v1`
5. 在本地 dashboard 里创建一个 Feishu 实例
6. 填入该实例对应的 `App ID`、`App Secret`
7. 保存后点击 `Check`
8. 通过 `Start` 拉起该实例的长连接
9. 把机器人加入群聊

这个模式下不需要 `ngrok`、`cloudflared` 或其他公网回调地址。

## 实例会话模型

每个 Feishu 实例彼此独立，包含：

- 独立配置
- 独立 runtime
- 独立 Web Chat 会话
- 独立 Feishu 对话历史

Feishu 侧上下文复用规则：

- 单聊：按聊天维度复用
- 群聊：按 `chat_id + sender.open_id` 维度复用，避免多人串线

Web Chat 侧上下文复用规则：

- 每个实例维护自己的网页聊天会话
- 点击 `Reset` 会清空该实例的网页聊天上下文

## 验证命令

```bash
npm run lint
npx vitest run
npm run build
```

## 当前边界

- 这一轮只真正实现了 `Feishu` provider
- `Slack`、`Microsoft Teams` 只是 dashboard 占位卡片
- provider 插件化机制这次没有落地
- 鉴权暂未实现，更适合本机或受控内网环境
