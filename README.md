<div align="center">

<img src="docs/logo.svg" width="96" height="96" alt="OneMail">

<h1>OneMail</h1>

<p><b>一个域名，无数个邮箱 · 部署在 Cloudflare 上的网页邮箱</b></p>

<p>
  <a href="https://workers.cloudflare.com"><img src="https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white" alt="Cloudflare Workers"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/edgehaus/onemail?color=4c1" alt="MIT"></a>
  <a href="https://github.com/edgehaus/onemail/stargazers"><img src="https://img.shields.io/github/stars/edgehaus/onemail?style=flat&logo=github" alt="Stars"></a>
  <a href="https://github.com/edgehaus/onemail/releases"><img src="https://img.shields.io/github/v/release/edgehaus/onemail" alt="Release"></a>
  <a href="https://github.com/edgehaus/onemail/actions/workflows/test.yml"><img src="https://github.com/edgehaus/onemail/actions/workflows/test.yml/badge.svg" alt="Tests"></a>
</p>

<p>
  <a href="#网页一键部署不用命令行">部署文档</a> ·
  <a href="#api">API</a> ·
  <a href="README.en.md">English</a> | 简体中文
</p>

<a href="https://deploy.workers.cloudflare.com/?url=https://github.com/edgehaus/onemail"><img src="https://deploy.workers.cloudflare.com/button" alt="Deploy to Cloudflare"></a>

</div>

## 项目简介

发给 `任意名字@你的域名` 的信都会进你的网页邮箱。不用服务器，个人使用在 Cloudflare 免费额度内。

## 项目展示

<img src="docs/screenshots/inbox-en.png" alt="收件箱：验证码直接显示在列表里">

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/compose-en.png" alt="写信：富文本、联系人补全、附件"><p align="center">写信：富文本、联系人补全、附件</p></td>
    <td width="50%"><img src="docs/screenshots/admin-en.png" alt="管理中心"><p align="center">管理中心</p></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/temp-en.png" alt="临时邮箱"><p align="center">临时邮箱</p></td>
    <td width="50%" align="center"><img src="docs/screenshots/mobile-en.png" width="220" alt="手机端"><p align="center">手机端</p></td>
  </tr>
</table>

## 功能

- **任意地址收信**:随便写一个前缀 `@你的域名` 都能收到,列表里标出每封信是发给哪个地址的,可以按地址筛选
- **临时邮箱**:注册网站时随便写一个前缀就能收信,收到第一封后自动出现在临时邮箱列表,可以写备注、设有效期,不想要了一键停用(之后的信直接退回)。收到的信去哪是一个全局设置:默认管理员邮箱,也可以改成 Gmail、QQ 邮箱等自定义邮箱。管理员可以关掉「任意前缀收信」,关掉后只有新建过的临时地址能收信
- **企业邮箱式的子账号**:给家人、同事建独立账号,各自登录、收发信,只看得到自己的信;支持批量创建
- **收发功能**:写信、回复、转发、草稿、签名、自动回复、转发到外部邮箱;回复时默认用收信的那个地址
- **管理中心**:概览统计、账号管理(停用、存储上限、每天发信上限、重设密码、强制下线)、收信(任意前缀、验证码、拒收、转发服务)、发信、通知、系统(品牌、存储与自动清理)、记录。全站设置都在管理中心,「设置」里只有个人的东西
- **验证码识别**:验证码直接显示在邮件列表和推送里,点一下复制;常规格式用规则识别,可选用 Workers AI 辅助
- **开放 API**:个人令牌,可以取最新验证码、读信、发信
- **新邮件通知**:Telegram(带「打开邮件」按钮)、Webhook(兼容 Bark)、浏览器通知;网页每 30 秒自动收新信
- **站内信**:本站账号之间互发直接投递,不经过发信服务,没开通发信也能用
- **拒收名单**:来自指定地址或域名的信直接退回
- 外部图片默认不加载(防追踪),信件 HTML 在沙盒里显示;垃圾箱 30 天自动清空
- `名字+任意内容@域名` 进同一个邮箱
- 界面支持中文和英文:默认跟随浏览器语言,也可以在登录页或「设置 → 语言」里切换;Telegram 推送和自动回复的默认文字跟随用户语言(网页里选的语言，没有时看浏览器或 Telegram 的语言，再没有就跟管理员一致)

## 网页一键部署(不用命令行)

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/edgehaus/onemail)

前提:你的域名已经接入 Cloudflare。

1. 点上面的按钮,登录 Cloudflare、连接 GitHub,部署页面用默认值,点创建并部署。数据库(D1)和存储桶(R2)会自动建好。
2. 部署完成后打开 `xxx.workers.dev` 网址,在「首次设置」页面填你的域名、管理员用户名和密码。
   **部署完马上做这一步**:设置页面只能用一次,谁先填谁就是管理员。
