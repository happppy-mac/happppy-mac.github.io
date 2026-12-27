// 账号页：注册 / 登录 / 退出，登录态由 site-content.js 管理
(function () {
    'use strict';

    const MQA = window.MQA;
    if (!MQA) return;

    const authView = document.getElementById('auth-view');
    const profileView = document.getElementById('profile-view');
    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');
    const loginStatus = document.getElementById('login-status');
    const registerStatus = document.getElementById('register-status');
    const authTitle = document.getElementById('auth-title');
    const authSubtitle = document.getElementById('auth-subtitle');
    const notice = document.getElementById('account-notice');
    const tabs = Array.prototype.slice.call(document.querySelectorAll('.auth-tabs button'));
    const profileAvatar = document.getElementById('profile-avatar');
    const profileName = document.getElementById('profile-name');
    const profileEmail = document.getElementById('profile-email');
    const profileMeta = document.getElementById('profile-meta');
    const logoutBtn = document.getElementById('logout-btn');

    // 设置区
    const nameForm = document.getElementById('name-form');
    const nameStatus = document.getElementById('name-status');
    const settingsName = document.getElementById('settings-name');
    const passwordForm = document.getElementById('password-form');
    const passwordStatus = document.getElementById('password-status');
    const deleteForm = document.getElementById('delete-form');
    const deleteStatus = document.getElementById('delete-status');
    const settingsTabs = Array.prototype.slice.call(document.querySelectorAll('.settings-nav button'));
    const settingsPanes = Array.prototype.slice.call(document.querySelectorAll('.settings-pane'));
    const infoEmail = document.getElementById('info-email');
    const infoJoined = document.getElementById('info-joined');
    const infoId = document.getElementById('info-id');
    const infoSession = document.getElementById('info-session');
    const prefSwitches = Array.prototype.slice.call(document.querySelectorAll('.pref-switch'));

    function formatDate(value) {
        const date = new Date(value);
        if (isNaN(date.getTime())) return '—';
        return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    }

    function setStatus(el, text, type) {
        el.textContent = text;
        el.className = 'form-status' + (type ? ' is-' + type : '');
    }

    function setBusy(form, busy, idleText) {
        const btn = form.querySelector('.form-submit, .settings-danger-btn');
        if (!btn) return;
        btn.disabled = busy;
        btn.textContent = busy ? 'Please wait…' : idleText;
    }

    function switchTab(name) {
        tabs.forEach(function (tab) {
            const active = tab.getAttribute('data-tab') === name;
            tab.classList.toggle('active', active);
            tab.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        loginForm.hidden = name !== 'login';
        registerForm.hidden = name !== 'register';
        if (name === 'register') {
            authTitle.textContent = 'Create your account.';
            authSubtitle.textContent = 'Join MQA MacLite — it only takes a few seconds.';
        } else {
            authTitle.textContent = 'Welcome back.';
            authSubtitle.textContent = 'Sign in to your MQA MacLite account.';
        }
        setStatus(loginStatus, '', '');
        setStatus(registerStatus, '', '');
    }

    function showAuth() {
        profileView.hidden = true;
        authView.hidden = false;
        if (!MQA.apiEnabled()) {
            notice.textContent = 'Accounts are not available right now. Please try again later.';
            notice.hidden = false;
            loginForm.querySelector('.form-submit').disabled = true;
            registerForm.querySelector('.form-submit').disabled = true;
        }
    }

    function showProfile(user) {
        const initial = String(user.name || user.email || '?').trim().charAt(0).toUpperCase();
        profileAvatar.textContent = initial || '?';
        profileName.textContent = user.name || '';
        profileEmail.textContent = user.email || '';
        const joined = new Date(user.createdAt);
        profileMeta.textContent = isNaN(joined.getTime())
            ? ''
            : 'Member since ' + joined.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
        if (settingsName && document.activeElement !== settingsName) {
            settingsName.value = user.name || '';
        }
        // 资料页里的账号信息
        const auth = MQA.getAuth ? MQA.getAuth() : null;
        if (infoEmail) infoEmail.textContent = user.email || '—';
        if (infoJoined) infoJoined.textContent = formatDate(user.createdAt);
        if (infoId) infoId.textContent = user.id != null ? '#' + user.id : '—';
        if (infoSession) infoSession.textContent = auth && auth.expiresAt ? formatDate(auth.expiresAt) : '—';
        setStatus(loginStatus, '', '');
        setStatus(registerStatus, '', '');
        authView.hidden = true;
        profileView.hidden = false;
    }

    function describeError(error) {
        if (!error) return 'Something went wrong. Please try again.';
        if (error.status === 0) return 'Could not reach the server. Check your connection and try again.';
        return error.message || 'Something went wrong. Please try again.';
    }

    tabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
            switchTab(tab.getAttribute('data-tab'));
        });
    });

    loginForm.addEventListener('submit', function (event) {
        event.preventDefault();
        if (!loginForm.checkValidity()) {
            loginForm.reportValidity();
            return;
        }
        const payload = {
            email: loginForm.elements.email.value.trim(),
            password: loginForm.elements.password.value
        };
        setBusy(loginForm, true, 'Sign in');
        setStatus(loginStatus, '', '');
        MQA.login(payload).then(function (user) {
            loginForm.reset();
            showProfile(user);
        }).catch(function (error) {
            setStatus(loginStatus, describeError(error), 'error');
        }).then(function () {
            setBusy(loginForm, false, 'Sign in');
        });
    });

    registerForm.addEventListener('submit', function (event) {
        event.preventDefault();
        if (!registerForm.checkValidity()) {
            registerForm.reportValidity();
            return;
        }
        const payload = {
            name: registerForm.elements.name.value.trim(),
            email: registerForm.elements.email.value.trim(),
            password: registerForm.elements.password.value
        };
        setBusy(registerForm, true, 'Create account');
        setStatus(registerStatus, '', '');
        MQA.register(payload).then(function (user) {
            registerForm.reset();
            showProfile(user);
        }).catch(function (error) {
            setStatus(registerStatus, describeError(error), 'error');
        }).then(function () {
            setBusy(registerForm, false, 'Create account');
        });
    });

    logoutBtn.addEventListener('click', function () {
        logoutBtn.disabled = true;
        MQA.logout().then(function () {
            logoutBtn.disabled = false;
            switchTab('login');
            showAuth();
        });
    });

    // ---------- 设置分页切换 ----------
    settingsTabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
            const target = tab.getAttribute('data-settings-tab');
            settingsTabs.forEach(function (other) {
                const active = other === tab;
                other.classList.toggle('active', active);
                other.setAttribute('aria-selected', active ? 'true' : 'false');
            });
            settingsPanes.forEach(function (pane) {
                pane.hidden = pane.getAttribute('data-settings-pane') !== target;
            });
        });
    });

    // ---------- 偏好设置开关 ----------
    function renderPrefs() {
        if (!MQA.getPrefs) return;
        const prefs = MQA.getPrefs();
        prefSwitches.forEach(function (input) {
            const key = input.getAttribute('data-pref');
            if (Object.prototype.hasOwnProperty.call(prefs, key)) input.checked = !!prefs[key];
        });
    }

    prefSwitches.forEach(function (input) {
        input.addEventListener('change', function () {
            if (MQA.setPref) MQA.setPref(input.getAttribute('data-pref'), input.checked);
        });
    });
    renderPrefs();

    // ---------- 设置：显示名称 ----------
    nameForm.addEventListener('submit', function (event) {
        event.preventDefault();
        if (!nameForm.checkValidity()) {
            nameForm.reportValidity();
            return;
        }
        const name = settingsName.value.trim();
        if (!name) {
            setStatus(nameStatus, 'Please enter your name.', 'error');
            settingsName.focus();
            return;
        }
        setBusy(nameForm, true, 'Save name');
        setStatus(nameStatus, '', '');
        MQA.updateProfileName(name).then(function (user) {
            showProfile(user);
            setStatus(nameStatus, 'Name updated.', 'success');
        }).catch(function (error) {
            setStatus(nameStatus, describeError(error), 'error');
        }).then(function () {
            setBusy(nameForm, false, 'Save name');
        });
    });

    // ---------- 设置：修改密码 ----------
    passwordForm.addEventListener('submit', function (event) {
        event.preventDefault();
        if (!passwordForm.checkValidity()) {
            passwordForm.reportValidity();
            return;
        }
        const currentPassword = passwordForm.elements.currentPassword.value;
        const newPassword = passwordForm.elements.newPassword.value;
        const confirmPassword = passwordForm.elements.confirmPassword.value;
        if (newPassword !== confirmPassword) {
            setStatus(passwordStatus, 'New passwords do not match.', 'error');
            passwordForm.elements.confirmPassword.focus();
            return;
        }
        setBusy(passwordForm, true, 'Update password');
        setStatus(passwordStatus, '', '');
        MQA.changePassword(currentPassword, newPassword).then(function () {
            passwordForm.reset();
            setStatus(passwordStatus, 'Password updated. Other devices have been signed out.', 'success');
        }).catch(function (error) {
            setStatus(passwordStatus, describeError(error), 'error');
        }).then(function () {
            setBusy(passwordForm, false, 'Update password');
        });
    });

    // ---------- 设置：删除账号 ----------
    deleteForm.addEventListener('submit', function (event) {
        event.preventDefault();
        if (!deleteForm.checkValidity()) {
            deleteForm.reportValidity();
            return;
        }
        if (!window.confirm('Delete your account permanently? This cannot be undone.')) return;
        const password = deleteForm.elements.password.value;
        setBusy(deleteForm, true, 'Deleting…');
        setStatus(deleteStatus, '', '');
        MQA.deleteAccount(password).then(function () {
            deleteForm.reset();
            switchTab('login');
            showAuth();
            setStatus(loginStatus, 'Your account has been deleted.', 'info');
        }).catch(function (error) {
            setStatus(deleteStatus, describeError(error), 'error');
            setBusy(deleteForm, false, 'Delete my account');
        });
    });

    // 启动：先看本地有没有登录态，有的话用服务端校验一下
    const cached = MQA.currentUser();
    if (cached) {
        showProfile(cached);
        MQA.refreshSession().then(function (user) {
            if (user) {
                showProfile(user);
            } else {
                switchTab('login');
                showAuth();
            }
        });
    } else {
        showAuth();
    }
})();
