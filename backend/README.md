# MQA MacLite 后端（mqa-api）

网站是纯静态页面（GitHub Pages），这个目录是它的后端 API：
一个跑在 Cloudflare Workers 上的小服务，数据存在 Cloudflare D1（SQLite）。

```
浏览器 (happppy-mac.github.io)
   │  fetch
   ▼
mqa-api Worker ──► D1: messages    联系表单留言
   │              └─ app_stats      软件下载次数
   └─ ADMIN_TOKEN（secret，只用于管理接口）
```

目前提供：

- 联系表单收件（带校验、蜜罐防机器人、按 IP 限流）
- 软件下载次数统计
- 用户账号：邮箱 + 密码注册、登录、退出、查询当前登录用户
- 管理员查看 / 标记已读 / 删除留言，查看注册用户和下载统计

## 接口

| 方法     | 路径                                                         | 说明                                                                                              |
| -------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `GET`    | `/v1/health`                                                 | 健康检查                                                                                          |
| `POST`   | `/v1/contact`                                                | `{name, email, subject?, message, website?}` → 保存留言（`website` 是蜜罐字段，正常人留空）       |
| `POST`   | `/v1/apps/:slug/download`                                    | 下载次数 +1 → `{slug, downloads}`；slug 必须在 `ALLOWED_APP_SLUGS` 里，否则 404；每 IP 每小时限流 |
| `GET`    | `/v1/apps/:slug/stats`                                       | 单个软件下载次数（未登记的 slug 返回 404）                                                        |
| `GET`    | `/v1/apps/stats`                                             | 所有已登记软件的下载次数                                                                          |
| `POST`   | `/v1/auth/register`                                          | `{name, email, password}` → 注册并直接登录，返回 `{user, token, expiresAt}`                       |
| `POST`   | `/v1/auth/login`                                             | `{email, password}` → 登录，返回 `{user, token, expiresAt}`                                       |
| `POST`   | `/v1/auth/logout`                                            | 退出当前登录（`Authorization: Bearer <token>`）                                                   |
| `POST`   | `/v1/auth/logout-others`                                     | 退出其他设备上的登录（`Authorization: Bearer <token>`），当前会话保留                             |
| `GET`    | `/v1/auth/me`                                                | 当前登录用户信息（`Authorization: Bearer <token>`）                                               |
| `PATCH`  | `/v1/auth/me`                                                | `{name}` → 修改显示名称，返回 `{user}`                                                            |
| `DELETE` | `/v1/auth/me`                                                | `{password}` → 验证密码后永久删除账号和所有会话                                                   |
| `POST`   | `/v1/auth/change-password`                                   | `{currentPassword, newPassword}` → 修改密码，其他设备会被登出，当前会话保留                       |
| `GET`    | `/v1/admin/overview`                                         | 管理员：留言总数 / 未读数 + 注册用户数 + 下载统计（`X-Admin-Token`）                              |
| `GET`    | `/v1/admin/users?limit=50&offset=0`                          | 管理员：注册用户列表（`X-Admin-Token`）                                                           |
| `GET`    | `/v1/admin/messages?status=all\|new\|read&limit=50&offset=0` | 管理员：留言列表（`X-Admin-Token`）                                                               |
| `POST`   | `/v1/admin/messages/:id/read`                                | 管理员：标记为已读（`X-Admin-Token`）                                                             |
| `DELETE` | `/v1/admin/messages/:id`                                     | 管理员：删除留言（`X-Admin-Token`）                                                               |

错误统一返回 `{ "error": { "code": "...", "message": "..." } }`，`message` 可以直接显示给用户。

安全与限制：