3. Cloudflare 后台 → 你的域名 → 电子邮件 → 电子邮件路由:启用,然后把 Catch-all 的操作设成「发送到 Worker」,目标选 `onemail`,确认是启用状态。
4. (可选)在 Worker 的「设置 → 域和路由」里加自定义域,比如 `mail.你的域名`。
5. (可选)开通发信,见下文「开启发信」。

注意:这个域名原来如果配过别的邮箱服务(企业邮箱等),开启电子邮件路由后原邮箱就收不到信了。

### 收不到信时检查

1. 电子邮件路由是否已启用
2. Catch-all 是否指向你部署的 Worker,并且已启用
3. 首次设置里填的域名是否正确
4. 管理中心 → 记录 → 收信,看信是不是被退回了(地址停用、过期、邮箱满了)

## 一封信怎么送

1. 发给**账号地址**:进那个账号的邮箱;账号设置了转发就同时转发
2. 发给**别名、群组、临时地址**:按它们各自的设置送;停用或过期的直接退回
3. 发给 **名称.账号**(如 `shop.hans@`):进账号 hans 的邮箱,不用提前创建,第一次收信时自动登记到 hans 的临时邮箱;`hans+shop@` 同样进 hans
4. 发给**其他任何地址**(临时邮箱):按「管理中心 → 收信 → 任意前缀收信」处理,存进管理员邮箱(管理员设了转发就同时转发);这个开关关掉时直接退回

## 转发到外部邮箱(可选)

转发服务默认关闭。管理员在「管理中心 → 收信 → 转发服务」打开,并填一次 Cloudflare API Token:

