// Estado global compartido, versión interna, utilidades y seguridad (SHA-256)
const APP_VERSION = '29.0';
const DEFAULT_GRADE_STRUCTURE = { cognitive: 3, procedural: 3, attitudinal: 3 };
const DEFAULT_PERCENTAGES = { cognitive: 40, procedural: 30, attitudinal: 30 };
const ui = {};
let recognition = null;
let isRecognitionSessionActive = false;
let voiceGradingMode = 'student';

// Cursos válidos
const validCoursesList = ['8A', '8B', '8C', '8D', '9A', '9B', '9C', '9D', '9E', '10C', '10D', '11A', '11B', '11C'];

// Horarios base
const baseScheduleP1 = {
    'Lunes': ['9C', '9D'],
    'Martes': ['10C', '10D'],
    'Miércoles': ['8A', '9A', '9B'],
    'Jueves': ['8C'],
    'Viernes': ['8B', '8D', '9E']
};

const baseScheduleP2 = {
    'Lunes': ['11A', '9C', '9D'],
    'Martes': ['10C', '10D'],
    'Miércoles': ['8A', '9A', '9B'],
    'Jueves': ['8C', '11B', '11C'],
    'Viernes': ['8B', '8D', '9E']
};

const dayNameToNumber = {
    'Lunes': 1,
    'Martes': 2,
    'Miércoles': 3,
    'Jueves': 4,
    'Viernes': 5
};

let schedulesByPeriod = {};
let allStudentsData = {};
let activeCourse = null;
let activePeriod = null;
let appSettings = null;
let gradesData = {};
let searchTimeout = null;
let statsChart = null;
let detailedChart = null;
let globalNotes = [];
let showAttendanceColumns = false;
let activeTableFilter = 'all';
const undoStack = [];
const MAX_UNDO_STEPS = 20;

// Implementación síncrona SHA-256 compatible con file:// y WebView offline
function sha256(str) {
    const rightRotate = (v, a) => (v >>> a) | (v << (32 - a));
    const maxWord = Math.pow(2, 32);
    let result = '';
    const words = [];
    const bytes = new TextEncoder().encode(str);
    const bitLen = bytes.length * 8;

    const hash = [];
    const k = [];
    let primeCounter = 0;
    const isComposite = {};
    for (let candidate = 2; primeCounter < 64; candidate++) {
        if (!isComposite[candidate]) {
            for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
            hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
            k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
        }
    }

    const padded = new Uint8Array(bytes.length + 1);
    padded.set(bytes);
    padded[bytes.length] = 0x80;
    let totalLen = padded.length;
    while (totalLen % 64 !== 56) totalLen++;
    const full = new Uint8Array(totalLen + 8);
    full.set(padded);

    for (let i = 0; i < full.length; i += 4) {
        words[i >> 2] = (full[i] << 24) | (full[i + 1] << 16) | (full[i + 2] << 8) | full[i + 3];
    }
    words[words.length - 2] = Math.floor(bitLen / maxWord);
    words[words.length - 1] = bitLen | 0;

    for (let j = 0; j < words.length;) {
        const w = words.slice(j, (j += 16));
        const oldHash = hash.slice(0, 8);
        for (let i = 0; i < 64; i++) {
            const w15 = w[i - 15], w2 = w[i - 2];
            const a = hash[0], e = hash[4];
            const temp1 = hash[7]
                + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25))
                + ((e & hash[5]) ^ ((~e) & hash[6]))
                + k[i]
                + (w[i] = (i < 16) ? w[i] : (
                    w[i - 16]
                    + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3))
                    + w[i - 7]
                    + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
                ) | 0);
            const temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22))
                + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
            hash.unshift((temp1 + temp2) | 0);
            hash.pop();
            hash[4] = (hash[4] + temp1) | 0;
        }
        for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }

    for (let i = 0; i < 8; i++) {
        for (let j = 3; j + 1; j--) {
            const b = (hash[i] >> (j * 8)) & 255;
            result += ((b < 16) ? '0' : '') + b.toString(16);
        }
    }
    return result;
}

// Hash SHA-256 del PIN por defecto (configurable desde Ajustes)
const DEFAULT_PIN_HASH = '70170bbacd793a599bf2d2ccdae69911e7c8d329ffdae7443184f0304a280e4e';

function verifyPin(inputPin) {
    const expectedHash = appSettings?.pinHash || DEFAULT_PIN_HASH;
    return sha256(String(inputPin || '')) === expectedHash;
}

