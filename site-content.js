// 共用的内容加载与渲染工具（所有页面引入，无需构建工具）
(function () {
    // 后端 API 地址（见 backend/ 目录，部署到 Cloudflare Workers 后填在这里）。
    // 留空表示未启用后端：联系表单会自动改用邮件发送，下载统计直接跳过。
    // 例如：'https://mqa-api.your-subdomain.workers.dev'
    const API_BASE = 'https://mqa-api.mqa-malite.workers.dev';

    function apiUrl(path) {
        return API_BASE.replace(/\/+$/, '') + path;
    }

    function apiEnabled() {
        return !!API_BASE;
    }

    function escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // 支持 **粗体**、*斜体*、`代码`、[链接](https://...)
    function formatInline(text) {
        let s = escapeHtml(text);
        s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
        s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
        s = s.replace(/\*(.+?)\*/g, '<em>$1</em>');
        s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
            '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
        return s;
    }

    // 轻量 Markdown 渲染：标题、段落、无序列表、引用、行内格式
    function renderMarkdown(markdown, options) {
        options = options || {};
        const lines = String(markdown || '').replace(/\r\n?/g, '\n').split('\n');
        const out = [];
        let i = 0;
        let firstParagraph = true;

        while (i < lines.length) {
            const line = lines[i];

            if (!line.trim()) {
                i++;
                continue;
            }

            const heading = line.match(/^(#{1,6})\s+(.*)$/);
            if (heading) {
                const tag = heading[1].length <= 2 ? 'h2' : 'h3';
                out.push('<' + tag + '>' + formatInline(heading[2].trim()) + '</' + tag + '>');
                i++;
                continue;
            }

            if (/^\s*[-*+]\s+/.test(line)) {
                const items = [];
                while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
                    items.push('<li>' + formatInline(lines[i].replace(/^\s*[-*+]\s+/, '').trim()) + '</li>');
                    i++;
                }
                out.push('<ul>' + items.join('') + '</ul>');
                continue;
            }

            if (/^\s*>\s?/.test(line)) {
                const quote = [];
                while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
                    quote.push(formatInline(lines[i].replace(/^\s*>\s?/, '').trim()));
                    i++;
                }
                out.push('<blockquote><p>' + quote.join('<br>') + '</p></blockquote>');
                continue;
            }

            const para = [line.trim()];
            i++;
            while (i < lines.length && lines[i].trim() &&
                   !/^#{1,6}\s+/.test(lines[i]) &&
                   !/^\s*[-*+]\s+/.test(lines[i]) &&
                   !/^\s*>\s?/.test(lines[i])) {
                para.push(lines[i].trim());
                i++;
            }
            const cls = (firstParagraph && options.leadFirstParagraph) ? ' class="lead"' : '';
            out.push('<p' + cls + '>' + formatInline(para.join(' ')) + '</p>');
            firstParagraph = false;
        }

        return out.join('');
    }

    // 把 /uploads/xxx 这类站内绝对路径转成相对路径，
    // 这样部署在 GitHub Pages 的子路径（/仓库名/）下也能正确加载资源
    function resolveUrl(url) {
        if (!url) return '';
        const s = String(url);
        if (s.indexOf('/') === 0 && s.indexOf('//') !== 0) {
            return s.slice(1);
        }
        return s;
    }

    // 用户提交并通过审核的软件（GET /v1/apps/community）；后端不可用时返回空数组
    function loadCommunityApps() {
        if (!apiEnabled()) return Promise.resolve([]);
        return fetch(apiUrl('/v1/apps/community'))
            .then(function (res) {
                if (!res.ok) throw new Error('HTTP ' + res.status);
                return res.json();
            })
            .then(function (data) {
                return Array.isArray(data.apps) ? data.apps : [];
            })
            .catch(function () { return []; });
    }

    // 读取 content/apps.json 并合并社区提交的软件，只返回已发布的软件，并按 sort_order 排序
    function loadApps() {
        const staticApps = fetch('content/apps.json', { cache: 'no-cache' })
            .then(function (res) {
                if (!res.ok) throw new Error('HTTP ' + res.status);
                return res.json();
            })
            .then(function (data) {
                return Array.isArray(data.apps) ? data.apps : [];
            })
            .catch(function () { return []; });
        return Promise.all([staticApps, loadCommunityApps()]).then(function (results) {
            const seen = {};
            return results[0].concat(results[1])
                .filter(function (app) {
                    if (!app || app.published !== true || !app.slug || seen[app.slug]) return false;
                    seen[app.slug] = true;
                    return true;
                })
                .sort(function (a, b) {
                    return (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0);
                });
        });
    }

    // ---------- 后端请求 ----------
    function apiRequest(path, options) {
        options = options || {};
        const headers = {};
        if (options.body !== undefined) headers['content-type'] = 'application/json';
        const auth = getAuth();
        if (options.auth && auth) headers.authorization = 'Bearer ' + auth.token;

        return fetch(apiUrl(path), {
            method: options.method || 'GET',
            headers: headers,
            body: options.body !== undefined ? JSON.stringify(options.body) : undefined
        }).then(function (res) {
            return res.json().catch(function () { return {}; }).then(function (data) {
                if (res.ok) return data;
                const message = (data.error && data.error.message) || ('Request failed (HTTP ' + res.status + ')');
                const error = new Error(message);
                error.status = res.status;
                error.code = data.error && data.error.code;
                throw error;
            });
        }, function () {
            const error = new Error('Could not reach the server. Check your connection and try again.');
            error.status = 0;
            throw error;
        });
    }

    // 提交联系表单到后端（POST /v1/contact）
    function sendContact(payload) {
        if (!apiEnabled()) {
            return Promise.reject(new Error('Backend API is not configured'));
        }
        return apiRequest('/v1/contact', { method: 'POST', body: payload });
    }

    // 上报一次下载（POST /v1/apps/:slug/download），不阻塞下载本身
    function trackDownload(slug) {
        if (!apiEnabled() || !slug) return;
        try {
            fetch(apiUrl('/v1/apps/' + encodeURIComponent(slug) + '/download'), {
                method: 'POST',
                keepalive: true
            }).catch(function () {});
        } catch (e) { /* 统计失败不影响下载 */ }
    }

    // ---------- 站点偏好设置 ----------
    // 存在 localStorage 的 mqa_prefs 里；未设置时用默认值
    const PREFS_KEY = 'mqa_prefs';
    const DEFAULT_PREFS = {
        staySignedIn: true,   // 关闭后登录状态只保存在当前标签页（sessionStorage）
        prefillContact: true, // 联系表单自动填入名字和邮箱
        reduceMotion: false   // 减少背景动画
    };

    function getPrefs() {
        const prefs = Object.assign({}, DEFAULT_PREFS);
        try {
            const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
            Object.keys(DEFAULT_PREFS).forEach(function (key) {
                if (typeof saved[key] === 'boolean') prefs[key] = saved[key];
            });
        } catch (e) {}
        return prefs;
    }

    function savePrefs(prefs) {
        try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) {}
    }

    // 把“减少背景动画”应用到当前页面
    function applyPrefs() {
        if (!document.documentElement) return;
        document.documentElement.classList.toggle('reduce-motion', getPrefs().reduceMotion);
    }

    function setPref(key, value) {
        if (!Object.prototype.hasOwnProperty.call(DEFAULT_PREFS, key)) return getPrefs();
        const prefs = getPrefs();
        prefs[key] = !!value;
        savePrefs(prefs);

        // “保持登录”切换时，把当前登录态在 localStorage / sessionStorage 之间搬一下
        if (key === 'staySignedIn') {
            const auth = getAuth();
            if (auth) saveAuth(auth);
        }
        applyPrefs();
        return prefs;
    }

    // ---------- 账号登录态 ----------
    // 登录后把 { token, user, expiresAt } 存起来，请求时用 Authorization: Bearer
    // “保持登录”开着存 localStorage；关着只存 sessionStorage（关掉标签页就退出）
    const AUTH_KEY = 'mqa_auth';

    function readStoredAuth(storage) {
        try {
            const raw = storage.getItem(AUTH_KEY);
            const data = raw ? JSON.parse(raw) : null;
            if (data && typeof data.token === 'string' && data.token && data.user) return data;
        } catch (e) {}
        return null;
    }

    function getAuth() {
        let data = null;
        try { data = readStoredAuth(localStorage); } catch (e) {}
        if (data) return data;
        try { data = readStoredAuth(sessionStorage); } catch (e) {}
        return data;
    }

    function saveAuth(data) {
        try {
            if (getPrefs().staySignedIn) {
                localStorage.setItem(AUTH_KEY, JSON.stringify(data));
                sessionStorage.removeItem(AUTH_KEY);
            } else {
                sessionStorage.setItem(AUTH_KEY, JSON.stringify(data));
                localStorage.removeItem(AUTH_KEY);
            }
        } catch (e) {}
    }

    function clearAuth() {
        try { localStorage.removeItem(AUTH_KEY); } catch (e) {}
        try { sessionStorage.removeItem(AUTH_KEY); } catch (e) {}
    }

    function currentUser() {
        const auth = getAuth();
        return auth ? auth.user : null;
    }

    // 一步注册（不需要邮箱验证码）
    function register(payload) {
        return apiRequest('/v1/auth/register', { method: 'POST', body: payload }).then(function (data) {
            saveAuth({ token: data.token, user: data.user, expiresAt: data.expiresAt });
            return data.user;
        });
    }

    // 注册第一步：校验表单并发送 6 位邮箱验证码
    function registerStart(payload) {
        return apiRequest('/v1/auth/register/start', { method: 'POST', body: payload });
    }

    // 注册第二步：验证邮箱验证码，创建账号并登录
    function registerVerify(email, code) {
        return apiRequest('/v1/auth/register/verify', { method: 'POST', body: { email: email, code: code } }).then(function (data) {
            saveAuth({ token: data.token, user: data.user, expiresAt: data.expiresAt });
            return data.user;
        });
    }

    function login(payload) {
        return apiRequest('/v1/auth/login', { method: 'POST', body: payload }).then(function (data) {
            saveAuth({ token: data.token, user: data.user, expiresAt: data.expiresAt });
            return data.user;
        });
    }

    function logout() {
        const auth = getAuth();
        if (!auth) return Promise.resolve();
        return apiRequest('/v1/auth/logout', { method: 'POST', auth: true })
            .catch(function () {})
            .then(function () { clearAuth(); });
    }

    // 用服务端校验本地登录态；token 失效就清掉，离线时保留本地缓存的用户信息
    function refreshSession() {
        const auth = getAuth();
        if (!auth) return Promise.resolve(null);
        return apiRequest('/v1/auth/me', { auth: true }).then(function (data) {
            saveAuth({ token: auth.token, user: data.user, expiresAt: auth.expiresAt });
            return data.user;
        }, function (error) {
            if (error && error.status === 401) {
                clearAuth();
                return null;
            }
            return auth.user;
        });
    }

    // 修改显示名称：同时更新本地缓存的用户信息
    function updateProfileName(name) {
        return apiRequest('/v1/auth/me', { method: 'PATCH', auth: true, body: { name: name } }).then(function (data) {
            const auth = getAuth();
            if (auth) saveAuth({ token: auth.token, user: data.user, expiresAt: auth.expiresAt });
            return data.user;
        });
    }

    // 修改密码（成功后其他设备会被登出，当前会话保留）
    function changePassword(currentPassword, newPassword) {
        return apiRequest('/v1/auth/change-password', {
            method: 'POST',
            auth: true,
            body: { currentPassword: currentPassword, newPassword: newPassword }
        });
    }

    // 删除账号（需要密码确认），成功后清掉本地登录态
    function deleteAccount(password) {
        return apiRequest('/v1/auth/me', { method: 'DELETE', auth: true, body: { password: password } })
            .then(function () { clearAuth(); });
    }

    // 退出其他设备（保留当前会话）
    function logoutOtherDevices() {
        return apiRequest('/v1/auth/logout-others', { method: 'POST', auth: true });
    }

    // 忘记密码 / 重置密码 / 邮箱验证
    function forgotPassword(email) {
        return apiRequest('/v1/auth/forgot', { method: 'POST', body: { email: email } });
    }

    function resetPassword(token, newPassword) {
        return apiRequest('/v1/auth/reset-password', {
            method: 'POST',
            body: { token: token, newPassword: newPassword }
        });
    }

    function sendVerifyEmail() {
        return apiRequest('/v1/auth/verify-email/send', { method: 'POST', auth: true });
    }

    function verifyEmail(token) {
        return apiRequest('/v1/auth/verify-email', { method: 'POST', body: { token: token } });
    }

    // GitHub 登录回调后，用地址栏 #token=... 里的会话 token 换取登录态
    function adoptToken(token) {
        return fetch(apiUrl('/v1/auth/me'), {
            headers: { authorization: 'Bearer ' + token }
        }).then(function (res) {
            return res.json().catch(function () { return {}; }).then(function (data) {
                if (!res.ok || !data.user) {
                    const error = new Error((data.error && data.error.message) || ('Request failed (HTTP ' + res.status + ')'));
                    error.status = res.status;
                    throw error;
                }
                saveAuth({ token: token, user: data.user, expiresAt: null });
                return data.user;
            });
        }, function () {
            const error = new Error('Could not reach the server. Check your connection and try again.');
            error.status = 0;
            throw error;
        });
    }

    // ---------- 用户中心：提交软件 ----------
    const SUBMISSION_CATEGORIES = ['Productivity', 'Utilities', 'Developer', 'Design', 'Media', 'Menu Bar', 'Games', 'Other'];

    // 上传文件用 multipart/form-data（不能手动设置 content-type，浏览器会自动带 boundary）
    function uploadRequest(path, formData, method) {
        const auth = getAuth();
        const headers = {};
        if (auth) headers.authorization = 'Bearer ' + auth.token;
        return fetch(apiUrl(path), {
            method: method || 'POST',
            headers: headers,
            body: formData
        }).then(function (res) {
            return res.json().catch(function () { return {}; }).then(function (data) {
                if (res.ok) return data;
                const message = (data.error && data.error.message) || ('Request failed (HTTP ' + res.status + ')');
                const error = new Error(message);
                error.status = res.status;
                error.code = data.error && data.error.code;
                throw error;
            });
        }, function () {
            const error = new Error('Could not reach the server. Check your connection and try again.');
            error.status = 0;
            throw error;
        });
    }

    function submitApp(formData, submissionId) {
        const path = submissionId
            ? '/v1/submissions/' + encodeURIComponent(submissionId) + '/resubmit'
            : '/v1/submissions';
        return uploadRequest(path, formData, 'POST');
    }

    function getMySubmissions() {
        return apiRequest('/v1/submissions/mine', { auth: true });
    }

    function deleteSubmission(id) {
        return apiRequest('/v1/submissions/' + encodeURIComponent(id), { method: 'DELETE', auth: true });
    }

    // 已上架软件更新：创建 / 修改更新（新版本先审核，线上版本保持不动）
    function submitUpdate(formData, submissionId) {
        return uploadRequest('/v1/submissions/' + encodeURIComponent(submissionId) + '/update', formData, 'POST');
    }

    function resubmitUpdate(formData, updateId) {
        return uploadRequest('/v1/updates/' + encodeURIComponent(updateId) + '/resubmit', formData, 'POST');
    }

    function deleteUpdate(id) {
        return apiRequest('/v1/updates/' + encodeURIComponent(id), { method: 'DELETE', auth: true });
    }

    // 订阅新软件发布通知
    function subscribe(email, source) {
        return apiRequest('/v1/subscribe', { method: 'POST', body: { email: email, source: source || 'website' } });
    }

    // 轻量页面访问统计（只记录页面名，不记录 IP）
    function trackPageView() {
        if (!apiEnabled()) return;
        const map = {
            '/': 'index', '/index.html': 'index',
            '/software.html': 'software', '/app.html': 'app',
            '/contact.html': 'contact', '/account.html': 'account',
            '/popular.html': 'popular'
        };
        const name = map[window.location.pathname];
        if (!name) return;
        // 来源只分粗粒度类别：直接访问 / 搜索引擎 / 社交媒体 / GitHub / 其他
        let source = 'direct';
        try {
            if (document.referrer) {
                const ref = new URL(document.referrer);
                if (ref.hostname !== window.location.hostname) {
                    const host = ref.hostname.replace(/^www\./, '');
                    if (host === 'github.com' || host.endsWith('.github.io') || host.endsWith('githubusercontent.com')) source = 'github';
                    else if (/(^|\.)(google|bing|baidu|duckduckgo|yandex|sogou|so|ecosia)\./.test(host) || host === 'search.brave.com') source = 'search';
                    else if (/(twitter|x\.com|facebook|instagram|reddit|youtube|tiktok|weibo|zhihu|bilibili|telegram|t\.me|linkedin|threads|mastodon|discord)/.test(host)) source = 'social';
                    else source = 'other';
                }
            }
        } catch (e) {}
        try {
            fetch(apiUrl('/v1/analytics/view'), {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ path: name, source: source }),
                keepalive: true
            }).catch(function () {});
        } catch (e) {}
    }

    window.MQA = {
        escapeHtml: escapeHtml,
        formatInline: formatInline,
        renderMarkdown: renderMarkdown,
        resolveUrl: resolveUrl,
        loadApps: loadApps,
        apiUrl: apiUrl,
        apiEnabled: apiEnabled,
        apiRequest: apiRequest,
        sendContact: sendContact,
        trackDownload: trackDownload,
        getAuth: getAuth,
        currentUser: currentUser,
        register: register,
        registerStart: registerStart,
        registerVerify: registerVerify,
        login: login,
        logout: logout,
        refreshSession: refreshSession,
        updateProfileName: updateProfileName,
        changePassword: changePassword,
        deleteAccount: deleteAccount,
        logoutOtherDevices: logoutOtherDevices,
        forgotPassword: forgotPassword,
        resetPassword: resetPassword,
        sendVerifyEmail: sendVerifyEmail,
        verifyEmail: verifyEmail,
        adoptToken: adoptToken,
        submissionCategories: SUBMISSION_CATEGORIES,
        submitApp: submitApp,
        submitUpdate: submitUpdate,
        resubmitUpdate: resubmitUpdate,
        deleteUpdate: deleteUpdate,
        getMySubmissions: getMySubmissions,
        deleteSubmission: deleteSubmission,
        subscribe: subscribe,
        getPrefs: getPrefs,
        setPref: setPref,
        applyPrefs: applyPrefs
    };

    // 页面加载时立即应用偏好（减少动画等），并上报一次页面访问
    applyPrefs();
    trackPageView();

    // PWA：注册 Service Worker（只在 HTTPS 的正式站点启用，本地测试不受缓存影响）
    if ('serviceWorker' in navigator && window.location.protocol === 'https:') {
        window.addEventListener('load', function () {
            navigator.serviceWorker.register('sw.js').catch(function () {});
        });
    }
})();
