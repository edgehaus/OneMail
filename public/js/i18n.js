// OneMail · 界面语言:中文 / English
// 代码里的文案保持中文;英文模式下,渲染出来的文字、提示、确认框统一按下面的对照表换成英文。
// 用户内容(邮件主题、正文、姓名、输入框里的内容)不翻译。新增文案时在 EN / PATTERNS 里补一行即可。

const KEY = 'om_lang';
export const lang = (() => {
  try { const v = localStorage.getItem(KEY); if (v === 'zh' || v === 'en') return v; } catch {}
  return /^zh/i.test(navigator.language || '') ? 'zh' : 'en';
})();
export const isEn = lang === 'en';
export function setLang(v) { try { localStorage.setItem(KEY, v); } catch {} location.reload(); }

const EN = {
  // ---------- 通用 ----------
  '保存': 'Save', '取消': 'Cancel', '删除': 'Delete', '编辑': 'Edit', '创建': 'Create', '关闭': 'Close', '复制': 'Copy', '下载': 'Download', '预览': 'Preview',
  '启用': 'Enable', '停用': 'Disable', '已启用': 'Enabled', '已停用': 'Disabled', '已开启': 'On', '正常': 'Active', '成功': 'Succeeded', '结果': 'Result',
  '详情': 'Details', '状态': 'Status', '操作': 'Actions', '更多操作': 'More actions', '选择': 'Select', '全选': 'Select all', '全部': 'All', '返回': 'Back',
  '刷新': 'Refresh', '已刷新': 'Refreshed', '已保存': 'Saved', '保存失败': 'Save failed', '已删除': 'Deleted', '已创建': 'Created', '已清除': 'Cleared',
  '加载中…': 'Loading…', '加载更多': 'Load more', '暂无数据': 'No data', '不限': 'Unlimited', '永久': 'Never', '今天': 'Today', '时间': 'Time', '日期': 'Date',
  '名称': 'Name', '上传': 'Upload', '地址': 'Address', '域名': 'Domain', '备注': 'Note', '用量': 'Usage', '存储': 'Storage', '个': '', '封': '', '条': '', '共': 'Total',
  '菜单': 'Menu', '展开或收起菜单': 'Toggle menu', '换一个': 'Shuffle', '随机生成一个': 'Generate one', '即将推出': 'Coming soon', '暂未开放': 'Not available yet',
  '复制失败，请手动选择复制': 'Copy failed', '请至少写一行': 'Enter at least one line', '最多 500 条': 'Up to 500 entries',
  '一次最多 500 个': 'Up to 500 at a time', '上传失败': 'Upload failed', '服务器内部错误': 'Internal server error', '未登录': 'Not signed in',
  '登录已失效': 'Session expired', '需要管理员权限': 'Admin access required', '请使用 https 访问': 'Please use https',

  '语言': 'Language', '界面语言': 'Display language',
  '系统': 'System', '替该账号设置转发，适合不登录的账号': 'Forward this user’s mail, useful for shared inboxes', '需先在「管理中心 → 发信」启用': 'Turn on sending in Admin → Outbound first',
  '需先在「管理中心 → 收信」开启转发服务': 'Turn on forwarding in Admin → Inbound first', '需先在「管理中心 → 通知」配置机器人': 'Set up the bot in Admin → Notifications first', '已连接': 'Connected', '更换': 'Replace', '修改': 'Edit', '规则 + AI 辅助': 'Rules + AI', '规则识别': 'Rules',
  '用户可在「设置 → 通知」绑定自己的 Telegram': 'Users link their own Telegram in Settings → Notifications', '通过 Resend 发信': 'Send through Resend',
  '通过 Resend 发信。未启用时使用 Cloudflare Email Sending': 'Send through Resend. When off, Cloudflare Email Sending is used', '在 Resend 验证域名后创建 API Key': 'Verify your domain in Resend, then create an API key', '需绑定 Workers AI': 'Requires a Workers AI binding', '允许用户把邮件转发到外部邮箱': 'Let users forward mail to external addresses', '品牌': 'Branding', '自定义名称和 Logo': 'Custom name & logo', 'Resend 发信服务': 'Resend outgoing mail', '显示在登录页、左上角和浏览器标签': 'Shown on the sign-in page, sidebar and browser tab', '发信服务': 'Outgoing mail', '用 Resend 发往外部邮箱': 'Sends to external addresses via Resend', '用 Resend 发往外部邮箱。未启用时使用 Cloudflare Email Sending': 'Send to external addresses via Resend. When off, Cloudflare Email Sending is used', '用 Resend 发往外部邮箱，未启用时只能发给本站地址': 'Send to external addresses via Resend. When off, mail can only go to addresses on this site', '更换 Logo': 'Change logo', '自动清理临时邮箱': 'Auto-delete temp mail', '自动清理全部邮件': 'Auto-delete all mail', '新账号默认容量': 'Default quota for new users',
  '超过天数的邮件自动删除，星标邮件除外': 'Deletes mail older than the set days, except starred', '超过天数的邮件自动删除，星标邮件和草稿除外': 'Deletes mail older than the set days, except starred and drafts',
  '仅对之后新建的账号生效': 'Applies to new users only', '容量（MB）': 'Quota (MB)',
  'API 令牌': 'API tokens', '生成令牌': 'Generate token', '令牌': 'Token', '创建时间': 'Created', '最近使用': 'Last used', '只显示这一次': 'Shown only once',
  '删除后使用该令牌的程序将无法访问。确认删除？': 'Apps using this token will lose access. Delete?', '接口': 'Endpoints', '最新验证码': 'Latest code', '邮件列表': 'List messages',
  '邮件详情': 'Get message', '新建用户': 'Create user', '暂无验证码': 'No code yet', '最多 20 个令牌': 'Up to 20 tokens', '该操作需要登录网页': 'Sign in to the web app to do this',
  '令牌无效': 'Invalid token', '名称，例如 脚本': 'Name, e.g. script',
  '链接地址': 'Link URL', '移除': 'Remove', '原信附件过大，未全部带上': 'Some attachments were too large to include', '原信附件未能带上': 'Couldn’t include the original attachments',
  '放弃这封邮件？': 'Discard this message?', '全屏': 'Full screen', '退出全屏': 'Exit full screen', '这封邮件没有主题，仍要发送吗？': 'Send without a subject?',
  '松开即可添加附件': 'Drop files to attach', '加粗': 'Bold', '斜体': 'Italic', '下划线': 'Underline', '删除线': 'Strikethrough', '项目符号': 'Bulleted list', '编号': 'Numbered list',
  '引用': 'Quote', '插入链接': 'Insert link', '清除格式': 'Clear formatting',
  // 记录详情(服务端写入)
  '密码不对或没有这个账号': 'Wrong password or unknown account', '账号已停用': 'Account disabled', '拒收名单': 'Blocked senders', '邮箱满了': 'Mailbox full',
  'IMAP：密码错误或账号不存在': 'IMAP: wrong password or unknown account', 'IMAP：账号已停用': 'IMAP: account disabled', 'IMAP 客户端': 'IMAP client',
  '转发的邮件': 'Forwarded message', '密码': 'Password', '显示名称': 'Display name',
  // 转发服务说明
  '打开 Cloudflare': 'Open Cloudflare', 'API 令牌': 'API Tokens', '，点击「创建令牌 → 从头开始 → 从 Account 策略开始」': ' → Create Token → Create Custom Token (Account)',
  '勾选两项权限：「电子邮件路由地址 → 编辑」和「帐户设置 → 读取」': 'Permissions: Email Routing Addresses → Edit, Account Settings → Read',
  '创建后复制令牌，粘贴到上方并保存': 'Copy the token, paste it above and save',
  '转发地址保存后会自动提交到 Cloudflare，对方点击验证邮件即可生效。': 'Addresses are submitted to Cloudflare automatically and start working once verified.',
  '如需更换，输入新的 API Token': 'Enter a new token to replace it', '以 re_ 开头': 'Starts with re_', '输入新的 Bot Token': 'Enter a new bot token',
  // 账号
  '停用这个账号（不能登录，发来的信会被退回）': 'Disable (cannot sign in; incoming mail bounces)', '存储上限（MB）': 'Storage limit (MB)', '每天发信上限（封）': 'Daily limit',
  '暂无别名或群组': 'No aliases or groups', '暂无记录': 'No logs', '类型': 'Type',
  // 存储
  '每天自动执行一次，删除后无法恢复。': 'Runs daily. Deleted mail cannot be recovered.',
  // IMAP
  '网关地址': 'Gateway host', 'IMAP 服务': 'IMAP',
  // 读信
  '已挡住外部图片，它们可能用来追踪你是否读过这封信。': 'Remote images blocked.', '显示图片': 'Show images', '验证码': 'Code',
  // 设置
  '转发后保留本地副本': 'Keep a copy', '发信服务未启用': 'Outbound mail is off', '发信服务未启用，': 'Outbound mail is off.',
  '客户端中删除的邮件移至垃圾箱，在垃圾箱中删除为彻底删除。不支持新建文件夹。': 'Deleted mail goes to Trash. Custom folders are not supported.',
  '本服务不提供 IMAP/POP3。请在「转发设置」中转发至 Gmail、QQ 邮箱等，再在客户端中添加该邮箱。': 'IMAP/POP3 is not available. Forward mail to Gmail or another provider and add that account to your client.',
  '本邮箱的登录密码': 'Your sign-in password', '暂不可用': 'Unavailable', '未配置域名': 'No domain configured',
  '转发到': 'Forwards to', '收件数': 'Received', '发件数': 'Sent', '收件': 'Received', '发件': 'Sent',
  '可直接用以下格式收信：': 'Receive at', '任意前缀均可收信：': 'Catch-all:', '任意名称': 'anything',
  'Resend 免费额度每天 100 封，所有账号共用。': 'Resend free tier: 100/day, shared.',
  '上传图片': 'Upload image', '新建': 'New', '/ 不限': '/ unlimited', '投递到：': 'Delivered to:', '打开': 'Open', '这里不能关闭': 'Cannot be turned off here',
  '如需更换，输入新的 API Key': 'To change it, enter a new API key', '粘贴 API Token': 'Paste the API token', '，发送': ', send',
  'Bot Token，例如 123456789:AAH…': 'Bot token, e.g. 123456789:AAH…', '已启用，点击停用': 'Enabled. Click to disable.', '已停用，点击启用': 'Disabled. Click to enable.',
  // ---------- 登录、首次设置 ----------
  '登录': 'Sign in', '登录 OneMail': 'Sign in to OneMail', '用你的邮箱地址和密码登录': '',
  '邮箱地址': 'Email address', '密码': 'Password', '登录失败': 'Sign-in failed', '登录成功': 'Signed in', '邮箱或密码错误': 'Wrong email or password',
  '登录失败次数过多，请 15 分钟后重试': 'Too many attempts. Try again in 15 minutes.', '该账号已被停用': 'This account has been disabled',
  '首次设置': 'First-time setup', '创建管理员邮箱。设置完成后这个页面就关闭了，只有你能登录。': 'Create the admin account. This page closes after setup.',
  '你的域名': 'Your domain', '管理员用户名': 'Admin username', '密码(至少 10 位)': 'Password (10+ characters)', '再输一次密码': 'Confirm password',
  '完成设置': 'Finish setup', '@域名': '@domain', '两次密码不一样': 'Passwords do not match', '域名格式不对，例如 example.com': 'Invalid domain, e.g. example.com',
  '用户名只能用小写字母、数字、点、横线、下划线': 'Use lowercase letters, digits, dots, hyphens or underscores',
  '密码至少 10 位': 'Password must be at least 10 characters', '已经设置过了，请直接登录': 'Already set up. Sign in instead.',
  '已完成初始化，请直接登录': 'Already set up. Sign in instead.', '尚未完成初始化': 'Not set up yet', 'SESSION_SECRET 未设置': 'SESSION_SECRET is not set',
  '退出登录': 'Sign out', '已退出': 'Signed out',

  // ---------- 侧栏、列表 ----------
  '写信': 'Compose', '收件箱': 'Inbox', '星标': 'Starred', '已发送': 'Sent', '草稿': 'Drafts', '垃圾箱': 'Trash', '临时邮箱': 'Temp Mail',
  '管理中心': 'Admin', '设置': 'Settings', '搜索邮件': 'Search mail', '搜索邮件：主题、发件人、内容': 'Search mail',
  '全部地址': 'All addresses', '按收件地址筛选': 'Filter by recipient', '仅显示发送至': 'Showing mail to', '显示全部': 'Show all',
  '暂无邮件': 'No mail', '未找到匹配的邮件': 'No matching mail', '(无主题)': '(No subject)', '选一封信来看': 'No message selected',
  '选择一封邮件以查看': 'No message selected', '切换为单行列表': 'Compact view', '切换为阅读窗格': 'Reading pane',
  '已选': 'Selected', '标为已读': 'Mark read', '标为未读': 'Mark unread', '加星标': 'Star', '取消星标': 'Unstar', '取消选择': 'Deselect',
  '移回': 'Restore', '彻底删除': 'Delete forever', '已标为已读': 'Marked read', '已标为未读': 'Marked unread', '已加星标': 'Starred',
  '已取消星标': 'Unstarred', '已移到垃圾箱': 'Moved to Trash', '已移回': 'Restored', '请选择邮件': 'No messages selected', '不支持的操作': 'Unsupported action',
  '复制验证码': 'Copy code', '发给': 'To',

  // ---------- 读信 ----------
  '回复': 'Reply', '全部回复': 'Reply all', '转发': 'Forward', '下载原始邮件': 'Download original', '原始邮件': 'Original message',
  '收件人': 'To', '抄送': 'Cc', '密送': 'Bcc', '主题': 'Subject', '发件人': 'From', '附件': 'Attachments', '(没有正文)': '(No content)',
  '邮件不存在': 'Message not found', '附件不存在': 'Attachment not found', '原始邮件不存在': 'Original message not found', '永久删除后无法恢复。确认删除？': 'Delete forever? This can\'t be undone.',
  '请先移至垃圾箱': 'Move it to Trash first',

  // ---------- 写信 ----------
  '发送': 'Send', '发送中…': 'Sending…', '发送失败': 'Send failed', '存草稿': 'Save draft', '编辑草稿': 'Edit draft', '草稿已保存': 'Draft saved',
  '草稿已保存（附件不会存进草稿）': 'Draft saved (without attachments)', '草稿不存在': 'Draft not found', '添加附件': 'Attach',
  '多个地址用逗号分开': 'Separate with commas', '(原信附件不会自动带上)': '(attachments not included)',
  '请填写收件人': 'Enter a recipient', '收件人最多 50 个': 'Up to 50 recipients', '附件总大小不能超过 20MB': 'Attachments cannot exceed 20 MB in total',
  '无权使用该地址发信': 'Not allowed to send from this address', '发信服务未启用，目前只能发给本站地址': 'Outbound mail is off. You can only send to local addresses.',
  '发信服务未启用，目前只能发给本站地址。': 'Outbound mail is off. You can only send to local addresses.', '没有配置发信方式': 'No sending method configured',
  '\n\n---------- 转发的邮件 ----------\n': '\n\n---------- Forwarded message ----------\n',

  // ---------- 临时邮箱 ----------
  '临时地址': 'Temp addresses', '新建临时地址': 'New address', '搜索地址或备注': 'Search', '所有人的': 'All users', '我的邮箱': 'My inbox',
  '暂无临时地址': 'No addresses yet', '使用中': 'Active', '已过期': 'Expired', '到期': 'Expires', '有效期': 'Expires', '收到': 'Received', '最近': 'Last',
  '按最近收信': 'Recent', '按收到数量': 'Most mail', '按地址': 'Address', '跟随默认规则': 'Default', '退回': 'Bounce',
  '还没收到': '—', '从现在起 1 天': '1 day from now', '从现在起 7 天': '7 days from now', '从现在起 30 天': '30 days from now',
  '1 天': '1 day', '7 天': '7 days', '30 天': '30 days', '90 天': '90 days', '改成永久': 'Never expire', '用途说明（选填）': 'Note (optional)',
  '所属账号': 'Owner', '属于哪个账号': 'Owner', '临时地址不存在': 'Temp address not found', '该地址已被占用': 'Address already in use',
  '该地址已被账号、别名或临时地址占用': 'Address already in use', '地址不存在': 'Address not found',
  '地址格式无效': 'Invalid address', '地址仅支持小写字母、数字、点、连字符和下划线': 'Use lowercase letters, digits, dots, hyphens or underscores',
  '例如 sales': 'e.g. sales', '新建别名或群组': 'New alias or group', '别名': 'Alias', '群组': 'Group', '成员（每行一个）': 'Members (one per line)',
  '群组至少要有一个成员': 'A group needs at least one member', '群组最多 50 个成员': 'A group can have up to 50 members', '请选择别名所属账号': 'Choose an owner',
  '按地址搜索': 'Search by address',

  // ---------- 设置 ----------
  '账户': 'Account', '安全': 'Security', '转发设置': 'Forwarding', '自动回复': 'Auto-reply', '通知': 'Notifications', '客户端': 'Clients',
  '个人资料': 'Profile', '显示名称': 'Display name', '签名': 'Signature', '修改密码': 'Change password', '原密码': 'Current password', '新密码': 'New password',
  '至少 10 位': 'At least 10 characters', '原密码错误': 'Current password is wrong', '新密码至少 10 位': 'New password must be at least 10 characters',
  '密码已修改，其他设备需重新登录': 'Password changed. Other devices were signed out.', '开启自动回复': 'Auto-reply on', '内容': 'Message',
  '截止日期': 'End date', '留空则使用「自动回复：原主题」': 'Defaults to "Auto-reply: <subject>"', '你好，我这几天休假，回来后会尽快回复你。': 'I\'m away and will reply when I\'m back.',
  '自动回复中': 'Auto-reply on', '邮件转发': 'Forwarding', '将收到的邮件自动转发至外部邮箱': 'Forward incoming mail to another address',
  '例如 you@gmail.com': 'e.g. you@gmail.com', '例如 someone@gmail.com': 'e.g. someone@gmail.com', '转发方式': 'Method', '直接转发': 'Direct',
  '原样转发，目标邮箱首次使用需点击验证邮件': 'Requires one-time verification of the destination',
  '经发信服务转发': 'Via Resend', '经 Resend 重新投递，无需验证，计入发信配额': 'No verification. Counts toward your sending quota.',
  '无需验证': 'No verification', '经发信服务': 'Via Resend', '转发状态': 'Status', '转发正常': 'OK', '转发失败': 'Failed',
  '暂无转发记录': 'No activity yet', '重新发送验证邮件': 'Resend verification', '重新提交': 'Resubmit', '验证邮件已发送': 'Verification email sent',
  '该地址已通过验证': 'This address is verified', '已验证': 'Verified', '待验证': 'Pending', '未提交': 'Not submitted', '目标地址未提交到 Cloudflare': 'Not submitted to Cloudflare',
  '发送测试邮件': 'Send test', '等待转发结果…': 'Waiting…', '转发成功': 'Forwarded', '转发失败，详见转发状态': 'Forwarding failed',
  '1 分钟内未收到转发结果，请稍后刷新或在「记录」中查看': 'No result yet. Check Logs later.',
  '当前发信方式无法发送测试邮件，请用其他邮箱给本邮箱发一封邮件进行测试': 'Test emails need Resend. Send yourself a message from another account instead.',
  '关闭后将停止转发。确认关闭？': 'Turn off forwarding?', '已关闭转发': 'Forwarding off', '未设置转发地址': 'No forwarding address set',
  '转发地址不能为本域名地址': 'Use an external address', '转发方式不对': 'Invalid forwarding method', '转发服务未开启': 'Forwarding is off',
  '还没开通 Resend 发信，不能用这种转发方式': 'Requires Resend',
  '用量': 'Usage', '最近 24 小时发信': 'Sent (24h)',

  // 通知
  'Telegram 通知': 'Telegram', '新邮件到达时推送至 Telegram': 'Get new mail in Telegram', '绑定 Telegram': 'Connect',
  '已绑定': 'Connected', '已绑定 Telegram': 'Telegram connected', '尚未绑定 Telegram': 'Telegram not connected', '推送正文摘要': 'Include preview',
  '推送群发及订阅类邮件': 'Include newsletters', '发送测试消息': 'Send test', '测试消息已发送': 'Test message sent',
  '点击「绑定 Telegram」后，在机器人对话中点击「开始」完成绑定。': 'Click Connect, then tap Start in Telegram.',
  '等待 Telegram 确认，完成后页面将自动刷新。': 'Waiting for Telegram…', '在 Telegram 中打开': 'Open in Telegram',
  '解除绑定后将停止推送。确认解除？': 'Disconnect Telegram?', '已关闭 Telegram 通知': 'Telegram disconnected',
  '管理员尚未配置 Telegram 机器人': 'Not set up by your admin', '需先在「管理中心 → 通知服务」配置 Telegram 机器人': 'Set up a bot in Admin → Notifications',
  'Webhook 推送': 'Webhook', '新邮件到达时推送至 Bark 等服务': 'POST new mail to a URL (e.g. Bark)', '推送地址': 'URL',
  'https://api.day.app/你的 Key': 'https://api.day.app/YOUR_KEY', '以 POST 方式发送 JSON，包含 title、body、from、subject、code 等字段。': 'JSON fields: title, body, from, subject, code.',
  '发送测试推送': 'Send test', '已发送测试推送': 'Test sent', '已关闭 Webhook 推送': 'Webhook off', '请先保存 Webhook 地址': 'Save the URL first',
  'Webhook 地址无效，需以 http:// 或 https:// 开头': 'URL must start with http:// or https://', '推送失败': 'Push failed',
  '浏览器通知': 'Desktop notifications', '页面打开时，新邮件到达弹出系统通知': 'While this page is open',
  '浏览器已禁止本站通知，请在浏览器设置中允许': 'Blocked by your browser',
  '浏览器未允许通知': 'Permission denied', '已开启浏览器通知': 'Notifications on', '已关闭浏览器通知': 'Notifications off',

  // 客户端
  '在 Foxmail / Outlook 中使用': 'Email clients', '收信': 'Incoming', '发信': 'Outgoing', '收件服务器（IMAP）': 'Incoming server (IMAP)',
  '发件服务器（SMTP）': 'Outgoing server (SMTP)', '端口': 'Port', '加密': 'Encryption', '用户名': 'Username', '发件人地址': 'From address',
  'SSL/TLS（或 143 + STARTTLS）': 'SSL/TLS (or 143 + STARTTLS)', 'SSL/TLS（或 587 + STARTTLS）': 'SSL/TLS (or 587 + STARTTLS)',
  'Resend API Key（建议为每个账号单独创建 Sending access 权限的 Key）': 'A Resend API key (sending access)',
  'Resend API Key（请向管理员获取）': 'A Resend API key from your admin', '前往启用': 'Set up', '前往设置': 'Go to settings',

  // ---------- 管理中心 ----------
  '概览': 'Overview', '账号管理': 'Users', '品牌设置': 'Branding', '收信规则': 'Inbound', '发信设置': 'Outbound', '转发服务': 'Forwarding',
  '通知服务': 'Notifications', '存储设置': 'Storage', 'IMAP 服务': 'IMAP', '记录': 'Logs',
  // 概览
  '账号': 'Users', '24 小时收信': 'Received (24h)', '24 小时发信': 'Sent (24h)', '7 天退信': 'Bounced (7d)', '全部正常': 'All active',
  '最近 14 天收发': 'Last 14 days', '最近 14 天每天收信、发信数量': 'Mail received and sent per day over the last 14 days', '查看数据': 'Data',
  '收信最多的地址': 'Top recipients', '最近 30 天': 'Last 30 days', '常见发件人': 'Top senders', '/ 100 封': '/ 100',
  '查看记录': 'View logs', '查看': 'View', '发信服务未启用，当前仅支持收信。': 'Outbound mail is off.',
  // 账号
  '新建账号': 'Add user', '批量创建': 'Import', '批量创建账号': 'Import users', '搜索账号': 'Search users', '管理员': 'Admin',
  '最近登录': 'Last login', '按最近登录': 'Last login', '按用量': 'Storage', '按收信': 'Received', '按发信': 'Sent', '按名称': 'Name',
  '个账号': 'users', '重设密码': 'Reset password', '重设': 'Reset', '在所有设备退出': 'Sign out everywhere', '删除账号': 'Delete user',
  '确认让该账号在所有设备上退出登录？': 'Sign this user out everywhere?', '已让它退出登录': 'Signed out', '密码已重设并复制到剪贴板': 'Password reset and copied',
  '留空自动生成': 'Leave empty to generate', '存储上限（MB，0 为不限）': 'Storage limit (MB, 0 = none)', '发信限额': 'Daily send limit',
  '限制每天可发送的邮件数量，默认不限': 'Off by default', '需先在「管理中心 → 发信设置」启用发信服务': 'Set up Admin → Outbound first',
  '替该账号设置转发，适合不登录的账号（如 info@）。账号本人也可在「设置 → 转发设置」中修改': 'Useful for shared addresses like info@. Users can change it themselves.',
  '需先在「管理中心 → 转发服务」开启': 'Turn on Admin → Forwarding first', '没有这个账号': 'Account not found', '账号不存在': 'Account not found',
  '不能停用自己': 'You cannot disable yourself', '不能删除自己': 'You cannot delete yourself', '不能取消自己的管理员': 'You cannot remove your own admin role',
  '密码不到 10 位': 'Password is shorter than 10 characters', '每行一个账号，格式：用户名,密码,显示名称（密码留空则自动生成）': 'One per line: username,password,name (empty password = generated)',
  '开始创建': 'Import', '下载结果 CSV': 'Download CSV', '邮箱已满': 'Mailbox full', '邮箱空间已满': 'Mailbox storage full',
  // 品牌
  '系统名称': 'Site name', '正方形 PNG / SVG，不超过 512KB': 'Square PNG or SVG, max 512 KB', '恢复默认': 'Reset', '已恢复默认 Logo': 'Logo reset',
  'Logo 已更新': 'Logo updated', '仅支持 PNG、JPG、WebP、GIF、SVG 格式': 'Only PNG, JPG, WebP, GIF and SVG are supported', '图片不能超过 512KB': 'The image must be 512 KB or smaller',
  '请选择图片': 'Choose an image', '未设置 Logo': 'No logo set',
  // 收信规则
  '任意前缀收信': 'Catch-all', '仅已创建的临时地址可收信': 'Only existing addresses receive mail', '已关闭，仅已创建的临时地址可收信': 'Off. Only existing addresses receive mail.',
  '关闭后，发往未创建地址的邮件将被退回。确认关闭？': 'Mail to unknown addresses will bounce. Turn off?', '已开启任意前缀收信': 'Catch-all on', '已关闭任意前缀收信': 'Catch-all off',
  '验证码识别': 'Verification codes', '在邮件列表和通知推送中直接显示验证码': 'Show codes in the inbox and notifications', 'AI 辅助识别': 'Use Workers AI',
  '常规格式识别不到时，交给 Cloudflare Workers AI 识别，使用免费额度。': 'Fallback when rules miss a code. Uses the free tier.',
  '需要在 Worker 中绑定 Workers AI（变量名 AI）。': 'Requires an AI binding on the Worker.', '关闭后将不再识别验证码。确认关闭？': 'Turn off code detection?',
  '未绑定 Workers AI': 'Workers AI is not bound', '拒收名单': 'Blocked senders', '来自以下地址或域名的邮件将被退回': 'Bounce mail from these senders',
  '地址或域名': 'Addresses or domains', '每行一个。填域名时同时拒收其子域名。': 'One per line. Domains include subdomains.', '关闭后将清空拒收名单。确认关闭？': 'Clear the list?',
  '通配收件邮箱必须是已存在的账号': 'The catch-all mailbox must be an existing account', '通配收件邮箱由配置文件（CATCH_ALL）指定，此处不可修改': 'The catch-all mailbox is set by CATCH_ALL in the config and cannot be changed here',
  // 发信
  '发信（Resend）': 'Resend', '启用后通过 Resend 发送和回复邮件': 'Send mail through Resend',
  '启用后通过 Resend 发送和回复邮件。未启用时使用 Cloudflare Email Sending（需 Workers 付费计划）': 'Send mail through Resend. Otherwise Cloudflare Email Sending is used (Workers Paid).',
  '中添加并验证域名': ', add and verify your domain', '，再创建 Sending access 权限的 API Key 填入上方。': ', then create a Sending-access API key and paste it above.', '在': 'In',
  '停用后将无法通过 Resend 发信。确认停用？': 'Disable Resend?', 'Key 格式无效，应以 re_ 开头': 'Invalid key. It should start with re_',
  '需先启用发信服务': 'Set up sending first', '发信服务未启用，无法发送测试邮件': 'Sending is not set up, so no test email can be sent',
  // 转发服务
  '开启后，各账号可在「设置 → 转发设置」中将邮件转发到外部邮箱': 'Let users forward mail to external addresses',
  '确认关闭转发服务？': 'Turn off forwarding for everyone?', '转发服务已关闭': 'Forwarding service off', '请填写 API Token': 'Enter an API token',
  'API Token 缺少「帐户设置：读取」权限，无法识别 Cloudflare 帐户': 'The API token is missing the "Account Settings: Read" permission, so the Cloudflare account cannot be identified',
  'API Token 缺少「电子邮件路由地址：编辑」权限': 'The API token is missing the "Email Routing Addresses: Edit" permission', '无法连接 Cloudflare，请稍后重试': 'Cannot reach Cloudflare. Try again later.',
  // 通知服务
  'Telegram 机器人': 'Telegram bot', '创建机器人': 'create a bot', '将返回的 Bot Token 填入上方并保存': 'Paste the bot token above and save',
  '停用后将解除所有账号的 Telegram 绑定。确认停用？': 'Disconnect all users and disable the bot?', '已停用 Telegram 机器人': 'Telegram bot disabled',
  'Token 格式无效，应为 123456789:AAH… 格式': 'Invalid token. It should look like 123456789:AAH…', '更换 Token': 'Change token', '停用机器人': 'Disable bot',
  '配置后，每个账号可在「设置 → 通知」中绑定自己的 Telegram。': 'Users connect it in Settings → Notifications.',
  // 存储
  '全站存储用量': 'Storage used', '/ 免费额度 10 GB': '/ 10 GB free', '临时邮箱邮件保留期限': 'Temp Mail retention', '全部邮件保留期限': 'Mail retention',
  '保留天数': 'Days', '新账号默认存储上限': 'Default storage limit',
  '开启后，临时邮箱收到的邮件超过保留天数自动删除，已加星标的邮件保留': 'Auto-delete old Temp Mail. Starred mail is kept.',
  '开启后，所有邮件（含已发送）超过保留天数自动删除，已加星标的邮件和草稿保留': 'Auto-delete old mail. Starred mail and drafts are kept.',
  '开启后，新建账号时自动填入该上限，不影响已有账号': 'Applies to new users only',
  '关闭后临时邮箱的邮件将不再自动删除。确认关闭？': 'Stop deleting Temp Mail?',
  '关闭后邮件将不再按期限自动删除。确认关闭？': 'Stop deleting old mail?', '关闭后新建账号默认不限存储。确认关闭？': 'New users will have no limit. Turn off?',
  // IMAP
  'IMAP 服务（可选）': 'IMAP (optional)', 'IMAP 服务尚未开放': 'IMAP is not available yet', 'IMAP 服务未启用': 'IMAP is off',
  '为 Foxmail、Outlook 等客户端提供 IMAP 收信，需在自有服务器上部署网关': 'IMAP access for email clients. Requires a gateway server.',
  '为 Foxmail、Outlook 等邮件客户端提供 IMAP 收信。功能开发中，暂未开放': 'IMAP access for email clients. Coming soon.',
  '保存后生成网关密钥。没有服务器时无需启用，客户端可通过「转发设置」收信。': 'Saving generates a gateway key.',
  '停用后客户端将无法通过 IMAP 收信，网关密钥同时失效。确认停用？': 'Mail apps will lose IMAP access and the gateway key stops working. Disable?',
  '已停用 IMAP 服务': 'IMAP disabled', '网关配置': 'Gateway config', '已复制网关配置': 'Gateway config copied', '填入网关的 .env 文件。密钥泄露时可': 'Put this in the gateway .env file. If the key leaks you can',
  '重新生成密钥': 'regenerate the key', '重新生成后旧密钥立即失效，需同步更新网关配置并重启网关。确认重新生成？': 'The old key stops working immediately. Update the gateway config and restart it. Regenerate?',
  '测试连接': 'Test connection', '测试中…': 'Testing…', '连接成功，网关运行正常': 'Connected. The gateway is running.', '连接超时': 'Connection timed out',
  '网关在线': 'Gateway online', '网关离线': 'Gateway offline', '尚未连接': 'Not connected yet', '网关启动后会自动连接，状态在此显示': 'Status appears once the gateway connects.',
  '将上方配置填入网关的 .env 并启动，然后点击「测试连接」': 'Put the config above in the gateway .env, start it, then click Test connection',
  '在有公网 IP 的服务器上部署 IMAP 网关（预览版，部署文档即将发布）': 'Deploy the IMAP gateway on a server with a public IP (preview; docs coming soon)',
  '添加 DNS 记录：': 'Add a DNS record:', '指向服务器 IP（A 记录，不开启代理）': 'pointing to the server IP (A record, proxy off)', '网关密钥无效': 'Invalid gateway key',
  '网关地址格式无效，例如 imap.example.com': 'Invalid gateway host, e.g. imap.example.com',
  // 记录
  '已投递': 'Delivered', '已退回': 'Bounced', '已转发': 'Forwarded', '自动回复失败': 'Auto-reply failed', '收件地址': 'Recipient', '送到': 'Delivered to',
  '的邮件': '', '目标文件夹无效': 'Invalid folder', '该文件夹不支持存入邮件': 'Mail cannot be stored in this folder', '邮件不能超过 25MB': 'Mail cannot exceed 25 MB',
  '邮件内容为空': 'The message is empty', '正在验证…': 'Verifying…',
};

