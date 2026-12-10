// Gestión de modales, observaciones, estadísticas detalladas, rankings, PIN y periodos

function addPeriod() {
    const name = ui.newPeriodName.value.trim();
    if (!name) return showMessage('Escribe un nombre para el nuevo periodo.', 'error');
    if (appSettings.periods.some(p => p.name.toLowerCase() === name.toLowerCase())) {
        return showMessage('Ya existe un periodo con ese nombre.', 'error');
    }
    const today = new Date().toISOString().split('T')[0];
    appSettings.periods.push({ name, start: today, end: today });
    if (!schedulesByPeriod[name]) {
        schedulesByPeriod[name] = JSON.parse(JSON.stringify(schedulesByPeriod[activePeriod] || baseScheduleP2));
    }
    ui.newPeriodName.value = '';
    saveSettings(true);
    saveSchedulesData();
    setupPeriodSelector();
    renderPeriodsList();
    showMessage(`Periodo "${name}" añadido.`, 'success');
}

function deletePeriod(periodName) {
    if (appSettings.periods.length <= 1) return showMessage('Debe haber al menos un periodo.', 'error');
    showPasswordConfirm('Eliminar Periodo ' + periodName, () => {
        appSettings.periods = appSettings.periods.filter(p => p.name !== periodName);
        if (appSettings.periodConfigs?.[periodName]) delete appSettings.periodConfigs[periodName];
        if (gradesData[periodName]) delete gradesData[periodName];
        if (schedulesByPeriod[periodName]) delete schedulesByPeriod[periodName];
        if (activePeriod === periodName) {
            activePeriod = appSettings.periods[0].name;
            appSettings.activePeriod = activePeriod;
        }
        if (typeof syncActivePeriodSettings === 'function') syncActivePeriodSettings();
        saveSettings(true);
        saveGradesData(false);
        saveSchedulesData();
        setupPeriodSelector();
        renderPeriodsList();
        generateTabs();
        renderTable();
        showMessage('Periodo eliminado.', 'success');
    });
}

function renderPeriodsList() {
    if (!ui.periodsList) return;
    ui.periodsList.innerHTML = '';
    appSettings.periods.forEach(p => {
        const div = document.createElement('div');
        div.className = 'grid grid-cols-1 md:grid-cols-4 gap-2 items-center';
        div.innerHTML = `<input type="text" value="${escapeHtml(p.name)}" data-old-name="${escapeHtml(p.name)}" class="search-box md:col-span-2 period-name-input"><input type="date" value="${escapeHtml(p.start)}" class="search-box period-start-input"><input type="date" value="${escapeHtml(p.end)}" class="search-box period-end-input">`;
        const btn = document.createElement('button');
        btn.className = 'text-red-500 text-xl ml-2 cursor-pointer';
        btn.innerHTML = '&times;';
        if (appSettings.periods.length <= 1) btn.classList.add('hidden');
        btn.addEventListener('click', () => deletePeriod(p.name));
        div.appendChild(btn);
        ui.periodsList.appendChild(div);
    });
}

function handleChangePin() {
    const currentPin = ui.currentPinInput.value;
    const newPin = ui.newPinInput.value.trim();
    const confirmPin = ui.confirmPinInput.value.trim();

    if (!verifyPin(currentPin)) {
        return showMessage('El PIN actual es incorrecto.', 'error');
    }
    if (newPin.length < 4) {
        return showMessage('El nuevo PIN debe tener al menos 4 caracteres.', 'error');
    }
    if (newPin !== confirmPin) {
        return showMessage('La confirmación del nuevo PIN no coincide.', 'error');
    }

    appSettings.pinHash = sha256(newPin);
    saveSettings(true);
    ui.currentPinInput.value = '';
    ui.newPinInput.value = '';
    ui.confirmPinInput.value = '';
    showMessage('PIN de seguridad actualizado.', 'success');
}

function showPasswordConfirm(title, onConfirm) {
    ui.passwordConfirmTitle.textContent = title;
    ui.passwordInput.value = '';
    ui.passwordErrorMsg.classList.add('hidden');
    const handler = () => {
        if (verifyPin(ui.passwordInput.value)) {
            onConfirm();
            ui.passwordConfirmModal.classList.remove('active');
        } else {
            ui.passwordErrorMsg.classList.remove('hidden');
        }
    };
    ui.confirmPasswordBtn.onclick = handler;
    ui.passwordInput.onkeydown = e => {
        if (e.key === 'Enter') {
            e.preventDefault();
            handler();
        }
    };
    ui.passwordConfirmModal.classList.add('active');
    setTimeout(() => ui.passwordInput.focus(), 100);
}