- 只允许 `ALLOWED_ORIGINS` 里的网站跨域调用（默认 `https://happppy-mac.github.io`；本地开发时放行 `http://localhost:*` 和 `http://127.0.0.1:*`）
- 同一 IP 每小时最多提交 `CONTACT_RATE_LIMIT_PER_HOUR`（默认 5）条留言；IP 只存 SHA-256 哈希，不存明文
- 下载统计只接受 `ALLOWED_APP_SLUGS` 里登记过的软件 slug，别的 slug 返回 404，不会往数据库里写新行；同一 IP 每小时最多 `DOWNLOAD_RATE_LIMIT_PER_HOUR`（默认 30）次，超出返回 429
- 请求体上限 32 KB：先看 `Content-Length` 提前拒绝，没有这个头时也是边读边计数、超过就中断，不会把超大请求整个读进内存
- 管理接口用 `X-Admin-Token` 请求头，比较时做了哈希 + 恒定时间比较；同一 IP 在 `ADMIN_FAIL_WINDOW_MINUTES`（默认 15 分钟）内输错 `ADMIN_FAIL_LIMIT`（默认 10）次后暂时返回 429
- 限流计数存在 `rate_limits` 表（固定时间窗），过期行会自动清理
- 账号密码用 PBKDF2-SHA256（10 万次迭代 + 随机盐）哈希后存储，数据库里没有明文密码；任何接口响应都不会返回密码哈希
- 登录会话是 32 字节随机 token，数据库只存 SHA-256 哈希，有效期 30 天；退出登录立即失效
- 改密码 / 删账号都要先输入当前密码，输错同样计入 `LOGIN_FAIL_LIMIT` 限流；改密码后其他设备的会话立即失效
- 账号设置接口允许的跨域方法包含 `PATCH` 和 `DELETE`，请求头允许 `authorization`
- 登录失败同一 IP 在 `LOGIN_FAIL_WINDOW_MINUTES`（默认 15 分钟）内超过 `LOGIN_FAIL_LIMIT`（默认 10）次会被暂时锁住；邮箱不存在时也会跑一次哈希，避免通过响应时间判断邮箱是否注册
- 同一 IP 每小时最多注册 `REGISTER_RATE_LIMIT_PER_HOUR`（默认 10）个账号
- 所有响应带 `X-Content-Type-Options: nosniff` 和 `Cache-Control: no-store`

### 可调参数（`cloudflare.config.ts` 的 `env`）

| 变量                           | 默认值                          | 说明                              |
| ------------------------------ | ------------------------------- | --------------------------------- |
| `ALLOWED_ORIGINS`              | `https://happppy-mac.github.io` | 允许跨域调用 API 的网站，逗号分隔 |
| `ALLOWED_APP_SLUGS`            | `iym-autoclicker`               | 允许统计下载的软件 slug，逗号分隔 |
| `CONTACT_RATE_LIMIT_PER_HOUR`  | `5`                             | 每个 IP 每小时最多留言条数        |
| `DOWNLOAD_RATE_LIMIT_PER_HOUR` | `30`                            | 每个 IP 每小时最多上报下载次数    |
| `ADMIN_FAIL_LIMIT`             | `10`                            | 管理员密钥连续输错多少次后锁定    |
| `ADMIN_FAIL_WINDOW_MINUTES`    | `15`                            | 管理员失败计数的窗口时间（分钟）  |
| `REGISTER_RATE_LIMIT_PER_HOUR` | `10`                            | 每个 IP 每小时最多注册账号数      |
| `LOGIN_FAIL_LIMIT`             | `10`                            | 登录密码连续输错多少次后暂时锁定  |
| `LOGIN_FAIL_WINDOW_MINUTES`    | `15`                            | 登录失败计数的窗口时间（分钟）    |

> 新增软件后，记得把新的 slug 加到 `ALLOWED_APP_SLUGS`（逗号分隔）再重新部署，下载统计才会统计它。

## 本地开发

```bash
cd backend
npm install
cp .dev.vars.example .dev.vars   # 里面是本地用的假 ADMIN_TOKEN，可按需改
npm run dev
```

开发模式会自动在本地模拟的 D1 里建表，不需要手动迁移。
把 `cf dev` 输出的地址（通常是 `http://localhost:5173`）填到根目录 `site-content.js` 顶部的
`API_BASE`，再访问本地网站就能联调（记得用 `python3 -m http.server` 起静态站点）。

```bash
npm test          # 本地 Workers 运行时里的接口测试
npm run typecheck
npm run check
```

手动试一下：

```bash
curl http://localhost:5173/v1/health
curl -X POST http://localhost:5173/v1/admin/overview -H "x-admin-token: mqa-dev-admin-token"
```

## 部署到 Cloudflare

> 现状：已经部署上线，地址是 `https://mqa-api.mqa-malite.workers.dev`（Worker `mqa-api`，D1 数据库 `mqa-api-db` 已建表）。
> 平时改了 `backend/` 里的代码，只需要 `cd backend && npm run dev` 本地测试，然后 `npm run deploy` 重新部署即可，
> 不需要再建库、迁移或重新设置密钥。
>
> 下面是从零部署的完整步骤，留作记录或换账号时参考。

1. 登录并创建 D1 数据库：

   ```bash
   cf auth login
   cf auth whoami
   cf d1 create --name mqa-api-db
   ```

   记下输出里的 `uuid`（database ID），给线上数据库建表：

   ```bash
   cf d1 migrations apply <DATABASE_ID> --dir migrations
   ```

2. 生成管理员密钥并用 secrets 文件首次部署（`cf` 要求首次部署时一并带上密钥）：

   ```bash
   cd backend
   (umask 077; openssl rand -hex 32 > .admin-token)   # 本机保存一份，已被 .gitignore 忽略
   (umask 077; printf 'ADMIN_TOKEN=%s\n' "$(cat .admin-token)" > /tmp/mqa-secrets.env)
   cf deploy --secrets-file /tmp/mqa-secrets.env
   rm -f /tmp/mqa-secrets.env
   ```

   不要把真实 token 写进仓库或发到聊天里。之后在 Cloudflare Dashboard →
   Workers & Pages → `mqa-api` → Settings → Variables and Secrets 可以查看 / 修改这个 Secret。

