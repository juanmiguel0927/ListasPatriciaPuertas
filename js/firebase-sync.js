// Sincronización en la nube con Firebase Auth + Cloud Firestore (offline-first)

const firebaseConfig = {
    apiKey: "AIzaSyDTvc1bgbU09vj0PwezdFFSyxsr3m_hjBg",
    authDomain: "controlcalificaciones-fab7c.firebaseapp.com",
    projectId: "controlcalificaciones-fab7c",
    storageBucket: "controlcalificaciones-fab7c.firebasestorage.app",
    messagingSenderId: "401057091304",
    appId: "1:401057091304:web:709c40f7519480791ac35d"
};

let fbAuth = null;
let fbDb = null;
let fbCurrentUser = null;
let fbSyncTimer = null;
let fbPendingKeys = new Set();
let fbUnsubscribers = [];
let fbIsApplyingRemote = false;
const fbClientId = 'dev_' + Math.random().toString(36).slice(2, 10);

function setCloudBadgeState(state, text) {
    const badge = document.getElementById('cloudSyncBadge');
    if (!badge) return;
    badge.className = 'cloud-badge';
    if (state === 'synced') {
        badge.classList.add('cloud-synced');
        badge.innerHTML = `<i class="fas fa-cloud-check mr-1"></i><span>${escapeHtml(text || 'Sincronizado')}</span>`;
    } else if (state === 'syncing') {
        badge.classList.add('cloud-syncing');
        badge.innerHTML = `<i class="fas fa-sync fa-spin mr-1"></i><span>${escapeHtml(text || 'Guardando...')}</span>`;
    } else if (state === 'offline') {
        badge.classList.add('cloud-offline');
        badge.innerHTML = `<i class="fas fa-cloud-slash mr-1"></i><span>${escapeHtml(text || 'Modo Offline')}</span>`;
    } else {
        badge.classList.add('cloud-login');
        badge.innerHTML = `<i class="fas fa-cloud mr-1"></i><span>${escapeHtml(text || 'Conectar Nube')}</span>`;
    }
}

function initFirebaseCloud() {
    if (isSharedLinkView) return; // Enlaces compartidos solo lectura no usan Firebase

    window.addEventListener('online', () => {
        if (fbCurrentUser) setCloudBadgeState('synced', `Nube: ${fbCurrentUser.email}`);
    });
    window.addEventListener('offline', () => {
        setCloudBadgeState('offline', 'Offline (guardado local)');
    });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden' && fbPendingKeys.size > 0) {
            clearTimeout(fbSyncTimer);
            flushCloudSync();
        }
    });
    window.addEventListener('beforeunload', () => {
        if (fbPendingKeys.size > 0) {
            clearTimeout(fbSyncTimer);
            flushCloudSync();
        }
    });

    if (typeof firebase === 'undefined') {
        setCloudBadgeState('offline', 'Modo Offline');
        return;
    }

    try {
        if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
        fbAuth = firebase.auth();
        fbDb = firebase.firestore();

        // Habilitar caché offline de Firestore si es posible
        fbDb.enablePersistence({ synchronizeTabs: true }).catch(err => {
            console.warn('Persistencia offline Firestore:', err.code);
        });

        fbAuth.onAuthStateChanged(async user => {
            fbCurrentUser = user;
            clearCloudListeners();
            updateCloudAuthModalUI();

            if (user) {
                setCloudBadgeState('syncing', 'Sincronizando...');
                await pullInitialCloudData(user.uid);
                attachCloudListeners(user.uid);
                setCloudBadgeState(navigator.onLine ? 'synced' : 'offline', navigator.onLine ? user.email : 'Offline (guardado local)');
            } else {
                setCloudBadgeState('login', 'Iniciar sesión Nube');
            }
        });
    } catch (err) {
        console.error('Error inicializando Firebase:', err);
        setCloudBadgeState('offline', 'Modo Offline');
    }
}

function clearCloudListeners() {
    fbUnsubscribers.forEach(unsub => { try { unsub(); } catch (_) {} });
    fbUnsubscribers = [];
}

function getUserMainDocRef(uid) {
    return fbDb.collection('docentes').doc(uid).collection('datos').doc('principal');
}

function getUserPeriodsColRef(uid) {
    return fbDb.collection('docentes').doc(uid).collection('periodos');
}