function showGeneralObsModal() {
    ui.genObsCourseName.textContent = "Todos los Cursos";
    ui.genObsTextarea.value = '';
    ui.genObsHistory.innerHTML = '';
    globalNotes.sort((a, b) => b.timestamp - a.timestamp).forEach(c => {
        ui.genObsHistory.innerHTML += `<div class="mb-2 p-2 bg-gray-50 dark:bg-gray-800 rounded border"><p class="whitespace-pre-wrap text-sm">${escapeHtml(c.text)}</p><p class="text-xs text-right text-gray-500 mt-1"><span class="font-bold text-blue-500">${escapeHtml(c.room)}</span> | ${escapeHtml(c.date)} ${escapeHtml(c.time)}<i class="fas fa-trash-alt text-red-500 cursor-pointer ml-2" data-action="delete-global-note" data-timestamp="${c.timestamp}" title="Borrar"></i></p></div>`;
    });
    ui.generalObsModal.classList.add('active');
}

function deleteGlobalNote(ts) {
    showPasswordConfirm('Borrar Comentario', () => {
        globalNotes = globalNotes.filter(n => n.timestamp !== Number(ts));
        saveGlobalNotesData();
        showGeneralObsModal();
    });
}

function showCourseManagementModal() {
    if (!activeCourse) return;
    ui.courseManagementTitle.textContent = activeCourse;
    ui.studentManagementList.innerHTML = '';
    (allStudentsData[activeCourse] || []).forEach(s => {
        const safeName = escapeHtml(s);
        ui.studentManagementList.innerHTML += `<div class="flex justify-between p-2 bg-gray-100 dark:bg-gray-700 rounded border mb-1"><span>${safeName}</span><i class="fas fa-trash-alt text-red-500 cursor-pointer" data-action="delete-student" data-student="${safeName}" title="Eliminar estudiante"></i></div>`;
    });
    ui.courseManagementModal.classList.add('active');
}

function showGroupGradeModal(field, fieldName) {
    const sel = Array.from(document.querySelectorAll('.student-checkbox:checked')).map(cb => cb.value);
    if (!sel.length) return showMessage('Selecciona estudiantes.', 'error');
    ui.groupGradeComponent.textContent = fieldName;
    ui.groupGradeStudentCount.textContent = sel.length;
    ui.groupGradeInput.value = '';
    ui.groupGradeModal.dataset.field = field;
    ui.groupGradeModal.classList.add('active');
}

function showGradeNoteModal(noteGroup) {
    ensureCourseData(activePeriod, activeCourse);
    ui.gradeNoteTitle.textContent = 'Actividad ' + noteGroup;
    ui.gradeNoteTextarea.value = gradesData[activePeriod]?.[activeCourse]?.columnNotes?.[noteGroup] || '';
    ui.gradeNoteModal.classList.add('active');
    ui.gradeNoteModal.dataset.noteGroup = noteGroup;
}

function showDateNoteModal(ds) {
    ensureCourseData(activePeriod, activeCourse);
    ui.dateNoteDate.textContent = new Date(ds + 'T00:00:00').toLocaleDateString('es-CO');
    ui.dateNoteTextarea.value = gradesData[activePeriod]?.[activeCourse]?.dateNotes?.[ds] || '';
    ui.dateNoteModal.dataset.date = ds;
    ui.dateNoteModal.classList.add('active');
}

function deleteStudent(student) {
    showPasswordConfirm('Eliminar Estudiante', () => {
        if (allStudentsData[activeCourse]) {
            allStudentsData[activeCourse] = allStudentsData[activeCourse].filter(s => s !== student);
        }
        if (gradesData[activePeriod]?.[activeCourse]) {
            delete gradesData[activePeriod][activeCourse][student];
        }
        saveStudentsData(false);
        saveGradesData(false);
        showMessage('Estudiante eliminado.', 'success');
        showCourseManagementModal();
        renderTable();
    });
}

