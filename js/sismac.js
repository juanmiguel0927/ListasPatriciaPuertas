// Integración de Copiado/Pegado directo con la plataforma SISMAC (Sismac Pro v1 y v2)

async function copyTextToClipboard(text, successMsg) {
    try {
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(text);
        } else {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.left = '-9999px';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
        }
        showMessage(successMsg, 'success');
        return true;
    } catch (err) {
        console.error('Error copiando al portapapeles:', err);
        showMessage('No se pudo copiar al portapapeles.', 'error');
        return false;
    }
}

function getSismacCourseSnapshot() {
    if (!activeCourse) return null;
    ensureCourseData(activePeriod, activeCourse);
    const courseData = gradesData[activePeriod][activeCourse];
    const students = allStudentsData[activeCourse] || [];
    const gs = appSettings.gradeStructure;
    const cfg = courseData.logrosConfig || createDefaultLogrosConfig();

    const logros3x4 = ['L1', 'L2', 'L3'].map(slot => [
        cfg[slot]?.Bajo || '',
        cfg[slot]?.Basico || '',
        cfg[slot]?.Alto || '',
        cfg[slot]?.Superior || ''
    ]);

    const rows = students.map(studentName => {
        const sd = courseData[studentName] || { grades: {}, attendance: {}, logros: {} };
        const att = calculateAttendanceSummary(sd.attendance);

        const logros = ['L1', 'L2', 'L3'].map(slot => getEffectiveLogroCode(courseData, sd, slot));

        const pick3 = (prefix, count) => {
            const arr = [];
            for (let i = 1; i <= 3; i++) {
                const raw = i <= count ? (sd.grades?.[prefix + i] || '') : '';
                arr.push(raw !== '' ? parseFloat(raw).toFixed(1) : '');
            }
            return arr;
        };

        const cog = pick3('cognitivoC', gs.cognitive);
        const pro = pick3('procedimentalP', gs.procedural);
        const act = pick3('actitudinalA', gs.attitudinal);

        return {
            name: studentName,
            logros,
            notes: [...cog, ...pro, ...act],
            au: att.absent ? String(att.absent) : ''
        };
    });

    return {
        magic: 'SISMAC_PRO_V2',
        course: activeCourse,
        period: activePeriod,
        logros3x4,
        rows
    };
}

// 1. Paquete completo en 1 solo comando (para Sismac Pro v2)
function copySismacAllOneCommand() {
    const snap = getSismacCourseSnapshot();
    if (!snap || !snap.rows.length) return showMessage('No hay estudiantes en el curso actual.', 'error');
    const payload = JSON.stringify(snap);
    copyTextToClipboard(payload, `Paquete completo de ${snap.course} (${snap.rows.length} est.) copiado. Usa "⚡ Pegar TODO" en SISMAC.`);
}

// 2. Matriz Notas (N1-N3 Salta %) - Compatible con Sismac Pro actual (btn-pnotes)
function copySismacNotesMatrix() {
    const snap = getSismacCourseSnapshot();
    if (!snap || !snap.rows.length) return showMessage('No hay estudiantes.', 'error');
    const text = snap.rows.map(r => r.notes.map(v => v || '0').join('\t')).join('\n');
    copyTextToClipboard(text, `Matriz de notas (${snap.rows.length} filas × 9 notas) copiada para Sismac Pro.`);
}

// 3. Matriz Logros Estudiantes (L1-L3) - Compatible con Sismac Pro actual (btn-pvh)
function copySismacStudentLogros() {
    const snap = getSismacCourseSnapshot();
    if (!snap || !snap.rows.length) return showMessage('No hay estudiantes.', 'error');
    const text = snap.rows.map(r => r.logros.map(v => v || '-').join('\t')).join('\n');
    copyTextToClipboard(text, `Logros L1-L3 (${snap.rows.length} estudiantes) copiados para Sismac Pro.`);
}

