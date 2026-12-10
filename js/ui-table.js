// Renderizado de navegación, tabla principal, edición en línea y panel de estadísticas

function setupPeriodSelector() {
    if (!ui.periodSelector) return;
    ui.periodSelector.innerHTML = '';
    appSettings.periods.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.name;
        opt.textContent = p.name;
        if (p.name === activePeriod) opt.selected = true;
        ui.periodSelector.appendChild(opt);
    });
}

function generateTabs() {
    if (!ui.tabNavigation) return;
    ui.tabNavigation.innerHTML = '';
    const currentSchedule = schedulesByPeriod[activePeriod] || (activePeriod === 'Periodo 1' ? baseScheduleP1 : baseScheduleP2);

    for (const day in currentSchedule) {
        const coursesForDay = currentSchedule[day].filter(g => appSettings.hiddenCourses ? !appSettings.hiddenCourses.includes(g) : true);
        if (coursesForDay.length > 0) {
            const block = document.createElement('div');
            block.className = 'daily-group-block';
            block.innerHTML = `<div class="daily-group-title">${escapeHtml(day)}</div><div class="group-buttons-wrapper"></div>`;
            const wrapper = block.querySelector('.group-buttons-wrapper');
            coursesForDay.forEach(g => {
                const btn = document.createElement('button');
                btn.id = 'tab-' + g;
                btn.className = 'tab-button';
                btn.textContent = g;
                btn.addEventListener('click', () => switchCourse(g));
                wrapper.appendChild(btn);
            });
            ui.tabNavigation.appendChild(block);
        }
    }
}

function switchCourse(course) {
    activeCourse = course;
    if (activeCourse) ensureCourseData(activePeriod, activeCourse);
    document.querySelectorAll('.tab-button.active').forEach(b => b.classList.remove('active'));
    if (activeCourse) {
        const tab = document.getElementById('tab-' + activeCourse);
        if (tab) tab.classList.add('active');
    }
    renderTable();
}

