// 提交软件页：独立页面，登录后显示提交表单和「我的提交」，未登录时提示先登录
(function () {
    'use strict';

    const MQA = window.MQA;
    if (!MQA) return;
    const t = MQA.t;
    const esc = MQA.escapeHtml;

    const authCard = document.getElementById('submit-auth');
    const appSection = document.getElementById('submit-app');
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

    const MAX_ICON = 2 * 1024 * 1024;
    const MAX_SHOT = 4 * 1024 * 1024;
    const MAX_PACKAGE = 24 * 1024 * 1024;
    const IMAGE_TYPE = /^image\/(png|jpeg|webp)$/;

    let editingId = null;
    let editingMode = null; // null | 'submission' (edit pending/rejected) | 'update' (edit an update)
    let updatingSubmissionId = null; // set when creating a new update for a published app
    let submissionsCache = [];
    let updatesCache = [];
    let iconPreviewUrl = '';
    let shotPreviewUrls = [];

    function formatDate(value) {
        const date = new Date(value);
        if (isNaN(date.getTime())) return '—';
        return date.toLocaleDateString(MQA.locale(), { year: 'numeric', month: 'long', day: 'numeric' });
    }

    function setStatus(el, text, type) {
        if (!el) return;
        el.textContent = text;
        el.className = 'form-status' + (type ? ' is-' + type : '');
    }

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

    // ---------- 登录状态切换 ----------
    function showAuthGate() {
        if (authCard) authCard.hidden = false;
        if (appSection) appSection.hidden = true;
    }

    function showApp() {
        if (authCard) authCard.hidden = true;
        if (appSection) appSection.hidden = false;
        loadSubmissions();
    }

    // ---------- 文件预览 ----------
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
        editingMode = null;
        updatingSubmissionId = null;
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

    function fillFormFrom(row) {
        if (!submissionForm || !row) return;
        submissionForm.reset();
        clearPreviewUrls();
        subName.value = row.name || '';
        subTagline.value = row.tagline || '';
        subCategory.value = row.category || 'Utilities';
        subVersion.value = row.version || '';
        subMinMacos.value = row.minMacos || '';
        subDescription.value = row.description || '';
        subDownloadUrl.value = row.downloadUrl || '';
        refreshIconPreview();
        refreshShotsPreview();
        refreshPackageLabel();
        if (subKeepFiles) subKeepFiles.hidden = false;
        if (subCancelEdit) subCancelEdit.hidden = false;
        if (subSubmit) subSubmit.textContent = t('acct.sub.update');
        setStatus(submissionStatus, '', '');
        if (subName && subName.scrollIntoView) subName.scrollIntoView({ behavior: 'smooth', block: 'center' });
        subName.focus();
    }

    function showEditingBanner(text) {
        if (!subEditing) return;
        subEditing.textContent = text;
        subEditing.hidden = false;
    }

    // Edit a pending / rejected submission (goes back into the normal review queue).
    function startEdit(sub) {
        if (!submissionForm || !sub) return;
        editingMode = 'submission';
        editingId = sub.id;
        updatingSubmissionId = null;
        fillFormFrom(sub);
        showEditingBanner(t('acct.sub.editing', { name: sub.name || '' }));
    }

    // Create a staged update for a published app: the current version stays live meanwhile.
    function startUpdate(sub) {
        if (!submissionForm || !sub) return;
        editingMode = null;
        editingId = null;
        updatingSubmissionId = sub.id;
        fillFormFrom(sub);
        showEditingBanner(t('acct.sub.update.editing.new', { name: sub.name || '' }));
    }

    // Edit a rejected / pending update before resubmitting it.
    function startEditUpdate(upd) {
        if (!submissionForm || !upd) return;
        editingMode = 'update';
        editingId = upd.id;
        updatingSubmissionId = null;
        fillFormFrom(upd);
        showEditingBanner(t('acct.sub.update.editing.edit', { name: upd.name || '' }));
    }

    function latestUpdateFor(submissionId) {
        return updatesCache.filter(function (upd) { return upd.submissionId === submissionId; })[0] || null;
    }

    // ---------- 我的提交 ----------
    function describeVerdict(sub) {
        const decision = sub.aiDecision;
        if (!decision) return '';
        const known = ['approve', 'review', 'reject'].indexOf(decision) !== -1;
        const label = known ? t('acct.sub.ai.' + decision) : decision;
        const parts = [t('acct.sub.ai.label'), label];
        if (sub.aiScore != null) parts.push(sub.aiScore + '/100');
        let text = parts.join(' · ');
        if (sub.aiReason) text += ' — ' + sub.aiReason;
        return text;
    }

    function renderSubmissions() {
        if (!mySubmissions) return;
        if (!submissionsCache.length) {
            mySubmissions.innerHTML = '<p class="admin-empty">' + esc(t('acct.sub.mine.empty')) + '</p>';
            return;
        }
        mySubmissions.innerHTML = submissionsCache.map(function (sub) {
            const status = sub.status || 'pending';
            const initial = String(sub.name || '?').trim().charAt(0).toUpperCase() || '?';
            const icon = sub.icon
                ? '<img class="submission-icon" src="' + esc(sub.icon) + '" alt="" loading="lazy">'
                : '<span class="submission-icon submission-icon-placeholder">' + esc(initial) + '</span>';
            const metaParts = [];
            if (sub.version) metaParts.push('v' + sub.version);
            if (sub.category) metaParts.push(categoryLabel(sub.category));
            if (sub.size) metaParts.push(sub.size);
            metaParts.push(t('acct.sub.date', { date: formatDate(sub.createdAt) }));
            const verdict = describeVerdict(sub);
            const ai = verdict
                ? '<p class="submission-ai is-' + esc(sub.aiDecision || '') + '">' + esc(verdict) + '</p>'
                : '';
            const note = sub.adminNote
                ? '<p class="submission-note"><strong>' + esc(t('acct.sub.note.label')) + ':</strong> ' + esc(sub.adminNote) + '</p>'
                : '';
            const actions = [];
            let updateBox = '';
            let extraBadge = '';
            if (status === 'approved') {
                const latest = latestUpdateFor(sub.id);
                const activeUpdate = latest && (latest.status === 'pending' || latest.status === 'rejected') ? latest : null;
                actions.push('<a class="settings-secondary-btn submission-action" href="app.html?slug=' + encodeURIComponent(sub.slug) + '">' + esc(t('acct.sub.view')) + '</a>');
                if (activeUpdate) {
                    const updVerdict = describeVerdict(activeUpdate);
                    extraBadge = ' <span class="sub-status is-' + esc(activeUpdate.status) + '">' + esc(t('acct.sub.update.status.' + activeUpdate.status)) + '</span>';
                    const updNote = activeUpdate.adminNote
                        ? '<p><strong>' + esc(t('acct.sub.update.note.label')) + ':</strong> ' + esc(activeUpdate.adminNote) + '</p>'
                        : '';
                    const updAi = updVerdict ? '<p>' + esc(updVerdict) + '</p>' : '';
                    updateBox = '<div class="submission-update-box' + (activeUpdate.status === 'rejected' ? ' is-rejected' : '') + '">' +
                        '<p><strong>' + esc(t('acct.sub.update.status.' + activeUpdate.status)) + ':</strong> v' + esc(activeUpdate.version || '') + ' · ' + esc(t('acct.sub.date', { date: formatDate(activeUpdate.createdAt) })) + '</p>' +
                        updAi + updNote +
                    '</div>';
                    if (activeUpdate.status === 'rejected') {
                        actions.push('<button type="button" class="settings-secondary-btn submission-action" data-update-edit="' + esc(activeUpdate.id) + '">' + esc(t('acct.sub.edit')) + '</button>');
                    }
                    actions.push('<button type="button" class="settings-secondary-btn submission-action submission-delete" data-update-delete="' + esc(activeUpdate.id) + '">' + esc(t('acct.sub.delete')) + '</button>');
                } else {
                    actions.push('<button type="button" class="settings-secondary-btn submission-action" data-sub-update="' + esc(sub.id) + '">' + esc(t('acct.sub.update.action')) + '</button>');
                }
            } else {
                actions.push('<button type="button" class="settings-secondary-btn submission-action" data-sub-edit="' + esc(sub.id) + '">' + esc(t('acct.sub.edit')) + '</button>');
                actions.push('<button type="button" class="settings-secondary-btn submission-action submission-delete" data-sub-delete="' + esc(sub.id) + '">' + esc(t('acct.sub.delete')) + '</button>');
            }
            return '<article class="submission-row is-' + esc(status) + '">' +
                '<div class="submission-row-head">' + icon +
                    '<div class="submission-row-main">' +
                        '<p class="submission-name">' + esc(sub.name) +
                            ' <span class="sub-status is-' + esc(status) + '">' + esc(t('acct.sub.status.' + status)) + '</span>' + extraBadge +
                        '</p>' +
                        '<p class="submission-meta">' + esc(metaParts.join(' · ')) + '</p>' +
                    '</div>' +
                '</div>' +
                '<p class="submission-tagline">' + esc(sub.tagline) + '</p>' +
                ai + note + updateBox +
                '<div class="submission-actions">' + actions.join('') + '</div>' +
            '</article>';
        }).join('');
    }

    function loadSubmissions() {
        if (!mySubmissions || !MQA.getMySubmissions) return;
        if (!MQA.apiEnabled() || !MQA.currentUser()) {
            submissionsCache = [];
            updatesCache = [];
            renderSubmissions();
            return;
        }
        if (!submissionsCache.length) {
            mySubmissions.innerHTML = '<p class="admin-empty">' + esc(t('acct.sub.mine.loading')) + '</p>';
        }
        MQA.getMySubmissions().then(function (data) {
            submissionsCache = Array.isArray(data.submissions) ? data.submissions : [];
            updatesCache = Array.isArray(data.updates) ? data.updates : [];
            renderSubmissions();
        }).catch(function (error) {
            if (error && error.status === 401) {
                showAuthGate();
                return;
            }
            mySubmissions.innerHTML = '<p class="admin-empty">' + esc(MQA.errorMessage(error)) + '</p>';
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

    // ---------- 表单交互 ----------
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
            if (downloadUrl && !/^https:\/\//i.test(downloadUrl)) {
                setStatus(submissionStatus, t('acct.sub.url.https'), 'error');
                subDownloadUrl.focus();
                return;
            }
            if (downloadUrl) {
                let host = '';
                try { host = new URL(downloadUrl).hostname.toLowerCase(); } catch (e) { host = ''; }
                const allowedHost = host === 'github.com' || host === 'www.github.com' ||
                    host === 'objects.githubusercontent.com' ||
                    host === 'release-assets.githubusercontent.com' ||
                    host === 'raw.githubusercontent.com';
                if (!allowedHost) {
                    setStatus(submissionStatus, t('acct.sub.url.host'), 'error');
                    subDownloadUrl.focus();
                    return;
                }
            }
            let editingRow = null;
            if (editingMode === 'submission' && editingId) {
                editingRow = submissionsCache.filter(function (item) { return item.id === editingId; })[0] || null;
            } else if (editingMode === 'update' && editingId) {
                editingRow = updatesCache.filter(function (item) { return item.id === editingId; })[0] || null;
            } else if (updatingSubmissionId) {
                editingRow = submissionsCache.filter(function (item) { return item.id === updatingSubmissionId; })[0] || null;
            }
            const hasExistingFile = editingRow && (editingRow.file || editingRow.downloadUrl || editingRow.hasFile);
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

            const mode = editingMode;
            const updateTarget = mode === 'update' || !!updatingSubmissionId;
            let request;
            if (mode === 'update') {
                request = MQA.resubmitUpdate(fd, editingId);
            } else if (updatingSubmissionId) {
                request = MQA.submitUpdate(fd, updatingSubmissionId);
            } else {
                request = MQA.submitApp(fd, editingId);
            }
            if (subSubmit) subSubmit.disabled = true;
            setStatus(submissionStatus, t('acct.sub.sending'), '');
            request.then(function (data) {
                const sub = data && data.submission ? data.submission : null;
                const upd = data && data.update ? data.update : null;
                resetSubmissionForm();
                let message;
                if (updateTarget) {
                    message = mode === 'update' ? t('acct.sub.update.updated') : t('acct.sub.update.submitted');
                    if (upd && upd.status === 'approved') message = t('acct.sub.update.approved.live');
                } else {
                    message = mode === 'submission' ? t('acct.sub.updated') : t('acct.sub.submitted');
                    if (sub && sub.status === 'approved') message = t('acct.sub.approved.live');
                }
                setStatus(submissionStatus, message, 'success');
                loadSubmissions();
            }).catch(function (error) {
                if (error && error.status === 401) {
                    showAuthGate();
                    return;
                }
                setStatus(submissionStatus, MQA.errorMessage(error), 'error');
            }).then(function () {
                if (subSubmit) subSubmit.disabled = false;
            });
        });

        if (mySubmissions) {
            mySubmissions.addEventListener('click', function (event) {
                if (!event.target || !event.target.closest) return;
                const updNewBtn = event.target.closest('[data-sub-update]');
                if (updNewBtn) {
                    const id = Number(updNewBtn.getAttribute('data-sub-update'));
                    const sub = submissionsCache.filter(function (item) { return item.id === id; })[0];
                    if (sub) startUpdate(sub);
                    return;
                }
                const editUpdBtn = event.target.closest('[data-update-edit]');
                if (editUpdBtn) {
                    const id = Number(editUpdBtn.getAttribute('data-update-edit'));
                    const upd = updatesCache.filter(function (item) { return item.id === id; })[0];
                    if (upd) startEditUpdate(upd);
                    return;
                }
                const delUpdBtn = event.target.closest('[data-update-delete]');
                if (delUpdBtn) {
                    if (!window.confirm(t('acct.sub.delete.confirm'))) return;
                    const id = Number(delUpdBtn.getAttribute('data-update-delete'));
                    delUpdBtn.disabled = true;
                    MQA.deleteUpdate(id).then(function () {
                        if (editingMode === 'update' && editingId === id) resetSubmissionForm();
                        loadSubmissions();
                    }).catch(function (error) {
                        delUpdBtn.disabled = false;
                        setStatus(submissionStatus, MQA.errorMessage(error), 'error');
                    });
                    return;
                }
                const editBtn = event.target.closest('[data-sub-edit]');
                if (editBtn) {
                    const id = Number(editBtn.getAttribute('data-sub-edit'));
                    const row = submissionsCache.filter(function (item) { return item.id === id; })[0];
                    if (row) startEdit(row);
                    return;
                }
                const delBtn = event.target.closest('[data-sub-delete]');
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

    // ---------- 启动 ----------
    resetSubmissionForm();
    if (MQA.currentUser()) {
        showApp();
        MQA.refreshSession().then(function (user) {
            if (user) showApp();
            else showAuthGate();
        });
    } else {
        showAuthGate();
    }
})();
