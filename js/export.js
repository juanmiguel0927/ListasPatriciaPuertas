// Generación de boletines, reportes, exportación PNG/PDF/ZIP con barra de progreso y CSV

let currentBulletinStudent = null;

function showExportProgress(current, total, label = 'Generando boletines') {
    if (!ui.exportProgressOverlay) return;
    const pct = total > 0 ? Math.round((current / total) * 100) : 0;
    ui.exportProgressOverlay.classList.remove('hidden');
    ui.exportProgressText.textContent = `${label}: ${current} de ${total} (${pct}%)`;
    ui.exportProgressBar.style.width = `${pct}%`;
}

function hideExportProgress() {
    if (!ui.exportProgressOverlay) return;
    ui.exportProgressOverlay.classList.add('hidden');
    ui.exportProgressBar.style.width = '0%';
}

function buildSvgRadialGauge(pct, valueText, subText, strokeColor) {
    const clamped = Math.max(0, Math.min(100, pct));
    const deg = (clamped / 100) * 360;
    return `<div style="width:94px;height:94px;border-radius:50%;margin:0 auto;display:flex;align-items:center;justify-content:center;background:conic-gradient(${strokeColor} ${deg.toFixed(1)}deg, #e2e8f0 0deg);box-shadow:inset 0 0 0 1px rgba(15,23,42,0.05);">
        <div style="width:74px;height:74px;border-radius:50%;background:#ffffff;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.15;">
            <span style="font-size:18px;font-weight:800;color:#0f172a;">${escapeHtml(valueText)}</span>
            <span style="font-size:9.5px;font-weight:600;color:#64748b;margin-top:2px;">${escapeHtml(subText)}</span>
        </div>
    </div>`;
}

