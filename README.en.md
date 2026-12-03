<div align="center">

<img src="docs/logo.svg" width="96" height="96" alt="OneMail">

<h1>OneMail</h1>

<p><b>One domain, unlimited mailboxes · Webmail that runs on Cloudflare</b></p>

<p>
  <a href="https://workers.cloudflare.com"><img src="https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white" alt="Cloudflare Workers"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/edgehaus/onemail?color=4c1" alt="MIT"></a>
  <a href="https://github.com/edgehaus/onemail/stargazers"><img src="https://img.shields.io/github/stars/edgehaus/onemail?style=flat&logo=github" alt="Stars"></a>
  <a href="https://github.com/edgehaus/onemail/releases"><img src="https://img.shields.io/github/v/release/edgehaus/onemail" alt="Release"></a>
  <a href="https://github.com/edgehaus/onemail/actions/workflows/test.yml"><img src="https://github.com/edgehaus/onemail/actions/workflows/test.yml/badge.svg" alt="Tests"></a>
</p>

<p>
  <a href="#one-click-deploy-no-command-line">Deploy guide</a> ·
  <a href="#api">API</a> ·
  English | <a href="README.md">简体中文</a>
</p>

<a href="https://deploy.workers.cloudflare.com/?url=https://github.com/edgehaus/onemail"><img src="https://deploy.workers.cloudflare.com/button" alt="Deploy to Cloudflare"></a>

</div>

## Overview

Mail sent to `anything@your-domain` lands in your web inbox. No server needed, and personal use fits within Cloudflare's free tier.

## Screenshots

<img src="docs/screenshots/inbox-en.png" alt="Inbox: verification codes shown right in the list">

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/compose-en.png" alt="Compose: rich text, contact suggestions, attachments"><p align="center">Compose: rich text, contact suggestions, attachments</p></td>
    <td width="50%"><img src="docs/screenshots/admin-en.png" alt="Admin console"><p align="center">Admin console</p></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/temp-en.png" alt="Temporary addresses"><p align="center">Temporary addresses</p></td>
    <td width="50%" align="center"><img src="docs/screenshots/mobile-en.png" width="220" alt="Mobile"><p align="center">Mobile</p></td>
  </tr>
</table>

## Features

- **Receive at any address**: any prefix `@your-domain` works. Each message shows which address it was sent to, and you can filter by address
- **Temporary addresses**: write any prefix when signing up and it receives mail; after its first message it appears in the temporary address list, where you can add a note, set an expiry or disable it (later mail bounces). Where this mail goes is one global setting: the admin mailbox by default, or a custom mailbox such as Gmail. Admins can turn off "receive at any prefix"; then only temporary addresses you created receive mail
- **Business-style accounts**: separate accounts for family or teammates; each person signs in, sends and receives, and sees only their own mail. Bulk creation is supported
- **Full mail features**: compose, reply, forward, drafts, signature, auto-reply, forwarding to an external mailbox; replies default to the address the mail was sent to
- **Admin console**: overview stats, accounts (disable, storage quota, daily send limit, password reset, sign out everywhere), receiving rules, sending, forwarding, notifications, storage (mail retention, default quota for new accounts), branding, and login / delivery / sending logs. All site-wide settings live in the admin console; 设置 (Settings) only holds personal ones
- **Verification codes**: codes are shown right in the message list and in notifications, one click to copy; rule-based, with optional Workers AI assist
- **API**: personal tokens to fetch the latest code, read and send mail
- **New-mail notifications**: Telegram (with an "open mail" button), Webhook (Bark-compatible) and browser notifications; the web app checks for new mail every 30 seconds
- **Internal mail**: mail between accounts on your domain is delivered directly, without a sending service
- **Block list**: mail from listed addresses or domains is rejected
- Remote images are blocked by default (anti-tracking), HTML mail is rendered in a sandbox, and trash is emptied after 30 days
- `name+anything@domain` goes to the same mailbox

> The interface is available in English and Chinese. It follows your browser language; switch it on the sign-in page or under Settings → Language. Telegram notifications and the default auto-reply follow each user's language: the one chosen in the web app, otherwise the browser or Telegram language, otherwise the admin's.

## One-click deploy (no command line)

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/edgehaus/onemail)

Prerequisite: your domain is already on Cloudflare.

1. Click the button above, sign in to Cloudflare and connect GitHub. Keep the defaults and click **Create and deploy**. The database (D1) and storage bucket (R2) are created for you.
2. When it finishes, open the `xxx.workers.dev` URL. On the first-run setup page (首次设置), enter your domain, an admin username and a password.
   **Do this right after deploying**: the setup page works only once, and whoever completes it first becomes the admin.
