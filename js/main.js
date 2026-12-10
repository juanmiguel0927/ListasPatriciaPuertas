// Inicialización de la aplicación, delegación de eventos y registro de Service Worker

function setupEventListeners() {
    const on = (id, ev, fn) => ui[id]?.addEventListener(ev, fn);

    on('searchBox', 'input', () => debounce(renderTable, 300));
    on('viewPlatformBtn', 'click', () => {
        showAttendanceColumns = false;
        ui.viewPlatformBtn.classList.add('active');
        ui.viewAttendanceBtn.classList.remove('active');
        renderTable();
    });
    on('viewAttendanceBtn', 'click', () => {
        showAttendanceColumns = !showAttendanceColumns;
        ui.viewAttendanceBtn.classList.toggle('active', showAttendanceColumns);
        ui.viewPlatformBtn.classList.toggle('active', !showAttendanceColumns);
        renderTable();
    });
    on('toggleLogrosPanelBtn', 'click', () => {
        const isHidden = ui.logrosConfigPanel.classList.toggle('hidden');
        ui.toggleLogrosPanelBtn.classList.toggle('active', !isHidden);
        if (!isHidden) syncLogrosPanelUI();
    });
    on('logrosConfigPanel', 'input', e => {
        if (!e.target.classList.contains('logros-cfg-input') || !activeCourse) return;
        ensureCourseData(activePeriod, activeCourse);
        const cfg = gradesData[activePeriod][activeCourse].logrosConfig;
        cfg[e.target.dataset.logroSlot][e.target.dataset.logroNivel] = e.target.value.trim();
        saveGradesData(false);
        renderTable();
    });
    on('logrosCalcMode', 'change', e => {
        if (!activeCourse) return;
        ensureCourseData(activePeriod, activeCourse);
        gradesData[activePeriod][activeCourse].logrosConfig.mode = e.target.value;
        saveGradesData(false);
        renderTable();
    });
    on('applyLogrosToAllBtn', 'click', () => {
        if (!activeCourse) return;
        ensureCourseData(activePeriod, activeCourse);
        const courseData = gradesData[activePeriod][activeCourse];
        (allStudentsData[activeCourse] || []).forEach(s => {
            ensureStudentData(activePeriod, activeCourse, s);
            const sd = courseData[s];
            ['L1', 'L2', 'L3'].forEach(slot => {
                sd.logros[slot] = '';
                const code = getEffectiveLogroCode(courseData, sd, slot);
                if (code) sd.logros[slot] = code;
                else delete sd.logros[slot];
            });
        });
        saveGradesData(true);
        showMessage('Códigos de logros aplicados según el desempeño.', 'success');
    });
    on('clearLogrosManualBtn', 'click', () => {
        if (!activeCourse) return;
        ensureCourseData(activePeriod, activeCourse);
        pushUndoState('Restablecer logros');
        const courseData = gradesData[activePeriod][activeCourse];
        (allStudentsData[activeCourse] || []).forEach(s => {
            if (courseData[s]?.logros) courseData[s].logros = {};
        });
        saveGradesData(true);
        showMessage('Logros restablecidos al cálculo automático.', 'success');
    });
    on('copyLogrosToGradeBtn', 'click', () => {
        if (!activeCourse) return;
        const match = activeCourse.match(/^(\d+)/);
        if (!match) return showMessage('No se pudo detectar el grado del curso actual.', 'error');
        const gradePrefix = match[1];
        const siblings = Object.keys(allStudentsData).filter(c => c.startsWith(gradePrefix) && /^\d+/.exec(c)?.[0] === gradePrefix);
        ensureCourseData(activePeriod, activeCourse);
        const sourceCfg = JSON.parse(JSON.stringify(gradesData[activePeriod][activeCourse].logrosConfig));
        pushUndoState(`Copiar logros a grado ${gradePrefix}°`);
        siblings.forEach(c => {
            ensureCourseData(activePeriod, c);
            gradesData[activePeriod][c].logrosConfig = JSON.parse(JSON.stringify(sourceCfg));
        });
        saveGradesData(false);
        showMessage(`Códigos de logros copiados a todo ${gradePrefix}° (${siblings.join(', ')}).`, 'success');
    });

    // Deshacer (botón + Ctrl+Z)
    on('undoBtn', 'click', performUndo);
    document.addEventListener('keydown', e => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
            const tag = document.activeElement?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA') return;
            e.preventDefault();
            performUndo();
        }
    });

    // Filtros rápidos
    on('quickFilterBar', 'click', e => {
        const btn = e.target.closest('.filter-chip');
        if (!btn) return;
        activeTableFilter = btn.dataset.filter || 'all';
        ui.quickFilterBar.querySelectorAll('.filter-chip').forEach(b => b.classList.toggle('active', b === btn));
        renderTable();
    });

    // Integración SISMAC (Copiar / Pegar)
    on('sismacSyncBtn', 'click', () => {
        if (ui.sismacCourseName) ui.sismacCourseName.textContent = `${activeCourse || '—'} · ${activePeriod || ''}`;
        ui.sismacModal.classList.add('active');
    });
    on('sismacCopyAllBtn', 'click', copySismacAllOneCommand);
    on('sismacCopyNotesBtn', 'click', copySismacNotesMatrix);
    on('sismacCopyLogrosBtn', 'click', copySismacStudentLogros);
    on('sismacCopyLogros3x4Btn', 'click', copySismacLogros3x4);
    on('sismacCopyAuBtn', 'click', copySismacAbsences);
    on('sismacPasteNotesBtn', 'click', () => pasteFromClipboardToApp('notes'));
    on('sismacPasteLogrosBtn', 'click', () => pasteFromClipboardToApp('logros'));
    on('sismacCopyBookmarkletBtn', 'click', copySismacBookmarklet);

    // Compartir en Modo Solo Lectura
    on('shareReadOnlyBtn', 'click', openShareModal);
    on('shareModal', 'change', e => {
        if (e.target.name === 'share-scope') updateShareModalUI();
    });
    on('shareCopyLinkBtn', 'click', copyShareLink);
    on('shareWhatsAppBtn', 'click', shareLinkViaWhatsApp);
    on('shareDownloadHtmlBtn', 'click', downloadReadOnlyHtmlReport);
    on('enterLocalReadOnlyBtn', 'click', () => {
        setReadOnlyMode(true, false);
        ui.shareModal.classList.remove('active');
        showMessage('Modo Solo Lectura activado.', 'success');
    });
    on('exitReadOnlyBtn', 'click', () => {
        showPasswordConfirm('Salir de Modo Solo Lectura', () => {
            setReadOnlyMode(false, false);
            showMessage('Modo edición restaurado.', 'success');
        });
    });

    // Nube Firebase Auth + Sync
    on('cloudSyncBadge', 'click', () => {
        if (isSharedLinkView) return;
        updateCloudAuthModalUI();
        ui.cloudAuthModal?.classList.add('active');
    });
    on('cloudLoginBtn', 'click', handleCloudLogin);
    on('cloudLogoutBtn', 'click', handleCloudLogout);
    on('cloudManualSyncBtn', 'click', handleManualCloudSync);
    document.getElementById('cloudPasswordInput')?.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); handleCloudLogin(); }
    });
    on('darkModeToggle', 'change', () => {
        localStorage.setItem('darkMode', ui.darkModeToggle.checked);
        applyTheme(ui.darkModeToggle.checked);
        calculateAndDisplayStats();
    });

    on('settingsBtn', 'click', () => {
        ui.professorNameInput.value = appSettings.professor;
        ui.subjectNameInput.value = appSettings.subject;
        ui.cognitivePercentage.value = appSettings.percentages.cognitive;
        ui.proceduralPercentage.value = appSettings.percentages.procedural;
        ui.attitudinalPercentage.value = appSettings.percentages.attitudinal;
        ui.cognitiveCount.value = appSettings.gradeStructure.cognitive;
        ui.proceduralCount.value = appSettings.gradeStructure.procedural;
        ui.attitudinalCount.value = appSettings.gradeStructure.attitudinal;
        if (ui.currentPinInput) ui.currentPinInput.value = '';
        if (ui.newPinInput) ui.newPinInput.value = '';
        if (ui.confirmPinInput) ui.confirmPinInput.value = '';
        renderPeriodsList();
        ui.courseVisibilityList.innerHTML = '';
        Object.keys(allStudentsData).sort().forEach(c => {
            const safeCourse = escapeHtml(c);
            ui.courseVisibilityList.innerHTML += `<label class="flex items-center gap-2"><input type="checkbox" value="${safeCourse}" class="form-checkbox h-4 w-4 text-blue-600" ${!appSettings.hiddenCourses?.includes(c) ? 'checked' : ''}><span>${safeCourse}</span></label>`;
        });
        ui.settingsModal.classList.add('active');
    });

    on('addPeriodBtn', 'click', addPeriod);
    on('newPeriodName', 'keydown', e => {
        if (e.key === 'Enter') {
            e.preventDefault();
            addPeriod();
        }
    });
    on('changePinBtn', 'click', handleChangePin);

    on('todayBtn', 'click', () => {
        const dayName = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'][new Date().getDay()] || 'Lunes';
        const c = (schedulesByPeriod[activePeriod] || {})[dayName]?.find(c => !appSettings.hiddenCourses?.includes(c));
        if (c) {
            switchCourse(c);
            showMessage(`Cambiando a ${c}`, 'success');
        } else {
            showMessage('Sin clases hoy.', 'error');
        }
    });

    on('periodSelector', 'change', e => {
        activePeriod = appSettings.activePeriod = e.target.value;
        if (typeof syncActivePeriodSettings === 'function') syncActivePeriodSettings();
        if (!schedulesByPeriod[activePeriod]) {
            schedulesByPeriod[activePeriod] = JSON.parse(JSON.stringify(schedulesByPeriod['Periodo 1'] || baseScheduleP1));
            saveSchedulesData();
        }
        saveSettings(true);
        generateTabs();
        const valid = getActiveCoursesForPeriod(activePeriod);
        if (!valid.includes(activeCourse)) {
            activeCourse = valid.find(c => !appSettings.hiddenCourses.includes(c)) || valid[0];
        }
        switchCourse(activeCourse);
    });

    // Delegación de eventos en título de curso
    on('courseTitle', 'click', e => {
        const target = e.target.closest('[data-action]');
        if (!target) return;
        if (target.dataset.action === 'manage-course') showCourseManagementModal();
        else if (target.dataset.action === 'general-obs') showGeneralObsModal();
    });

    // Delegación de eventos en tabla principal (sin onclick inline)
    on('attendanceTableContainer', 'click', e => {
        const actionEl = e.target.closest('[data-action]');
        if (actionEl) {
            const { action, student, field, label, group, date, status } = actionEl.dataset;
            if (action === 'group-grade') return showGroupGradeModal(field, label);
            if (action === 'grade-note') return showGradeNoteModal(group);
            if (action === 'date-note') return showDateNoteModal(date);
            if (action === 'mark-all-attendance') {
                const parsedStatus = status === 'true' ? true : status === 'false' ? false : status;
                return markAllAttendance(date, parsedStatus);
            }
            if (action === 'manage-course') return showCourseManagementModal();
            if (action === 'observations') return showObservationsModal(student);
            if (action === 'bulletin') return showBulletinModal(student);
            if (action === 'report') return showStudentReportModal(student);
            if (action === 'grades') return showGradesModal(student);
        }

        const tr = e.target.closest('tr');
        if (tr && tr.parentElement.tagName === 'TBODY') {
            ui.attendanceTableContainer.querySelector('tr.row-selected')?.classList.remove('row-selected');
            tr.classList.add('row-selected');
        }
        const lc = e.target.closest('.logro-cell');
        if (lc) enableLogroEdit(lc);
        const gc = e.target.closest('.grade-cell');
        if (gc) enableEdit(gc);
        const ab = e.target.closest('.attendance-box');
        if (ab) updateAttendance(ab);
    });

    // Delegación de eventos en historiales y listas de modales
    on('genObsHistory', 'click', e => {
        const delBtn = e.target.closest('[data-action="delete-global-note"]');
        if (delBtn) deleteGlobalNote(delBtn.dataset.timestamp);
    });

    on('studentManagementList', 'click', e => {
        const delBtn = e.target.closest('[data-action="delete-student"]');
        if (delBtn) deleteStudent(delBtn.dataset.student);
    });

    on('obsHistory', 'click', e => {
        const actionBtn = e.target.closest('[data-action]');
        if (!actionBtn) return;
        const { action, student, timestamp } = actionBtn.dataset;
        if (action === 'edit-obs') requestEditObservation(student, timestamp);
        else if (action === 'delete-obs') requestDeleteObservation(student, timestamp);
    });

    // Cierre universal de todos los modales
    document.querySelectorAll('.modal-overlay').forEach(m => {
        m.addEventListener('click', e => {
            if (e.target === m) {
                m.classList.remove('active');
                if (m.id === 'voiceGradeModal') isRecognitionSessionActive = false;
            }
        });
    });

    document.querySelectorAll('.close-modal-btn').forEach(btn => {
        btn.addEventListener('click', e => {
            e.target.closest('.modal-overlay').classList.remove('active');
            if (e.target.closest('#voiceGradeModal')) isRecognitionSessionActive = false;
        });
    });

    on('studentCountBtn', 'click', showStudentCountModal);
    on('lockBtn', 'click', () => {
        ui.lockScreen.classList.add('active');
        ui.lockPassword.value = '';
        ui.lockPassword.focus();
    });
    on('unlockBtn', 'click', () => {
        if (verifyPin(ui.lockPassword.value)) {
            ui.lockScreen.classList.remove('active');
            ui.lockError.classList.add('hidden');
        } else {
            ui.lockError.classList.remove('hidden');
        }
    });
    on('lockPassword', 'keydown', e => { if (e.key === 'Enter') ui.unlockBtn.click(); });
    on('detailedStatsBtn', 'click', showDetailedStats);

    // Boletín individual: botones PNG y PDF conectados
    on('downloadPngBtn', 'click', downloadCurrentBulletinPng);
    on('downloadPdfBtn', 'click', downloadCurrentBulletinPdf);

    // Empaquetar ZIP: respeta alumnos seleccionados (o todo el curso si no hay selección)
    on('generateBatchZipBtn', 'click', () => {
        const selected = Array.from(document.querySelectorAll('#studentSelectionCheckboxes input:checked')).map(cb => cb.value);
        const students = selected.length ? selected : (allStudentsData[activeCourse] || []);
        createPdfHelper([{ courseName: activeCourse, students }], true);
    });

    on('saveObs', 'click', () => {
        const s = ui.obsStudentName.textContent;
        const t = ui.obsTextarea.value.trim();
        if (t && s) {
            ensureStudentData(activePeriod, activeCourse, s);
            gradesData[activePeriod][activeCourse][s].observations.push({ text: t, timestamp: new Date().toISOString() });
            saveGradesData(false);
            ui.obsTextarea.value = '';
            showObservationsModal(s);
        }
    });

    on('saveGenObs', 'click', () => {
        const t = ui.genObsTextarea.value.trim();
        if (t) {
            const d = new Date();
            globalNotes.push({
                text: t,
                date: d.toLocaleDateString('es-CO'),
                time: d.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }),
                room: activeCourse,
                timestamp: d.getTime()
            });
            saveGlobalNotesData();
            ui.genObsTextarea.value = '';
            showGeneralObsModal();
        }
    });

    on('saveGrades', 'click', () => {
        const s = ui.gradesModal.dataset.student;
        if (s) {
            let ok = true;
            ui.gradesGrid.querySelectorAll('input[data-field]').forEach(i => {
                if (!updateGrade(s, i.dataset.field, i.value, null)) ok = false;
            });
            if (ok) {
                ui.gradesModal.classList.remove('active');
                renderTable();
                showMessage('Notas guardadas.', 'success');
            }
        }
    });

    on('confirmPasswordBtn', 'click', () => ui.passwordInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })));

    on('saveEditObs', 'click', () => {
        const { student, timestamp } = ui.editObsModal.dataset;
        const nt = ui.editObsTextarea.value.trim();
        const o = gradesData[activePeriod]?.[activeCourse]?.[student]?.observations?.find(o => o.timestamp === timestamp);
        if (o) {
            o.text = nt;
            saveGradesData(false);
            ui.editObsModal.classList.remove('active');
            showObservationsModal(student);
        }
    });

    on('saveSettingsBtn', 'click', () => {
        appSettings.professor = ui.professorNameInput.value;
        appSettings.subject = ui.subjectNameInput.value;
        const newPct = {
            cognitive: parseInt(ui.cognitivePercentage.value, 10) || 0,
            procedural: parseInt(ui.proceduralPercentage.value, 10) || 0,
            attitudinal: parseInt(ui.attitudinalPercentage.value, 10) || 0
        };
        if (newPct.cognitive + newPct.procedural + newPct.attitudinal !== 100) {
            return showMessage('La suma de porcentajes debe ser 100.', 'error');
        }
        const newGs = {
            cognitive: Math.max(1, parseInt(ui.cognitiveCount.value, 10) || DEFAULT_GRADE_STRUCTURE.cognitive),
            procedural: Math.max(1, parseInt(ui.proceduralCount.value, 10) || DEFAULT_GRADE_STRUCTURE.procedural),
            attitudinal: Math.max(1, parseInt(ui.attitudinalCount.value, 10) || DEFAULT_GRADE_STRUCTURE.attitudinal)
        };
        const np = [];
        document.querySelectorAll('#periodsList > div').forEach(r => {
            const nameInput = r.querySelector('.period-name-input');
            const oldName = nameInput.dataset.oldName;
            const n = nameInput.value.trim();
            if (n) {
                if (oldName && oldName !== n && appSettings.periodConfigs?.[oldName]) {
                    appSettings.periodConfigs[n] = appSettings.periodConfigs[oldName];
                    delete appSettings.periodConfigs[oldName];
                    if (activePeriod === oldName) activePeriod = appSettings.activePeriod = n;
                }
                np.push({
                    name: n,
                    start: r.querySelector('.period-start-input').value,
                    end: r.querySelector('.period-end-input').value
                });
            }
        });
        appSettings.periods = np;
        if (!appSettings.periods.find(p => p.name === activePeriod)) {
            activePeriod = appSettings.activePeriod = appSettings.periods[0]?.name;
        }
        // Guardar estructura de columnas y porcentajes solo para el periodo activo (los demás conservan su configuración o el estándar N1-N3)
        setPeriodConfig(activePeriod, newGs, newPct);
        appSettings.hiddenCourses = Array.from(document.querySelectorAll('#courseVisibilityList input:not(:checked)')).map(cb => cb.value);
        saveSettings();
        setupPeriodSelector();
        ui.settingsModal.classList.remove('active');
        generateTabs();
        switchCourse(activeCourse);
    });

    on('saveDateNote', 'click', () => {
        const ds = ui.dateNoteModal.dataset.date;
        const t = ui.dateNoteTextarea.value.trim();
        if (ds) {
            ensureCourseData(activePeriod, activeCourse);
            gradesData[activePeriod][activeCourse].dateNotes[ds] = t;
            saveGradesData(true);
            ui.dateNoteModal.classList.remove('active');
        }
    });

    on('saveGradeNote', 'click', () => {
        const g = ui.gradeNoteModal.dataset.noteGroup;
        const t = ui.gradeNoteTextarea.value.trim();
        if (g) {
            ensureCourseData(activePeriod, activeCourse);
            const n = gradesData[activePeriod][activeCourse].columnNotes;
            if (['C', 'P', 'A'].includes(g[0]) && !isNaN(g.substring(1))) {
                n['C' + g.substring(1)] = t;
                n['P' + g.substring(1)] = t;
                n['A' + g.substring(1)] = t;
            } else {
                n[g] = t;
            }
            saveGradesData(true);
            ui.gradeNoteModal.classList.remove('active');
        }
    });

    on('rankingBtn', 'click', showRankingModal);

    on('bulletinBtn', 'click', () => {
        ui.studentSelectionCheckboxes.innerHTML = allStudentsData[activeCourse]?.map(s => `<label class="flex items-center gap-2"><input type="checkbox" value="${escapeHtml(s)}" class="form-checkbox h-4 w-4"><span>${escapeHtml(s)}</span></label>`).join('') || '';
        const ac = getActiveCoursesForPeriod(activePeriod);
        ui.bulletinCourseSelectionCheckboxes.innerHTML = Object.keys(allStudentsData)
            .filter(c => !appSettings.hiddenCourses?.includes(c) && ac.includes(c))
            .map(c => `<label class="flex items-center gap-2"><input type="checkbox" value="${escapeHtml(c)}" class="form-checkbox h-4 w-4"><span>${escapeHtml(c)}</span></label>`)
            .join('');
        ui.bulletinSelectionModal.classList.add('active');
    });

    on('exportCsvBtn', 'click', () => {
        ui.courseSelectionCheckboxes.innerHTML = Object.keys(allStudentsData)
            .filter(c => !appSettings.hiddenCourses?.includes(c) && getActiveCoursesForPeriod(activePeriod).includes(c))
            .map(c => `<label class="flex items-center gap-2"><input type="checkbox" value="${escapeHtml(c)}" class="form-checkbox h-4 w-4"><span>${escapeHtml(c)}</span></label>`)
            .join('');
        ui.exportModal.classList.add('active');
    });

    on('voiceInputBtn', 'click', () => {
        ui.voiceCourseSelector.innerHTML = Object.keys(allStudentsData)
            .filter(c => !appSettings.hiddenCourses?.includes(c) && getActiveCoursesForPeriod(activePeriod).includes(c))
            .map(c => `<option value="${escapeHtml(c)}" ${c === activeCourse ? 'selected' : ''}>${escapeHtml(c)}</option>`)
            .join('');
        populateVoiceModal();
        ui.voiceGradeModal.classList.add('active');
    });

    on('voiceListenBtn', 'click', () => {
        isRecognitionSessionActive = !isRecognitionSessionActive;
        if (isRecognitionSessionActive) recognition?.start();
        else recognition?.stop();
    });
    on('voiceCourseSelector', 'change', populateVoiceModal);
    on('voiceModeSelector', 'click', e => {
        if (e.target.tagName === 'BUTTON') {
            ui.voiceModeSelector.querySelector('.active')?.classList.remove('active');
            e.target.classList.add('active');
            voiceGradingMode = e.target.dataset.mode;
        }
    });

    on('dataManagementBtn', 'click', () => {
        if (ui.newSchoolYearInput) ui.newSchoolYearInput.value = new Date().getFullYear() + 1;
        ui.dataManagementModal.classList.add('active');
        if (typeof loadCloudSnapshotsList === 'function') loadCloudSnapshotsList();
    });
    document.getElementById('createCloudSnapshotBtn')?.addEventListener('click', () => {
        if (typeof createCloudSnapshot === 'function') createCloudSnapshot('Manual');
    });
    document.getElementById('refreshCloudSnapshotsBtn')?.addEventListener('click', () => {
        if (typeof loadCloudSnapshotsList === 'function') loadCloudSnapshotsList();
    });
    document.getElementById('cloudSnapshotsList')?.addEventListener('click', e => {
        const btn = e.target.closest('[data-action="restore-cloud-snapshot"]');
        if (btn && typeof restoreCloudSnapshot === 'function') {
            restoreCloudSnapshot(btn.dataset.snapshotId);
        }
    });
    on('startNewYearBtn', 'click', () => {
        const yearVal = ui.newSchoolYearInput?.value;
        const opt = document.querySelector('input[name="new-year-courses"]:checked')?.value || 'empty_courses';
        const autoBackup = ui.newYearAutoBackup?.checked ?? true;
        startNewSchoolYear(yearVal, opt, autoBackup);
    });
    on('exportJsonBtn', 'click', exportBackupJson);
    on('importJsonBtn', 'click', () => ui.importJsonFile.click());
    on('importJsonFile', 'change', e => importBackupJson(e.target.files[0], e.target));

    on('printStudentReportBtn', 'click', () => window.print());
    on('addStudentBtn', 'click', () => {
        const n = formatStudentName(ui.newStudentName.value);
        if (n && !allStudentsData[activeCourse].includes(n)) {
            allStudentsData[activeCourse].push(n);
            allStudentsData[activeCourse].sort();
            saveStudentsData(false);
            ui.newStudentName.value = '';
            showCourseManagementModal();
            renderTable();
        }
    });

    on('saveGroupGrade', 'click', () => {
        const f = ui.groupGradeModal.dataset.field;
        const g = ui.groupGradeInput.value;
        document.querySelectorAll('.student-checkbox:checked').forEach(cb => updateGrade(cb.value, f, g, null));
        ui.groupGradeModal.classList.remove('active');
        renderTable();
        showMessage('Aplicado.', 'success');
    });

    on('advancedCleanBtn', 'click', openAdvancedDeleteModal);
    on('confirmAdvancedDeleteBtn', 'click', handleAdvancedDelete);
    on('advancedDeleteModal', 'change', e => {
        if (e.target.classList.contains('adv-grade-group')) {
            const group = e.target.dataset.gradeGroup;
            ui.advancedDeleteModal.querySelectorAll(`.adv-grade-comp[data-group="${group}"]`)
                .forEach(cb => cb.checked = e.target.checked);
        } else if (e.target.classList.contains('adv-grade-comp')) {
            const group = e.target.dataset.group;
            const allInGroup = Array.from(ui.advancedDeleteModal.querySelectorAll(`.adv-grade-comp[data-group="${group}"]`));
            const groupToggle = ui.advancedDeleteModal.querySelector(`.adv-grade-group[data-grade-group="${group}"]`);
            if (groupToggle) groupToggle.checked = allInGroup.length > 0 && allInGroup.every(cb => cb.checked);
        }
        updateAdvancedDeleteUI();
    });
    on('advancedDeleteModal', 'click', e => {
        if (e.target.id === 'advSelectAllCourses') {
            ui.advancedDeleteModal.querySelectorAll('.adv-course-check').forEach(cb => cb.checked = true);
            updateAdvancedDeleteUI();
        } else if (e.target.id === 'advClearAllCourses') {
            ui.advancedDeleteModal.querySelectorAll('.adv-course-check').forEach(cb => cb.checked = false);
            updateAdvancedDeleteUI();
        }
    });

    on('importStudentsBtn', 'click', () => openBulkStudentsModal('single'));
    on('importFile', 'change', e => importStudentsTxt(e.target.files, e.target));
    on('bulkLoadFileSingleBtn', 'click', () => ui.importFile.click());
    on('bulkLoadFileMultiBtn', 'click', () => ui.importFile.click());

    on('bulkStudentsModal', 'click', e => {
        const tabBtn = e.target.closest('[data-bulk-tab]');
        if (tabBtn) return switchBulkStudentsTab(tabBtn.dataset.bulkTab);
        const delCourse = e.target.closest('[data-action="delete-course"]');
        if (delCourse) return deleteExistingCourse(delCourse.dataset.course);
    });

    on('bulkImportSingleBtn', 'click', () => {
        const course = ui.bulkCourseSelector.value;
        const mode = document.querySelector('input[name="bulk-single-mode"]:checked')?.value || 'append';
        importSingleCourseStudents(course, ui.bulkSingleTextarea.value, mode);
    });

    on('bulkImportMultiBtn', 'click', () => {
        const mode = document.querySelector('input[name="bulk-multi-mode"]:checked')?.value || 'merge';
        importMultiCourseStudents(ui.bulkMultiTextarea.value, mode);
    });

    on('createCourseBtn', 'click', () => {
        if (createNewCourse(ui.newCourseNameInput.value, ui.newCourseDaySelect.value)) {
            ui.newCourseNameInput.value = '';
            renderBulkStudentsModal();
        }
    });
    on('newCourseNameInput', 'keydown', e => {
        if (e.key === 'Enter') {
            e.preventDefault();
            ui.createCourseBtn.click();
        }
    });

    on('editScheduleBtn', 'click', () => {
        ui.scheduleGrid.innerHTML = '';
        ui.schedulePeriodTitle.textContent = activePeriod;
        const sp = schedulesByPeriod[activePeriod] || baseScheduleP1;
        ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'].forEach(d => {
            let h = `<div class="bg-gray-50 dark:bg-gray-800 border dark:border-gray-600 p-2 rounded"><h4 class="font-bold text-center border-b dark:border-gray-600 pb-1 mb-2 text-sm">${d}</h4><div class="flex flex-col gap-1 max-h-40 overflow-y-auto">`;
            Object.keys(allStudentsData).forEach(c => {
                const safeCourse = escapeHtml(c);
                h += `<label class="flex items-center text-xs p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-700 cursor-pointer"><input type="checkbox" class="schedule-check mr-2 h-3 w-3" data-day="${d}" value="${safeCourse}" ${sp[d]?.includes(c) ? 'checked' : ''}><span>${safeCourse}</span></label>`;
            });
            ui.scheduleGrid.innerHTML += h + `</div></div>`;
        });
        ui.scheduleModal.classList.add('active');
    });

    on('saveScheduleBtn', 'click', () => {
        const ns = { 'Lunes': [], 'Martes': [], 'Miércoles': [], 'Jueves': [], 'Viernes': [] };
        document.querySelectorAll('.schedule-check:checked').forEach(cb => ns[cb.dataset.day].push(cb.value));
        schedulesByPeriod[activePeriod] = ns;
        saveSchedulesData();
        generateTabs();
        ui.scheduleModal.classList.remove('active');
        showMessage('Horario actualizado.', 'success');
    });

    on('generateAllCoursesBulletinBtn', 'click', () => {
        const list = Object.keys(allStudentsData)
            .filter(c => !appSettings.hiddenCourses?.includes(c) && getActiveCoursesForPeriod(activePeriod).includes(c))
            .map(c => ({ courseName: c, students: allStudentsData[c] }));
        createPdfHelper(list, false);
    });
    on('generateCurrentCourseBulletinBtn', 'click', () => createPdfHelper([{ courseName: activeCourse, students: allStudentsData[activeCourse] }], false));
    on('generateSelectedCoursesBtn', 'click', () => {
        const list = Array.from(document.querySelectorAll('#bulletinCourseSelectionCheckboxes input:checked'))
            .map(cb => ({ courseName: cb.value, students: allStudentsData[cb.value] }));
        createPdfHelper(list, false);
    });
    on('selectAllStudentsBtn', 'click', () => document.querySelectorAll('#studentSelectionCheckboxes input').forEach(cb => cb.checked = true));
    on('deselectAllStudentsBtn', 'click', () => document.querySelectorAll('#studentSelectionCheckboxes input').forEach(cb => cb.checked = false));
    on('generateSelectedStudentsBtn', 'click', () => {
        const students = Array.from(document.querySelectorAll('#studentSelectionCheckboxes input:checked')).map(cb => cb.value);
        createPdfHelper([{ courseName: activeCourse, students }], false);
    });

    on('exportCurrentBtn', 'click', () => exportData('current'));
    on('exportAllBtn', 'click', () => exportData('all'));
    on('exportSelectedBtn', 'click', () => {
        const selected = Array.from(document.querySelectorAll('#courseSelectionCheckboxes input:checked')).map(cb => cb.value);
        exportData('selected', selected);
    });
}

