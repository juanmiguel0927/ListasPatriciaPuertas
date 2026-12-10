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