3. In the Cloudflare dashboard → your domain → **Email** → **Email Routing**: enable it, then set the **Catch-all** action to **Send to a Worker**, choose `onemail` as the destination, and make sure the rule is enabled.
4. (Optional) In the Worker's **Settings → Domains & Routes**, add a custom domain such as `mail.your-domain`.
5. (Optional) Turn on sending, see [Enable sending](#enable-sending) below.

Note: if this domain already uses another mail service (Google Workspace, Microsoft 365, etc.), that service will stop receiving mail once Email Routing is enabled.

### Not receiving mail?

1. Is Email Routing enabled?
2. Does the Catch-all rule point to your Worker, and is it enabled?
3. Is the domain you entered during first-run setup correct?
4. Check Admin console → Logs → Receiving to see whether the message was bounced (address disabled or expired, mailbox full)

## How a message is delivered

1. To an **account address**: into that account's inbox, and also forwarded if the account has forwarding set
2. To an **alias, group or temporary address**: according to its own settings; disabled or expired addresses bounce
3. To **name.account** (e.g. `shop.hans@`): into account hans's mailbox with no setup; the address is registered under hans's temporary mail on first use. `hans+shop@` also goes to hans
4. To **any other address** (temporary addresses): handled by Temporary mail → 任意前缀收信 (receive at any prefix), which stores it in the admin mailbox (forwarded too if the admin has forwarding set); when that switch is off, the message bounces

## Forwarding to external mailboxes (optional)

The forwarding service is off by default. An admin turns it on under **管理中心 → 收信 → 转发服务 (Admin → Inbound → Forwarding service)** and enters a Cloudflare API token once:

1. Open Cloudflare [API Tokens](https://dash.cloudflare.com/profile/api-tokens) → Create Token → Create Custom Token
2. Permissions: **Account → Email Routing Addresses → Edit** and **Account → Account Settings → Read**
3. Copy the token, paste it into the Forwarding service page and save

After that, each account just enters a forwarding address under **设置 → 转发设置 (Settings → Forwarding)**; admins can also set it for an account in Accounts. OneMail submits the address to Cloudflare automatically, the recipient clicks the verification email, and forwarding starts. The page shows pending / verified. Each address only needs verifying once.

Forwarding is per mailbox: whatever lands in an account's mailbox, including mail to that account's temporary addresses, follows that account's forwarding setting.

To skip verification, switch the forwarding method to **经发信服务转发 (via sending service)**. This needs Resend sending (below): the message is re-sent through Resend; the recipient sees your receiving address as the sender (replies still go to the original sender), and every forwarded message counts toward your sending quota.

## How it works

- **Receiving**: Email Routing hands every message for the domain to the Worker's `email()` handler. After parsing with postal-mime, message metadata is stored in D1; bodies, attachments and the original .eml go to R2.
  If the address has an account, the message goes there; otherwise it goes to the admin mailbox (the admin address from first-run setup).
- **Web app**: a single-page app in `public/`, no build step. `public/js/` holds native browser modules by feature: `core` (helpers, API, state), `ui` (shared components), `list` / `reader` / `compose` (mailbox), `temp`, `settings`, `notify`, `admin`; the entry point is `app.js`. Sessions use an HttpOnly cookie; every state-changing request must carry the `X-Mail: 1` header (CSRF protection); 5 wrong passwords in a row from the same IP or for the same account lock it for 15 minutes.
- **Addresses**: the `addresses` table holds temporary addresses, aliases and groups; the `logs` table holds login, delivery, forwarding and sending records (kept 90 days). Tables and new columns are created on first run, and older databases are upgraded automatically.
- **Config**: first-run setup writes the domain, catch-all mailbox, session secret and Resend key to the D1 `settings` table. They can be overridden with vars / secrets: `DOMAINS` (comma-separated), `CATCH_ALL`, `SESSION_SECRET`, `RESEND_API_KEY`.
- **Cron**: every day at 03:17 UTC, messages that have been in the trash longer than `TRASH_DAYS` days and expired logs are deleted.

## Enable sending

Receiving works without this, and accounts on your domain can already mail each other (delivered internally). To send to external addresses, use Resend's free tier (100 emails/day, 3,000/month):

1. Sign up for free at [resend.com](https://resend.com) and add your domain under **Domains**. Choose the automatic Cloudflare setup to have the DNS records added for you, then wait until the status is **Verified**.
2. Under **API Keys**, create a key (**Sending access** is enough) and copy it.
3. Sign in as admin → 管理中心 (Admin center) → 发信设置 (Sending), turn the switch on, paste the key and save. The page tells you whether your domain has been verified.

The free quota is shared by all accounts; you can set a per-account daily send limit under Admin console → Accounts.

Compose, reply and forward then work. Instead of the web page, you can also add a `RESEND_API_KEY` secret under the Worker's **Settings → Variables and Secrets**; it takes priority over the key entered on the page.

Alternatively, use Cloudflare's own Email Sending, which requires the Workers Paid plan: add `[[send_email]]` (`name = "EMAIL"`) to `wrangler.toml`, redeploy, then enable Email Sending for the domain in the dashboard.

## Telegram notifications

New mail can be pushed to Telegram. This does not go through Email Routing, needs no address verification and does not use your sending quota.

1. In Telegram, open [@BotFather](https://t.me/BotFather), send `/newbot` and copy the token it gives you.
2. Sign in as admin → 管理中心 → 通知服务 (Admin → Notifications), paste the token and save. Do this on your live https address so Telegram can call back.
3. Each user opens 设置 → 通知 and clicks 绑定 Telegram (Connect Telegram), then taps Start in the bot.

Users can choose whether to include a text preview and whether to push newsletters. Send `/stop` to the bot to disconnect. Note that the preview, if enabled, passes through Telegram's servers.

## Verification codes, Webhook, block list

- **Verification codes**: on by default. Under 管理中心 → 收信 (Admin → Inbound) you can turn it off or enable AI assist: when the rules find nothing but the mail mentions a code, it goes to Cloudflare Workers AI (the `[ai]` binding, already in the one-click config). An AI answer is used only if it appears verbatim in the mail. About 1–2 Neurons per mail; the free tier is 10,000 Neurons a day.
- **Webhook**: each user sets a URL under 设置 → 通知 (Settings → Notifications). New mail is POSTed as JSON (`title`, `body`, `from`, `subject`, `code`, `url`, ...). For Bark, use `https://api.day.app/YOUR_KEY`; codes are auto-copied.
- **Browser notifications**: turn on under 设置 → 通知; applies to the current browser while the page is open (background tabs included).
- **Block list**: 管理中心 → 收信 (Admin → Inbound), one address or domain per line; a domain also matches its subdomains.

## API

Create a token under Settings → API and send it as `Authorization: Bearer om_…`.

| Endpoint | Purpose |
|---|---|
| `GET /api/codes/latest?to=&since=&wait=30` | Latest verification code; waits up to `wait` seconds (max 30) |
| `GET /api/messages?folder=inbox&q=` | List messages |
| `GET /api/messages/{id}` | Get a message |
| `POST /api/send` | Send (form fields `to` `cc` `bcc` `subject` `text` `html` `files`) |
| `POST /api/admin/users` | Create a user (admin token) |

```bash
curl -H "Authorization: Bearer om_…" "https://mail.example.com/api/codes/latest?wait=30"
```

## Using Foxmail / Outlook

Cloudflare Workers can't serve IMAP/POP3, so desktop clients can't log in directly. Instead:

- **Receive**: turn on the forwarding service, set *Settings → Forwarding* to Gmail/QQ, and add that account to your client.
- **Send**: add an SMTP server in your client and send as `you@your-domain`:

| Field | Value |
|---|---|
| Server | `smtp.resend.com` |
| Port | `465` (SSL/TLS), or `587` (STARTTLS) |
| Username | `resend` |
| Password | a Resend API key — create one per person with *Sending access* |

Mail sent from a client won't show up in the web app's *Sent* folder. Full steps are at the bottom of the Settings page.

## CLI deploy and local development

```bash
npm install
npx wrangler login
npx wrangler deploy          # creates D1 and R2 automatically; then open the URL for first-run setup
```

Local development:
```bash
npx wrangler dev --port 8788
# Simulate an incoming message (a Message-ID header is required; write + as %2B)
curl -X POST 'http://127.0.0.1:8788/cdn-cgi/handler/email?from=a@x.com&to=bob@example.com' --data-binary @mail.eml
```

Automated tests (Node 22.5+, no Cloudflare account needed): they call the Worker directly with an in-memory database and cover routing, internal mail, the block list, verification codes, bulk actions and mailbox isolation.
```bash
npm test
```

Create an account or reset a password from the command line:
```bash
ONEMAIL_PASSWORD='new-password' node scripts/create-user.mjs someone@example.com [--admin] > u.sql
npx wrangler d1 execute DB --remote --file u.sql -y && rm u.sql
```

## License

MIT, see [LICENSE](LICENSE).