function initSplashScreen() {
    const splash = document.getElementById('splashScreen');
    if (!splash) return;

    const statusEl = document.getElementById('splashStatusText');
    document.body.style.overflow = 'hidden';

    const timers = [];
    let dismissed = false;

    const dismiss = () => {
        if (dismissed) return;
        dismissed = true;
        timers.forEach(t => clearTimeout(t));
        splash.classList.add('splash-hide');
        document.body.style.overflow = '';
        setTimeout(() => splash.remove(), 700);
    };

    if (statusEl) {
        timers.push(setTimeout(() => { statusEl.textContent = 'Cargando cursos y estudiantes...'; }, 1100));
        timers.push(setTimeout(() => { statusEl.textContent = 'Sincronizando horarios y notas...'; }, 2400));
        timers.push(setTimeout(() => { statusEl.textContent = 'Preparando entorno académico...'; }, 3600));
        timers.push(setTimeout(() => { statusEl.textContent = '¡Listo!'; }, 4500));
    }

    // Duración total de 5 segundos (intro completo)
    timers.push(setTimeout(dismiss, 5000));
}

function updateDynamicYear() {
    const currentYear = new Date().getFullYear();
    document.title = `Control de Calificaciones - ${currentYear}`;
    const splashYear = document.getElementById('splashYear');
    const footerYear = document.getElementById('footerYear');
    if (splashYear) splashYear.textContent = currentYear;
    if (footerYear) footerYear.textContent = currentYear;
}