// 4. Tabla de Códigos de Logros 3x4 - Compatible con Sismac Pro actual (btn-pvh arriba)
function copySismacLogros3x4() {
    const snap = getSismacCourseSnapshot();
    if (!snap) return showMessage('No hay curso activo.', 'error');
    const text = snap.logros3x4.map(row => row.map(v => v || '-').join('\t')).join('\n');
    copyTextToClipboard(text, 'Tabla de Códigos de Logros (3×4) copiada para Sismac Pro.');
}

// 5. Columna de Ausencias (Au) - Compatible con Sismac Pro actual (btn-pv)
function copySismacAbsences() {
    const snap = getSismacCourseSnapshot();
    if (!snap || !snap.rows.length) return showMessage('No hay estudiantes.', 'error');
    const text = snap.rows.map(r => r.au || '0').join('\n');
    copyTextToClipboard(text, `Ausencias (${snap.rows.length} estudiantes) copiadas para pegar verticalmente en Au.`);
}

// 6. Pegar desde portapapeles (Excel o paquete SISMAC) hacia esta app
async function pasteFromClipboardToApp(mode) {
    if (!activeCourse) return showMessage('Selecciona un curso primero.', 'error');
    try {
        const text = await navigator.clipboard.readText();
        if (!text || !text.trim()) return showMessage('El portapapeles está vacío.', 'error');

        ensureCourseData(activePeriod, activeCourse);
        pushUndoState('Pegar desde portapapeles');
        const courseData = gradesData[activePeriod][activeCourse];
        const students = allStudentsData[activeCourse] || [];
        const gs = appSettings.gradeStructure;

        // Si es paquete JSON SISMAC_PRO_V2
        if (text.trim().startsWith('{')) {
            try {
                const data = JSON.parse(text.trim());
                if (data.magic === 'SISMAC_PRO_V2') {
                    if (Array.isArray(data.logros3x4) && data.logros3x4.length === 3) {
                        ['L1', 'L2', 'L3'].forEach((slot, i) => {
                            const [Bajo, Basico, Alto, Superior] = data.logros3x4[i] || [];
                            courseData.logrosConfig[slot] = {
                                Bajo: Bajo || '',
                                Basico: Basico || '',
                                Alto: Alto || '',
                                Superior: Superior || ''
                            };
                        });
                    }
                    let count = 0;
                    (data.rows || []).forEach((row, idx) => {
                        const targetName = students.includes(row.name) ? row.name : students[idx];
                        if (!targetName) return;
                        ensureStudentData(activePeriod, activeCourse, targetName);
                        const sd = courseData[targetName];
                        ['L1', 'L2', 'L3'].forEach((slot, i) => {
                            if (row.logros?.[i]) sd.logros[slot] = row.logros[i];
                        });
                        const n = row.notes || [];
                        for (let i = 1; i <= Math.min(3, gs.cognitive); i++) if (n[i - 1]) sd.grades['cognitivoC' + i] = n[i - 1];
                        for (let i = 1; i <= Math.min(3, gs.procedural); i++) if (n[3 + i - 1]) sd.grades['procedimentalP' + i] = n[3 + i - 1];
                        for (let i = 1; i <= Math.min(3, gs.attitudinal); i++) if (n[6 + i - 1]) sd.grades['actitudinalA' + i] = n[6 + i - 1];
                        count++;
                    });
                    saveGradesData(true);
                    return showMessage(`Paquete SISMAC importado en ${count} estudiantes.`, 'success');
                }
            } catch (_) { /* continuar como texto tabular */ }
        }

        const rows = text.split(/\r?\n/).map(r => r.trim()).filter(Boolean).map(r =>
            r.split(/[\t ]+/).map(x => /^\d+,\d+$/.test(x) ? x.replace(',', '.') : x.trim())
        );

        let updated = 0;
        if (mode === 'logros') {
            rows.forEach((vals, idx) => {
                const s = students[idx];
                if (!s) return;
                ensureStudentData(activePeriod, activeCourse, s);
                ['L1', 'L2', 'L3'].forEach((slot, i) => {
                    if (vals[i] && vals[i] !== '-') courseData[s].logros[slot] = vals[i];
                });
                updated++;
            });
        } else {
            rows.forEach((vals, idx) => {
                const s = students[idx];
                if (!s) return;
                ensureStudentData(activePeriod, activeCourse, s);
                const sd = courseData[s];
                const fields = [];
                for (let i = 1; i <= gs.cognitive; i++) fields.push('cognitivoC' + i);
                for (let i = 1; i <= gs.procedural; i++) fields.push('procedimentalP' + i);
                for (let i = 1; i <= gs.attitudinal; i++) fields.push('actitudinalA' + i);
                vals.forEach((v, cIdx) => {
                    const num = parseFloat(v);
                    if (fields[cIdx] && !isNaN(num) && num >= 1 && num <= 5) {
                        sd.grades[fields[cIdx]] = num.toFixed(1);
                    }
                });
                updated++;
            });
        }
        saveGradesData(true);
        showMessage(`Pegados datos en ${updated} estudiantes.`, 'success');
    } catch (err) {
        console.error(err);
        showMessage('No se pudo leer el portapapeles. Permite el acceso en el navegador.', 'error');
    }
}