function showObservationsModal(student) {
    ensureStudentData(activePeriod, activeCourse, student);
    ui.obsStudentName.textContent = student;
    ui.obsTextarea.value = '';
    ui.obsHistory.innerHTML = '';
    ui.predefinedObs.innerHTML = '';

    appSettings.predefinedObs.forEach(obs => {
        const btn = document.createElement('button');
        btn.className = "bg-gray-200 p-1 rounded text-xs text-gray-900";
        btn.textContent = obs;
        btn.addEventListener('click', () => {
            ui.obsTextarea.value += (ui.obsTextarea.value ? '\n' : '') + obs;
        });
        ui.predefinedObs.appendChild(btn);
    });

    const obs = gradesData[activePeriod][activeCourse][student].observations || [];
    if (!obs.length) {
        ui.obsHistory.innerHTML = '<p class="text-gray-500">Sin observaciones.</p>';
    } else {
        const safeStudent = escapeHtml(student);
        obs.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)).forEach(o => {
            const safeText = escapeHtml(o.text).replace(/\n/g, '<br>');
            const safeTs = escapeHtml(o.timestamp);
            ui.obsHistory.innerHTML += `<div class="p-2 border-b"><div class="flex justify-between"><p class="flex-grow text-sm">${safeText}</p><div class="ml-4"><i class="fas fa-edit text-blue-500 cursor-pointer mr-2" data-action="edit-obs" data-student="${safeStudent}" data-timestamp="${safeTs}" title="Editar"></i><i class="fas fa-trash-alt text-red-500 cursor-pointer" data-action="delete-obs" data-student="${safeStudent}" data-timestamp="${safeTs}" title="Borrar"></i></div></div><p class="text-xs text-right mt-1">${new Date(o.timestamp).toLocaleString('es-CO')}</p></div>`;
        });
    }

    ui.obsModal.dataset.student = student;
    ui.obsModal.classList.add('active');
}

function requestDeleteObservation(student, ts) {
    showPasswordConfirm('Borrar', () => {
        gradesData[activePeriod][activeCourse][student].observations = gradesData[activePeriod][activeCourse][student].observations.filter(o => o.timestamp !== ts);
        saveGradesData(false);
        showObservationsModal(student);
    });
}

function requestEditObservation(student, ts) {
    showPasswordConfirm('Editar', () => {
        const obs = gradesData[activePeriod][activeCourse][student].observations.find(o => o.timestamp === ts);
        if (obs) {
            ui.editObsTextarea.value = obs.text;
            ui.editObsModal.dataset.student = student;
            ui.editObsModal.dataset.timestamp = ts;
            ui.editObsModal.classList.add('active');
        }
    });
}

function showGradesModal(student) {
    const sd = gradesData[activePeriod]?.[activeCourse]?.[student] || {};
    ui.gradesStudentName.textContent = student;
    ui.gradesGrid.innerHTML = '';
    ['cognitivoC', 'procedimentalP', 'actitudinalA'].forEach((pre, ix) => {
        const count = ix === 0
            ? appSettings.gradeStructure.cognitive
            : ix === 1
                ? appSettings.gradeStructure.procedural
                : appSettings.gradeStructure.attitudinal;
        for (let i = 1; i <= count; i++) {
            ui.gradesGrid.innerHTML += `<div class="col-span-1 flex items-center font-semibold text-sm">${pre.charAt(0).toUpperCase()}${i}:</div><div class="col-span-2"><input type="number" min="1" max="5" step="0.1" data-field="${pre}${i}" value="${escapeHtml(sd.grades?.[pre + i] || '')}" class="grade-input w-full"></div>`;
        }
    });
    ui.gradesModal.dataset.student = student;
    ui.gradesModal.classList.add('active');
}

function showStudentCountModal() {
    let total = 0;
    let html = '<div class="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-96 overflow-y-auto">';
    const activeC = getActiveCoursesForPeriod(activePeriod);

    Object.keys(allStudentsData).sort().forEach(c => {
        if (appSettings.hiddenCourses?.includes(c) || !activeC.includes(c)) return;
        const cnt = allStudentsData[c].length;
        total += cnt;
        html += `<div class="p-3 bg-gray-100 dark:bg-gray-700 rounded-lg flex flex-col items-center"><span class="font-bold text-lg">${escapeHtml(c)}</span><span class="text-sm">${cnt} est.</span></div>`;
    });

    ui.studentCountContent.innerHTML = html + `</div><div class="mt-6 pt-4 border-t text-center"><p class="text-xl font-bold">Total (${escapeHtml(activePeriod)}): <span class="text-blue-600">${total}</span></p></div>`;
    ui.studentCountModal.classList.add('active');
}