function sanitizePeriodDocId(periodName) {
    return String(periodName || 'Periodo_1').replace(/[\/.#$\[\]]/g, '_');
}

async function pullInitialCloudData(uid) {
    if (!fbDb) return;
    try {
        const mainSnap = await getUserMainDocRef(uid).get();
        if (!mainSnap.exists) {
            // Primera vez en la nube (empezando desde 0): subir datos locales actuales
            await pushAllToCloud(uid);
            showMessage('Cuenta conectada. Datos iniciales guardados en la nube.', 'success');
            return;
        }

        fbIsApplyingRemote = true;
        const mainData = mainSnap.data();
        if (mainData.appSettings) appSettings = mainData.appSettings;
        const migratedN3 = typeof migrateLegacyDefaultSettings === 'function' ? migrateLegacyDefaultSettings() : false;
        if (mainData.allStudentsData) allStudentsData = mainData.allStudentsData;
        if (mainData.schedulesByPeriod) schedulesByPeriod = mainData.schedulesByPeriod;
        if (mainData.globalNotes) globalNotes = mainData.globalNotes;

        const periodsSnap = await getUserPeriodsColRef(uid).get();
        if (!periodsSnap.empty) {
            const remoteGrades = {};
            periodsSnap.forEach(doc => {
                const d = doc.data();
                if (d && d.periodName && d.data) {
                    remoteGrades[d.periodName] = d.data;
                }
            });
            gradesData = remoteGrades;
        }

        // Guardar copia en localStorage como caché rápida
        saveSettings(true);
        saveAllData(true);

        if (migratedN3) {
            getUserMainDocRef(uid).set({
                appSettings,
                clientId: fbClientId,
                updatedAt: Date.now()
            }, { merge: true }).catch(err => console.warn('Migración N3 nube:', err));
        }

        if (!appSettings.periods?.find(p => p.name === activePeriod)) {
            activePeriod = appSettings.activePeriod || appSettings.periods?.[0]?.name;
        }
        if (typeof syncActivePeriodSettings === 'function') syncActivePeriodSettings();
        setupPeriodSelector();
        generateTabs();
        if (!activeCourse || !allStudentsData[activeCourse]) {
            const valid = getActiveCoursesForPeriod(activePeriod);
            activeCourse = valid[0] || Object.keys(allStudentsData)[0] || null;
        }
        switchCourse(activeCourse);
    } catch (err) {
        console.error('Error descargando datos de Firestore:', err);
        showMessage('No se pudo sincronizar con la nube. Usando datos locales.', 'error');
    } finally {
        fbIsApplyingRemote = false;
    }
}

function attachCloudListeners(uid) {
    if (!fbDb) return;

    const unsubMain = getUserMainDocRef(uid).onSnapshot(snap => {
        if (!snap.exists) return;
        const d = snap.data();
        if (d.clientId === fbClientId) return; // Ignorar eco propio
        fbIsApplyingRemote = true;
        try {
            if (d.appSettings) {
                appSettings = d.appSettings;
                if (typeof syncActivePeriodSettings === 'function') syncActivePeriodSettings();
            }
            if (d.allStudentsData) allStudentsData = d.allStudentsData;
            if (d.schedulesByPeriod) schedulesByPeriod = d.schedulesByPeriod;
            if (d.globalNotes) globalNotes = d.globalNotes;
            safeSetItem('appSettings_2026', appSettings);
            safeSetItem('allStudentsData_2026_clean_v22', allStudentsData);
            safeSetItem('schedulesByPeriod_2026_v22', schedulesByPeriod);
            safeSetItem('globalNotes_2026_v22', globalNotes);
            setupPeriodSelector();
            generateTabs();
            renderTable();
        } finally {
            fbIsApplyingRemote = false;
        }
    }, err => console.warn('Snapshot main:', err));

    const unsubPeriods = getUserPeriodsColRef(uid).onSnapshot(snapshot => {
        let changed = false;
        snapshot.docChanges().forEach(change => {
            const d = change.doc.data();
            if (!d || d.clientId === fbClientId || !d.periodName) return;
            if (change.type === 'removed') {
                delete gradesData[d.periodName];
            } else {
                gradesData[d.periodName] = d.data || {};
            }
            changed = true;
        });
        if (changed) {
            fbIsApplyingRemote = true;
            try {
                safeSetItem('gradesData_2026_v22', gradesData);
                renderTable();
                showMessage('☁️ Notas actualizadas en tiempo real.', 'success');
            } finally {
                fbIsApplyingRemote = false;
            }
        }
    }, err => console.warn('Snapshot periodos:', err));

    fbUnsubscribers.push(unsubMain, unsubPeriods);
}

function scheduleCloudSync(section = 'all') {
    if (!fbCurrentUser || !fbDb || fbIsApplyingRemote || isReadOnlyMode) return;
    fbPendingKeys.add(section);
    setCloudBadgeState('syncing', 'Guardando...');
    clearTimeout(fbSyncTimer);
    fbSyncTimer = setTimeout(flushCloudSync, 1100);
}

async function flushCloudSync() {
    if (!fbCurrentUser || !fbDb || isReadOnlyMode) return;
    const keys = Array.from(fbPendingKeys);
    fbPendingKeys.clear();
    const uid = fbCurrentUser.uid;

    try {
        const needsMain = keys.some(k => ['all', 'settings', 'students', 'schedules', 'globalNotes'].includes(k));
        const needsGrades = keys.some(k => ['all', 'grades'].includes(k));

        if (needsMain) {
            await getUserMainDocRef(uid).set({
                appSettings,
                allStudentsData,
                schedulesByPeriod,
                globalNotes,
                clientId: fbClientId,
                updatedAt: Date.now()
            }, { merge: true });
        }

        if (needsGrades) {
            const periodsToSync = keys.includes('all')
                ? Object.keys(gradesData)
                : [activePeriod].filter(Boolean);

            const batch = fbDb.batch();
            periodsToSync.forEach(pName => {
                const ref = getUserPeriodsColRef(uid).doc(sanitizePeriodDocId(pName));
                batch.set(ref, {
                    periodName: pName,
                    data: gradesData[pName] || {},
                    clientId: fbClientId,
                    updatedAt: Date.now()
                });
            });
            await batch.commit();
        }

        setCloudBadgeState(navigator.onLine ? 'synced' : 'offline', navigator.onLine ? fbCurrentUser.email : 'Offline (pendiente)');
        maybeCreateDailyCloudSnapshot();
    } catch (err) {
        console.error('Error guardando en Firestore:', err);
        setCloudBadgeState('offline', 'Error al sincronizar');
    }
}

async function pushAllToCloud(uid) {
    await getUserMainDocRef(uid).set({
        appSettings,
        allStudentsData,
        schedulesByPeriod,
        globalNotes,
        clientId: fbClientId,
        updatedAt: Date.now()
    });
    const batch = fbDb.batch();
    Object.keys(gradesData).forEach(pName => {
        const ref = getUserPeriodsColRef(uid).doc(sanitizePeriodDocId(pName));
        batch.set(ref, {
            periodName: pName,
            data: gradesData[pName] || {},
            clientId: fbClientId,
            updatedAt: Date.now()
        });
    });
    await batch.commit();
}

function updateCloudAuthModalUI() {
    const loginForm = document.getElementById('cloudLoginFormBox');
    const signedBox = document.getElementById('cloudSignedInBox');
    const userEmailEl = document.getElementById('cloudUserEmailText');
    if (!loginForm || !signedBox) return;

    if (fbCurrentUser) {
        loginForm.classList.add('hidden');
        signedBox.classList.remove('hidden');
        if (userEmailEl) userEmailEl.textContent = fbCurrentUser.email || '';
    } else {
        loginForm.classList.remove('hidden');
        signedBox.classList.add('hidden');
    }
}

async function handleCloudLogin() {
    if (!fbAuth) return showMessage('Firebase no está disponible sin internet.', 'error');
    const email = document.getElementById('cloudEmailInput')?.value.trim();
    const pass = document.getElementById('cloudPasswordInput')?.value;
    const errEl = document.getElementById('cloudAuthError');
    if (errEl) errEl.classList.add('hidden');

    if (!email || !pass) return showMessage('Ingresa tu correo y contraseña.', 'error');
    try {
        await fbAuth.signInWithEmailAndPassword(email, pass);
        document.getElementById('cloudPasswordInput').value = '';
        ui.cloudAuthModal?.classList.remove('active');
        showMessage('Sesión en la nube iniciada.', 'success');
    } catch (err) {
        console.error(err);
        if (errEl) {
            errEl.textContent = 'Correo o contraseña incorrectos (o sin conexión).';
            errEl.classList.remove('hidden');
        }
    }
}

async function handleCloudLogout() {
    if (!fbAuth) return;
    await fbAuth.signOut();
    ui.cloudAuthModal?.classList.remove('active');
    showMessage('Sesión en la nube cerrada.', 'success');
}

async function handleManualCloudSync() {
    if (!fbCurrentUser) return showMessage('Inicia sesión primero.', 'error');
    setCloudBadgeState('syncing', 'Sincronizando...');
    await pushAllToCloud(fbCurrentUser.uid);
    setCloudBadgeState('synced', fbCurrentUser.email);
    showMessage('Todo sincronizado con la nube.', 'success');
}

// --- Historial de Versiones en la Nube (Puntos de Restauración) ---
const MAX_CLOUD_SNAPSHOTS = 10;

function getUserHistoryColRef(uid) {
    return fbDb.collection('docentes').doc(uid).collection('historial');
}

async function encodeCloudSnapshotPayload(obj) {
    const json = JSON.stringify(obj);
    if (typeof CompressionStream === 'function') {
        try {
            const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
            const buf = await new Response(stream).arrayBuffer();
            const bytes = new Uint8Array(buf);
            let bin = '';
            const chunk = 0x8000;
            for (let i = 0; i < bytes.length; i += chunk) {
                bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
            }
            return { compressed: true, payload: btoa(bin) };
        } catch (e) {
            console.warn('Compresión snapshot fallida, usando JSON plano:', e);
        }
    }
    return { compressed: false, payload: json };
}

async function decodeCloudSnapshotPayload(docData) {
    if (!docData || !docData.payload) throw new Error('Punto de restauración vacío.');
    if (docData.compressed) {
        if (typeof DecompressionStream !== 'function') {
            throw new Error('Tu navegador no soporta descompresión gzip.');
        }
        const bin = atob(docData.payload);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
        const text = await new Response(stream).text();
        return JSON.parse(text);
    }
    return JSON.parse(docData.payload);
}

async function createCloudSnapshot(reason = 'Manual', options = {}) {
    const { silent = false } = options;
    if (!fbCurrentUser || !fbDb || isReadOnlyMode || !navigator.onLine) {
        if (!silent) showMessage('Conéctate a la nube con internet para guardar un punto.', 'error');
        return false;
    }

    try {
        const uid = fbCurrentUser.uid;
        const snapshotObj = {
            version: '3.0',
            appSettings,
            schedulesByPeriod,
            allStudentsData,
            gradesData,
            globalNotes
        };
        const encoded = await encodeCloudSnapshotPayload(snapshotObj);
        const coursesCount = Object.keys(allStudentsData || {}).length;
        const studentsCount = Object.values(allStudentsData || {}).reduce((acc, arr) => acc + (Array.isArray(arr) ? arr.length : 0), 0);
        const periodsCount = (appSettings?.periods || []).length;

        await getUserHistoryColRef(uid).add({
            createdAt: Date.now(),
            reason: String(reason || 'Manual'),
            coursesCount,
            studentsCount,
            periodsCount,
            compressed: encoded.compressed,
            payload: encoded.payload
        });

        // Limpiar puntos antiguos para conservar solo los últimos MAX_CLOUD_SNAPSHOTS
        const oldSnap = await getUserHistoryColRef(uid).orderBy('createdAt', 'desc').get();
        if (oldSnap.size > MAX_CLOUD_SNAPSHOTS) {
            const batch = fbDb.batch();
            oldSnap.docs.slice(MAX_CLOUD_SNAPSHOTS).forEach(doc => batch.delete(doc.ref));
            await batch.commit();
        }

        if (!silent) {
            showMessage('Punto de restauración guardado en la nube.', 'success');
            loadCloudSnapshotsList();
        }
        return true;
    } catch (err) {
        console.warn('Error creando punto de restauración:', err);
        if (!silent) showMessage('No se pudo guardar el punto en la nube.', 'error');
        return false;
    }
}

function maybeCreateDailyCloudSnapshot() {
    if (!fbCurrentUser || !fbDb || isReadOnlyMode || !navigator.onLine) return;
    const todayKey = new Date().toISOString().split('T')[0];
    const storageKey = `lastCloudSnapshotDay_${fbCurrentUser.uid}`;
    if (localStorage.getItem(storageKey) === todayKey) return;
    localStorage.setItem(storageKey, todayKey);
    createCloudSnapshot('Automático diario', { silent: true }).then(ok => {
        if (!ok) localStorage.removeItem(storageKey);
    });
}

async function loadCloudSnapshotsList() {
    const container = document.getElementById('cloudSnapshotsList');
    if (!container) return;

    if (!fbCurrentUser || !fbDb) {
        container.innerHTML = '<p class="text-gray-500 dark:text-gray-400 italic text-center py-2">Conecta tu cuenta en la nube (☁️) para ver y restaurar versiones anteriores.</p>';
        return;
    }
    if (!navigator.onLine) {
        container.innerHTML = '<p class="text-amber-600 dark:text-amber-400 italic text-center py-2">Sin conexión a internet. Conéctate para consultar el historial en la nube.</p>';
        return;
    }

    container.innerHTML = '<p class="text-gray-500 italic text-center py-2"><i class="fas fa-spinner fa-spin mr-1"></i> Cargando historial...</p>';
    try {
        const snap = await getUserHistoryColRef(fbCurrentUser.uid).orderBy('createdAt', 'desc').limit(MAX_CLOUD_SNAPSHOTS).get();
        if (snap.empty) {
            container.innerHTML = '<p class="text-gray-500 dark:text-gray-400 italic text-center py-2">Aún no hay puntos guardados. Pulsa "Guardar punto" o realiza cambios para crear el primero.</p>';
            return;
        }

        container.innerHTML = snap.docs.map(doc => {
            const d = doc.data();
            const dt = d.createdAt ? new Date(d.createdAt).toLocaleString('es-CO', {
                day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
            }) : 'Sin fecha';
            const reason = escapeHtml(d.reason || 'Manual');
            const summary = `${d.coursesCount || 0} cursos · ${d.studentsCount || 0} est.`;
            return `<div class="flex items-center justify-between gap-2 p-2 rounded bg-white dark:bg-gray-800 border border-cyan-200 dark:border-cyan-800">
                <div class="min-w-0">
                    <div class="font-bold text-gray-800 dark:text-gray-100 truncate">${escapeHtml(dt)}</div>
                    <div class="text-[11px] text-gray-500 dark:text-gray-400 truncate"><span class="text-cyan-700 dark:text-cyan-300 font-semibold">${reason}</span> · ${summary}</div>
                </div>
                <button type="button" class="action-button bg-amber-600 hover:bg-amber-700 text-white text-[11px] py-1 px-2.5 shrink-0" data-action="restore-cloud-snapshot" data-snapshot-id="${escapeHtml(doc.id)}"><i class="fas fa-undo mr-1"></i>Restaurar</button>
            </div>`;
        }).join('');
    } catch (err) {
        console.error('Error leyendo historial nube:', err);
        container.innerHTML = '<p class="text-red-500 italic text-center py-2">No se pudo cargar el historial de la nube.</p>';
    }
}

function restoreCloudSnapshot(snapshotId) {
    if (!fbCurrentUser || !fbDb || !snapshotId) return;
    showPasswordConfirm('Restaurar Versión de la Nube', async () => {
        try {
            showMessage('Restaurando versión anterior desde la nube...', 'success');
            await createCloudSnapshot('Antes de restaurar', { silent: true });

            const docSnap = await getUserHistoryColRef(fbCurrentUser.uid).doc(snapshotId).get();
            if (!docSnap.exists) return showMessage('El punto de restauración ya no existe.', 'error');

            const data = await decodeCloudSnapshotPayload(docSnap.data());
            if (!data || !data.allStudentsData) return showMessage('Formato de punto inválido.', 'error');

            appSettings = data.appSettings || appSettings;
            allStudentsData = data.allStudentsData || {};
            schedulesByPeriod = data.schedulesByPeriod || {};
            gradesData = data.gradesData || {};
            globalNotes = data.globalNotes || [];

            if (!appSettings.periods || !appSettings.periods.length) {
                const y = new Date().getFullYear();
                appSettings.periods = [{ name: 'Periodo 1', start: `${y}-01-26`, end: `${y}-04-30` }];
            }
            activePeriod = appSettings.activePeriod || appSettings.periods[0].name;
            if (typeof syncActivePeriodSettings === 'function') syncActivePeriodSettings();

            safeSetItem('appSettings_2026', appSettings);
            safeSetItem('gradesData_2026_v22', gradesData);
            safeSetItem('allStudentsData_2026_clean_v22', allStudentsData);
            safeSetItem('schedulesByPeriod_2026_v22', schedulesByPeriod);
            safeSetItem('globalNotes_2026_v22', globalNotes);

            await pushAllToCloud(fbCurrentUser.uid);
            setCloudBadgeState('synced', fbCurrentUser.email);

            setupPeriodSelector();
            generateTabs();
            const valid = getActiveCoursesForPeriod(activePeriod);
            activeCourse = valid[0] || Object.keys(allStudentsData)[0] || null;
            switchCourse(activeCourse);
            ui.dataManagementModal?.classList.remove('active');
            showMessage('Versión restaurada y sincronizada en la nube.', 'success');
        } catch (err) {
            console.error('Error restaurando snapshot:', err);
            showMessage('No se pudo restaurar ese punto de la nube.', 'error');
        }
    });
}