async function initializeApp() {
    updateDynamicYear();
    initSplashScreen();
    getUIElements();
    applyTheme(localStorage.getItem('darkMode') === 'true');
    loadSettings();
    loadAllData();
    setupPeriodSelector();
    generateTabs();
    setupEventListeners();
    setupSpeechRecognition();

    // Si se abrió mediante un enlace compartido (#v=..., #vz=..., #view=...), cargar vista de solo lectura
    if (await tryLoadSharedViewFromHash()) {
        return;
    }

    updateBackupReminderUI();
    updateUndoButtonUI();
    if (typeof initFirebaseCloud === 'function') initFirebaseCloud();

    const d = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'][new Date().getDay()] || 'Lunes';
    const cSched = schedulesByPeriod[activePeriod] || baseScheduleP1;
    const initC = cSched[d]?.find(c => !appSettings.hiddenCourses?.includes(c)) ||
        Object.keys(allStudentsData).find(c => getActiveCoursesForPeriod(activePeriod).includes(c) && !appSettings.hiddenCourses?.includes(c));
    if (initC) switchCourse(initC);

    // Registrar Service Worker solo en entornos HTTP/HTTPS (evita error en file://)
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
        navigator.serviceWorker.register('./sw.js').catch(err => console.warn('SW no registrado:', err));
    }
}

window.addEventListener('DOMContentLoaded', initializeApp);
