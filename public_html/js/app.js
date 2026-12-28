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
        notes: store.get("notes", []),
        guides: store.get("guides", []),
        events: store.get("events", [
            { id: 1, time: "9:00 AM – 11:00 AM", title: "CSO Lecture" },
            { id: 2, time: "2:00 PM – 4:00 PM", title: "Java Tutorial" },
            { id: 3, time: "5:00 PM – 6:00 PM", title: "Project Meeting" }]),
        tasks: store.get("tasks", [
            { id: 1, title: "CSO Lab Report 3", due: "29 Dec, 11:59 PM", urgent: true },
            { id: 2, title: "Research Presentation", due: "3 Jan, 9:00 AM" },
            { id: 3, title: "Project Final Submission", due: "10 Jan, 11:59 PM" }]),
        map: store.get("map", [
            { id: 0, text: "Studora", x: 50, y: 50, root: true },
            { id: 1, text: "Java", x: 22, y: 25 }, { id: 2, text: "CSO", x: 78, y: 25 },
            { id: 3, text: "Discrete", x: 50, y: 85 }])
    };
    const save = k => store.set(k, state[k]);
    const nextId = a => a.reduce((m, x) => Math.max(m, x.id), 0) + 1;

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
            const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short" });
            return `
            <div class="hero"><h1>Welcome, ${esc(state.name)}</h1>
              <p>Access your courses, study tools and upcoming tasks in one place.</p><div class="books">📚</div></div>
            <div class="grid2">
              <div class="card"><div class="card-head"><h2>My Courses</h2><a class="link" href="#courses">View all →</a></div>${courseCards()}</div>
              <div class="card"><div class="card-head"><h2>Schedule</h2><a class="link" href="#schedule">View Calendar →</a></div>
                <p style="color:var(--muted);margin-bottom:14px">Today, ${today}</p>${eventRows()}</div>
            </div>
            <div class="card"><div class="card-head"><h2>Upcoming</h2><a class="link" href="#schedule">View All →</a></div>${taskRows()}</div>`;
        },
        courses() {
            const mode = courseMode || (state.courses.length ? "existing" : "new");
            const ac = state.courses.find(c => c.name === state.activeCourse);
            const mb = (m, label) => `<button class="btn ${mode === m ? "" : "ghost"}" data-mode="${m}" style="flex:0;white-space:nowrap">${label}</button>`;
            return `<h1 class="page">Courses</h1>
            <p style="color:var(--muted);margin-bottom:16px">Step 1: choose a course or add a new one. Step 2: add your notes to it in the Notes section.</p>
            <div class="form-row">${mb("existing", "Use existing course")}${mb("new", "Add new course")}</div>
            ${mode === "existing"
                ? (state.courses.length ? courseCards(true) : "<p style='color:var(--muted)'>No courses yet. Choose “Add new course”.</p>")
                : `<div class="form-row"><input class="field" id="cName" placeholder="Course name (e.g. Biology 101)"><button class="btn" id="addCourse">Add course</button></div>`}
            ${ac ? courseDetail(ac) : ""}`;
        },
        guide() { return window.StudoraNotes.guideHtml(); },
        notes() { return window.StudoraNotes.html(); },
        notesOld() {
            const q = ($("#search").value || "").toLowerCase();
            const list = state.notes.filter(n => (n.title + n.body).toLowerCase().includes(q));
            return `<h1 class="page">Notes</h1>
            <div class="form-row"><input class="field" id="nTitle" placeholder="Title">
              <select class="field" id="nCourse">${state.courses.map(c => `<option>${esc(c.name)}</option>`).join("")}</select></div>
            <textarea class="field" id="nBody" placeholder="Write your note..."></textarea><br><br>
            <button class="btn" id="addNote">Save note</button><br><br>
            <div class="notes">${list.map(n => `<div class="note"><small>${esc(n.course)}</small><h3>${esc(n.title)}</h3><p>${esc(n.body)}</p>
              <button class="btn del" data-del-note="${n.id}">Delete</button></div>`).join("") || "<p>No notes yet.</p>"}</div>`;
        },
        schedule() {
            return `<h1 class="page">Schedule</h1>
            <div class="card"><div class="card-head"><h2>Today</h2></div>${eventRows(true)}
              <div class="form-row"><input class="field" id="eTime" placeholder="e.g. 3:00 PM – 4:00 PM"><input class="field" id="eTitle" placeholder="Event title"><button class="btn" id="addEvent">Add</button></div></div><br>
            <div class="card"><div class="card-head"><h2>Upcoming tasks</h2></div>${taskRows(true)}
              <div class="form-row" style="margin-top:14px"><input class="field" id="tTitle" placeholder="Task title"><input class="field" id="tDue" placeholder="Due e.g. 15 Jan, 5:00 PM"><button class="btn" id="addTask">Add</button></div></div>`;
        },
        mindmap() {
            return `<h1 class="page">Mind Map</h1>
            <div class="form-row"><input class="field" id="mText" placeholder="New idea"><button class="btn" id="addNode">Add node</button></div>
            <div class="map" id="map"><svg id="lines"></svg>${state.map.map(n => `<div class="node ${n.root ? "root" : ""}" data-id="${n.id}" style="left:${n.x}%;top:${n.y}%">${esc(n.text)}</div>`).join("")}</div>
            <p style="color:var(--muted);margin-top:10px">Drag nodes to move them. Double-click a node to delete it.</p>`;
        },
        pomodoro() {
            return `<h1 class="page">Pomodoro</h1><div class="card timer">
              <div class="modes"><button class="btn ghost" data-m="25">Focus 25</button><button class="btn ghost" data-m="5">Short 5</button><button class="btn ghost" data-m="15">Long 15</button></div>
              <div class="time" id="time">25:00</div>
              <button class="btn" id="pStart">Start</button><button class="btn ghost" id="pReset">Reset</button></div>`;
        },
        settings() {
            return `<h1 class="page">Settings</h1><div class="card settings" style="max-width:520px">
              <label>First name</label><input class="field" id="sName" value="${esc(state.name)}">
              <label>Full name</label><input class="field" id="sFull" value="${esc(state.fullName)}">
              <label>Gemini API key (optional, enables real AI in Notes)</label><input class="field" id="sKey" type="password" value="${esc(store.get("apiKey", ""))}" placeholder="Get one free at aistudio.google.com/apikey">
              <label>AI model</label><input class="field" id="sModel" value="${esc(store.get("model", "gemini-2.5-flash"))}">
              <small style="color:var(--muted)">The key is stored only in this browser and sent only to Google's Gemini API.</small><br><br>
              <button class="btn" id="sSave">Save</button> <button class="btn del" id="sReset">Reset all data</button></div>`;
        }
    };

    let courseMode = null; // "existing" | "new"
    const courseStats = c => {
        const n = state.notes.filter(x => x.course === c.name).length, g = state.guides.filter(x => x.course === c.name).length;
        return n + " note" + (n === 1 ? "" : "s") + " · " + g + " guide" + (g === 1 ? "" : "s");
    };
    function courseCards(del) {
        if (!state.courses.length) return `<p style="color:var(--muted)">No courses yet. <a class="link" href="#courses">Add your first course →</a></p>`;
        return `<div class="courses">${state.courses.map(c => `<div class="course ${c.name === state.activeCourse ? "sel" : ""}" data-pick="${c.id}" style="cursor:pointer"><div><strong>${esc(c.name)}</strong>
          <div style="color:var(--muted);font-size:.85rem;margin-top:6px">${courseStats(c)}</div></div>
          ${del ? `<button class="btn del" data-del-course="${c.id}">Remove</button>` : `<span class="arrow">→</span>`}</div>`).join("")}</div>`;
    }
    function courseDetail(c) {
        const notes = state.notes.filter(n => n.course === c.name), guides = state.guides.filter(g => g.course === c.name);
        return `<h2 style="margin:30px 0 12px">${esc(c.name)}</h2>
          <div class="form-row"><button class="btn" data-goto-notes="1" style="flex:0;white-space:nowrap">＋ Add / update notes</button></div>
          <h3 style="margin:18px 0 6px">Notes</h3>
          ${notes.map(n => `<div class="nrow"><div><strong>${esc(n.title)}</strong><div class="snip">${(n.body || "").trim() ? (n.body.trim().split(/\s+/).length + " words") : "empty"}</div></div>
            <button class="btn ghost" data-open-note="${n.id}">Open</button></div>`).join("") || "<p style='color:var(--muted)'>No notes yet. Use “Add / update notes”.</p>"}
          <h3 style="margin:22px 0 10px">Study guides</h3>
          ${guides.length ? `<div class="courses">${guides.map(g => `<div class="course" data-open-guide="${g.id}" style="cursor:pointer"><strong>${esc(g.title)}</strong>
            <button class="btn del" data-del-guide="${g.id}">Remove</button></div>`).join("")}</div>` : "<p style='color:var(--muted)'>No study guides saved yet. Generate one from a note.</p>"}`;
    }
    function eventRows(del) {
        return state.events.map(e => `<div class="row"><span class="time">${esc(e.time)}</span><span class="ev">${esc(e.title)}</span>${del ? `<button class="btn del" data-del-event="${e.id}">✕</button>` : ""}</div>`).join("");
    }
    function taskRows(del) {
        return state.tasks.map(t => `<div class="up"><span>📅 &nbsp;${esc(t.title)}</span><span class="due ${t.urgent ? "urgent" : ""}">${esc(t.due)}
          ${del ? `<button class="btn del" data-del-task="${t.id}">✕</button>` : ""}</span></div>`).join("");
    }

    // ---------- router ----------
    let timerHandle = null;
    function render() {
        const page = (location.hash || "#home").slice(1);
        const key = pages[page] ? page : "home";
        clearInterval(timerHandle);
        $("#view").innerHTML = pages[key]();
        document.querySelectorAll("#nav a").forEach(a => a.classList.toggle("active", a.dataset.page === (key === "guide" ? "courses" : key)));
        $("#userNameSide").textContent = state.fullName;
        bind(key);
    }
    window.addEventListener("hashchange", render);
    $("#search").addEventListener("input", () => { if (!["notes"].includes((location.hash || "").slice(1))) location.hash = "#notes"; else render(); });

    function bind(page) {
        const v = $("#view");
        v.onclick = e => {
            const t = e.target, d = k => t.dataset[k];
            const og = t.closest("[data-open-guide]"), pk = t.closest("[data-pick]");
            if (d("delGuide")) { if (confirm("Remove this study guide?")) { state.guides = state.guides.filter(g => g.id != d("delGuide")); save("guides"); } else return; }
            else if (og) { window.StudoraNotes.openGuideById(+og.dataset.openGuide); return; }
            else if (d("delCourse")) {
                const c = state.courses.find(x => x.id == d("delCourse"));
                if (!confirm("Remove “" + c.name + "” and all its notes and study guides?")) return;
                state.courses = state.courses.filter(x => x !== c); state.notes = state.notes.filter(n => n.course !== c.name); state.guides = state.guides.filter(g => g.course !== c.name);
                if (state.activeCourse === c.name) state.activeCourse = state.courses[0] ? state.courses[0].name : "";
                ["courses", "notes", "guides", "activeCourse"].forEach(save);
            }
            else if (d("openNote")) { window.StudoraNotes.openNote(+d("openNote")); return; }
            else if (d("gotoNotes")) { location.hash = "#notes"; return; }
            else if (d("mode")) courseMode = d("mode");
            else if (pk) {
                state.activeCourse = state.courses.find(c => c.id == pk.dataset.pick).name; save("activeCourse"); courseMode = "existing";
                if (page === "home") { location.hash = "#courses"; return; }
            }
            else if (d("delNote")) state.notes = state.notes.filter(n => n.id != d("delNote")), save("notes");
            else if (d("delEvent")) state.events = state.events.filter(n => n.id != d("delEvent")), save("events");
            else if (d("delTask")) state.tasks = state.tasks.filter(n => n.id != d("delTask")), save("tasks");
            else if (t.id === "addCourse" && $("#cName").value.trim()) {
                const nm = $("#cName").value.trim();
                if (!state.courses.some(c => c.name.toLowerCase() === nm.toLowerCase())) { state.courses.push({ id: nextId(state.courses), name: nm }); save("courses"); }
                state.activeCourse = state.courses.find(c => c.name.toLowerCase() === nm.toLowerCase()).name; save("activeCourse"); courseMode = "existing";
            }
            else if (t.id === "addNote" && $("#nTitle").value.trim()) { state.notes.push({ id: nextId(state.notes), title: $("#nTitle").value.trim(), body: $("#nBody").value, course: $("#nCourse").value }); save("notes"); }
            else if (t.id === "addEvent" && $("#eTitle").value.trim()) { state.events.push({ id: nextId(state.events), time: $("#eTime").value || "All day", title: $("#eTitle").value.trim() }); save("events"); }
            else if (t.id === "addTask" && $("#tTitle").value.trim()) { state.tasks.push({ id: nextId(state.tasks), title: $("#tTitle").value.trim(), due: $("#tDue").value || "No date" }); save("tasks"); }
            else if (t.id === "addNode" && $("#mText").value.trim()) { state.map.push({ id: nextId(state.map), text: $("#mText").value.trim(), x: 20 + Math.random() * 60, y: 20 + Math.random() * 60 }); save("map"); }
            else if (t.id === "sSave") { state.name = $("#sName").value || "Student"; state.fullName = $("#sFull").value || state.name; save("name"); save("fullName"); store.set("apiKey", $("#sKey").value.trim()); store.set("model", $("#sModel").value.trim() || "gemini-2.5-flash"); }
            else if (t.id === "sReset") { if (confirm("Delete all Studora data?")) { Object.keys(localStorage).filter(k => k.startsWith("studora.")).forEach(k => localStorage.removeItem(k)); location.reload(); } return; }
            else return;
            render();
        };
        if (page === "courses" && $("#cName")) $("#cName").onkeydown = e => { if (e.key === "Enter") $("#addCourse").click(); };
        if (page === "notes") window.StudoraNotes.bind();
        if (page === "guide") window.StudoraNotes.guideBind();
        if (page === "pomodoro") pomodoro();
        if (page === "mindmap") mindmap();
    }

    function pomodoro() {
        let left = 25 * 60, running = false;
        const show = () => $("#time").textContent = String(Math.floor(left / 60)).padStart(2, "0") + ":" + String(left % 60).padStart(2, "0");
        document.querySelectorAll("[data-m]").forEach(b => b.onclick = () => { left = b.dataset.m * 60; show(); });
        $("#pStart").onclick = () => {
            running = !running; $("#pStart").textContent = running ? "Pause" : "Start";
            clearInterval(timerHandle);
            if (running) timerHandle = setInterval(() => { if (--left <= 0) { clearInterval(timerHandle); left = 0; alert("Time is up!"); } show(); }, 1000);
        };
        $("#pReset").onclick = () => { left = 25 * 60; show(); };
    }

    function mindmap() {
        const map = $("#map"), svg = $("#lines");
        const lines = () => {
            const r = map.getBoundingClientRect(), c = state.map[0];
            svg.innerHTML = state.map.slice(1).map(n => `<line x1="${c.x / 100 * r.width}" y1="${c.y / 100 * r.height}" x2="${n.x / 100 * r.width}" y2="${n.y / 100 * r.height}" stroke="var(--accent)" stroke-width="2" opacity=".6"/>`).join("");
        };
        lines();
        map.querySelectorAll(".node").forEach(el => {
            const n = state.map.find(x => x.id == el.dataset.id);
            el.ondblclick = () => { if (!n.root) { state.map = state.map.filter(x => x !== n); save("map"); render(); } };
            el.onpointerdown = e => {
                el.setPointerCapture(e.pointerId);
                el.onpointermove = ev => {
                    const r = map.getBoundingClientRect();
                    n.x = Math.min(97, Math.max(3, (ev.clientX - r.left) / r.width * 100));
                    n.y = Math.min(95, Math.max(5, (ev.clientY - r.top) / r.height * 100));
                    el.style.left = n.x + "%"; el.style.top = n.y + "%"; lines();
                };
                el.onpointerup = () => { el.onpointermove = null; save("map"); };
            };
        });
    }

    window.Studora = { state, save, store, esc, render };
    applyTheme();
    render();
})();