function getUIElements() {
    const ids = [
        'attendanceTableContainer', 'courseTitle', 'courseInfo', 'tabNavigation', 'searchBox',
        'darkModeToggle', 'exportCsvBtn', 'importStudentsBtn', 'importFile', 'statsPanel',
        'obsModal', 'dateNoteModal', 'gradeNoteModal', 'settingsModal', 'courseManagementModal',
        'studentReportModal', 'bulletinModal', 'exportModal', 'gradesModal', 'gradesStudentName',
        'gradesGrid', 'bulletinBtn', 'bulletinSelectionModal', 'periodSelector', 'settingsBtn',
        'todayBtn', 'voiceInputBtn', 'voiceGradeModal', 'rankingBtn', 'rankingModal',
        'dataManagementBtn', 'dataManagementModal', 'exportJsonBtn', 'importJsonBtn', 'importJsonFile',
        'obsStudentName', 'obsHistory', 'predefinedObs', 'obsTextarea', 'saveObs',
        'dateNoteDate', 'dateNoteTextarea', 'saveDateNote', 'gradeNoteTitle', 'gradeNoteTextarea',
        'saveGradeNote', 'studentReportContent', 'printStudentReportBtn', 'bulletinContent',
        'downloadPngBtn', 'downloadPdfBtn', 'saveSettingsBtn', 'addStudentBtn', 'newStudentName',
        'exportCurrentBtn', 'exportAllBtn', 'exportSelectedBtn', 'saveGrades',
        'generateAllCoursesBulletinBtn', 'generateCurrentCourseBulletinBtn', 'generateSelectedCoursesBtn',
        'selectAllStudentsBtn', 'deselectAllStudentsBtn', 'generateSelectedStudentsBtn',
        'voiceListenBtn', 'voiceCourseSelector', 'voiceModeSelector', 'addPeriodBtn', 'newPeriodName',
        'voiceStudentList', 'voiceGradeList', 'voiceStatus', 'voiceTranscript',
        'courseManagementTitle', 'studentManagementList', 'passwordConfirmModal', 'passwordConfirmTitle',
        'passwordInput', 'passwordErrorMsg', 'confirmPasswordBtn', 'editObsModal', 'editObsTextarea',
        'saveEditObs', 'groupGradeModal', 'groupGradeComponent', 'groupGradeStudentCount',
        'groupGradeInput', 'saveGroupGrade', 'advancedCleanBtn', 'advancedDeleteModal',
        'confirmAdvancedDeleteBtn', 'advDeleteCourseName', 'editScheduleBtn', 'scheduleModal',
        'saveScheduleBtn', 'scheduleGrid', 'studentCountBtn', 'studentCountModal',
        'studentCountContent', 'lockBtn', 'lockScreen', 'lockPassword', 'unlockBtn', 'lockError',
        'detailedStatsBtn', 'detailedStatsModal', 'detailedPeriodChart', 'riskList', 'absenceList',
        'generateBatchZipBtn', 'generalObsModal', 'genObsCourseName', 'genObsHistory',
        'genObsTextarea', 'saveGenObs', 'rankingContent', 'professorNameInput', 'subjectNameInput',
        'cognitivePercentage', 'proceduralPercentage', 'attitudinalPercentage', 'cognitiveCount',
        'proceduralCount', 'attitudinalCount', 'courseVisibilityList', 'periodsList',
        'studentSelectionCheckboxes', 'bulletinCourseSelectionCheckboxes', 'courseSelectionCheckboxes',
        'rankingPeriodName', 'schedulePeriodTitle', 'adv-del-grades', 'adv-del-attendance',
        'adv-del-obs', 'adv-del-metadata', 'currentPinInput', 'newPinInput', 'confirmPinInput',
        'changePinBtn', 'exportProgressOverlay', 'exportProgressText', 'exportProgressBar',
        'viewPlatformBtn', 'viewAttendanceBtn', 'toggleLogrosPanelBtn', 'logrosConfigPanel',
        'logrosCalcMode', 'applyLogrosToAllBtn', 'clearLogrosManualBtn',
        'sismacSyncBtn', 'sismacModal', 'sismacCourseName', 'sismacCopyAllBtn',
        'sismacCopyNotesBtn', 'sismacCopyLogrosBtn', 'sismacCopyLogros3x4Btn',
        'sismacCopyAuBtn', 'sismacPasteNotesBtn', 'sismacPasteLogrosBtn', 'sismacCopyBookmarkletBtn',
        'undoBtn', 'copyLogrosToGradeBtn', 'quickFilterBar', 'backupStatusBanner',
        'bulkStudentsModal', 'bulkCourseSelector', 'bulkSingleTextarea', 'bulkMultiTextarea',
        'bulkImportSingleBtn', 'bulkImportMultiBtn', 'bulkLoadFileSingleBtn', 'bulkLoadFileMultiBtn',
        'newCourseNameInput', 'newCourseDaySelect', 'createCourseBtn', 'bulkCoursesList',
        'newSchoolYearInput', 'newYearAutoBackup', 'startNewYearBtn',
        'shareReadOnlyBtn', 'shareModal', 'shareCopyLinkBtn', 'shareWhatsAppBtn',
        'shareDownloadHtmlBtn', 'enterLocalReadOnlyBtn', 'exitReadOnlyBtn',
        'cloudSyncBadge', 'cloudAuthModal', 'cloudLoginBtn', 'cloudLogoutBtn', 'cloudManualSyncBtn'
    ];
    ids.forEach(id => {
        ui[id] = document.getElementById(id);
    });
}

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getNivelClass(nivel) {
    if (!nivel) return '';
    return 'nivel-' + nivel.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function formatStudentName(str) {
    return !str ? '' : str.trim().toUpperCase();
}

function debounce(func, delay) {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(func, delay);
}

function showMessage(text, type = 'success') {
    const box = document.createElement('div');
    box.className = 'message-box fixed bottom-4 right-4 p-4 rounded-lg shadow-lg text-white transition-opacity duration-300 z-[2100]';
    box.style.backgroundColor = type === 'success' ? '#4CAF50' : '#f44336';
    box.textContent = text;
    document.body.appendChild(box);
    setTimeout(() => {
        box.style.opacity = '0';
        setTimeout(() => box.remove(), 300);
    }, 3000);
}

function applyTheme(isDark) {
    document.documentElement.classList.toggle('dark', isDark);
    if (ui.darkModeToggle) ui.darkModeToggle.checked = isDark;
}

function getChartTextColor() {
    return document.documentElement.classList.contains('dark') ? '#e5e7eb' : '#374151';
}

function getChartGridColor() {
    return document.documentElement.classList.contains('dark') ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)';
}
