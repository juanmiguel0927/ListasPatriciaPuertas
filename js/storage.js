// Persistencia selectiva en localStorage, manejo de cuota y respaldo/importación

function safeSetItem(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
    } catch (e) {
        console.error(`Error guardando ${key}:`, e);
        if (e.name === 'QuotaExceededError' || e.code === 22) {
            showMessage('Almacenamiento lleno. Descarga un respaldo JSON y libera espacio.', 'error');
        } else {
            showMessage('No se pudieron guardar los cambios en el dispositivo.', 'error');
        }
        return false;
    }
}

function loadAllData() {
    const savedGrades = localStorage.getItem('gradesData_2026_v22');
    gradesData = savedGrades ? JSON.parse(savedGrades) : {};

    const savedGlobalNotes = localStorage.getItem('globalNotes_2026_v22');
    globalNotes = savedGlobalNotes ? JSON.parse(savedGlobalNotes) : [];

    const savedSchedule = localStorage.getItem('schedulesByPeriod_2026_v22');
    if (savedSchedule) {
        schedulesByPeriod = JSON.parse(savedSchedule);
    } else {
        schedulesByPeriod = {
            'Periodo 1': JSON.parse(JSON.stringify(baseScheduleP1)),
            'Periodo 2': JSON.parse(JSON.stringify(baseScheduleP2)),
            'Periodo 3': JSON.parse(JSON.stringify(baseScheduleP2))
        };
    }

    const savedStudents = localStorage.getItem('allStudentsData_2026_clean_v22');
    if (savedStudents) {
        allStudentsData = JSON.parse(savedStudents);
    } else {
        allStudentsData = JSON.parse(JSON.stringify(allStudentsDataHardcoded));
        safeSetItem('allStudentsData_2026_clean_v22', allStudentsData);
    }
}

function saveGradesData(shouldRender = false) {
    const ok = safeSetItem('gradesData_2026_v22', gradesData);
    if (ok && typeof scheduleCloudSync === 'function') scheduleCloudSync('grades');
    if (ok && shouldRender) renderTable();
    return ok;
}

function saveStudentsData(shouldRender = false) {
    const ok = safeSetItem('allStudentsData_2026_clean_v22', allStudentsData);
    if (ok && typeof scheduleCloudSync === 'function') scheduleCloudSync('students');
    if (ok && shouldRender) renderTable();
    return ok;
}

function saveSchedulesData() {
    const ok = safeSetItem('schedulesByPeriod_2026_v22', schedulesByPeriod);
    if (ok && typeof scheduleCloudSync === 'function') scheduleCloudSync('schedules');
    return ok;
}

function saveGlobalNotesData() {
    const ok = safeSetItem('globalNotes_2026_v22', globalNotes);
    if (ok && typeof scheduleCloudSync === 'function') scheduleCloudSync('globalNotes');
    return ok;
}

function saveAllData(isPartial = false) {
    const ok =
        saveGradesData(false) &&
        saveStudentsData(false) &&
        saveSchedulesData() &&
        saveGlobalNotesData();
    if (ok && !isPartial) renderTable();
    return ok;
}

function loadSettings() {
    const savedSettings = localStorage.getItem('appSettings_2026');
    const currentY = new Date().getFullYear();
    appSettings = savedSettings ? JSON.parse(savedSettings) : {
        professor: "Puertas Lopez Patricia Isabel",
        subject: "Artística Plástica y Visual",
        percentages: { cognitive: 40, procedural: 30, attitudinal: 30 },
        periods: [
            { name: "Periodo 1", start: `${currentY}-01-26`, end: `${currentY}-04-30` },
            { name: "Periodo 2", start: `${currentY}-05-04`, end: `${currentY}-08-14` },
            { name: "Periodo 3", start: `${currentY}-08-17`, end: `${currentY}-12-04` }
        ],
        activePeriod: "Periodo 1",
        gradeStructure: { cognitive: 3, procedural: 3, attitudinal: 3 },
        predefinedObs: [
            "Excelente participación",
            "No entregó la tarea",
            "Necesita mejorar la atención",
            "Comportamiento disruptivo"
        ],
        hiddenCourses: [],
        pinHash: DEFAULT_PIN_HASH
    };

    if (!appSettings.periods || appSettings.periods.length === 0) {
        appSettings.periods = [{ name: "Periodo 1", start: `${currentY}-01-26`, end: `${currentY}-04-30` }];
    }
    if (!appSettings.hiddenCourses) appSettings.hiddenCourses = [];
    if (!appSettings.pinHash) appSettings.pinHash = DEFAULT_PIN_HASH;
    if (!appSettings.periodConfigs || typeof appSettings.periodConfigs !== 'object') {
        appSettings.periodConfigs = {};
    }
    if (!appSettings.activePeriod || !appSettings.periods.find(p => p.name === appSettings.activePeriod)) {
        appSettings.activePeriod = appSettings.periods[0].name;
    }
    activePeriod = appSettings.activePeriod;
    if (migrateLegacyDefaultSettings()) {
        safeSetItem('appSettings_2026', appSettings);
    }
    syncActivePeriodSettings();
}