function showDetailedStats() {
    const students = allStudentsData[activeCourse] || [];
    const atRisk = [];
    const crit = [];

    students.forEach(s => {
        const sd = gradesData[activePeriod]?.[activeCourse]?.[s] || {};
        const def = parseFloat(calculateDef(sd.grades));
        const att = calculateAttendanceSummary(sd.attendance);
        if (!isNaN(def) && def < 3.0) atRisk.push({ name: s, def: def.toFixed(2) });
        if (att.absent > 3) crit.push({ name: s, count: att.absent });
    });

    ui.riskList.innerHTML = atRisk.length
        ? atRisk.map(s => `<div class="flex justify-between border-b p-1"><span>${escapeHtml(s.name)}</span><span class="font-bold">${s.def}</span></div>`).join('')
        : '<p class="text-gray-500 italic">Ninguno en riesgo.</p>';

    ui.absenceList.innerHTML = crit.length
        ? crit.map(s => `<div class="flex justify-between border-b p-1"><span>${escapeHtml(s.name)}</span><span class="font-bold">${s.count} fallas</span></div>`).join('')
        : '<p class="text-gray-500 italic">Ninguno crítico.</p>';

    const pLabels = appSettings.periods.map(p => p.name);
    const pAvgs = pLabels.map(pName => {
        let t = 0, c = 0;
        students.forEach(s => {
            const d = parseFloat(calculateDef(gradesData[pName]?.[activeCourse]?.[s]?.grades, pName));
            if (d > 0) { t += d; c++; }
        });
        return c > 0 ? (t / c).toFixed(2) : 0;
    });

    if (detailedChart) detailedChart.destroy();
    const chartText = getChartTextColor();
    const chartGrid = getChartGridColor();
    detailedChart = new Chart(ui.detailedPeriodChart.getContext('2d'), {
        type: 'bar',
        data: {
            labels: pLabels,
            datasets: [{ label: `Promedio ${activeCourse}`, data: pAvgs, backgroundColor: '#60a5fa' }]
        },
        options: {
            maintainAspectRatio: false,
            plugins: { legend: { labels: { color: chartText } } },
            scales: {
                x: { ticks: { color: chartText }, grid: { color: chartGrid } },
                y: { ticks: { color: chartText }, grid: { color: chartGrid } }
            }
        }
    });

    ui.detailedStatsModal.classList.add('active');
}

