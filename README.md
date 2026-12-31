# MQA MacLite

纯静态网站，托管在 GitHub Pages（仓库 `happppy-mac/happppy-mac.github.io`），推送后自动部署。
软件列表和详情页从 `content/apps.json` 读取，通过 Pages CMS 在网页后台编辑，不需要改代码。
后端 API 在 `backend/` 目录（Cloudflare Workers + D1），负责联系表单收件和下载次数统计，详见 [backend/README.md](backend/README.md)。

## 目录结构

```
index.html            首页
software.html         Apps 列表页（读取 content/apps.json 自动渲染）
popular.html          排行榜 Top Charts（按后端 /v1/apps/stats 的真实下载量排序）
app.html              通用软件详情页（app.html?slug=xxx）
contact.html          联系页（含留言表单，后端未配置时自动改用邮件发送）
admin.html            管理后台（输入 ADMIN_TOKEN 登录后查看留言、标记已读、删除、看下载统计）
admin.css / admin.js  管理后台的样式和逻辑
account.html          账号页（注册、登录、设置：资料、偏好设置/语言、改密码/退出其他设备、删除账号）
account.js            账号页逻辑（登录态由 site-content.js 管理）
manifest.webmanifest / sw.js / icons/   PWA：可「添加到主屏幕」并离线打开
robots.txt / sitemap.xml                搜索引擎收录配置
privacy.html / terms.html               隐私政策 / 服务条款（中英双语）
scripts/backup.sh                     下载线上数据库备份到 backups/（已 git 忽略）
tests/smoke.test.mjs                  线上冒烟测试（node --test tests/smoke.test.mjs）
ci/github-actions.yml                 GitHub Actions 工作流模板（复制到 .github/workflows/ci.yml 即可启用 CI）
style.css / script.js 样式与背景特效（Inter 字体自托管在 fonts/，不依赖 Google Fonts）
fonts/                Inter 字体文件（latin / latin-ext woff2）
site-content.js       读取 content/apps.json + Markdown 渲染 + 后端 API 地址（API_BASE）
i18n.js               多语言：默认英文，可在 账号 → 偏好设置 里切换为简体中文；导航栏账号入口也在这里渲染
content/apps.json     所有软件的信息（名称、简介、图标、截图、安装包、详细介绍）
uploads/images/       Pages CMS 上传的图标和截图
uploads/files/        Pages CMS 上传的安装包
.pages.yml            Pages CMS 配置
backend/              后端 API（Cloudflare Worker + D1），部署和接口说明见 backend/README.md
```

## 一次性部署步骤

1. 在 GitHub 新建仓库（建议 Public），把这个文件夹里的东西推送到仓库根目录。
2. Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git，选择该仓库：
   - Framework preset：None
   - Build command：留空
   - Build output directory：`/`
3. 打开 https://app.pagescms.org ，用 GitHub 登录，安装 GitHub App 并授权给这个仓库，然后选择仓库。
4. 进入「软件」即可编辑。

## 以后新增一个软件（全程在网页后台）

1. 打开 app.pagescms.org → 你的仓库 → 软件 → 在「软件列表」里点添加。
2. 填写：
   - **网址标识 slug**：小写字母、数字、连字符，如 `my-tool`（详情页地址是 `app.html?slug=my-tool`）
   - **名称 / 一句话简介 / 分类 / 版本号 / 大小 / 最低系统**
   - **图标**：上传图片（会自动存到 `uploads/images/`）
   - **截图**：可上传多张
   - **安装包**：上传 zip / dmg / pkg（存到 `uploads/files/`）
     - ⚠️ Cloudflare Pages 单个文件上限 25MB。超过 25MB 时，把安装包传到 Cloudflare R2 或 GitHub Releases，在后台把文件换成外链即可。
   - **发布到网站**：打开开关后网站才会显示
   - **详细介绍**：所见即所得编辑器（支持标题、列表、粗体、引用），也可切到源码模式写 Markdown
3. 点保存 → Pages CMS 会提交到 GitHub → GitHub Pages 自动重新部署（约 1 分钟生效）。
4. 如果后端已经启用：把新的 **slug** 加到 `backend/cloudflare.config.ts` 的 `ALLOWED_APP_SLUGS`（逗号分隔），
   再在 `backend/` 里 `npm run deploy`。不加的话网站照常显示和下载，只是这个软件的下载次数不会被统计。

## 用户中心提交软件（AI 预审）

点击导航栏 **Submit**（`submit.html`），登录后上传图标、截图和安装包（ZIP / DMG / PKG，≤ 24 MB）或填写下载链接，提交后：

1. 后端用 Workers AI 自动预审：正常软件（评分 ≥ 75）直接上架；违规内容自动拒绝并说明原因；其余进入待审核。
2. 站长在 `admin.html` 的「软件提交（AI 预审）」面板里查看 AI 结论，一键「通过并上架」或「拒绝并写备注」。
3. 通过的软件会出现在 Software 列表、下载统计和 Top Charts 里，也会出现在 `submit.html` 的「My submissions」。

安装包 ≤ 24 MB 直接上传；更大的（最大 1 GB）放到 GitHub Releases 后把直链填到「GitHub Releases download link」，后端用 HTTP Range 远程读取包内信息做预检，这类提交一律进人工审核。

已上架的软件可以点 **Update** 自助发布新版本：新版本先进入审核，期间旧版本继续在线；每个账号每天最多上传 **5 次**（新软件、修改、更新合计）。

安全方面：待审核 / 被拒绝的提交文件只有站长后台能看到（其他人访问一律 404），已上架的软件文件才会公开；下载链接只接受 https；上传和文件读取都有限流，页面加了 CSP，安装包检查使用限量的流式解压防止压缩炸弹。

上传安装包后后端会**实际检查包里的内容**（不执行）：ZIP 会列出文件并从 `.app` 里的 Info.plist 读出软件名和版本号，DMG / PKG 校验格式；和简介对不上、只有文档没有可执行文件、空包或异常压缩包都会被拒绝或强制人工复核。

## 后端（可选）

`backend/` 是 Cloudflare Worker，提供联系表单收件和下载次数统计。部署步骤见 [backend/README.md](backend/README.md)；
部署完把 Worker 地址填到 `site-content.js` 的 `API_BASE` 即可。没填也不会报错，网站照常工作。

## 本地预览

因为页面会 `fetch('content/apps.json')`，不能直接双击 HTML 打开，需要起一个本地服务器：

```bash
python3 -m http.server 8000
# 然后访问 http://localhost:8000
```
