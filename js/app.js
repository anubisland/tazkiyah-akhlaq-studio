(() => {
  'use strict';

  const STORAGE_KEY = 'tazkiyah_akhlaq_state_v1';
  let appData = null;
  let activeView = 'overview';
  let activePillarFilter = 'all';
  let searchQuery = '';
  let selectedMirrorId = null;
  let activeScenarioIndex = 0;
  let deferredInstallPrompt = null;
  let currentLessonAudio = null;
  const PLAYBACK_RATES = [1, 1.25, 1.5, 0.85];
  let currentRateIndex = 0;

  const defaultState = {
    theme: 'light',
    font: 'normal',
    completedLessons: [],
    compassAnswers: {},
    dailyCheckins: {}, // { 'YYYY-MM-DD': ['chk-id', ...] }
    notes: [] // [{ id, date, tag, text }]
  };

  let userState = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(defaultState);
      return { ...structuredClone(defaultState), ...JSON.parse(raw) };
    } catch {
      return structuredClone(defaultState);
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(userState));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }

  function todayKey() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function formatArabicDate(dateObj = new Date()) {
    try {
      return new Intl.DateTimeFormat('ar-SA', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      }).format(dateObj);
    } catch {
      return todayKey();
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      el.hidden = true;
    }, 2600);
  }

  function applyPreferences() {
    document.documentElement.setAttribute('data-theme', userState.theme);
    document.documentElement.setAttribute('data-font', userState.font);
    const icon = document.getElementById('themeToggleIcon');
    if (icon) icon.textContent = userState.theme === 'dark' ? '☀️' : '🌙';
    const metaTheme = document.getElementById('metaThemeColor');
    if (metaTheme) metaTheme.setAttribute('content', userState.theme === 'dark' ? '#112C24' : '#245143');
  }

  function toggleTheme() {
    userState.theme = userState.theme === 'dark' ? 'light' : 'dark';
    saveState();
    applyPreferences();
    showToast(userState.theme === 'dark' ? 'تم تفعيل الوضع الليلي الهادئ' : 'تم تفعيل الوضع النهاري الهادئ');
  }

  function switchView(viewName, options = {}) {
    if (activeView === 'lesson' && viewName !== 'lesson') {
      stopLessonAudio();
    }
    activeView = viewName;
    document.querySelectorAll('.view-section').forEach((sec) => {
      const match = sec.id === `view-${viewName}`;
      sec.hidden = !match;
      sec.classList.toggle('active', match);
    });

    const navTarget = viewName === 'lesson' ? 'pillars' : viewName;
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === navTarget);
    });

    if (viewName === 'pillars' && options.pillarId) {
      activePillarFilter = options.pillarId;
      renderPillarFilters();
      renderLessonsGrid();
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ========================================================================
     Render Overview
     ======================================================================== */
  function renderOverview() {
    const totalLessons = appData.pillars.reduce((acc, p) => acc + p.lessons.length, 0);
    const completedCount = userState.completedLessons.length;
    const todayChecks = (userState.dailyCheckins[todayKey()] || []).length;

    const statsEl = document.getElementById('heroStats');
    statsEl.innerHTML = `
      <div class="stat-tile">
        <span class="stat-value">${appData.pillars.length}</span>
        <span class="stat-label">أركان علمية متكاملة</span>
      </div>
      <div class="stat-tile">
        <span class="stat-value">${completedCount} / ${totalLessons}</span>
        <span class="stat-label">دروس أتممت قراءتها</span>
      </div>
      <div class="stat-tile">
        <span class="stat-value">${appData.heartMirrorStates.length}</span>
        <span class="stat-label">حالات في مرآة القلب</span>
      </div>
      <div class="stat-tile">
        <span class="stat-value">${todayChecks} / ${appData.dailyCheckinPrompts.length}</span>
        <span class="stat-label">وقفات محاسبة اليوم</span>
      </div>
    `;

    const grid = document.getElementById('overviewPillarsGrid');
    grid.innerHTML = appData.pillars
      .map(
        (pillar) => `
      <button type="button" class="pillar-card card-${pillar.theme}" data-open-pillar="${pillar.id}">
        <div class="pillar-card-top">
          <span class="pillar-emoji" aria-hidden="true">${pillar.icon}</span>
          <span class="pillar-count">${pillar.lessons.length} دروس</span>
        </div>
        <h4>${escapeHtml(pillar.title)}</h4>
        <p>${escapeHtml(pillar.subtitle)}</p>
      </button>
    `
      )
      .join('');

    grid.querySelectorAll('[data-open-pillar]').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchView('pillars', { pillarId: btn.dataset.openPillar });
      });
    });
  }

  /* ========================================================================
     Render Four Pillars & Lessons
     ======================================================================== */
  function renderPillarFilters() {
    const container = document.getElementById('pillarFilterPills');
    const allPill = `<button type="button" class="filter-pill ${activePillarFilter === 'all' ? 'active' : ''}" data-filter="all">الكل (${appData.pillars.reduce((s, p) => s + p.lessons.length, 0)})</button>`;
    const pillarPills = appData.pillars
      .map(
        (p) => `
      <button type="button" class="filter-pill ${activePillarFilter === p.id ? 'active' : ''}" data-filter="${p.id}">
        ${p.icon} ${escapeHtml(p.title)}
      </button>
    `
      )
      .join('');
    container.innerHTML = allPill + pillarPills;

    container.querySelectorAll('.filter-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        activePillarFilter = btn.dataset.filter;
        renderPillarFilters();
        renderLessonsGrid();
      });
    });
  }

  function getFilteredLessons() {
    const q = searchQuery.trim().toLowerCase();
    const list = [];
    appData.pillars.forEach((pillar) => {
      if (activePillarFilter !== 'all' && pillar.id !== activePillarFilter) return;
      pillar.lessons.forEach((lesson) => {
        const hay = `${lesson.title} ${lesson.summary} ${pillar.title} ${lesson.keyPoints.join(' ')}`.toLowerCase();
        if (!q || hay.includes(q)) {
          list.push({ lesson, pillar });
        }
      });
    });
    return list;
  }

  function renderLessonsGrid() {
    const grid = document.getElementById('lessonsGrid');
    const items = getFilteredLessons();

    if (!items.length) {
      grid.innerHTML = `<div class="soft-panel card-sand"><p>لم يُعثر على درس مطابق للبحث الحالي. جرّب كلمة أخرى مثل «الإخلاص» أو «الجار» أو «الرفق».</p></div>`;
      return;
    }

    grid.innerHTML = items
      .map(({ lesson, pillar }) => {
        const isDone = userState.completedLessons.includes(lesson.id);
        return `
        <article class="lesson-card card-${lesson.theme}" data-lesson-id="${lesson.id}" tabindex="0" role="button">
          <div>
            <div class="lesson-meta">
              <span>${pillar.icon} ${escapeHtml(pillar.title)}</span>
              <span>${escapeHtml(lesson.level)} • ${escapeHtml(lesson.duration)}</span>
            </div>
            <h3>${escapeHtml(lesson.title)}</h3>
            <p>${escapeHtml(lesson.summary)}</p>
          </div>
          <div class="lesson-footer">
            <span>📚 ${escapeHtml(lesson.citations[0]?.book || 'مصدر معتمد')}</span>
            <span class="audio-badge">🎧 صوتي</span>
            <span class="${isDone ? 'done-tag' : ''}">${isDone ? '✓ مكتمل' : 'اقرأ واستمع ←'}</span>
          </div>
        </article>
      `;
      })
      .join('');

    grid.querySelectorAll('[data-lesson-id]').forEach((card) => {
      const open = () => openLessonModal(card.dataset.lessonId);
      card.addEventListener('click', open);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open();
        }
      });
    });
  }

  function findLessonById(lessonId) {
    for (const pillar of appData.pillars) {
      const lesson = pillar.lessons.find((l) => l.id === lessonId);
      if (lesson) return { lesson, pillar };
    }
    return null;
  }

  function formatAudioTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '00:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function stopLessonAudio() {
    if (currentLessonAudio) {
      currentLessonAudio.pause();
      currentLessonAudio.src = '';
      currentLessonAudio = null;
    }
  }

  function openLessonModal(lessonId) {
    const found = findLessonById(lessonId);
    if (!found) return;
    stopLessonAudio();
    const { lesson, pillar } = found;
    const isDone = userState.completedLessons.includes(lesson.id);
    const audioSrc = `./audio/${lesson.id}.mp3`;

    const body = document.getElementById('lessonDetailContainer');
    body.innerHTML = `
      <article class="lesson-detail-card">
        <div class="lesson-detail-topbar">
          <button type="button" class="btn btn-outline btn-sm" id="backToPillarsBtn">→ العودة إلى الدروس</button>
          <span class="hero-kicker" style="margin:0; background: var(--sage-bg); color: var(--sage-accent); border-color: var(--sage-border);">${pillar.icon} ${escapeHtml(pillar.title)}</span>
        </div>
        <h2 id="lessonModalTitle" style="font-family: var(--font-serif); margin: 0.4rem 0 0.5rem;">${escapeHtml(lesson.title)}</h2>
        <p class="muted-text">${escapeHtml(lesson.summary)}</p>

      <div class="lesson-audio-player" aria-label="مشغل الصوت للدرس">
        <div class="audio-player-head">
          <span class="audio-player-title">🎧 استمع للدرس (بصوت شاكر وتلاوة الشيخ الحصري)</span>
          <button type="button" class="audio-speed-btn" id="audioSpeedBtn" title="سرعة القراءة">${PLAYBACK_RATES[currentRateIndex]}x</button>
        </div>
        <div class="audio-controls-row">
          <button type="button" class="audio-play-btn" id="audioPlayBtn">▶ تشغيل</button>
          <button type="button" class="audio-skip-btn" id="audioBackBtn" title="رجوع 10 ثوانٍ">↺ 10ث</button>
          <button type="button" class="audio-skip-btn" id="audioFwdBtn" title="تقديم 10 ثوانٍ">10ث ↻</button>
          <div class="audio-progress-wrap">
            <input type="range" class="audio-seek" id="audioSeek" min="0" max="100" value="0" step="0.1" aria-label="تقدم الصوت" />
            <span class="audio-time" id="audioTime">00:00 / 00:00</span>
          </div>
        </div>
      </div>

      <div class="modal-section">
        <h4>🌿 المحاور الأساسية</h4>
        <ul class="modal-points">
          ${lesson.keyPoints.map((pt) => `<li>${escapeHtml(pt)}</li>`).join('')}
        </ul>
      </div>

      <div class="modal-section">
        <h4>📖 من هدي الكتاب والسنة</h4>
        <p class="quran-quote">${escapeHtml(lesson.evidence.quran)}</p>
        <p style="margin: 0.4rem 0 0;"><strong>السنة النبوية:</strong> ${escapeHtml(lesson.evidence.sunnah)}</p>
      </div>

      <div class="modal-section">
        <h4>💎 فائدة من كلام أهل العلم</h4>
        <p style="margin: 0;">${escapeHtml(lesson.scholarlyInsight)}</p>
        <div style="margin-top: 0.6rem; display: flex; flex-wrap: wrap; gap: 0.4rem;">
          ${lesson.citations
            .map(
              (c) => `<span class="citation-tag">📚 ${escapeHtml(c.book)} — ${escapeHtml(c.author)} (${escapeHtml(c.section)})</span>`
            )
            .join('')}
        </div>
      </div>

      <div class="modal-section" style="background: var(--rose-bg); border: 1px solid var(--rose-border);">
        <h4 style="color: var(--rose-accent);">⚠️ منزلق يُحذر منه</h4>
        <p style="margin: 0;">${escapeHtml(lesson.pitfall)}</p>
      </div>

      <div class="modal-section" style="background: var(--sage-bg); border: 1px solid var(--sage-border);">
        <h4>🌱 خطوة عملية يسيرة اليوم</h4>
        <p style="margin: 0;">${escapeHtml(lesson.microStep)}</p>
      </div>

      <div style="margin-top: 1.25rem; display: flex; flex-wrap: wrap; gap: 0.6rem;">
        <button type="button" class="btn btn-primary" id="toggleLessonDoneBtn">
          ${isDone ? '✓ تم إتمام الدرس (انقر للإلغاء)' : '✓ تعليم الدرس كمكتمل'}
        </button>
        <button type="button" class="btn btn-outline" id="closeModalActionBtn">→ العودة إلى الدروس</button>
      </div>
      </article>
    `;

    const backToLessons = () => switchView('pillars');
    document.getElementById('backToPillarsBtn').addEventListener('click', backToLessons);

    document.getElementById('toggleLessonDoneBtn').addEventListener('click', () => {
      const idx = userState.completedLessons.indexOf(lesson.id);
      if (idx >= 0) {
        userState.completedLessons.splice(idx, 1);
        showToast('تمت إزالة علامة الإتمام عن الدرس');
      } else {
        userState.completedLessons.push(lesson.id);
        showToast('بارك الله في علمك وعملك ✓');
      }
      saveState();
      renderOverview();
      renderLessonsGrid();
      const btn = document.getElementById('toggleLessonDoneBtn');
      const nowDone = userState.completedLessons.includes(lesson.id);
      if (btn) btn.textContent = nowDone ? '✓ تم إتمام الدرس (انقر للإلغاء)' : '✓ تعليم الدرس كمكتمل';
    });

    document.getElementById('closeModalActionBtn').addEventListener('click', backToLessons);

    // Wire lesson audio player
    const audio = new Audio(audioSrc);
    audio.preload = 'metadata';
    audio.playbackRate = PLAYBACK_RATES[currentRateIndex];
    currentLessonAudio = audio;

    const playBtn = document.getElementById('audioPlayBtn');
    const backBtn = document.getElementById('audioBackBtn');
    const fwdBtn = document.getElementById('audioFwdBtn');
    const seekEl = document.getElementById('audioSeek');
    const timeEl = document.getElementById('audioTime');
    const speedBtn = document.getElementById('audioSpeedBtn');

    const updateTimeUI = () => {
      const dur = audio.duration || 0;
      const cur = audio.currentTime || 0;
      if (dur > 0) seekEl.value = String((cur / dur) * 100);
      timeEl.textContent = `${formatAudioTime(cur)} / ${formatAudioTime(dur)}`;
    };

    audio.addEventListener('loadedmetadata', updateTimeUI);
    audio.addEventListener('timeupdate', updateTimeUI);
    audio.addEventListener('ended', () => {
      playBtn.textContent = '▶ إعادة التشغيل';
    });
    audio.addEventListener('error', () => {
      playBtn.textContent = '⚠️ الصوت غير متاح';
      playBtn.disabled = true;
    });

    playBtn.addEventListener('click', async () => {
      if (audio.paused) {
        try {
          await audio.play();
          playBtn.textContent = '⏸ إيقاف مؤقت';
        } catch {
          showToast('تعذر تشغيل الصوت، حاول مرة أخرى');
        }
      } else {
        audio.pause();
        playBtn.textContent = '▶ متابعة';
      }
    });

    backBtn.addEventListener('click', () => {
      audio.currentTime = Math.max(0, audio.currentTime - 10);
      updateTimeUI();
    });

    fwdBtn.addEventListener('click', () => {
      audio.currentTime = Math.min(audio.duration || audio.currentTime + 10, audio.currentTime + 10);
      updateTimeUI();
    });

    seekEl.addEventListener('input', () => {
      if (audio.duration) {
        audio.currentTime = (Number(seekEl.value) / 100) * audio.duration;
        updateTimeUI();
      }
    });

    speedBtn.addEventListener('click', () => {
      currentRateIndex = (currentRateIndex + 1) % PLAYBACK_RATES.length;
      const r = PLAYBACK_RATES[currentRateIndex];
      audio.playbackRate = r;
      speedBtn.textContent = `${r}x`;
    });

    switchView('lesson');
  }

  /* ========================================================================
     Render Daily Heart & Character Mirror
     ======================================================================== */
  function renderMirror() {
    const grid = document.getElementById('mirrorStatesGrid');
    grid.innerHTML = appData.heartMirrorStates
      .map(
        (st) => `
      <button type="button" class="mirror-state-btn card-${st.theme} ${selectedMirrorId === st.id ? 'selected' : ''}" data-mirror-id="${st.id}">
        <span class="mirror-state-emoji" aria-hidden="true">${st.emoji}</span>
        <span>${escapeHtml(st.label)}</span>
      </button>
    `
      )
      .join('');

    grid.querySelectorAll('[data-mirror-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedMirrorId = btn.dataset.mirrorId;
        renderMirror();
        renderMirrorResult();
      });
    });

    if (!selectedMirrorId && appData.heartMirrorStates.length) {
      selectedMirrorId = appData.heartMirrorStates[0].id;
      renderMirror();
      renderMirrorResult();
    }
  }

  function renderMirrorResult() {
    const panel = document.getElementById('mirrorResultPanel');
    const st = appData.heartMirrorStates.find((x) => x.id === selectedMirrorId);
    if (!st) {
      panel.hidden = true;
      return;
    }

    panel.className = `mirror-result-panel card-${st.theme}`;
    panel.hidden = false;
    panel.innerHTML = `
      <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:0.6rem;">
        <div>
          <span class="feature-badge">${st.emoji} تشخيص لطيف للقلب</span>
          <h3 style="margin:0.4rem 0 0.2rem; font-family:var(--font-serif); font-size:1.5rem;">${escapeHtml(st.label)}</h3>
          <p class="muted-text" style="margin:0;"><strong>الجذر العلمي:</strong> ${escapeHtml(st.rootConcept)}</p>
        </div>
        <button type="button" class="btn btn-outline btn-sm" id="mirrorOpenPillarBtn">تعمّق في الركن المرتبط ←</button>
      </div>

      <div class="mirror-result-grid">
        <div class="info-subcard">
          <h4>🌿 نظرة هادئة</h4>
          <p style="margin:0;">${escapeHtml(st.gentleDiagnosis)}</p>
        </div>

        <div class="info-subcard">
          <h4>📖 دليل من الكتاب والسنة</h4>
          <p class="quran-quote">${escapeHtml(st.evidence)}</p>
        </div>

        <div class="info-subcard">
          <h4>💎 إشراقة من كلام العلماء</h4>
          <p style="margin:0;">${escapeHtml(st.scholarlyQuote)}</p>
          <span class="citation-tag">📚 ${escapeHtml(st.citation)}</span>
        </div>

        <div class="info-subcard">
          <h4>🌱 خطوة عملية (3 دقائق)</h4>
          <p style="margin:0;">${escapeHtml(st.microStep)}</p>
        </div>
      </div>

      <div class="mirror-note-box">
        <label for="mirrorQuickNote" class="input-label">✍️ سؤال التأمل: ${escapeHtml(st.reflectionPrompt)}</label>
        <textarea id="mirrorQuickNote" rows="2" placeholder="اكتب إجابتك القصيرة هنا لتحفظها في دفتر التأملات..."></textarea>
        <div style="margin-top:0.6rem;">
          <button type="button" class="btn btn-primary btn-sm" id="saveMirrorNoteBtn">💾 حفظ في دفتر التأملات</button>
        </div>
      </div>
    `;

    document.getElementById('mirrorOpenPillarBtn').addEventListener('click', () => {
      switchView('pillars', { pillarId: st.pillarId });
    });

    document.getElementById('saveMirrorNoteBtn').addEventListener('click', () => {
      const textarea = document.getElementById('mirrorQuickNote');
      const text = textarea.value.trim();
      if (!text) {
        showToast('اكتب خاطرة قصيرة أولاً قبل الحفظ');
        return;
      }
      userState.notes.unshift({
        id: Date.now().toString(36),
        date: formatArabicDate(),
        tag: `مرآة القلب: ${st.label}`,
        text
      });
      saveState();
      textarea.value = '';
      renderSavedNotes();
      showToast('تم حفظ تأملك في دفتر المحاسبة محلياً ✓');
    });
  }

  /* ========================================================================
     Render Situation & Ethics Compass
     ======================================================================== */
  function renderCompass() {
    const scenarios = appData.compassScenarios;
    const completed = Object.keys(userState.compassAnswers).length;
    document.getElementById('compassScorePill').textContent = `المواقف المكتملة: ${completed} / ${scenarios.length}`;

    const tabsEl = document.getElementById('compassScenarioTabs');
    tabsEl.innerHTML = scenarios
      .map((sc, idx) => {
        const answered = Boolean(userState.compassAnswers[sc.id]);
        return `
        <button type="button" class="compass-tab-btn ${idx === activeScenarioIndex ? 'active' : ''}" data-sc-idx="${idx}">
          ${answered ? '✓ ' : ''}${escapeHtml(sc.title)}
        </button>
      `;
      })
      .join('');

    tabsEl.querySelectorAll('[data-sc-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeScenarioIndex = Number(btn.dataset.scIdx);
        renderCompass();
      });
    });

    const sc = scenarios[activeScenarioIndex];
    const chosenId = userState.compassAnswers[sc.id] || null;
    const chosenOpt = sc.options.find((o) => o.id === chosenId) || null;

    const stage = document.getElementById('compassStage');
    stage.className = `compass-stage card-${sc.theme}`;
    stage.innerHTML = `
      <span class="feature-badge">🧭 ${escapeHtml(sc.category)}</span>
      <h3 style="margin:0.45rem 0 0.25rem; font-family:var(--font-serif); font-size:1.45rem;">${escapeHtml(sc.title)}</h3>
      <div class="scenario-situation">
        <strong>الموقف:</strong> ${escapeHtml(sc.situation)}
      </div>

      <p style="margin:0 0 0.65rem; font-weight:600; font-size:0.93rem;">كيف ستتصرف في هذا الموقف؟</p>
      <div class="options-list">
        ${sc.options
          .map((opt) => {
            const cls = chosenId === opt.id ? `selected-${opt.quality}` : '';
            return `
            <button type="button" class="option-btn ${cls}" data-opt-id="${opt.id}">
              ${escapeHtml(opt.text)}
            </button>
          `;
          })
          .join('')}
      </div>

      ${
        chosenOpt
          ? `
        <div class="compass-feedback is-${chosenOpt.quality}">
          <h4 style="margin:0 0 0.4rem;">${escapeHtml(chosenOpt.verdict)}</h4>
          <p style="margin:0 0 0.6rem;">${escapeHtml(chosenOpt.feedback)}</p>
          <p class="quran-quote" style="font-size:1.05rem;">${escapeHtml(chosenOpt.adabRule)}</p>
          <span class="citation-tag">📚 ${escapeHtml(chosenOpt.citation)}</span>
        </div>
      `
          : ''
      }
    `;

    stage.querySelectorAll('[data-opt-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        userState.compassAnswers[sc.id] = btn.dataset.optId;
        saveState();
        renderCompass();
      });
    });
  }

  /* ========================================================================
     Render Practical Muhasabah & Daily Check-in
     ======================================================================== */
  function renderMuhasabah() {
    document.getElementById('todayDateLabel').textContent = formatArabicDate();
    const key = todayKey();
    const checkedIds = userState.dailyCheckins[key] || [];
    const total = appData.dailyCheckinPrompts.length;

    document.getElementById('checkinProgressBadge').textContent = `${checkedIds.length} / ${total}`;
    const pct = total ? Math.round((checkedIds.length / total) * 100) : 0;
    document.getElementById('checkinProgressFill').style.width = `${pct}%`;

    const listEl = document.getElementById('checkinList');
    listEl.innerHTML = appData.dailyCheckinPrompts
      .map((item) => {
        const checked = checkedIds.includes(item.id);
        return `
        <label class="checkin-item">
          <input type="checkbox" data-chk-id="${item.id}" ${checked ? 'checked' : ''} />
          <div class="checkin-text">
            <strong>${escapeHtml(item.title)}</strong>
            <span>${escapeHtml(item.pillar)}</span>
          </div>
        </label>
      `;
      })
      .join('');

    listEl.querySelectorAll('[data-chk-id]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const current = new Set(userState.dailyCheckins[key] || []);
        if (cb.checked) current.add(cb.dataset.chkId);
        else current.delete(cb.dataset.chkId);
        userState.dailyCheckins[key] = Array.from(current);
        saveState();
        renderMuhasabah();
        renderOverview();
      });
    });

    renderSavedNotes();
  }

  function renderSavedNotes() {
    const listEl = document.getElementById('savedNotesList');
    if (!userState.notes.length) {
      listEl.innerHTML = `<p class="muted-text">لا توجد تأملات محفوظة بعد. اكتب خاطرتك الأولى وستظهر هنا بأمان.</p>`;
      return;
    }

    listEl.innerHTML = userState.notes
      .map(
        (n) => `
      <div class="note-card">
        <div class="note-card-head">
          <span>${escapeHtml(n.tag)} • ${escapeHtml(n.date)}</span>
          <button type="button" class="note-delete-btn" data-del-note="${n.id}">حذف</button>
        </div>
        <div>${escapeHtml(n.text)}</div>
      </div>
    `
      )
      .join('');

    listEl.querySelectorAll('[data-del-note]').forEach((btn) => {
      btn.addEventListener('click', () => {
        userState.notes = userState.notes.filter((x) => x.id !== btn.dataset.delNote);
        saveState();
        renderSavedNotes();
        showToast('تم حذف الخاطرة');
      });
    });
  }

  /* ========================================================================
     Render Authoritative References
     ======================================================================== */
  function renderReferences() {
    const grid = document.getElementById('referencesGrid');
    grid.innerHTML = appData.references
      .map(
        (ref) => `
      <article class="ref-card card-${ref.theme}">
        <span class="ref-cat">📚 ${escapeHtml(ref.category)}</span>
        <h3>${escapeHtml(ref.title)}</h3>
        <div class="ref-author">${escapeHtml(ref.author)}</div>
        <p>${escapeHtml(ref.role)}</p>
      </article>
    `
      )
      .join('');
  }

  /* ========================================================================
     Modals, Events & PWA
     ======================================================================== */
  function closeModals() {
    document.getElementById('settingsModal').hidden = true;
  }

  function bindGlobalEvents() {
    document.querySelectorAll('[data-view]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        switchView(el.dataset.view);
      });
    });

    document.getElementById('themeToggleBtn').addEventListener('click', toggleTheme);
    document.getElementById('modalThemeToggleBtn').addEventListener('click', toggleTheme);

    document.getElementById('openSettingsBtn').addEventListener('click', () => {
      document.getElementById('settingsModal').hidden = false;
    });

    document.getElementById('closeSettingsModalBtn').addEventListener('click', closeModals);

    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeModals();
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeModals();
    });

    document.querySelectorAll('.font-size-group button[data-font]').forEach((btn) => {
      btn.addEventListener('click', () => {
        userState.font = btn.dataset.font;
        saveState();
        applyPreferences();
        showToast(userState.font === 'large' ? 'تم تكبير الخط' : 'تمت إعادة الخط للحجم العادي');
      });
    });

    document.getElementById('lessonSearchInput').addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderLessonsGrid();
    });

    document.getElementById('saveReflectionBtn').addEventListener('click', () => {
      const input = document.getElementById('reflectionInput');
      const text = input.value.trim();
      if (!text) {
        showToast('اكتب خاطرة قصيرة أولاً');
        return;
      }
      userState.notes.unshift({
        id: Date.now().toString(36),
        date: formatArabicDate(),
        tag: 'محاسبة النفس',
        text
      });
      saveState();
      input.value = '';
      renderSavedNotes();
      showToast('تم حفظ خاطرتك بنجاح ✓');
    });

    document.getElementById('clearReflectionBtn').addEventListener('click', () => {
      document.getElementById('reflectionInput').value = '';
    });

    document.getElementById('resetProgressBtn').addEventListener('click', () => {
      if (!confirm('هل تريد مسح جميع الدروس المكتملة والملاحظات المحفوظة على هذا الجهاز؟')) return;
      userState = structuredClone(defaultState);
      saveState();
      applyPreferences();
      renderAll();
      closeModals();
      showToast('تمت إعادة ضبط البيانات المحلية');
    });

    // PWA Install Prompt
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      const btn = document.getElementById('installPwaBtn');
      if (btn) btn.hidden = false;
    });

    const installBtn = document.getElementById('installPwaBtn');
    if (installBtn) {
      installBtn.addEventListener('click', async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          showToast('جارٍ تثبيت التطبيق على الشاشة الرئيسية...');
        }
        deferredInstallPrompt = null;
        installBtn.hidden = true;
      });
    }
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  function renderAll() {
    renderOverview();
    renderPillarFilters();
    renderLessonsGrid();
    renderMirror();
    renderCompass();
    renderMuhasabah();
    renderReferences();
  }

  async function init() {
    applyPreferences();
    bindGlobalEvents();
    registerServiceWorker();

    try {
      const res = await fetch('./data/tazkiyah-akhlaq.json');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      appData = await res.json();
      document.getElementById('loadingState').hidden = true;
      renderAll();
      switchView('overview');
    } catch (err) {
      document.getElementById('loadingState').innerHTML = `
        <p style="color: var(--rose-accent); font-weight: 600;">تعذر تحميل ملف البيانات (data/tazkiyah-akhlaq.json).</p>
        <p class="muted-text">يُرجى فتح التطبيق عبر خادم محلي أو GitHub Pages لتفعيل تحميل JSON والعمل دون إنترنت.</p>
      `;
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
