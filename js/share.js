// Compartir en Modo Solo Lectura (Enlace #view=..., Archivo HTML independiente y Bloqueo local)

let isReadOnlyMode = false;
let isSharedLinkView = false;

function encodeSharePayload(obj) {
    const json = JSON.stringify(obj);
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    bytes.forEach(b => binary += String.fromCharCode(b));
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeSharePayload(str) {
    let b64 = str.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return JSON.parse(new TextDecoder().decode(bytes));
}

function buildReadOnlySnapshot(scope, selectedStudent = null) {
    const safeSettings = {
        professor: appSettings.professor,
        subject: appSettings.subject,
        percentages: appSettings.percentages,
        periods: appSettings.periods,
        activePeriod,
        gradeStructure: appSettings.gradeStructure,
        hiddenCourses: appSettings.hiddenCourses || []
    };

    const snapStudents = {};
    const snapGrades = {};
    const snapSchedules = {};

    const targetCourses = scope === 'all'
        ? Object.keys(allStudentsData).filter(c => !appSettings.hiddenCourses?.includes(c))
        : [activeCourse];

    targetCourses.forEach(c => {
        if (!c || !allStudentsData[c]) return;
        snapStudents[c] = (scope === 'student' && selectedStudent)
            ? [selectedStudent]
            : [...allStudentsData[c]];
    });

    appSettings.periods.forEach(p => {
        snapGrades[p.name] = {};
        if (schedulesByPeriod[p.name]) {
            snapSchedules[p.name] = {};
            for (const day in schedulesByPeriod[p.name]) {
                snapSchedules[p.name][day] = schedulesByPeriod[p.name][day].filter(c => targetCourses.includes(c));
            }
        }
        targetCourses.forEach(c => {
            const cd = gradesData[p.name]?.[c];
            if (!cd) return;
            snapGrades[p.name][c] = {
                dateNotes: cd.dateNotes || {},
                columnNotes: cd.columnNotes || {},
                logrosConfig: cd.logrosConfig || createDefaultLogrosConfig()
            };
            (snapStudents[c] || []).forEach(st => {
                if (cd[st]) snapGrades[p.name][c][st] = cd[st];
            });
        });
    });

    return {
        v: 1,
        scope,
        activeCourse: targetCourses[0] || activeCourse,
        activePeriod,
        selectedStudent: scope === 'student' ? selectedStudent : null,
        appSettings: safeSettings,
        allStudentsData: snapStudents,
        gradesData: snapGrades,
        schedulesByPeriod: snapSchedules
    };
}

function setReadOnlyMode(enabled, fromSharedLink = false) {
    isReadOnlyMode = enabled;
    isSharedLinkView = fromSharedLink;
    document.body.classList.toggle('readonly-mode', enabled);

    const banner = document.getElementById('readOnlyBanner');
    const exitBtn = document.getElementById('exitReadOnlyBtn');
    if (banner) banner.classList.toggle('hidden', !enabled);
    if (exitBtn) exitBtn.classList.toggle('hidden', fromSharedLink);
}

function generateShortShareId(len = 8) {
    const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    let out = '';
    for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
}

async function compressSharePayload(obj) {
    if (typeof CompressionStream === 'undefined') return { prefix: '#view=', data: encodeSharePayload(obj) };
    const stream = new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const buf = await new Response(stream).arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    bytes.forEach(b => binary += String.fromCharCode(b));
    const b64 = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return { prefix: '#vz=', data: b64 };
}

async function decompressSharePayload(str) {
    let b64 = str.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const text = await new Response(stream).text();
    return JSON.parse(text);
}

function applySharedSnapshotToUI(snap) {
    if (!snap || !snap.allStudentsData || !snap.appSettings) return false;
    appSettings = snap.appSettings;
    allStudentsData = snap.allStudentsData;
    gradesData = snap.gradesData || {};
    schedulesByPeriod = snap.schedulesByPeriod || {};
    activePeriod = snap.activePeriod || appSettings.periods[0]?.name;
    activeCourse = snap.activeCourse || Object.keys(allStudentsData)[0] || null;

    setReadOnlyMode(true, true);
    setupPeriodSelector();
    generateTabs();
    if (activeCourse) switchCourse(activeCourse);

    if (snap.scope === 'student' && snap.selectedStudent) {
        setTimeout(() => showBulletinModal(snap.selectedStudent), 350);
    }
    return true;
}

async function tryLoadSharedViewFromHash() {
    const hash = window.location.hash || '';
    if (!hash.startsWith('#v=') && !hash.startsWith('#vz=') && !hash.startsWith('#view=')) return false;

    try {
        let snap = null;
        if (hash.startsWith('#v=')) {
            const shareId = hash.slice(3).trim();
            if (!shareId || typeof firebase === 'undefined') {
                showMessage('Necesitas conexión a internet para abrir este enlace compartido.', 'error');
                return false;
            }
            if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
            const db = firebase.firestore();
            const doc = await db.collection('compartidos').doc(shareId).get();
            if (!doc.exists) {
                showMessage('Este enlace compartido no existe o fue eliminado.', 'error');
                return false;
            }
            snap = doc.data()?.snapshot;
        } else if (hash.startsWith('#vz=')) {
            snap = await decompressSharePayload(hash.slice(4));
        } else {
            snap = decodeSharePayload(hash.slice(6));
        }

        return applySharedSnapshotToUI(snap);
    } catch (err) {
        console.error('Error cargando enlace compartido:', err);
        showMessage('El enlace compartido no es válido o no se pudo cargar.', 'error');
        return false;
    }
}

function openShareModal() {
    if (!ui.shareModal) return;
    const stuSelect = document.getElementById('shareStudentSelect');
    if (stuSelect && activeCourse) {
        stuSelect.innerHTML = (allStudentsData[activeCourse] || [])
            .map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
    }
    const courseLabel = document.getElementById('shareCurrentCourseLabel');
    if (courseLabel) courseLabel.textContent = activeCourse || '—';
    updateShareModalUI();
    ui.shareModal.classList.add('active');
}

function updateShareModalUI() {
    const scope = document.querySelector('input[name="share-scope"]:checked')?.value || 'student';
    document.getElementById('shareStudentBox')?.classList.toggle('hidden', scope !== 'student');
}

async function generateReadOnlyLink() {
    const scope = document.querySelector('input[name="share-scope"]:checked')?.value || 'student';
    const student = document.getElementById('shareStudentSelect')?.value || null;
    if (scope === 'student' && !student) {
        showMessage('Selecciona un estudiante.', 'error');
        return null;
    }

    const snap = buildReadOnlySnapshot(scope, student);
    const baseUrl = window.location.protocol === 'file:'
        ? 'https://juanmiguel0927.github.io/ListasPatriciaPuertas/'
        : `${window.location.origin}${window.location.pathname}`;

    // Si está conectado a Firebase, crear enlace ultra-corto (#v=xxxxxxxx)
    if (typeof fbDb !== 'undefined' && fbDb && typeof fbCurrentUser !== 'undefined' && fbCurrentUser && navigator.onLine) {
        try {
            const shareId = generateShortShareId(8);
            await fbDb.collection('compartidos').doc(shareId).set({
                snapshot: snap,
                ownerUid: fbCurrentUser.uid,
                createdAt: Date.now()
            });
            return { url: `${baseUrl}#v=${shareId}`, scope, student, snap, isShort: true };
        } catch (err) {
            console.warn('No se pudo crear enlace corto en Firestore (revisa Reglas), usando enlace comprimido:', err);
        }
    }

    // Respaldo offline: enlace comprimido (#vz=...)
    const compressed = await compressSharePayload(snap);
    return { url: `${baseUrl}${compressed.prefix}${compressed.data}`, scope, student, snap, isShort: false };
}

async function copyShareLink() {
    showMessage('Generando enlace corto...', 'success');
    const res = await generateReadOnlyLink();
    if (!res) return;
    if (res.url.length > 32000) {
        showMessage('Demasiados datos para enlace offline. Conecta la Nube para enlace corto o usa "Descargar HTML".', 'error');
        return;
    }
    copyTextToClipboard(res.url, res.isShort ? 'Enlace corto de Solo Lectura copiado.' : 'Enlace comprimido de Solo Lectura copiado.');
}

async function shareLinkViaWhatsApp() {
    showMessage('Preparando enlace corto para WhatsApp...', 'success');
    const res = await generateReadOnlyLink();
    if (!res) return;
    const label = res.scope === 'student'
        ? `Boletín de ${res.student} (${activeCourse} - ${activePeriod})`
        : `Consulta de notas ${res.scope === 'all' ? 'Todos los cursos' : activeCourse} (${activePeriod})`;
    const msg = `${label} (Solo Lectura):\n${res.url}`;
    const waUrl = `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(waUrl, '_blank', 'noopener');
}

function downloadReadOnlyHtmlReport() {
    const scope = document.querySelector('input[name="share-scope"]:checked')?.value || 'student';
    const student = document.getElementById('shareStudentSelect')?.value || null;
    if (scope === 'student' && !student) return showMessage('Selecciona un estudiante.', 'error');

    let bodyHtml = '';
    let title = '';
    if (scope === 'student') {
        title = `Boletin_${student}_${activePeriod}`;
        bodyHtml = `<div style="display:flex;justify-content:center;">${getBulletinHTML(student, activeCourse)}</div>`;
    } else {
        const courses = scope === 'all'
            ? Object.keys(allStudentsData).filter(c => !appSettings.hiddenCourses?.includes(c))
            : [activeCourse];
        title = `Consulta_SoloLectura_${scope === 'all' ? 'Todos' : activeCourse}_${activePeriod}`;
        bodyHtml = courses.map(c => {
            const cd = gradesData[activePeriod]?.[c] || {};
            const rows = (allStudentsData[c] || []).map((st, idx) => {
                const sd = cd[st] || { grades: {}, attendance: {}, logros: {} };
                const bd = calculateComponentBreakdown(sd.grades);
                const att = calculateAttendanceSummary(sd.attendance);
                const nivel = determineNivel(bd.def) || '—';
                const l1 = getEffectiveLogroCode(cd, sd, 'L1') || '—';
                const l2 = getEffectiveLogroCode(cd, sd, 'L2') || '—';
                const l3 = getEffectiveLogroCode(cd, sd, 'L3') || '—';
                return `<tr><td>${idx + 1}</td><td style="text-align:left;font-weight:600;">${escapeHtml(st)}</td><td>${escapeHtml(l1)}</td><td>${escapeHtml(l2)}</td><td>${escapeHtml(l3)}</td><td>${bd.cogGrade || '—'}</td><td>${bd.proGrade || '—'}</td><td>${bd.actGrade || '—'}</td><td style="font-weight:800;">${bd.def}</td><td>${att.absent || 0}</td><td>${escapeHtml(nivel)}</td></tr>`;
            }).join('');
            return `<div class="card"><h2>Grupo ${escapeHtml(c)} — ${escapeHtml(activePeriod)}</h2><div style="overflow-x:auto;"><table><thead><tr><th>N</th><th>Estudiante</th><th>L1</th><th>L2</th><th>L3</th><th>Cog</th><th>Pro</th><th>Act</th><th>Def</th><th>Au</th><th>Nivel</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
        }).join('');
    }

    const fullDoc = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>${escapeHtml(title)}</title><style>body{font-family:Inter,Arial,sans-serif;background:#f1f5f9;color:#0f172a;margin:0;padding:16px}.badge{background:#1d4ed8;color:#fff;padding:8px 14px;border-radius:8px;text-align:center;font-size:13px;font-weight:700;margin-bottom:16px}.card{background:#fff;border-radius:10px;padding:16px;margin-bottom:16px;box-shadow:0 4px 12px rgba(0,0,0,0.08)}table{width:100%;border-collapse:collapse;font-size:12.5px}th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:center}th{background:#0b1e78;color:#fff}tr:nth-child(even){background:#f8fafc}@media print{.no-print{display:none}}</style></head><body><div class="badge no-print">👁️ VISTA DE SOLO LECTURA — ${escapeHtml(appSettings.subject)} | Docente: ${escapeHtml(appSettings.professor)} &nbsp;<button onclick="window.print()" style="margin-left:10px;padding:4px 10px;border:none;border-radius:5px;cursor:pointer;font-weight:700;">🖨️ Imprimir / Guardar PDF</button></div>${bodyHtml}</body></html>`;

    const blob = new Blob([fullDoc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/[^\w\-]+/g, '_')}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showMessage('Archivo HTML de Solo Lectura descargado.', 'success');
}