3. 部署后会得到一个 `https://mqa-api.<你的子域>.workers.dev` 地址，先验证：

   ```bash
   curl https://mqa-api.<你的子域>.workers.dev/v1/health
   # {"ok":true,"service":"mqa-api","time":"..."}
   ```

4. 打开根目录 `site-content.js`，把 `API_BASE` 改成这个地址（末尾不要加 `/`），提交推送后
   GitHub Pages 自动更新，联系表单和下载统计就接上后端了。

5. 以后更新代码只需要重新构建并部署（密钥已经在 Cloudflare 上，不用再传）：

   ```bash
   cd backend
   npm run deploy
   ```

   如果以后改了数据库表结构，再执行一次 `cf d1 migrations apply <DATABASE_ID> --dir migrations`。

如果 `API_BASE` 留空：联系表单会自动改成打开邮件客户端发送，下载统计直接跳过，页面其余功能不受影响。

## 目录

```
backend/
├─ cloudflare.config.ts   Worker、D1、环境变量与 secret 声明
├─ migrations/0001_init.sql, 0002_users.sql
├─ src/
│  ├─ index.ts            路由 + 各接口实现
│  ├─ db.ts               D1 查询、本地自动建表
│  ├─ auth.ts             管理员 / 用户登录校验、随机 token、SHA-256
│  ├─ passwords.ts        PBKDF2 密码哈希与校验
│  ├─ http.ts             JSON / 错误 / 输入清洗
│  ├─ schema.ts / vite-env.d.ts
└─ test/index.test.ts     接口测试
```

## 数据表

- `messages`：联系表单留言（`name, email, subject, message, ip_hash, status, created_at`）
- `app_stats`：每个软件一行（`slug, downloads, updated_at`）
- `rate_limits`：固定时间窗限流计数（`key, count, window_end`），过期的行自动删除
- `users`：注册用户（`email, name, password_hash, created_at`）
- `user_sessions`：登录会话（`token_hash, user_id, created_at, expires_at, last_seen_at`）

## 增长功能（评论、邮件、订阅、统计、GitHub 登录）

新增迁移：`migrations/0003_growth.sql`（`users` 增加 `email_verified` / `github_id`；新增 `reviews`、`email_tokens`、`oauth_states`、`subscribers`、`download_daily`、`page_views` 表）。

| 方法             | 路径                                                | 说明                                                                    |
| ---------------- | --------------------------------------------------- | ----------------------------------------------------------------------- |
| `GET` / `POST`   | `/v1/apps/:slug/reviews`                            | 查看评价与评分汇总 / 发表或修改自己的评价（需登录，1–5 星）             |
| `DELETE`         | `/v1/apps/:slug/reviews/me`                         | 删除自己的评价                                                          |
| `POST`           | `/v1/auth/forgot`                                   | `{email}` → 发送重置密码邮件（30 分钟有效；本地开发直接返回 `devLink`） |
| `POST`           | `/v1/auth/reset-password`                           | `{token, newPassword}` → 重置密码，吊销所有旧会话并标记邮箱已验证       |
| `POST`           | `/v1/auth/verify-email/send`                        | 给当前登录用户发送 / 重发验证邮件                                       |
| `POST`           | `/v1/auth/verify-email`                             | `{token}` → 验证邮箱                                                    |
| `GET`            | `/v1/auth/providers`                                | 可用的第三方登录方式 `{github: true/false}`                             |
| `GET`            | `/v1/auth/github/start`、`/v1/auth/github/callback` | GitHub OAuth 登录（需配置 `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`） |
| `GET`            | `/v1/stats`                                         | 公开站点数据 `{downloads, users, apps}`                                 |
| `GET`            | `/v1/apps/stats?period=week`                        | 近 7 天下载量（不带参数为总下载量）                                     |
| `POST`           | `/v1/subscribe`                                     | `{email}` → 订阅新软件发布通知                                          |
| `POST`           | `/v1/analytics/view`                                | `{path}` → 页面访问计数（只记页面名，不存 IP）                          |
| `GET` / `DELETE` | `/v1/admin/reviews`、`/v1/admin/reviews/:id`        | 管理员查看 / 删除评价                                                   |
| `GET`            | `/v1/admin/subscribers`                             | 管理员查看订阅者列表                                                    |

`/v1/admin/overview` 额外返回 `reviews.total`、`subscribers.total` 和 `views: { today, week }`（近 7 天访问量）。

