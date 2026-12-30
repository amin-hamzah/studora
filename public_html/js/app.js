(async function () {
    "use strict";
    if (window.StudoraAuth) {
        const authed = await window.StudoraAuth.init();
        if (!authed) {
            window.StudoraAuth.showAuthGate(() => location.reload());
            return;
        }
    }
    const $ = (s, r = document) => r.querySelector(s);
    const pfx = () => (window.StudoraAuth ? window.StudoraAuth.prefix() : "studora.");
    const store = {
        get: (k, d) => { try { return JSON.parse(localStorage.getItem(pfx() + k)) ?? d; } catch (e) { return d; } },
        set: (k, v) => {
            localStorage.setItem(pfx() + k, JSON.stringify(v));
            if (window.StudoraAuth && window.StudoraAuth.syncKey) window.StudoraAuth.syncKey(k, v);
        }
    };
    const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

    const DEFAULT_MODEL = "gemini-3.5-flash-lite";
    const FALLBACK_MODELS = [
        { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite — Fast & recommended" },
        { id: "gemini-3.5-flash",      label: "Gemini 3.5 Flash — Balanced & smart" },
        { id: "gemini-3.5-pro",        label: "Gemini 3.5 Pro — Best reasoning & detailed guides" },
        { id: "gemini-3-flash",        label: "Gemini 3 Flash" },
        { id: "gemini-3-pro",          label: "Gemini 3 Pro" }
    ];
    if (store.get("model", "") === "gemini-2.5-flash") store.set("model", DEFAULT_MODEL);
    async function loadGeminiModels(key, sel, statusEl) {
        if (!key) { if (statusEl) statusEl.textContent = "Enter your Gemini API key to fetch models available for your account."; return; }
        if (statusEl) statusEl.textContent = "Fetching available models for your API key…";
        try {
            const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=100", {
                headers: { "x-goog-api-key": key }
            });
            const j = await r.json();
            if (!r.ok) throw new Error((j.error && j.error.message) || ("HTTP " + r.status));
            const list = (j.models || [])
                .filter(m => (m.supportedGenerationMethods || []).includes("generateContent"))
                .map(m => ({ id: (m.name || "").replace(/^models\//, ""), label: m.displayName ? `${m.displayName} (${(m.name || "").replace(/^models\//, "")})` : (m.name || "").replace(/^models\//, "") }))
                .filter(m => /^gemini-/i.test(m.id) && !/embedding|imagen|veo|tts|audio|live|computer-use|robotics|deep-research|image|vision|aqa/i.test(m.id))
                .sort((a, b) => b.id.localeCompare(a.id));
            if (list.length) {
                store.set("availModels", list);
                let cur = store.get("model", DEFAULT_MODEL);
                if (!list.some(m => m.id === cur)) {
                    cur = (list.find(m => m.id === DEFAULT_MODEL) || list.find(m => /flash-lite/i.test(m.id)) || list.find(m => /flash/i.test(m.id)) || list[0]).id;
                    store.set("model", cur);
                }
                if (sel) sel.innerHTML = list.map(m => `<option value="${esc(m.id)}"${cur === m.id ? " selected" : ""}>${esc(m.label)}</option>`).join("");
                if (statusEl) statusEl.textContent = `✓ Loaded ${list.length} models available for your API key.`;
            } else {
                if (statusEl) statusEl.textContent = "No text models returned; showing defaults.";
            }
        } catch (err) {
            if (statusEl) statusEl.textContent = "Could not load models: " + err.message;
        }
    }

    // ---------- state ----------
    const state = {
        name: store.get("name", "Student"),
        fullName: store.get("fullName", "Student"),
        role: store.get("role", "Student"),
        avatar: store.get("avatar", ""),
        avatarBg: store.get("avatarBg", "linear-gradient(135deg,#60a5fa,#a855f7)"),
        courses: store.get("courses", []),
        activeCourse: store.get("activeCourse", ""),
        guides: store.get("guides", []),
        quizzes: store.get("quizzes", []),
        quizResults: store.get("quizResults", []),
        calEvents: store.get("calEvents", []),
        tasks: store.get("tasks", [
            { id: 1, title: "CSO Lab Report 3", category: "Assignment", due: "29 Dec, 11:59 PM", urgent: true },
            { id: 2, title: "Research Presentation", category: "Presentation", due: "3 Jan, 9:00 AM" },
            { id: 3, title: "Project Final Submission", category: "Submission", due: "10 Jan, 11:59 PM" }])
    };
    const save = k => store.set(k, state[k]);
    const nextId = a => a.reduce((m, x) => Math.max(m, x.id), 0) + 1;

    // Migrate legacy notes + guides into unified state.guides
    (function migrate() {
        let changed = false;
        state.guides.forEach(g => {
            if (!g.unified) {
                g.guide = g.guide || g.body || null;
                g.body = g.sourceBody || "";
                g.sourceType = g.sourceType || "notes";
                g.files = g.files || [];
                g.explain = g.explain || {};
                g.chat = g.chat || [];
                g.unified = true;
                changed = true;
            }
        });
        const oldNotes = store.get("notes", []);
        if (oldNotes && oldNotes.length) {
            oldNotes.forEach(n => {
                const match = state.guides.find(g => g.noteId === n.id);
                const st = (n.body && n.body.includes("Added from file:")) ? "file" : "notes";
                if (match) {
                    if (!match.body && n.body) match.body = n.body;
                    if (!match.summary && n.summary) match.summary = n.summary;
                    if (!match.keywords && n.keywords) match.keywords = n.keywords;
                    if (!Object.keys(match.explain || {}).length && n.explain) match.explain = n.explain;
                    if (!(match.chat || []).length && n.chat) match.chat = n.chat;
                    match.sourceType = st;
                } else {
                    state.guides.push({
                        id: nextId(state.guides), title: n.title || "Untitled", course: n.course,
                        body: n.body || "", guide: n.guide || null, summary: n.summary || null,
                        keywords: n.keywords || null, explain: n.explain || {}, chat: n.chat || [],
                        sourceType: st, files: [], created: Date.now(), unified: true
                    });
                }
            });
            localStorage.removeItem("studora.notes");
            changed = true;
        }
        if (changed) save("guides");
    })();

    // ---------- theme / accent ----------
    const root = document.documentElement;
    const accents = { purple: "#7c3aed", blue: "#3b82f6", cyan: "#22b8e0", green: "#22b07d", yellow: "#f5c542", orange: "#f59e55", red: "#f0455a", pink: "#ec4899" };
    function applyTheme() { root.dataset.theme = store.get("theme", "dark"); root.dataset.accent = store.get("accent", "purple"); renderSwatches(); }
    function renderSwatches() {
        const cur = root.dataset.accent;
        $("#swatches").innerHTML = Object.entries(accents).map(([n, c]) =>
            `<button class="swatch ${n === cur ? "sel" : ""}" data-a="${n}" style="background:${c}" aria-label="${n}">${n === cur ? "✓" : ""}</button>`).join("");
    }
    $("#swatches").addEventListener("click", e => { const a = e.target.dataset.a; if (a) { store.set("accent", a); applyTheme(); } });
    $("#accentBtn").onclick = e => { e.stopPropagation(); $("#accentMenu").classList.toggle("hidden"); };
    document.addEventListener("click", e => { if (!e.target.closest("#accentMenu")) $("#accentMenu").classList.add("hidden"); });
    $("#lightBtn").onclick = () => { store.set("theme", "light"); applyTheme(); };
    $("#darkBtn").onclick = () => { store.set("theme", "dark"); applyTheme(); };

    // ---------- pages ----------
    const pages = {
        home() {
            const now = new Date();
            const h = now.getHours();
            const greet = h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
            const recent = [...(state.guides || [])].sort((a, b) => (b.updated || b.created || 0) - (a.updated || a.created || 0))[0];
            const contSub = recent ? `${esc(recent.course || "Study")} - ${esc(recent.title || "Untitled")}` : "Open your study guides";
            const cfg = pomoCfg(), st = pomoToday();
            const doneInCycle = st.cycles % cfg.cycles;
            const shownDone = st.cycles > 0 && doneInCycle === 0 ? cfg.cycles : doneInCycle;
            const curCycle = Math.min(cfg.cycles, (st.cycles % cfg.cycles) + 1);
            const C = 2 * Math.PI * 52;
            const frac = pomo.total ? pomo.left / pomo.total : 1;
            const dashOffset = C * (1 - frac);

            return `
            <div class="hero-banner">
              ${bannerScene("home")}
              <div class="hero-copy">
                <h1>${greet}, ${esc(state.name)} 👋</h1>
                <p>Let's make today a productive study session.</p>
              </div>
            </div>

            <div class="qa-grid">
              <button class="qa-card qa-purple" id="qaContinue" data-cont-id="${recent ? recent.id : ""}">
                <div class="qa-ic">▶</div>
                <div class="qa-txt"><strong>Continue Studying</strong><small>${contSub}</small></div>
              </button>
              <button class="qa-card qa-blue" id="qaQuiz">
                <div class="qa-ic">✨</div>
                <div class="qa-txt"><strong>Create Quiz</strong><small>Test your understanding</small></div>
              </button>
              <button class="qa-card qa-pink" id="qaPomo">
                <div class="qa-ic">⏱️</div>
                <div class="qa-txt"><strong>Start Pomodoro</strong><small>Focus with a timer</small></div>
              </button>
              <button class="qa-card qa-teal" id="qaSched">
                <div class="qa-ic">📅</div>
                <div class="qa-txt"><strong>Add Schedule</strong><small>Plan your classes</small></div>
              </button>
            </div>

            <div class="home-grid2">
              <div class="card h-card">
                <div class="card-head"><h2><span class="h-ic">📖</span> My Courses</h2><a class="link" href="#courses">View All →</a></div>
                ${homeCourseCards()}
              </div>
              <div class="card h-card">
                <div class="card-head"><h2><span class="h-ic">📅</span> Today's Schedule</h2><a class="link" href="#schedule">View Calendar →</a></div>
                ${window.StudoraSchedule.todayRows()}
              </div>
            </div>

            <div class="home-grid2">
              <div class="card h-card">
                <div class="card-head"><h2><span class="h-ic">☑️</span> Upcoming Tasks</h2><a class="link" href="#schedule">View All →</a></div>
                ${homeTaskRows()}
              </div>
              <div class="card h-card">
                <div class="card-head"><h2><span class="h-ic">⏱️</span> Pomodoro Timer</h2><a class="link" href="#pomodoro">View Timer →</a></div>
                <div class="hp-wrap">
                  <div class="hp-ring">
                    <svg class="hp-svg" viewBox="0 0 124 124">
                      <circle class="hp-track" cx="62" cy="62" r="52"/>
                      <circle class="hp-arc" id="hpArc" cx="62" cy="62" r="52" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${dashOffset.toFixed(1)}"/>
                    </svg>
                    <div class="hp-center">
                      <strong id="hpTime">${fmtTime(pomo.left)}</strong>
                      <small id="hpMode">${esc(pomo.mode)}</small>
                      <button class="hp-play" id="hpToggle" title="${pomo.running ? "Pause" : "Start"}">${pomo.running ? "⏸" : "▶"}</button>
                    </div>
                  </div>
                  <div class="hp-stats">
                    <div class="hp-stat"><span>📅 Sessions Today</span><strong>${shownDone} / ${cfg.cycles}</strong></div>
                    <div class="hp-stat"><span>⏱️ Total Focus Time</span><strong>${st.minutes} min</strong></div>
                    <div class="hp-stat"><span>🔁 Current Cycle</span><strong>${curCycle} / ${cfg.cycles}</strong></div>
                  </div>
                </div>
              </div>
            </div>`;
        },
        courses() {
            const ac = state.courses.find(c => c.name === state.activeCourse);
            const acIdx = ac ? state.courses.indexOf(ac) : 0;
            return `<div class="page-banner">
              ${bannerScene("courses")}
              <div class="pb-ic">${navIcon("courses")}</div>
              <div class="pb-copy">
                <h1>Courses</h1>
                <p>Manage your courses, notes and learning materials.</p>
              </div>
            </div>
            <div class="cgrid">
              <aside class="clist">
                <div class="clist-head">
                  <h2>Your Courses</h2>
                  <button class="btn sm" id="toggleAddCourse">＋ Add Course</button>
                </div>
                <div class="cadd ${addingCourse || !state.courses.length ? "" : "hidden"}" id="cAddRow">
                  <input class="field" id="cName" placeholder="Course name…"><button class="btn sm" id="addCourse">Add</button>
                </div>
                <div class="clist-items">
                  ${state.courses.map((c, i) => {
                      const th = HOME_THEMES[i % HOME_THEMES.length];
                      return `<div class="citem-card ${th.cls} ${ac && c.id === ac.id ? "sel" : ""}" data-pick="${c.id}">
                        <div class="hc-ic">${th.ic}</div>
                        <div class="hc-meta"><strong>${esc(c.name)}</strong><small>${courseStats(c)}</small></div>
                      </div>`;
                  }).join("") || "<p class='cempty'>No courses yet. Type a name above and press Add.</p>"}
                </div>
              </aside>
              <section class="cmain">${ac ? courseDetail(ac, acIdx) : "<div class='cplaceholder'><h2>Pick a course</h2><p>Choose a course on the left, or add a new one, then add your lecture notes to it.</p></div>"}</section>
            </div>
            ${courseMenu ? `<div class="sg-menu" id="cMenuFixed" style="top:${courseMenu.top}px;left:${courseMenu.left}px">
              <button data-c-rename="${courseMenu.id}">🏷️ Rename</button>
              <button data-c-edit="${courseMenu.id}">✏️ Edit / Add Sources</button>
              <button class="danger" data-c-del="${courseMenu.id}">🗑️ Delete</button>
            </div>` : ""}
            ${window.StudoraNotes.modalHtml()}`;
        },
        guide() { return window.StudoraNotes.html(); },
        notes() { return window.StudoraNotes.html(); },
        quizzes() { return window.StudoraQuizzes.html(); },
        schedule() { return window.StudoraSchedule.html(); },
        pomodoro() {
            const cfg = pomoCfg();
            const todayStat = pomoToday();
            const modeDesc = pomo.mode === "Focus"
                ? `${cfg.focus} minute${cfg.focus === 1 ? "" : "s"} of deep work`
                : pomo.mode === "Short Break"
                ? `${cfg.short} minute${cfg.short === 1 ? "" : "s"} to recharge`
                : `${cfg.long} minute${cfg.long === 1 ? "" : "s"} to rest`;
            const modeIc = pomo.mode === "Focus" ? "🎯" : pomo.mode === "Short Break" ? "☕" : "🛋️";
            const doneInCycle = todayStat.cycles % cfg.cycles;
            const shownDone = todayStat.cycles > 0 && doneInCycle === 0 ? cfg.cycles : doneInCycle;
            const goalMins = cfg.focus * cfg.cycles;
            const focusPct = Math.min(100, Math.round((todayStat.minutes / Math.max(1, goalMins)) * 100));
            const C = 2 * Math.PI * 124;
            const frac = pomo.total ? pomo.left / pomo.total : 1;
            const dashOffset = C * (1 - frac);
            return `<div class="page-banner" style="margin-bottom:18px">
              ${bannerScene("pomodoro")}
              <div class="pm-head-ic">${navIcon("pomodoro")}</div>
              <div class="pb-copy">
                <h1>Pomodoro Timer</h1>
                <p>Stay focused, study in intervals and get more done.</p>
              </div>
            </div>
            <div class="pm-grid">
              <div class="pm-left">
                <div class="pm-hero">
                  <svg class="pm-waves" viewBox="0 0 800 180" preserveAspectRatio="none" aria-hidden="true">
                    <defs>
                      <linearGradient id="pmW1" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" style="stop-color:var(--accent);stop-opacity:.42"/><stop offset="100%" style="stop-color:var(--accent);stop-opacity:.02"/></linearGradient>
                      <linearGradient id="pmW2" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" style="stop-color:var(--accent-2);stop-opacity:.34"/><stop offset="100%" style="stop-color:var(--card);stop-opacity:.04"/></linearGradient>
                    </defs>
                    <path d="M0,125 C120,35 210,145 360,95 C510,45 640,140 800,72 L800,180 L0,180 Z" fill="url(#pmW1)"/>
                    <path d="M0,142 C150,70 280,155 440,108 C590,65 690,130 800,98 L800,180 L0,180 Z" fill="url(#pmW2)"/>
                    <path d="M0,158 C180,112 310,170 490,128 C630,96 720,148 800,122 L800,180 L0,180 Z" fill="var(--accent)" opacity=".18"/>
                  </svg>
                  <div class="pm-ring-wrap">
                    <svg class="pm-svg" viewBox="0 0 280 280">
                      <circle class="pm-track" cx="140" cy="140" r="124"/>
                      <circle class="pm-arc" id="pmArc" cx="140" cy="140" r="124" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${dashOffset.toFixed(1)}"/>
                    </svg>
                    <div class="pm-center">
                      <div class="pm-mode-lbl">${modeIc} ${esc(pomo.mode)}</div>
                      <div class="pm-time" id="time">${fmtTime(pomo.left)}</div>
                      <div class="pm-ctrls">
                        <button class="pm-ic-btn" id="pReset" title="Reset">↺</button>
                        <button class="pm-play" id="pStart" title="${pomo.running ? "Pause" : "Start"}">${pomo.running ? "⏸" : "▶"}</button>
                        <button class="pm-ic-btn" id="pSkip" title="Skip to next interval">⏭</button>
                      </div>
                    </div>
                  </div>
                </div>

                <div class="pm-summary">
                  <div class="pm-sum-main">
                    <div class="pm-sum-ic">${modeIc}</div>
                    <div>
                      <strong>Current Session</strong>
                      <div class="pm-sum-mode">${esc(pomo.mode)}</div>
                      <small>${modeDesc}</small>
                    </div>
                  </div>
                  <div class="pm-sum-div"></div>
                  <div class="pm-sum-stat">
                    <span>📊 Total Today</span>
                    <strong>${todayStat.minutes} min</strong>
                  </div>
                  <div class="pm-sum-stat">
                    <span>✅ Cycles Completed</span>
                    <strong>${shownDone} / ${cfg.cycles}</strong>
                  </div>
                </div>
              </div>

              <aside class="pm-right">
                <div class="pm-card">
                  <div class="pm-card-head" style="margin-bottom:10px">
                    <h3><span>⚙️</span> Pomodoro Settings</h3>
                  </div>
                  <div class="pm-set-row">
                    <span><i>🎯</i> Focus Duration</span>
                    <div class="pm-stepper"><button class="pm-step" data-step="focus:-1">−</button><input class="pm-num" id="pmFocus" type="number" min="1" max="180" value="${cfg.focus}"><span class="pm-unit">m</span><button class="pm-step" data-step="focus:1">＋</button></div>
                  </div>
                  <div class="pm-set-row">
                    <span><i>☕</i> Short Break</span>
                    <div class="pm-stepper"><button class="pm-step" data-step="short:-1">−</button><input class="pm-num" id="pmShort" type="number" min="1" max="60" value="${cfg.short}"><span class="pm-unit">m</span><button class="pm-step" data-step="short:1">＋</button></div>
                  </div>
                  <div class="pm-set-row">
                    <span><i>🛋️</i> Long Break</span>
                    <div class="pm-stepper"><button class="pm-step" data-step="long:-1">−</button><input class="pm-num" id="pmLong" type="number" min="1" max="120" value="${cfg.long}"><span class="pm-unit">m</span><button class="pm-step" data-step="long:1">＋</button></div>
                  </div>
                  <div class="pm-set-row">
                    <span><i>🔁</i> Cycles</span>
                    <div class="pm-stepper"><button class="pm-step" data-step="cycles:-1">−</button><input class="pm-num" id="pmCycles" type="number" min="1" max="6" value="${cfg.cycles}"><button class="pm-step" data-step="cycles:1">＋</button></div>
                  </div>
                </div>

                <div class="pm-card">
                  <div class="pm-card-head">
                    <h3>Session Progress</h3>
                    <span>${shownDone} / ${cfg.cycles} cycles</span>
                  </div>
                  <div class="pm-prog-row">
                    <div class="pm-dots">
                      ${Array.from({ length: cfg.cycles }, (_, i) => `<div class="pm-dot ${i < shownDone ? "done" : i === shownDone && pomo.mode === "Focus" ? "cur" : ""}">${i < shownDone ? "✓" : ""}</div>`).join("")}
                    </div>
                    <button class="btn ghost sm" id="pmResetAll" title="Reset overall session progress">↺ Reset</button>
                  </div>
                </div>

                <div class="pm-card">
                  <div class="pm-card-head">
                    <h3>📊 Today's Focus</h3>
                    <strong>${todayStat.minutes} min</strong>
                  </div>
                  <div class="pm-bar"><div style="width:${focusPct}%"></div></div>
                </div>
              </aside>
            </div>`;
        },
        settings() {
            const curModel = store.get("model", DEFAULT_MODEL);
            const cached = store.get("availModels", null);
            const models = (Array.isArray(cached) && cached.length) ? cached : FALLBACK_MODELS;
            const hasCur = models.some(m => m.id === curModel);
            const list = hasCur ? models : [{ id: curModel, label: curModel }, ...models];
            const modelOpts = list.map(m =>
                `<option value="${esc(m.id)}"${curModel === m.id ? " selected" : ""}>${esc(m.label)}</option>`
            ).join("");
            return `<div class="page-banner">
              ${bannerScene("settings")}
              <div class="pb-ic">${navIcon("settings")}</div>
              <div class="pb-copy">
                <h1>Settings</h1>
                <p>Configure your Gemini API key and AI model.</p>
              </div>
            </div>
            <div class="card settings" style="max-width:560px">
              <label>Gemini API key (optional, enables real AI in Study Guides & Quizzes)</label><input class="field" id="sKey" type="password" value="${esc(store.get("apiKey", ""))}" placeholder="Get one free at aistudio.google.com/apikey">
              <label>AI model</label>
              <div style="display:flex;gap:8px;align-items:center">
                <select class="field" id="sModel" style="margin:0;flex:1">${modelOpts}</select>
                <button class="btn ghost sm" id="sLoadModels" type="button" title="Fetch models available for your API key">↻ Refresh</button>
              </div>
              <small id="sModelStatus" style="display:block;color:var(--muted);margin:6px 0 12px">The key is stored only in this browser and sent only to Google's Gemini API.</small>
              <button class="btn" id="sSave">Save</button> <button class="btn del" id="sReset">Reset all data</button></div>`;
        }
    };

    let courseSearch = "";
    let courseMenu = null; // null | { id, top, left }
    let renamingId = null;
    let addingCourse = false;
    const courseStats = c => {
        const g = state.guides.filter(x => x.course === c.name).length;
        return g + " lecture note" + (g === 1 ? "" : "s");
    };
    const HOME_THEMES = [
        { cls: "hc-purple", ic: "🧮" },
        { cls: "hc-blue",   ic: "🧪" },
        { cls: "hc-teal",   ic: "⚛️" },
        { cls: "hc-pink",   ic: "📖" }
    ];
    function homeCourseCards() {
        if (!state.courses.length) return `<p style="color:var(--muted)">No courses yet. <a class="link" href="#courses">Add your first course →</a></p>`;
        return `<div class="h-courses">${state.courses.slice(0, 4).map((c, i) => {
            const th = HOME_THEMES[i % HOME_THEMES.length];
            const gs = state.guides.filter(x => x.course === c.name);
            const ready = gs.filter(x => !!x.guide).length;
            const pct = gs.length ? Math.round((ready / gs.length) * 100) : 0;
            return `<div class="h-course ${th.cls}" data-pick="${c.id}">
              <div class="hc-top">
                <div class="hc-ic">${th.ic}</div>
                <div class="hc-meta"><strong>${esc(c.name)}</strong><small>${courseStats(c)}</small></div>
              </div>
              <div class="hc-prog">
                <div class="hc-bar"><div style="width:${pct}%"></div></div>
                <span>${pct}%</span>
              </div>
            </div>`;
        }).join("")}</div>`;
    }
    function homeTaskRows() {
        const list = window.StudoraSchedule && window.StudoraSchedule.sortedTasks ? window.StudoraSchedule.sortedTasks() : state.tasks;
        return list.slice(0, 5).map(t => {
            const st = window.StudoraSchedule && window.StudoraSchedule.taskStatus ? window.StudoraSchedule.taskStatus(t) : { passed: false, label: t.due };
            const cls = st.passed ? "passed" : t.urgent ? "urgent" : "";
            return `<div class="h-task"><span class="h-task-name">📅 &nbsp;${esc(t.title)}</span><span class="h-due-pill ${cls}">🕒 ${esc(st.label)}</span></div>`;
        }).join("") || `<p style="color:var(--muted)">No upcoming tasks.</p>`;
    }
    function courseCards(del) {
        if (!state.courses.length) return `<p style="color:var(--muted)">No courses yet. <a class="link" href="#courses">Add your first course →</a></p>`;
        return `<div class="courses">${state.courses.map(c => `<div class="course ${c.name === state.activeCourse ? "sel" : ""}" data-pick="${c.id}" style="cursor:pointer"><div><strong>${esc(c.name)}</strong>
          <div style="color:var(--muted);font-size:.85rem;margin-top:6px">${courseStats(c)}</div></div>
          ${del ? `<button class="btn del" data-del-course="${c.id}">Remove</button>` : `<span class="arrow">→</span>`}</div>`).join("")}</div>`;
    }
    function courseDetail(c, idx = 0) {
        const SN = window.StudoraNotes;
        const th = HOME_THEMES[idx % HOME_THEMES.length];
        const q = (courseSearch || "").toLowerCase();
        const all = state.guides.filter(g => g.course === c.name).sort((a, b) => (b.updated || b.created || 0) - (a.updated || a.created || 0));
        const guides = all.filter(g => !q || (g.title + " " + (g.body || "") + " " + (g.guide || "")).toLowerCase().includes(q));
        const catLabel = t => t === "file" ? "File" : t === "both" ? "Notes & File" : "Notes";
        const empty = t => `<div class="crow-empty">${t}</div>`;
        return `<div class="cmain-head cmain-hero">
            <div style="display:flex;align-items:center;gap:14px">
              <div class="hc-ic">${th.ic}</div>
              <div><h2>${esc(c.name)}</h2><small>${courseStats(c)}</small></div>
            </div>
            <button class="btn" data-new-sg="${esc(c.name)}">＋ New Lecture Notes</button></div>
          <input class="field c-search" id="cSearch" type="search" placeholder="🔍 Search lecture notes in ${esc(c.name)}..." value="${esc(courseSearch)}">
          <div class="csec"><div class="csec-head"><h3>Lecture Notes</h3><span class="pill-count">${guides.length}</span></div>
            ${guides.map(g => renamingId === g.id
              ? `<div class="crow"><div class="sg-ic">${SN.itemIcon(g)}</div>
                  <div class="crow-main"><input class="field" id="renameInput" value="${esc(g.title || "")}" placeholder="Lecture notes name..."></div>
                  <div class="crow-btns"><button class="btn sm" data-rename-save="${g.id}">Save</button><button class="btn ghost sm" data-rename-cancel="1">Cancel</button></div></div>`
              : `<div class="crow">
              <div class="sg-ic">${SN.itemIcon(g)}</div>
              <div class="crow-main">
                <div class="crow-title">${esc(g.title || "Untitled")}</div>
                <div class="crow-sub"><span class="cat-badge">${catLabel(g.sourceType)}</span> · ${SN.relDate(g.updated || g.created)} • ${SN.wordCount(g)} words</div>
              </div>
              <div class="crow-btns">
                <button class="btn ghost sm" data-open-guide="${g.id}">Open</button>
                <button class="sg-more" data-c-menu="${g.id}" title="Options">⋮</button>
              </div>
            </div>`).join("")
              || empty(q ? "No matching lecture notes found." : "No lecture notes yet. Click “＋ New Lecture Notes” to upload files or paste notes.")}</div>
          <div class="cfoot"><button class="btn del sm" data-del-course="${c.id}">🗑️ Remove this course</button></div>`;
    }
    function eventRows(del) {
        return state.events.map(e => `<div class="row"><span class="time">${esc(e.time)}</span><span class="ev">${esc(e.title)}</span>${del ? `<button class="btn del" data-del-event="${e.id}">✕</button>` : ""}</div>`).join("");
    }
    function taskRows(del) {
        const list = window.StudoraSchedule && window.StudoraSchedule.sortedTasks ? window.StudoraSchedule.sortedTasks() : state.tasks;
        return list.map(t => {
            const st = window.StudoraSchedule && window.StudoraSchedule.taskStatus ? window.StudoraSchedule.taskStatus(t) : { passed: false, label: t.due };
            return `<div class="up"><span>📅 &nbsp;${esc(t.title)}</span><span class="due ${st.passed ? "passed" : t.urgent ? "urgent" : ""}">${esc(st.label)}
          ${del ? `<button class="btn del" data-del-task="${t.id}">✕</button>` : ""}</span></div>`;
        }).join("") || `<p style="color:var(--muted)">No upcoming tasks.</p>`;
    }

    // ---------- router ----------
    function render() {
        const page = (location.hash || "#home").slice(1);
        const key = pages[page] ? page : "home";
        $("#view").innerHTML = pages[key]();
        document.querySelectorAll("#nav a").forEach(a => a.classList.toggle("active", a.dataset.page === (key === "guide" ? "notes" : key)));
        syncProfileUI();
        bind(key);
        syncPomoUI();
    }
    window.addEventListener("hashchange", render);
    $("#search").addEventListener("input", () => { if (!["notes"].includes((location.hash || "").slice(1))) location.hash = "#notes"; else render(); });

    function bind(page) {
        const v = $("#view");
        v.onclick = e => {
            const t = e.target, d = k => t.dataset[k];
            const og = t.closest("[data-open-guide]"), pk = t.closest("[data-pick]"), cm = t.closest("[data-c-menu]");
            if (cm) {
                e.stopPropagation();
                const id = +cm.dataset.cMenu;
                if (courseMenu && courseMenu.id === id) { courseMenu = null; render(); return; }
                const r = cm.getBoundingClientRect(), menuH = 132, menuW = 195;
                const top = (r.bottom + menuH > window.innerHeight) ? Math.max(8, r.top - menuH) : r.bottom + 4;
                const left = Math.min(window.innerWidth - menuW - 8, Math.max(8, r.right - menuW));
                courseMenu = { id, top: Math.round(top), left: Math.round(left) };
                render(); return;
            }
            else if (d("cRename")) { e.stopPropagation(); courseMenu = null; renamingId = +d("cRename"); render(); const inp = $("#renameInput"); if (inp) { inp.focus(); inp.select(); } return; }
            else if (d("renameSave")) {
                const g = state.guides.find(x => x.id == d("renameSave"));
                const v2 = ($("#renameInput") ? $("#renameInput").value : "").trim();
                if (g && v2) { g.title = v2; g.updated = Date.now(); save("guides"); }
                renamingId = null;
            }
            else if (d("renameCancel")) { renamingId = null; }
            else if (d("cEdit")) { e.stopPropagation(); courseMenu = null; window.StudoraNotes.openEditModal(+d("cEdit")); return; }
            else if (d("cDel")) { e.stopPropagation(); courseMenu = null; if (confirm("Remove this lecture note?")) { state.guides = state.guides.filter(g => g.id != d("cDel")); save("guides"); } else return; }
            else if (d("newSg")) { courseMenu = null; window.StudoraNotes.openNewModal(d("newSg")); return; }
            else if (d("newQz")) { courseMenu = null; window.StudoraQuizzes.openCreateForCourse(d("newQz")); return; }
            else if (d("openQz")) { courseMenu = null; window.StudoraQuizzes.startQuizById(+d("openQz")); return; }
            else if (d("delCqz")) { if (confirm("Remove this quiz?")) { state.quizzes = (state.quizzes || []).filter(q => q.id != d("delCqz")); save("quizzes"); } else return; }
            else if (d("delGuide")) { if (confirm("Remove this lecture note?")) { state.guides = state.guides.filter(g => g.id != d("delGuide")); save("guides"); } else return; }
            else if (og) { courseMenu = null; window.StudoraNotes.openGuideById(+og.dataset.openGuide); return; }
            else if (d("delCourse")) {
                const c = state.courses.find(x => x.id == d("delCourse"));
                if (!confirm("Remove “" + c.name + "” and all its lecture notes and quizzes?")) return;
                state.courses = state.courses.filter(x => x !== c); state.guides = state.guides.filter(g => g.course !== c.name); state.quizzes = (state.quizzes || []).filter(q => q.course !== c.name);
                if (state.activeCourse === c.name) state.activeCourse = state.courses[0] ? state.courses[0].name : "";
                courseMenu = null;
                ["courses", "guides", "quizzes", "activeCourse"].forEach(save);
            }
            else if (d("gotoNotes")) { window.StudoraNotes.openNew(); return; }
            else if (pk) {
                state.activeCourse = state.courses.find(c => c.id == pk.dataset.pick).name; save("activeCourse");
                courseSearch = ""; courseMenu = null;
                if (page === "settings") {
            const k = store.get("apiKey", "");
            if (k) loadGeminiModels(k, $("#sModel"), $("#sModelStatus"));
        }
        if (page === "home") { location.hash = "#courses"; return; }
            }
            else if (d("delEvent")) state.events = state.events.filter(n => n.id != d("delEvent")), save("events");
            else if (d("delTask")) state.tasks = state.tasks.filter(n => n.id != d("delTask")), save("tasks");
            else if (t.id === "toggleAddCourse") { addingCourse = !addingCourse; render(); if (addingCourse && $("#cName")) $("#cName").focus(); return; }
            else if (t.id === "addCourse" && $("#cName").value.trim()) {
                const nm = $("#cName").value.trim();
                if (!state.courses.some(c => c.name.toLowerCase() === nm.toLowerCase())) { state.courses.push({ id: nextId(state.courses), name: nm }); save("courses"); }
                state.activeCourse = state.courses.find(c => c.name.toLowerCase() === nm.toLowerCase()).name; save("activeCourse");
                addingCourse = false;
            }
            else if (t.id === "addEvent" && $("#eTitle").value.trim()) { state.events.push({ id: nextId(state.events), time: $("#eTime").value || "All day", title: $("#eTitle").value.trim() }); save("events"); }
            else if (t.id === "addTask" && $("#tTitle").value.trim()) { state.tasks.push({ id: nextId(state.tasks), title: $("#tTitle").value.trim(), due: $("#tDue").value || "No date" }); save("tasks"); }
            else if (t.id === "sSave") { const k = $("#sKey").value.trim(); store.set("apiKey", k); store.set("model", $("#sModel").value.trim() || DEFAULT_MODEL); showToast("API settings saved!"); }
            else if (t.id === "sLoadModels") { loadGeminiModels(($("#sKey").value || "").trim(), $("#sModel"), $("#sModelStatus")); return; }
            else if (t.id === "sReset") { if (confirm("Delete all Studora data for this account?")) { const pr = pfx(); Object.keys(localStorage).filter(k => k.startsWith(pr)).forEach(k => localStorage.removeItem(k)); if (window.StudoraAuth && window.StudoraAuth.clearCloudData) { window.StudoraAuth.clearCloudData().finally(() => location.reload()); } else location.reload(); } return; }
            else return;
            render();
        };
        if (page === "settings") {
            const k = store.get("apiKey", "");
            if (k) loadGeminiModels(k, $("#sModel"), $("#sModelStatus"));
        }
        if (page === "home") {
            const qc = $("#qaContinue");
            if (qc) qc.onclick = () => {
                const id = +qc.dataset.contId;
                if (id) window.StudoraNotes.openGuideById(id);
                else location.hash = "#notes";
            };
            const qq = $("#qaQuiz"); if (qq) qq.onclick = () => window.StudoraQuizzes.openCreateForCourse();
            const qp = $("#qaPomo"); if (qp) qp.onclick = () => { location.hash = "#pomodoro"; };
            const qs = $("#qaSched"); if (qs) qs.onclick = () => { location.hash = "#schedule"; };
            const ht = $("#hpToggle"); if (ht) ht.onclick = togglePomo;
        }
        if (page === "courses") {
            if ($("#cName")) $("#cName").onkeydown = e => { if (e.key === "Enter") $("#addCourse").click(); };
            if ($("#renameInput")) $("#renameInput").onkeydown = e => {
                if (e.key === "Enter") { const b = $("[data-rename-save]"); if (b) b.click(); }
                else if (e.key === "Escape") { renamingId = null; render(); }
            };
            if ($("#cSearch")) $("#cSearch").oninput = e => {
                courseSearch = e.target.value;
                const pos = e.target.selectionStart;
                render();
                const el = $("#cSearch"); if (el) { el.focus(); el.setSelectionRange(pos, pos); }
            };
            if (courseMenu) setTimeout(() => { document.addEventListener("click", () => { if (courseMenu) { courseMenu = null; render(); } }, { once: true }); }, 0);
            window.StudoraNotes.bindModal();
        }
        if (page === "notes" || page === "guide") window.StudoraNotes.bind();
        if (page === "quizzes") window.StudoraQuizzes.bind();
        if (page === "schedule") window.StudoraSchedule.bind();
        if (page === "pomodoro") pomodoro();
    }

    // ---------- persistent Pomodoro timer ----------
    const PM_MAX = { focus: 180, short: 60, long: 120, cycles: 6 };
    const pomoCfg = () => {
        const c = store.get("pomoCfg", { focus: 25, short: 5, long: 15, cycles: 4 });
        if (c.cycles > 6) { c.cycles = 6; store.set("pomoCfg", c); }
        return c;
    };
    const savePomoCfg = c => store.set("pomoCfg", c);
    function pomoToday() {
        const dk = new Date().toDateString();
        const cur = store.get("pomoToday", { date: dk, minutes: 0, cycles: 0 });
        if (cur.date !== dk) { const fresh = { date: dk, minutes: 0, cycles: 0 }; store.set("pomoToday", fresh); return fresh; }
        return cur;
    }
    const initCfg = pomoCfg();
    const pomo = { left: initCfg.focus * 60, total: initCfg.focus * 60, running: false, started: false, mode: "Focus", handle: null };
    const fmtTime = s => String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
    function modeMins(mode) {
        const c = pomoCfg();
        return mode === "Short Break" ? c.short : mode === "Long Break" ? c.long : c.focus;
    }
    function syncPomoUI() {
        const txt = fmtTime(pomo.left);
        const big = $("#time"); if (big) big.textContent = txt;
        const pBtn = $("#pStart"); if (pBtn) { pBtn.textContent = pomo.running ? "⏸" : "▶"; pBtn.title = pomo.running ? "Pause" : "Start"; }
        const arc = $("#pmArc");
        if (arc) {
            const C = 2 * Math.PI * 124;
            const frac = pomo.total ? pomo.left / pomo.total : 1;
            arc.setAttribute("stroke-dashoffset", (C * (1 - frac)).toFixed(1));
        }
        const hpTime = $("#hpTime"), hpMode = $("#hpMode"), hpToggle = $("#hpToggle"), hpArc = $("#hpArc");
        if (hpTime) hpTime.textContent = txt;
        if (hpMode) hpMode.textContent = pomo.mode;
        if (hpToggle) hpToggle.textContent = pomo.running ? "⏸" : "▶";
        if (hpArc) {
            const C = 2 * Math.PI * 52;
            const frac = pomo.total ? pomo.left / pomo.total : 1;
            hpArc.setAttribute("stroke-dashoffset", (C * (1 - frac)).toFixed(1));
        }
        const navBadge = $("#navPomo");
        const sideBox = $("#sidePomo");
        const active = pomo.running || pomo.started;
        if (navBadge) {
            navBadge.textContent = txt;
            navBadge.classList.toggle("hidden", !active);
            navBadge.classList.toggle("paused", active && !pomo.running);
        }
        if (sideBox) {
            sideBox.classList.toggle("hidden", !active);
            $("#sidePomoMode").textContent = pomo.mode + (pomo.running ? "" : " (Paused)");
            $("#sidePomoTime").textContent = txt;
            $("#sidePomoToggle").textContent = pomo.running ? "Pause" : "Resume";
            const pct = pomo.total ? ((pomo.total - pomo.left) / pomo.total) * 100 : 0;
            $("#sidePomoFill").style.width = pct.toFixed(1) + "%";
        }
        document.title = pomo.running ? `${txt} · Studora` : "Studora";
    }
    function playPomoChime(toBreak) {
        try {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return;
            const ctx = new Ctx();
            const notes = toBreak ? [523.25, 659.25, 783.99] : [659.25, 523.25];
            notes.forEach((freq, i) => {
                const osc = ctx.createOscillator(), gain = ctx.createGain();
                osc.type = "sine";
                osc.frequency.value = freq;
                const t0 = ctx.currentTime + i * 0.14;
                gain.gain.setValueAtTime(0.001, t0);
                gain.gain.exponentialRampToValueAtTime(0.18, t0 + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.35);
                osc.connect(gain); gain.connect(ctx.destination);
                osc.start(t0); osc.stop(t0 + 0.36);
            });
        } catch (e) {}
    }
    function finishInterval(skipped) {
        clearInterval(pomo.handle);
        pomo.running = false; pomo.started = false;
        const cfg = pomoCfg();
        const st = pomoToday();
        const wasFocus = pomo.mode === "Focus";
        let nextMode = "Focus";
        if (wasFocus) {
            if (!skipped) {
                st.minutes += Math.round(pomo.total / 60);
                store.set("pomoToday", st);
            }
            const nextCycleNum = (st.cycles % cfg.cycles) + 1;
            nextMode = nextCycleNum >= cfg.cycles ? "Long Break" : "Short Break";
        } else {
            // Completing or skipping Short Break / Long Break advances Session Progress
            st.cycles += 1;
            store.set("pomoToday", st);
            nextMode = "Focus";
        }
        pomo.mode = nextMode;
        const m = modeMins(nextMode);
        pomo.total = m * 60; pomo.left = m * 60;
        playPomoChime(wasFocus);
        syncPomoUI();
        if ((location.hash || "").slice(1) === "pomodoro") render();
    }
    function showToast(msg) {
        let el = $("#studoraToast");
        if (!el) { el = document.createElement("div"); el.id = "studoraToast"; el.className = "toast"; document.body.appendChild(el); }
        el.textContent = msg;
        el.classList.add("show");
        clearTimeout(el._t);
        el._t = setTimeout(() => el.classList.remove("show"), 4000);
    }
    function startPomoLoop() {
        clearInterval(pomo.handle);
        pomo.running = true;
        pomo.started = true;
        pomo.handle = setInterval(() => {
            if (--pomo.left <= 0) {
                const doneMode = pomo.mode;
                finishInterval(false);
                if (doneMode === "Focus" || doneMode === "Short Break") {
                    startPomoLoop();
                    showToast(`${doneMode} complete! ${pomo.mode} started automatically.`);
                } else {
                    showToast("Long Break complete! Ready for a new Pomodoro session.");
                }
                return;
            }
            syncPomoUI();
        }, 1000);
        syncPomoUI();
    }
    function togglePomo() {
        if (pomo.running) {
            clearInterval(pomo.handle);
            pomo.running = false;
            syncPomoUI();
        } else {
            startPomoLoop();
        }
    }
    function resetPomo() {
        clearInterval(pomo.handle);
        pomo.running = false; pomo.started = false;
        pomo.left = pomo.total;
        syncPomoUI();
    }
    function setPomoMode(mode) {
        clearInterval(pomo.handle);
        pomo.running = false; pomo.started = false;
        pomo.mode = mode;
        const m = modeMins(mode);
        pomo.total = m * 60; pomo.left = m * 60;
        syncPomoUI();
        if ((location.hash || "").slice(1) === "pomodoro") render();
    }
    $("#sidePomoToggle").onclick = togglePomo;
    $("#sidePomoReset").onclick = resetPomo;

    function pomodoro() {
        document.querySelectorAll("[data-pmode]").forEach(b => b.onclick = () => setPomoMode(b.dataset.pmode));
        $("#pStart").onclick = togglePomo;
        $("#pReset").onclick = resetPomo;
        $("#pSkip").onclick = () => finishInterval(true);
        const ra = $("#pmResetAll");
        if (ra) ra.onclick = () => {
            if (!confirm("Reset today's overall Pomodoro session progress?")) return;
            clearInterval(pomo.handle);
            pomo.running = false; pomo.started = false; pomo.mode = "Focus";
            const m = modeMins("Focus");
            pomo.total = m * 60; pomo.left = m * 60;
            store.set("pomoToday", { date: new Date().toDateString(), minutes: 0, cycles: 0 });
            syncPomoUI();
            render();
        };
        const updateCfg = (key, val) => {
            const max = PM_MAX[key] || 60;
            const n = Math.min(max, Math.max(1, Math.round(+val) || 1));
            const c = pomoCfg();
            c[key] = n;
            savePomoCfg(c);
            if (!pomo.running && !pomo.started) {
                const m = modeMins(pomo.mode);
                pomo.total = m * 60; pomo.left = m * 60;
            }
            render();
        };
        $("#pmFocus").onchange = e => updateCfg("focus", e.target.value);
        $("#pmShort").onchange = e => updateCfg("short", e.target.value);
        $("#pmLong").onchange = e => updateCfg("long", e.target.value);
        $("#pmCycles").onchange = e => updateCfg("cycles", e.target.value);
        document.querySelectorAll("[data-step]").forEach(b => b.onclick = () => {
            const [k, delta] = b.dataset.step.split(":");
            updateCfg(k, pomoCfg()[k] + (+delta));
        });
    }

    // ---------- live clock & auto date refresh ----------
    function fmtDeskTime(d) {
        return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    }
    function bannerScene(kind = "home") {
        const uid = "ba_" + (kind || "home");
        return `<div class="banner-aurora" aria-hidden="true">
          <div class="ba-orb"></div>
          <svg class="ba-wave ba-w1" viewBox="0 0 1600 160" preserveAspectRatio="none">
            <defs>
              <linearGradient id="${uid}_g1" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" style="stop-color:var(--ba-c2);stop-opacity:.55"/>
                <stop offset="55%" style="stop-color:var(--ba-c1);stop-opacity:.28"/>
                <stop offset="100%" style="stop-color:var(--ba-c1);stop-opacity:0"/>
              </linearGradient>
            </defs>
            <path d="M0,95 C130,32 270,32 400,95 C530,158 670,158 800,95 C930,32 1070,32 1200,95 C1330,158 1470,158 1600,95 L1600,160 L0,160 Z" fill="url(#${uid}_g1)"/>
          </svg>
          <svg class="ba-wave ba-w2" viewBox="0 0 1600 160" preserveAspectRatio="none">
            <defs>
              <linearGradient id="${uid}_g2" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" style="stop-color:var(--ba-c3);stop-opacity:.62"/>
                <stop offset="45%" style="stop-color:var(--ba-c2);stop-opacity:.30"/>
                <stop offset="100%" style="stop-color:var(--ba-c1);stop-opacity:.02"/>
              </linearGradient>
              <linearGradient id="${uid}_s2" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" style="stop-color:var(--ba-c2);stop-opacity:.4"/>
                <stop offset="25%" style="stop-color:var(--ba-crest);stop-opacity:.95"/>
                <stop offset="50%" style="stop-color:var(--ba-c2);stop-opacity:.4"/>
                <stop offset="75%" style="stop-color:var(--ba-crest);stop-opacity:.95"/>
                <stop offset="100%" style="stop-color:var(--ba-c2);stop-opacity:.4"/>
              </linearGradient>
              <filter id="${uid}_gl" x="-5%" y="-40%" width="110%" height="180%">
                <feGaussianBlur stdDeviation="3.5" result="b"/>
                <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
              </filter>
            </defs>
            <path d="M0,112 C140,142 260,26 400,66 C540,106 660,82 800,112 C940,142 1060,26 1200,66 C1340,106 1460,82 1600,112 L1600,160 L0,160 Z" fill="url(#${uid}_g2)"/>
            <path d="M0,112 C140,142 260,26 400,66 C540,106 660,82 800,112 C940,142 1060,26 1200,66 C1340,106 1460,82 1600,112" fill="none" stroke="url(#${uid}_s2)" stroke-width="3" filter="url(#${uid}_gl)"/>
          </svg>
          <svg class="ba-wave ba-w3" viewBox="0 0 1600 160" preserveAspectRatio="none">
            <defs>
              <linearGradient id="${uid}_g3" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" style="stop-color:var(--ba-crest);stop-opacity:.35"/>
                <stop offset="65%" style="stop-color:var(--ba-c2);stop-opacity:.12"/>
                <stop offset="100%" style="stop-color:var(--ba-c1);stop-opacity:0"/>
              </linearGradient>
            </defs>
            <path d="M0,78 C150,128 280,128 400,78 C520,28 650,28 800,78 C950,128 1080,128 1200,78 C1320,28 1450,28 1600,78 L1600,160 L0,160 Z" fill="url(#${uid}_g3)"/>
            <path d="M0,78 C150,128 280,128 400,78 C520,28 650,28 800,78 C950,128 1080,128 1200,78 C1320,28 1450,28 1600,78" fill="none" style="stroke:var(--ba-crest);stroke-opacity:.55" stroke-width="1.8"/>
          </svg>
        </div>`;
    }
    let lastDateKey = new Date().toDateString();
    function updateClock() {
        const now = new Date();
        const el = $("#liveClock");
        if (el) {
            const d = now.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
            const t = now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
            el.innerHTML = `<span class="lc-date">📅 ${d}</span><span class="lc-sep"></span><span class="lc-time">${t}</span>`;
        }
        const dt = fmtDeskTime(now);
        document.querySelectorAll(".desk-clock").forEach(c => { c.textContent = dt; });
        if (window.StudoraSchedule && window.StudoraSchedule.updateNowLine) window.StudoraSchedule.updateNowLine();
        const dk = now.toDateString();
        if (dk !== lastDateKey) {
            lastDateKey = dk;
            render();
        }
    }
    setInterval(updateClock, 5000);

    function navIcon(page) {
        const el = document.querySelector(`#nav a[data-page="${page}"] svg`);
        return el ? el.outerHTML.replace('class="nav-ic"', 'class="pb-svg"') : "";
    }
    // ---------- Personalize Account (sidebar bottom-left) ----------
    const AVATAR_PRESETS = [
        "linear-gradient(135deg,#60a5fa,#a855f7)",
        "linear-gradient(135deg,#a855f7,#ec4899)",
        "linear-gradient(135deg,#22d3ee,#3b82f6)",
        "linear-gradient(135deg,#34d399,#059669)",
        "linear-gradient(135deg,#fb923c,#f43f5e)",
        "linear-gradient(135deg,#facc15,#f97316)"
    ];
    function isSafeAvatarUrl(u) {
        if (!u || typeof u !== "string" || /["'()\r\n\\]/.test(u)) return false;
        return /^https:\/\/[^\s]+$/i.test(u) || /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(u);
    }
    function applyAvatar(el, imgUrl, bg) {
        if (!el) return;
        if (isSafeAvatarUrl(imgUrl)) {
            el.style.background = `url("${imgUrl}") center / cover no-repeat`;
        } else {
            el.style.background = bg || AVATAR_PRESETS[0];
        }
    }
    function syncProfileUI() {
        const n = $("#userNameSide"), r = $("#userRoleSide"), av = $("#userAvatarSide");
        if (n) n.textContent = state.fullName;
        if (r) r.textContent = state.role || "Student";
        applyAvatar(av, state.avatar, state.avatarBg);
    }
    function openAccountModal() {
        const old = $("#accModal"); if (old) old.remove();
        let draftAvatar = state.avatar || "";
        let draftBg = state.avatarBg || AVATAR_PRESETS[0];
        const wrap = document.createElement("div");
        wrap.id = "accModal";
        const curUser = window.StudoraAuth ? window.StudoraAuth.getCurrentUser() : null;
        wrap.className = "modal-bg";
        wrap.innerHTML = `<div class="modal acc-modal">
          <div class="modal-head">
            <h3>Personalize Account</h3>
            <button class="btn ghost sm" id="accClose" type="button">✕</button>
          </div>
          ${curUser ? `<div class="acc-email-bar"><span>${esc(curUser.email)}</span><span class="acc-prov">${curUser.provider === "google" ? "Gmail" : "Email"}</span></div>` : ""}
          <div class="acc-av-row">
            <div class="acc-av-preview" id="accPreview"></div>
            <div style="flex:1;min-width:0">
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
                <label class="btn ghost sm" style="cursor:pointer;margin:0">📷 Upload Photo<input type="file" id="accFile" accept="image/*" hidden></label>
              </div>
              <div class="acc-presets">${AVATAR_PRESETS.map((g, i) =>
                  `<button type="button" class="acc-preset${!draftAvatar && draftBg === g ? " sel" : ""}" data-bg="${i}" style="background:${g}" aria-label="Avatar colour ${i + 1}"></button>`
              ).join("")}</div>
            </div>
          </div>
          <label>First name <small style="color:var(--muted)">(shown in Home greeting)</small></label>
          <input class="field" id="accFirst" value="${esc(state.name)}" placeholder="e.g. Alex">
          <label>Full name <small style="color:var(--muted)">(shown in sidebar)</small></label>
          <input class="field" id="accFull" value="${esc(state.fullName)}" placeholder="e.g. Alex Morgan">
          <label>Role / Subtitle</label>
          <input class="field" id="accRole" value="${esc(state.role || "Student")}" placeholder="e.g. Student, CS Major">
          <div style="display:flex;gap:10px;justify-content:space-between;align-items:center;margin-top:12px">
            <button class="btn del sm" id="accSignOut" type="button">↪ Sign Out / Switch</button>
            <div style="display:flex;gap:8px">
              <button class="btn ghost" id="accCancel" type="button">Cancel</button>
              <button class="btn" id="accSave" type="button">Save Profile</button>
            </div>
          </div>
        </div>`;
        document.body.appendChild(wrap);
        const prev = $("#accPreview", wrap);
        const refreshPrev = () => {
            applyAvatar(prev, draftAvatar, draftBg);
            wrap.querySelectorAll(".acc-preset").forEach((b, i) => b.classList.toggle("sel", !draftAvatar && AVATAR_PRESETS[i] === draftBg));
        };
        refreshPrev();
        const close = () => wrap.remove();
        wrap.onclick = e => { if (e.target === wrap) close(); };
        $("#accClose", wrap).onclick = close;
        $("#accCancel", wrap).onclick = close;
        const so = $("#accSignOut", wrap);
        if (so) so.onclick = () => { if (window.StudoraAuth) window.StudoraAuth.signOut(); };
        wrap.querySelectorAll(".acc-preset").forEach(b => {
            b.onclick = () => { draftAvatar = ""; draftBg = AVATAR_PRESETS[+b.dataset.bg]; refreshPrev(); };
        });
        $("#accFile", wrap).onchange = e => {
            const f = e.target.files && e.target.files[0]; if (!f) return;
            const rd = new FileReader();
            rd.onload = () => {
                const im = new Image();
                im.onload = () => {
                    const sz = 160, c = document.createElement("canvas"); c.width = sz; c.height = sz;
                    const ctx = c.getContext("2d");
                    const m = Math.min(im.width, im.height);
                    ctx.drawImage(im, (im.width - m) / 2, (im.height - m) / 2, m, m, 0, 0, sz, sz);
                    draftAvatar = c.toDataURL("image/jpeg", 0.85);
                    refreshPrev();
                };
                im.src = rd.result;
            };
            rd.readAsDataURL(f);
        };
        $("#accSave", wrap).onclick = () => {
            state.name = $("#accFirst", wrap).value.trim() || "Student";
            state.fullName = $("#accFull", wrap).value.trim() || state.name;
            state.role = $("#accRole", wrap).value.trim() || "Student";
            state.avatar = draftAvatar;
            state.avatarBg = draftBg;
            save("name"); save("fullName"); save("role"); save("avatar"); save("avatarBg");
            close();
            render();
            showToast("Account updated!");
        };
    }
    const uc = $("#userCard");
    if (uc) {
        uc.onclick = openAccountModal;
        uc.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openAccountModal(); } };
    }

    window.Studora = { state, save, store, esc, render, bannerScene, navIcon };
    applyTheme();
    updateClock();
    render();
})();
