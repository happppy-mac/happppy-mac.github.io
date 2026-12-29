// 多语言支持：English / 简体中文
// 静态文字用 data-i18n / data-i18n-placeholder / data-i18n-aria-label 标记；JS 动态文字用 MQA.t(key)
(function () {
    'use strict';

    const MQA = window.MQA;
    if (!MQA) return;

    const LANG_KEY = 'mqa_lang';
    const LANGS = ['en', 'zh'];

    const DICT = {
        en: {
            'lang.label': 'Language',
            'nav.home': 'Home',
            'nav.software': 'Software',
            'nav.contact': 'Contact',
            'nav.account': 'Account',
            'nav.signin': 'Sign in',
            'common.get': 'GET',
            'common.back': 'Back to Apps',

            'title.index': 'MQA MacLite · Lightweight Mac Software',
            'index.hero.title': 'Welcome to MQA·MacLite',
            'index.hero.subtitle': 'A lightweight and efficient software collection for macOS.',
            'index.hero.scroll': 'Scroll down to read my story ↓',
            'index.about.title': 'Why I created MQA MacLite?',
            'index.story1.title': '🧑‍💻 The Beginning',
            'index.story1.text': "When I was 14, I became a Mac user. (Also, I'm 14 years old now!) I tried many apps and spent time on GitHub exploring, but found that many were heavy and useless.",
            'index.story2.title': '🛠️ The Solution',
            'index.story2.text': 'So, I decided to take matters into my own hands. I created this website to build and find lightweight, useful apps for users like you.',
            'index.story3.title': '🎯 The Goal',
            'index.story3.text': 'MQA MacLite aims to provide a minimalist, efficient, and hassle-free experience. If you love lightweight tools, try my projects and share your feedback!',
            'index.cta': 'Discover software',

            'title.software': 'Apps · MQA MacLite',
            'sw.title': 'Apps',
            'sw.subtitle': 'Lightweight tools crafted for macOS.',
            'sw.banner.tag': 'FEATURED',
            'sw.banner.title': 'Make your life more interesting.',
            'sw.banner.text': 'Discover the most lightweight Mac utilities built by independent developers.',
            'sw.slide2.tag': 'APP SPOTLIGHT',
            'sw.slide2.title': 'IYM Autoclicker',
            'sw.slide2.text': 'Automate repetitive clicks and typing in seconds — tiny, fast and built for macOS.',
            'sw.slide2.cta': 'View app',
            'sw.slide3.tag': 'COMING SOON',
            'sw.slide3.title': 'Your app here.',
            'sw.slide3.text': 'Building something lightweight for macOS? Submit it to MQA MacLite.',
            'sw.slide3.cta': 'Get in touch',
            'sw.popular.tag': 'POPULAR',
            'sw.popular.title': 'Top Charts',
            'sw.popular.text': 'See what everyone is downloading — ranked by real downloads.',
            'sw.popular.cta': 'View ranking',
            'title.popular': 'Popular · MQA MacLite',
            'popular.tag': 'POPULAR',
            'popular.title': 'Top Charts',
            'popular.text': 'The most downloaded apps on MQA MacLite, ranked by real downloads.',
            'popular.list.title': 'Ranking',
            'popular.count.one': '1 App Ranked',
            'popular.count.many': '{n} Apps Ranked',
            'popular.download.one': 'download',
            'popular.download.many': 'downloads',
            'popular.empty': 'No apps to rank yet.',
            'popular.loading': 'Loading…',
            'popular.back': '← Back to all software',
            'sw.all': 'All Software',
            'sw.count.one': '1 App Available',
            'sw.count.many': '{n} Apps Available',
            'sw.more.before': 'More tools are on the way — ',
            'sw.more.link': 'have an app in mind? Submit yours →',
            'sw.note.title': 'Built with ❤️ for macOS',
            'sw.note.text': "I'm a 14-year-old developer passionate about creating minimalist and efficient tools. Every app here is designed to make your Mac experience slightly better.",

            'title.app': 'App · MQA MacLite',
            'app.loading': 'Loading…',
            'app.notfound.title': 'App not found',
            'app.notfound.noslug': 'No app was specified.',
            'app.notfound.removed': 'This app may have been removed or is not published yet.',
            'app.error.title': 'Could not load this app',
            'app.error.text': 'Please try again later.',
            'spec.version': 'Version',
            'spec.size': 'Size',
            'spec.requires': 'Requires',
            'spec.category': 'Category',

            'title.contact': 'Contact · MQA MacLite',
            'contact.eyebrow': 'CONTACT',
            'contact.title': 'Get in touch.',
            'contact.subtitle': 'Questions, feedback, or a project idea? Pick whichever way suits you — I read every message myself.',
            'contact.email': 'Email',
            'contact.iys.title': 'IYS Collaboration',
            'contact.iys.desc': 'Official distribution partner',
            'contact.copy': 'Copy',
            'contact.copied': 'Copied!',
            'form.title': 'Send a message',
            'form.name': 'Name',
            'form.name.ph': 'Your name',
            'form.email': 'Email',
            'form.email.ph': 'you@example.com',
            'form.subject': 'Subject',
            'form.optional': 'optional',
            'form.subject.ph': 'Bug report, feature idea, partnership…',
            'form.message': 'Message',
            'form.message.ph': "Tell me what happened or what you'd like to see…",
            'form.send': 'Send message',
            'form.sending': 'Sending…',
            'form.mail.opening': 'Opening your email app…',
            'form.mail.subject': 'Hello MQA MacLite',
            'form.success': 'Thanks! Your message has been sent. I usually reply within 1–2 days.',
            'form.error.generic': 'Something went wrong. Please try again.',
            'help.title': 'What can I help with?',
            'help.p1': "Found a bug, or have an idea that would make the apps more useful? Send me a message and tell me what happened or what you'd like to see — I read every one myself.",
            'help.p2': "If you'd like to work with IYS or have your app featured on MQA MacLite, the same inbox works for that too. For bug reports, including your macOS version and a screenshot helps me fix things faster. I usually reply within 1–2 days.",

            'title.account': 'Account · MQA MacLite',
            'acct.eyebrow': 'ACCOUNT',
            'acct.welcome.title': 'Welcome back.',
            'acct.welcome.subtitle': 'Sign in to your MQA MacLite account.',
            'acct.register.title': 'Create your account.',
            'acct.register.subtitle': 'Join MQA MacLite — it only takes a few seconds.',
            'acct.tab.login': 'Sign in',
            'acct.tab.register': 'Create account',
            'acct.email': 'Email',
            'acct.password': 'Password',
            'acct.password.ph': 'Your password',
            'acct.name': 'Name',
            'acct.name.ph': 'What should I call you?',
            'acct.password.hint': 'at least 8 characters',
            'acct.choose.password': 'Choose a password',
            'acct.notavailable': 'Accounts are not available right now. Please try again later.',
            'acct.deleted': 'Your account has been deleted.',
            'acct.browse': 'Browse apps',
            'acct.signout': 'Sign out',
            'acct.nav.profile': 'Profile',
            'acct.nav.preferences': 'Preferences',
            'acct.nav.password': 'Password',
            'acct.nav.danger': 'Danger zone',
            'acct.profile.heading': 'Profile',
            'acct.profile.note': 'Your account details and the name shown across MQA MacLite.',
            'acct.info.email': 'Email',
            'acct.info.joined': 'Member since',
            'acct.info.id': 'Account ID',
            'acct.info.session': 'This session expires',
            'acct.displayname': 'Display name',
            'acct.displayname.note': 'This is the name shown on your profile and filled in automatically on the contact form.',
            'acct.displayname.ph': 'Your name',
            'acct.save.name': 'Save name',
            'acct.name.required': 'Please enter your name.',
            'acct.name.updated': 'Name updated.',
            'acct.prefs.heading': 'Preferences',
            'acct.prefs.note': 'These options are saved in this browser only.',
            'acct.pref.stay.title': 'Stay signed in on this device',
            'acct.pref.stay.desc': 'If turned off, you are signed out when you close this browser tab.',
            'acct.pref.prefill.title': 'Auto-fill the contact form',
            'acct.pref.prefill.desc': 'Use your account name and email when you send a message.',
            'acct.pref.motion.title': 'Reduce background motion',
            'acct.pref.motion.desc': 'Pause the animated glow and floating background effects across the site.',
            'acct.pref.lang.title': 'Language',
            'acct.pref.lang.desc': 'Choose the language used across the site.',
            'acct.pw.heading': 'Change password',
            'acct.pw.note': 'Use at least 8 characters. Changing your password signs out all your other devices.',
            'acct.pw.current': 'Current password',
            'acct.pw.current.ph': 'Your current password',
            'acct.pw.new': 'New password',
            'acct.pw.choose.new': 'Choose a new password',
            'acct.pw.confirm': 'Confirm new password',
            'acct.pw.typeagain': 'Type it again',
            'acct.pw.update': 'Update password',
            'acct.pw.mismatch': 'New passwords do not match.',
            'acct.pw.updated': 'Password updated. Other devices have been signed out.',
            'acct.pw.match': 'New passwords match',
            'acct.pw.show': 'Show password',
            'acct.pw.hide': 'Hide password',
            'acct.pw.sessions.title': 'Active sessions',
            'acct.pw.sessions.note': 'You are signed in on this device until {date}. Signing out other devices keeps this session.',
            'acct.pw.sessions.button': 'Sign out other devices',
            'acct.pw.sessions.done': 'Other devices have been signed out.',
            'acct.danger.heading': 'Delete account',
            'acct.danger.note': 'This cannot be undone. Please make sure you understand what happens:',
            'acct.danger.removed.title': 'Removed:',
            'acct.danger.removed.text': 'your profile, sign-in details and every active session on all devices.',
            'acct.danger.kept.title': 'Kept:',
            'acct.danger.kept.text': 'messages you sent earlier and anonymous download counts.',
            'acct.danger.confirm': 'Confirm with your password',
            'acct.danger.button': 'Delete my account',
            'acct.danger.dialog': 'Delete your account permanently? This cannot be undone.',
            'acct.member.since': 'Member since {date}',
            'acct.wait': 'Please wait…',
            'acct.deleting': 'Deleting…',
            'acct.err.generic': 'Something went wrong. Please try again.',
            'acct.err.network': 'Could not reach the server. Check your connection and try again.'
        },

        zh: {
            'lang.label': '语言',
            'nav.home': '首页',
            'nav.software': '软件',
            'nav.contact': '联系',
            'nav.account': '账号',
            'nav.signin': '登录',
            'common.get': '获取',
            'common.back': '返回软件列表',

            'title.index': 'MQA MacLite · 轻量级 Mac 软件',
            'index.hero.title': '欢迎来到 MQA·MacLite',
            'index.hero.subtitle': '为 macOS 打造的轻量、高效软件合集。',
            'index.hero.scroll': '向下滚动，看看我的故事 ↓',
            'index.about.title': '我为什么创建 MQA MacLite？',
            'index.story1.title': '🧑‍💻 起点',
            'index.story1.text': '14 岁那年，我成为了一名 Mac 用户（现在我也 14 岁！）。我试过很多软件，也在 GitHub 上逛了很久，发现很多软件又重又没用。',
            'index.story2.title': '🛠️ 解决方法',
            'index.story2.text': '于是我决定自己动手。我建了这个网站，为像你一样的用户开发和寻找轻量、实用的软件。',
            'index.story3.title': '🎯 目标',
            'index.story3.text': 'MQA MacLite 希望提供极简、高效、不折腾的体验。如果你也喜欢轻量工具，欢迎试试我的项目并告诉我你的想法！',
            'index.cta': '浏览软件',

            'title.software': '软件 · MQA MacLite',
            'sw.title': '软件',
            'sw.subtitle': '为 macOS 精心打造的轻量工具。',
            'sw.banner.tag': '精选',
            'sw.banner.title': '让生活更有趣一点。',
            'sw.banner.text': '发现独立开发者打造的极致轻量 Mac 工具。',
            'sw.slide2.tag': '应用聚焦',
            'sw.slide2.title': 'IYM Autoclicker',
            'sw.slide2.text': '几秒钟搞定重复的点击和输入 —— 小巧、快速，专为 macOS 打造。',
            'sw.slide2.cta': '查看应用',
            'sw.slide3.tag': '即将推出',
            'sw.slide3.title': '这里可以是你的应用。',
            'sw.slide3.text': '正在为 macOS 打造轻量工具？欢迎提交到 MQA MacLite。',
            'sw.slide3.cta': '联系我',
            'sw.popular.tag': '热门',
            'sw.popular.title': '排行榜',
            'sw.popular.text': '看看大家都在下载什么 —— 按真实下载量排名。',
            'sw.popular.cta': '查看排行榜',
            'title.popular': '热门 · MQA MacLite',
            'popular.tag': '热门',
            'popular.title': '排行榜',
            'popular.text': 'MQA MacLite 上被下载最多的软件，按真实下载量排名。',
            'popular.list.title': '下载排行',
            'popular.count.one': '共 1 款软件上榜',
            'popular.count.many': '共 {n} 款软件上榜',
            'popular.download.one': '次下载',
            'popular.download.many': '次下载',
            'popular.empty': '还没有可以上榜的软件。',
            'popular.loading': '加载中…',
            'popular.back': '← 返回全部软件',
            'sw.all': '全部软件',
            'sw.count.one': '1 款软件可用',
            'sw.count.many': '{n} 款软件可用',
            'sw.more.before': '更多工具正在路上 —— ',
            'sw.more.link': '有想法？提交你的软件 →',
            'sw.note.title': '用 ❤️ 为 macOS 打造',
            'sw.note.text': '我是一名 14 岁的开发者，热爱打造极简、高效的工具。这里的每一款软件，都是为了让你的 Mac 体验更好一点。',

            'title.app': '软件 · MQA MacLite',
            'app.loading': '加载中…',
            'app.notfound.title': '找不到这个软件',
            'app.notfound.noslug': '没有指定软件。',
            'app.notfound.removed': '这个软件可能已被移除，或者还没有发布。',
            'app.error.title': '无法加载这个软件',
            'app.error.text': '请稍后再试。',
            'spec.version': '版本',
            'spec.size': '大小',
            'spec.requires': '系统要求',
            'spec.category': '分类',

            'title.contact': '联系 · MQA MacLite',
            'contact.eyebrow': '联系',
            'contact.title': '联系我',
            'contact.subtitle': '有问题、反馈或项目想法？选一个你方便的方式 —— 每一条消息我都会亲自看。',
            'contact.email': '邮箱',
            'contact.iys.title': 'IYS 合作',
            'contact.iys.desc': '官方分发合作伙伴',
            'contact.copy': '复制',
            'contact.copied': '已复制',
            'form.title': '发送消息',
            'form.name': '名字',
            'form.name.ph': '你的名字',
            'form.email': '邮箱',
            'form.email.ph': 'you@example.com',
            'form.subject': '主题',
            'form.optional': '选填',
            'form.subject.ph': '问题反馈、功能建议、合作…',
            'form.message': '消息内容',
            'form.message.ph': '说说遇到了什么问题，或者你希望有什么功能…',
            'form.send': '发送消息',
            'form.sending': '发送中…',
            'form.mail.opening': '正在打开你的邮件应用…',
            'form.mail.subject': '你好，MQA MacLite',
            'form.success': '谢谢！消息已发送，我通常会在 1–2 天内回复。',
            'form.error.generic': '出了点问题，请再试一次。',
            'help.title': '我能帮你做什么？',
            'help.p1': '发现了 bug，或者有让软件更好用的想法？给我发消息，说说发生了什么或者你希望有什么 —— 每一条我都会亲自看。',
            'help.p2': '想和 IYS 合作，或者想把你的软件放到 MQA MacLite 上，也可以发到同一个邮箱。反馈 bug 时附上你的 macOS 版本和截图，我能更快定位问题。我通常会在 1–2 天内回复。',

            'title.account': '账号 · MQA MacLite',
            'acct.eyebrow': '账号',
            'acct.welcome.title': '欢迎回来。',
            'acct.welcome.subtitle': '登录你的 MQA MacLite 账号。',
            'acct.register.title': '创建你的账号。',
            'acct.register.subtitle': '加入 MQA MacLite —— 只需几秒钟。',
            'acct.tab.login': '登录',
            'acct.tab.register': '注册账号',
            'acct.email': '邮箱',
            'acct.password': '密码',
            'acct.password.ph': '你的密码',
            'acct.name': '名字',
            'acct.name.ph': '我该怎么称呼你？',
            'acct.password.hint': '至少 8 个字符',
            'acct.choose.password': '设置一个密码',
            'acct.notavailable': '账号功能暂时不可用，请稍后再试。',
            'acct.deleted': '你的账号已删除。',
            'acct.browse': '浏览软件',
            'acct.signout': '退出登录',
            'acct.nav.profile': '资料',
            'acct.nav.preferences': '偏好设置',
            'acct.nav.password': '密码',
            'acct.nav.danger': '危险区',
            'acct.profile.heading': '资料',
            'acct.profile.note': '你的账号信息，以及在 MQA MacLite 上显示的名字。',
            'acct.info.email': '邮箱',
            'acct.info.joined': '注册时间',
            'acct.info.id': '账号 ID',
            'acct.info.session': '本次登录有效期至',
            'acct.displayname': '显示名称',
            'acct.displayname.note': '这是显示在你的资料上、并会自动填入联系表单的名字。',
            'acct.displayname.ph': '你的名字',
            'acct.save.name': '保存名字',
            'acct.name.required': '请输入名字。',
            'acct.name.updated': '名字已更新。',
            'acct.prefs.heading': '偏好设置',
            'acct.prefs.note': '这些选项只保存在当前浏览器里。',
            'acct.pref.stay.title': '在此设备上保持登录',
            'acct.pref.stay.desc': '关闭后，关掉这个浏览器标签页就会退出登录。',
            'acct.pref.prefill.title': '自动填充联系表单',
            'acct.pref.prefill.desc': '发送消息时自动填入你的账号名字和邮箱。',
            'acct.pref.motion.title': '减少背景动画',
            'acct.pref.motion.desc': '暂停全站的光晕漂浮动画和背景动效。',
            'acct.pref.lang.title': '语言',
            'acct.pref.lang.desc': '选择网站显示的语言。',
            'acct.pw.heading': '修改密码',
            'acct.pw.note': '至少 8 个字符。修改密码后，其他设备会被登出。',
            'acct.pw.current': '当前密码',
            'acct.pw.current.ph': '当前密码',
            'acct.pw.new': '新密码',
            'acct.pw.choose.new': '设置新密码',
            'acct.pw.confirm': '确认新密码',
            'acct.pw.typeagain': '再输入一次',
            'acct.pw.update': '更新密码',
            'acct.pw.mismatch': '两次输入的新密码不一致。',
            'acct.pw.updated': '密码已更新，其他设备已被登出。',
            'acct.pw.match': '两次输入的新密码一致',
            'acct.pw.show': '显示密码',
            'acct.pw.hide': '隐藏密码',
            'acct.pw.sessions.title': '登录设备',
            'acct.pw.sessions.note': '当前设备已登录，有效期至 {date}。退出其他设备不会影响当前登录。',
            'acct.pw.sessions.button': '退出其他设备',
            'acct.pw.sessions.done': '其他设备已退出登录。',
            'acct.danger.heading': '删除账号',
            'acct.danger.note': '此操作无法撤销，请确认你了解会发生什么：',
            'acct.danger.removed.title': '会删除：',
            'acct.danger.removed.text': '你的资料、登录信息和所有设备上的登录会话。',
            'acct.danger.kept.title': '会保留：',
            'acct.danger.kept.text': '你之前发过的消息和匿名的下载统计。',
            'acct.danger.confirm': '输入密码确认',
            'acct.danger.button': '删除我的账号',
            'acct.danger.dialog': '确定永久删除你的账号吗？此操作无法撤销。',
            'acct.member.since': '注册于 {date}',
            'acct.wait': '请稍候…',
            'acct.deleting': '删除中…',
            'acct.err.generic': '出了点问题，请再试一次。',
            'acct.err.network': '连不上服务器，请检查网络后再试。'
        }
    };

    // 增长功能（评论、更新日志、找回密码、邮箱验证、GitHub、订阅、搜索、访问统计）
    Object.assign(DICT.en, {
        'spec.updated': 'Updated',
        'app.whatsnew': "What's New",
        'app.reviews.title': 'Ratings & Reviews',
        'app.reviews.empty': 'No reviews yet. Be the first to review!',
        'app.reviews.write': 'Write a review',
        'app.reviews.edit': 'Edit your review',
        'app.reviews.signin': 'Sign in to rate and review this app.',
        'app.reviews.signinbtn': 'Sign in',
        'app.reviews.rating': 'Your rating',
        'app.reviews.rating.required': 'Please choose a rating from 1 to 5 stars.',
        'app.reviews.starname': 'Rate {n} out of 5',
        'app.reviews.comment': 'Your review',
        'app.reviews.comment.ph': 'What do you like or dislike? (optional)',
        'app.reviews.submit': 'Post review',
        'app.reviews.update': 'Update review',
        'app.reviews.delete': 'Delete',
        'app.reviews.deleted': 'Your review has been deleted.',
        'app.reviews.saved': 'Thanks for your review!',
        'app.reviews.one': '1 review',
        'app.reviews.many': '{n} reviews',
        'app.reviews.you': 'You',
        'app.reviews.confirm.delete': 'Delete your review?',

        'acct.forgot.link': 'Forgot password?',
        'acct.forgot.title': 'Reset your password.',
        'acct.forgot.subtitle': "Enter your account email and we'll send you a reset link.",
        'acct.forgot.submit': 'Send reset link',
        'acct.forgot.sent': 'If that email has an account, a reset link is on its way. Check your inbox.',
        'acct.forgot.back': '← Back to sign in',
        'acct.reset.title': 'Choose a new password.',
        'acct.reset.subtitle': 'Enter a new password for your account. All devices will be signed out.',
        'acct.reset.submit': 'Save new password',
        'acct.reset.done': 'Password updated. You can sign in with your new password now.',
        'acct.reset.invalid': 'This link is invalid or has expired.',
        'acct.verify.verified': 'Email verified!',
        'acct.verify.failed': 'This verification link is invalid or has expired.',
        'acct.verify.send': 'Verify email',
        'acct.verify.resend': 'Resend verification email',
        'acct.verify.sent': 'Verification email sent. Please check your inbox.',
        'acct.info.status': 'Email status',
        'acct.verified': 'Verified',
        'acct.unverified': 'Not verified',
        'acct.github.button': 'Continue with GitHub',
        'acct.or': 'or',
        'acct.github.error.state': 'GitHub sign-in was cancelled or expired. Please try again.',
        'acct.github.error.token': 'GitHub did not return an authorization. Please try again.',
        'acct.github.error.email': 'Your GitHub account has no verified email address.',
        'acct.github.error.generic': 'GitHub sign-in is not available right now.',

        'sw.search.ph': 'Search apps',
        'sw.search.empty': 'No apps match your search.',
        'sw.filter.all': 'All',
        'sw.count.filtered': '{shown} of {total} apps',
        'sw.sub.title': 'Get new app announcements',
        'sw.sub.text': 'Leave your email and hear first when a new tool ships. No spam.',
        'sw.sub.ph': 'you@example.com',
        'sw.sub.button': 'Notify me',
        'sw.sub.done': "You're on the list. Thanks!",
        'sw.sub.already': "You're already subscribed.",
        'sw.sub.error': 'Please enter a valid email address.',

        'popular.period.all': 'All time',
        'popular.period.week': 'This week',
        'popular.period.label': 'Ranking period',

        'index.stats.apps': 'Apps',
        'index.stats.downloads': 'Downloads',
        'index.stats.users': 'Members'
    });

    Object.assign(DICT.zh, {
        'spec.updated': '更新日期',
        'app.whatsnew': '更新日志',
        'app.reviews.title': '评分与评价',
        'app.reviews.empty': '还没有评价，来写第一条吧！',
        'app.reviews.write': '写评价',
        'app.reviews.edit': '修改你的评价',
        'app.reviews.signin': '登录后即可评分和评价这个软件。',
        'app.reviews.signinbtn': '去登录',
        'app.reviews.rating': '你的评分',
        'app.reviews.rating.required': '请先选择 1 到 5 星评分。',
        'app.reviews.starname': '打 {n} 星',
        'app.reviews.comment': '你的评价',
        'app.reviews.comment.ph': '说说好用或不好用的地方（选填）',
        'app.reviews.submit': '发布评价',
        'app.reviews.update': '更新评价',
        'app.reviews.delete': '删除',
        'app.reviews.deleted': '评价已删除。',
        'app.reviews.saved': '感谢你的评价！',
        'app.reviews.one': '1 条评价',
        'app.reviews.many': '{n} 条评价',
        'app.reviews.you': '你',
        'app.reviews.confirm.delete': '确定删除你的评价吗？',

        'acct.forgot.link': '忘记密码？',
        'acct.forgot.title': '重置密码。',
        'acct.forgot.subtitle': '输入你的账号邮箱，我们会发送一封重置密码的邮件。',
        'acct.forgot.submit': '发送重置邮件',
        'acct.forgot.sent': '如果这个邮箱已注册，重置邮件已经发出，请查收收件箱。',
        'acct.forgot.back': '← 返回登录',
        'acct.reset.title': '设置新密码。',
        'acct.reset.subtitle': '为你的账号设置新密码，所有设备都会被登出。',
        'acct.reset.submit': '保存新密码',
        'acct.reset.done': '密码已更新，现在可以用新密码登录了。',
        'acct.reset.invalid': '链接无效或已过期。',
        'acct.verify.verified': '邮箱验证成功！',
        'acct.verify.failed': '验证链接无效或已过期。',
        'acct.verify.send': '验证邮箱',
        'acct.verify.resend': '重新发送验证邮件',
        'acct.verify.sent': '验证邮件已发送，请查收。',
        'acct.info.status': '邮箱状态',
        'acct.verified': '已验证',
        'acct.unverified': '未验证',
        'acct.github.button': '使用 GitHub 登录',
        'acct.or': '或',
        'acct.github.error.state': 'GitHub 登录被取消或已过期，请重试。',
        'acct.github.error.token': 'GitHub 没有返回授权，请重试。',
        'acct.github.error.email': '你的 GitHub 账号没有已验证的邮箱。',
        'acct.github.error.generic': 'GitHub 登录暂时不可用。',

        'sw.search.ph': '搜索软件',
        'sw.search.empty': '没有找到匹配的软件。',
        'sw.filter.all': '全部',
        'sw.count.filtered': '显示 {shown} / {total} 款',
        'sw.sub.title': '新软件发布通知',
        'sw.sub.text': '留下邮箱，有新软件发布时第一时间通知你，不发垃圾邮件。',
        'sw.sub.ph': 'you@example.com',
        'sw.sub.button': '订阅通知',
        'sw.sub.done': '订阅成功，谢谢！',
        'sw.sub.already': '你已经订阅过了。',
        'sw.sub.error': '请输入有效的邮箱地址。',

        'popular.period.all': '总榜',
        'popular.period.week': '本周',
        'popular.period.label': '排行周期',

        'index.stats.apps': '软件',
        'index.stats.downloads': '累计下载',
        'index.stats.users': '注册用户'
    });

    // 后端返回的常见错误码 → 中文提示
    const ERROR_ZH = {
        invalid_credentials: '邮箱或密码不正确',
        too_many_attempts: '尝试次数太多，请稍后再试。',
        email_taken: '这个邮箱已经注册过了',
        email_invalid: '请输入有效的邮箱地址',
        name_required: '请输入名字',
        password_too_short: '密码至少需要 8 个字符',
        password_too_long: '密码太长了',
        credentials_required: '请输入邮箱和密码',
        auth_required: '请先登录',
        invalid_token: '登录状态已失效，请重新登录',
        rate_limited: '操作太频繁，请稍后再试。',
        message_too_short: '消息内容太短了',
        origin_not_allowed: '当前网站无法调用此接口',
        app_not_found: '找不到这个软件',
        email_not_configured: '邮件服务还没有配置，请直接通过联系页发邮件给站长。',
        github_not_configured: 'GitHub 登录还没有配置。',
        already_verified: '邮箱已经验证过了。',
        rating_invalid: '请先选择 1 到 5 星评分。'
    };

    function getLang() {
        // 默认英文；只有在 账号 → 偏好设置 里手动选过语言才会改变
        try {
            const saved = localStorage.getItem(LANG_KEY);
            if (LANGS.indexOf(saved) !== -1) return saved;
        } catch (e) {}
        return 'en';
    }

    let lang = getLang();

    function t(key, vars) {
        const table = DICT[lang] || DICT.en;
        let text = Object.prototype.hasOwnProperty.call(table, key) ? table[key] : DICT.en[key];
        if (text === undefined) text = key;
        if (vars) {
            Object.keys(vars).forEach(function (name) {
                text = text.replace(new RegExp('\\{' + name + '\\}', 'g'), String(vars[name]));
            });
        }
        return text;
    }

    function applyI18n(root) {
        root = root || document;
        root.querySelectorAll('[data-i18n]').forEach(function (el) {
            el.textContent = t(el.getAttribute('data-i18n'));
        });
        root.querySelectorAll('[data-i18n-placeholder]').forEach(function (el) {
            el.setAttribute('placeholder', t(el.getAttribute('data-i18n-placeholder')));
        });
        root.querySelectorAll('[data-i18n-aria-label]').forEach(function (el) {
            el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria-label')));
        });
        document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
        document.querySelectorAll('.lang-switch button').forEach(function (btn) {
            const active = btn.getAttribute('data-lang') === lang;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
    }

    function setLang(next) {
        if (LANGS.indexOf(next) === -1 || next === lang) return;
        lang = next;
        try { localStorage.setItem(LANG_KEY, next); } catch (e) {}
        // 重新加载页面，让静态文字和 JS 渲染的内容都换成新语言
        window.location.reload();
    }

    /** 后端错误 → 当前语言的可读提示 */
    function errorMessage(error) {
        if (!error) return t('acct.err.generic');
        if (error.status === 0) return t('acct.err.network');
        if (lang === 'zh' && error.code && ERROR_ZH[error.code]) return ERROR_ZH[error.code];
        return error.message || t('acct.err.generic');
    }

    function locale() {
        return lang === 'zh' ? 'zh-CN' : 'en-US';
    }

    MQA.lang = getLang;
    MQA.t = t;
    MQA.locale = locale;
    MQA.applyI18n = applyI18n;
    MQA.setLang = setLang;
    MQA.errorMessage = errorMessage;

    // 绑定语言切换按钮
    document.querySelectorAll('.lang-switch button').forEach(function (btn) {
        btn.addEventListener('click', function () {
            setLang(btn.getAttribute('data-lang'));
        });
    });

    // 导航栏右侧的账号入口
    function renderAccountEntry() {
        const entry = document.getElementById('account-entry');
        if (!entry) return;
        const label = document.getElementById('account-entry-label');
        const avatar = document.getElementById('account-entry-avatar');
        const user = MQA.currentUser ? MQA.currentUser() : null;
        if (user) {
            const initial = String(user.name || user.email || '?').trim().charAt(0).toUpperCase() || '?';
            if (avatar) {
                avatar.textContent = initial;
                avatar.classList.add('is-user');
            }
            if (label) label.textContent = user.name || t('nav.account');
            entry.classList.add('is-user');
            entry.setAttribute('title', user.email || '');
        } else {
            if (label) label.textContent = t('nav.signin');
            entry.setAttribute('title', '');
        }
        entry.setAttribute('aria-label', user ? t('nav.account') + ': ' + (user.name || '') : t('nav.signin'));
    }

    applyI18n();
    renderAccountEntry();
})();
