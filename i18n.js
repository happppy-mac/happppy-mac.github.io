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
            'nav.submit': 'Submit',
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
            'sw.slide3.cta': 'Submit app',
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
            'nav.submit': '提交软件',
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
            'sw.slide3.cta': '提交软件',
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
        'app.reviews.more': 'Load more reviews',
        'legal.eyebrow': 'LEGAL',
        'legal.updated': 'Last updated: December 29, 2026',
        'legal.privacy': 'Privacy Policy',
        'legal.terms': 'Terms of Service',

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
        'app.reviews.more': '加载更多评价',
        'legal.eyebrow': '法律条款',
        'legal.updated': '最后更新：2026 年 12 月 29 日',
        'legal.privacy': '隐私政策',
        'legal.terms': '服务条款',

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

    Object.assign(DICT.en, {
        'privacy.title': 'Privacy Policy',
        'privacy.intro': 'MQA MacLite is a small static website and app showcase. This page explains what data is collected when you use it, why, and how you can remove it.',
        'privacy.s1.h': 'What we collect',
        'privacy.s1.p': 'Account: if you create an account we store your name, email address and a hashed password (PBKDF2 with a random salt). You can optionally sign in with GitHub, in which case we receive your GitHub name and verified email address. Content: messages you send through the contact form, reviews you post (rating and text) and the email address you use to subscribe to app announcements.',
        'privacy.s2.h': 'Automatically collected',
        'privacy.s2.p': 'Download counts per app, page view counts, and coarse traffic sources (direct, search, social, GitHub, other). For rate limiting and daily unique visitor counts we derive salted SHA-256 hashes of your IP address and browser user agent — raw IP addresses are never stored.',
        'privacy.s3.h': 'Cookies and local storage',
        'privacy.s3.p': 'We do not use cookies or third-party analytics. Your language choice, preferences and sign-in session are kept in your browser local storage (or session storage when you turn off “Stay signed in”) and never sent anywhere else.',
        'privacy.s4.h': 'Third-party services',
        'privacy.s4.p': 'The site and API are hosted on GitHub Pages and Cloudflare (Workers, D1). Optional emails are delivered through Resend, and optional sign-in uses GitHub OAuth. These providers process data on our behalf under their own privacy policies.',
        'privacy.s5.h': 'Your rights',
        'privacy.s5.p': 'You can change your name, password and preferences at any time in Account settings. Deleting your account in Settings → Danger zone removes your profile, sign-in details and all active sessions. Messages, reviews and anonymous statistics may remain unless you ask us to remove them.',
        'privacy.s6.h': 'Contact',
        'privacy.s6.p': 'Questions about your data? Email maxtt.q@icloud.com or use the contact page.',

        'terms.title': 'Terms of Service',
        'terms.intro': 'By using MQA MacLite you agree to these simple terms.',
        'terms.s1.h': 'The software',
        'terms.s1.p': 'Apps offered here are provided free of charge, as-is, without warranty of any kind. You are responsible for how you use them — for example, only use automation tools where such use is allowed.',
        'terms.s2.h': 'Your account',
        'terms.s2.p': 'Keep your password safe and do not abuse the service (spam, automated attacks, harmful content). We may remove accounts or content that break these rules.',
        'terms.s3.h': 'Reviews and messages',
        'terms.s3.p': 'You keep ownership of what you post, but grant us permission to display reviews on the site. Do not post other people’s personal information or unlawful content.',
        'terms.s4.h': 'Changes',
        'terms.s4.p': 'Features and these terms may change as the site grows. Significant changes will be noted on this page.',
        'terms.s5.h': 'Contact',
        'terms.s5.p': 'Questions? Email maxtt.q@icloud.com.'
    });

    Object.assign(DICT.zh, {
        'privacy.title': '隐私政策',
        'privacy.intro': 'MQA MacLite 是一个小型的静态网站和软件展示页。本页说明你在使用本站时我们收集哪些数据、为什么收集，以及如何删除它们。',
        'privacy.s1.h': '我们收集的信息',
        'privacy.s1.p': '账号：注册时我们会保存你的名字、邮箱地址和经过哈希处理的密码（PBKDF2 + 随机盐）。你也可以选择用 GitHub 登录，此时我们会收到你的 GitHub 名字和已验证的邮箱。内容：你通过联系表单发送的留言、发表的评价（星级和文字），以及订阅新软件通知时填写的邮箱。',
        'privacy.s2.h': '自动收集的信息',
        'privacy.s2.p': '每个软件的下载次数、页面浏览次数，以及粗粒度的访问来源（直接访问、搜索引擎、社交媒体、GitHub、其他网站）。为了限流和统计每日独立访客，我们会用加盐 SHA-256 哈希处理你的 IP 地址和浏览器标识——原始 IP 地址不会被保存。',
        'privacy.s3.h': 'Cookie 与本地存储',
        'privacy.s3.p': '本站不使用 Cookie，也不接入第三方统计。你的语言选择、偏好设置和登录状态只保存在浏览器的本地存储（关闭「保持登录」时存在会话存储）中，不会发送到其它地方。',
        'privacy.s4.h': '第三方服务',
        'privacy.s4.p': '网站和接口托管在 GitHub Pages 与 Cloudflare（Workers、D1）上；可选的邮件通过 Resend 发送，可选的登录使用 GitHub OAuth。这些服务商按其各自的隐私政策代表我们处理数据。',
        'privacy.s5.h': '你的权利',
        'privacy.s5.p': '你可以随时在「账号设置」里修改名字、密码和偏好。在设置 → 危险区删除账号会移除你的资料、登录信息和所有登录会话；留言、评价和匿名统计数据可能仍会保留，除非你联系我们删除。',
        'privacy.s6.h': '联系我们',
        'privacy.s6.p': '对数据有疑问？发邮件到 maxtt.q@icloud.com，或通过联系页告诉我们。',

        'terms.title': '服务条款',
        'terms.intro': '使用 MQA MacLite 即表示你同意以下简单条款。',
        'terms.s1.h': '关于软件',
        'terms.s1.p': '本站提供的软件均免费、按现状提供，不附带任何形式的担保。你需要对自己的使用方式负责——例如只在允许的场景下使用自动化工具。',
        'terms.s2.h': '关于账号',
        'terms.s2.p': '请妥善保管密码，不要滥用本站服务（垃圾信息、自动化攻击、违法或有害内容）。我们可能会移除违反这些规则的账号或内容。',
        'terms.s3.h': '评价与留言',
        'terms.s3.p': '你发布的内容归你所有，但你授权我们在网站上展示你的评价。请不要发布他人的个人信息或违法内容。',
        'terms.s4.h': '条款变更',
        'terms.s4.p': '随着网站发展，功能和本条款可能会更新，重要变更会注明在本页。',
        'terms.s5.h': '联系我们',
        'terms.s5.p': '有疑问？发邮件到 maxtt.q@icloud.com。'
    });

    Object.assign(DICT.en, {
        'title.submit': 'Submit · MQA MacLite',
        'submit.eyebrow': 'SUBMIT',
        'submit.heading': 'Submit your app.',
        'submit.auth.title': 'Sign in to submit your app.',
        'submit.auth.text': 'Use your MQA MacLite account to submit an app and track its review status.',
        'submit.auth.signin': 'Sign in',
        'submit.auth.register': 'Create account',
        'submit.step1.t': 'Fill in the details',
        'submit.step1.d': 'Name, description, icon, screenshots and a package or download link.',
        'submit.step2.t': 'AI pre-review',
        'submit.step2.d': 'AI checks that your app is lightweight and genuinely useful — if so, it goes live in seconds.',
        'submit.principle': "We only showcase lightweight, genuinely useful tools — small, fast and focused. Heavy or bloated apps won't be approved.",
        'submit.step3.t': 'Go live',
        'submit.step3.d': 'Approved apps appear on the site, charts and download stats.',
        'acct.nav.submit': 'Submit app',
        'acct.sub.heading': 'Submit an app',
        'acct.sub.note': 'Upload your macOS app and our AI assistant reviews it first. Approved apps appear on the site automatically.',
        'acct.sub.name': 'App name',
        'acct.sub.name.ph': 'e.g. Focus Notes',
        'acct.sub.tagline': 'Tagline',
        'acct.sub.tagline.ph': 'What does it do? Keep it short.',
        'acct.sub.category': 'Category',
        'acct.cat.Productivity': 'Productivity',
        'acct.cat.Utilities': 'Utilities',
        'acct.cat.Developer': 'Developer',
        'acct.cat.Design': 'Design',
        'acct.cat.Media': 'Media',
        'acct.cat.Menu Bar': 'Menu Bar',
        'acct.cat.Games': 'Games',
        'acct.cat.Other': 'Other',
        'acct.sub.version': 'Version',
        'acct.sub.version.ph': '1.0.0',
        'acct.sub.minmacos': 'Minimum macOS',
        'acct.sub.minmacos.ph': 'macOS 13+',
        'acct.sub.description': 'Description',
        'acct.sub.description.ph': 'What makes it useful? Markdown is supported (at least 20 characters).',
        'acct.sub.icon': 'Icon',
        'acct.sub.icon.hint': 'PNG, JPEG or WebP · up to 2 MB',
        'acct.sub.icon.drop': 'Drop the icon here or click to choose',
        'acct.sub.screenshots': 'Screenshots',
        'acct.sub.shots.hint': 'Up to 5 images · 4 MB each',
        'acct.sub.shots.drop': 'Drop screenshots here or click to choose',
        'acct.sub.package': 'App package',
        'acct.sub.package.hint': 'ZIP, DMG or PKG · up to 24 MB upload · or use a GitHub Releases link below (up to 1 GB)',
        'acct.sub.package.drop': 'Drop the package here or click to choose',
        'acct.sub.download': 'Or a GitHub Releases download link',
        'acct.sub.optional': 'optional',
        'acct.sub.download.ph': 'https://github.com/…/releases/download/…',
        'acct.sub.keep.files': 'Leave a file empty to keep the current one when updating.',
        'acct.sub.submit': 'Submit for review',
        'acct.sub.update': 'Update & resubmit',
        'acct.sub.cancel': 'Cancel edit',
        'acct.sub.sending': 'Uploading…',
        'acct.sub.required.files': 'Please upload a package or paste a download link.',
        'acct.sub.url.https': 'Download link must start with https://',
        'acct.sub.url.host': 'Download links must be GitHub Releases links (github.com).',
        'acct.sub.link.hint': 'Packages over 24 MB (up to 1 GB): upload to GitHub Releases and paste the direct link here.',
        'acct.sub.submitted': 'Submitted! AI is reviewing it now.',
        'acct.sub.updated': 'Updated and sent back for review.',
        'acct.sub.icon.big': 'Icon must be 2 MB or smaller.',
        'acct.sub.shot.big': 'Each screenshot must be 4 MB or smaller.',
        'acct.sub.too.many.shots': 'You can upload up to 5 screenshots.',
        'acct.sub.pkg.big': 'Package must be 24 MB or smaller.',
        'acct.sub.pkg.type': 'Package must be a .zip, .dmg or .pkg file.',
        'acct.sub.img.type': 'Images must be PNG, JPEG or WebP.',
        'acct.sub.mine.title': 'My submissions',
        'acct.sub.mine.empty': "You haven't submitted any apps yet.",
        'acct.sub.mine.loading': 'Loading…',
        'acct.sub.status.pending': 'In review',
        'acct.sub.status.approved': 'Published',
        'acct.sub.status.rejected': 'Needs changes',
        'acct.sub.date': 'Submitted {date}',
        'acct.sub.ai.label': 'AI pre-review',
        'acct.sub.ai.approve': 'Approve',
        'acct.sub.ai.review': 'Manual review',
        'acct.sub.ai.reject': 'Reject',
        'acct.sub.note.label': 'Reviewer note',
        'acct.sub.edit': 'Edit & resubmit',
        'acct.sub.delete': 'Delete',
        'acct.sub.view': 'View page',
        'acct.sub.delete.confirm': 'Delete this submission? This cannot be undone.',
        'acct.sub.editing': 'Editing: {name}',
        'acct.sub.counts': '{pending} pending · {total} total',
        'acct.sub.locked': 'Published apps can only be removed by the site owner.',
        'acct.sub.approved.live': 'Approved by AI — your app is live on the site!'
    });

    Object.assign(DICT.zh, {
        'title.submit': '提交软件 · MQA MacLite',
        'submit.eyebrow': '提交软件',
        'submit.heading': '提交你的软件。',
        'submit.auth.title': '登录后提交你的软件。',
        'submit.auth.text': '使用你的 MQA MacLite 账号提交软件，方便随时查看审核进度和修改内容。',
        'submit.auth.signin': '登录',
        'submit.auth.register': '创建账号',
        'submit.step1.t': '填写软件信息',
        'submit.step1.d': '名称、介绍、图标、截图，以及安装包或下载链接。',
        'submit.step2.t': 'AI 预审',
        'submit.step2.d': 'AI 会先检查软件是否轻量、真正有用，符合就几秒内自动上架。',
        'submit.principle': '我们只收录轻量、真正有用的工具——小、快、专注。臃肿或堆功能的软件不会通过审核。',
        'submit.step3.t': '自动上架',
        'submit.step3.d': '通过的软件会自动出现在软件页、排行榜和下载统计里。',
        'acct.nav.submit': '提交软件',
        'acct.sub.heading': '提交软件',
        'acct.sub.note': '上传你的 macOS 软件，AI 助手会先帮你预审；通过后会自动上架到网站。',
        'acct.sub.name': '软件名称',
        'acct.sub.name.ph': '例如：Focus Notes',
        'acct.sub.tagline': '一句话介绍',
        'acct.sub.tagline.ph': '它是做什么的？简短一点',
        'acct.sub.category': '分类',
        'acct.cat.Productivity': '效率',
        'acct.cat.Utilities': '工具',
        'acct.cat.Developer': '开发者',
        'acct.cat.Design': '设计',
        'acct.cat.Media': '影音',
        'acct.cat.Menu Bar': '菜单栏',
        'acct.cat.Games': '游戏',
        'acct.cat.Other': '其他',
        'acct.sub.version': '版本号',
        'acct.sub.version.ph': '1.0.0',
        'acct.sub.minmacos': '最低 macOS 版本',
        'acct.sub.minmacos.ph': 'macOS 13+',
        'acct.sub.description': '软件介绍',
        'acct.sub.description.ph': '介绍这个软件的功能和亮点，支持 Markdown（至少 20 个字）。',
        'acct.sub.icon': '图标',
        'acct.sub.icon.hint': 'PNG / JPEG / WebP 图片，不超过 2 MB',
        'acct.sub.icon.drop': '把图标拖到这里，或点击选择',
        'acct.sub.screenshots': '截图',
        'acct.sub.shots.hint': '最多 5 张，每张不超过 4 MB',
        'acct.sub.shots.drop': '把截图拖到这里，或点击选择',
        'acct.sub.package': '安装包',
        'acct.sub.package.hint': '支持 ZIP / DMG / PKG，直接上传不超过 24 MB · 更大的请用下方 GitHub Releases 链接（最大 1 GB）',
        'acct.sub.package.drop': '把安装包拖到这里，或点击选择',
        'acct.sub.download': '或者填写 GitHub Releases 下载链接',
        'acct.sub.optional': '可选',
        'acct.sub.download.ph': 'https://github.com/…/releases/download/…',
        'acct.sub.keep.files': '更新时留空的文件会保留原来那一份。',
        'acct.sub.submit': '提交审核',
        'acct.sub.update': '保存并重新提交',
        'acct.sub.cancel': '取消编辑',
        'acct.sub.sending': '上传中…',
        'acct.sub.required.files': '请上传安装包或者填写下载链接。',
        'acct.sub.url.https': '下载链接需要以 https:// 开头',
        'acct.sub.url.host': '下载链接必须是 GitHub Releases 链接（github.com）',
        'acct.sub.link.hint': '超过 24 MB（最大 1 GB）：上传到 GitHub Releases，把直链贴到这里。',
        'acct.sub.submitted': '已提交！AI 正在审核。',
        'acct.sub.updated': '已更新并重新提交审核。',
        'acct.sub.icon.big': '图标不能超过 2 MB。',
        'acct.sub.shot.big': '每张截图不能超过 4 MB。',
        'acct.sub.too.many.shots': '最多上传 5 张截图。',
        'acct.sub.pkg.big': '安装包不能超过 24 MB。',
        'acct.sub.pkg.type': '安装包必须是 .zip、.dmg 或 .pkg 文件。',
        'acct.sub.img.type': '图片需要是 PNG / JPEG / WebP 格式。',
        'acct.sub.mine.title': '我的提交',
        'acct.sub.mine.empty': '你还没有提交过软件。',
        'acct.sub.mine.loading': '加载中…',
        'acct.sub.status.pending': '审核中',
        'acct.sub.status.approved': '已上架',
        'acct.sub.status.rejected': '需修改',
        'acct.sub.date': '提交于 {date}',
        'acct.sub.ai.label': 'AI 预审',
        'acct.sub.ai.approve': '建议通过',
        'acct.sub.ai.review': '待人工复核',
        'acct.sub.ai.reject': '建议拒绝',
        'acct.sub.note.label': '审核备注',
        'acct.sub.edit': '编辑并重新提交',
        'acct.sub.delete': '删除',
        'acct.sub.view': '查看页面',
        'acct.sub.delete.confirm': '确定删除这条提交吗？删除后无法恢复。',
        'acct.sub.editing': '正在编辑：{name}',
        'acct.sub.counts': '{pending} 条待审核 · 共 {total} 条',
        'acct.sub.locked': '已上架的软件需要联系站长才能下架。',
        'acct.sub.approved.live': 'AI 已通过，软件已自动上架！'
    });

    Object.assign(DICT.en, {
        'acct.sub.update.action': 'Update',
        'acct.sub.update.submitted': 'Update submitted for review. The current version stays live meanwhile.',
        'acct.sub.update.updated': 'Update saved and sent back for review.',
        'acct.sub.update.approved.live': 'AI approved the update — the new version is live!',
        'acct.sub.update.status.pending': 'Update in review',
        'acct.sub.update.status.rejected': 'Update needs changes',
        'acct.sub.update.note.label': 'Update note',
        'acct.sub.update.editing.new': 'Updating: {name}',
        'acct.sub.update.editing.edit': 'Editing update: {name}',
        'submit.quota': 'Each account can upload up to 5 times per day — new apps and updates count together.'
    });

    Object.assign(DICT.zh, {
        'acct.sub.update.action': '更新',
        'acct.sub.update.submitted': '更新已提交审核，审核期间当前版本继续正常展示。',
        'acct.sub.update.updated': '更新已保存并重新提交审核。',
        'acct.sub.update.approved.live': 'AI 已通过更新，新版本已上线！',
        'acct.sub.update.status.pending': '更新审核中',
        'acct.sub.update.status.rejected': '更新需修改',
        'acct.sub.update.note.label': '更新审核备注',
        'acct.sub.update.editing.new': '正在更新：{name}',
        'acct.sub.update.editing.edit': '正在编辑更新：{name}',
        'submit.quota': '每个账号每天最多上传 5 次——新软件和更新合计。'
    });

    Object.assign(DICT.en, {
        'submit.form.details': 'App details',
        'submit.form.visuals': 'Icon & screenshots',
        'submit.form.download': 'Download',
        'submit.or': 'or',
        'submit.side.title': 'Submission checklist',
        'submit.side.1': 'Icon and at least one screenshot',
        'submit.side.2': 'Description of at least 20 characters',
        'submit.side.3': 'Package ≤ 24 MB, or a GitHub Releases link up to 1 GB',
        'submit.side.4': 'Name and version inside the package match your info',
        'submit.side.tip': 'Updates keep the current version live while the new one is reviewed.'
    });

    Object.assign(DICT.zh, {
        'submit.form.details': '软件信息',
        'submit.form.visuals': '图标与截图',
        'submit.form.download': '下载方式',
        'submit.or': '或者',
        'submit.side.title': '提交清单',
        'submit.side.1': '图标和至少一张截图',
        'submit.side.2': '至少 20 个字符的软件介绍',
        'submit.side.3': '安装包 ≤ 24 MB，或使用 GitHub Releases 链接（最大 1 GB）',
        'submit.side.4': '包内名称和版本与填写内容一致',
        'submit.side.tip': '发布更新时，当前版本会在审核期间继续在线。'
    });

    Object.assign(DICT.en, {
        'acct.captcha.wait': 'Please complete the human verification first.'
    });

    Object.assign(DICT.zh, {
        'acct.captcha.wait': '请先完成人机验证。'
    });

    Object.assign(DICT.en, {
        'acct.register.sendcode': 'Send verification code',
        'acct.register.code': 'Verification code',
        'acct.register.code.ph': '6-digit code',
        'acct.register.verify': 'Verify & create account',
        'acct.register.resend': 'Resend code',
        'acct.register.back': 'Change email',
        'acct.register.sent': 'We sent a 6-digit code to {email}. Enter it below to finish creating your account.',
        'acct.register.already.sent': 'A code was already sent to {email} recently. Enter it below — you can resend a new one in about a minute.',
        'acct.register.code.invalid': 'Enter the 6-digit code from your email.'
    });

    Object.assign(DICT.zh, {
        'acct.register.sendcode': '发送邮箱验证码',
        'acct.register.code': '邮箱验证码',
        'acct.register.code.ph': '6 位数字验证码',
        'acct.register.verify': '验证并创建账号',
        'acct.register.resend': '重新发送验证码',
        'acct.register.back': '修改邮箱',
        'acct.register.sent': '我们已把 6 位验证码发送到 {email}，在下方输入即可完成注册。',
        'acct.register.already.sent': '验证码刚刚已发送到 {email}，请在下方输入；大约 1 分钟后可以重新发送。',
        'acct.register.code.invalid': '请输入邮箱里的 6 位数字验证码。'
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
        rating_invalid: '请先选择 1 到 5 星评分。',
        tagline_required: '请填写一句话介绍',
        download_required: '请上传安装包或者填写下载链接',
        download_url_invalid: '下载链接格式不正确',
        icon_invalid: '图标需要是 PNG、JPEG 或 WebP 图片',
        icon_too_large: '图标不能超过 2 MB',
        screenshot_invalid: '截图需要是 PNG、JPEG 或 WebP 图片',
        screenshot_too_large: '每张截图不能超过 4 MB',
        too_many_screenshots: '最多上传 5 张截图',
        package_invalid: '安装包必须是 .zip、.dmg 或 .pkg 文件',
        file_too_large: '文件太大了（安装包最大 24 MB）',
        upload_too_large: '上传内容太大了（安装包最大 24 MB）',
        bad_form: '上传格式不正确，请刷新页面再试',
        pending_limit: '你有 5 条提交还在等审核，请等审核完再提交新的',
        submission_not_found: '找不到这条提交',
        approved_locked: '已上架的软件需要联系站长才能下架',
        upload_limit: '今天已经上传 5 次了（新软件和更新合计），明天再来吧。',
        update_pending: '这个软件已经有一条更新在审核中，请等审核结果。',
        not_published: '只有已上架的软件才能发起更新',
        update_locked: '这条更新已经通过审核，不能再修改或删除',
        update_not_found: '找不到这条更新',
        image_rejected: '图片内容不合适（含成人或不当内容），已被拒绝',
        download_host_not_allowed: '下载链接必须是 GitHub Releases 链接（github.com）',
        download_not_a_file: '这个链接是网页，不是直接的文件下载地址，请粘贴直链',
        download_link_unreachable: '打不开这个下载链接，请确认文件存在并且是公开的直链',
        download_too_large: '安装包不能超过 1 GB',
        download_file_type: '下载链接必须直接指向 .zip、.dmg 或 .pkg 文件',
        captcha_required: '请先完成人机验证',
        captcha_invalid: '人机验证失败，请再试一次',
        captcha_unavailable: '验证服务暂时不可用，请稍后再试',
        captcha_not_configured: '人机验证还没配置好，请稍后再试',
        code_invalid: '验证码不正确，请检查后重试',
        code_expired: '验证码已失效，请重新发送',
        code_cooldown: '发送太频繁，请稍等 1 分钟再试',
        code_attempts: '输错次数太多，请重新发送验证码',
        email_send_failed: '验证邮件发送失败，请稍后再试'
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