function getPeriodConfig(periodName = activePeriod) {
    const saved = appSettings?.periodConfigs?.[periodName];
    if (saved && saved.gradeStructure && saved.percentages) {
        return {
            gradeStructure: {
                cognitive: Math.max(1, parseInt(saved.gradeStructure.cognitive, 10) || DEFAULT_GRADE_STRUCTURE.cognitive),
                procedural: Math.max(1, parseInt(saved.gradeStructure.procedural, 10) || DEFAULT_GRADE_STRUCTURE.procedural),
                attitudinal: Math.max(1, parseInt(saved.gradeStructure.attitudinal, 10) || DEFAULT_GRADE_STRUCTURE.attitudinal)
            },
            percentages: {
                cognitive: Number(saved.percentages.cognitive) || 0,
                procedural: Number(saved.percentages.procedural) || 0,
                attitudinal: Number(saved.percentages.attitudinal) || 0
            }
        };
    }
    return {
        gradeStructure: { ...DEFAULT_GRADE_STRUCTURE },
        percentages: { ...DEFAULT_PERCENTAGES }
    };
}

function setPeriodConfig(periodName, gradeStructure, percentages) {
    if (!appSettings) return;
    if (!appSettings.periodConfigs || typeof appSettings.periodConfigs !== 'object') {
        appSettings.periodConfigs = {};
    }
    appSettings.periodConfigs[periodName] = {
        gradeStructure: {
            cognitive: Math.max(1, parseInt(gradeStructure.cognitive, 10) || DEFAULT_GRADE_STRUCTURE.cognitive),
            procedural: Math.max(1, parseInt(gradeStructure.procedural, 10) || DEFAULT_GRADE_STRUCTURE.procedural),
            attitudinal: Math.max(1, parseInt(gradeStructure.attitudinal, 10) || DEFAULT_GRADE_STRUCTURE.attitudinal)
        },
        percentages: {
            cognitive: Number(percentages.cognitive) || 0,
            procedural: Number(percentages.procedural) || 0,
            attitudinal: Number(percentages.attitudinal) || 0
        }
    };
    syncActivePeriodSettings();
}

function syncActivePeriodSettings() {
    if (!appSettings) return;
    const cfg = getPeriodConfig(activePeriod);
    appSettings.gradeStructure = { ...cfg.gradeStructure };
    appSettings.percentages = { ...cfg.percentages };
}

function migrateLegacyDefaultSettings() {
    if (!appSettings) return false;
    if (appSettings.migratedDefaultN3) return false;
    let upgraded = false;
    const gs = appSettings.gradeStructure;
    if (
        !gs ||
        (Number(gs.cognitive) === 2 && Number(gs.procedural) === 2 && Number(gs.attitudinal) === 2)
    ) {
        appSettings.gradeStructure = { ...DEFAULT_GRADE_STRUCTURE };
        appSettings.percentages = { ...DEFAULT_PERCENTAGES };
        upgraded = true;
    } else if (!appSettings.periodConfigs || !Object.keys(appSettings.periodConfigs).length) {
        // Preservar estructura personalizada previa solo en periodos que ya tengan notas
        appSettings.periodConfigs = {};
        Object.keys(gradesData || {}).forEach(pName => {
            const pObj = gradesData[pName] || {};
            const hasGrades = Object.values(pObj).some(cObj =>
                Object.entries(cObj || {}).some(([k, v]) =>
                    !['dateNotes', 'columnNotes', 'generalComments', 'logrosConfig'].includes(k) &&
                    Object.keys(v?.grades || {}).length > 0
                )
            );
            if (hasGrades) {
                appSettings.periodConfigs[pName] = {
                    gradeStructure: {
                        cognitive: Math.max(1, parseInt(gs.cognitive, 10) || 1),
                        procedural: Math.max(1, parseInt(gs.procedural, 10) || 1),
                        attitudinal: Math.max(1, parseInt(gs.attitudinal, 10) || 1)
                    },
                    percentages: { ...(appSettings.percentages || DEFAULT_PERCENTAGES) }
                };
            }
        });
        upgraded = true;
    }
    appSettings.migratedDefaultN3 = true;
    return upgraded;
}