// 带变量的句子:{0}{1} 是变量,变量本身如果是中文也会继续翻译
const PATTERNS = [
  // 记录详情:具体的放前面(带「失败」的要在不带的前面)
  ['通过发信服务转发到 {0} 失败：{1}', 'Forward to {0} via Resend failed: {1}'], ['通过发信服务转发到 {0} 失败:{1}', 'Forward to {0} via Resend failed: {1}'],
  ['转发到 {0} 失败：站内信需要发信服务才能转发', 'Forward to {0} failed: internal mail needs Resend'],
  ['转发到 {0} 失败：{1}', 'Forward to {0} failed: {1}'], ['转发到 {0} 失败:{1}', 'Forward to {0} failed: {1}'],
  ['通过发信服务转发到 {0}', 'Forwarded to {0} via Resend'],
  ['Telegram 推送失败：{0}', 'Telegram push failed: {0}'], ['Telegram 推送失败:{0}', 'Telegram push failed: {0}'],
  ['Webhook 推送失败：{0}', 'Webhook failed: {0}'], ['IMAP 客户端：{0}', 'IMAP client: {0}'],
  ['共 {0} 封', '{0}'], ['{0} 个 · {1}', '{0} · {1}'], ['{0} 封新邮件', '{0} new messages'], ['{0} 到期', 'Expires {0}'],
  ['{0} 已通过验证', '{0} is verified'], ['· 别名 {0}', '· alias {0}'], ['不改({0})', 'Keep ({0})'], ['仅支持以下域名：{0}', 'Only {0}'],
  ['共 {0} 封邮件。免费额度 10 GB，超出部分按 $0.015 / GB / 月计费。{1}', '{0} messages · 10 GB free, then $0.015/GB/month. {1}'],
  ['关闭后 {0} 个账号的转发将暂停。确认关闭？', 'Pause forwarding for {0} users?'], ['删除 {0}?', 'Delete {0}?'],
  ['发给 {0}', 'To {0}'], ['发送失败 ({0})', 'Send failed ({0})'], ['发送失败：{0}', 'Send failed: {0}'], ['启用 {0}', 'Enable {0}'],
  ['地址格式无效：{0}', 'Invalid address: {0}'], ['完成：成功 {0} 个，失败 {1} 个。密码只显示这一次，请下载保存。', '{0} created, {1} failed. Download the passwords now; they won\'t be shown again.'],
  ['已发送，以下地址未送达：{0}', 'Sent. Failed: {0}'], ['已复制 {0}', 'Copied {0}'], ['已达每日发信上限（{0} 封），请明日再试或联系管理员', 'Daily limit reached ({0})'],
  ['当前 API Key …{0}', 'Current API key …{0}'], ['成员地址格式无效：{0}', 'Invalid member address: {0}'], ['推送失败：{0}', 'Push failed: {0}'],
  ['收件人：{0}', 'To: {0}'], ['抄送：{0}', 'Cc: {0}'], ['投递到：{0}', 'Delivered to: {0}'], ['收件地址不存在或已停用：{0}', 'Recipient not found or disabled: {0}'],
  ['无法提交到 Cloudflare：{0}', 'Could not submit to Cloudflare: {0}'], ['显示更多（还有 {0} 个）', 'Show {0} more'],
  ['转发到 {0} 失败', 'Forwarding to {0} failed'],
  ['{0} 个转发地址失败', 'Forwarding failed for {0} addresses'],
  ['最近转发 {0}', 'Last forwarded {0}'], ['最近连接 {0}{1}', 'Last connected {0}{1}'], ['机器人 @{0}', 'Bot @{0}'], ['格式无效：{0}', 'Invalid entry: {0}'],
  ['正在创建 {0}/{1}…', 'Creating {0}/{1}…'], ['每天上限 {0}', '{0}/day'], ['永久删除 {0} 封邮件？删除后无法恢复。', 'Delete {0} messages forever?'],
  ['测试邮件发送失败：{0}', 'Test email failed: {0}'], ['登录 {0}', 'Sign in to {0}'], ['确认删除 {0}？已收到的邮件将保留。', 'Delete {0}? Received mail is kept.'],
  ['确认删除账号 {0}？其别名与临时地址将一并删除，已收邮件保留，管理员仍可查看。', 'Delete {0} and its addresses? Received mail is kept.'],
  ['编辑 {0}', 'Edit {0}'], ['设置 Webhook 失败：{0}', 'Failed to set the webhook: {0}'], ['设置完成，管理员是 {0}', 'Done. Admin: {0}'],
  ['请求失败 ({0})', 'Request failed ({0})'], ['转发到 {0}', 'Forward to {0}'], ['转发地址格式无效：{0}', 'Invalid forwarding address: {0}'],
  ['转发服务已开启（{0}）', 'Forwarding service on ({0})'], ['重设 {0} 的密码', 'Reset password for {0}'], ['验证码 {0}', 'Code {0}'],
  ['验证码 {0} ', 'Code {0}'], ['{0} 封信', '{0} messages'], ['{0} 封', '{0}'], ['{0} 个', '{0}'], ['{0} 个已停用', '{0} disabled'], ['别名与群组 {0} 个', '{0} aliases & groups'],
  ['已选 {0} 封', '{0} selected'], ['保留 {0} 天', 'Keep {0} days'], ['{0} 天', '{0} days'], ['验证邮件已发送至 {0}，点击邮件中的链接后开始转发', 'Verification sent to {0}'],
  ['未创建的 *@{0} 地址均可收信，投递至 {1}', 'Mail to any *@{0} address goes to {1}'],
  ['支持任意前缀 {0} 收信', 'Any prefix {0} receives mail'], ['可直接使用 {0} 收信', 'You can receive mail at {0} directly'],
  ['在 {0},{1} 写道:', 'On {0}, {1} wrote:'], ['Resend 校验 Key 失败：{0}，请检查后重试', 'Resend rejected the key: {0}. Check it and try again.'],
  ['Telegram 校验 Token 失败：{0}', 'Telegram rejected the token: {0}'], ['API Key（…{0}）由 Worker Secret 提供，此处不可修改', 'The API key (…{0}) comes from a Worker secret and cannot be changed here'],
  ['Cloudflare 账户：{0} · API Token …{1}', 'Cloudflare account: {0} · API token …{1}'], ['{0}无效，请输入 0–{1} 之间的整数', '{0} is invalid. Enter a whole number from 0 to {1}.'],
  ['@{0} · 已绑定 {1} 个账号', '@{0} · {1} users'], ['收信 {0} · 发信 {1}', 'Received {0} · Sent {1}'],
  ['{0} 起', 'From {0}'], ['截至 {0}', 'Until {0}'],
  ['别名与群组 {0}', '{0} aliases'], ['{0} 个账号已绑定', '{0} linked'], ['{0} 条', '{0} entries'], ['{0} 封邮件', '{0} messages'],
  ['· 版本 {0}', '· v{0}'], ['已用 {0}%，建议开启保留期限。', '{0}% used. Consider turning on retention.'], ['最近连接 {0}', 'Last connected {0}'],
  ['在 {0},{1} 写道:', 'On {0}, {1} wrote:'], ['全部 {0}', 'All {0}'], ['正常 {0}', 'Active {0}'], ['已停用 {0}', 'Disabled {0}'], ['管理员 {0}', 'Admins {0}'],
  ['使用中 {0}', 'Active {0}'], ['已过期 {0}', 'Expired {0}'], ['最近 {0}', 'Last {0}'], ['{0} · 别名 {1}', '{0} · {1}'],
  ['共 {0} 封邮件。免费额度 10 GB，超出部分按 $0.015 / GB / 月计费。', '{0} messages · 10 GB free, then $0.015/GB/month'],
];

