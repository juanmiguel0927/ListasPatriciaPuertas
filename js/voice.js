// Asistente de dictado de notas por voz (Web Speech API)

function parseVoiceGrade(rawText) {
    let normalized = rawText.toLowerCase().trim()
        .replace(/,/g, '.')
        .replace(/\b(coma|punto|con)\b/g, '.')
        .replace(/\bcero\b/g, '0')
        .replace(/\buno\b/g, '1')
        .replace(/\bdos\b/g, '2')
        .replace(/\btres\b/g, '3')
        .replace(/\bcuatro\b/g, '4')
        .replace(/\bcinco\b/g, '5')
        .replace(/\bseis\b/g, '6')
        .replace(/\bsiete\b/g, '7')
        .replace(/\bocho\b/g, '8')
        .replace(/\bnueve\b/g, '9')
        .replace(/\s*\.\s*/g, '.')
        .replace(/[^\d.\s]/g, '')
        .trim();

    // Si dice dos dígitos separados por espacio (ej. "4 5" -> "4.5")
    if (/^[1-5]\s+[0-9]$/.test(normalized)) {
        normalized = normalized.replace(/\s+/, '.');
    } else {
        normalized = normalized.replace(/\s+/g, '');
    }

    // Si Chrome transcribe "cuatro cinco" como "45" (entre 10 y 50)
    if (/^[1-5][0-9]$/.test(normalized)) {
        const asDec = parseFloat(normalized[0] + '.' + normalized[1]);
        if (asDec >= 1 && asDec <= 5) return asDec.toFixed(1);
    }

    const val = parseFloat(normalized);
    return (!isNaN(val) && val >= 1 && val <= 5) ? val.toFixed(1) : null;
}

function populateVoiceModal() {
    ui.voiceStudentList.innerHTML = '';
    ui.voiceGradeList.innerHTML = '';
    const c = ui.voiceCourseSelector.value;
    const sts = allStudentsData[c] || [];

    sts.forEach(s => {
        const d = document.createElement('div');
        d.textContent = s;
        d.dataset.student = s;
        d.addEventListener('click', () => {
            ui.voiceStudentList.querySelector('.selected')?.classList.remove('selected');
            d.classList.add('selected');
        });
        ui.voiceStudentList.appendChild(d);
    });
    if (ui.voiceStudentList.firstChild) ui.voiceStudentList.firstChild.classList.add('selected');

    const gs = appSettings.gradeStructure;
    const fields = [];
    ['Cognitivo C', 'Procedimental P', 'Actitudinal A'].forEach((l, ix) => {
        const ct = ix === 0 ? gs.cognitive : ix === 1 ? gs.procedural : gs.attitudinal;
        for (let i = 1; i <= ct; i++) {
            fields.push({
                k: l.split(' ')[0].toLowerCase() + l.split(' ')[1] + i,
                l: `${l.split(' ')[1]}${i}`
            });
        }
    });

    fields.forEach(f => {
        const d = document.createElement('div');
        d.textContent = f.l;
        d.dataset.field = f.k;
        d.addEventListener('click', () => {
            ui.voiceGradeList.querySelector('.selected')?.classList.remove('selected');
            d.classList.add('selected');
        });
        ui.voiceGradeList.appendChild(d);
    });
    if (ui.voiceGradeList.firstChild) ui.voiceGradeList.firstChild.classList.add('selected');
}

function setupSpeechRecognition() {
    if (!(window.SpeechRecognition || window.webkitSpeechRecognition)) {
        return ui.voiceInputBtn.style.display = 'none';
    }

    recognition = new (window.SpeechRecognition || window.webkitSpeechRecognition)();
    recognition.lang = 'es-CO';
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onstart = () => {
        ui.voiceStatus.className = 'fas fa-stop listening';
        ui.voiceTranscript.textContent = 'Escuchando...';
    };

    recognition.onend = () => {
        if (isRecognitionSessionActive) {
            recognition.start();
        } else {
            ui.voiceStatus.className = 'fas fa-microphone-alt';
            ui.voiceTranscript.textContent = 'Presiona iniciar';
        }
    };

    recognition.onerror = (e) => {
        if (e.error !== 'no-speech') ui.voiceTranscript.textContent = `Error: ${e.error}`;
    };

    recognition.onresult = (e) => {
        let text = '';
        for (let i = e.resultIndex; i < e.results.length; ++i) {
            if (e.results[i].isFinal) text += e.results[i][0].transcript;
        }
        if (!text) return;
        ui.voiceTranscript.textContent = `"${text}"`;

        const g = parseVoiceGrade(text);
        if (!g) return showMessage("Nota no reconocida.", "error");

        const selCheck = Array.from(document.querySelectorAll('.student-checkbox:checked')).map(cb => cb.value);
        if (selCheck.length) {
            const fEl = ui.voiceGradeList.querySelector('.selected');
            if (fEl) {
                selCheck.forEach(s => updateGrade(s, fEl.dataset.field, g, null));
                renderTable();
                showMessage(`Nota ${g} aplicada a ${selCheck.length} estudiantes.`, "success");
            }
        } else {
            const sEl = ui.voiceStudentList.querySelector('.selected');
            const fEl = ui.voiceGradeList.querySelector('.selected');
            if (sEl && fEl && updateGrade(sEl.dataset.student, fEl.dataset.field, g, null)) {
                const sel = (el, lst) => {
                    lst.querySelector('.selected')?.classList.remove('selected');
                    el.classList.add('selected');
                    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
                };
                if (voiceGradingMode === 'student') {
                    if (fEl.nextElementSibling) {
                        sel(fEl.nextElementSibling, ui.voiceGradeList);
                    } else if (sEl.nextElementSibling) {
                        sel(sEl.nextElementSibling, ui.voiceStudentList);
                        sel(ui.voiceGradeList.firstElementChild, ui.voiceGradeList);
                    } else {
                        isRecognitionSessionActive = false;
                    }
                } else {
                    if (sEl.nextElementSibling) {
                        sel(sEl.nextElementSibling, ui.voiceStudentList);
                    } else if (fEl.nextElementSibling) {
                        sel(fEl.nextElementSibling, ui.voiceGradeList);
                        sel(ui.voiceStudentList.firstElementChild, ui.voiceStudentList);
                    } else {
                        isRecognitionSessionActive = false;
                    }
                }
                if (!isRecognitionSessionActive) recognition.stop();
            }
        }
    };
}