function saveSettings(silent = false) {
    if (safeSetItem('appSettings_2026', appSettings)) {
        if (typeof scheduleCloudSync === 'function') scheduleCloudSync('settings');
        if (!silent) showMessage("Configuración guardada", "success");
    }
}

function createDefaultLogrosConfig() {
    return {
        mode: 'aspect',
        L1: { Bajo: '', Basico: '', Alto: '', Superior: '' },
        L2: { Bajo: '', Basico: '', Alto: '', Superior: '' },
        L3: { Bajo: '', Basico: '', Alto: '', Superior: '' }
    };
}

function ensureCourseData(period, course) {
    if (!gradesData[period]) gradesData[period] = {};
    if (!gradesData[period][course]) {
        gradesData[period][course] = {
            dateNotes: {},
            columnNotes: {},
            generalComments: [],
            logrosConfig: createDefaultLogrosConfig()
        };
    }
    if (!gradesData[period][course].logrosConfig) {
        gradesData[period][course].logrosConfig = createDefaultLogrosConfig();
    }
}

function ensureStudentData(period, course, student) {
    ensureCourseData(period, course);
    if (!gradesData[period][course][student]) {
        gradesData[period][course][student] = { grades: {}, attendance: {}, observations: [], logros: {} };
    }
    if (!gradesData[period][course][student].observations) {
        gradesData[period][course][student].observations = [];
    }
    if (!gradesData[period][course][student].logros) {
        gradesData[period][course][student].logros = {};
    }
}

function exportBackupJson() {
    const payload = {
        version: '3.0',
        appSettings,
        dailySchedule: schedulesByPeriod,
        schedulesByPeriod,
        allStudentsData,
        gradesData,
        globalNotes
    };
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.download = `backup_${new Date().getTime()}.json`;
    a.href = url;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    localStorage.setItem('lastBackupAt_2026', String(Date.now()));
    updateBackupReminderUI();
    ui.dataManagementModal.classList.remove('active');
}

function updateBackupReminderUI() {
    const raw = localStorage.getItem('lastBackupAt_2026');
    const lastTs = raw ? parseInt(raw, 10) : 0;
    const days = lastTs ? Math.floor((Date.now() - lastTs) / (1000 * 60 * 60 * 24)) : null;

    if (ui.backupStatusBanner) {
        if (!lastTs) {
            ui.backupStatusBanner.innerHTML = '<i class="fas fa-shield-alt mr-1 text-amber-500"></i> Aún no has descargado un respaldo JSON. Recuerda guardar una copia periódicamente.';
            ui.backupStatusBanner.classList.remove('hidden');
        } else if (days >= 7) {
            ui.backupStatusBanner.innerHTML = `<i class="fas fa-exclamation-circle mr-1 text-amber-500"></i> Último respaldo hace <strong>${days} días</strong>. Se recomienda descargar una copia en <strong>Datos</strong>.`;
            ui.backupStatusBanner.classList.remove('hidden');
        } else {
            ui.backupStatusBanner.classList.add('hidden');
        }
    }

    if (ui.dataManagementBtn) {
        const needsBackup = !lastTs || days >= 7;
        ui.dataManagementBtn.classList.toggle('ring-2', needsBackup);
        ui.dataManagementBtn.classList.toggle('ring-amber-400', needsBackup);
    }
}

function pushUndoState(label = 'cambio') {
    try {
        undoStack.push({
            label,
            gradesData: JSON.stringify(gradesData),
            allStudentsData: JSON.stringify(allStudentsData)
        });
        if (undoStack.length > MAX_UNDO_STEPS) undoStack.shift();
        updateUndoButtonUI();
    } catch (e) {
        console.warn('No se pudo guardar estado de deshacer:', e);
    }
}

function updateUndoButtonUI() {
    if (!ui.undoBtn) return;
    const hasUndo = undoStack.length > 0;
    ui.undoBtn.disabled = !hasUndo;
    ui.undoBtn.style.opacity = hasUndo ? '1' : '0.45';
    ui.undoBtn.title = hasUndo ? `Deshacer: ${undoStack[undoStack.length - 1].label} (Ctrl+Z)` : 'Nada para deshacer';
}

function performUndo() {
    if (!undoStack.length) return showMessage('No hay acciones recientes para deshacer.', 'error');
    const prev = undoStack.pop();
    gradesData = JSON.parse(prev.gradesData);
    allStudentsData = JSON.parse(prev.allStudentsData);
    saveGradesData(false);
    saveStudentsData(false);
    renderTable();
    updateUndoButtonUI();
    showMessage(`Deshecho: ${prev.label}`, 'success');
}