// 7. Generador del Bookmarklet Sismac Pro v2 (incluye "⚡ Pegar TODO en 1 Comando" + todas las funciones originales)
function getSismacProV2Bookmarklet() {
    const code = `(function(){
if(!window.smFocusListener){window.smLastInput=null;window.smFocusListener=function(e){if(e.target&&e.target.tagName==='INPUT'){window.smLastInput=e.target;}};document.addEventListener('focusin',window.smFocusListener);}
if(document.getElementById('sismac-panel')){document.getElementById('sismac-panel').remove();return;}
const p=document.createElement('div');p.id='sismac-panel';
p.style.cssText='position:fixed;top:20px;right:20px;background:#1e293b;color:#fff;padding:12px;border-radius:12px;z-index:999999;font-family:sans-serif;box-shadow:0 10px 25px rgba(0,0,0,0.5);width:280px;transition:opacity 0.3s ease;';
p.innerHTML='<div id="sm-header" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;border-bottom:1px solid #475569;padding-bottom:6px;cursor:move;"><b style="font-size:14px;color:#38bdf8;">Sismac Pro v2</b><div style="display:flex;gap:6px;"><button id="sm-min" style="background:none;border:none;color:#fff;font-size:14px;cursor:pointer;padding:0 4px;">_</button><button id="sm-close" style="background:none;border:none;color:#fff;font-size:16px;cursor:pointer;padding:0;">&times;</button></div></div><div id="sm-body"><button id="btn-one" style="width:100%;background:linear-gradient(90deg,#16a34a,#0284c7);color:#fff;border:none;padding:9px;border-radius:6px;margin-bottom:7px;cursor:pointer;font-weight:bold;font-size:12px;text-align:center;">⚡ Pegar TODO (1 Comando)</button><button id="btn-pv" style="width:100%;background:#0284c7;color:#fff;border:none;padding:7px;border-radius:5px;margin-bottom:5px;cursor:pointer;font-weight:bold;font-size:11px;text-align:left;">📥 Pegar Vertical (1 Columna)</button><button id="btn-ph" style="width:100%;background:#0ea5e9;color:#fff;border:none;padding:7px;border-radius:5px;margin-bottom:5px;cursor:pointer;font-weight:bold;font-size:11px;text-align:left;">➡️ Pegar Horizontal (1 Fila)</button><button id="btn-pvh" style="width:100%;background:#0d9488;color:#fff;border:none;padding:7px;border-radius:5px;margin-bottom:5px;cursor:pointer;font-weight:bold;font-size:11px;text-align:left;">🏷️ Matriz Continua (Logros 3x4 / L1-L3)</button><button id="btn-pnotes" style="width:100%;background:#4f46e5;color:#fff;border:none;padding:7px;border-radius:5px;margin-bottom:5px;cursor:pointer;font-weight:bold;font-size:11px;text-align:left;">🔢 Matriz Notas (N1-N3 Salta %)</button><button id="btn-bv" style="width:100%;background:#e11d48;color:#fff;border:none;padding:7px;border-radius:5px;margin-bottom:5px;cursor:pointer;font-weight:bold;font-size:11px;text-align:left;">🗑️ Borrar Columna (Vertical)</button><button id="btn-bh" style="width:100%;background:#b91c1c;color:#fff;border:none;padding:7px;border-radius:5px;margin-bottom:5px;cursor:pointer;font-weight:bold;font-size:11px;text-align:left;">🧹 Borrar Fila (Horizontal)</button><button id="btn-all" style="width:100%;background:#7f1d1d;color:#fff;border:none;padding:7px;border-radius:5px;margin-bottom:5px;cursor:pointer;font-weight:bold;font-size:11px;text-align:left;">⚠️ Borrar Todo (Pantalla)</button><div style="margin-top:8px;padding-top:6px;border-top:1px solid #475569;display:flex;align-items:center;justify-content:space-between;font-size:10px;color:#cbd5e1;"><span>Opacidad:</span><input id="sm-opacity" type="range" min="0.3" max="1" step="0.1" value="1" style="width:140px;cursor:pointer;"></div><div style="font-size:9px;color:#94a3b8;text-align:center;margin-top:6px;border-top:1px solid #475569;padding-top:4px;">Creado por Juan Miguel Rios Redondo</div></div>';
document.body.appendChild(p);
let isDragging=false,startX,startY;const header=document.getElementById('sm-header');
header.onmousedown=(e)=>{isDragging=true;startX=e.clientX-p.offsetLeft;startY=e.clientY-p.offsetTop;e.preventDefault();};
document.onmousemove=(e)=>{if(!isDragging)return;p.style.left=(e.clientX-startX)+'px';p.style.top=(e.clientY-startY)+'px';p.style.right='auto';};
document.onmouseup=()=>{isDragging=false;};
let minimized=false;document.getElementById('sm-min').onclick=()=>{minimized=!minimized;document.getElementById('sm-body').style.display=minimized?'none':'block';document.getElementById('sm-min').innerText=minimized?'+':'_';};
document.getElementById('sm-close').onclick=()=>p.remove();
let timeout;const userOpacity=document.getElementById('sm-opacity');userOpacity.oninput=(e)=>{p.style.opacity=e.target.value;};
p.onmouseenter=()=>{clearTimeout(timeout);p.style.opacity=userOpacity.value;};p.onmouseleave=()=>{timeout=setTimeout(()=>{p.style.opacity='0.3';},4000);};
const getGrid=()=>{const ai=Array.from(document.querySelectorAll('input:not([type="hidden"]):not([type="checkbox"]):not([type="button"]):not([type="submit"]):not([readonly]):not([disabled])')).filter(i=>i.id!=='sm-opacity'&&i.getBoundingClientRect().width>0);let m=new Map();ai.forEach(i=>{const r=i.getBoundingClientRect();let fT=null;for(let k of m.keys()){if(Math.abs(k-r.top)<12){fT=k;break;}}if(fT===null){fT=r.top;m.set(fT,[]);}m.get(fT).push({i:i,l:r.left});});return Array.from(m.keys()).sort((a,b)=>a-b).map(k=>m.get(k).sort((a,b)=>a.l-b.l).map(o=>o.i));};
const getPos=(g,a)=>{for(let r=0;r<g.length;r++){let c=g[r].indexOf(a);if(c!==-1)return{r,c};}return null;};
const fmt=(v)=>/^\\d+,\\d+$/.test(v)?v.replace(',','.'):v;
const trig=(i)=>{i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));i.dispatchEvent(new Event('blur',{bubbles:true}));};
const chk=(a)=>{if(!a){alert('Haz clic primero en la casilla de SISMAC donde deseas iniciar.');return false;}return true;};
const parseRows=(t)=>t.split(/\\r?\\n/).map(r=>r.trim()).filter(r=>r!=='').map(r=>r.split(/[\\t \\u00A0]+/).map(x=>fmt(x.trim())).filter(x=>x!==''));
document.getElementById('btn-one').onclick=async()=>{try{const t=await navigator.clipboard.readText();const pkg=JSON.parse(t);if(pkg.magic!=='SISMAC_PRO_V2'){alert('Primero usa "Copiar TODO para SISMAC" en Control de Calificaciones.');return;}const norm=(s)=>String(s||'').toUpperCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').replace(/[^A-Z0-9 ]+/g,' ').replace(/\\s+/g,' ').trim();const g=getGrid();let filled=0,matched=0;const unmatched=[];const topRows=g.filter(r=>r.length===4);if(topRows.length>=3&&pkg.logros3x4){for(let r=0;r<3;r++){for(let c=0;c<4;c++){const v=pkg.logros3x4[r][c];if(v){topRows[r][c].value=v;trig(topRows[r][c]);filled++;}}}}const stuRows=g.filter(r=>r.length>=12).map(inputs=>{const tr=inputs[0].closest('tr');return{inputs,text:norm(tr?tr.innerText:''),used:false};});const findRow=(stName,idx)=>{const n=norm(stName);if(n){const exact=stuRows.find(r=>!r.used&&r.text.includes(n));if(exact)return exact;const parts=n.split(' ').filter(w=>w.length>2);if(parts.length>=2){const best=stuRows.find(r=>!r.used&&parts.filter(w=>r.text.includes(w)).length>=Math.min(3,parts.length));if(best)return best;}}return (stuRows[idx]&&!stuRows[idx].used&&!stuRows[idx].text)?stuRows[idx]:null;};for(let i=0;i<pkg.rows.length;i++){const st=pkg.rows[i];const target=findRow(st.name,i);if(!target){unmatched.push(st.name);continue;}target.used=true;matched++;const rowInputs=target.inputs;for(let l=0;l<3;l++){if(st.logros[l]&&rowInputs[l]){rowInputs[l].value=st.logros[l];trig(rowInputs[l]);filled++;}}const hasPct=rowInputs.length>=16;const noteCols=hasPct?[3,4,5,7,8,9,11,12,13]:[3,4,5,6,7,8,9,10,11];for(let n=0;n<9;n++){const idx=noteCols[n];if(st.notes[n]&&rowInputs[idx]){rowInputs[idx].value=st.notes[n];trig(rowInputs[idx]);filled++;}}const auIdx=hasPct?16:13;if(st.au&&rowInputs[auIdx]){rowInputs[auIdx].value=st.au;trig(rowInputs[auIdx]);filled++;}}let msg='¡Listo! '+pkg.course+': '+matched+'/'+pkg.rows.length+' alumnos emparejados por nombre ('+filled+' casillas).';if(unmatched.length){msg+='\\n\\nNo encontrados en SISMAC ('+unmatched.length+'):\\n- '+unmatched.slice(0,8).join('\\n- ')+(unmatched.length>8?'\\n...':'');}alert(msg);}catch(e){alert('Copia primero el paquete completo desde Control de Calificaciones.');}};
document.getElementById('btn-pv').onclick=async()=>{try{const a=window.smLastInput;if(!chk(a))return;const t=await navigator.clipboard.readText();const v=t.split(/[\\r\\n\\t \\u00A0]+/).map(x=>fmt(x.trim())).filter(x=>x!=='');const g=getGrid(),pos=getPos(g,a);if(!pos)return;let c=0;for(let i=0;i<v.length;i++){if(g[pos.r+i]&&g[pos.r+i][pos.c]){g[pos.r+i][pos.c].value=v[i];trig(g[pos.r+i][pos.c]);c++;}}alert('Pegados '+c+' datos verticalmente.');}catch(e){alert('Error al leer portapapeles.');}};
document.getElementById('btn-ph').onclick=async()=>{try{const a=window.smLastInput;if(!chk(a))return;const t=await navigator.clipboard.readText();const v=t.split(/[\\r\\n\\t \\u00A0]+/).map(x=>fmt(x.trim())).filter(x=>x!=='');const g=getGrid(),pos=getPos(g,a);if(!pos)return;let c=0;for(let i=0;i<v.length;i++){if(g[pos.r]&&g[pos.r][pos.c+i]){g[pos.r][pos.c+i].value=v[i];trig(g[pos.r][pos.c+i]);c++;}}alert('Pegados '+c+' datos horizontalmente.');}catch(e){alert('Error al leer portapapeles.');}};
document.getElementById('btn-pvh').onclick=async()=>{try{const a=window.smLastInput;if(!chk(a))return;const t=await navigator.clipboard.readText();const rows=parseRows(t);const g=getGrid(),pos=getPos(g,a);if(!pos)return;let c=0;for(let r=0;r<rows.length;r++){for(let col=0;col<rows[r].length;col++){if(g[pos.r+r]&&g[pos.r+r][pos.c+col]){g[pos.r+r][pos.c+col].value=rows[r][col];trig(g[pos.r+r][pos.c+col]);c++;}}}alert('Pegados '+c+' datos en Matriz Continua.');}catch(e){alert('Error al leer portapapeles.');}};
document.getElementById('btn-pnotes').onclick=async()=>{try{const a=window.smLastInput;if(!chk(a))return;const t=await navigator.clipboard.readText();const rows=parseRows(t);const g=getGrid(),pos=getPos(g,a);if(!pos)return;const rowLen=g[pos.r].length-pos.c;const needSkip=rowLen>=11;let c=0;for(let r=0;r<rows.length;r++){for(let col=0;col<rows[r].length;col++){let tCol=pos.c+(needSkip?(col+Math.floor(col/3)):col);if(g[pos.r+r]&&g[pos.r+r][tCol]){g[pos.r+r][tCol].value=rows[r][col];trig(g[pos.r+r][tCol]);c++;}}}alert('Pegadas '+c+' notas saltando porcentajes.');}catch(e){alert('Error al leer portapapeles.');}};
document.getElementById('btn-bv').onclick=()=>{const a=window.smLastInput;if(!chk(a))return;const g=getGrid(),pos=getPos(g,a);if(!pos)return;let c=0;for(let i=0;i<g.length-pos.r;i++){if(g[pos.r+i]&&g[pos.r+i][pos.c]){g[pos.r+i][pos.c].value='';trig(g[pos.r+i][pos.c]);c++;}}alert('Borradas '+c+' celdas verticalmente.');};
document.getElementById('btn-bh').onclick=()=>{const a=window.smLastInput;if(!chk(a))return;const g=getGrid(),pos=getPos(g,a);if(!pos)return;let c=0;for(let i=0;i<g[pos.r].length-pos.c;i++){if(g[pos.r]&&g[pos.r][pos.c+i]){g[pos.r][pos.c+i].value='';trig(g[pos.r][pos.c+i]);c++;}}alert('Borradas '+c+' celdas horizontalmente.');};
document.getElementById('btn-all').onclick=()=>{if(confirm('¿Seguro de vaciar TODA la planilla?')){let c=0;getGrid().forEach(r=>r.forEach(i=>{if(i.value!==''){i.value='';trig(i);c++;}}));alert('Planilla limpia. '+c+' celdas borradas.');}};
})();`.replace(/\r?\n/g, '');
    return 'javascript:' + code;
}

function copySismacBookmarklet() {
    copyTextToClipboard(getSismacProV2Bookmarklet(), 'Bookmarklet Sismac Pro v2 copiado. Pégalo en la URL de tu marcador.');
}
