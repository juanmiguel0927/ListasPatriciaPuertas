// Cálculos académicos, fechas de asistencia y rankings

function getActiveCoursesForPeriod(period) {
    const sched = schedulesByPeriod[period] || (period === 'Periodo 1' ? baseScheduleP1 : baseScheduleP2);
    return Array.from(new Set(Object.values(sched).flat()));
}

function getDayForCourse(course) {
    const sched = schedulesByPeriod[activePeriod] || (activePeriod === 'Periodo 1' ? baseScheduleP1 : baseScheduleP2);
    for (const day in sched) {
        if (sched[day].includes(course)) return day;
    }
    return null;
}

function getAttendanceDates(course) {
    const dayName = getDayForCourse(course);
    if (!dayName) return [];
    const periodConfig = appSettings.periods.find(p => p.name === activePeriod);
    if (!periodConfig || !periodConfig.start || !periodConfig.end) return [];

    const dayNumber = dayNameToNumber[dayName];
    const dates = [];
    let current = new Date(periodConfig.start + 'T00:00:00');
    const end = new Date(periodConfig.end + 'T00:00:00');

    while (current <= end) {
        if (current.getDay() === dayNumber) dates.push(new Date(current));
        current.setDate(current.getDate() + 1);
    }
    return dates;
}

function getGradeValue(grades, field) {
    return parseFloat(grades[field]) || 0;
}

function calculateAverage(gradesArray) {
    const valid = gradesArray.filter(g => g > 0);
    return valid.length === 0 ? 0 : valid.reduce((a, b) => a + b, 0) / valid.length;
}

function calculateComponentBreakdown(grades) {
    const g = grades || {};
    const p = appSettings.percentages;
    const gs = appSettings.gradeStructure;
    let c = [], pr = [], a = [];

    for (let i = 1; i <= gs.cognitive; i++) c.push(getGradeValue(g, 'cognitivoC' + i));
    for (let i = 1; i <= gs.procedural; i++) pr.push(getGradeValue(g, 'procedimentalP' + i));
    for (let i = 1; i <= gs.attitudinal; i++) a.push(getGradeValue(g, 'actitudinalA' + i));

    const cogAvg = calculateAverage(c);
    const proAvg = calculateAverage(pr);
    const actAvg = calculateAverage(a);

    const cogWeighted = cogAvg * p.cognitive / 100;
    const proWeighted = proAvg * p.procedural / 100;
    const actWeighted = actAvg * p.attitudinal / 100;
    const def = cogWeighted + proWeighted + actWeighted;

    return {
        cogAvg,
        proAvg,
        actAvg,
        cogGrade: cogAvg > 0 ? cogAvg.toFixed(2) : '',
        proGrade: proAvg > 0 ? proAvg.toFixed(2) : '',
        actGrade: actAvg > 0 ? actAvg.toFixed(2) : '',
        cogWeighted: cogAvg > 0 ? cogWeighted.toFixed(2) : '',
        proWeighted: proAvg > 0 ? proWeighted.toFixed(2) : '',
        actWeighted: actAvg > 0 ? actWeighted.toFixed(2) : '',
        def: isNaN(def) ? "0.00" : def.toFixed(2)
    };
}

function getLogroNivelKey(score) {
    const nivel = determineNivel(score);
    if (!nivel) return '';
    return nivel === 'Básico' ? 'Basico' : nivel;
}

function getEffectiveLogroCode(courseData, studentData, slot) {
    const manual = studentData?.logros?.[slot];
    if (manual !== undefined && manual !== '') return manual;

    const cfg = courseData?.logrosConfig;
    if (!cfg || !cfg[slot]) return '';

    const breakdown = calculateComponentBreakdown(studentData?.grades);
    let score = 0;
    if (cfg.mode === 'def') {
        score = parseFloat(breakdown.def) || 0;
    } else {
        if (slot === 'L1') score = breakdown.cogAvg || parseFloat(breakdown.def) || 0;
        else if (slot === 'L2') score = breakdown.proAvg || parseFloat(breakdown.def) || 0;
        else if (slot === 'L3') score = breakdown.actAvg || parseFloat(breakdown.def) || 0;
    }

    const key = getLogroNivelKey(score);
    return key ? (cfg[slot][key] || '') : '';
}

function calculateDef(grades) {
    return calculateComponentBreakdown(grades).def;
}

function calculateStudentPeriodsSummary(course, student) {
    const totalPeriods = Math.max(1, appSettings.periods.length);
    const periodDefs = appSettings.periods.map(p => {
        const g = gradesData[p.name]?.[course]?.[student]?.grades;
        const val = parseFloat(calculateDef(g));
        return (!isNaN(val) && val > 0) ? val : 0;
    });
    const valid = periodDefs.filter(v => v > 0);
    const sum = valid.reduce((a, b) => a + b, 0);
    const accum = valid.length ? (sum / valid.length) : 0;

    // Nota Mínima (NM) necesaria en los periodos restantes para lograr 3.0 acumulado
    const remaining = totalPeriods - valid.length;
    let nm = '';
    let nmDanger = false;
    if (remaining === 0) {
        nm = accum >= 3.0 ? '✓' : '✗';
        nmDanger = accum < 3.0;
    } else if (valid.length === 0) {
        nm = '3.0';
    } else {
        const needed = (3.0 * totalPeriods - sum) / remaining;
        if (needed <= 0) nm = '✓';
        else if (needed < 1.0) nm = '1.0';
        else {
            nm = needed.toFixed(1);
            nmDanger = needed > 5.0;
        }
    }

    return {
        periodDefs,
        accumulated: accum > 0 ? accum.toFixed(1) : '',
        nm,
        nmDanger
    };
}

function determineNivel(def) {
    const s = parseFloat(def);
    if (s >= 1 && s <= 2.99) return "Bajo";
    if (s >= 3 && s <= 3.99) return "Básico";
    if (s >= 4 && s <= 4.59) return "Alto";
    if (s >= 4.6 && s <= 5) return "Superior";
    return "";
}

function calculateAttendanceSummary(attendance) {
    const att = attendance || {};
    let res = { attended: 0, absent: 0, excused: 0, late: 0 };
    for (const d in att) {
        if (att[d] === true) res.attended++;
        else if (att[d] === false) res.absent++;
        else if (att[d] === 'excused') res.excused++;
        else if (att[d] === 'late') res.late++;
    }
    return res;
}

function calculateRankings() {
    const perfs = [];
    const activeC = getActiveCoursesForPeriod(activePeriod);

    for (const c in allStudentsData) {
        if (appSettings.hiddenCourses?.includes(c) || !activeC.includes(c)) continue;
        const sts = allStudentsData[c] || [];
        if (!sts.length) continue;

        const ranks = sts.map(s => {
            const d = parseFloat(calculateDef(gradesData[activePeriod]?.[c]?.[s]?.grades));
            return { name: s, def: isNaN(d) ? 0 : d };
        }).sort((a, b) => b.def - a.def);

        const valids = ranks.filter(s => s.def > 0);
        const avg = valids.length ? valids.reduce((sum, s) => sum + s.def, 0) / valids.length : 0;
        perfs.push({ courseName: c, average: avg, students: ranks });
    }
    return perfs.sort((a, b) => b.average - a.average);
}