function importBackupJson(file, inputEl) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async ev => {
        try {
            const d = JSON.parse(ev.target.result);
            if (typeof createCloudSnapshot === 'function') {
                await createCloudSnapshot('Antes de importar backup', { silent: true });
            }
            let nG = {};
            let nS = {};

            // Aceptar dinámicamente todos los cursos presentes en el respaldo (sin lista fija)
            const backupCourses = new Set([
                ...Object.keys(d.allStudentsData || {}),
                ...Object.values(d.gradesData || {}).flatMap(pObj => Object.keys(pObj || {}))
            ]);
            backupCourses.forEach(c => {
                nS[c] = Array.isArray(d.allStudentsData?.[c]) ? [...d.allStudentsData[c]] : [];
            });

            for (let p in d.gradesData) {
                nG[p] = {};
                for (let c in d.gradesData[p]) {
                    if (!nS[c]) nS[c] = [];
                    nG[p][c] = {
                        dateNotes: d.gradesData[p][c].dateNotes || {},
                        columnNotes: d.gradesData[p][c].columnNotes || {},
                        generalComments: d.gradesData[p][c].generalComments || [],
                        logrosConfig: d.gradesData[p][c].logrosConfig || createDefaultLogrosConfig()
                    };
                    for (let s in d.gradesData[p][c]) {
                        if (['dateNotes', 'columnNotes', 'generalComments', 'logrosConfig'].includes(s)) continue;
                        const st = d.gradesData[p][c][s];
                        if (
                            Object.keys(st.grades || {}).length ||
                            Object.keys(st.attendance || {}).length ||
                            (st.observations || []).length ||
                            Object.keys(st.logros || {}).length
                        ) {
                            if (!nS[c].includes(s)) nS[c].push(s);
                            nG[p][c][s] = st;
                        }
                    }
                }
            }

            for (let c in nS) {
                nS[c] = Array.from(new Set(nS[c].map(formatStudentName).filter(Boolean))).sort((a, b) => a.localeCompare(b));
            }

            allStudentsData = nS;
            gradesData = nG;
            globalNotes = d.globalNotes || [];

            // Restaurar configuración completa de forma segura (saneando posibles null de versiones viejas)
            if (d.appSettings) {
                if (d.appSettings.professor) appSettings.professor = d.appSettings.professor;
                if (d.appSettings.subject) appSettings.subject = d.appSettings.subject;
                if (Array.isArray(d.appSettings.periods) && d.appSettings.periods.length) {
                    appSettings.periods = d.appSettings.periods;
                }
                if (d.appSettings.activePeriod && appSettings.periods.some(p => p.name === d.appSettings.activePeriod)) {
                    appSettings.activePeriod = d.appSettings.activePeriod;
                    activePeriod = d.appSettings.activePeriod;
                }

                let importedPct = { ...DEFAULT_PERCENTAGES };
                if (d.appSettings.percentages) {
                    const pc = Number(d.appSettings.percentages.cognitive) || 0;
                    const pp = Number(d.appSettings.percentages.procedural) || 0;
                    const pa = Number(d.appSettings.percentages.attitudinal) || 0;
                    if (pc + pp + pa === 100) {
                        importedPct = { cognitive: pc, procedural: pp, attitudinal: pa };
                    }
                }
                let importedGs = { ...DEFAULT_GRADE_STRUCTURE };
                if (d.appSettings.gradeStructure) {
                    importedGs = {
                        cognitive: Math.max(1, parseInt(d.appSettings.gradeStructure.cognitive, 10) || 1),
                        procedural: Math.max(1, parseInt(d.appSettings.gradeStructure.procedural, 10) || 1),
                        attitudinal: Math.max(1, parseInt(d.appSettings.gradeStructure.attitudinal, 10) || 1)
                    };
                }

                if (d.appSettings.periodConfigs && typeof d.appSettings.periodConfigs === 'object') {
                    appSettings.periodConfigs = JSON.parse(JSON.stringify(d.appSettings.periodConfigs));
                } else {
                    // Backup antiguo: aplicar su estructura personalizada solo a los periodos con notas; los vacíos quedan en estándar N1-N3 (40/30/30)
                    appSettings.periodConfigs = {};
                    Object.keys(gradesData).forEach(pName => {
                        const pObj = gradesData[pName] || {};
                        const hasGrades = Object.values(pObj).some(cObj =>
                            Object.entries(cObj || {}).some(([k, v]) =>
                                !['dateNotes', 'columnNotes', 'generalComments', 'logrosConfig'].includes(k) &&
                                Object.keys(v?.grades || {}).length > 0
                            )
                        );
                        if (hasGrades) {
                            appSettings.periodConfigs[pName] = {
                                gradeStructure: { ...importedGs },
                                percentages: { ...importedPct }
                            };
                        }
                    });
                }
                appSettings.migratedDefaultN3 = true;
                syncActivePeriodSettings();

                if (Array.isArray(d.appSettings.predefinedObs)) appSettings.predefinedObs = d.appSettings.predefinedObs;
                appSettings.hiddenCourses = d.appSettings.hiddenCourses || [];
                if (d.appSettings.pinHash) appSettings.pinHash = d.appSettings.pinHash;
            }

            schedulesByPeriod = d.schedulesByPeriod || {};
            if (!Object.keys(schedulesByPeriod).length) {
                appSettings.periods.forEach(p => {
                    schedulesByPeriod[p.name] = JSON.parse(JSON.stringify(d.dailySchedule?.[p.name] || d.dailySchedule || baseScheduleP1));
                });
            }

            // Guardar localmente
            safeSetItem('appSettings_2026', appSettings);
            safeSetItem('gradesData_2026_v22', gradesData);
            safeSetItem('allStudentsData_2026_clean_v22', allStudentsData);
            safeSetItem('schedulesByPeriod_2026_v22', schedulesByPeriod);
            safeSetItem('globalNotes_2026_v22', globalNotes);

            // Si está conectado a Firebase, subir inmediatamente ANTES de actualizar la UI para no ser sobrescrito por la nube
            let cloudSynced = false;
            if (typeof fbCurrentUser !== 'undefined' && fbCurrentUser && typeof fbDb !== 'undefined' && fbDb && typeof pushAllToCloud === 'function') {
                try {
                    if (typeof setCloudBadgeState === 'function') setCloudBadgeState('syncing', 'Subiendo backup...');
                    showMessage('Backup leído. Subiendo datos a la nube...', 'success');
                    await pushAllToCloud(fbCurrentUser.uid);
                    cloudSynced = true;
                    if (typeof setCloudBadgeState === 'function') setCloudBadgeState('synced', fbCurrentUser.email);
                } catch (cloudErr) {
                    console.warn('Backup restaurado localmente, pero falló subida inmediata a la nube:', cloudErr);
                    if (typeof setCloudBadgeState === 'function') setCloudBadgeState('offline', 'Pendiente de subir');
                }
            }

            setupPeriodSelector();
            generateTabs();
            const valid = getActiveCoursesForPeriod(activePeriod);
            activeCourse = valid[0] || Object.keys(allStudentsData)[0] || null;
            switchCourse(activeCourse);
            ui.dataManagementModal?.classList.remove('active');
            showMessage(cloudSynced ? 'Backup importado y sincronizado en la nube con éxito.' : 'Backup importado con éxito.', 'success');
        } catch (err) {
            console.error('Error importando backup:', err);
            showMessage('Error al leer el archivo de backup.', 'error');
        } finally {
            if (inputEl) inputEl.value = '';
        }
    };
    reader.readAsText(file);
}

