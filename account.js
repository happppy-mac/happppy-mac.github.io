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

    // 提交软件
    const submissionForm = document.getElementById('submission-form');
    const submissionStatus = document.getElementById('submission-status');
    const mySubmissions = document.getElementById('my-submissions');
    const subName = document.getElementById('sub-name');
    const subTagline = document.getElementById('sub-tagline');
    const subCategory = document.getElementById('sub-category');
    const subVersion = document.getElementById('sub-version');
    const subMinMacos = document.getElementById('sub-minmacos');
    const subDescription = document.getElementById('sub-description');
    const subIcon = document.getElementById('sub-icon');
    const subIconDrop = document.getElementById('sub-icon-drop');
    const subIconPreview = document.getElementById('sub-icon-preview');
    const subShots = document.getElementById('sub-screenshots');
    const subShotsDrop = document.getElementById('sub-shots-drop');
    const subShotsPreview = document.getElementById('sub-shots-preview');
    const subPackage = document.getElementById('sub-package');
    const subPackageDrop = document.getElementById('sub-package-drop');
    const subPackageName = document.getElementById('sub-package-name');
    const subDownloadUrl = document.getElementById('sub-download-url');
    const subEditing = document.getElementById('sub-editing');
    const subKeepFiles = document.getElementById('sub-keep-files');
    const subSubmit = document.getElementById('sub-submit');
    const subCancelEdit = document.getElementById('sub-cancel-edit');
    let editingId = null;
    let submissionsCache = [];
    let iconPreviewUrl = '';
    let shotPreviewUrls = [];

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

    function showProfile(user) {
        const hashPane = (window.location.hash || '').replace(/^#/, '');
        if (SETTINGS_PANE_NAMES.indexOf(hashPane) !== -1) selectSettingsPane(hashPane, false);
        if (submissionForm && MQA.currentUser()) loadSubmissions();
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
        const payload = {
            name: registerForm.elements.name.value.trim(),
            email: registerForm.elements.email.value.trim(),
            password: registerForm.elements.password.value
        };
        setBusy(registerForm, true, t('acct.tab.register'));
        setStatus(registerStatus, '', '');
        MQA.register(payload).then(function (user) {
            registerForm.reset();
            showProfile(user);
        }).catch(function (error) {
            setStatus(registerStatus, describeError(error), 'error');
        }).then(function () {
            setBusy(registerForm, false, t('acct.tab.register'));
        });
    });

    logoutBtn.addEventListener('click', function () {
        logoutBtn.disabled = true;
        MQA.logout().then(function () {
            logoutBtn.disabled = false;
            resetSubmissionForm();
            submissionsCache = [];
            if (mySubmissions) mySubmissions.innerHTML = '';
            switchTab('login');
            showAuth();
        });
    });

    // ---------- 设置分页切换（记住当前分页，刷新或切换语言后仍停留在这一页） ----------
    const SETTINGS_PANE_NAMES = ['profile', 'preferences', 'submissions', 'password', 'danger'];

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

    // ---------- 用户中心：提交软件 ----------
    const MAX_ICON = 1.5 * 1024 * 1024;
    const MAX_SHOT = 4 * 1024 * 1024;
    const MAX_PACKAGE = 24 * 1024 * 1024;
    const IMAGE_TYPE = /^image\/(png|jpeg|webp)$/;

    function categoryLabel(cat) {
        const key = 'acct.cat.' + cat;
        const label = t(key);
        return label === key ? String(cat || '') : label;
    }

    function formatFileSize(bytes) {
        if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
        if (bytes >= 1024) return Math.max(1, Math.round(bytes / 1024)) + ' KB';
        return bytes + ' B';
    }

    function clearIconPreviewUrl() {
        if (iconPreviewUrl) {
            try { URL.revokeObjectURL(iconPreviewUrl); } catch (e) {}
            iconPreviewUrl = '';
        }
    }

    function clearShotPreviewUrls() {
        shotPreviewUrls.forEach(function (url) {
            try { URL.revokeObjectURL(url); } catch (e) {}
        });
        shotPreviewUrls = [];
    }

    function clearPreviewUrls() {
        clearIconPreviewUrl();
        clearShotPreviewUrls();
    }

    function refreshIconPreview() {
        if (!subIconPreview) return;
        clearIconPreviewUrl();
        const file = subIcon && subIcon.files && subIcon.files[0];
        if (file) {
            iconPreviewUrl = URL.createObjectURL(file);
            subIconPreview.src = iconPreviewUrl;
            subIconPreview.hidden = false;
        } else {
            subIconPreview.hidden = true;
            subIconPreview.removeAttribute('src');
        }
    }

    function refreshShotsPreview() {
        if (!subShotsPreview) return;
        clearShotPreviewUrls();
        const files = subShots && subShots.files ? Array.prototype.slice.call(subShots.files, 0, 5) : [];
        subShotsPreview.innerHTML = '';
        if (!files.length) {
            subShotsPreview.hidden = true;
            return;
        }
        files.forEach(function (file) {
            const img = document.createElement('img');
            shotPreviewUrls.push(URL.createObjectURL(file));
            img.src = shotPreviewUrls[shotPreviewUrls.length - 1];
            img.alt = file.name || '';
            img.loading = 'lazy';
            subShotsPreview.appendChild(img);
        });
        subShotsPreview.hidden = false;
    }

    function refreshPackageLabel() {
        if (!subPackageName) return;
        const file = subPackage && subPackage.files && subPackage.files[0];
        subPackageName.textContent = file
            ? file.name + ' · ' + formatFileSize(file.size)
            : t('acct.sub.package.drop');
    }

    function resetSubmissionForm() {
        editingId = null;
        if (submissionForm) submissionForm.reset();
        clearPreviewUrls();
        refreshIconPreview();
        refreshShotsPreview();
        refreshPackageLabel();
        if (subEditing) subEditing.hidden = true;
        if (subKeepFiles) subKeepFiles.hidden = true;
        if (subCancelEdit) subCancelEdit.hidden = true;
        if (subSubmit) subSubmit.textContent = t('acct.sub.submit');
    }

    function startEdit(sub) {
        if (!submissionForm || !sub) return;
        editingId = sub.id;
        submissionForm.reset();
        clearPreviewUrls();
        subName.value = sub.name || '';
        subTagline.value = sub.tagline || '';
        subCategory.value = sub.category || 'Utilities';
        subVersion.value = sub.version || '';
        subMinMacos.value = sub.minMacos || '';
        subDescription.value = sub.description || '';
        subDownloadUrl.value = sub.downloadUrl || '';
        refreshIconPreview();
        refreshShotsPreview();
        refreshPackageLabel();
        if (subEditing) {
            subEditing.textContent = t('acct.sub.editing', { name: sub.name || '' });
            subEditing.hidden = false;
        }
        if (subKeepFiles) subKeepFiles.hidden = false;
        if (subCancelEdit) subCancelEdit.hidden = false;
        if (subSubmit) subSubmit.textContent = t('acct.sub.update');
        setStatus(submissionStatus, '', '');
        selectSettingsPane('submissions', true);
        if (subName && subName.scrollIntoView) subName.scrollIntoView({ behavior: 'smooth', block: 'center' });
        subName.focus();
    }

    function describeVerdict(sub) {
        const decision = sub.aiDecision;
        if (!decision) return '';
        const key = 'acct.sub.ai.' + decision;
        const known = ['approve', 'review', 'reject'].indexOf(decision) !== -1;
        const label = known ? t(key) : decision;
        const parts = [t('acct.sub.ai.label'), label];
        if (sub.aiScore != null) parts.push(sub.aiScore + '/100');
        let text = parts.join(' · ');
        if (sub.aiReason) text += ' — ' + sub.aiReason;
        return text;
    }

    function renderSubmissions() {
        if (!mySubmissions) return;
        if (!submissionsCache.length) {
            mySubmissions.innerHTML = '<p class="admin-empty">' + MQA.escapeHtml(t('acct.sub.mine.empty')) + '</p>';
            return;
        }
        mySubmissions.innerHTML = submissionsCache.map(function (sub) {
            const status = sub.status || 'pending';
            const initial = String(sub.name || '?').trim().charAt(0).toUpperCase() || '?';
            const icon = sub.icon
                ? '<img class="submission-icon" src="' + MQA.escapeHtml(sub.icon) + '" alt="" loading="lazy">'
                : '<span class="submission-icon submission-icon-placeholder">' + MQA.escapeHtml(initial) + '</span>';
            const metaParts = [];
            if (sub.version) metaParts.push('v' + sub.version);
            if (sub.category) metaParts.push(categoryLabel(sub.category));
            if (sub.size) metaParts.push(sub.size);
            metaParts.push(t('acct.sub.date', { date: formatDate(sub.createdAt) }));
            const verdict = describeVerdict(sub);
            const ai = verdict
                ? '<p class="submission-ai is-' + MQA.escapeHtml(sub.aiDecision || '') + '">' + MQA.escapeHtml(verdict) + '</p>'
                : '';
            const note = sub.adminNote
                ? '<p class="submission-note"><strong>' + MQA.escapeHtml(t('acct.sub.note.label')) + ':</strong> ' + MQA.escapeHtml(sub.adminNote) + '</p>'
                : '';
            const actions = [];
            if (status === 'approved') {
                actions.push('<a class="settings-secondary-btn submission-action" href="app.html?slug=' + encodeURIComponent(sub.slug) + '">' + MQA.escapeHtml(t('acct.sub.view')) + '</a>');
                actions.push('<span class="submission-locked">' + MQA.escapeHtml(t('acct.sub.locked')) + '</span>');
            } else {
                actions.push('<button type="button" class="settings-secondary-btn submission-action" data-sub-edit="' + MQA.escapeHtml(sub.id) + '">' + MQA.escapeHtml(t('acct.sub.edit')) + '</button>');
                actions.push('<button type="button" class="settings-secondary-btn submission-action submission-delete" data-sub-delete="' + MQA.escapeHtml(sub.id) + '">' + MQA.escapeHtml(t('acct.sub.delete')) + '</button>');
            }
            return '<article class="submission-row is-' + MQA.escapeHtml(status) + '">' +
                '<div class="submission-row-head">' + icon +
                    '<div class="submission-row-main">' +
                        '<p class="submission-name">' + MQA.escapeHtml(sub.name) +
                            ' <span class="sub-status is-' + MQA.escapeHtml(status) + '">' + MQA.escapeHtml(t('acct.sub.status.' + status)) + '</span>' +
                        '</p>' +
                        '<p class="submission-meta">' + MQA.escapeHtml(metaParts.join(' · ')) + '</p>' +
                    '</div>' +
                '</div>' +
                '<p class="submission-tagline">' + MQA.escapeHtml(sub.tagline) + '</p>' +
                ai + note +
                '<div class="submission-actions">' + actions.join('') + '</div>' +
            '</article>';
        }).join('');
    }

    function loadSubmissions() {
        if (!mySubmissions || !MQA.getMySubmissions) return;
        if (!MQA.apiEnabled() || !MQA.currentUser()) {
            submissionsCache = [];
            renderSubmissions();
            return;
        }
        if (!submissionsCache.length) {
            mySubmissions.innerHTML = '<p class="admin-empty">' + MQA.escapeHtml(t('acct.sub.mine.loading')) + '</p>';
        }
        MQA.getMySubmissions().then(function (data) {
            submissionsCache = Array.isArray(data.submissions) ? data.submissions : [];
            renderSubmissions();
        }).catch(function (error) {
            mySubmissions.innerHTML = '<p class="admin-empty">' + MQA.escapeHtml(MQA.errorMessage(error)) + '</p>';
        });
    }

    function bindDrop(dropEl, inputEl, onChange) {
        if (!dropEl || !inputEl) return;
        dropEl.addEventListener('click', function () { inputEl.click(); });
        dropEl.addEventListener('keydown', function (event) {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                inputEl.click();
            }
        });
        ['dragenter', 'dragover'].forEach(function (name) {
            dropEl.addEventListener(name, function (event) {
                event.preventDefault();
                dropEl.classList.add('is-drag');
            });
        });
        ['dragleave', 'drop'].forEach(function (name) {
            dropEl.addEventListener(name, function (event) {
                event.preventDefault();
                dropEl.classList.remove('is-drag');
            });
        });
        dropEl.addEventListener('drop', function (event) {
            const files = event.dataTransfer && event.dataTransfer.files;
            if (!files || !files.length) return;
            try {
                inputEl.files = files;
            } catch (e) {
                return;
            }
            onChange();
        });
        inputEl.addEventListener('change', onChange);
    }

    if (submissionForm) {
        bindDrop(subIconDrop, subIcon, refreshIconPreview);
        bindDrop(subShotsDrop, subShots, function () {
            refreshShotsPreview();
            if (subShots.files && subShots.files.length > 5) {
                setStatus(submissionStatus, t('acct.sub.too.many.shots'), 'error');
            }
        });
        bindDrop(subPackageDrop, subPackage, refreshPackageLabel);

        if (subCancelEdit) {
            subCancelEdit.addEventListener('click', function () {
                resetSubmissionForm();
                setStatus(submissionStatus, '', '');
            });
        }

        submissionForm.addEventListener('submit', function (event) {
            event.preventDefault();
            if (!submissionForm.checkValidity()) {
                submissionForm.reportValidity();
                return;
            }
            const name = subName.value.trim();
            const tagline = subTagline.value.trim();
            const description = subDescription.value.trim();
            const downloadUrl = subDownloadUrl.value.trim();
            const icon = subIcon && subIcon.files ? subIcon.files[0] : null;
            const shots = subShots && subShots.files ? Array.prototype.slice.call(subShots.files) : [];
            const pkg = subPackage && subPackage.files ? subPackage.files[0] : null;

            if (name.length < 2) {
                setStatus(submissionStatus, t('acct.sub.name') + '…', 'error');
                subName.focus();
                return;
            }
            if (tagline.length < 4) {
                setStatus(submissionStatus, t('acct.sub.tagline') + '…', 'error');
                subTagline.focus();
                return;
            }
            if (description.length < 20) {
                setStatus(submissionStatus, t('acct.sub.description') + '… (20+)', 'error');
                subDescription.focus();
                return;
            }
            if (icon) {
                if (icon.size > MAX_ICON) { setStatus(submissionStatus, t('acct.sub.icon.big'), 'error'); return; }
                if (icon.type && !IMAGE_TYPE.test(icon.type)) { setStatus(submissionStatus, t('acct.sub.img.type'), 'error'); return; }
            }
            if (shots.length > 5) { setStatus(submissionStatus, t('acct.sub.too.many.shots'), 'error'); return; }
            for (let i = 0; i < shots.length; i += 1) {
                if (shots[i].size > MAX_SHOT) { setStatus(submissionStatus, t('acct.sub.shot.big'), 'error'); return; }
                if (shots[i].type && !IMAGE_TYPE.test(shots[i].type)) { setStatus(submissionStatus, t('acct.sub.img.type'), 'error'); return; }
            }
            if (pkg) {
                if (pkg.size > MAX_PACKAGE) { setStatus(submissionStatus, t('acct.sub.pkg.big'), 'error'); return; }
                if (!/\.(zip|dmg|pkg)$/i.test(pkg.name || '')) { setStatus(submissionStatus, t('acct.sub.pkg.type'), 'error'); return; }
            }
            const editingRow = editingId ? submissionsCache.filter(function (item) { return item.id === editingId; })[0] : null;
            const hasExistingFile = editingRow && (editingRow.file || editingRow.downloadUrl);
            if (!pkg && !downloadUrl && !hasExistingFile) {
                setStatus(submissionStatus, t('acct.sub.required.files'), 'error');
                return;
            }

            const fd = new FormData();
            fd.append('name', name);
            fd.append('tagline', tagline);
            fd.append('category', subCategory.value || 'Utilities');
            fd.append('version', subVersion.value.trim());
            fd.append('min_macos', subMinMacos.value.trim());
            fd.append('description', description);
            fd.append('download_url', downloadUrl);
            if (icon) fd.append('icon', icon);
            shots.forEach(function (shot) { fd.append('screenshots', shot); });
            if (pkg) fd.append('package', pkg);

            const wasEditing = !!editingId;
            if (subSubmit) subSubmit.disabled = true;
            setStatus(submissionStatus, t('acct.sub.sending'), '');
            MQA.submitApp(fd, editingId).then(function (data) {
                const sub = data && data.submission ? data.submission : null;
                resetSubmissionForm();
                let message = wasEditing ? t('acct.sub.updated') : t('acct.sub.submitted');
                if (sub && sub.status === 'approved') message = t('acct.sub.approved.live');
                setStatus(submissionStatus, message, 'success');
                loadSubmissions();
            }).catch(function (error) {
                setStatus(submissionStatus, MQA.errorMessage(error), 'error');
            }).then(function () {
                if (subSubmit) subSubmit.disabled = false;
            });
        });

        if (mySubmissions) {
            mySubmissions.addEventListener('click', function (event) {
                const target = event.target && event.target.closest ? event.target : null;
                if (!target) return;
                const editBtn = target.closest('[data-sub-edit]');
                if (editBtn) {
                    const id = Number(editBtn.getAttribute('data-sub-edit'));
                    const row = submissionsCache.filter(function (item) { return item.id === id; })[0];
                    if (row) startEdit(row);
                    return;
                }
                const delBtn = target.closest('[data-sub-delete]');
                if (delBtn) {
                    if (!window.confirm(t('acct.sub.delete.confirm'))) return;
                    const id = Number(delBtn.getAttribute('data-sub-delete'));
                    delBtn.disabled = true;
                    MQA.deleteSubmission(id).then(function () {
                        if (editingId === id) resetSubmissionForm();
                        loadSubmissions();
                    }).catch(function (error) {
                        delBtn.disabled = false;
                        setStatus(submissionStatus, MQA.errorMessage(error), 'error');
                    });
                }
            });
        }
    }

    // 启动：处理 URL 里的特殊参数，再看本地有没有登录态
    function restoreSession() {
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
            switchTab('login');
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
            switchTab('login');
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