function getBulletinHTML(student, course) {
    const courseData = gradesData[activePeriod]?.[course] || {};
    const sd = courseData[student] || {};
    const breakdown = calculateComponentBreakdown(sd.grades);
    const defNum = parseFloat(breakdown.def) || 0;
    const def = breakdown.def;
    const nivel = determineNivel(def) || 'Sin notas';
    const att = calculateAttendanceSummary(sd.attendance);
    const pSummary = calculateStudentPeriodsSummary(course, student);

    // Puesto del estudiante y promedio del curso
    const studentsList = allStudentsData[course] || [];
    const ranked = studentsList.map(st => ({
        name: st,
        def: parseFloat(calculateDef(courseData[st]?.grades)) || 0
    })).sort((a, b) => b.def - a.def);
    const rankIdx = ranked.findIndex(r => r.name === student);
    const rankNum = rankIdx >= 0 ? rankIdx + 1 : 0;
    const validDefs = ranked.filter(r => r.def > 0);
    const courseAvg = validDefs.length ? (validDefs.reduce((a, b) => a + b.def, 0) / validDefs.length) : 0;

    // Porcentaje de asistencia
    const totalAttRec = att.attended + att.absent + att.excused + att.late;
    const attPct = totalAttRec > 0 ? Math.round(((att.attended + att.excused) / totalAttRec) * 100) : 100;

    // Paleta según nivel
    const themeMap = {
        'Superior': { accent: '#2563eb', soft: '#eff6ff', border: '#93c5fd', badgeBg: '#1d4ed8', stars: 5, label: 'DESEMPEÑO SUPERIOR' },
        'Alto': { accent: '#16a34a', soft: '#f0fdf4', border: '#86efac', badgeBg: '#15803d', stars: 4, label: 'DESEMPEÑO ALTO' },
        'Básico': { accent: '#d97706', soft: '#fffbeb', border: '#fcd34d', badgeBg: '#b45309', stars: 3, label: 'DESEMPEÑO BÁSICO' },
        'Bajo': { accent: '#dc2626', soft: '#fef2f2', border: '#fca5a5', badgeBg: '#b91c1c', stars: 1, label: 'EN RECUPERACIÓN' },
        'Sin notas': { accent: '#64748b', soft: '#f8fafc', border: '#cbd5e1', badgeBg: '#475569', stars: 0, label: 'SIN CALIFICACIONES' }
    };
    const th = themeMap[nivel] || themeMap['Sin notas'];
    const starsHtml = '★'.repeat(th.stars) + '☆'.repeat(5 - th.stars);

    // Medallas / Insignias gamificadas
    const badges = [];
    if (rankNum === 1 && defNum > 0) badges.push({ icon: '🥇', text: '1° Lugar del Curso', bg: '#fef3c7', color: '#92400e', border: '#f59e0b' });
    else if (rankNum === 2 && defNum > 0) badges.push({ icon: '🥈', text: '2° Lugar del Curso', bg: '#f1f5f9', color: '#334155', border: '#94a3b8' });
    else if (rankNum === 3 && defNum > 0) badges.push({ icon: '🥉', text: '3° Lugar del Curso', bg: '#ffedd5', color: '#9a3412', border: '#fb923c' });
    if (defNum >= 4.6) badges.push({ icon: '🌟', text: 'Excelencia Académica', bg: '#dbeafe', color: '#1e40af', border: '#60a5fa' });
    else if (defNum >= 4.0) badges.push({ icon: '🔥', text: 'Alto Rendimiento', bg: '#dcfce7', color: '#166534', border: '#4ade80' });
    if (att.absent === 0 && att.attended > 0) badges.push({ icon: '🎯', text: 'Asistencia Perfecta', bg: '#e0f2fe', color: '#075985', border: '#38bdf8' });
    if (defNum > 0 && defNum >= courseAvg) badges.push({ icon: '📈', text: 'Sobre el Promedio', bg: '#ede9fe', color: '#5b21b6', border: '#a78bfa' });
    if (defNum > 0 && defNum < 3.0) badges.push({ icon: '🛡️', text: 'Plan de Mejora', bg: '#fee2e2', color: '#991b1b', border: '#f87171' });
    if (!badges.length) badges.push({ icon: '📘', text: 'En Proceso Formativo', bg: '#f1f5f9', color: '#334155', border: '#cbd5e1' });

    const badgesHtml = badges.map(b =>
        `<span style="display:inline-flex;align-items:center;gap:4px;padding:4px 10px;border-radius:9999px;font-size:11px;line-height:1.3;font-weight:700;background:${b.bg};color:${b.color};border:1px solid ${b.border};">${b.icon} ${b.text}</span>`
    ).join('');

    // Gráfico de barras comparativo por aspecto + promedio del curso
    const barRow = (label, val, color) => {
        const num = parseFloat(val) || 0;
        const pct = Math.min(100, Math.max(0, (num / 5) * 100));
        return `<div style="margin-bottom:7px;">
            <div style="display:flex;justify-content:space-between;font-size:11px;font-weight:700;color:#334155;margin-bottom:2px;">
                <span>${label}</span><span>${num > 0 ? num.toFixed(2) : '—'} / 5.0</span>
            </div>
            <div style="width:100%;height:10px;background:#e2e8f0;border-radius:9999px;overflow:hidden;">
                <div style="width:${pct.toFixed(1)}%;height:100%;background:${color};border-radius:9999px;"></div>
            </div>
        </div>`;
    };

    const p = appSettings.percentages;
    const gs = appSettings.gradeStructure;
    const barsHtml =
        barRow(`Cognitivo (${p.cognitive}%)`, breakdown.cogAvg, '#22c55e') +
        barRow(`Procedimental (${p.procedural}%)`, breakdown.proAvg, '#14b8a6') +
        barRow(`Actitudinal (${p.attitudinal}%)`, breakdown.actAvg, '#f97316') +
        barRow(`Promedio del Curso (${escapeHtml(course)})`, courseAvg, '#6366f1');

    // Tarjetas de detalle de notas + logros
    const l1 = getEffectiveLogroCode(courseData, sd, 'L1') || '—';
    const l2 = getEffectiveLogroCode(courseData, sd, 'L2') || '—';
    const l3 = getEffectiveLogroCode(courseData, sd, 'L3') || '—';

    const buildAspectCard = (title, type, keyPrefix, pct, avgStr, logroLabel, logroCode, color, softBg) => {
        let chips = '';
        for (let i = 1; i <= gs[type]; i++) {
            const v = sd.grades?.[keyPrefix + i];
            const disp = v ? parseFloat(v).toFixed(1) : '—';
            chips += `<span style="display:inline-block;padding:3px 8px;margin-right:6px;margin-top:4px;border-radius:6px;background:#ffffff;border:1px solid #cbd5e1;font-size:11.5px;color:#0f172a;"><strong>N${i}:</strong> ${escapeHtml(disp)}</span>`;
        }
        return `<div style="border:1px solid #e2e8f0;border-left:4px solid ${color};border-radius:8px;padding:8px 10px;background:${softBg};margin-bottom:8px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
                <span style="font-weight:800;font-size:12.5px;color:#0f172a;">${title} <span style="font-weight:600;color:#64748b;">(${pct}%)</span></span>
                <div style="display:flex;align-items:center;gap:8px;">
                    <span style="font-size:11px;padding:2px 7px;border-radius:9999px;background:#ffffff;border:1px solid #cbd5e1;color:#1e3a8a;font-weight:700;">${logroLabel}: ${escapeHtml(logroCode)}</span>
                    <span style="font-size:12.5px;font-weight:800;color:${color};">Prom: ${avgStr || '—'}</span>
                </div>
            </div>
            <div>${chips}</div>
        </div>`;
    };

    const aspectCardsHtml =
        buildAspectCard('Cognitivo', 'cognitive', 'cognitivoC', p.cognitive, breakdown.cogGrade, 'L1', l1, '#16a34a', '#f0fdf4') +
        buildAspectCard('Procedimental', 'procedural', 'procedimentalP', p.procedural, breakdown.proGrade, 'L2', l2, '#0d9488', '#f0fdfa') +
        buildAspectCard('Actitudinal', 'attitudinal', 'actitudinalA', p.attitudinal, breakdown.actGrade, 'L3', l3, '#ea580c', '#fff7ed');

    // Mini barras de evolución histórica por periodo
    const periodPillHtml = appSettings.periods.map((pr, idx) => {
        const val = pSummary.periodDefs[idx];
        const barH = val > 0 ? Math.max(8, Math.round((val / 5) * 34)) : 4;
        const barCol = val >= 4.6 ? '#2563eb' : val >= 4 ? '#16a34a' : val >= 3 ? '#d97706' : val > 0 ? '#dc2626' : '#cbd5e1';
        return `<div style="flex:1;text-align:center;">
            <div style="height:36px;display:flex;align-items:flex-end;justify-content:center;">
                <div style="width:22px;height:${barH}px;background:${barCol};border-radius:4px 4px 0 0;"></div>
            </div>
            <div style="font-size:10px;font-weight:700;color:#334155;margin-top:2px;">P${idx + 1}</div>
            <div style="font-size:10px;color:#64748b;">${val > 0 ? val.toFixed(1) : '—'}</div>
        </div>`;
    }).join('');

    const obsHtml = (sd.observations || []).length
        ? sd.observations.map(o => `<div style="margin-bottom:4px;">• <span style="color:#64748b;font-size:11px;">[${new Date(o.timestamp).toLocaleDateString('es-CO')}]</span> ${escapeHtml(o.text)}</div>`).join('')
        : '<span style="color:#64748b;font-style:italic;">Sin observaciones registradas en este periodo.</span>';

    const defGauge = buildSvgRadialGauge((defNum / 5) * 100, def, 'de 5.0', th.accent);
    const attGauge = buildSvgRadialGauge(attPct, `${attPct}%`, 'Asistencia', attPct >= 85 ? '#0ea5e9' : '#f59e0b');
    const yearNow = new Date().getFullYear();

    return `<div class="bulletin-page" style="width:100%;max-width:780px;background:#ffffff;color:#0f172a;font-family:'Inter',Arial,sans-serif;border-radius:12px;overflow:hidden;border:1px solid #cbd5e1;box-sizing:border-box;">
        <!-- Banner Superior -->
        <div style="background:linear-gradient(135deg,#0f172a 0%,#1e3a8a 60%,#0284c7 100%);color:#ffffff;padding:18px 22px;display:flex;justify-content:space-between;align-items:center;">
            <div>
                <div style="font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#93c5fd;font-weight:700;">Reporte Académico Gamificado · ${yearNow}</div>
                <div style="font-size:21px;font-weight:800;margin-top:2px;color:#ffffff;">${escapeHtml(student)}</div>
                <div style="font-size:12px;color:#e0f2fe;margin-top:4px;">${escapeHtml(appSettings.subject)} &nbsp;|&nbsp; Docente: ${escapeHtml(appSettings.professor)}</div>
            </div>
            <div style="text-align:right;flex-shrink:0;">
                <div style="display:inline-block;background:rgba(255,255,255,0.16);border:1px solid rgba(255,255,255,0.3);padding:5px 12px;border-radius:9999px;font-size:12px;font-weight:800;color:#ffffff;">Grupo ${escapeHtml(course)} · ${escapeHtml(activePeriod)}</div>
                ${rankNum > 0 ? `<div style="margin-top:6px;font-size:12px;font-weight:700;color:#fde047;">🏆 Puesto #${rankNum} de ${studentsList.length}</div>` : ''}
            </div>
        </div>

        <div style="padding:16px 20px;">
            <!-- Fila Dashboard Gamificado -->
            <div style="display:grid;grid-template-columns:1fr 1fr 1.35fr;gap:12px;margin-bottom:14px;">
                <div style="border:1px solid ${th.border};background:${th.soft};border-radius:10px;padding:10px;text-align:center;">
                    ${defGauge}
                    <div style="color:#f59e0b;font-size:15px;letter-spacing:2px;margin-top:2px;">${starsHtml}</div>
                    <div style="display:inline-block;margin-top:6px;padding:4px 11px;border-radius:9999px;background:${th.badgeBg};color:#ffffff;font-size:10px;line-height:1.3;font-weight:800;">${th.label}</div>
                </div>

                <div style="border:1px solid #bae6fd;background:#f0f9ff;border-radius:10px;padding:10px;text-align:center;">
                    ${attGauge}
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-top:6px;font-size:10.5px;font-weight:700;">
                        <span style="color:#15803d;">✓ Asist: ${att.attended}</span>
                        <span style="color:#dc2626;">✗ Fallas: ${att.absent}</span>
                        <span style="color:#4338ca;">E Exc: ${att.excused}</span>
                        <span style="color:#b45309;">T Tard: ${att.late}</span>
                    </div>
                </div>

                <div style="border:1px solid #e2e8f0;background:#f8fafc;border-radius:10px;padding:10px;display:flex;flex-direction:column;justify-content:space-between;">
                    <div>
                        <div style="font-size:11px;font-weight:800;color:#1e293b;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:6px;">🏅 Insignias Desbloqueadas</div>
                        <div style="display:flex;flex-wrap:wrap;gap:5px;">${badgesHtml}</div>
                    </div>
                    <div style="margin-top:8px;padding-top:6px;border-top:1px dashed #cbd5e1;display:flex;justify-content:space-between;font-size:11px;color:#334155;">
                        <span><strong>Acumulado:</strong> ${pSummary.accumulated || '—'}</span>
                        <span><strong>Nota Mínima (NM):</strong> ${pSummary.nm || '—'}</span>
                    </div>
                </div>
            </div>

            <!-- Gráficos de Barras + Evolución Histórica -->
            <div style="display:grid;grid-template-columns:1.55fr 1fr;gap:12px;margin-bottom:14px;">
                <div style="border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;background:#ffffff;">
                    <div style="font-size:11.5px;font-weight:800;color:#1e293b;text-transform:uppercase;margin-bottom:8px;">📊 Comparativa por Aspecto vs. Curso</div>
                    ${barsHtml}
                </div>
                <div style="border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;background:#ffffff;display:flex;flex-direction:column;justify-content:space-between;">
                    <div style="font-size:11.5px;font-weight:800;color:#1e293b;text-transform:uppercase;margin-bottom:6px;">📅 Evolución por Periodos</div>
                    <div style="display:flex;gap:6px;align-items:flex-end;padding:4px 0;">${periodPillHtml}</div>
                    <div style="font-size:10px;color:#64748b;text-align:center;border-top:1px solid #f1f5f9;padding-top:4px;">Escala Nacional: 1.0 a 5.0</div>
                </div>
            </div>

            <!-- Desglose Detallado de Notas y Logros -->
            <div style="margin-bottom:12px;">
                <div style="font-size:11.5px;font-weight:800;color:#1e293b;text-transform:uppercase;margin-bottom:6px;">📝 Desglose de Calificaciones y Logros</div>
                ${aspectCardsHtml}
            </div>

            <!-- Observaciones -->
            <div style="border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;background:#f8fafc;margin-bottom:12px;">
                <div style="font-size:11.5px;font-weight:800;color:#1e293b;text-transform:uppercase;margin-bottom:4px;">💬 Observaciones del Docente</div>
                <div style="font-size:12px;color:#334155;line-height:1.45;">${obsHtml}</div>
            </div>

            <!-- Pie de página -->
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:10px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:8px;">
                <span>Plataforma Académica · ${escapeHtml(appSettings.professor)}</span>
                <span>Generado el: ${new Date().toLocaleString('es-CO')}</span>
            </div>
        </div>
    </div>`;
}

async function showBulletinModal(student) {
    currentBulletinStudent = student;
    ui.bulletinContent.innerHTML = getBulletinHTML(student, activeCourse);
    ui.bulletinModal.classList.add('active');
}

function showStudentReportModal(student) {
    const html = getBulletinHTML(student, activeCourse);
    ui.studentReportContent.innerHTML = html.replace('width:210mm;color:black!important', 'color:var(--text-color)');
    ui.studentReportModal.classList.add('active');
}

async function downloadCurrentBulletinPng() {
    const pageEl = ui.bulletinContent.querySelector('.bulletin-page');
    if (!pageEl) return showMessage('No hay boletín para descargar.', 'error');
    try {
        showExportProgress(1, 1, 'Generando imagen PNG');
        const canvas = await html2canvas(pageEl, { scale: 2, backgroundColor: 'white' });
        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = `boletin_${currentBulletinStudent || 'estudiante'}_${activePeriod}.png`;
        a.click();
        showMessage('Imagen descargada.', 'success');
    } catch (err) {
        console.error(err);
        showMessage('Error al generar la imagen.', 'error');
    } finally {
        hideExportProgress();
    }
}

async function downloadCurrentBulletinPdf() {
    if (!currentBulletinStudent) return showMessage('No hay boletín para descargar.', 'error');
    await createPdfHelper([{ courseName: activeCourse, students: [currentBulletinStudent] }], false);
}

async function createPdfHelper(studentsList, isZip) {
    const totalStudents = studentsList.reduce((acc, item) => acc + (item.students?.length || 0), 0);
    if (!totalStudents) return showMessage('Selecciona al menos un estudiante o curso.', 'error');

    const { jsPDF } = window.jspdf;
    const pdfMaster = isZip ? null : new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });
    const zip = isZip ? new JSZip() : null;
    let firstPage = true;
    let processed = 0;
    const label = isZip ? 'Empaquetando ZIP' : 'Generando PDF';

    try {
        showExportProgress(0, totalStudents, label);

        for (const item of studentsList) {
            const { courseName, students } = item;
            for (const studentName of (students || [])) {
                if (!isZip && !firstPage) pdfMaster.addPage();
                const html = getBulletinHTML(studentName, courseName);
                const temp = document.createElement('div');
                temp.style.position = 'absolute';
                temp.style.left = '-9999px';
                temp.style.width = '780px';
                temp.innerHTML = html;
                document.body.appendChild(temp);

                try {
                    const canvas = await html2canvas(temp.firstChild, { scale: 2, backgroundColor: 'white' });
                    const imgData = canvas.toDataURL('image/png');
                    const pdf = isZip ? new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' }) : pdfMaster;
                    const props = pdf.getImageProperties(imgData);
                    const w = pdf.internal.pageSize.getWidth();
                    pdf.addImage(imgData, 'PNG', 10, 10, w - 20, (props.height * (w - 20)) / props.width);
                    if (isZip) zip.file(`${studentName}.pdf`, pdf.output('blob'));
                } finally {
                    document.body.removeChild(temp);
                }

                firstPage = false;
                processed++;
                showExportProgress(processed, totalStudents, label);
                await new Promise(r => setTimeout(r, 0));
            }
        }

        if (isZip) {
            const blob = await zip.generateAsync({ type: "blob" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `Boletines_${activeCourse}_${activePeriod}.zip`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            showMessage('ZIP descargado.', 'success');
        } else {
            pdfMaster.save(
                studentsList.length === 1 && studentsList[0].students.length === 1
                    ? `boletin_${studentsList[0].students[0]}.pdf`
                    : `boletines_${activePeriod}.pdf`
            );
            showMessage('PDF descargado.', 'success');
        }
        ui.bulletinSelectionModal.classList.remove('active');
    } catch (err) {
        console.error(err);
        showMessage('Error al generar los boletines.', 'error');
    } finally {
        hideExportProgress();
    }
}

function exportData(scope, selectedCourses = []) {
    let csv = "data:text/csv;charset=utf-8,";
    const courses = scope === 'all'
        ? Object.keys(allStudentsData).sort().filter(c => !appSettings.hiddenCourses?.includes(c))
        : scope === 'selected'
            ? selectedCourses
            : [activeCourse];

    if (!courses.length) return showMessage('Selecciona al menos un curso.', 'error');

    courses.forEach(c => {
        if (scope !== 'current') csv += `"${c}" (${activePeriod})\r\n`;
        const dts = getAttendanceDates(c);
        const gHdrs = [];
        for (let i = 1; i <= appSettings.gradeStructure.cognitive; i++) gHdrs.push(`C${i}`);
        for (let i = 1; i <= appSettings.gradeStructure.procedural; i++) gHdrs.push(`P${i}`);
        for (let i = 1; i <= appSettings.gradeStructure.attitudinal; i++) gHdrs.push(`A${i}`);
        csv += ["No", "Estudiante", ...dts.map(d => d.toLocaleDateString('es-CO')), "Obs.", "L1", "L2", "L3", ...gHdrs, "DEF", "NIVEL"].join(",") + "\r\n";

        const courseData = gradesData[activePeriod]?.[c] || {};
        (allStudentsData[c] || []).forEach((s, ix) => {
            const sd = courseData[s] || {};
            const obs = (sd.observations || []).map(o => `[${new Date(o.timestamp).toLocaleString('es-CO')}]: ${o.text}`).join('; ');
            const def = calculateDef(sd.grades);
            const nvl = determineNivel(def);
            const lVals = ['L1', 'L2', 'L3'].map(slot => getEffectiveLogroCode(courseData, sd, slot));
            let gVals = [];
            for (let i = 1; i <= appSettings.gradeStructure.cognitive; i++) gVals.push(sd.grades?.['cognitivoC' + i] || "");
            for (let i = 1; i <= appSettings.gradeStructure.procedural; i++) gVals.push(sd.grades?.['procedimentalP' + i] || "");
            for (let i = 1; i <= appSettings.gradeStructure.attitudinal; i++) gVals.push(sd.grades?.['actitudinalA' + i] || "");
            const aVals = dts.map(d => {
                const st = sd.attendance?.[d.toISOString().split('T')[0]];
                return st === true ? "P" : st === false ? "A" : st === 'excused' ? "E" : st === 'late' ? "T" : "";
            });
            csv += [ix + 1, `"${s}"`, ...aVals, `"${obs.replace(/"/g, '""')}"`, ...lVals, ...gVals, def, nvl].join(",") + "\r\n";
        });
        if (scope !== 'current') csv += "\r\n";
    });

    const a = document.createElement("a");
    a.href = encodeURI(csv);
    a.download = `calificaciones_${scope}_${activePeriod}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    ui.exportModal.classList.remove('active');
}