function parseSismacPdfLines(lines, fallbackCourse = '') {
    let detectedGroup = '';
    const students = [];
    const ignoreRe = /^(NO\b|NOMBRE\b|SEDE:|DOCENTE:|REPORTE:|JORNADA|ASIGNATURA|INSTITUCI|OBSERVACIONES|AÑO:|PER:)/i;

    lines.forEach(rawLine => {
        const line = String(rawLine || '').replace(/\s+/g, ' ').trim();
        if (!line) return;

        const grpMatch = line.match(/Grupo:\s*([0-9]{1,2}\s*[A-Z])/i);
        if (grpMatch) {
            detectedGroup = grpMatch[1].replace(/\s+/g, '').toUpperCase();
        }

        if (ignoreRe.test(line)) return;

        // Filas numeradas de planilla SISMAC: "1 ARZUZA SALAZAR ANDREX DE JESUS"
        const rowMatch = line.match(/^(\d{1,2})\s+([A-ZÁÉÍÓÚÜÑ][A-ZÁÉÍÓÚÜÑ\s.'-]{4,})$/i);
        if (rowMatch) {
            const name = formatStudentName(rowMatch[2]);
            if (name && !ignoreRe.test(name) && !students.includes(name)) {
                students.push(name);
            }
        }
    });

    return {
        course: detectedGroup || fallbackCourse || activeCourse || '',
        students
    };
}

async function extractTextLinesFromPdf(file) {
    if (typeof window.pdfjsLib === 'undefined') {
        throw new Error('La librería PDF.js no está cargada.');
    }
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: arrayBuffer, disableWorker: true }).promise;
    const allLines = [];

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
        const page = await pdf.getPage(pageNum);
        const textContent = await page.getTextContent();
        const rowsMap = new Map();

        textContent.items.forEach(item => {
            const str = (item.str || '').trim();
            if (!str) return;
            const y = Math.round(item.transform[5] / 4) * 4;
            const x = item.transform[4];
            if (!rowsMap.has(y)) rowsMap.set(y, []);
            rowsMap.get(y).push({ x, str });
        });

        Array.from(rowsMap.keys())
            .sort((a, b) => b - a)
            .forEach(y => {
                const line = rowsMap.get(y)
                    .sort((a, b) => a.x - b.x)
                    .map(i => i.str)
                    .join(' ')
                    .trim();
                if (line) allLines.push(line);
            });
    }
    return allLines;
}