1. 打开 Cloudflare [API 令牌](https://dash.cloudflare.com/profile/api-tokens) → 创建令牌 → 从头开始 → 从 Account 策略开始
2. 勾选两项权限:「电子邮件路由地址 → 编辑」(Email Routing Addresses: Edit)和「帐户设置 → 读取」(Account Settings: Read)
3. 创建后复制令牌,粘贴到「转发服务」并保存

开启后,每个账号在「设置 → 转发设置」里填转发邮箱即可(管理员也可以在「账号管理」里替账号设置)。保存时 OneMail 会自动把地址提交到 Cloudflare,对方邮箱收到验证邮件、点一下链接就开始转发,页面会显示「待验证 / 已验证」。同一个地址只需验证一次。

转发按邮箱生效:一封信进了哪个账号的邮箱,就按那个账号的转发设置转出去,账号名下临时地址收到的信也一样。

不想等验证的话,可以把「转发方式」改成**经发信服务转发**(需要先开通下面的 Resend 发信):信会用 Resend 重新发出去,不用验证;对方看到的发件人是收信地址(回复仍会回到原发件人),每封都占发信额度。

## 结构

- **收信**:Email Routing 把整个域名的信交给 Worker 的 `email()`。用 postal-mime 解析后,信件信息存在 D1,正文、附件和原始 .eml 存在 R2。
  地址有对应账号就进那个账号;没有就进管理员邮箱(首次设置时的管理员地址)。
- **网页**:`public/` 下的单页应用,不需要构建。`public/js/` 按功能分成浏览器原生模块:`core`(工具、接口、状态)、`ui`(通用组件)、`list` / `reader` / `compose`(收件箱)、`temp`、`settings`、`notify`、`admin`,入口是 `app.js`。登录用 HttpOnly cookie;所有修改类请求必须带 `X-Mail: 1` 头(防 CSRF);同一 IP 或账号连续输错 5 次密码锁 15 分钟。
- **地址**:`addresses` 表存临时地址、别名、群组;`logs` 表存登录、投递、转发、发信记录(保留 90 天)。表和新增的列在程序第一次运行时自动建好,老数据库会自动升级。
- **配置**:首次设置时写进 D1 的 `settings` 表(域名、兜底邮箱、会话密钥、Resend Key)。也可以用 vars / secret 覆盖:`DOMAINS`(逗号分隔)、`CATCH_ALL`、`SESSION_SECRET`、`RESEND_API_KEY`。
- **IMAP(预览，尚未发布)**:为后续的 IMAP 网关预留了接口。`imap-bridge/` 是独立部署的 Node 网关，处理 IMAP 协议，通过 `/api/gw/*` 接口(网关密钥 + 用户登录令牌)读写 D1/R2,自己不存信。`messages.uid` 列由触发器分配，给 IMAP 当 UID 用。
- **定时任务**:每天 03:17 UTC 清掉在垃圾箱里放了超过 `TRASH_DAYS` 天的信,以及过期的记录。

## 开启发信

不开通也能正常收信,本站地址之间也能互相发信(站内直接投递)。想发给外部邮箱,用 Resend 的免费额度(每天 100 封、每月 3000 封):

1. 到 [resend.com](https://resend.com) 免费注册,在 Domains 里添加你的域名。选自动配置 Cloudflare,它会帮你加好 DNS 记录;等状态变成 Verified。
2. 在 API Keys 里创建一个 Key(Sending access 就够),复制下来。
3. 用管理员登录邮箱 → 管理中心 → 发信设置,打开开关,粘贴 Key 保存。页面会告诉你域名有没有验证通过。

免费额度所有账号共用,可以在「管理中心 → 账号管理」里给每个人设每天发信上限。

之后「写信」「回复」「转发」就能用了。也可以不在网页里填,改在 Worker 的「设置 → 变量和机密」里加机密 `RESEND_API_KEY`,它优先于网页里填的。

另一种方式是 Cloudflare 自己的 Email Sending,需要 Workers 付费版:在 `wrangler.toml` 里加 `[[send_email]]`(`name = "EMAIL"`),重新部署后在后台给域名开启 Email Sending。

## Telegram 通知

新邮件可以推送到 Telegram,不经过邮件路由,不用在 Cloudflare 验证地址,也不占发信额度。

1. 在 Telegram 找 [@BotFather](https://t.me/BotFather),发送 `/newbot` 建一个机器人,复制它给的 Token。
2. 管理员登录 → 管理中心 → 通知服务,粘贴 Token 保存(要在线上 https 地址操作,Telegram 才能回调)。
3. 每个人在 设置 → 通知 点「绑定 Telegram」,跳到机器人后点「开始」就绑好了。

可以选是否带正文摘要、是否推送群发/订阅类邮件。在机器人里发 `/stop` 可以解除绑定。注意:选了带正文摘要,摘要会经过 Telegram 的服务器。

## 验证码识别、Webhook、拒收名单

- **验证码识别**:默认开启。管理中心 → 收信 可以关闭,或打开「AI 辅助识别」:规则识别不到、但邮件里提到验证码时,交给 Cloudflare Workers AI(`[ai]` 绑定,一键部署已自带)。AI 给出的结果必须原样出现在邮件里才采用。每封约 1–2 Neurons,每天免费 10,000 Neurons。
- **Webhook 推送**:每个人在「设置 → 通知」里填一个地址,新邮件到达时 POST 一段 JSON(`title`、`body`、`from`、`subject`、`code`、`url` 等)。Bark 直接填 `https://api.day.app/你的Key`,有验证码时会自动复制。
- **浏览器通知**:「设置 → 通知」里打开,只对当前浏览器生效,网页开着(可以在后台)时弹出。
- **拒收名单**:管理中心 → 收信,一行一个地址或域名,域名同时匹配子域名。

## API

在「设置 → API」生成令牌,请求时带上 `Authorization: Bearer om_…`。

| 接口 | 用途 |
|---|---|
| `GET /api/codes/latest?to=&since=&wait=30` | 最新验证码,`wait` 秒内没有就等着(最多 30) |
| `GET /api/messages?folder=inbox&q=` | 邮件列表 |
| `GET /api/messages/{id}` | 邮件详情 |
| `POST /api/send` | 发信(表单字段 `to` `cc` `bcc` `subject` `text` `html` `files`) |
| `POST /api/admin/users` | 新建用户(管理员令牌) |

```bash
curl -H "Authorization: Bearer om_…" "https://mail.example.com/api/codes/latest?wait=30"
```

## 在 Foxmail / Outlook 里使用

Cloudflare Workers 不能提供 IMAP/POP3 服务,所以客户端不能直接登录这个邮箱。可以这样用:

- **收信**:开启转发服务后,在「设置 → 转发设置」填 QQ 邮箱或 Gmail,在客户端里添加那个邮箱。
- **发信**:在客户端里加一个 SMTP 发件服务器,用 `你@你的域名` 的身份发信:

| 项目 | 填写 |
|---|---|
| 服务器 | `smtp.resend.com` |
| 端口 | `465`(SSL/TLS),连不上时用 `587`(STARTTLS) |
| 用户名 | `resend` |
| 密码 | Resend API Key,建议每人单独建一个 Sending access 的 Key |

从客户端发出的信不会出现在网页版的「已发送」里。登录后在「设置」页底部有完整步骤。

## 命令行部署和本机开发

```bash
npm install
npx wrangler login
npx wrangler deploy          # 自动创建 D1 和 R2,然后打开网址做首次设置
```

本机开发:
```bash
npx wrangler dev --port 8788
# 模拟收一封信(Message-ID 头必须有;+ 号要写成 %2B)
curl -X POST 'http://127.0.0.1:8788/cdn-cgi/handler/email?from=a@x.com&to=bob@example.com' --data-binary @mail.eml
```

自动化测试(需要 Node 22.5+,不需要 Cloudflare 账号):用内存数据库直接调用 Worker,覆盖收信路由、站内信、拒收、验证码、批量操作、邮箱隔离等。
```bash
npm test
```

命令行建账号或重设密码:
```bash
ONEMAIL_PASSWORD='新密码' node scripts/create-user.mjs someone@example.com [--admin] > u.sql
npx wrangler d1 execute DB --remote --file u.sql -y && rm u.sql
```

## 许可证

MIT,见 [LICENSE](LICENSE)。