function openAdvancedDeleteModal() {
    const selectedStudents = Array.from(document.querySelectorAll('.student-checkbox:checked')).map(cb => cb.value);
    const modal = ui.advancedDeleteModal;

    document.getElementById('advDeleteSelectedCount').textContent = selectedStudents.length;
    ui.advDeleteCourseName.textContent = activeCourse || 'Ninguno';
    document.getElementById('advDeletePeriodName').textContent = activePeriod || '';

    // Seleccionar alcance inteligente según si hay alumnos marcados
    const defaultScope = selectedStudents.length > 0 ? 'selected' : 'current_course';
    const scopeRadio = modal.querySelector(`input[name="adv-delete-scope"][value="${defaultScope}"]`);
    if (scopeRadio) scopeRadio.checked = true;
    const periodRadio = modal.querySelector('input[name="adv-delete-period"][value="current"]');
    if (periodRadio) periodRadio.checked = true;

    // Reset checkboxes principales
    ['adv-del-grades', 'adv-del-attendance', 'adv-del-obs', 'adv-del-metadata', 'adv-del-students'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.checked = false;
    });
    modal.querySelector('input[name="adv-grades-mode"][value="all"]').checked = true;
    modal.querySelector('input[name="adv-att-mode"][value="all"]').checked = true;
    modal.querySelectorAll('.adv-grade-group, .adv-att-status').forEach(cb => cb.checked = false);
    document.getElementById('adv-meta-dates').checked = true;
    document.getElementById('adv-meta-columns').checked = true;
    document.getElementById('adv-meta-global').checked = false;

    // Poblar lista de cursos específicos
    const coursesList = document.getElementById('advDeleteCoursesList');
    coursesList.innerHTML = Object.keys(allStudentsData).sort().map(c =>
        `<label class="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" class="adv-course-check" value="${escapeHtml(c)}" ${c === activeCourse ? 'checked' : ''}><span>${escapeHtml(c)}</span></label>`
    ).join('');

    // Poblar componentes de notas dinámicamente según estructura actual
    const gs = appSettings.gradeStructure;
    const comps = [];
    for (let i = 1; i <= gs.cognitive; i++) comps.push({ group: 'cognitive', key: `cognitivoC${i}`, label: `C${i}` });
    for (let i = 1; i <= gs.procedural; i++) comps.push({ group: 'procedural', key: `procedimentalP${i}`, label: `P${i}` });
    for (let i = 1; i <= gs.attitudinal; i++) comps.push({ group: 'attitudinal', key: `actitudinalA${i}`, label: `A${i}` });

    document.getElementById('advGradeComponentsList').innerHTML = comps.map(comp =>
        `<label class="flex items-center gap-1 cursor-pointer p-1 rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"><input type="checkbox" class="adv-grade-comp" data-group="${comp.group}" value="${comp.key}"><span>${comp.label}</span></label>`
    ).join('');

    // Poblar fechas de asistencia del curso actual
    const dates = activeCourse ? getAttendanceDates(activeCourse) : [];
    const datesContainer = document.getElementById('advAttDatesList');
    datesContainer.innerHTML = dates.length
        ? dates.map(d => {
            const ds = d.toISOString().split('T')[0];
            return `<label class="flex items-center gap-1 cursor-pointer"><input type="checkbox" class="adv-att-date" value="${ds}"><span>${d.getDate()}/${d.getMonth() + 1}</span></label>`;
        }).join('')
        : '<span class="col-span-full text-gray-500 italic">Sin fechas configuradas para este curso.</span>';

    updateAdvancedDeleteUI();
    modal.classList.add('active');
}