### 新增环境变量（`cloudflare.config.ts`）

| 变量                                                  | 默认值                                | 说明                                                                                     |
| ----------------------------------------------------- | ------------------------------------- | ---------------------------------------------------------------------------------------- |
| `SITE_URL`                                            | `https://happppy-mac.github.io`       | 邮件里重置 / 验证链接的站点地址                                                          |
| `NOTIFY_EMAIL`                                        | `maxtt.q@icloud.com`                  | 新留言 / 新评价 / 新订阅通知发到这个邮箱                                                 |
| `RESEND_API_KEY`（Secret）                            | 未设置                                | Resend 邮件服务密钥；未设置时无法发重置 / 验证邮件（本地开发只记录日志并返回 `devLink`） |
| `MAIL_FROM`                                           | `MQA MacLite <onboarding@resend.dev>` | 发件人；用 Resend 时需是已验证域名或默认 onboarding 地址                                 |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`（Secret） | 未设置                                | GitHub OAuth App 的 Client ID / Secret；未设置时登录页不显示 GitHub 按钮                 |

> 还没申请 Resend / GitHub 密钥时也可以部署：在 secrets 文件里把 `RESEND_API_KEY`、`GITHUB_CLIENT_SECRET` 写成占位值 `disabled`（代码会当作「未配置」处理，邮件相关接口提示未配置、GitHub 按钮隐藏）。以后拿到真实密钥，用 `cf workers secrets update <NAME> --worker mqa-api --type secret_text --text <真实值>` 覆盖即可，不需要改代码。

启用邮件：在 https://resend.com 注册 → 创建 API Key → `cf workers secrets update RESEND_API_KEY --worker mqa-api --type secret_text --text <key>`（或 Dashboard 设置）。
启用 GitHub 登录：GitHub → Settings → Developer settings → OAuth Apps → New OAuth App，Homepage 填 `https://happppy-mac.github.io`，Callback URL 填 `https://mqa-api.mqa-malite.workers.dev/v1/auth/github/callback`，把 Client ID 填到 `GITHUB_CLIENT_ID`，Client Secret 设为 secret `GITHUB_CLIENT_SECRET`。

## 补充（0004）：独立访客、访问来源、群发通知、数据库备份

新增迁移：`migrations/0004_analytics.sql`（`visitors` 每日独立访客哈希表、`visit_sources` 来源统计表）。

- `POST /v1/analytics/view` 接受 `{path, source}`，`source` 只能是 `direct / search / social / github / other`；独立访客用「IP + 浏览器标识 + 日期」的加盐 SHA-256 哈希按天去重，不存原始 IP
- `GET /v1/admin/overview` 的 `views` 新增 `visitorsToday`（今日独立访客）和 `sources`（近 7 天来源分布）
- `POST /v1/admin/broadcast` `{subject, message}` → 通过 Resend batch API 群发给所有订阅者（每批 50 封），返回 `{total, sent, failed}`；未配置邮件服务时返回 503
- `GET /v1/admin/backup` → 导出 users / messages / app_stats / download_daily / reviews / subscribers / page_views / visit_sources 的完整 JSON；本地可用 `./scripts/backup.sh` 下载到 `backups/`

## 补充（0005）：用户中心提交软件 + AI 预审

新增迁移：`migrations/0005_submissions.sql`（`submissions` 表：软件信息、图标 / 截图 / 安装包的 KV key、状态 `pending / approved / rejected`、管理员备注、AI 预审结果 `ai_decision / ai_score / ai_reason`）。

- 上传文件存在 Workers KV（绑定 `UPLOADS`，命名空间 `mqa-uploads`），key 形如 `submissions/<id>/<时间戳>-icon` / `-shot-N` / `-package.zip`，通过 `GET /v1/files/<key>` 读取（图片带 `nosniff`，安装包强制 `attachment` 下载）；单文件上限：图标 2 MB、截图 4 MB × 5 张、安装包 24 MB（KV 单值上限 25 MiB）
- AI 预审的评判标准是网站初衷「轻量 + 功能性」：体积小、单一用途、真能解决 macOS 上的实际问题才算合格；臃肿、堆功能、Electron 式打包或看不出功能的提交会被拒绝或转人工复核；只有同时满足轻量和有用才给高分
- 算法（`src/ai.ts`）：AI 返回 `decision / score / lightweight / functional / reason` 五项；再与确定性启发式融合——体积分（≤5 MB 95 分、≤12 MB 85、≤18 MB 70、≤24 MB 55、未知 60）、功能分（介绍长度、tagline、是否提供安装包或下载链接、链接过多扣分）、垃圾词 / 重复文本 / 重复字符检测。最终分 = 80% 模型分 + 20% 启发式分；自动通过要求最终分 ≥ 75 且轻量、功能两项 ≥ 65；模型建议 `review` 但三项都很高（≥88 / ≥80 / ≥80）且启发式无扣分时自动升级为通过；启发式判定为垃圾内容时无论模型怎么说都直接拒绝
- AI 预审用 Workers AI（绑定 `AI`，模型 `AI_MODEL` 默认 `@cf/meta/llama-3.3-70b-instruct-fp8-fast`，失败时依次回退到 `@cf/zai-org/glm-4.7-flash`、`@cf/openai/gpt-oss-20b`）。`AI_ENABLED=true` 且 `AI_AUTO_APPROVE=true` 时：`approve` 且评分 ≥ 75 → 自动 `approved` 上架；`reject` → 自动 `rejected`；其余（`review` 或评分不足）→ `pending` 等人工审核。AI 关闭或调用失败时全部进入 `pending`，不会误删或误拒
- 每个用户每天最多上传 5 次（新提交、修改、更新合计），同时最多 5 条待审核

