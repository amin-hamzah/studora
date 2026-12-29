(function () {
    "use strict";
    const $ = (s, r = document) => r.querySelector(s);
    const store = {
        get: (k, d) => { try { return JSON.parse(localStorage.getItem("studora." + k)) ?? d; } catch (e) { return d; } },
        set: (k, v) => localStorage.setItem("studora." + k, JSON.stringify(v))
    };
    const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

    // ---------- state ----------
    const state = {
        name: store.get("name", "Amin"),
        fullName: store.get("fullName", "Amin Hamzah"),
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
            const today = now.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
            return `
            <div class="hero"><h1>${greet}, ${esc(state.name)}</h1>
              <p>Access your courses, study tools and upcoming tasks in one place.</p><div class="books">📚</div></div>
            <div class="grid2">
              <div class="card"><div class="card-head"><h2>My Courses</h2><a class="link" href="#courses">View all →</a></div>${courseCards()}</div>
              <div class="card"><div class="card-head"><h2>Schedule</h2><a class="link" href="#schedule">View Calendar →</a></div>
                <p style="color:var(--muted);margin-bottom:14px">Today, ${today}</p>${window.StudoraSchedule.todayRows()}</div>
            </div>
            <div class="card"><div class="card-head"><h2>Upcoming</h2><a class="link" href="#schedule">View All →</a></div>${taskRows()}</div>`;
        },
        courses() {
            const ac = state.courses.find(c => c.name === state.activeCourse);
            return `<h1 class="page">Courses</h1>
            <div class="cgrid">
              <aside class="clist">
                <div class="clist-title">Your courses</div>
                <div class="cadd"><input class="field" id="cName" placeholder="Add a new course…"><button class="btn" id="addCourse">Add</button></div>
                ${state.courses.map(c => `<div class="citem ${ac && c.id === ac.id ? "sel" : ""}" data-pick="${c.id}"><strong>${esc(c.name)}</strong><small>${courseStats(c)}</small></div>`).join("")
                    || "<p class='cempty'>No courses yet. Type a name above and press Add.</p>"}
              </aside>
              <section class="cmain">${ac ? courseDetail(ac) : "<div class='cplaceholder'><h2>Pick a course</h2><p>Choose a course on the left, or add a new one, then add your lecture notes to it.</p></div>"}</section>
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
                ? `${cfg.focus} minutes of deep work`
                : pomo.mode === "Short Break"
                ? `${cfg.short} minutes to recharge`
                : `${cfg.long} minutes to rest`;
            const modeIc = pomo.mode === "Focus" ? "🎯" : pomo.mode === "Short Break" ? "☕" : "🛋️";
            const doneInCycle = todayStat.cycles % cfg.cycles;
            const shownDone = todayStat.cycles > 0 && doneInCycle === 0 ? cfg.cycles : doneInCycle;
            const goalMins = cfg.focus * cfg.cycles;
            const focusPct = Math.min(100, Math.round((todayStat.minutes / Math.max(1, goalMins)) * 100));
            const C = 2 * Math.PI * 124;
            const frac = pomo.total ? pomo.left / pomo.total : 1;
            const dashOffset = C * (1 - frac);
            return `<div class="pm-head">
              <div class="pm-head-ic">⏱️</div>
              <div>
                <h1 class="page" style="margin-bottom:2px">Pomodoro Timer</h1>
                <p style="color:var(--muted);font-size:.94rem">Stay focused, study in intervals and get more done.</p>
              </div>
            </div>
            <div class="pm-grid">
              <div class="pm-left">
                <div class="pm-hero">
                  <div class="pm-ring-wrap">
                    <svg class="pm-svg" viewBox="0 0 280 280">
                      <defs>
                        <linearGradient id="pmGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stop-color="#c084fc"/>
                          <stop offset="50%" stop-color="var(--accent)"/>
                          <stop offset="100%" stop-color="#60a5fa"/>
                        </linearGradient>
                      </defs>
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
                  <div class="pm-tabs" style="grid-template-columns:1fr">
                    <button class="pm-tab active" data-pmode="Focus">Pomodoro</button>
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
                    <div style="display:flex;align-items:center;gap:8px">
                      <span>${shownDone} / ${cfg.cycles} cycles</span>
                      <button class="btn ghost xs" id="pmResetAll" title="Reset overall session progress">↺ Reset</button>
                    </div>
                  </div>
                  <div class="pm-dots">
                    ${Array.from({ length: cfg.cycles }, (_, i) => `<div class="pm-dot ${i < shownDone ? "done" : i === shownDone && pomo.mode === "Focus" ? "cur" : ""}">${i < shownDone ? "✓" : ""}</div>`).join("")}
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
            return `<h1 class="page">Settings</h1><div class="card settings" style="max-width:520px">
              <label>First name</label><input class="field" id="sName" value="${esc(state.name)}">
              <label>Full name</label><input class="field" id="sFull" value="${esc(state.fullName)}">
              <label>Gemini API key (optional, enables real AI in Study Guides)</label><input class="field" id="sKey" type="password" value="${esc(store.get("apiKey", ""))}" placeholder="Get one free at aistudio.google.com/apikey">
              <label>AI model</label><input class="field" id="sModel" value="${esc(store.get("model", "gemini-2.5-flash"))}">
              <small style="color:var(--muted)">The key is stored only in this browser and sent only to Google's Gemini API.</small><br><br>
              <button class="btn" id="sSave">Save</button> <button class="btn del" id="sReset">Reset all data</button></div>`;
        }
    };

    let courseSearch = "";
    let courseMenu = null; // null | { id, top, left }
    let renamingId = null;
    const courseStats = c => {
        const g = state.guides.filter(x => x.course === c.name).length;
        return g + " lecture note" + (g === 1 ? "" : "s");
    };
    function courseCards(del) {
        if (!state.courses.length) return `<p style="color:var(--muted)">No courses yet. <a class="link" href="#courses">Add your first course →</a></p>`;
        return `<div class="courses">${state.courses.map(c => `<div class="course ${c.name === state.activeCourse ? "sel" : ""}" data-pick="${c.id}" style="cursor:pointer"><div><strong>${esc(c.name)}</strong>
          <div style="color:var(--muted);font-size:.85rem;margin-top:6px">${courseStats(c)}</div></div>
          ${del ? `<button class="btn del" data-del-course="${c.id}">Remove</button>` : `<span class="arrow">→</span>`}</div>`).join("")}</div>`;
    }
    function courseDetail(c) {
        const SN = window.StudoraNotes;
        const q = (courseSearch || "").toLowerCase();
        const all = state.guides.filter(g => g.course === c.name).sort((a, b) => (b.updated || b.created || 0) - (a.updated || a.created || 0));
        const guides = all.filter(g => !q || (g.title + " " + (g.body || "") + " " + (g.guide || "")).toLowerCase().includes(q));
        const catLabel = t => t === "file" ? "File" : t === "both" ? "Notes & File" : "Notes";
        const empty = t => `<div class="crow-empty">${t}</div>`;
        return `<div class="cmain-head"><div><h2>${esc(c.name)}</h2><small>${courseStats(c)}</small></div>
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
          <div class="cfoot"><button class="btn del sm" data-del-course="${c.id}">Remove this course</button></div>`;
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
        $("#userNameSide").textContent = state.fullName;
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
                if (page === "home") { location.hash = "#courses"; return; }
            }
            else if (d("delEvent")) state.events = state.events.filter(n => n.id != d("delEvent")), save("events");
            else if (d("delTask")) state.tasks = state.tasks.filter(n => n.id != d("delTask")), save("tasks");
            else if (t.id === "addCourse" && $("#cName").value.trim()) {
                const nm = $("#cName").value.trim();
                if (!state.courses.some(c => c.name.toLowerCase() === nm.toLowerCase())) { state.courses.push({ id: nextId(state.courses), name: nm }); save("courses"); }
                state.activeCourse = state.courses.find(c => c.name.toLowerCase() === nm.toLowerCase()).name; save("activeCourse");
            }
            else if (t.id === "addEvent" && $("#eTitle").value.trim()) { state.events.push({ id: nextId(state.events), time: $("#eTime").value || "All day", title: $("#eTitle").value.trim() }); save("events"); }
            else if (t.id === "addTask" && $("#tTitle").value.trim()) { state.tasks.push({ id: nextId(state.tasks), title: $("#tTitle").value.trim(), due: $("#tDue").value || "No date" }); save("tasks"); }
            else if (t.id === "sSave") { state.name = $("#sName").value || "Student"; state.fullName = $("#sFull").value || state.name; save("name"); save("fullName"); store.set("apiKey", $("#sKey").value.trim()); store.set("model", $("#sModel").value.trim() || "gemini-2.5-flash"); }
            else if (t.id === "sReset") { if (confirm("Delete all Studora data?")) { Object.keys(localStorage).filter(k => k.startsWith("studora.")).forEach(k => localStorage.removeItem(k)); location.reload(); } return; }
            else return;
            render();
        };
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
    let lastDateKey = new Date().toDateString();
    function updateClock() {
        const now = new Date();
        const el = $("#liveClock");
        if (el) {
            const d = now.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
            const t = now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
            el.textContent = `🕒 ${d} • ${t}`;
        }
        if (window.StudoraSchedule && window.StudoraSchedule.updateNowLine) window.StudoraSchedule.updateNowLine();
        const dk = now.toDateString();
        if (dk !== lastDateKey) {
            lastDateKey = dk;
            render();
        }
    }
    setInterval(updateClock, 15000);

    window.Studora = { state, save, store, esc, render };
    applyTheme();
    updateClock();
    render();
})();