function updateAdvancedDeleteUI() {
    const modal = ui.advancedDeleteModal;
    const scope = modal.querySelector('input[name="adv-delete-scope"]:checked')?.value || 'selected';
    const periodMode = modal.querySelector('input[name="adv-delete-period"]:checked')?.value || 'current';

    document.getElementById('advDeleteCoursesBox').classList.toggle('hidden', scope !== 'specific_courses');

    const delGrades = document.getElementById('adv-del-grades').checked;
    const gradesMode = modal.querySelector('input[name="adv-grades-mode"]:checked')?.value || 'all';
    document.getElementById('advGradesDetails').classList.toggle('hidden', !delGrades);
    document.getElementById('advGradeComponentsBox').classList.toggle('hidden', !delGrades || gradesMode !== 'specific');

    const delAtt = document.getElementById('adv-del-attendance').checked;
    const attMode = modal.querySelector('input[name="adv-att-mode"]:checked')?.value || 'all';
    document.getElementById('advAttendanceDetails').classList.toggle('hidden', !delAtt);
    document.getElementById('advAttDatesBox').classList.toggle('hidden', !delAtt || attMode !== 'dates');
    document.getElementById('advAttStatusBox').classList.toggle('hidden', !delAtt || attMode !== 'status');

    const delMeta = document.getElementById('adv-del-metadata').checked;
    document.getElementById('advMetaDetails').classList.toggle('hidden', !delMeta);

    // Construir resumen en vivo
    const actions = [];
    if (delGrades) {
        if (gradesMode === 'all') actions.push('Todas las notas');
        else {
            const comps = Array.from(modal.querySelectorAll('.adv-grade-comp:checked')).map(cb => cb.nextElementSibling.textContent);
            actions.push(comps.length ? `Notas (${comps.join(', ')})` : 'Notas (sin componentes elegidos)');
        }
    }
    if (delAtt) {
        if (attMode === 'all') actions.push('Toda la asistencia');
        else if (attMode === 'dates') {
            const dts = Array.from(modal.querySelectorAll('.adv-att-date:checked')).map(cb => cb.nextElementSibling.textContent);
            actions.push(dts.length ? `Asistencia (${dts.join(', ')})` : 'Asistencia (sin fechas elegidas)');
        } else {
            const sts = Array.from(modal.querySelectorAll('.adv-att-status:checked')).map(cb => cb.parentElement.textContent.trim());
            actions.push(sts.length ? `Asistencia (${sts.join(', ')})` : 'Asistencia (sin estados elegidos)');
        }
    }
    if (document.getElementById('adv-del-obs').checked) actions.push('Observaciones');
    if (delMeta) {
        const metaParts = [];
        if (document.getElementById('adv-meta-dates').checked) metaParts.push('Bitácoras');
        if (document.getElementById('adv-meta-columns').checked) metaParts.push('Detalles de actividad');
        if (document.getElementById('adv-meta-global').checked) metaParts.push('Diario general');
        actions.push(metaParts.length ? metaParts.join(' + ') : 'Metadatos (sin selección)');
    }
    if (document.getElementById('adv-del-students').checked) actions.push('ELIMINAR ALUMNOS DE LA LISTA');

    let targetDesc = '';
    if (scope === 'selected') {
        const cnt = document.querySelectorAll('.student-checkbox:checked').length;
        targetDesc = `${cnt} alumno(s) seleccionado(s) de ${activeCourse || '—'}`;
    } else if (scope === 'current_course') {
        targetDesc = `todo el curso ${activeCourse || '—'}`;
    } else if (scope === 'specific_courses') {
        const cs = Array.from(modal.querySelectorAll('.adv-course-check:checked')).map(cb => cb.value);
        targetDesc = cs.length ? `los cursos ${cs.join(', ')}` : 'ningún curso seleccionado';
    } else {
        targetDesc = 'TODOS los cursos';
    }

    const periodDesc = periodMode === 'all' ? 'TODOS los periodos' : activePeriod;
    const summaryEl = document.getElementById('advDeleteSummary');
    if (!actions.length) {
        summaryEl.textContent = 'Selecciona qué deseas borrar para ver el resumen antes de confirmar con tu PIN.';
    } else {
        summaryEl.innerHTML = `<strong>Resumen:</strong> Se borrará <strong>${escapeHtml(actions.join(' | '))}</strong> para <strong>${escapeHtml(targetDesc)}</strong> en <strong>${escapeHtml(periodDesc)}</strong>. Requiere PIN.`;
    }
}

