// 账号页：注册 / 登录 / 退出，登录态由 site-content.js 管理
(function () {
    'use strict';

    const MQA = window.MQA;
    if (!MQA) return;
    const t = MQA.t;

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
    const sessionNote = document.getElementById('session-note');
    const logoutOthersBtn = document.getElementById('logout-others-btn');
    const logoutOthersStatus = document.getElementById('logout-others-status');
    const infoVerified = document.getElementById('info-verified');
    const verifyRow = document.getElementById('verify-row');
    const verifyEmailBtn = document.getElementById('verify-email-btn');
    const verifyStatus = document.getElementById('verify-status');
    const profileNotice = document.getElementById('profile-notice');
    const forgotView = document.getElementById('forgot-view');
    const resetView = document.getElementById('reset-view');
    const forgotForm = document.getElementById('forgot-form');
    const forgotEmail = document.getElementById('forgot-email');
    const forgotStatus = document.getElementById('forgot-status');
    const forgotLink = document.getElementById('forgot-link');
    const forgotBack = document.getElementById('forgot-back');
    const resetForm = document.getElementById('reset-form');
    const resetStatus = document.getElementById('reset-status');
    const resetBack = document.getElementById('reset-back');
    const githubBtn = document.getElementById('github-btn');
    const authDivider = document.getElementById('auth-divider');
    let resetToken = '';
    const saveNameBtn = nameForm ? nameForm.querySelector('.form-submit') : null;
    let savedName = '';

    // 注册人机验证（Cloudflare Turnstile）
    const turnstileContainer = document.getElementById('register-turnstile');
    let turnstileWidgetId = null;

    function turnstileSiteKey() {
        const host = window.location.hostname;
        const isLocal = host === 'localhost' || host === '127.0.0.1';
        // Cloudflare's always-pass test key for local development; real widget key in production.
        return isLocal ? '1x00000000000000000000AA' : '0x4AAAAAAHLLpxyctB01E7XB';
    }

    function renderTurnstile() {
        if (!turnstileContainer || !window.turnstile || turnstileWidgetId !== null) return;
        try {
            turnstileWidgetId = window.turnstile.render(turnstileContainer, {
                sitekey: turnstileSiteKey(),
                theme: 'auto'
            });
        } catch (e) {
            turnstileWidgetId = null;
        }
    }

    function turnstileToken() {
        if (window.turnstile && turnstileWidgetId !== null) {
            try { return window.turnstile.getResponse(turnstileWidgetId) || ''; } catch (e) {}
        }
        const input = registerForm ? registerForm.querySelector('input[name="cf-turnstile-response"]') : null;
        return input ? input.value : '';
    }

    function resetTurnstile() {
        if (window.turnstile && turnstileWidgetId !== null) {
            try { window.turnstile.reset(turnstileWidgetId); } catch (e) {}
        }
    }

    window.onTurnstileLoad = function () {
        renderTurnstile();
    };

    // 注册两步流程：填写信息 → 收邮箱验证码 → 完成注册
    const registerStep1 = document.getElementById('register-step-1');
    const registerStep2 = document.getElementById('register-step-2');
    const registerCode = document.getElementById('register-code');
    const registerVerifyBtn = document.getElementById('register-verify-btn');
    const registerVerifyStatus = document.getElementById('register-verify-status');
    const registerResend = document.getElementById('register-resend');
    const registerBack = document.getElementById('register-back');
    const registerCodeNote = document.getElementById('register-code-note');
    const registerSendBtn = registerForm ? registerForm.querySelector('#register-step-1 .form-submit') : null;
    let signupDraft = null;
    let signupEmail = '';

    function showRegisterStep(step) {
        if (registerStep1) registerStep1.hidden = step !== 1;
        if (registerStep2) registerStep2.hidden = step !== 2;
    }

    function resetRegisterFlow() {
        signupDraft = null;
        signupEmail = '';
        showRegisterStep(1);
        if (registerCode) registerCode.value = '';
        if (registerVerifyStatus) setStatus(registerVerifyStatus, '', '');
    }

    function setSendBusy(busy) {
        if (!registerSendBtn) return;
        registerSendBtn.disabled = busy;
        registerSendBtn.textContent = busy ? t('acct.wait') : t('acct.register.sendcode');
    }

    function requestSignupCode(payload) {
        const token = turnstileToken();
        if (!token) {
            setStatus(registerStatus, t('acct.captcha.wait'), 'error');
            renderTurnstile();
            return;
        }
        const body = Object.assign({}, payload, { turnstileToken: token });
        setSendBusy(true);
        setStatus(registerStatus, '', '');
        MQA.registerStart(body).then(function () {
            resetTurnstile();
            signupDraft = payload;
            signupEmail = payload.email;
            if (registerCodeNote) registerCodeNote.textContent = t('acct.register.sent', { email: payload.email });
            if (registerCode) registerCode.value = '';
            if (registerVerifyStatus) setStatus(registerVerifyStatus, '', '');
            showRegisterStep(2);
            if (registerCode) registerCode.focus();
        }).catch(function (error) {
            resetTurnstile();
            if (error && error.code === 'code_cooldown') {
                // A code was already sent in the last minute: go to the code step instead of looking stuck.
                signupDraft = payload;
                signupEmail = payload.email;
                if (registerCodeNote) registerCodeNote.textContent = t('acct.register.already.sent', { email: payload.email });
                if (registerCode) registerCode.value = '';
                if (registerVerifyStatus) setStatus(registerVerifyStatus, '', '');
                setStatus(registerStatus, '', '');
                showRegisterStep(2);
                if (registerCode) registerCode.focus();
                return;
            }
            setStatus(registerStatus, describeError(error), 'error');
        }).then(function () {
            setSendBusy(false);
        });
    }


    function formatDate(value) {
        const date = new Date(value);
        if (isNaN(date.getTime())) return '—';
        return date.toLocaleDateString(MQA.locale(), { year: 'numeric', month: 'long', day: 'numeric' });
    }

    function setStatus(el, text, type) {
        el.textContent = text;
        el.className = 'form-status' + (type ? ' is-' + type : '');
    }

    function setBusy(form, busy, idleText) {
        const btn = form.querySelector('.form-submit, .settings-danger-btn');
        if (!btn) return;
        btn.disabled = busy;
        btn.textContent = busy ? t('acct.wait') : idleText;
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
            authTitle.textContent = t('acct.register.title');
            authSubtitle.textContent = t('acct.register.subtitle');
            resetRegisterFlow();
            renderTurnstile();
        } else {
            authTitle.textContent = t('acct.welcome.title');
            authSubtitle.textContent = t('acct.welcome.subtitle');
        }
        setStatus(loginStatus, '', '');
        setStatus(registerStatus, '', '');
    }

    function showAuth() {
        profileView.hidden = true;
        if (forgotView) forgotView.hidden = true;
        if (resetView) resetView.hidden = true;
        authView.hidden = false;
        if (!MQA.apiEnabled()) {
            notice.textContent = t('acct.notavailable');
            notice.hidden = false;
            loginForm.querySelector('.form-submit').disabled = true;
            registerForm.querySelector('.form-submit').disabled = true;
        }
    }

    let nextUrl = '';
    try {
        const nextRaw = new URLSearchParams(window.location.search).get('next') || '';
        if (nextRaw) {
            const target = new URL(nextRaw, window.location.href);
            const file = target.pathname.split('/').pop();
            if (target.origin === window.location.origin && /^[a-z0-9-]+\.html$/i.test(file) && file !== 'account.html') {
                nextUrl = target.href;
            }
        }
    } catch (e) { nextUrl = ''; }

    function showProfile(user) {
        if (nextUrl) {
            const target = nextUrl;
            nextUrl = '';
            window.location.href = target;
            return;
        }
        const hashPane = (window.location.hash || '').replace(/^#/, '');
        if (SETTINGS_PANE_NAMES.indexOf(hashPane) !== -1) selectSettingsPane(hashPane, false);
        const initial = String(user.name || user.email || '?').trim().charAt(0).toUpperCase();
        profileAvatar.textContent = initial || '?';
        profileName.textContent = user.name || '';
        profileEmail.textContent = user.email || '';
        const joined = new Date(user.createdAt);
        profileMeta.textContent = isNaN(joined.getTime())
            ? ''
            : t('acct.member.since', { date: formatDate(user.createdAt) });
        savedName = (user.name || '').trim();
        if (settingsName && document.activeElement !== settingsName) {
            settingsName.value = user.name || '';
        }
        refreshNameButton();
        // 资料页里的账号信息
        const auth = MQA.getAuth ? MQA.getAuth() : null;
        if (infoEmail) infoEmail.textContent = user.email || '—';
        if (infoJoined) infoJoined.textContent = formatDate(user.createdAt);
        if (infoId) infoId.textContent = user.id != null ? '#' + user.id : '—';
        if (infoSession) infoSession.textContent = auth && auth.expiresAt ? formatDate(auth.expiresAt) : '—';
        if (infoVerified) {
            infoVerified.textContent = user.emailVerified ? t('acct.verified') : t('acct.unverified');
            infoVerified.className = user.emailVerified ? 'is-verified' : 'is-unverified';
        }
        if (verifyRow) verifyRow.hidden = !!user.emailVerified;
        if (profileNotice && !user.emailVerified) {
            profileNotice.hidden = true;
        }
        if (sessionNote) {
            sessionNote.textContent = auth && auth.expiresAt
                ? t('acct.pw.sessions.note', { date: formatDate(auth.expiresAt) })
                : '';
        }
        setStatus(loginStatus, '', '');
        setStatus(registerStatus, '', '');
        authView.hidden = true;
        profileView.hidden = false;
    }

    function describeError(error) {
        return MQA.errorMessage(error);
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
        setBusy(loginForm, true, t('acct.tab.login'));
        setStatus(loginStatus, '', '');
        MQA.login(payload).then(function (user) {
            loginForm.reset();
            showProfile(user);
        }).catch(function (error) {
            setStatus(loginStatus, describeError(error), 'error');
        }).then(function () {
            setBusy(loginForm, false, t('acct.tab.login'));
        });
    });

    registerForm.addEventListener('submit', function (event) {
        event.preventDefault();
        if (!registerForm.checkValidity()) {
            registerForm.reportValidity();
            return;
        }
        requestSignupCode({
            name: registerForm.elements.name.value.trim(),
            email: registerForm.elements.email.value.trim(),
            password: registerForm.elements.password.value
        });
    });

    if (registerVerifyBtn) {
        registerVerifyBtn.addEventListener('click', function () {
            const code = (registerCode ? registerCode.value : '').replace(/\s+/g, '');
            if (!/^\d{6}$/.test(code)) {
                setStatus(registerVerifyStatus, t('acct.register.code.invalid'), 'error');
                if (registerCode) registerCode.focus();
                return;
            }
            const idle = t('acct.register.verify');
            registerVerifyBtn.disabled = true;
            registerVerifyBtn.textContent = t('acct.wait');
            setStatus(registerVerifyStatus, '', '');
            MQA.registerVerify(signupEmail, code).then(function (user) {
                registerForm.reset();
                resetTurnstile();
                resetRegisterFlow();
                showProfile(user);
            }).catch(function (error) {
                setStatus(registerVerifyStatus, describeError(error), 'error');
                if (registerCode) registerCode.focus();
            }).then(function () {
                registerVerifyBtn.disabled = false;
                registerVerifyBtn.textContent = idle;
            });
        });
    }

    if (registerResend) {
        registerResend.addEventListener('click', function () {
            if (!signupDraft) return;
            setStatus(registerVerifyStatus, '', '');
            requestSignupCode(signupDraft);
        });
    }

    if (registerBack) {
        registerBack.addEventListener('click', function () {
            resetRegisterFlow();
            renderTurnstile();
            if (registerForm.elements.email) registerForm.elements.email.focus();
        });
    }

    logoutBtn.addEventListener('click', function () {
        logoutBtn.disabled = true;
        MQA.logout().then(function () {
            logoutBtn.disabled = false;
            switchTab('login');
            showAuth();
        });
    });

    // ---------- 设置分页切换（记住当前分页，刷新或切换语言后仍停留在这一页） ----------
    const SETTINGS_PANE_NAMES = ['profile', 'preferences', 'password', 'danger'];

    function selectSettingsPane(target, updateHash) {
        if (SETTINGS_PANE_NAMES.indexOf(target) === -1) target = 'profile';
        settingsTabs.forEach(function (tab) {
            const active = tab.getAttribute('data-settings-tab') === target;
            tab.classList.toggle('active', active);
            tab.setAttribute('aria-selected', active ? 'true' : 'false');
            tab.tabIndex = active ? 0 : -1;
        });
        settingsPanes.forEach(function (pane) {
            pane.hidden = pane.getAttribute('data-settings-pane') !== target;
        });
        if (updateHash) {
            try { history.replaceState(null, '', '#' + target); } catch (e) {}
        }
    }

    settingsTabs.forEach(function (tab, index) {
        tab.addEventListener('click', function () {
            selectSettingsPane(tab.getAttribute('data-settings-tab'), true);
        });
        tab.addEventListener('keydown', function (event) {
            let next = -1;
            if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (index + 1) % settingsTabs.length;
            else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = (index - 1 + settingsTabs.length) % settingsTabs.length;
            else if (event.key === 'Home') next = 0;
            else if (event.key === 'End') next = settingsTabs.length - 1;
            if (next === -1) return;
            event.preventDefault();
            settingsTabs[next].focus();
            selectSettingsPane(settingsTabs[next].getAttribute('data-settings-tab'), true);
        });
    });

    function paneFromHash() {
        const hash = (window.location.hash || '').replace(/^#/, '');
        return SETTINGS_PANE_NAMES.indexOf(hash) === -1 ? 'profile' : hash;
    }

    selectSettingsPane(paneFromHash(), false);
    window.addEventListener('hashchange', function () {
        if (MQA.currentUser()) selectSettingsPane(paneFromHash(), false);
    });

    // ---------- 显示 / 隐藏密码 ----------
    document.querySelectorAll('[data-password-toggle]').forEach(function (btn) {
        btn.addEventListener('click', function () {
            const wrap = btn.parentNode;
            const input = wrap ? wrap.querySelector('input') : null;
            if (!input) return;
            const show = input.type === 'password';
            input.type = show ? 'text' : 'password';
            btn.classList.toggle('is-visible', show);
            btn.setAttribute('aria-pressed', show ? 'true' : 'false');
            btn.setAttribute('aria-label', t(show ? 'acct.pw.hide' : 'acct.pw.show'));
        });
    });

    // ---------- 新密码实时检查 ----------
    const newPasswordInput = passwordForm.elements.newPassword;
    const confirmPasswordInput = passwordForm.elements.confirmPassword;
    const checkLength = document.querySelector('.pw-checks li[data-check="length"]');
    const checkMatch = document.querySelector('.pw-checks li[data-check="match"]');

    function refreshPasswordChecks() {
        const next = newPasswordInput.value;
        const again = confirmPasswordInput.value;
        if (checkLength) checkLength.classList.toggle('ok', next.length >= 8);
        if (checkMatch) checkMatch.classList.toggle('ok', again.length > 0 && next === again);
    }
    newPasswordInput.addEventListener('input', refreshPasswordChecks);
    confirmPasswordInput.addEventListener('input', refreshPasswordChecks);

    // ---------- 退出其他设备 ----------
    if (logoutOthersBtn) {
        logoutOthersBtn.addEventListener('click', function () {
            if (!MQA.logoutOtherDevices) return;
            logoutOthersBtn.disabled = true;
            setStatus(logoutOthersStatus, '', '');
            MQA.logoutOtherDevices().then(function () {
                setStatus(logoutOthersStatus, t('acct.pw.sessions.done'), 'success');
            }).catch(function (error) {
                setStatus(logoutOthersStatus, describeError(error), 'error');
            }).then(function () {
                logoutOthersBtn.disabled = false;
            });
        });
    }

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
    function refreshNameButton() {
        if (saveNameBtn) saveNameBtn.disabled = settingsName.value.trim() === savedName;
    }
    settingsName.addEventListener('input', refreshNameButton);

    nameForm.addEventListener('submit', function (event) {
        event.preventDefault();
        if (!nameForm.checkValidity()) {
            nameForm.reportValidity();
            return;
        }
        const name = settingsName.value.trim();
        if (!name) {
            setStatus(nameStatus, t('acct.name.required'), 'error');
            settingsName.focus();
            return;
        }
        setBusy(nameForm, true, t('acct.save.name'));
        setStatus(nameStatus, '', '');
        MQA.updateProfileName(name).then(function (user) {
            showProfile(user);
            setStatus(nameStatus, t('acct.name.updated'), 'success');
        }).catch(function (error) {
            setStatus(nameStatus, describeError(error), 'error');
        }).then(function () {
            setBusy(nameForm, false, t('acct.save.name'));
            refreshNameButton();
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
            setStatus(passwordStatus, t('acct.pw.mismatch'), 'error');
            passwordForm.elements.confirmPassword.focus();
            return;
        }
        setBusy(passwordForm, true, t('acct.pw.update'));
        setStatus(passwordStatus, '', '');
        MQA.changePassword(currentPassword, newPassword).then(function () {
            passwordForm.reset();
            refreshPasswordChecks();
            setStatus(passwordStatus, t('acct.pw.updated'), 'success');
        }).catch(function (error) {
            setStatus(passwordStatus, describeError(error), 'error');
        }).then(function () {
            setBusy(passwordForm, false, t('acct.pw.update'));
        });
    });

    // ---------- 设置：删除账号 ----------
    deleteForm.addEventListener('submit', function (event) {
        event.preventDefault();
        if (!deleteForm.checkValidity()) {
            deleteForm.reportValidity();
            return;
        }
        if (!window.confirm(t('acct.danger.dialog'))) return;
        const password = deleteForm.elements.password.value;
        setBusy(deleteForm, true, t('acct.danger.button'));
        setStatus(deleteStatus, '', '');
        MQA.deleteAccount(password).then(function () {
            deleteForm.reset();
            switchTab('login');
            showAuth();
            setStatus(loginStatus, t('acct.deleted'), 'info');
        }).catch(function (error) {
            setStatus(deleteStatus, describeError(error), 'error');
            setBusy(deleteForm, false, t('acct.danger.button'));
        });
    });

    // ---------- 忘记密码 / 重置密码 / 邮箱验证 / GitHub 登录 ----------
    function showProfileNotice(text, type) {
        if (!profileNotice) return;
        profileNotice.textContent = text;
        profileNotice.className = 'form-status profile-notice' + (type ? ' is-' + type : '');
        profileNotice.hidden = !text;
    }

    function showForgot() {
        profileView.hidden = true;
        authView.hidden = true;
        if (resetView) resetView.hidden = true;
        if (forgotView) forgotView.hidden = false;
        if (forgotEmail && loginForm.elements.email.value) forgotEmail.value = loginForm.elements.email.value.trim();
        setStatus(forgotStatus, '', '');
        if (forgotEmail) forgotEmail.focus();
    }

    function showReset(token) {
        resetToken = token || '';
        profileView.hidden = true;
        authView.hidden = true;
        if (forgotView) forgotView.hidden = true;
        if (resetView) resetView.hidden = false;
        setStatus(resetStatus, '', '');
    }

    if (forgotLink) {
        forgotLink.addEventListener('click', showForgot);
    }
    if (forgotBack) {
        forgotBack.addEventListener('click', function () {
            switchTab('login');
            showAuth();
        });
    }
    if (resetBack) {
        resetBack.addEventListener('click', function () {
            switchTab('login');
            showAuth();
        });
    }

    if (forgotForm) {
        forgotForm.addEventListener('submit', function (event) {
            event.preventDefault();
            if (!forgotForm.checkValidity()) {
                forgotForm.reportValidity();
                return;
            }
            setBusy(forgotForm, true, t('acct.forgot.submit'));
            setStatus(forgotStatus, '', '');
            MQA.forgotPassword(forgotEmail.value.trim()).then(function (data) {
                let html = MQA.escapeHtml(t('acct.forgot.sent'));
                if (data && data.devLink) html += ' <a href="' + MQA.escapeHtml(data.devLink) + '">Local dev link</a>';
                forgotStatus.innerHTML = html;
                forgotStatus.className = 'form-status is-success';
            }).catch(function (error) {
                setStatus(forgotStatus, MQA.errorMessage(error), 'error');
            }).then(function () {
                setBusy(forgotForm, false, t('acct.forgot.submit'));
            });
        });
    }

    if (resetForm) {
        const resetChecks = Array.prototype.slice.call(resetForm.querySelectorAll('.pw-checks li'));
        function refreshResetChecks() {
            const a = resetForm.elements.password.value;
            const b = resetForm.elements.confirm.value;
            resetChecks.forEach(function (li) {
                if (li.getAttribute('data-check') === 'length') li.classList.toggle('ok', a.length >= 8);
                if (li.getAttribute('data-check') === 'match') li.classList.toggle('ok', b.length > 0 && a === b);
            });
        }
        resetForm.elements.password.addEventListener('input', refreshResetChecks);
        resetForm.elements.confirm.addEventListener('input', refreshResetChecks);
        resetForm.addEventListener('submit', function (event) {
            event.preventDefault();
            if (!resetForm.checkValidity()) {
                resetForm.reportValidity();
                return;
            }
            const pw = resetForm.elements.password.value;
            const confirm = resetForm.elements.confirm.value;
            if (pw !== confirm) {
                setStatus(resetStatus, t('acct.pw.mismatch'), 'error');
                return;
            }
            setBusy(resetForm, true, t('acct.reset.submit'));
            setStatus(resetStatus, '', '');
            MQA.resetPassword(resetToken, pw).then(function () {
                resetForm.reset();
                refreshResetChecks();
                setStatus(resetStatus, t('acct.reset.done'), 'success');
            }).catch(function (error) {
                setStatus(resetStatus, MQA.errorMessage(error), 'error');
            }).then(function () {
                setBusy(resetForm, false, t('acct.reset.submit'));
            });
        });
    }

    if (verifyEmailBtn) {
        verifyEmailBtn.addEventListener('click', function () {
            if (!MQA.sendVerifyEmail) return;
            verifyEmailBtn.disabled = true;
            setStatus(verifyStatus, '', '');
            MQA.sendVerifyEmail().then(function (data) {
                let html = MQA.escapeHtml(t('acct.verify.sent'));
                if (data && data.devLink) html += ' <a href="' + MQA.escapeHtml(data.devLink) + '">Local dev link</a>';
                verifyStatus.innerHTML = html;
                verifyStatus.className = 'form-status is-success';
            }).catch(function (error) {
                setStatus(verifyStatus, MQA.errorMessage(error), 'error');
            }).then(function () {
                verifyEmailBtn.disabled = false;
            });
        });
    }

    if (githubBtn) {
        githubBtn.addEventListener('click', function () {
            const back = window.location.href.split('#')[0];
            window.location.href = MQA.apiUrl('/v1/auth/github/start?return=' + encodeURIComponent(back));
        });
        if (MQA.apiEnabled()) {
            MQA.apiRequest('/v1/auth/providers').then(function (data) {
                if (data && data.github) {
                    githubBtn.hidden = false;
                    if (authDivider) authDivider.hidden = false;
                }
            }).catch(function () {});
        }
    }

    function githubErrorMessage(code) {
        if (code === 'github_state') return t('acct.github.error.state');
        if (code === 'github_token') return t('acct.github.error.token');
        if (code === 'github_email') return t('acct.github.error.email');
        return t('acct.github.error.generic');
    }

    // 启动：处理 URL 里的特殊参数，再看本地有没有登录态
    function initialTab() {
        try {
            return new URLSearchParams(window.location.search).get('tab') === 'register' ? 'register' : 'login';
        } catch (e) { return 'login'; }
    }

    function restoreSession() {
        const cached = MQA.currentUser();
        if (cached) {
            showProfile(cached);
            MQA.refreshSession().then(function (user) {
                if (user) {
                    showProfile(user);
                } else {
                    switchTab(initialTab());
                    showAuth();
                }
            });
        } else {
            switchTab(initialTab());
            showAuth();
        }
    }

    (function boot() {
        const search = new URLSearchParams(window.location.search);
        const resetParam = search.get('reset');
        const verifyParam = search.get('verify');
        const hashText = (window.location.hash || '').replace(/^#/, '');
        const hashParams = new URLSearchParams(hashText);
        const oauthToken = hashParams.get('token');
        const oauthError = hashParams.get('error');

        if (resetParam) {
            showReset(resetParam);
            return;
        }

        if (oauthToken) {
            try { history.replaceState(null, '', window.location.pathname + window.location.search); } catch (e) {}
            MQA.adoptToken(oauthToken).then(function (user) {
                showProfile(user);
            }).catch(function (error) {
                switchTab('login');
                showAuth();
                setStatus(loginStatus, MQA.errorMessage(error), 'error');
            });
            return;
        }

        if (oauthError) {
            try { history.replaceState(null, '', window.location.pathname + window.location.search); } catch (e) {}
            switchTab(initialTab());
            showAuth();
            setStatus(loginStatus, githubErrorMessage(oauthError), 'error');
            return;
        }

        if (verifyParam) {
            try { history.replaceState(null, '', window.location.pathname + window.location.search); } catch (e) {}
            MQA.verifyEmail(verifyParam).then(function () {
                if (MQA.currentUser()) {
                    restoreSession();
                    showProfileNotice(t('acct.verify.verified'), 'success');
                } else {
                    switchTab('login');
                    showAuth();
                    setStatus(loginStatus, t('acct.verify.verified'), 'success');
                }
            }).catch(function () {
                restoreSession();
                setStatus(loginStatus, t('acct.verify.failed'), 'error');
            });
            return;
        }

        restoreSession();
    })();
})();