async function importStudentsTxt(fileList, inputEl) {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    const bulkTa = document.getElementById('bulkSingleTextarea');
    const multiTa = document.getElementById('bulkMultiTextarea');
    const isMultiTab = document.getElementById('bulkTabMulti')?.classList.contains('active');

    try {
        const pdfFiles = files.filter(f => f.name.toLowerCase().endsWith('.pdf') || f.type === 'application/pdf');

        if (pdfFiles.length > 0) {
            showMessage(`Leyendo ${pdfFiles.length} archivo(s) PDF...`, 'success');
            const parsedResults = [];
            for (const f of pdfFiles) {
                const lines = await extractTextLinesFromPdf(f);
                const fallback = f.name.replace(/\.pdf$/i, '').trim().toUpperCase();
                parsedResults.push(parseSismacPdfLines(lines, fallback));
            }

            const totalFound = parsedResults.reduce((acc, r) => acc + r.students.length, 0);
            if (!totalFound) {
                return showMessage('No se encontraron nombres numerados en el PDF. Verifica que sea una lista de SISMAC.', 'error');
            }

            if (pdfFiles.length === 1 && !isMultiTab && bulkTa) {
                const r = parsedResults[0];
                bulkTa.value = r.students.join('\n');
                if (r.course && ui.bulkCourseSelector) {
                    const optExists = Array.from(ui.bulkCourseSelector.options).some(o => o.value === r.course);
                    if (optExists) ui.bulkCourseSelector.value = r.course;
                }
                showMessage(`PDF leído: ${r.students.length} estudiantes${r.course ? ` (Grupo ${r.course})` : ''}. Pulsa "Importar al Curso".`, 'success');
            } else if (multiTa) {
                if (typeof switchBulkStudentsTab === 'function') switchBulkStudentsTab('multi');
                const multiLines = [];
                parsedResults.forEach(r => {
                    const cName = r.course || activeCourse || 'SIN_CURSO';
                    r.students.forEach(s => multiLines.push(`${cName}\t${s}`));
                });
                multiTa.value = multiLines.join('\n');
                showMessage(`${pdfFiles.length} PDF(s) leídos (${totalFound} estudiantes). Pulsa "Importar Todos los Cursos".`, 'success');
            }
            return;
        }

        // Archivo .txt o .csv
        const file = files[0];
        const raw = await file.text();
        if (isMultiTab && multiTa) {
            multiTa.value = raw;
            showMessage('Archivo cargado en la vista previa. Pulsa "Importar Todos los Cursos".', 'success');
        } else if (bulkTa) {
            bulkTa.value = raw;
            showMessage('Archivo cargado en la vista previa. Pulsa "Importar al Curso".', 'success');
        }
    } catch (err) {
        console.error('Error leyendo archivo:', err);
        showMessage('Error al leer el archivo seleccionado.', 'error');
    } finally {
        if (inputEl) inputEl.value = '';
    }
}

// Gestión libre de cursos (2027+)
function createNewCourse(rawName, dayName = 'Lunes') {
    const name = String(rawName || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!name) return showMessage('Escribe el nombre del curso (ej. 6A, 7B, 10A).', 'error');
    if (allStudentsData[name]) return showMessage(`El curso ${name} ya existe.`, 'error');

    allStudentsData[name] = [];
    appSettings.hiddenCourses = (appSettings.hiddenCourses || []).filter(c => c !== name);

    // Agregar automáticamente al horario del periodo actual en el día seleccionado
    if (!schedulesByPeriod[activePeriod]) {
        schedulesByPeriod[activePeriod] = { 'Lunes': [], 'Martes': [], 'Miércoles': [], 'Jueves': [], 'Viernes': [] };
    }
    const targetDay = schedulesByPeriod[activePeriod][dayName] ? dayName : 'Lunes';
    if (!schedulesByPeriod[activePeriod][targetDay].includes(name)) {
        schedulesByPeriod[activePeriod][targetDay].push(name);
    }

    saveStudentsData(false);
    saveSchedulesData();
    saveSettings(true);
    generateTabs();
    switchCourse(name);
    showMessage(`Curso ${name} creado y añadido al día ${targetDay}.`, 'success');
    return true;
}