function handleAdvancedDelete() {
    const modal = ui.advancedDeleteModal;
    const scope = modal.querySelector('input[name="adv-delete-scope"]:checked').value;
    const periodMode = modal.querySelector('input[name="adv-delete-period"]:checked').value;

    const delG = document.getElementById('adv-del-grades').checked;
    const delA = document.getElementById('adv-del-attendance').checked;
    const delO = document.getElementById('adv-del-obs').checked;
    const delM = document.getElementById('adv-del-metadata').checked;
    const delS = document.getElementById('adv-del-students').checked;

    if (!delG && !delA && !delO && !delM && !delS) {
        return showMessage('Selecciona al menos un elemento para borrar.', 'error');
    }

    // Validar alcance
    let targetCourses = [];
    const selectedStudents = Array.from(document.querySelectorAll('.student-checkbox:checked')).map(cb => cb.value);

    if (scope === 'selected') {
        if (!selectedStudents.length) return showMessage('No hay alumnos seleccionados en la tabla.', 'error');
        targetCourses = [activeCourse];
    } else if (scope === 'current_course') {
        if (!activeCourse) return showMessage('No hay curso activo.', 'error');
        targetCourses = [activeCourse];
    } else if (scope === 'specific_courses') {
        targetCourses = Array.from(modal.querySelectorAll('.adv-course-check:checked')).map(cb => cb.value);
        if (!targetCourses.length) return showMessage('Selecciona al menos un curso.', 'error');
    } else {
        targetCourses = Object.keys(allStudentsData);
    }

    // Validar sub-opciones de notas
    const gradesMode = modal.querySelector('input[name="adv-grades-mode"]:checked').value;
    const selectedGradeFields = Array.from(modal.querySelectorAll('.adv-grade-comp:checked')).map(cb => cb.value);
    if (delG && gradesMode === 'specific' && !selectedGradeFields.length) {
        return showMessage('Selecciona al menos un componente de notas (ej. C1, P1).', 'error');
    }

    // Validar sub-opciones de asistencia
    const attMode = modal.querySelector('input[name="adv-att-mode"]:checked').value;
    const selectedAttDates = Array.from(modal.querySelectorAll('.adv-att-date:checked')).map(cb => cb.value);
    const selectedAttStatuses = Array.from(modal.querySelectorAll('.adv-att-status:checked')).map(cb =>
        cb.value === 'true' ? true : cb.value === 'false' ? false : cb.value
    );
    if (delA && attMode === 'dates' && !selectedAttDates.length) {
        return showMessage('Selecciona al menos una fecha de asistencia.', 'error');
    }
    if (delA && attMode === 'status' && !selectedAttStatuses.length) {
        return showMessage('Selecciona al menos un estado de asistencia.', 'error');
    }

    // Validar sub-opciones de metadatos
    const delMetaDates = document.getElementById('adv-meta-dates').checked;
    const delMetaCols = document.getElementById('adv-meta-columns').checked;
    const delMetaGlobal = document.getElementById('adv-meta-global').checked;
    if (delM && !delMetaDates && !delMetaCols && !delMetaGlobal) {
        return showMessage('Selecciona qué bitácoras o metadatos deseas borrar.', 'error');
    }

    const targetPeriods = periodMode === 'all'
        ? Array.from(new Set([...appSettings.periods.map(p => p.name), ...Object.keys(gradesData)]))
        : [activePeriod];

    showPasswordConfirm('Confirmar Limpieza Irreversible', async () => {
        if (typeof createCloudSnapshot === 'function') {
            await createCloudSnapshot('Antes de limpieza avanzada', { silent: true });
        }
        targetPeriods.forEach(pName => {
            targetCourses.forEach(c => {
                const cd = gradesData[pName]?.[c];
                const studentsInScope = (scope === 'selected' && c === activeCourse)
                    ? selectedStudents
                    : [...(allStudentsData[c] || [])];

                if (cd) {
                    if (delM) {
                        if (delMetaDates) cd.dateNotes = {};
                        if (delMetaCols) cd.columnNotes = {};
                    }

                    studentsInScope.forEach(s => {
                        if (!cd[s]) return;
                        if (delS) {
                            delete cd[s];
                            return;
                        }
                        if (delG) {
                            if (gradesMode === 'all') {
                                cd[s].grades = {};
                            } else {
                                selectedGradeFields.forEach(f => delete cd[s].grades?.[f]);
                            }
                        }
                        if (delA && cd[s].attendance) {
                            if (attMode === 'all') {
                                cd[s].attendance = {};
                            } else if (attMode === 'dates') {
                                selectedAttDates.forEach(ds => delete cd[s].attendance[ds]);
                            } else if (attMode === 'status') {
                                Object.keys(cd[s].attendance).forEach(ds => {
                                    if (selectedAttStatuses.includes(cd[s].attendance[ds])) {
                                        delete cd[s].attendance[ds];
                                    }
                                });
                            }
                        }
                        if (delO) cd[s].observations = [];
                    });
                }
            });
        });

        if (delM && delMetaGlobal) {
            if (scope === 'all_courses') globalNotes = [];
            else globalNotes = globalNotes.filter(n => !targetCourses.includes(n.room));
            saveGlobalNotesData();
        }

        if (delS) {
            targetCourses.forEach(c => {
                if (scope === 'selected' && c === activeCourse) {
                    allStudentsData[c] = (allStudentsData[c] || []).filter(s => !selectedStudents.includes(s));
                } else {
                    allStudentsData[c] = [];
                }
            });
            saveStudentsData(false);
        }

        saveGradesData(false);
        modal.classList.remove('active');
        renderTable();
        showMessage('Limpieza ejecutada correctamente.', 'success');
    });
}