function calculateAndDisplayStats() {
    if (!activeCourse) return;
    const data = gradesData[activePeriod]?.[activeCourse] || {};
    const students = allStudentsData[activeCourse] || [];
    ui.statsPanel.innerHTML = '';
    if (!students.length) return;

    let tDef = 0, count = 0, attCount = 0;
    const nvls = { "Bajo": 0, "Básico": 0, "Alto": 0, "Superior": 0, "N/A": 0 };

    students.forEach(s => {
        const sData = data[s] || {};
        const def = parseFloat(calculateDef(sData.grades));
        if (!isNaN(def) && def > 0) { tDef += def; count++; }
        nvls[determineNivel(def) || "N/A"]++;
        attCount += calculateAttendanceSummary(sData.attendance).attended;
    });

    const totalSess = students.length * getAttendanceDates(activeCourse).length;
    const avg = count > 0 ? (tDef / count).toFixed(2) : "0.00";
    const attPct = totalSess > 0 ? ((attCount / totalSess) * 100).toFixed(1) : 0;

    ui.statsPanel.innerHTML = `
        <div class="stat-item"><p class="font-bold text-lg">${avg}</p><p class="text-sm text-gray-500 dark:text-gray-400">Promedio</p></div>
        <div class="stat-item"><p class="font-bold text-lg">${attPct}%</p><p class="text-sm text-gray-500 dark:text-gray-400">Asistencia</p></div>
        <div id="statsChartContainer" class="stat-item"><canvas id="nivelChart"></canvas></div>
    `;

    if (statsChart) statsChart.destroy();
    const textColor = getChartTextColor();
    statsChart = new Chart(document.getElementById('nivelChart').getContext('2d'), {
        type: 'pie',
        data: {
            labels: ['Superior', 'Alto', 'Básico', 'Bajo', 'N/A'],
            datasets: [{
                data: [nvls.Superior, nvls.Alto, nvls.Básico, nvls.Bajo, nvls['N/A']],
                backgroundColor: ['#3b82f6', '#22c55e', '#eab308', '#ef4444', '#9ca3af'],
                borderColor: document.documentElement.classList.contains('dark') ? '#111827' : '#ffffff',
                borderWidth: 1
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { position: 'right', labels: { color: textColor, boxWidth: 12, font: { size: 11 } } }
            }
        }
    });
}

function buildTableHeader(attendanceDates, data, gs) {
    const p = appSettings.percentages;
    const periods = appSettings.periods || [];

    const getColNotes = (pre, count, label, pct, pctClass) => {
        let html = '';
        for (let i = 1; i <= count; i++) {
            const hasNote = data.columnNotes?.[pre + i] ? 'text-amber-300' : 'text-blue-200/70';
            html += `<th class="grade-column">N${i} <i class="fas fa-users cursor-pointer text-[10px] ml-0.5 text-blue-200/70 hover:text-green-300" data-action="group-grade" data-field="${label}${pre}${i}" data-label="${label} N${i} (${pre}${i})" title="Nota masiva"></i> <i class="fas fa-comment cursor-pointer text-[10px] ml-0.5 ${hasNote} hover:text-amber-300" data-action="grade-note" data-group="${pre}${i}" title="Detalle de actividad"></i></th>`;
        }
        html += `<th class="grade-column ${pctClass}">${pct}%</th>`;
        return html;
    };

    const cHead = getColNotes('C', gs.cognitive, 'cognitivo', p.cognitive, 'hdr-cognitivo');
    const pHead = getColNotes('P', gs.procedural, 'procedimental', p.procedural, 'hdr-procedimental');
    const aHead = getColNotes('A', gs.attitudinal, 'actitudinal', p.attitudinal, 'hdr-actitudinal');

    const periodHeaders = periods.map((pr, idx) =>
        `<th class="hdr-navy" title="${escapeHtml(pr.name)}">P${idx + 1}</th>`
    ).join('');

    let attRow1 = '';
    let attRow2 = '';
    let attRow3 = '';
    if (showAttendanceColumns) {
        const attSpan = 1 + attendanceDates.length;
        attRow1 = `<th class="attendance-column hdr-attendance" colspan="${attSpan}">CONTROL DE ASISTENCIA</th>`;
        attRow2 = `<th class="attendance-column hdr-attendance" colspan="${attSpan}">ASISTENCIA POR FECHA</th>`;
        const monthNames = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
        const dHead = attendanceDates.map(d => {
            const ds = d.toISOString().split('T')[0];
            const note = data.dateNotes?.[ds] ? 'text-yellow-300' : 'text-blue-200/80';
            const dayStr = String(d.getDate()).padStart(2, '0');
            const monStr = monthNames[d.getMonth()] || '';
            return `<th class="date-header attendance-column"><div class="date-label-wrap"><span>${dayStr} ${monStr}</span><i class="fas fa-comment-dots cursor-pointer hover:text-yellow-300 text-[11px] ${note}" data-action="date-note" data-date="${ds}" title="Bitácora del ${dayStr} ${monStr}"></i></div><div class="flex flex-col items-center"><button class="attendance-bulk-btn bg-green-500" data-action="mark-all-attendance" data-date="${ds}" data-status="true">✓</button><button class="attendance-bulk-btn bg-red-500" data-action="mark-all-attendance" data-date="${ds}" data-status="false">✗</button><button class="attendance-bulk-btn bg-indigo-500" data-action="mark-all-attendance" data-date="${ds}" data-status="excused">E</button><button class="attendance-bulk-btn bg-yellow-500" data-action="mark-all-attendance" data-date="${ds}" data-status="late">T</button></div></th>`;
        }).join('');
        attRow3 = `<th class="attendance-column hdr-navy">ASIST.</th>${dHead}`;
    }

    const leftSpan = 4 + periods.length + 2;
    const rightSpan = 3 + (gs.cognitive + 1) + (gs.procedural + 1) + (gs.attitudinal + 1) + 3;

    return `<thead>
        <tr class="platform-row-1">
            <th colspan="${leftSpan}" class="hdr-navy text-center">GRUPO: ${escapeHtml(activeCourse)} · ${escapeHtml(activePeriod)}</th>
            ${attRow1}
            <th colspan="${rightSpan}" class="hdr-navy text-center">ASIGNATURA: ${escapeHtml((appSettings.subject || '').toUpperCase())}</th>
        </tr>
        <tr class="platform-row-2">
            <th colspan="${leftSpan}" class="hdr-navy"></th>
            ${attRow2}
            <th class="grade-column hdr-logros" colspan="3">Logros</th>
            <th class="grade-column hdr-cognitivo" colspan="${gs.cognitive + 1}">Cognitivo</th>
            <th class="grade-column hdr-procedimental" colspan="${gs.procedural + 1}">Procedimental</th>
            <th class="grade-column hdr-actitudinal" colspan="${gs.attitudinal + 1}">Actitudinal</th>
            <th class="grade-column hdr-navy" colspan="3">Final</th>
        </tr>
        <tr class="platform-row-3">
            <th class="sticky-left sticky-col-select hdr-navy"><input type="checkbox" id="selectAllCheckbox"></th>
            <th class="sticky-left sticky-col-no hdr-navy">N</th>
            <th class="sticky-left sticky-col-name hdr-navy">Nombre</th>
            <th class="sticky-left sticky-col-actions hdr-navy">Acciones</th>
            ${periodHeaders}
            <th class="hdr-navy" title="Definitiva acumulada de periodos">Def</th>
            <th class="hdr-navy" title="Nota mínima requerida en periodos restantes para aprobar con 3.0">NM</th>
            ${attRow3}
            <th class="grade-column hdr-navy">L1</th>
            <th class="grade-column hdr-navy">L2</th>
            <th class="grade-column hdr-navy">L3</th>
            ${cHead}
            ${pHead}
            ${aHead}
            <th class="grade-column col-def hdr-def">Def</th>
            <th class="grade-column col-au hdr-navy" title="Ausencias en el periodo">Au</th>
            <th class="grade-column col-nivel hdr-navy">Nivel</th>
        </tr>
    </thead>`;
}

function renderTable() {
    if (!activeCourse) {
        return ui.attendanceTableContainer.innerHTML = '<div class="p-4 text-center">No hay cursos en el horario de este periodo.</div>';
    }
    const config = allStudentsData[activeCourse];
    if (!config || !config.length) {
        return ui.attendanceTableContainer.innerHTML = `<div class="p-4 text-center">No hay estudiantes. <button class="text-blue-500 underline" data-action="manage-course">Añadir alumnos</button></div>`;
    }

    const data = gradesData[activePeriod]?.[activeCourse] || {};
    const dates = getAttendanceDates(activeCourse);
    const term = ui.searchBox.value.toLowerCase();
    const filtered = config.filter(s => {
        if (!s.toLowerCase().includes(term)) return false;
        if (activeTableFilter === 'all') return true;
        const sd = data[s] || { grades: {}, attendance: {}, observations: [] };
        const defNum = parseFloat(calculateDef(sd.grades));
        const att = calculateAttendanceSummary(sd.attendance);
        if (activeTableFilter === 'risk') return defNum > 0 && defNum < 3.0;
        if (activeTableFilter === 'no_grades') return isNaN(defNum) || defNum === 0;
        if (activeTableFilter === 'with_obs') return (sd.observations || []).length > 0;
        if (activeTableFilter === 'high_abs') return att.absent > 3;
        return true;
    });
    const gs = appSettings.gradeStructure;
    const periods = appSettings.periods || [];

    ui.courseTitle.innerHTML = `Grupo: ${escapeHtml(activeCourse)} <i class="fas fa-edit text-lg text-gray-400 hover:text-blue-500 cursor-pointer ml-2" data-action="manage-course" title="Gestionar alumnos"></i><button data-action="general-obs" class="ml-4 text-xs bg-blue-100 dark:bg-blue-900/50 text-blue-800 dark:text-blue-200 border-blue-200 dark:border-blue-700 px-2 py-1 rounded shadow-sm border font-normal"><i class="fas fa-bullhorn mr-1"></i> Diario</button>`;
    ui.courseInfo.textContent = `Profesor: ${appSettings.professor} | Asignatura: ${appSettings.subject}`;

    const attWidth = showAttendanceColumns ? (110 + dates.length * 55) : 0;
    const gradesWidth = 180 + (gs.cognitive + gs.procedural + gs.attitudinal + 3) * 62 + 190;
    const minWidth = 420 + (periods.length * 44) + attWidth + gradesWidth;

    let html = `<table class="platform-table" style="min-width:${minWidth}px">` + buildTableHeader(dates, data, gs) + '<tbody>';

    filtered.forEach((s, idx) => {
        const sd = data[s] || { grades: {}, attendance: {}, observations: [], logros: {} };
        const breakdown = calculateComponentBreakdown(sd.grades);
        const def = breakdown.def;
        const nivel = determineNivel(def);
        const att = calculateAttendanceSummary(sd.attendance);
        const pSummary = calculateStudentPeriodsSummary(activeCourse, s);
        const safeName = escapeHtml(s);

        const periodCells = periods.map((pr, pIdx) => {
            const v = pSummary.periodDefs[pIdx];
            return `<td class="period-hist-cell" data-period="${escapeHtml(pr.name)}">${v > 0 ? v.toFixed(1) : ''}</td>`;
        }).join('');

        const logrosHtml = ['L1', 'L2', 'L3'].map(slot => {
            const code = getEffectiveLogroCode(data, sd, slot);
            return `<td class="grade-column logro-cell" data-student="${safeName}" data-slot="${slot}"><span class="grade-box-val">${escapeHtml(code)}</span></td>`;
        }).join('');

        const getGHTML = (pre, count) => Array.from({ length: count }, (_, i) => {
            const raw = sd.grades?.[pre + (i + 1)];
            const formatted = raw ? parseFloat(raw).toFixed(1) : '';
            return `<td class="grade-column grade-cell" data-student="${safeName}" data-field="${pre}${i + 1}"><span class="grade-box-val">${formatted}</span></td>`;
        }).join('');

        let attColsHtml = '';
        if (showAttendanceColumns) {
            const attHtml = dates.map(d => {
                const ds = d.toISOString().split('T')[0];
                const stat = sd.attendance?.[ds];
                const cls = stat === true ? 'attended' : stat === false ? 'absent' : stat === 'excused' ? 'excused' : stat === 'late' ? 'late' : '';
                return `<td class="attendance-cell"><div class="attendance-box ${cls}" data-student="${safeName}" data-date="${ds}">${stat === true ? '✓' : stat === false ? '✗' : stat === 'excused' ? 'E' : stat === 'late' ? 'T' : ''}</div></td>`;
            }).join('');
            attColsHtml = `<td class="sticky-col-summary"><div class="text-xs">✓:${att.attended} ✗:${att.absent}</div><div class="text-xs">E:${att.excused} T:${att.late}</div></td>${attHtml}`;
        }

        const nClass = getNivelClass(nivel);
        html += `<tr>
            <td class="sticky-left sticky-col-select"><input type="checkbox" class="student-checkbox" value="${safeName}"></td>
            <td class="sticky-left sticky-col-no">${idx + 1}</td>
            <td class="sticky-left sticky-col-name" style="font-size:0.8rem">${safeName}</td>
            <td class="sticky-left sticky-col-actions"><i class="fas fa-comment action-icon ${sd.observations?.length ? 'has-obs' : ''}" data-action="observations" data-student="${safeName}" title="Observaciones"></i><i class="fas fa-id-card action-icon" data-action="bulletin" data-student="${safeName}" title="Boletín"></i><i class="fas fa-chart-line action-icon" data-action="report" data-student="${safeName}" title="Ficha"></i><i class="fas fa-edit action-icon action-grades-btn" data-action="grades" data-student="${safeName}" title="Calificar"></i></td>
            ${periodCells}
            <td class="period-accum-cell">${pSummary.accumulated}</td>
            <td class="period-nm-cell ${pSummary.nmDanger ? 'nm-danger' : ''}">${pSummary.nm}</td>
            ${attColsHtml}
            ${logrosHtml}
            ${getGHTML('cognitivoC', gs.cognitive)}
            <td class="grade-column col-pct col-pct-cog">${breakdown.cogGrade}</td>
            ${getGHTML('procedimentalP', gs.procedural)}
            <td class="grade-column col-pct col-pct-pro">${breakdown.proGrade}</td>
            ${getGHTML('actitudinalA', gs.attitudinal)}
            <td class="grade-column col-pct col-pct-act">${breakdown.actGrade}</td>
            <td class="grade-column col-def ${nClass}">${def}</td>
            <td class="grade-column col-au">${att.absent || ''}</td>
            <td class="grade-column col-nivel ${nClass}">${nivel}</td>
        </tr>`;
    });

    ui.attendanceTableContainer.innerHTML = html + '</tbody></table>';
    ui.attendanceTableContainer.querySelector('#selectAllCheckbox')?.addEventListener('change', e => {
        document.querySelectorAll('.student-checkbox').forEach(cb => cb.checked = e.target.checked);
    });
    syncLogrosPanelUI();
    calculateAndDisplayStats();
}

function syncLogrosPanelUI() {
    if (!ui.logrosConfigPanel || !activeCourse) return;
    ensureCourseData(activePeriod, activeCourse);
    const cfg = gradesData[activePeriod][activeCourse].logrosConfig;
    if (ui.logrosCalcMode) ui.logrosCalcMode.value = cfg.mode || 'aspect';
    ui.logrosConfigPanel.querySelectorAll('.logros-cfg-input').forEach(inp => {
        const slot = inp.dataset.logroSlot;
        const nivel = inp.dataset.logroNivel;
        inp.value = cfg[slot]?.[nivel] || '';
    });
}

function enableLogroEdit(cell) {
    if (isReadOnlyMode || cell.querySelector('input')) return;
    const { student, slot } = cell.dataset;
    ensureStudentData(activePeriod, activeCourse, student);
    const courseData = gradesData[activePeriod][activeCourse];
    const sd = courseData[student];

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'logro-input';
    input.maxLength = 12;
    input.value = getEffectiveLogroCode(courseData, sd, slot);
    cell.textContent = '';
    cell.appendChild(input);
    input.focus();
    input.select();

    const saveAndExit = () => {
        if (cell.querySelector('input')) updateLogro(student, slot, input.value, cell);
    };
    input.addEventListener('blur', saveAndExit);
    input.addEventListener('keydown', e => {
        const keys = ['Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'];
        if (!keys.includes(e.key)) return;
        e.preventDefault();
        const cells = Array.from(ui.attendanceTableContainer.querySelectorAll('.logro-cell'));
        const idx = cells.indexOf(cell);
        let next = e.key === 'Enter' || e.key === 'ArrowDown'
            ? cells[idx + 3]
            : e.key === 'ArrowUp'
                ? cells[idx - 3]
                : e.key === 'ArrowRight' || e.key === 'Tab'
                    ? cells[idx + 1]
                    : cells[idx - 1];
        input.blur();
        if (next) setTimeout(() => enableLogroEdit(next), 0);
    });
}

function updateLogro(student, slot, value, cell) {
    ensureStudentData(activePeriod, activeCourse, student);
    const courseData = gradesData[activePeriod][activeCourse];
    const sd = courseData[student];
    const clean = String(value || '').trim();
    if ((sd.logros[slot] || '') !== clean) pushUndoState(`Logro ${slot} (${student})`);
    if (clean === '') delete sd.logros[slot];
    else sd.logros[slot] = clean;

    if (cell) {
        const effective = getEffectiveLogroCode(courseData, sd, slot);
        cell.innerHTML = `<span class="grade-box-val">${escapeHtml(effective)}</span>`;
    }
    saveGradesData(false);
}

function enableEdit(cell) {
    if (isReadOnlyMode || cell.querySelector('input')) return;
    const { student, field } = cell.dataset;
    ensureStudentData(activePeriod, activeCourse, student);

    const input = document.createElement('input');
    input.type = 'number';
    input.min = '1';
    input.max = '5';
    input.step = '0.1';
    input.className = 'grade-input';
    const val = gradesData[activePeriod][activeCourse][student].grades?.[field];
    input.value = !isNaN(parseFloat(val)) ? parseFloat(val).toFixed(1) : '';
    cell.textContent = '';
    cell.appendChild(input);
    input.focus();

    const saveAndExit = () => {
        if (cell.querySelector('input')) updateGrade(student, field, input.value, cell);
    };
    input.addEventListener('blur', saveAndExit);
    input.addEventListener('keydown', (e) => {
        const keys = ['Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'];
        if (!keys.includes(e.key)) return;
        e.preventDefault();
        const cells = Array.from(ui.attendanceTableContainer.querySelectorAll('.grade-cell'));
        const idx = cells.indexOf(cell);
        const w = appSettings.gradeStructure.cognitive + appSettings.gradeStructure.procedural + appSettings.gradeStructure.attitudinal;
        let next = e.key === 'Enter' || e.key === 'ArrowDown'
            ? cells[idx + w]
            : e.key === 'ArrowUp'
                ? cells[idx - w]
                : e.key === 'ArrowRight' || e.key === 'Tab'
                    ? cells[idx + 1]
                    : cells[idx - 1];
        input.blur();
        if (next) setTimeout(() => enableEdit(next), 0);
    });
}

function updateGrade(student, field, value, cell) {
    const course = ui.voiceGradeModal?.classList.contains('active') ? ui.voiceCourseSelector.value : activeCourse;
    ensureStudentData(activePeriod, course, student);
    const sd = gradesData[activePeriod][course][student];
    let numVal = parseFloat(value);

    if (value !== '' && (isNaN(numVal) || numVal < 1 || numVal > 5)) {
        showMessage('Nota inválida.', 'error');
        if (cell) {
            const prev = sd.grades[field] ? parseFloat(sd.grades[field]).toFixed(1) : '';
            cell.innerHTML = `<span class="grade-box-val">${prev}</span>`;
        }
        return false;
    }

    if (String(sd.grades[field] || '') !== String(value || '')) {
        pushUndoState(`Nota (${student})`);
    }
    sd.grades[field] = value;
    if (cell) {
        const formatted = value !== '' ? numVal.toFixed(1) : '';
        cell.innerHTML = `<span class="grade-box-val">${formatted}</span>`;
        const r = cell.closest('tr');
        if (r) {
            const breakdown = calculateComponentBreakdown(sd.grades);
            const d = breakdown.def;
            const n = determineNivel(d);
            const cls = getNivelClass(n);

            const cCog = r.querySelector('.col-pct-cog');
            const cPro = r.querySelector('.col-pct-pro');
            const cAct = r.querySelector('.col-pct-act');
            if (cCog) cCog.textContent = breakdown.cogGrade;
            if (cPro) cPro.textContent = breakdown.proGrade;
            if (cAct) cAct.textContent = breakdown.actGrade;

            const dc = r.querySelector('.col-def');
            const nc = r.querySelector('.col-nivel');
            if (dc) { dc.textContent = d; dc.className = `grade-column col-def ${cls}`; }
            if (nc) { nc.textContent = n; nc.className = `grade-column col-nivel ${cls}`; }

            const pSummary = calculateStudentPeriodsSummary(course, student);
            const pIdx = appSettings.periods.findIndex(p => p.name === activePeriod);
            const histCells = r.querySelectorAll('.period-hist-cell');
            if (pIdx >= 0 && histCells[pIdx]) {
                histCells[pIdx].textContent = pSummary.periodDefs[pIdx] > 0 ? pSummary.periodDefs[pIdx].toFixed(1) : '';
            }
            const accumCell = r.querySelector('.period-accum-cell');
            if (accumCell) accumCell.textContent = pSummary.accumulated;
            const nmCell = r.querySelector('.period-nm-cell');
            if (nmCell) {
                nmCell.textContent = pSummary.nm;
                nmCell.className = `period-nm-cell ${pSummary.nmDanger ? 'nm-danger' : ''}`;
            }

            const courseData = gradesData[activePeriod]?.[course];
            r.querySelectorAll('.logro-cell').forEach(lCell => {
                const slot = lCell.dataset.slot;
                lCell.innerHTML = `<span class="grade-box-val">${escapeHtml(getEffectiveLogroCode(courseData, sd, slot))}</span>`;
            });
        }
    }
    saveGradesData(false);
    if (course === activeCourse) calculateAndDisplayStats();
    return true;
}

function updateAttendance(box) {
    if (isReadOnlyMode) return;
    const { student, date } = box.dataset;
    ensureStudentData(activePeriod, activeCourse, student);
    pushUndoState(`Asistencia (${student})`);
    const sd = gradesData[activePeriod][activeCourse][student];
    const cycle = [true, false, 'excused', 'late', undefined];

    sd.attendance[date] = cycle[(cycle.indexOf(sd.attendance[date]) + 1) % cycle.length];
    if (sd.attendance[date] === undefined) delete sd.attendance[date];

    box.className = 'attendance-box';
    box.textContent = '';
    const st = sd.attendance[date];
    if (st === true) { box.classList.add('attended'); box.textContent = '✓'; }
    else if (st === false) { box.classList.add('absent'); box.textContent = '✗'; }
    else if (st === 'excused') { box.classList.add('excused'); box.textContent = 'E'; }
    else if (st === 'late') { box.classList.add('late'); box.textContent = 'T'; }

    const att = calculateAttendanceSummary(sd.attendance);
    const tr = box.closest('tr');
    const summaryCell = tr.querySelector('.sticky-col-summary');
    if (summaryCell) {
        summaryCell.innerHTML = `<div class="text-xs">✓:${att.attended} ✗:${att.absent}</div><div class="text-xs">E:${att.excused} T:${att.late}</div>`;
    }
    const auCell = tr.querySelector('.col-au');
    if (auCell) auCell.textContent = att.absent || '';
    saveGradesData(false);
    calculateAndDisplayStats();
}

function markAllAttendance(date, status) {
    if (isReadOnlyMode) return;
    const students = allStudentsData[activeCourse] || [];
    pushUndoState(`Asistencia masiva (${date})`);
    const data = gradesData[activePeriod]?.[activeCourse] || {};
    const allMarked = students.every(s => data[s]?.attendance?.[date] === status);
    students.forEach(s => {
        ensureStudentData(activePeriod, activeCourse, s);
        if (allMarked) delete gradesData[activePeriod][activeCourse][s].attendance[date];
        else gradesData[activePeriod][activeCourse][s].attendance[date] = status;
    });
    saveGradesData(true);
}
