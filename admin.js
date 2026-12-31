// 管理后台：调用 backend/ 提供的 /v1/admin/* 接口，查看留言和下载统计
(function () {
    'use strict';

    const MQA = window.MQA;
    if (!MQA) return;
    const esc = MQA.escapeHtml;

    const STORAGE_KEY = 'mqa_admin_session';
    const API_HINT_KEY = 'mqa_admin_api';
    const AUTO_REFRESH_MS = 60000;

    const loginView = document.getElementById('login-view');
    const dashView = document.getElementById('dashboard-view');
    const loginForm = document.getElementById('login-form');
    const loginApi = document.getElementById('login-api');
    const loginToken = document.getElementById('login-token');
    const loginStatus = document.getElementById('login-status');
    const loginSubmit = loginForm ? loginForm.querySelector('.form-submit') : null;

    const banner = document.getElementById('admin-banner');
    const messageList = document.getElementById('message-list');
    const downloadList = document.getElementById('download-list');
    const statUnread = document.getElementById('stat-unread');
    const statTotal = document.getElementById('stat-total');
    const statDownloads = document.getElementById('stat-downloads');
    const statUsers = document.getElementById('stat-users');
    const userList = document.getElementById('user-list');
    const statViews = document.getElementById('stat-views');
    const statReviews = document.getElementById('stat-reviews');
    const statSubs = document.getElementById('stat-subs');
    const viewsChart = document.getElementById('views-chart');
    const viewsWeekTotal = document.getElementById('views-week-total');
    const adminReviewList = document.getElementById('admin-review-list');
    const subscriberList = document.getElementById('subscriber-list');
    const statVisitors = document.getElementById('stat-visitors');
    const viewsSources = document.getElementById('views-sources');
    const broadcastForm = document.getElementById('broadcast-form');
    const broadcastSubject = document.getElementById('broadcast-subject');
    const broadcastMessage = document.getElementById('broadcast-message');
    const broadcastStatus = document.getElementById('broadcast-status');
    const broadcastSubmit = document.getElementById('broadcast-submit');
    const statSubmissions = document.getElementById('stat-submissions');
    const statUpdates = document.getElementById('stat-updates');
    const submissionAdminList = document.getElementById('submission-admin-list');
    const subTabs = Array.prototype.slice.call(document.querySelectorAll('#submission-tabs button'));
    const updateAdminList = document.getElementById('update-admin-list');
    const updTabs = Array.prototype.slice.call(document.querySelectorAll('#update-tabs button'));
    const backupBtn = document.getElementById('backup-btn');
    const refreshBtn = document.getElementById('refresh-btn');
    const logoutBtn = document.getElementById('logout-btn');
    const tabs = Array.prototype.slice.call(document.querySelectorAll('.admin-tabs button'));

    let session = null; // { api, token }
    let filter = 'all';
    let subFilter = 'pending';
    let subCounts = { pending: 0, total: 0 };
    let updateFilter = 'pending';
    let updCounts = { pending: 0, total: 0 };
    let appsBySlug = {};
    let refreshTimer = null;
    let loading = false;
    let lastApi = '';

    // ---------- 会话存储（只放在当前标签页的 sessionStorage） ----------
    function loadSession() {
        try { return JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null'); } catch (e) { return null; }
    }
    function saveSession(value) {
        try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value)); } catch (e) {}
    }
    function clearSession() {
        try { sessionStorage.removeItem(STORAGE_KEY); } catch (e) {}
    }
    function loadApiHint() {
        try { return localStorage.getItem(API_HINT_KEY) || ''; } catch (e) { return ''; }
    }
    function saveApiHint(api) {
        try { localStorage.setItem(API_HINT_KEY, api); } catch (e) {}
    }

    // ---------- 工具函数 ----------
    function formatTime(iso) {
        const date = new Date(iso);
        if (isNaN(date.getTime())) return iso || '';
        try {
            return date.toLocaleString('zh-CN', {
                year: 'numeric', month: '2-digit', day: '2-digit',
                hour: '2-digit', minute: '2-digit', hour12: false
            });
        } catch (e) {
            return date.toISOString().slice(0, 16).replace('T', ' ');
        }
    }

    function setLoginStatus(text, type) {
        loginStatus.textContent = text;
        loginStatus.className = 'form-status' + (type ? ' is-' + type : '');
    }

    function showBanner(text) {
        banner.textContent = text;
        banner.hidden = false;
    }

    function hideBanner() {
        banner.hidden = true;
        banner.textContent = '';
    }

    // ---------- 受保护的上传文件：带管理员令牌读取后转成本地 blob 地址 ----------
    const adminBlobCache = {};
    function resetAdminBlobs() {
        Object.keys(adminBlobCache).forEach(function (url) {
            try { URL.revokeObjectURL(adminBlobCache[url]); } catch (e) {}
            delete adminBlobCache[url];
        });
    }
    function adminFileBlob(url) {
        if (adminBlobCache[url]) return Promise.resolve(adminBlobCache[url]);
        return fetch(url, { headers: { 'x-admin-token': session ? session.token : '' } }).then(function (res) {
            if (!res.ok) {
                const error = new Error('文件读取失败（HTTP ' + res.status + '）');
                error.status = res.status;
                throw error;
            }
            return res.blob();
        }).then(function (blob) {
            const objectUrl = URL.createObjectURL(blob);
            adminBlobCache[url] = objectUrl;
            return objectUrl;
        });
    }
    function hydrateAdminFiles(root) {
        root.querySelectorAll('img[data-auth-src]').forEach(function (img) {
            const url = img.getAttribute('data-auth-src');
            adminFileBlob(url).then(function (objectUrl) {
                img.src = objectUrl;
                img.classList.remove('is-loading');
            }).catch(function () {
                img.classList.remove('is-loading');
                img.classList.add('is-broken');
            });
        });
    }

    // ---------- 接口请求 ----------
    function apiFetch(path, options) {
        options = options || {};
        const headers = { 'x-admin-token': session.token };
        if (options.body) headers['content-type'] = 'application/json';

        return fetch(session.api + path, {
            method: options.method || 'GET',
            headers: headers,
            body: options.body ? JSON.stringify(options.body) : undefined
        }).then(function (res) {
            return res.json().catch(function () { return {}; }).then(function (data) {
                if (res.ok) return data;
                const error = new Error((data.error && data.error.message) || ('请求失败（HTTP ' + res.status + '）'));
                error.status = res.status;
                error.code = data.error && data.error.code;
                throw error;
            });
        }, function () {
            const error = new Error('连不上后端服务，请检查 API 地址和网络');
            error.status = 0;
            throw error;
        });
    }

    function describeLoginError(error) {
        if (error.status === 401) return '管理员密钥不正确，请再检查一下 ADMIN_TOKEN。';
        if (error.status === 429) return '输错次数太多，已被暂时限制登录，请过 15 分钟再试。';
        if (error.status === 503) return '服务端还没有配置 ADMIN_TOKEN，先在 Cloudflare 里设置好密钥。';
        if (error.status === 404) return '这个地址找不到 mqa-api 接口，请检查 API 地址是否填对。';
        if (error.status === 0) return '连不上这个地址，请检查网络、API 地址，以及 Worker 是否已经部署。';
        return error.message || '登录失败，请稍后再试。';
    }

    // ---------- 视图切换 ----------
    function showLogin(message) {
        session = null;
        resetAdminBlobs();
        stopAutoRefresh();
        dashView.hidden = true;
        loginView.hidden = false;
        loginToken.value = '';
        loginApi.value = lastApi || loadApiHint() || (MQA.apiEnabled() ? MQA.apiUrl('') : '');
        setLoginStatus(message || '', message ? 'error' : '');
        loginApi.focus();
    }

    function showDashboard() {
        loginView.hidden = true;
        dashView.hidden = false;
        setLoginStatus('', '');
        hideBanner();
        startAutoRefresh();
        refresh();
    }

    function handleError(error) {
        if (error && error.status === 401) {
            clearSession();
            showLogin('管理员密钥已失效，请重新登录。');
            return;
        }
        showBanner(error && error.message ? error.message : '出错了，请稍后重试。');
    }

    // ---------- 自动刷新 ----------
    function startAutoRefresh() {
        stopAutoRefresh();
        refreshTimer = setInterval(function () {
            if (!document.hidden && session) refresh();
        }, AUTO_REFRESH_MS);
    }

    function stopAutoRefresh() {
        if (refreshTimer) {
            clearInterval(refreshTimer);
            refreshTimer = null;
        }
    }

    // ---------- 加载与渲染 ----------
    function refresh() {
        if (!session || loading) return;
        loading = true;
        refreshBtn.disabled = true;
        refreshBtn.textContent = '刷新中…';
        hideBanner();

        const query = '?status=' + encodeURIComponent(filter) + '&limit=100';
        // 新增的面板接口失败时不影响整个后台加载（例如后端还没更新时）
        Promise.all([
            apiFetch('/v1/admin/overview'),
            apiFetch('/v1/admin/messages' + query).catch(function () { return { messages: [] }; }),
            apiFetch('/v1/admin/users?limit=50').catch(function () { return { users: [], total: 0 }; }),
            apiFetch('/v1/admin/reviews?limit=30').catch(function () { return { reviews: [], total: 0 }; }),
            apiFetch('/v1/admin/subscribers?limit=30').catch(function () { return { subscribers: [], total: 0 }; }),
            apiFetch('/v1/admin/submissions?status=' + encodeURIComponent(subFilter) + '&limit=100').catch(function () { return { submissions: [], counts: null }; }),
            apiFetch('/v1/admin/updates?status=' + encodeURIComponent(updateFilter) + '&limit=100').catch(function () { return { updates: [], counts: null }; })
        ]).then(function (results) {
            renderOverview(results[0]);
            renderMessages(Array.isArray(results[1].messages) ? results[1].messages : []);
            renderUsers(Array.isArray(results[2].users) ? results[2].users : [], results[2].total || 0);
            renderAdminReviews(Array.isArray(results[3].reviews) ? results[3].reviews : [], results[3].total || 0);
            renderSubscribers(Array.isArray(results[4].subscribers) ? results[4].subscribers : [], results[4].total || 0);
            renderSubmissions(Array.isArray(results[5].submissions) ? results[5].submissions : [], results[5].counts || null);
            renderUpdates(Array.isArray(results[6].updates) ? results[6].updates : [], results[6].counts || null);
        }).catch(handleError).then(function () {
            loading = false;
            refreshBtn.disabled = false;
            refreshBtn.textContent = '刷新';
        });
    }

    function renderSubmissions(list, counts) {
        if (!submissionAdminList) return;
        if (counts) {
            subCounts = { pending: counts.pending || 0, total: counts.total || 0 };
            if (statSubmissions) statSubmissions.textContent = subCounts.pending;
        }
        if (!list.length) {
            const names = { pending: '没有待审核的软件提交 🎉', approved: '还没有已通过的提交', rejected: '还没有被拒绝的提交', all: '还没有任何软件提交' };
            submissionAdminList.innerHTML = '<p class="admin-empty">' + (names[subFilter] || names.all) + '</p>';
            return;
        }
        submissionAdminList.innerHTML = list.map(function (sub) {
            const status = sub.status || 'pending';
            const statusText = { pending: '待审核', approved: '已通过', rejected: '已拒绝' }[status] || status;
            const initial = String(sub.name || '?').trim().charAt(0).toUpperCase() || '?';
            const icon = sub.icon
                ? '<img class="submission-admin-icon is-loading" data-auth-src="' + esc(sub.icon) + '" alt="">'
                : '<span class="submission-admin-icon submission-admin-icon-placeholder">' + esc(initial) + '</span>';
            const meta = [sub.version ? 'v' + sub.version : '', sub.category || '', sub.size || '', sub.minMacos || ''].filter(Boolean).join(' · ');
            let aiHtml = '<p class="submission-admin-ai">AI 预审：未运行（等待人工审核）</p>';
            if (sub.aiDecision) {
                const aiNames = { approve: '建议通过', review: '待人工复核', reject: '建议拒绝' };
                aiHtml = '<p class="submission-admin-ai is-' + esc(sub.aiDecision) + '"><strong>AI 预审：' + esc(aiNames[sub.aiDecision] || sub.aiDecision) +
                    (sub.aiScore != null ? ' · ' + esc(sub.aiScore) + '/100' : '') + '</strong>' +
                    (sub.aiReason ? ' — ' + esc(sub.aiReason) : '') + '</p>';
            }
            const links = [];
            if (sub.file) {
                const fileName = sub.fileName || ('app' + (String(sub.file).match(/\.[a-z0-9]+$/i) || [''])[0]);
                links.push('<button type="button" class="admin-btn admin-btn-sm" data-sub-file="' + esc(sub.file) + '" data-sub-file-name="' + esc(fileName) + '">下载安装包</button>');
            }
            if (sub.downloadUrl && sub.downloadUrl !== sub.file) links.push('<a class="admin-btn admin-btn-sm" href="' + esc(sub.downloadUrl) + '" target="_blank" rel="noopener noreferrer">下载链接</a>');
            if (status === 'approved') links.push('<a class="admin-btn admin-btn-sm" href="app.html?slug=' + encodeURIComponent(sub.slug) + '" target="_blank" rel="noopener">查看页面</a>');
            const shots = Array.isArray(sub.screenshots) && sub.screenshots.length
                ? '<div class="submission-admin-shots">' + sub.screenshots.map(function (url) {
                    return '<button type="button" class="submission-admin-shot" data-sub-shot="' + esc(url) + '" title="查看截图"><img class="is-loading" data-auth-src="' + esc(url) + '" alt=""></button>';
                }).join('') + '</div>'
                : '';
            const note = sub.adminNote
                ? '<p class="submission-admin-note"><strong>审核备注：</strong>' + esc(sub.adminNote) + '</p>'
                : '';
            let pkgHtml = '';
            const pkg = sub.packageInfo;
            if (pkg && typeof pkg === 'object') {
                const flags = Array.isArray(pkg.flags) ? pkg.flags : [];
                const bits = [];
                if (pkg.format) bits.push(String(pkg.format).toUpperCase());
                if (pkg.valid === false) bits.push('文件损坏或格式不对');
                if (typeof pkg.fileCount === 'number' && pkg.fileCount) bits.push(pkg.fileCount + ' 个文件');
                if (pkg.bundleName) bits.push('包内名称：' + pkg.bundleName);
                if (pkg.bundleVersion) bits.push('包内版本：' + pkg.bundleVersion);
                if (pkg.bundleId) bits.push('Bundle ID：' + pkg.bundleId);
                if (flags.length) bits.push('标记：' + flags.join(', '));
                const warn = pkg.valid === false || flags.length > 0;
                pkgHtml = '<p class="submission-admin-pkg' + (warn ? ' is-warn' : '') + '"><strong>安装包检查：</strong>' + esc(bits.join(' · ') || '无信息') +
                    (Array.isArray(pkg.files) && pkg.files.length ? '<span class="submission-admin-files">' + esc(pkg.files.slice(0, 8).join(', ')) + (pkg.files.length > 8 ? ' …' : '') + '</span>' : '') +
                '</p>';
            }
            const actions = [];
            if (status !== 'approved') actions.push('<button type="button" class="admin-btn admin-btn-primary admin-btn-sm" data-sub-action="approve" data-sub-id="' + esc(sub.id) + '">通过并上架</button>');
            if (status !== 'rejected') actions.push('<button type="button" class="admin-btn admin-btn-sm" data-sub-action="reject" data-sub-id="' + esc(sub.id) + '">拒绝</button>');
            actions.push('<button type="button" class="admin-btn admin-btn-danger admin-btn-sm" data-sub-action="delete" data-sub-id="' + esc(sub.id) + '">删除</button>');
            return '<article class="submission-admin-card is-' + esc(status) + '">' +
                '<div class="submission-admin-head">' + icon +
                    '<div class="submission-admin-main">' +
                        '<p class="submission-admin-name">' + esc(sub.name) +
                            ' <span class="sub-status is-' + esc(status) + '">' + esc(statusText) + '</span>' +
                        '</p>' +
                        '<p class="submission-admin-meta">' + esc(meta) + '</p>' +
                        '<p class="submission-admin-by">' + esc(sub.userName || '') + ' · ' + esc(sub.userEmail || '') + ' · ' + esc(formatTime(sub.createdAt)) + '</p>' +
                    '</div>' +
                '</div>' +
                '<p class="submission-admin-tagline">' + esc(sub.tagline) + '</p>' +
                '<p class="submission-admin-desc">' + esc(sub.description) + '</p>' +
                aiHtml + pkgHtml + note + shots +
                '<div class="submission-admin-actions">' + links.concat(actions).join('') + '</div>' +
            '</article>';
        }).join('');
        hydrateAdminFiles(submissionAdminList);
    }

    function renderUpdates(list, counts) {
        if (!updateAdminList) return;
        if (counts) {
            updCounts = { pending: counts.pending || 0, total: counts.total || 0 };
            if (statUpdates) statUpdates.textContent = updCounts.pending;
        }
        if (!list.length) {
            const names = { pending: '没有待审核的更新 🎉', approved: '还没有已通过的更新', rejected: '还没有被拒绝的更新', all: '还没有任何更新' };
            updateAdminList.innerHTML = '<p class="admin-empty">' + (names[updateFilter] || names.all) + '</p>';
            return;
        }
        updateAdminList.innerHTML = list.map(function (upd) {
            const status = upd.status || 'pending';
            const statusText = { pending: '待审核', approved: '已通过', rejected: '已拒绝' }[status] || status;
            const initial = String(upd.name || '?').trim().charAt(0).toUpperCase() || '?';
            const icon = upd.icon
                ? '<img class="submission-admin-icon is-loading" data-auth-src="' + esc(upd.icon) + '" alt="">'
                : '<span class="submission-admin-icon submission-admin-icon-placeholder">' + esc(initial) + '</span>';
            const meta = [upd.category || '', upd.size || '', upd.minMacos || ''].filter(Boolean).join(' · ');
            let aiHtml = '<p class="submission-admin-ai">AI 预审：未运行（等待人工审核）</p>';
            if (upd.aiDecision) {
                const aiNames = { approve: '建议通过', review: '待人工复核', reject: '建议拒绝' };
                aiHtml = '<p class="submission-admin-ai is-' + esc(upd.aiDecision) + '"><strong>AI 预审：' + esc(aiNames[upd.aiDecision] || upd.aiDecision) +
                    (upd.aiScore != null ? ' · ' + esc(upd.aiScore) + '/100' : '') + '</strong>' +
                    (upd.aiReason ? ' — ' + esc(upd.aiReason) : '') + '</p>';
            }
            const links = [];
            if (upd.file) {
                const fileName = upd.fileName || ('app' + (String(upd.file).match(/\.[a-z0-9]+$/i) || [''])[0]);
                links.push('<button type="button" class="admin-btn admin-btn-sm" data-sub-file="' + esc(upd.file) + '" data-sub-file-name="' + esc(fileName) + '">下载安装包</button>');
            }
            if (upd.downloadUrl && upd.downloadUrl !== upd.file) links.push('<a class="admin-btn admin-btn-sm" href="' + esc(upd.downloadUrl) + '" target="_blank" rel="noopener noreferrer">下载链接</a>');
            if (status === 'approved') links.push('<a class="admin-btn admin-btn-sm" href="app.html?slug=' + encodeURIComponent(upd.slug || '') + '" target="_blank" rel="noopener">查看页面</a>');
            const shots = Array.isArray(upd.screenshots) && upd.screenshots.length
                ? '<div class="submission-admin-shots">' + upd.screenshots.map(function (url) {
                    return '<button type="button" class="submission-admin-shot" data-sub-shot="' + esc(url) + '" title="查看截图"><img class="is-loading" data-auth-src="' + esc(url) + '" alt=""></button>';
                }).join('') + '</div>'
                : '';
            const note = upd.adminNote
                ? '<p class="submission-admin-note"><strong>审核备注：</strong>' + esc(upd.adminNote) + '</p>'
                : '';
            let pkgHtml = '';
            const pkg = upd.packageInfo;
            if (pkg && typeof pkg === 'object') {
                const flags = Array.isArray(pkg.flags) ? pkg.flags : [];
                const bits = [];
                if (pkg.format) bits.push(String(pkg.format).toUpperCase());
                if (pkg.valid === false) bits.push('文件损坏或格式不对');
                if (typeof pkg.fileCount === 'number' && pkg.fileCount) bits.push(pkg.fileCount + ' 个文件');
                if (pkg.bundleName) bits.push('包内名称：' + pkg.bundleName);
                if (pkg.bundleVersion) bits.push('包内版本：' + pkg.bundleVersion);
                if (flags.length) bits.push('标记：' + flags.join(', '));
                const warn = pkg.valid === false || flags.length > 0;
                pkgHtml = '<p class="submission-admin-pkg' + (warn ? ' is-warn' : '') + '"><strong>安装包检查：</strong>' + esc(bits.join(' · ') || '无信息') + '</p>';
            }
            const actions = [];
            if (status !== 'approved') actions.push('<button type="button" class="admin-btn admin-btn-primary admin-btn-sm" data-upd-action="approve" data-upd-id="' + esc(upd.id) + '">通过并更新</button>');
            if (status !== 'rejected') actions.push('<button type="button" class="admin-btn admin-btn-sm" data-upd-action="reject" data-upd-id="' + esc(upd.id) + '">拒绝</button>');
            actions.push('<button type="button" class="admin-btn admin-btn-danger admin-btn-sm" data-upd-action="delete" data-upd-id="' + esc(upd.id) + '">删除</button>');
            return '<article class="submission-admin-card is-' + esc(status) + '">' +
                '<div class="submission-admin-head">' + icon +
                    '<div class="submission-admin-main">' +
                        '<p class="submission-admin-name">' + esc(upd.name) +
                            ' <span class="admin-update-version">v' + esc(upd.currentVersion || '?') + ' → v' + esc(upd.version || '?') + '</span>' +
                            ' <span class="sub-status is-' + esc(status) + '">' + esc(statusText) + '</span>' +
                        '</p>' +
                        '<p class="submission-admin-meta">' + esc(meta) + '</p>' +
                        '<p class="submission-admin-by">' + esc(upd.userName || '') + ' · ' + esc(upd.userEmail || '') + ' · ' + esc(formatTime(upd.createdAt)) + '</p>' +
                    '</div>' +
                '</div>' +
                '<p class="submission-admin-tagline">' + esc(upd.tagline) + '</p>' +
                '<p class="submission-admin-desc">' + esc(upd.description) + '</p>' +
                aiHtml + pkgHtml + note + shots +
                '<div class="submission-admin-actions">' + links.concat(actions).join('') + '</div>' +
            '</article>';
        }).join('');
        hydrateAdminFiles(updateAdminList);
    }

    function renderOverview(overview) {
        const messages = overview && overview.messages ? overview.messages : { total: 0, unread: 0 };
        statUnread.textContent = messages.unread || 0;
        statTotal.textContent = messages.total || 0;

        const apps = overview && Array.isArray(overview.apps) ? overview.apps : [];
        const totalDownloads = apps.reduce(function (sum, app) {
            return sum + (Number(app.downloads) || 0);
        }, 0);
        statDownloads.textContent = totalDownloads;
        const users = overview && overview.users ? overview.users : { total: 0 };
        statUsers.textContent = users.total || 0;
        if (statReviews) statReviews.textContent = (overview && overview.reviews && overview.reviews.total) || 0;
        if (statSubs) statSubs.textContent = (overview && overview.subscribers && overview.subscribers.total) || 0;
        const subs = overview && overview.submissions ? overview.submissions : { pending: 0, total: 0 };
        subCounts = { pending: subs.pending || 0, total: subs.total || 0 };
        if (statSubmissions) statSubmissions.textContent = subCounts.pending;
        if (statUpdates) statUpdates.textContent = subs.pendingUpdates || 0;
        const views = overview && overview.views ? overview.views : { today: 0, week: [] };
        if (statViews) statViews.textContent = views.today || 0;
        if (statVisitors) statVisitors.textContent = views.visitorsToday || 0;
        renderViews(views);
        renderDownloads(apps);
    }

    function renderViews(views) {
        if (!viewsChart) return;
        const week = Array.isArray(views.week) ? views.week : [];
        if (!week.length) {
            viewsChart.innerHTML = '<p class="admin-empty">暂无访问数据</p>';
            return;
        }
        const max = week.reduce(function (value, day) { return Math.max(value, Number(day.count) || 0); }, 1);
        const total = week.reduce(function (sum, day) { return sum + (Number(day.count) || 0); }, 0);
        if (viewsWeekTotal) viewsWeekTotal.textContent = '共 ' + total + ' 次';
        if (viewsSources) {
            const sourceNames = { direct: '直接访问', search: '搜索引擎', social: '社交媒体', github: 'GitHub', other: '其他网站' };
            const sources = Array.isArray(views.sources) ? views.sources : [];
            viewsSources.innerHTML = sources.length
                ? sources.slice(0, 6).map(function (item) {
                    return '<span class="views-source"><i>' + esc(sourceNames[item.source] || item.source) + '</i><b>' + (Number(item.count) || 0) + '</b></span>';
                }).join('')
                : '';
        }
        viewsChart.innerHTML = week.map(function (day) {
            const count = Number(day.count) || 0;
            const height = Math.max(4, Math.round((count / max) * 100));
            return '<div class="views-bar-col" title="' + esc(day.day) + '：' + count + ' 次">' +
                '<span class="views-bar-value">' + count + '</span>' +
                '<div class="views-bar-track"><span style="height:' + height + '%"></span></div>' +
                '<span class="views-bar-label">' + esc(String(day.day).slice(5)) + '</span>' +
            '</div>';
        }).join('');
    }

    function renderAdminReviews(reviews, total) {
        if (!adminReviewList) return;
        if (!reviews.length) {
            adminReviewList.innerHTML = '<p class="admin-empty">还没有用户评价</p>';
            return;
        }
        const rows = reviews.map(function (review) {
            const stars = '★★★★★'.slice(0, review.rating) + '☆☆☆☆☆'.slice(0, 5 - review.rating);
            return '<div class="admin-review-row">' +
                '<div class="admin-review-main">' +
                    '<p class="admin-review-head"><span class="admin-review-stars">' + stars + '</span> ' +
                        '<strong>' + esc(review.user_name) + '</strong> · ' + esc(review.app_slug) + '</p>' +
                    (review.comment ? '<p class="admin-review-text">' + esc(review.comment) + '</p>' : '') +
                    '<p class="admin-review-meta">' + esc(review.user_email) + ' · ' + esc(formatTime(review.updated_at || review.created_at)) + '</p>' +
                '</div>' +
                '<button type="button" class="admin-btn admin-btn-danger admin-btn-sm" data-review-id="' + esc(review.id) + '">删除</button>' +
            '</div>';
        }).join('');
        adminReviewList.innerHTML = rows + (total > reviews.length ? '<p class="admin-empty">仅显示最近 ' + reviews.length + ' 条，共 ' + total + ' 条</p>' : '');
    }

    function renderSubscribers(subs, total) {
        if (!subscriberList) return;
        if (!subs.length) {
            subscriberList.innerHTML = '<p class="admin-empty">还没有订阅者</p>';
            return;
        }
        const rows = subs.map(function (sub) {
            return '<div class="subscriber-row">' +
                '<span class="subscriber-email">' + esc(sub.email) + '</span>' +
                '<span class="subscriber-meta">' + esc(sub.source || '') + ' · ' + esc(formatTime(sub.createdAt).slice(0, 10)) + '</span>' +
            '</div>';
        }).join('');
        subscriberList.innerHTML = rows + (total > subs.length ? '<p class="admin-empty">仅显示最近 ' + subs.length + ' 位，共 ' + total + ' 位</p>' : '');
    }

    function renderUsers(users, total) {
        if (!users.length) {
            userList.innerHTML = '<p class="admin-empty">还没有注册用户</p>';
            return;
        }
        const rows = users.map(function (user) {
            const initial = String(user.name || user.email || '?').trim().charAt(0).toUpperCase() || '?';
            return '<div class="user-row">' +
                '<div class="user-avatar" aria-hidden="true">' + esc(initial) + '</div>' +
                '<div class="user-main">' +
                    '<p class="user-name">' + esc(user.name) + '</p>' +
                    '<p class="user-email">' + esc(user.email) + '</p>' +
                '</div>' +
                '<div class="user-joined">' +
                    '<span>注册于</span>' +
                    '<strong>' + esc(formatTime(user.createdAt).slice(0, 10)) + '</strong>' +
                '</div>' +
            '</div>';
        }).join('');
        const more = total > users.length
            ? '<p class="admin-empty">仅显示最近 ' + users.length + ' 位，共 ' + total + ' 位用户</p>'
            : '';
        userList.innerHTML = rows + more;
    }

    function renderDownloads(apps) {
        if (!apps.length) {
            downloadList.innerHTML = '<p class="admin-empty">还没有下载记录</p>';
            return;
        }
        const max = apps.reduce(function (value, app) {
            return Math.max(value, Number(app.downloads) || 0);
        }, 1);

        downloadList.innerHTML = apps.map(function (app) {
            const info = appsBySlug[app.slug];
            const name = info && info.name ? info.name : app.slug;
            const downloads = Number(app.downloads) || 0;
            const percent = Math.max(4, Math.round((downloads / max) * 100));
            const icon = info && info.icon
                ? '<img src="' + esc(MQA.resolveUrl(info.icon)) + '" alt="">'
                : '<span class="app-icon-placeholder">' + esc((name || '?').charAt(0).toUpperCase()) + '</span>';

            return '<div class="download-row">' +
                '<div class="download-icon">' + icon + '</div>' +
                '<div class="download-main">' +
                    '<p class="download-name">' + esc(name) + '</p>' +
                    '<div class="download-bar"><span style="width:' + percent + '%"></span></div>' +
                    '<p class="download-updated">' +
                        (app.updated_at ? '最近下载：' + esc(formatTime(app.updated_at)) : '暂无下载时间') +
                    '</p>' +
                '</div>' +
                '<div class="download-count">' +
                    '<strong>' + esc(downloads) + '</strong>' +
                    '<span>次下载</span>' +
                '</div>' +
            '</div>';
        }).join('');
    }

    function renderMessages(messages) {
        if (!messages.length) {
            let empty = '还没有留言';
            if (filter === 'new') empty = '没有未读留言 🎉';
            if (filter === 'read') empty = '还没有已读留言';
            messageList.innerHTML = '<p class="admin-empty">' + empty + '</p>';
            return;
        }

        messageList.innerHTML = messages.map(function (msg) {
            const isNew = msg.status === 'new';
            const subject = msg.subject
                ? esc(msg.subject)
                : '<span class="message-subject-empty">（无主题）</span>';
            const mailtoEmail = 'mailto:' + esc(msg.email);
            const replySubject = encodeURIComponent('Re: ' + (msg.subject || 'Your message to MQA MacLite'));
            const id = esc(msg.id);

            return '<article class="message-card ' + (isNew ? 'is-new' : 'is-read') + '">' +
                '<div class="message-head">' +
                    '<h3>' + subject + '</h3>' +
                    '<time class="message-time" datetime="' + esc(msg.created_at) + '">' + esc(formatTime(msg.created_at)) + '</time>' +
                '</div>' +
                '<div class="message-from">' +
                    '<span class="message-status">' + (isNew ? '未读' : '已读') + '</span>' +
                    '<span>' + esc(msg.name) + '</span>' +
                    '<a href="' + mailtoEmail + '">' + esc(msg.email) + '</a>' +
                '</div>' +
                '<p class="message-body">' + esc(msg.message) + '</p>' +
                '<div class="message-actions">' +
                    (isNew
                        ? '<button type="button" class="admin-btn admin-btn-primary admin-btn-sm" data-action="read" data-id="' + id + '">标记已读</button>'
                        : '') +
                    '<a class="admin-btn admin-btn-sm" href="' + mailtoEmail + '?subject=' + replySubject + '">邮件回复</a>' +
                    '<button type="button" class="admin-btn admin-btn-danger admin-btn-sm" data-action="delete" data-id="' + id + '">删除</button>' +
                '</div>' +
            '</article>';
        }).join('');
    }

    // ---------- 事件绑定 ----------
    loginForm.addEventListener('submit', function (event) {
        event.preventDefault();

        const api = loginApi.value.trim().replace(/\/+$/, '');
        const token = loginToken.value.trim();
        lastApi = api;

        if (!/^https?:\/\//i.test(api)) {
            setLoginStatus('API 地址需要以 https:// 开头', 'error');
            loginApi.focus();
            return;
        }
        if (!token) {
            setLoginStatus('请输入管理员密钥', 'error');
            loginToken.focus();
            return;
        }

        const previous = session;
        session = { api: api, token: token };
        loginSubmit.disabled = true;
        loginSubmit.textContent = '验证中…';
        setLoginStatus('', '');

        apiFetch('/v1/admin/overview').then(function () {
            saveSession(session);
            saveApiHint(api);
            showDashboard();
        }).catch(function (error) {
            session = previous;
            setLoginStatus(describeLoginError(error), 'error');
        }).then(function () {
            loginSubmit.disabled = false;
            loginSubmit.textContent = '进入后台';
        });
    });

    tabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
            const next = tab.getAttribute('data-filter');
            if (next === filter) return;
            filter = next;
            tabs.forEach(function (other) {
                const active = other === tab;
                other.classList.toggle('active', active);
                other.setAttribute('aria-selected', active ? 'true' : 'false');
            });
            messageList.innerHTML = '<p class="admin-empty">加载中…</p>';
            refresh();
        });
    });

    messageList.addEventListener('click', function (event) {
        const btn = event.target && event.target.closest ? event.target.closest('button[data-action]') : null;
        if (!btn || !session) return;

        const id = btn.getAttribute('data-id');
        const action = btn.getAttribute('data-action');

        if (action === 'read') {
            btn.disabled = true;
            btn.textContent = '处理中…';
            apiFetch('/v1/admin/messages/' + encodeURIComponent(id) + '/read', { method: 'POST' })
                .then(refresh)
                .catch(handleError);
        } else if (action === 'delete') {
            if (!window.confirm('确定要删除这条留言吗？删除后无法恢复。')) return;
            btn.disabled = true;
            btn.textContent = '删除中…';
            apiFetch('/v1/admin/messages/' + encodeURIComponent(id), { method: 'DELETE' })
                .then(refresh)
                .catch(handleError);
        }
    });

    if (adminReviewList) {
        adminReviewList.addEventListener('click', function (event) {
            const btn = event.target && event.target.closest ? event.target.closest('button[data-review-id]') : null;
            if (!btn || !session) return;
            if (!window.confirm('确定删除这条评价吗？')) return;
            btn.disabled = true;
            apiFetch('/v1/admin/reviews/' + encodeURIComponent(btn.getAttribute('data-review-id')), { method: 'DELETE' })
                .then(refresh)
                .catch(handleError);
        });
    }

    subTabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
            const next = tab.getAttribute('data-sub-filter');
            if (next === subFilter) return;
            subFilter = next;
            subTabs.forEach(function (other) {
                const active = other === tab;
                other.classList.toggle('active', active);
                other.setAttribute('aria-selected', active ? 'true' : 'false');
            });
            if (submissionAdminList) submissionAdminList.innerHTML = '<p class="admin-empty">加载中…</p>';
            refresh();
        });
    });

    if (submissionAdminList) {
        submissionAdminList.addEventListener('click', function (event) {
            if (!session || !event.target || !event.target.closest) return;
            const fileBtn = event.target.closest('button[data-sub-file]');
            if (fileBtn) {
                const url = fileBtn.getAttribute('data-sub-file');
                const name = fileBtn.getAttribute('data-sub-file-name') || 'download.bin';
                fileBtn.disabled = true;
                adminFileBlob(url).then(function (objectUrl) {
                    const link = document.createElement('a');
                    link.href = objectUrl;
                    link.download = name;
                    document.body.appendChild(link);
                    link.click();
                    link.remove();
                }).catch(handleError).then(function () {
                    fileBtn.disabled = false;
                });
                return;
            }
            const shotBtn = event.target.closest('button[data-sub-shot]');
            if (shotBtn) {
                if (!shotBtn.classList.contains('is-revealed')) {
                    shotBtn.classList.add('is-revealed');
                    return;
                }
                adminFileBlob(shotBtn.getAttribute('data-sub-shot')).then(function (objectUrl) {
                    window.open(objectUrl, '_blank', 'noopener');
                }).catch(handleError);
                return;
            }
            const btn = event.target.closest('button[data-sub-action]');
            if (!btn) return;
            const id = btn.getAttribute('data-sub-id');
            const action = btn.getAttribute('data-sub-action');
            if (action === 'approve') {
                btn.disabled = true;
                btn.textContent = '处理中…';
                apiFetch('/v1/admin/submissions/' + encodeURIComponent(id) + '/approve', { method: 'POST' })
                    .then(refresh)
                    .catch(handleError);
            } else if (action === 'reject') {
                const note = window.prompt('拒绝原因（会显示给提交者，可留空）：', '');
                if (note === null) return;
                btn.disabled = true;
                btn.textContent = '处理中…';
                apiFetch('/v1/admin/submissions/' + encodeURIComponent(id) + '/reject', { method: 'POST', body: { note: note } })
                    .then(refresh)
                    .catch(handleError);
            } else if (action === 'delete') {
                if (!window.confirm('确定要彻底删除这条提交吗？上传的文件也会一并删除，无法恢复。')) return;
                btn.disabled = true;
                btn.textContent = '删除中…';
                apiFetch('/v1/admin/submissions/' + encodeURIComponent(id), { method: 'DELETE' })
                    .then(refresh)
                    .catch(handleError);
            }
        });
    }

    updTabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
            const next = tab.getAttribute('data-update-filter');
            if (next === updateFilter) return;
            updateFilter = next;
            updTabs.forEach(function (other) {
                const active = other === tab;
                other.classList.toggle('active', active);
                other.setAttribute('aria-selected', active ? 'true' : 'false');
            });
            if (updateAdminList) updateAdminList.innerHTML = '<p class="admin-empty">加载中…</p>';
            refresh();
        });
    });

    function handleProtectedFileClick(event) {
        const fileBtn = event.target.closest('button[data-sub-file]');
        if (fileBtn) {
            const url = fileBtn.getAttribute('data-sub-file');
            const name = fileBtn.getAttribute('data-sub-file-name') || 'download.bin';
            fileBtn.disabled = true;
            adminFileBlob(url).then(function (objectUrl) {
                const link = document.createElement('a');
                link.href = objectUrl;
                link.download = name;
                document.body.appendChild(link);
                link.click();
                link.remove();
            }).catch(handleError).then(function () {
                fileBtn.disabled = false;
            });
            return true;
        }
        const shotBtn = event.target.closest('button[data-sub-shot]');
        if (shotBtn) {
            if (!shotBtn.classList.contains('is-revealed')) {
                shotBtn.classList.add('is-revealed');
                return true;
            }
            adminFileBlob(shotBtn.getAttribute('data-sub-shot')).then(function (objectUrl) {
                window.open(objectUrl, '_blank', 'noopener');
            }).catch(handleError);
            return true;
        }
        return false;
    }

    if (updateAdminList) {
        updateAdminList.addEventListener('click', function (event) {
            if (!session || !event.target || !event.target.closest) return;
            if (handleProtectedFileClick(event)) return;
            const btn = event.target.closest('button[data-upd-action]');
            if (!btn) return;
            const id = btn.getAttribute('data-upd-id');
            const action = btn.getAttribute('data-upd-action');
            if (action === 'approve') {
                btn.disabled = true;
                btn.textContent = '处理中…';
                apiFetch('/v1/admin/updates/' + encodeURIComponent(id) + '/approve', { method: 'POST' })
                    .then(refresh)
                    .catch(handleError);
            } else if (action === 'reject') {
                const note = window.prompt('拒绝原因（会显示给提交者，可留空）：', '');
                if (note === null) return;
                btn.disabled = true;
                btn.textContent = '处理中…';
                apiFetch('/v1/admin/updates/' + encodeURIComponent(id) + '/reject', { method: 'POST', body: { note: note } })
                    .then(refresh)
                    .catch(handleError);
            } else if (action === 'delete') {
                if (!window.confirm('确定要删除这条更新请求吗？无法恢复。')) return;
                btn.disabled = true;
                btn.textContent = '删除中…';
                apiFetch('/v1/admin/updates/' + encodeURIComponent(id), { method: 'DELETE' })
                    .then(refresh)
                    .catch(handleError);
            }
        });
    }

    if (backupBtn) {
        backupBtn.addEventListener('click', function () {
            if (!session) return;
            backupBtn.disabled = true;
            backupBtn.textContent = '导出中…';
            apiFetch('/v1/admin/backup').then(function (data) {
                const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = 'mqa-backup-' + new Date().toISOString().slice(0, 10) + '.json';
                document.body.appendChild(link);
                link.click();
                link.remove();
                setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
            }).catch(handleError).then(function () {
                backupBtn.disabled = false;
                backupBtn.textContent = '下载备份';
            });
        });
    }

    if (broadcastForm) {
        broadcastForm.addEventListener('submit', function (event) {
            event.preventDefault();
            if (!session) return;
            const subject = broadcastSubject.value.trim();
            const message = broadcastMessage.value.trim();
            function setBroadcastStatus(text, type) {
                if (!broadcastStatus) return;
                broadcastStatus.textContent = text;
                broadcastStatus.className = 'form-status' + (type ? ' is-' + type : '');
            }
            if (subject.length < 2) { setBroadcastStatus('请填写邮件主题', 'error'); broadcastSubject.focus(); return; }
            if (message.length < 5) { setBroadcastStatus('请填写正文内容', 'error'); broadcastMessage.focus(); return; }
            if (!window.confirm('确定把这封邮件发送给全部订阅者吗？发送后无法撤回。')) return;
            if (broadcastSubmit) broadcastSubmit.disabled = true;
            setBroadcastStatus('发送中…', '');
            apiFetch('/v1/admin/broadcast', { method: 'POST', body: { subject: subject, message: message } }).then(function (data) {
                setBroadcastStatus('已发送 ' + (data.sent || 0) + ' 封，失败 ' + (data.failed || 0) + ' 封（共 ' + (data.total || 0) + ' 位订阅者）', data.failed ? 'error' : 'success');
                if (!data.failed) broadcastForm.reset();
            }).catch(function (error) {
                setBroadcastStatus((error && error.message) || '发送失败', 'error');
            }).then(function () {
                if (broadcastSubmit) broadcastSubmit.disabled = false;
            });
        });
    }

    refreshBtn.addEventListener('click', function () {
        refresh();
    });

    logoutBtn.addEventListener('click', function () {
        clearSession();
        showLogin('');
    });

    // ---------- 启动 ----------
    // 读取软件列表，用于把下载统计里的 slug 显示成名称和图标（失败也不影响后台使用）
    MQA.loadApps().then(function (apps) {
        apps.forEach(function (app) { appsBySlug[app.slug] = app; });
        if (session) refresh();
    }).catch(function () {});

    const saved = loadSession();
    if (saved && saved.api && saved.token) {
        session = saved;
        lastApi = saved.api;
        loginView.hidden = true;
        dashView.hidden = false;
        startAutoRefresh();
        refresh();
    } else {
        loginApi.value = loadApiHint() || (MQA.apiEnabled() ? MQA.apiUrl('') : '');
        loginView.hidden = false;
        dashView.hidden = true;
    }
})();
