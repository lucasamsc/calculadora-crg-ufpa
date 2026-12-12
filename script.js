// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Lucas Samuel Santiago Camelo (@lucasamsc)

document.addEventListener('DOMContentLoaded', () => {
    // Conceitos e seus valores exatos em nota segundo IN 02/2008 UFPA
    // *_RF = Reprovado por Faltas com conceito obtido (entra no CRG, mas NÃO integraliza CH)
    const CONCEPT_VALUES = {
        'EXC': 10.0,
        'EXC_RF': 10.0,
        'BOM': 7.5,
        'BOM_RF': 7.5,
        'REG': 5.0,
        'REG_RF': 5.0,
        'INS': 2.5,
        'SF': 0.0 // Sem avaliação/frequência entra como 0
    };

    // Conceitos que integralizam carga horária (aprovado ou dispensado)
    const COMPLETED_CONCEPTS = ['EXC', 'BOM', 'REG', 'DISP'];

    // Tipos de componentes que NÃO entram no cálculo de CRG/CRPL
    const NON_CRG_TYPES = ['EXT', 'COMP', 'OPT_ATIV'];

    // Estado da aplicação
    let subjects = [];
    const collapsedPeriods = new Set();
    let courseConfig = {
        obrigCH: 0,
        optCH: 0
    };

    // Elementos DOM - Navegação em Abas
    const tabBtnCalc = document.getElementById('tab-btn-calc');
    const tabBtnGuide = document.getElementById('tab-btn-guide');
    const viewCalc = document.getElementById('view-calc');
    const viewGuide = document.getElementById('view-guide');
    const gotoGuideBtn = document.getElementById('goto-guide-btn');
    const emptyGuideBtn = document.getElementById('empty-guide-btn');
    const backToCalcBtn = document.getElementById('back-to-calc-btn');

    // Elementos DOM - CRG, Raio-X e Lista
    const subjectsList = document.getElementById('subjects-list');
    const emptyState = document.getElementById('empty-state');
    const crgValueDisplay = document.getElementById('crg-value');
    const crgDisplayContainer = document.querySelector('.crg-display');
    const crgTierBadge = document.getElementById('crg-tier-badge');
    const xrayPoints = document.getElementById('xray-points');
    const xrayCh = document.getElementById('xray-ch');
    const xrayFormula = document.getElementById('xray-formula');
    const toggleAllPeriodsBtn = document.getElementById('toggle-all-periods');
    const btnAdd = document.getElementById('add-btn');
    const btnAddBottom = document.getElementById('add-btn-bottom');
    const btnClear = document.getElementById('clear-all');
    const pdfUpload = document.getElementById('pdf-upload');
    const importPdfBtn = document.getElementById('import-pdf-btn');
    const jsonUpload = document.getElementById('json-upload');
    const importBtn = document.getElementById('import-btn');
    const rowTemplate = document.getElementById('row-template');

    // Elementos DOM - Integralização
    const inputCourseObrig = document.getElementById('course-obrig-ch');
    const inputCourseOpt = document.getElementById('course-opt-ch');
    const courseTotalChDisplay = document.getElementById('course-total-ch');
    const integCurrentPct = document.getElementById('integ-current-pct');
    const integFuturePct = document.getElementById('integ-future-pct');
    const progressCurrentBar = document.getElementById('progress-current-bar');
    const progressFutureBar = document.getElementById('progress-future-bar');
    const obrigCurrentText = document.getElementById('obrig-current-text');
    const obrigFutureBadge = document.getElementById('obrig-future-badge');
    const optCurrentText = document.getElementById('opt-current-text');
    const optFutureBadge = document.getElementById('opt-future-badge');
    const optExcessBadge = document.getElementById('opt-excess-badge');
    const eletBadge = document.getElementById('elet-badge');

    // Helpers de detecção de Extensão e Atividades Complementares
    function normalizeText(text) {
        return String(text || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toUpperCase()
            .trim();
    }

    // Períodos intensivos ímpares (YYYY.1 e YYYY.3) contabilizam oficialmente no CRPL do período seguinte (.2 e .4)
    function normalizeOfficialPeriod(periodo) {
        const p = String(periodo || '').trim();
        const match = p.match(/^(\d{4})\.([13])$/);
        if (match) {
            const nextSem = match[2] === '1' ? '2' : '4';
            return `${match[1]}.${nextSem}`;
        }
        return p;
    }

    function detectActivityType(name) {
        const n = normalizeText(name);
        if (n.includes('EXTENSAO')) return 'EXT';
        if (n.includes('ATIVIDADES COMPLEMENTARES') || n.includes('ATIVIDADE COMPLEMENTAR')) return 'COMP';
        return null;
    }

    function parseSubjectType(rawValue, name = '', optativaFlag = false) {
        const rawType = normalizeText(rawValue);
        if (rawType === 'OPT_ATIV' || rawType.includes('OPTATIVA_SEM_CRG')) return 'OPT_ATIV';
        if (rawType.includes('EXT')) return 'EXT';
        if (rawType.includes('COMP')) return 'COMP';
        if (rawType.includes('ELET')) return 'ELET';
        if (rawType.includes('OPT') || optativaFlag === true) return 'OPT';
        const detected = detectActivityType(name);
        if (detected) return detected;
        return 'OBRIG';
    }

    function isExcludedFromCRG(sub) {
        return NON_CRG_TYPES.includes(sub.type);
    }

    // Inicialização
    init();

    function init() {
        loadData();
        syncConfigInputs();
        renderList();
        
        // Event Listeners - Navegação entre Abas
        if (tabBtnCalc) tabBtnCalc.addEventListener('click', () => switchTab('calc'));
        if (tabBtnGuide) tabBtnGuide.addEventListener('click', () => switchTab('guide'));
        if (gotoGuideBtn) gotoGuideBtn.addEventListener('click', () => switchTab('guide', true));
        if (emptyGuideBtn) emptyGuideBtn.addEventListener('click', () => switchTab('guide', true));
        if (backToCalcBtn) backToCalcBtn.addEventListener('click', () => switchTab('calc', true));

        // Event Listeners - Disciplinas
        btnAdd.addEventListener('click', addNewSubject);
        if (btnAddBottom) btnAddBottom.addEventListener('click', addNewSubject);
        btnClear.addEventListener('click', clearAll);
        if (toggleAllPeriodsBtn) toggleAllPeriodsBtn.addEventListener('click', handleToggleAllPeriods);
        if (importPdfBtn && pdfUpload) {
            importPdfBtn.addEventListener('click', () => pdfUpload.click());
            pdfUpload.addEventListener('change', handlePdfUpload);
        }
        if (importBtn && jsonUpload) {
            importBtn.addEventListener('click', () => jsonUpload.click());
            jsonUpload.addEventListener('change', handleFileUpload);
        }

        // Event Listeners - Configuração do Curso
        inputCourseObrig.addEventListener('input', (e) => {
            courseConfig.obrigCH = Math.max(0, parseInt(e.target.value) || 0);
            saveConfig();
            updateIntegralizacaoDisplay();
        });

        inputCourseOpt.addEventListener('input', (e) => {
            courseConfig.optCH = Math.max(0, parseInt(e.target.value) || 0);
            saveConfig();
            updateIntegralizacaoDisplay();
        });
    }

    function loadData() {
        const savedData = localStorage.getItem('ufpa-crg-data');
        if (savedData) {
            try {
                const parsed = JSON.parse(savedData);
                subjects = parsed.map(sub => {
                    const type = parseSubjectType(
                        sub.tipo_disciplina || sub.type || sub.tipo || sub.natureza || '',
                        sub.name,
                        sub.optativa === true
                    );
                    return {
                        ...sub,
                        periodo: normalizeOfficialPeriod(sub.periodo),
                        type,
                        concept: sub.concept === 'NC' ? 'TRANC' : (sub.concept || 'BOM')
                    };
                });
            } catch (e) {
                console.error("Erro ao ler dados salvos:", e);
                subjects = [];
            }
        }

        const savedConfig = localStorage.getItem('ufpa-crg-config');
        if (savedConfig) {
            try {
                const parsedConfig = JSON.parse(savedConfig);
                courseConfig.obrigCH = parseInt(parsedConfig.obrigCH) || 0;
                courseConfig.optCH = parseInt(parsedConfig.optCH) || 0;
            } catch (e) {
                console.error("Erro ao ler configuração do curso:", e);
            }
        }
    }

    function saveData() {
        localStorage.setItem('ufpa-crg-data', JSON.stringify(subjects));
    }

    function saveConfig() {
        localStorage.setItem('ufpa-crg-config', JSON.stringify(courseConfig));
    }

    function syncConfigInputs() {
        inputCourseObrig.value = courseConfig.obrigCH > 0 ? courseConfig.obrigCH : '';
        inputCourseOpt.value = courseConfig.optCH > 0 ? courseConfig.optCH : '';
    }

    function switchTab(targetTab, scrollTop = false) {
        const isGuide = targetTab === 'guide';
        if (tabBtnCalc) {
            tabBtnCalc.classList.toggle('active', !isGuide);
            tabBtnCalc.setAttribute('aria-selected', String(!isGuide));
        }
        if (tabBtnGuide) {
            tabBtnGuide.classList.toggle('active', isGuide);
            tabBtnGuide.setAttribute('aria-selected', String(isGuide));
        }
        if (viewCalc) viewCalc.classList.toggle('active', !isGuide);
        if (viewGuide) viewGuide.classList.toggle('active', isGuide);

        if (scrollTop) {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    }

    function getCurrentPeriodKeys() {
        const keys = new Set();
        subjects.forEach(sub => keys.add(normalizeOfficialPeriod(sub.periodo)));
        return Array.from(keys);
    }

    function syncToggleAllPeriodsButton() {
        if (!toggleAllPeriodsBtn) return;
        const keys = getCurrentPeriodKeys();
        if (keys.length === 0) {
            toggleAllPeriodsBtn.style.display = 'none';
            return;
        }
        toggleAllPeriodsBtn.style.display = 'inline-flex';
        const allCollapsed = keys.every(k => collapsedPeriods.has(k));
        toggleAllPeriodsBtn.textContent = allCollapsed ? 'Expandir Períodos' : 'Recolher Períodos';
    }

    function handleToggleAllPeriods() {
        const keys = getCurrentPeriodKeys();
        if (keys.length === 0) return;
        const allCollapsed = keys.every(k => collapsedPeriods.has(k));

        if (allCollapsed) {
            collapsedPeriods.clear();
        } else {
            keys.forEach(k => collapsedPeriods.add(k));
        }

        const groupEls = subjectsList.querySelectorAll('.period-group');
        groupEls.forEach(groupEl => {
            groupEl.classList.toggle('collapsed', !allCollapsed);
            const div = groupEl.querySelector('.period-divider');
            if (div) div.setAttribute('aria-expanded', String(allCollapsed));
        });

        syncToggleAllPeriodsButton();
    }

    function calculateCRStats(subjectsArray) {
        let totalWeightedGrades = 0;
        let totalCH = 0;
        let validCount = 0;

        subjectsArray.forEach(sub => {
            const ch = parseInt(sub.ch) || 0;
            const concept = sub.concept;

            // Ignora atividades complementares, de extensão, cursando, dispensas e trancamentos
            if (ch > 0 && !isExcludedFromCRG(sub) && CONCEPT_VALUES[concept] !== undefined) {
                const grade = CONCEPT_VALUES[concept];
                totalWeightedGrades += (grade * ch);
                totalCH += ch;
                validCount += 1;
            }
        });

        return {
            cr: totalCH === 0 ? null : (totalWeightedGrades / totalCH),
            totalPoints: totalWeightedGrades,
            totalCH: totalCH,
            validCount: validCount
        };
    }

    function calculateCRPL(subjectsArray) {
        return calculateCRStats(subjectsArray).cr;
    }

    function updateCRGDisplay() {
        const stats = calculateCRStats(subjects);
        const crg = stats.cr === null ? 10.0 : stats.cr;
        crgValueDisplay.textContent = crg.toFixed(4);

        crgDisplayContainer.className = 'crg-display';
        if (crgTierBadge) {
            crgTierBadge.className = 'crg-tier-badge';
        }

        if (stats.cr === null) {
            crgDisplayContainer.style.borderColor = 'var(--primary)';
            crgDisplayContainer.style.boxShadow = '0 0 28px var(--primary-glow), inset 0 0 18px rgba(59, 130, 246, 0.2)';
            if (crgTierBadge) crgTierBadge.textContent = 'Sem avaliações';
        } else if (crg >= 9.0) {
            crgDisplayContainer.style.borderColor = 'var(--exc-color)';
            crgDisplayContainer.style.boxShadow = '0 0 28px rgba(16, 185, 129, 0.4), inset 0 0 18px rgba(16, 185, 129, 0.2)';
            if (crgTierBadge) {
                crgTierBadge.classList.add('tier-exc');
                crgTierBadge.textContent = 'Faixa Excelente (≥ 9,0)';
            }
        } else if (crg >= 7.0) {
            crgDisplayContainer.style.borderColor = 'var(--bom-color)';
            crgDisplayContainer.style.boxShadow = '0 0 28px rgba(59, 130, 246, 0.4), inset 0 0 18px rgba(59, 130, 246, 0.2)';
            if (crgTierBadge) {
                crgTierBadge.classList.add('tier-bom');
                crgTierBadge.textContent = 'Faixa Bom (7,0 – 8,9)';
            }
        } else if (crg >= 5.0) {
            crgDisplayContainer.style.borderColor = 'var(--reg-color)';
            crgDisplayContainer.style.boxShadow = '0 0 28px rgba(245, 158, 11, 0.4), inset 0 0 18px rgba(245, 158, 11, 0.2)';
            if (crgTierBadge) {
                crgTierBadge.classList.add('tier-reg');
                crgTierBadge.textContent = 'Faixa Regular (5,0 – 6,9)';
            }
        } else {
            crgDisplayContainer.style.borderColor = 'var(--ins-color)';
            crgDisplayContainer.style.boxShadow = '0 0 28px rgba(239, 68, 68, 0.4), inset 0 0 18px rgba(239, 68, 68, 0.2)';
            if (crgTierBadge) {
                crgTierBadge.classList.add('tier-ins');
                crgTierBadge.textContent = 'Abaixo de Regular (< 5,0)';
            }
        }

        // Atualiza o Raio-X da conta ao vivo
        const fmtPts = stats.totalPoints.toLocaleString('pt-BR', {
            minimumFractionDigits: 1,
            maximumFractionDigits: 1
        });
        const fmtCH = stats.totalCH.toLocaleString('pt-BR');

        if (xrayPoints) xrayPoints.textContent = `${fmtPts} pts`;
        if (xrayCh) {
            xrayCh.innerHTML = `${fmtCH}h <small id="xray-count">(${stats.validCount} disc.)</small>`;
        }
        if (xrayFormula) {
            if (stats.validCount > 0) {
                xrayFormula.textContent = `Conta: ${fmtPts} ÷ ${fmtCH}h = ${crg.toFixed(4)}`;
            } else {
                xrayFormula.textContent = 'Importe seu PDF do SIGAA ou adicione disciplinas para ver a divisão exata.';
            }
        }
    }

    function updateIntegralizacaoDisplay() {
        const reqObrig = courseConfig.obrigCH || 0;
        const reqOpt = courseConfig.optCH || 0;
        const reqTotal = reqObrig + reqOpt;

        courseTotalChDisplay.textContent = `${reqTotal}h`;

        let doneObrig = 0;
        let doneOpt = 0;
        let doneElet = 0;
        let futureObrig = 0;
        let futureOpt = 0;
        let futureElet = 0;

        const completedCodes = new Set();

        const getIntegCH = (sub) => {
            if (sub.chIntegralizacao !== undefined && sub.chIntegralizacao !== null && sub.chIntegralizacao !== '') {
                const eqCh = parseInt(sub.chIntegralizacao);
                if (Number.isFinite(eqCh) && eqCh >= 0) return eqCh;
            }
            return parseInt(sub.ch) || 0;
        };

        // 1ª passagem: componentes concluídos (evitando duplicidade pelo código da disciplina)
        subjects.forEach(sub => {
            const ch = getIntegCH(sub);
            if (ch <= 0 || !COMPLETED_CONCEPTS.includes(sub.concept)) return;

            const code = normalizeText(sub.codigo || '');
            if (code && completedCodes.has(code)) return;
            if (code) completedCodes.add(code);

            // Componentes Eletivos (#) entram no CRG, mas NÃO somam na integralização do currículo no SIGAA
            if (sub.type === 'ELET') {
                doneElet += ch;
                return;
            }

            const isOpt = sub.type === 'OPT' || sub.type === 'OPT_ATIV';
            if (isOpt) doneOpt += ch;
            else doneObrig += ch;
        });

        // 2ª passagem: componentes matriculados / futuros ainda não integralizados
        subjects.forEach(sub => {
            const ch = getIntegCH(sub);
            if (ch <= 0 || sub.concept !== 'CURSANDO') return;

            const code = normalizeText(sub.codigo || '');
            if (code && completedCodes.has(code)) return;

            if (sub.type === 'ELET') {
                futureElet += ch;
                return;
            }

            const isOpt = sub.type === 'OPT' || sub.type === 'OPT_ATIV';
            if (isOpt) futureOpt += ch;
            else futureObrig += ch;
        });

        // A integralização limita optativas ao teto exigido pelo curso (excedente não abate obrigatórias)
        const effDoneObrig = reqObrig > 0 ? Math.min(doneObrig, reqObrig) : 0;
        const effDoneOpt = reqOpt > 0 ? Math.min(doneOpt, reqOpt) : 0;

        const totalObrigProj = doneObrig + futureObrig;
        const totalOptProj = doneOpt + futureOpt;

        const effFutureObrig = reqObrig > 0 ? Math.min(totalObrigProj, reqObrig) : 0;
        const effFutureOpt = reqOpt > 0 ? Math.min(totalOptProj, reqOpt) : 0;

        const pctCurrent = reqTotal > 0 ? ((effDoneObrig + effDoneOpt) / reqTotal) * 100 : 0;
        const pctFuture = reqTotal > 0 ? ((effFutureObrig + effFutureOpt) / reqTotal) * 100 : 0;

        integCurrentPct.textContent = `${pctCurrent.toFixed(1)}%`;
        integFuturePct.textContent = `${pctFuture.toFixed(1)}%`;

        progressCurrentBar.style.width = `${Math.min(100, pctCurrent)}%`;
        progressFutureBar.style.width = `${Math.min(100, pctFuture)}%`;

        // Detalhes de Obrigatórias
        obrigCurrentText.textContent = `${doneObrig}h / ${reqObrig}h`;
        if (futureObrig > 0) {
            obrigFutureBadge.textContent = `+${futureObrig}h futuras`;
            obrigFutureBadge.style.display = 'inline-block';
        } else {
            obrigFutureBadge.style.display = 'none';
        }

        // Detalhes de Optativas e Excedente
        optCurrentText.textContent = `${doneOpt}h / ${reqOpt}h`;
        if (futureOpt > 0) {
            optFutureBadge.textContent = `+${futureOpt}h futuras`;
            optFutureBadge.style.display = 'inline-block';
        } else {
            optFutureBadge.style.display = 'none';
        }

        const optExcess = reqOpt > 0 ? Math.max(0, totalOptProj - reqOpt) : totalOptProj;
        if (optExcess > 0) {
            optExcessBadge.textContent = `+${optExcess}h extras`;
            optExcessBadge.title = 'Carga horária optativa acima do mínimo exigido pelo curso (não substitui obrigatórias)';
            optExcessBadge.style.display = 'inline-block';
        } else {
            optExcessBadge.style.display = 'none';
        }

        if (eletBadge) {
            const totalElet = doneElet + futureElet;
            if (totalElet > 0) {
                eletBadge.textContent = `${totalElet}h eletivas (s/ integraliz.)`;
                eletBadge.title = 'Componentes eletivos (#) entram no CRG, mas não somam créditos na integralização do currículo';
                eletBadge.style.display = 'inline-block';
            } else {
                eletBadge.style.display = 'none';
            }
        }
    }

    function updateMetrics() {
        updateCRGDisplay();
        updateIntegralizacaoDisplay();
    }

    function renderList() {
        subjectsList.innerHTML = '';

        if (subjects.length === 0) {
            emptyState.classList.add('visible');
            subjectsList.style.display = 'none';
            if (btnAddBottom) btnAddBottom.style.display = 'none';
        } else {
            emptyState.classList.remove('visible');
            subjectsList.style.display = 'flex';
            if (btnAddBottom) btnAddBottom.style.display = 'flex';

            const groups = {};
            subjects.forEach((sub, index) => {
                const p = normalizeOfficialPeriod(sub.periodo);
                if (!groups[p]) groups[p] = [];
                groups[p].push({ sub, index });
            });

            const sortedPeriods = Object.keys(groups).sort((a, b) => {
                if (a === '') return 1;
                if (b === '') return -1;
                return a.localeCompare(b, undefined, { numeric: true });
            });

            sortedPeriods.forEach(p => {
                const periodSubjects = groups[p].map(item => item.sub);
                const periodCRVal = calculateCRPL(periodSubjects);
                const periodCRText = periodCRVal === null ? '--' : periodCRVal.toFixed(2);
                const periodTitle = p === '' ? 'Sem Período' : p;
                const isCollapsed = collapsedPeriods.has(p);
                const countLabel = periodSubjects.length === 1 ? '1 disc.' : `${periodSubjects.length} disc.`;

                const groupEl = document.createElement('div');
                groupEl.className = `period-group${isCollapsed ? ' collapsed' : ''}`;

                const divider = document.createElement('div');
                divider.className = 'period-divider';
                divider.setAttribute('role', 'button');
                divider.setAttribute('tabindex', '0');
                divider.setAttribute('aria-expanded', String(!isCollapsed));
                divider.innerHTML = `
                    <div class="period-title">
                        <svg class="period-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                        <span>Período: ${periodTitle}</span>
                        <span class="period-count">${countLabel}</span>
                    </div>
                    <div class="period-cr">CRPL: <span>${periodCRText}</span></div>
                `;
                
                const crSpan = divider.querySelector('.period-cr span');
                if (periodCRVal !== null) {
                    if (periodCRVal >= 9.0) crSpan.style.backgroundColor = 'rgba(16, 185, 129, 0.2)';
                    else if (periodCRVal >= 7.0) crSpan.style.backgroundColor = 'rgba(59, 130, 246, 0.2)';
                    else if (periodCRVal >= 5.0) crSpan.style.backgroundColor = 'rgba(245, 158, 11, 0.2)';
                    else crSpan.style.backgroundColor = 'rgba(239, 68, 68, 0.2)';
                }

                const togglePeriod = () => {
                    const nowCollapsed = groupEl.classList.toggle('collapsed');
                    divider.setAttribute('aria-expanded', String(!nowCollapsed));
                    if (nowCollapsed) collapsedPeriods.add(p);
                    else collapsedPeriods.delete(p);
                    syncToggleAllPeriodsButton();
                };

                divider.addEventListener('click', togglePeriod);
                divider.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        togglePeriod();
                    }
                });

                const contentEl = document.createElement('div');
                contentEl.className = 'period-content';
                const rowsContainer = document.createElement('div');
                rowsContainer.className = 'period-rows';

                groups[p].forEach(item => {
                    const row = createRowElement(item.sub, item.index);
                    rowsContainer.appendChild(row);
                });

                contentEl.appendChild(rowsContainer);
                groupEl.appendChild(divider);
                groupEl.appendChild(contentEl);
                subjectsList.appendChild(groupEl);
            });
        }
        
        syncToggleAllPeriodsButton();
        updateMetrics();
    }

    function createRowElement(subject, index) {
        const rowFrag = rowTemplate.content.cloneNode(true);
        const row = rowFrag.querySelector('.subject-row');
        
        const inputPeriod = row.querySelector('.input-period');
        const inputName = row.querySelector('.input-name');
        const inputType = row.querySelector('.input-type');
        const inputCh = row.querySelector('.input-ch');
        const inputFreq = row.querySelector('.input-freq');
        const hoursAttended = row.querySelector('.hours-attended');
        const inputConcept = row.querySelector('.input-concept');
        const btnDelete = row.querySelector('.btn-delete');

        // Setup values
        if (inputPeriod) inputPeriod.value = subject.periodo || '';
        inputName.value = subject.name || '';
        if (inputType) inputType.value = subject.type || 'OBRIG';
        inputCh.value = subject.ch || '';
        if (subject.chIntegralizacao !== undefined && subject.chIntegralizacao !== subject.ch) {
            inputCh.title = `CH cursada (CRG): ${subject.ch}h | Equivalência na integralização: ${subject.chIntegralizacao}h`;
        } else {
            inputCh.removeAttribute('title');
        }
        inputFreq.value = subject.freq !== undefined ? subject.freq : 100;
        inputConcept.value = subject.concept || 'BOM';

        const updateHours = () => {
            const ch = parseInt(inputCh.value) || 0;
            const freq = parseInt(inputFreq.value) || 0;
            hoursAttended.textContent = `${Math.round((ch * freq) / 100)}h`;
        };
        updateHours();

        updateSelectClass(inputConcept);
        if (inputType) updateTypeSelectClass(inputType);

        // Event Listeners
        if (inputPeriod) {
            inputPeriod.addEventListener('change', (e) => {
                subjects[index].periodo = normalizeOfficialPeriod(e.target.value);
                saveData();
                renderList();
            });
        }

        inputName.addEventListener('input', (e) => {
            subjects[index].name = e.target.value;
            const detected = detectActivityType(e.target.value);
            if (detected && subjects[index].type === 'OBRIG') {
                subjects[index].type = detected;
                if (inputType) {
                    inputType.value = detected;
                    updateTypeSelectClass(inputType);
                }
                updateMetrics();
            }
            saveData();
        });

        if (inputType) {
            inputType.addEventListener('change', (e) => {
                subjects[index].type = e.target.value;
                updateTypeSelectClass(e.target);
                saveData();
                renderList(); // Atualiza CRPL do período, CRG e integralização
            });
        }

        inputCh.addEventListener('input', (e) => {
            subjects[index].ch = parseInt(e.target.value) || '';
            delete subjects[index].chIntegralizacao;
            inputCh.removeAttribute('title');
            updateHours();
            saveData();
            updateMetrics();
        });

        inputFreq.addEventListener('input', (e) => {
            let val = parseInt(e.target.value) || 0;
            if (val > 100) val = 100;
            if (val < 0) val = 0;
            subjects[index].freq = val;
            updateHours();
            saveData();
        });

        inputConcept.addEventListener('change', (e) => {
            subjects[index].concept = e.target.value;
            updateSelectClass(e.target);
            saveData();
            renderList();
        });

        btnDelete.addEventListener('click', () => {
            row.style.animation = 'slideIn 0.3s ease-out reverse forwards';
            setTimeout(() => {
                subjects.splice(index, 1);
                saveData();
                renderList();
            }, 300);
        });

        return row;
    }

    function updateSelectClass(selectElement) {
        selectElement.classList.remove(
            'concept-exc', 'concept-bom', 'concept-reg', 'concept-ins',
            'concept-reg_rf', 'concept-bom_rf', 'concept-exc_rf',
            'concept-sf', 'concept-nc', 'concept-cursando', 'concept-disp', 'concept-tranc'
        );
        selectElement.classList.add(`concept-${selectElement.value.toLowerCase()}`);
    }

    function updateTypeSelectClass(selectElement) {
        selectElement.classList.remove('type-obrig', 'type-opt', 'type-elet', 'type-ext', 'type-comp', 'type-opt_ativ');
        selectElement.classList.add(`type-${selectElement.value.toLowerCase()}`);
    }

    function addNewSubject() {
        collapsedPeriods.delete('');
        subjects.push({
            id: Date.now().toString(),
            periodo: '',
            name: '',
            type: 'OBRIG',
            ch: '',
            freq: 100,
            concept: 'BOM'
        });
        
        saveData();
        renderList();
        
        setTimeout(() => {
            const rows = subjectsList.querySelectorAll('.subject-row');
            if (rows.length > 0) {
                const lastRow = rows[rows.length - 1];
                lastRow.querySelector('.input-ch').focus();
            }
        }, 10);
    }

    function clearAll() {
        if (subjects.length > 0 && confirm('Tem certeza que deseja apagar todas as disciplinas?')) {
            subjects = [];
            collapsedPeriods.clear();
            saveData();
            renderList();
        }
    }

    function mapRawItemToSubject(item) {
        const name = item.disciplina || item.nome || item.name || '';

        let ch = '';
        if (item.carga_horaria !== undefined && item.carga_horaria !== null) ch = item.carga_horaria;
        else if (item.ch !== undefined && item.ch !== null) ch = item.ch;
        else if (item.workload !== undefined && item.workload !== null) ch = item.workload;

        const periodo = normalizeOfficialPeriod(item.ano_periodo || item.periodo || item.semestre || '');

        // Detecta tipo (Obrigatória, Optativa, Eletiva, Extensão ou Complementar)
        const type = parseSubjectType(
            item.tipo_disciplina || item.tipo || item.natureza || item.type || '',
            name,
            item.optativa === true
        );

        // Detecta conceito / status
        let concept = 'BOM';
        const nota = item.conceito || item.nota || item.concept || item.grade || item.situacao || '';
        const situacaoNorm = normalizeText(item.situacao || '');
        const isReprovado = item.reprovado_falta === true || situacaoNorm.includes('REPROVAD');

        if (typeof nota === 'string') {
            const n = nota.toUpperCase().trim();
            if (['EXC', 'EXC_RF', 'BOM', 'BOM_RF', 'REG', 'REG_RF', 'INS', 'SF', 'CURSANDO', 'DISP', 'TRANC'].includes(n)) {
                concept = n;
            } else if (n === 'EXCELENTE' || n === 'E') concept = 'EXC';
            else if (n === 'REGULAR' || n === 'R') concept = 'REG';
            else if (n === 'INSUFICIENTE' || n === 'I') concept = 'INS';
            else if (n.includes('SEM') || n === 'S') concept = 'SF';
            else if (n.includes('MATRICUL') || n.includes('CURS') || n.includes('FUTUR')) concept = 'CURSANDO';
            else if (n.includes('DISPENSA') || n.includes('APROVEITAMENTO') || n === 'CUMPRIU') concept = 'DISP';
            else if (n.includes('TRANCAMENTO') || n === 'NC') concept = 'TRANC';
        }

        if (isReprovado && ['EXC', 'BOM', 'REG'].includes(concept)) {
            concept = `${concept}_RF`;
        }

        // Frequência padrão 100% (o cálculo de CRG utiliza a CH total da disciplina)
        const rawFreq = item.freq ?? item.frequencia ?? item.frequence;
        const parsedFreq = rawFreq !== undefined && rawFreq !== null && rawFreq !== '' ? parseInt(rawFreq) : 100;
        const freq = Number.isFinite(parsedFreq) ? Math.min(100, Math.max(0, parsedFreq)) : 100;

        const rawChInteg = item.ch_integralizacao ?? item.chIntegralizacao;
        const parsedChInteg = rawChInteg !== undefined && rawChInteg !== null && rawChInteg !== ''
            ? parseInt(rawChInteg)
            : undefined;

        const mapped = {
            id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
            codigo: item.codigo || item.code || '',
            periodo: periodo,
            name: name,
            type: type,
            ch: ch,
            freq: freq,
            concept: concept
        };
        if (Number.isFinite(parsedChInteg)) {
            mapped.chIntegralizacao = parsedChInteg;
        }
        return mapped;
    }

    function applyImportedPayload(payload, { replaceExisting = false } = {}) {
        let items = null;
        let importedConfig = null;

        if (Array.isArray(payload)) {
            items = payload;
        } else if (payload && typeof payload === 'object' && Array.isArray(payload.disciplinas)) {
            items = payload.disciplinas;
            importedConfig = payload.curso_config || null;
        }

        if (!items) {
            throw new Error('Formato inválido: lista de disciplinas não encontrada.');
        }

        const newSubjects = items.map(mapRawItemToSubject);
        if (replaceExisting) {
            collapsedPeriods.clear();
        }
        subjects = replaceExisting ? newSubjects : [...subjects, ...newSubjects];
        saveData();

        if (importedConfig) {
            const obrigCH = parseInt(importedConfig.obrig_ch ?? importedConfig.obrigCH);
            const optCH = parseInt(importedConfig.opt_ch ?? importedConfig.optCH);
            if (Number.isFinite(obrigCH) && obrigCH > 0) {
                courseConfig.obrigCH = obrigCH;
            }
            if (Number.isFinite(optCH) && optCH >= 0 && (optCH > 0 || obrigCH > 0)) {
                courseConfig.optCH = optCH;
            }
            saveConfig();
            syncConfigInputs();
        }

        renderList();
    }

    async function handlePdfUpload(e) {
        const file = e.target.files[0];
        if (!file) return;

        if (window.location.protocol === 'file:') {
            alert(
                'Para importar PDF offline, inicie a calculadora pelo servidor local Python ' +
                '(clique duas vezes em "iniciar.bat" ou execute "python app.py").'
            );
            pdfUpload.value = '';
            return;
        }

        const btnLabel = importPdfBtn ? importPdfBtn.querySelector('span') : null;
        const originalText = btnLabel ? btnLabel.textContent : 'Importar PDF';
        if (importPdfBtn) importPdfBtn.disabled = true;
        if (btnLabel) btnLabel.textContent = 'Lendo PDF...';

        try {
            const response = await fetch('/api/parse-pdf', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/pdf'
                },
                body: file
            });

            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(data.error || 'Não foi possível ler o PDF enviado.');
            }

            applyImportedPayload(data, { replaceExisting: true });
        } catch (err) {
            alert(
                err.message ||
                'Erro ao conectar ao leitor local de PDF. Certifique-se de que "python app.py" (ou iniciar.bat) está em execução.'
            );
        } finally {
            if (importPdfBtn) importPdfBtn.disabled = false;
            if (btnLabel) btnLabel.textContent = originalText;
            pdfUpload.value = '';
        }
    }

    function handleFileUpload(e) {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = function(evt) {
            try {
                const data = JSON.parse(evt.target.result);
                if (Array.isArray(data) || (data && Array.isArray(data.disciplinas))) {
                    applyImportedPayload(data, { replaceExisting: false });
                } else {
                    alert('O arquivo JSON deve conter um array de disciplinas ([]) ou objeto com "disciplinas".');
                }
            } catch (err) {
                alert('Erro ao processar o arquivo JSON. Certifique-se de que é um formato válido.');
            }
            jsonUpload.value = '';
        };
        reader.readAsText(file);
    }
});