function deleteExistingCourse(courseName) {
    if (!courseName || !allStudentsData[courseName]) return;
    showPasswordConfirm(`Eliminar curso ${courseName}`, () => {
        delete allStudentsData[courseName];
        for (const p in gradesData) {
            if (gradesData[p]?.[courseName]) delete gradesData[p][courseName];
        }
        for (const p in schedulesByPeriod) {
            for (const day in schedulesByPeriod[p]) {
                schedulesByPeriod[p][day] = (schedulesByPeriod[p][day] || []).filter(c => c !== courseName);
            }
        }
        appSettings.hiddenCourses = (appSettings.hiddenCourses || []).filter(c => c !== courseName);

        saveAllData(true);
        saveSettings(true);
        generateTabs();
        if (activeCourse === courseName) {
            const valid = getActiveCoursesForPeriod(activePeriod);
            activeCourse = valid[0] || Object.keys(allStudentsData)[0] || null;
        }
        switchCourse(activeCourse);
        if (typeof renderBulkStudentsModal === 'function') renderBulkStudentsModal();
        showMessage(`Curso ${courseName} eliminado.`, 'success');
    });
}

function importSingleCourseStudents(courseName, rawText, mode = 'append') {
    if (!courseName || !allStudentsData[courseName]) {
        return showMessage('Selecciona un curso válido.', 'error');
    }
    const lines = String(rawText || '').split(/\r?\n/).map(formatStudentName).filter(Boolean);
    if (!lines.length) return showMessage('Pega al menos un nombre de estudiante.', 'error');

    const execute = () => {
        pushUndoState(`Importar alumnos en ${courseName}`);
        if (mode === 'replace') {
            allStudentsData[courseName] = Array.from(new Set(lines)).sort((a, b) => a.localeCompare(b));
        } else {
            const merged = new Set([...(allStudentsData[courseName] || []), ...lines]);
            allStudentsData[courseName] = Array.from(merged).sort((a, b) => a.localeCompare(b));
        }
        saveStudentsData(false);
        if (courseName === activeCourse) renderTable();
        if (typeof renderBulkStudentsModal === 'function') renderBulkStudentsModal();
        showMessage(`${allStudentsData[courseName].length} estudiantes activos en ${courseName}.`, 'success');
    };

    if (mode === 'replace') {
        showPasswordConfirm(`Reemplazar lista de ${courseName}`, execute);
    } else {
        execute();
    }
}

function parseMultiCourseText(rawText) {
    const map = {};
    const lines = String(rawText || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    lines.forEach(line => {
        // Soporta Tab (Excel), punto y coma, o coma
        let parts = line.split('\t');
        if (parts.length < 2) parts = line.split(';');
        if (parts.length < 2) parts = line.split(',');
        if (parts.length < 2) return;

        const course = parts[0].trim().toUpperCase().replace(/\s+/g, '');
        const student = formatStudentName(parts.slice(1).join(' '));
        if (!course || !student) return;
        // Ignorar posible fila de encabezado
        if (['CURSO', 'GRUPO', 'SALON', 'GRADO'].includes(course)) return;
        if (!map[course]) map[course] = new Set();
        map[course].add(student);
    });
    const result = {};
    Object.keys(map).forEach(c => {
        result[c] = Array.from(map[c]).sort((a, b) => a.localeCompare(b));
    });
    return result;
}

function importMultiCourseStudents(rawText, mode = 'merge') {
    const parsed = parseMultiCourseText(rawText);
    const courseNames = Object.keys(parsed);
    if (!courseNames.length) {
        return showMessage('Formato no reconocido. Usa 2 columnas: Curso y Nombre (separados por tabulación o coma).', 'error');
    }

    const execute = () => {
        pushUndoState('Importación masiva de cursos');
        if (mode === 'replace_all') {
            allStudentsData = {};
            appSettings.hiddenCourses = [];
            for (const p in schedulesByPeriod) {
                schedulesByPeriod[p] = { 'Lunes': [], 'Martes': [], 'Miércoles': [], 'Jueves': [], 'Viernes': [] };
            }
        }

        let totalStudents = 0;
        const days = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];
        if (!schedulesByPeriod[activePeriod]) {
            schedulesByPeriod[activePeriod] = { 'Lunes': [], 'Martes': [], 'Miércoles': [], 'Jueves': [], 'Viernes': [] };
        }
        const alreadyScheduled = new Set(Object.values(schedulesByPeriod[activePeriod]).flat());

        courseNames.forEach((c, idx) => {
            if (mode === 'replace_all' || !allStudentsData[c]) {
                allStudentsData[c] = parsed[c];
            } else {
                allStudentsData[c] = Array.from(new Set([...allStudentsData[c], ...parsed[c]])).sort((a, b) => a.localeCompare(b));
            }
            totalStudents += parsed[c].length;

            if (!alreadyScheduled.has(c)) {
                const day = days[idx % days.length];
                schedulesByPeriod[activePeriod][day].push(c);
                alreadyScheduled.add(c);
            }
        });

        saveStudentsData(false);
        saveSchedulesData();
        saveSettings(true);
        generateTabs();
        activeCourse = courseNames[0];
        switchCourse(activeCourse);
        if (typeof renderBulkStudentsModal === 'function') renderBulkStudentsModal();
        showMessage(`Importados ${courseNames.length} cursos y ${totalStudents} estudiantes.`, 'success');
    };

    if (mode === 'replace_all') {
        showPasswordConfirm('Reemplazar TODOS los cursos', execute);
    } else {
        execute();
    }
}