| 方法     | 路径                                                            | 说明                                                                                                                                                                                  |
| -------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST`   | `/v1/submissions`                                               | 登录用户提交软件（`multipart/form-data`：`name, tagline, category, version, min_macos, description, download_url` + 文件 `icon, screenshots[], package`）；安装包和下载链接至少填一个 |
| `GET`    | `/v1/submissions/mine`                                          | 我的提交列表（含状态、AI 建议、管理员备注）                                                                                                                                           |
| `POST`   | `/v1/submissions/:id/resubmit`                                  | 修改并重新提交（状态回到 `pending`，未重新上传的文件保留）                                                                                                                            |
| `DELETE` | `/v1/submissions/:id`                                           | 删除自己的待审核 / 已拒绝提交（已上架的需管理员删除）                                                                                                                                 |
| `GET`    | `/v1/apps/community`                                            | 公开：所有已通过的社区软件（前端 `loadApps()` 会和 `content/apps.json` 合并显示）                                                                                                     |
| `GET`    | `/v1/files/<key>`                                               | 公开：读取上传的图标 / 截图 / 安装包                                                                                                                                                  |
| `GET`    | `/v1/admin/submissions?status=all\|pending\|approved\|rejected` | 管理员：提交列表 + `counts`                                                                                                                                                           |
| `POST`   | `/v1/admin/submissions/:id/approve`                             | 管理员：通过并上架                                                                                                                                                                    |
| `POST`   | `/v1/admin/submissions/:id/reject`                              | 管理员：拒绝，`{note}` 会显示给提交者                                                                                                                                                 |
| `DELETE` | `/v1/admin/submissions/:id`                                     | 管理员：彻底删除提交及其上传文件                                                                                                                                                      |

`/v1/admin/overview` 额外返回 `submissions: { pending, total }`。通过审核的社区软件 slug 会自动加入下载统计、周榜和评价接口的允许列表。

## 补充（0006）：安装包内容检查（防止简介和安装包不一致）

新增迁移：`migrations/0006_package_info.sql`（`submissions` 增加 `package_info TEXT`，保存检查结果 JSON）。

上传安装包时后端会在 Worker 里直接读取文件内容（不执行），结果随提交保存并把摘要传给 AI 预审：

- **ZIP**（支持压缩条目和 ZIP64）：解析中央目录列出文件名、文件数、解压后总大小；自动发现 `.app/Contents/Info.plist`，解析 XML 或二进制 plist，读出 `CFBundleName / CFBundleDisplayName / CFBundleShortVersionString / CFBundleIdentifier / CFBundleExecutable`
- **DMG**：校验末尾 512 字节的 UDIF `koly` 签名
- **PKG**：校验 `xar!` 头，并尝试解压 TOC 列出内部条目
- **标记（flags）**：`invalid_package`（损坏 / 格式不符）、`empty_archive`（空压缩包）、`zip_bomb`（解压后超过 250 MB 或压缩比异常）、`no_executable`（只有文档没有可执行内容）、`no_app_bundle`（没有 `.app` 包）
- **审核规则**：
  - `invalid_package / empty_archive / zip_bomb / no_executable` → 直接拒绝
  - 安装包里的名字或版本号和提交信息对不上 → 轻量/功能评分扣分，并且即使模型建议通过也强制转人工复核（原因里写明 mismatch）
  - `no_app_bundle` → 扣分但不直接拒绝（命令行工具可能没有 .app 包）
  - `packageInfo` 也会原样传给 AI，提示与简介矛盾时拒绝或转复核
- 管理后台的提交卡片新增「安装包检查」一行，显示格式、文件数、包内名称/版本/Bundle ID、标记和文件列表

## 安全加固

- 所有 API 响应统一附带安全头：`X-Content-Type-Options: nosniff`、`X-Frame-Options: DENY`、`Referrer-Policy: no-referrer`、`Permissions-Policy`、`Strict-Transport-Security`、`Cross-Origin-Resource-Policy: cross-origin`
- 上传文件访问控制：只有**已通过**软件的图标 / 截图 / 安装包可以公开读取（缓存 1 小时）；待审核、已拒绝的提交文件只有带管理员令牌的请求能读，其他一律 404（不暴露是否存在）。文件 key 用严格正则校验，`GET /v1/files/...` 按 IP 限流（600 次/小时）
- 提交表单里的下载链接只允许 `https://`
- `POST /v1/submissions` 同时按用户（与更新共用的每日上传额度）和按 IP（30 次/天）限流，每人最多 5 条待审核
- 已上架的提交被锁定：用户不能对已通过的软件再次 `resubmit`（403 `approved_locked`），只能由管理员修改或下架；`resubmit` 计入统一的每日 5 次上传额度
- AI 预审每个模型调用最多等 9 秒（超时自动换下一个备用模型，全部失败则转人工），慢模型不会卡住提交请求
- 审核动作写入结构化审计日志（`audit` 事件：submission.created / resubmitted / approved / rejected / deleted），可在 Worker 可观测性日志里查看
- 安装包检查使用带上限的流式解压（单个 plist / 目录最多 128 KB–2 MB），防止压缩炸弹耗尽 Worker 内存
- 管理后台查看待审核文件时，由前端带 `x-admin-token` 读取为本地 blob 再显示，不把私有文件暴露成公开链接
- 网站所有页面加入 `Content-Security-Policy` meta（只允许本站脚本/样式/字体、本站与 API 的连接、本站/API/blob 图片，禁用 object / frame）