function showRankingModal() {
    const data = calculateRankings();
    ui.rankingPeriodName.textContent = activePeriod;
    if (!data.length) {
        ui.rankingContent.innerHTML = '<p class="text-center">Sin datos.</p>';
        return ui.rankingModal.classList.add('active');
    }

    let html = `<div class="mb-8"><h4 class="text-xl font-bold mb-3 text-center">Comparativa General</h4><div class="h-64"><canvas id="courseComparisonChart"></canvas></div></div><div class="bg-gray-100 dark:bg-gray-700 p-4 rounded-lg"><h4 class="text-xl font-bold mb-3 text-center">Ranking de Cursos</h4><ol class="list-decimal list-inside">${data.map(c => `<li class="mb-1"><strong>${escapeHtml(c.courseName)}</strong> - Prom: <span class="text-blue-600">${c.average.toFixed(2)}</span></li>`).join('')}</ol></div>`;

    data.forEach(c => {
        const rows = c.students.map((s, i) => `<tr class="${i < 5 ? 'bg-yellow-100 dark:bg-yellow-800/30' : ''}"><td class="p-2 w-12 text-center font-bold">${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i < 5 ? '⭐' : (i + 1) + '.'}</td><td class="p-2">${escapeHtml(s.name)}</td><td class="p-2 text-center">${s.def.toFixed(2)}</td></tr>`).join('');
        html += `<div class="border rounded-lg p-4 mt-6"><h5 class="text-lg font-bold mb-2">Puestos en ${escapeHtml(c.courseName)}</h5><div class="max-h-60 overflow-y-auto"><table class="w-full text-sm"><thead class="sticky top-0 bg-gray-50 dark:bg-gray-700"><tr><th class="p-2">N°</th><th class="p-2 text-left">Estudiante</th><th class="p-2">DEF</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
    });

    ui.rankingContent.innerHTML = html;
    ui.rankingModal.classList.add('active');

    setTimeout(() => {
        const chartText = getChartTextColor();
        const chartGrid = getChartGridColor();
        new Chart(document.getElementById('courseComparisonChart').getContext('2d'), {
            type: 'bar',
            data: {
                labels: data.map(c => c.courseName),
                datasets: [{ label: 'Promedio', data: data.map(c => c.average.toFixed(2)), backgroundColor: '#34d399' }]
            },
            options: {
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                    x: { ticks: { color: chartText }, grid: { color: chartGrid } },
                    y: { ticks: { color: chartText }, grid: { color: chartGrid } }
                }
            }
        });
    }, 100);
}

function switchBulkStudentsTab(tabName) {
    const map = {
        single: { btn: 'bulkTabSingle', pane: 'bulkPaneSingle' },
        multi: { btn: 'bulkTabMulti', pane: 'bulkPaneMulti' },
        courses: { btn: 'bulkTabCourses', pane: 'bulkPaneCourses' }
    };
    Object.keys(map).forEach(k => {
        document.getElementById(map[k].btn)?.classList.toggle('active', k === tabName);
        document.getElementById(map[k].pane)?.classList.toggle('hidden', k !== tabName);
    });
}

function renderBulkStudentsModal() {
    if (!ui.bulkStudentsModal) return;
    const courses = Object.keys(allStudentsData).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    if (ui.bulkCourseSelector) {
        ui.bulkCourseSelector.innerHTML = courses.length
            ? courses.map(c => `<option value="${escapeHtml(c)}" ${c === activeCourse ? 'selected' : ''}>${escapeHtml(c)} (${(allStudentsData[c] || []).length} est.)</option>`).join('')
            : '<option value="">— Crea un curso primero —</option>';
    }

    if (ui.bulkCoursesList) {
        ui.bulkCoursesList.innerHTML = courses.length
            ? courses.map(c => `<div class="flex items-center justify-between p-2 rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"><div><strong>${escapeHtml(c)}</strong> <span class="text-gray-500">(${(allStudentsData[c] || []).length})</span></div><i class="fas fa-trash-alt text-red-500 cursor-pointer hover:text-red-700" data-action="delete-course" data-course="${escapeHtml(c)}" title="Eliminar curso"></i></div>`).join('')
            : '<p class="col-span-full text-center text-gray-500 py-2">No hay cursos creados todavía.</p>';
    }
}

function openBulkStudentsModal(defaultTab = 'single') {
    if (ui.bulkSingleTextarea) ui.bulkSingleTextarea.value = '';
    if (ui.bulkMultiTextarea) ui.bulkMultiTextarea.value = '';
    if (ui.newCourseNameInput) ui.newCourseNameInput.value = '';
    renderBulkStudentsModal();
    switchBulkStudentsTab(defaultTab);
    ui.bulkStudentsModal.classList.add('active');
}