const HAN = /[一-鿿]/;
const esc = (s) => s.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&');
const PAT = PATTERNS.map(([k, v]) => [new RegExp('^' + esc(k).replace(/\\\{(\d)\\\}/g, '([\\s\\S]+?)') + '$'), v]);

export function t(s) {
  if (!isEn || typeof s !== 'string' || !HAN.test(s)) return s;
  const k = s.trim();
  let v = EN[k];
  if (v === undefined) {
    for (const [re, tpl] of PAT) {
      const m = k.match(re);
      if (m) { v = tpl.replace(/\{(\d)\}/g, (_, i) => t(m[Number(i) + 1])); break; }
    }
  }
  if (v === undefined) return s;
  return s.replace(k, v);
}

// 不翻译的区域:邮件内容、用户填写的内容
const SKIP = '.editor, .rc, .suggest, .ca-name, .item-main, .r-head h2, .r-meta strong, .r-body, textarea, code, .who-cell strong, [data-raw]';
const ATTRS = ['placeholder', 'title', 'aria-label'];
function tr(node) {
  if (node.nodeType === 3) {
    const p = node.parentElement;
    if (!p || p.closest(SKIP) || p.tagName === 'SCRIPT' || p.tagName === 'STYLE') return;
    const v = t(node.nodeValue);
    if (v !== node.nodeValue) node.nodeValue = v;
    return;
  }
  if (node.nodeType !== 1) return;
  // 提示文字(placeholder、title)是界面的一部分:输入框、邮件区域里的也要翻译;只跳过里面的内容
  const attrs = (el) => {
    for (const a of ATTRS) {
      const x = el.getAttribute(a);
      if (x && HAN.test(x)) { const y = t(x); if (y !== x) el.setAttribute(a, y); }
    }
  };
  attrs(node);
  if (node.matches(SKIP)) { node.querySelectorAll('[placeholder],[title],[aria-label]').forEach(attrs); return; }
  for (const c of node.childNodes) tr(c);
}

export function startI18n() {
  document.documentElement.lang = isEn ? 'en' : 'zh-CN';
  if (!isEn) return;
  tr(document.body);
  new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === 'childList') m.addedNodes.forEach(tr);
      else tr(m.target);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  const c = window.confirm.bind(window), a = window.alert.bind(window);
  window.confirm = (m) => c(t(m));
  window.alert = (m) => a(t(m));
}