## 性能优化

- 公共只读接口加浏览器短缓存：`/v1/apps/community`、`/v1/apps/:slug/reviews`（未登录时）15 秒 + `stale-while-revalidate`，`/v1/stats`、`/v1/apps/stats` 30 秒；登录态评价响应仍为 `no-store`
- AI 预审增加展示分：没有图标扣分且不自动通过（转人工），没有截图扣分；提示词同步说明
- 站点图片瘦身：`IYM-AutoClicker.png` 从 1024px / 824 KB 缩到 512px / 210 KB，首页 favicon 换成 64px 的 `favicon.png`（6 KB，之前每个页面都要加载 824 KB 图标）
- 页面加 `color-scheme: light dark`、字体 `preload`、滑动图 `loading="lazy" decoding="async"`；Service Worker 缓存版本升到 `mqa-v4`

## 补充（0007）：已上架软件自助更新 + 统一每日上传额度

新增迁移：`migrations/0007_submission_updates.sql`（`submission_updates` 表：待生效的新版本内容、文件 key、状态、AI / 管理员审核信息）。

- 已上架的软件线上版本**保持展示**，用户可对其发起更新（新版本作为一条更新记录走 AI + 人工审核）；通过后一次性替换线上内容并清理旧文件，被拒则不影响线上版本
- 上传额度统一为**每人每天 5 次**：新提交、修改重提（resubmit）、更新（创建或重新提交更新）共用同一个 `upload` 计数；另有按 IP 30 次/天的保护。超限返回 `429 upload_limit`
- 更新文件存 `updates/<updateId>/...`，与提交文件一样：待审核 / 被拒只有管理员能读，通过后公开
- 同一软件同时只能有一条待审核更新（`409 update_pending`）；已通过的更新记录锁定（`403 update_locked`）

| 方法     | 路径                                                        | 说明                                                                                  |
| -------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `POST`   | `/v1/submissions/:id/update`                                | 登录用户为自己已上架的软件发起更新（multipart，字段同提交；未上传的文件沿用当前版本） |
| `POST`   | `/v1/updates/:id/resubmit`                                  | 修改并重新提交被拒 / 待审核的更新                                                     |
| `DELETE` | `/v1/updates/:id`                                           | 删除自己的待审核 / 被拒更新                                                           |
| `GET`    | `/v1/admin/updates?status=all\|pending\|approved\|rejected` | 管理员：更新列表（含当前版本 → 新版本、提交者、AI 结论）                              |
| `POST`   | `/v1/admin/updates/:id/approve`                             | 通过更新：替换线上内容、清理旧文件                                                    |
| `POST`   | `/v1/admin/updates/:id/reject`                              | 拒绝更新，`{note}` 显示给提交者                                                       |
| `DELETE` | `/v1/admin/updates/:id`                                     | 管理员删除更新记录（已通过的只删记录，不删线上文件）                                  |

`GET /v1/submissions/mine` 现在返回 `{ submissions, updates }`；`/v1/admin/overview` 的 `submissions` 新增 `pendingUpdates`。

## 补充：防成人 / 不当内容（保护未成年站长）

