// English string table (single language).
// 静态文字用 data-i18n / data-i18n-placeholder / data-i18n-aria-label 标记；JS 动态文字用 MQA.t(key)
(function () {
    'use strict';

    const MQA = window.MQA;
    if (!MQA) return;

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

    Object.assign(DICT.en, {
        'acct.captcha.wait': 'Please complete the human verification first.'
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

    function t(key, vars) {
        let text = Object.prototype.hasOwnProperty.call(DICT.en, key) ? DICT.en[key] : undefined;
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
        document.documentElement.lang = 'en';
    }

    /** Backend error → readable message */
    function errorMessage(error) {
        if (!error) return t('acct.err.generic');
        if (error.status === 0) return t('acct.err.network');
        return error.message || t('acct.err.generic');
    }

    function locale() {
        return 'en-US';
    }

    MQA.lang = function () { return 'en'; };
    MQA.t = t;
    MQA.locale = locale;
    MQA.applyI18n = applyI18n;
    MQA.errorMessage = errorMessage;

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