// Asistente de Nuevo Año Escolar (2027, 2028...)
function startNewSchoolYear(newYearStr, courseOption, autoBackup) {
    const newYear = parseInt(newYearStr, 10);
    if (isNaN(newYear) || newYear < 2024 || newYear > 2100) {
        return showMessage('Ingresa un año escolar válido (ej. 2027).', 'error');
    }

    showPasswordConfirm(`Iniciar Año Escolar ${newYear}`, async () => {
        if (typeof createCloudSnapshot === 'function') {
            await createCloudSnapshot(`Antes de año ${newYear}`, { silent: true });
        }
        if (autoBackup) {
            const payload = {
                version: '3.0',
                appSettings,
                dailySchedule: schedulesByPeriod,
                schedulesByPeriod,
                allStudentsData,
                gradesData,
                globalNotes
            };
            const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.download = `backup_cierre_antes_${newYear}_${Date.now()}.json`;
            a.href = url;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            localStorage.setItem('lastBackupAt_2026', String(Date.now()));
        }

        // Reiniciar notas, diario y volver al estándar N1-N3 (40% / 30% / 30%) para el nuevo año
        gradesData = {};
        globalNotes = [];
        appSettings.periodConfigs = {};
        appSettings.gradeStructure = { ...DEFAULT_GRADE_STRUCTURE };
        appSettings.percentages = { ...DEFAULT_PERCENTAGES };
        appSettings.migratedDefaultN3 = true;

        // Actualizar año en las fechas de los periodos
        appSettings.periods = (appSettings.periods || []).map(p => ({
            ...p,
            start: p.start ? p.start.replace(/^\d{4}/, String(newYear)) : `${newYear}-01-26`,
            end: p.end ? p.end.replace(/^\d{4}/, String(newYear)) : `${newYear}-04-30`
        }));
        appSettings.activePeriod = appSettings.periods[0]?.name || 'Periodo 1';
        activePeriod = appSettings.activePeriod;

        // Aplicar opción de cursos/estudiantes
        if (courseOption === 'clear_all_courses') {
            allStudentsData = {};
            appSettings.hiddenCourses = [];
            schedulesByPeriod = {};
            appSettings.periods.forEach(p => {
                schedulesByPeriod[p.name] = { 'Lunes': [], 'Martes': [], 'Miércoles': [], 'Jueves': [], 'Viernes': [] };
            });
            activeCourse = null;
        } else if (courseOption === 'empty_courses') {
            Object.keys(allStudentsData).forEach(c => { allStudentsData[c] = []; });
        }

        saveSettings(true);
        saveAllData(true);
        setupPeriodSelector();
        generateTabs();
        if (activeCourse && allStudentsData[activeCourse]) switchCourse(activeCourse);
        else renderTable();
        updateBackupReminderUI();

        ui.dataManagementModal.classList.remove('active');
        showMessage(`Año escolar ${newYear} iniciado con éxito.`, 'success');

        if (courseOption === 'clear_all_courses' || courseOption === 'empty_courses') {
            if (typeof openBulkStudentsModal === 'function') openBulkStudentsModal('multi');
        }
    });
}