- AI 预审提示词明确要求：网站站长为 14 岁未成年人，任何色情、裸露、暴力或不宜公开的内容一律拒绝，涉及未成年人的性内容必须拒绝
- 文本启发式新增中英文成人内容词表（porn / nsfw / hentai / 色情 / 黄片 / 裸聊 / 成人视频 等），命中直接拒绝；「黄色」这种颜色词不会误伤
- 新上传的图标和截图会用 Workers AI 视觉模型（llama-4-scout → llama-3.2-11b-vision，逐个尝试、10 秒超时）先做图像审核：
  - 判定 `unsafe` → 立即删除该提交 / 更新和已上传文件，返回 `400 image_rejected`，图片不会出现在后台
  - 审核不可用（模型失败 / 超时）→ 不会自动上架，强制转人工，理由里注明 `images could not be auto-verified`
- 管理后台的截图缩略图默认高斯模糊 + 「点击查看」遮罩，点一下才揭开、再点才打开大图，避免无意中看到不当画面

## 补充：大文件外部链接（方案 B）+ 远程预检

- 直接上传安装包仍走 Workers KV，上限 24 MB；**更大的安装包（最大 1 GB）放到 GitHub Releases**，在提交页「GitHub Releases download link」填直链
- 下载链接只允许 `https://github.com`、`www.github.com`、`objects.githubusercontent.com`、`release-assets.githubusercontent.com`、`raw.githubusercontent.com`（其他域名返回 `400 download_host_not_allowed`），大幅降低外链指向不良网站的风险
- 远程预检（`src/inspect.ts` 的 `inspectRemotePackage`）：后端只发 HEAD + 几个 HTTP Range 请求（每次最多 2 MB、超时 8 秒、最多 5 次重定向且每一跳都校验白名单域名），不下载整个文件：
  - HEAD 拿文件大小（> 1 GB 拒绝 `download_too_large`）、判断是否网页（`download_not_a_file`）、检查扩展名/类型（`download_file_type`）
  - ZIP：读文件末尾 64 KB 找中央目录 → 列文件、查压缩炸弹/空包/无程序 → 再按需读取 `Info.plist` 得到包内名称、版本、Bundle ID
  - DMG：读末尾 512 字节校验 `koly`；PKG：读文件头 64 KB 校验 `xar!` 并尝试解压目录
  - 失败/返回网页/域名不符会直接报错，让用户修正链接
- 外部链接提交（包括更新切到外链）**一律强制人工审核**（AI 或启发式想通过也会被降级为 review，理由 `external download link — please confirm manually`），因为文件不在我们手里、无法做图片/内容审核
- 更新时如果只填下载链接而没传新安装包，会把该软件从「我们托管的安装包」切换为外部链接（通过后旧 KV 文件会被清理）
- 已上架软件列表中外部链接的 GET 按钮会在新标签页打开 GitHub 下载
- 本地开发/测试（`LOCAL_DEV=true`）跳过远程网络检查，记为占位 `packageInfo: {format:"link"}`

## 人机验证（Cloudflare Turnstile，注册用）

- 已在 Cloudflare 账户创建 Turnstile 组件「MQA MacLite」（域名 `happppy-mac.github.io`，managed 模式），前端 site key 写在 `account.html` 的 `#register-turnstile` 上
- 后端 `POST /v1/auth/register` 需要 `turnstileToken` 字段，服务端调用 `https://challenges.cloudflare.com/turnstile/v0/siteverify` 校验后才继续注册；错误码：`captcha_required`（没带 token）、`captcha_invalid`（校验不过）、`captcha_unavailable`（siteverify 不可达）、`captcha_not_configured`（生产没设密钥）
- Worker secret：`TURNSTILE_SECRET_KEY`（本地 `.dev.vars` 用 Cloudflare 的 always-pass 测试密钥；本地 localhost 页面自动用测试 site key 渲染）
- `LOCAL_DEV=true` 且没带 token 时跳过校验（测试用）；线上生产始终校验

## 邮件服务商：Brevo 与 Resend 二选一 / 并存

- `MAIL_PROVIDER` 默认 `auto`：设置了 `BREVO_API_KEY` 就优先用 Brevo（`POST https://api.brevo.com/v3/smtp/email`），否则用 Resend；也可以显式设成 `brevo` 或 `resend`
- 发件人统一用 `MAIL_FROM`（格式 `名称 <邮箱>`）；用 Brevo 时要保证这个邮箱是 Brevo 后台「Senders」里已验证过的发件地址
- Brevo 没有批量接口，群发通知会并发 5 封逐个发送；Resend 仍走 50 封一批的 batch 接口
- 启用 Brevo 的步骤：注册 Brevo 免费账号 → Senders, Domains & Dedicated IPs → Senders 添加并发件邮箱 → 点邮件里的确认链接 → SMTP & API → API Keys 生成密钥 → 设为 Worker secret `BREVO_API_KEY`，把 `MAIL_FROM` 改成该发件邮箱后重新部署
- 用 iCloud / Gmail 等公共邮箱当发件人送达率不稳定（DMARC 对不上），长期仍建议绑定自己的域名（Resend 或 Brevo 都支持）

## 邮件：SMTP 直连（iCloud 邮箱等，无需域名/Brevo）

- `mail.ts` 新增 SMTP 发信（用 `cloudflare:sockets` 直连，465 隐式 TLS / 587 STARTTLS，AUTH LOGIN，UTF-8 标题与 base64 正文、点号转义）
- 选择顺序：`MAIL_PROVIDER` 显式指定 smtp/brevo/resend；`auto` 时 `SMTP_PASS` → `BREVO_API_KEY` → `RESEND_API_KEY`
- 所需的 Worker 变量：`SMTP_HOST`（默认 `smtp.mail.me.com`）、`SMTP_PORT`（默认 465）、`SMTP_USER`（邮箱地址）、`SMTP_PASS`（密钥，iCloud「App 专用密码」），发件人 `MAIL_FROM` 设为同一邮箱
- iCloud 邮箱：Apple ID 开启双重认证 → appleid.apple.com「App 专用密码」生成一串 xxxx-xxxx-xxxx-xxxx → 填入 `SMTP_PASS`
- 测试 `buildSmtpMessage` 的 UTF-8 主题编码、base64 换行与点号转义（32 个测试通过）

## 补充（0008）：注册时邮箱验证码（先验证邮箱，再创建账号）

新增迁移：`migrations/0008_email_signup.sql`（`pending_registrations` 表：邮箱、名字、密码哈希、验证码哈希、尝试次数、过期时间）。

原来的「先注册、登录后再点 Verify email」改为**注册两步**：

1. `POST /v1/auth/register/start`：`{name, email, password, turnstileToken}`，校验字段 / Turnstile / 同 IP 注册限流 / 邮箱未占用；生成 6 位数字验证码（`crypto.getRandomValues`），只存 `sha256(email:code)`；60 秒内不能重复发送、同一邮箱每小时最多 5 次；用当前邮件通道（iCloud SMTP）发出验证码邮件，发信失败返回 `503 email_send_failed`。本地开发返回 `devCode` 方便测试
2. `POST /v1/auth/register/verify`：`{email, code}`，校验验证码（10 分钟有效、最多输错 5 次，超限 `429 code_attempts`，过期 `code_expired`，错误 `code_invalid`）；通过后创建账号并直接标记 `email_verified = 1`，签发登录会话返回 `{user, token, expiresAt}`

- 旧的 `POST /v1/auth/register` 已移除；`/v1/auth/verify-email/*` 保留给历史未验证账号
- `register` 按 IP 限流仍作用于 start 步骤，verify 另有按 IP 30 次/小时保护
- 前端 `account.html` 注册表单分两步：填写信息 → 输入 6 位验证码（可重新发送或修改邮箱），人机验证组件两步共用

## 注册恢复为一步完成（不强制邮箱验证码）

- 前端注册表单恢复为：名字 / 邮箱 / 密码 + Turnstile → 直接创建账号并登录（调用 `POST /v1/auth/register`），不再要求输入邮箱验证码，避免依赖邮件送达
- `POST /v1/auth/register` 已重新加入（`registerUser`，验证字段 + Turnstile + IP 限流 + 邮箱占用检查）
- 之前的 `register/start`、`register/verify`（邮箱验证码两步注册）保留可用，以后想重新启用随时可切回
- 忘记密码仍通过邮件（iCloud SMTP）发送重置链接

## EmailJS 通道（用户邮件：注册验证码 / 忘记密码）

- `mail.ts` 新增 `sendUserEmail()`：优先用 EmailJS（`POST https://api.emailjs.com/api/v1.0/email/send`，`service_id` + `template_id` + `user_id`(Public Key) + 可选 `accessToken`(Private Key)，`template_params: {to_email, subject, message}`）；未配置 EmailJS 时回退到原来的 iCloud SMTP
- 站长通知（留言/订阅/提交审核/群发）仍走原来的 `sendEmail`（iCloud SMTP）
- 配置：`EMAILJS_SERVICE_ID`（已填 service_2kk7i6u）、`EMAILJS_TEMPLATE_ID`、`EMAILJS_PUBLIC_KEY`（文本）、`EMAILJS_PRIVATE_KEY`（密钥）；模板的 To Email 需为 `{{to_email}}`、Subject `{{subject}}`、Body `{{message}}`
- 前端恢复两步注册（填资料 → 邮箱 6 位验证码 → 验证并创建账号）
