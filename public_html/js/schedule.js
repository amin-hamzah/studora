/* Studora - Schedule module: Week / Day / Month calendar, Upcoming tasks, Mini calendar */
window.StudoraSchedule = (function () {
    "use strict";
    const S = () => window.Studora;
    const $ = (s, r = document) => r.querySelector(s);

    let view = "week"; // week | day | month
    let focus = new Date();
    let miniMonth = new Date(focus.getFullYear(), focus.getMonth(), 1);
    let taskFilter = "All";
    let evModal = null;   // null | { id?, title, date, start, end, color, repeat }
    let taskModal = null; // null | { title, category, due, urgent }

    const COLORS = {
        purple: { bg: "#281852", border: "#8b5cf6" },
        blue:   { bg: "#162a50", border: "#60a5fa" },
        green:  { bg: "#123830", border: "#34d399" },
        amber:  { bg: "#3d2a13", border: "#f59e0b" },
        pink:   { bg: "#421735", border: "#f472b6" },
        cyan:   { bg: "#123447", border: "#38bdf8" }
    };
    const CATS = {
        Assignment:   { ic: "📄", bg: "rgba(236,72,153,.22)", fg: "#f472b6" },
        Presentation: { ic: "🖥️", bg: "rgba(124,58,237,.25)", fg: "#a78bfa" },
        Submission:   { ic: "📤", bg: "rgba(244,63,94,.22)",  fg: "#fb7185" },
        Exam:         { ic: "📝", bg: "rgba(245,158,11,.22)", fg: "#fbbf24" },
        Study:        { ic: "📚", bg: "rgba(34,176,125,.22)", fg: "#34d399" },
        Others:       { ic: "📌", bg: "rgba(148,163,184,.22)", fg: "#cbd5e1" }
    };
    const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const MSHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const START_H = 8, END_H = 19;

    const pad = n => String(n).padStart(2, "0");
    const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const parseIso = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
    const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
    const startOfWeek = d => { const day = (d.getDay() + 6) % 7; return addDays(d, -day); };
    const toMins = t => { const [h, m] = (t || "09:00").split(":").map(Number); return h * 60 + (m || 0); };
    const dowMon = d => (d.getDay() + 6) % 7; // 0=Mon..6=Sun

    function calEvents() {
        const st = S().state;
        if (!st.calEvents) { st.calEvents = []; S().save("calEvents"); }
        return st.calEvents;
    }

    function eventsForDate(d) {
        const key = iso(d), dw = dowMon(d);
        return calEvents().filter(ev => ev.date === key || (ev.repeat && dowMon(parseIso(ev.date)) === dw && ev.date <= key))
            .sort((a, b) => toMins(a.start) - toMins(b.start));
    }

    function rangeLabel() {
        if (view === "day") return `${DAYS[dowMon(focus)]}, ${MSHORT[focus.getMonth()]} ${focus.getDate()}, ${focus.getFullYear()}`;
        if (view === "month") return `${MONTHS[focus.getMonth()]} ${focus.getFullYear()}`;
        const s = startOfWeek(focus), e = addDays(s, 6);
        const sameMonth = s.getMonth() === e.getMonth();
        return sameMonth
            ? `${MSHORT[s.getMonth()]} ${s.getDate()} – ${e.getDate()}, ${e.getFullYear()}`
            : `${MSHORT[s.getMonth()]} ${s.getDate()} – ${MSHORT[e.getMonth()]} ${e.getDate()}, ${e.getFullYear()}`;
    }

    function html() {
        return `<div class="sch-layout">
          <div class="sch-main">
            <div class="page-banner" style="padding:20px 24px;margin-bottom:16px">
              ${S().bannerScene("schedule")}
              <div class="pb-ic">${S().navIcon("schedule")}</div>
              <div class="pb-copy">
                <h1>Schedule</h1>
                <p>Organise your classes, tasks and study time in one place.</p>
              </div>
            </div>
            <div class="sch-bar">
              <div class="sch-views" id="schViews">
                ${[["week", "Week"], ["day", "Day"], ["month", "Month"]].map(([k, l]) =>
                  `<button class="sch-vbtn ${view === k ? "active" : ""}" data-view="${k}">${l}</button>`).join("")}
              </div>
              <div class="sch-nav">
                <button id="schPrev" title="Previous">‹</button>
                <span id="schRange">${rangeLabel()}</span>
                <button id="schNext" title="Next">›</button>
              </div>
              <div style="display:flex;gap:8px;align-items:center">
                <button class="btn ghost sm" id="schToday">Today</button>
                <button class="btn sm" id="schAddEv">＋ Add Event</button>
              </div>
            </div>
            <div class="sch-card">
              ${view === "week" ? weekHtml() : view === "day" ? dayHtml() : monthHtml()}
            </div>
          </div>
          <aside class="sch-side">
            ${upcomingHtml()}
            ${miniCalHtml()}
          </aside>
        </div>
        ${evModal ? evModalHtml() : ""}
        ${taskModal ? taskModalHtml() : ""}`;
    }

    function weekHtml() {
        const s = startOfWeek(focus), todayKey = iso(new Date());
        const days = Array.from({ length: 7 }, (_, i) => addDays(s, i));
        const hours = Array.from({ length: END_H - START_H + 1 }, (_, i) => START_H + i);
        const nowH = new Date().getHours();
        return `<div class="cal-head">
            <div class="cal-gutter"></div>
            ${days.map(d => `<div class="cal-dh ${iso(d) === todayKey ? "today" : ""}" data-jump-day="${iso(d)}">
              <div class="cal-dn">${DAYS[dowMon(d)]}</div>
              <div class="cal-dd">${MSHORT[d.getMonth()]} ${d.getDate()}</div>
            </div>`).join("")}
          </div>
          <div class="cal-scroll">
            <div class="cal-rows">
              ${hours.map(h => `<div class="cal-row">
                <div class="cal-t">${h}:00</div>
                ${days.map(d => {
                    const key = iso(d);
                    const evs = eventsForDate(d).filter(ev => Math.floor(toMins(ev.start) / 60) === h);
                    const isToday = key === todayKey;
                    return `<div class="cal-slot ${isToday ? "today-col" : ""} ${isToday && h === nowH ? "now-slot" : ""}" data-slot-date="${key}" data-slot-h="${h}">
                      ${evs.map(ev => evBlockHtml(ev)).join("")}
                    </div>`;
                }).join("")}
              </div>`).join("")}
            </div>
          </div>`;
    }

    function dayHtml() {
        const key = iso(focus), todayKey = iso(new Date()), nowH = new Date().getHours();
        const hours = Array.from({ length: END_H - START_H + 1 }, (_, i) => START_H + i);
        return `<div class="cal-head cal-head-day">
            <div class="cal-gutter"></div>
            <div class="cal-dh today"><div class="cal-dn">${DAYS[dowMon(focus)]}</div><div class="cal-dd">${MSHORT[focus.getMonth()]} ${focus.getDate()}, ${focus.getFullYear()}</div></div>
          </div>
          <div class="cal-scroll">
            <div class="cal-rows">
              ${hours.map(h => {
                  const evs = eventsForDate(focus).filter(ev => Math.floor(toMins(ev.start) / 60) === h);
                  const isNow = key === todayKey && h === nowH;
                  return `<div class="cal-row cal-row-day">
                    <div class="cal-t">${h}:00</div>
                    <div class="cal-slot ${isNow ? "now-slot" : ""}" data-slot-date="${key}" data-slot-h="${h}">
                      ${evs.map(ev => evBlockHtml(ev)).join("")}
                    </div>
                  </div>`;
              }).join("")}
            </div>
          </div>`;
    }

    function evBlockHtml(ev) {
        const { esc } = S();
        const c = COLORS[ev.color] || COLORS.purple;
        return `<div class="cal-ev" data-ev-id="${ev.id}" style="background:${c.bg};border-color:${c.border}">
          <div class="cal-ev-title">${esc(ev.title)}</div>
          <div class="cal-ev-time">${esc(ev.start)} - ${esc(ev.end)}</div>
        </div>`;
    }

    function monthHtml() {
        const { esc } = S();
        const first = new Date(focus.getFullYear(), focus.getMonth(), 1);
        const start = startOfWeek(first), todayKey = iso(new Date());
        const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
        return `<div class="mon-head">${DAYS.map(d => `<div>${d}</div>`).join("")}</div>
          <div class="mon-grid">${cells.map(d => {
              const key = iso(d), evs = eventsForDate(d), out = d.getMonth() !== focus.getMonth();
              return `<div class="mon-cell ${out ? "out" : ""} ${key === todayKey ? "today" : ""}" data-mon-day="${key}">
                <div class="mon-num">${d.getDate()}</div>
                ${evs.slice(0, 3).map(ev => {
                    const c = COLORS[ev.color] || COLORS.purple;
                    return `<div class="mon-ev" data-ev-id="${ev.id}" style="background:${c.bg};border-left:3px solid ${c.border}">${esc(ev.title)}</div>`;
                }).join("")}
                ${evs.length > 3 ? `<div class="mon-more">+${evs.length - 3} more</div>` : ""}
              </div>`;
          }).join("")}</div>`;
    }

    function updateNowLine() {
        const nowH = new Date().getHours(), todayKey = iso(new Date());
        document.querySelectorAll(".cal-slot").forEach(el => {
            el.classList.toggle("now-slot", el.dataset.slotDate === todayKey && +el.dataset.slotH === nowH);
        });
    }

    function taskDueMs(t) {
        if (t.dueIso) { const ms = Date.parse(t.dueIso); if (!isNaN(ms)) return ms; }
        return Infinity;
    }
    function sortedTasks() {
        return [...(S().state.tasks || [])].sort((a, b) => taskDueMs(a) - taskDueMs(b));
    }
    function taskStatus(t) {
        const ms = taskDueMs(t);
        if (ms !== Infinity && ms - Date.now() < 0) {
            return { passed: true, label: t.due };
        }
        return { passed: false, label: t.due };
    }

    function upcomingHtml() {
        const { esc } = S();
        const all = sortedTasks();
        const list = taskFilter === "All" ? all : all.filter(t => (t.category || "Assignment") === taskFilter);
        return `<div class="sch-box">
          <div class="sch-box-head">
            <h3><span>📅</span> Upcoming</h3>
            <select class="sch-filter" id="schTaskFilter">
              <option ${taskFilter === "All" ? "selected" : ""}>All</option>
              ${Object.keys(CATS).map(k => `<option ${taskFilter === k ? "selected" : ""}>${k}</option>`).join("")}
            </select>
          </div>
          <div class="up-list">
            ${list.map(t => {
                const catName = t.category || "Assignment";
                const cat = CATS[catName] || CATS.Assignment;
                const st = taskStatus(t);
                return `<div class="up-item" data-edit-task="${t.id}" style="cursor:pointer" title="Click to edit">
                  <div class="up-ic" style="background:${cat.bg};color:${cat.fg}">${cat.ic}</div>
                  <div class="up-mid">
                    <div class="up-title">${esc(t.title)}</div>
                    <span class="up-tag" style="background:${cat.bg};color:${cat.fg}">${esc(catName)}</span>
                  </div>
                  <div class="up-right">
                    <span class="up-due ${st.passed ? "passed" : t.urgent ? "urgent" : ""}">${esc(st.label)}</span>
                    <button class="up-del" data-del-task="${t.id}" title="Remove">✕</button>
                  </div>
                </div>`;
            }).join("") || `<div class="qzd-res-empty"><div class="qzd-res-ic" style="width:52px;height:52px;font-size:1.5rem;margin:4px auto 10px">📋</div><p class="up-empty" style="padding:0">No upcoming tasks.</p></div>`}
          </div>
          <button class="btn sch-add-task" id="schAddTask">＋ Add Task</button>
        </div>`;
    }

    function miniCalHtml() {
        const y = miniMonth.getFullYear(), m = miniMonth.getMonth();
        const first = new Date(y, m, 1), start = startOfWeek(first);
        const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
        const selKey = iso(focus), todayKey = iso(new Date());
        return `<div class="sch-box">
          <div class="sch-box-head">
            <h3><span>📅</span> ${MONTHS[m]} ${y}</h3>
            <div class="mini-nav">
              <button id="miniPrev" title="Previous month">‹</button>
              <button id="miniNext" title="Next month">›</button>
            </div>
          </div>
          <div class="mini-days">${DAYS.map(d => `<div>${d}</div>`).join("")}</div>
          <div class="mini-grid">${cells.map(d => {
              const key = iso(d), out = d.getMonth() !== m, has = eventsForDate(d).length > 0;
              return `<button class="mini-cell ${out ? "out" : ""} ${key === selKey ? "sel" : ""} ${key === todayKey ? "today" : ""}" data-mini-day="${key}">
                ${d.getDate()}${has ? "<span class='mini-dot'></span>" : ""}
              </button>`;
          }).join("")}</div>
        </div>`;
    }

    function evModalHtml() {
        const { esc } = S(), e = evModal, isEdit = !!e.id;
        return `<div class="sg-backdrop" id="evBackdrop">
          <div class="sg-modal" style="max-width:480px">
            <div class="sg-modal-head">
              <h3><span class="sg-modal-plus">${isEdit ? "✏️" : "＋"}</span> ${isEdit ? "Edit Event" : "Add Event"}</h3>
              <button class="sg-modal-close" id="closeEvModal">✕</button>
            </div>
            <div class="sg-modal-body">
              <label class="sg-modal-label">Event Title</label>
              <input class="field" id="evTitle" placeholder="e.g. Calculus Lecture" value="${esc(e.title)}">
            </div>
            <div class="sg-modal-row">
              <div><label class="sg-modal-label">Date</label><input class="field" id="evDate" type="date" value="${esc(e.date)}"></div>
              <div><label class="sg-modal-label">Color</label>
                <div class="ev-colors" id="evColors">${Object.entries(COLORS).map(([k, v]) =>
                  `<button class="ev-swatch ${e.color === k ? "sel" : ""}" data-ec="${k}" style="background:${v.border}" title="${k}"></button>`).join("")}</div>
              </div>
            </div>
            <div class="sg-modal-row">
              <div><label class="sg-modal-label">Start Time</label><input class="field" id="evStart" type="time" value="${esc(e.start)}"></div>
              <div><label class="sg-modal-label">End Time</label><input class="field" id="evEnd" type="time" value="${esc(e.end)}"></div>
            </div>
            <label class="ai-chk" style="margin-bottom:18px"><input type="checkbox" id="evRepeat" ${e.repeat ? "checked" : ""}><span>Repeat every week on this day</span></label>
            <div class="sg-modal-foot">
              ${isEdit ? `<button class="btn del" id="delEvBtn" style="margin-right:auto">Delete</button>` : ""}
              <button class="btn" id="saveEvBtn">${isEdit ? "Save Changes" : "Add Event"}</button>
            </div>
          </div>
        </div>`;
    }

    function fmtDue(dateStr, timeStr) {
        if (!dateStr) return "No date";
        const d = parseIso(dateStr);
        const dayPart = `${d.getDate()} ${MSHORT[d.getMonth()]}`;
        if (!timeStr) return dayPart;
        const [h24, m] = timeStr.split(":").map(Number);
        const ampm = h24 >= 12 ? "PM" : "AM";
        const h12 = h24 % 12 || 12;
        return `${dayPart}, ${h12}:${pad(m || 0)} ${ampm}`;
    }

    function taskModalHtml() {
        const { esc } = S(), t = taskModal, isEdit = !!t.id;
        return `<div class="sg-backdrop" id="taskBackdrop">
          <div class="sg-modal" style="max-width:460px">
            <div class="sg-modal-head">
              <h3><span class="sg-modal-plus">${isEdit ? "✏️" : "＋"}</span> ${isEdit ? "Edit Task" : "Add Task"}</h3>
              <button class="sg-modal-close" id="closeTaskModal">✕</button>
            </div>
            <div class="sg-modal-body">
              <label class="sg-modal-label">Task Title</label>
              <input class="field" id="tkTitle" placeholder="e.g. Lab Report 3" value="${esc(t.title)}">
            </div>
            <div class="sg-modal-body">
              <label class="sg-modal-label">Category</label>
              <select class="field" id="tkCat">${Object.keys(CATS).map(k => `<option ${t.category === k ? "selected" : ""}>${k}</option>`).join("")}</select>
            </div>
            <div class="sg-modal-row">
              <div><label class="sg-modal-label">Due Date</label><input class="field" id="tkDate" type="date" value="${esc(t.date)}"></div>
              <div><label class="sg-modal-label">Due Time</label><input class="field" id="tkTime" type="time" value="${esc(t.time)}"></div>
            </div>
            <label class="ai-chk" style="margin-bottom:18px"><input type="checkbox" id="tkUrgent" ${t.urgent ? "checked" : ""}><span>Mark as urgent</span></label>
            <div class="sg-modal-foot">
              ${isEdit ? `<button class="btn del" id="delTaskModalBtn" style="margin-right:auto">Delete</button>` : ""}
              <button class="btn" id="saveTaskBtn">${isEdit ? "Save Changes" : "Add Task"}</button>
            </div>
          </div>
        </div>`;
    }

    function bind() {
        const { state, save, render } = S();
        $("#schViews").onclick = e => { const v = e.target.dataset.view; if (v) { view = v; render(); } };
        $("#schPrev").onclick = () => {
            if (view === "day") focus = addDays(focus, -1);
            else if (view === "week") focus = addDays(focus, -7);
            else focus = new Date(focus.getFullYear(), focus.getMonth() - 1, 1);
            miniMonth = new Date(focus.getFullYear(), focus.getMonth(), 1);
            render();
        };
        $("#schNext").onclick = () => {
            if (view === "day") focus = addDays(focus, 1);
            else if (view === "week") focus = addDays(focus, 7);
            else focus = new Date(focus.getFullYear(), focus.getMonth() + 1, 1);
            miniMonth = new Date(focus.getFullYear(), focus.getMonth(), 1);
            render();
        };
        $("#schToday").onclick = () => {
            focus = new Date();
            miniMonth = new Date(focus.getFullYear(), focus.getMonth(), 1);
            render();
        };
        $("#schAddEv").onclick = () => {
            evModal = { title: "", date: iso(focus), start: "09:00", end: "10:30", color: "purple", repeat: false };
            render();
        };
        $("#schAddTask").onclick = () => {
            taskModal = { title: "", category: "Assignment", date: iso(focus), time: "23:59", urgent: false };
            render();
        };
        $("#schTaskFilter").onchange = e => { taskFilter = e.target.value; render(); };
        $("#miniPrev").onclick = () => { miniMonth = new Date(miniMonth.getFullYear(), miniMonth.getMonth() - 1, 1); render(); };
        $("#miniNext").onclick = () => { miniMonth = new Date(miniMonth.getFullYear(), miniMonth.getMonth() + 1, 1); render(); };

        document.querySelectorAll("[data-mini-day]").forEach(b => b.onclick = () => {
            focus = parseIso(b.dataset.miniDay);
            miniMonth = new Date(focus.getFullYear(), focus.getMonth(), 1);
            render();
        });
        document.querySelectorAll("[data-jump-day]").forEach(b => b.onclick = () => {
            focus = parseIso(b.dataset.jumpDay); view = "day"; render();
        });
        document.querySelectorAll("[data-mon-day]").forEach(c => c.onclick = e => {
            if (e.target.closest("[data-ev-id]")) return;
            focus = parseIso(c.dataset.monDay); view = "day"; render();
        });
        document.querySelectorAll("[data-slot-date]").forEach(s => s.onclick = () => {
            const h = +s.dataset.slotH;
            evModal = { title: "", date: s.dataset.slotDate, start: `${pad(h)}:00`, end: `${pad(Math.min(23, h + 1))}:30`, color: "purple", repeat: false };
            render();
        });
        document.querySelectorAll("[data-ev-id]").forEach(el => el.onclick = e => {
            e.stopPropagation();
            const ev = calEvents().find(x => x.id === +el.dataset.evId);
            if (ev) { evModal = { ...ev }; render(); }
        });
        document.querySelectorAll("[data-edit-task]").forEach(el => el.onclick = e => {
            if (e.target.closest("[data-del-task]")) return;
            const t = (state.tasks || []).find(x => x.id === +el.dataset.editTask);
            if (!t) return;
            const [dPart, tPart] = (t.dueIso || "").split("T");
            taskModal = { id: t.id, title: t.title || "", category: t.category || "Assignment", date: dPart || iso(focus), time: tPart || "23:59", urgent: !!t.urgent };
            render();
        });

        if (evModal) {
            const close = () => { evModal = null; render(); };
            $("#closeEvModal").onclick = close;
            $("#evBackdrop").onclick = e => { if (e.target.id === "evBackdrop") close(); };
            $("#evColors").onclick = e => {
                const c = e.target.dataset.ec;
                if (c) { evModal.color = c; $("#evColors").querySelectorAll(".ev-swatch").forEach(b => b.classList.toggle("sel", b.dataset.ec === c)); }
            };
            const del = $("#delEvBtn");
            if (del) del.onclick = () => {
                state.calEvents = calEvents().filter(x => x.id !== evModal.id);
                save("calEvents"); evModal = null; render();
            };
            $("#saveEvBtn").onclick = () => {
                const title = ($("#evTitle").value || "").trim();
                if (!title) { $("#evTitle").focus(); return; }
                const data = {
                    title, date: $("#evDate").value || iso(focus),
                    start: $("#evStart").value || "09:00", end: $("#evEnd").value || "10:30",
                    color: evModal.color || "purple", repeat: $("#evRepeat").checked
                };
                const list = calEvents();
                if (evModal.id) {
                    const idx = list.findIndex(x => x.id === evModal.id);
                    if (idx !== -1) list[idx] = { ...list[idx], ...data };
                } else {
                    list.push({ id: list.reduce((m, x) => Math.max(m, x.id), 0) + 1, ...data });
                }
                save("calEvents"); evModal = null; render();
            };
            $("#evTitle").focus();
        }

        if (taskModal) {
            const close = () => { taskModal = null; render(); };
            $("#closeTaskModal").onclick = close;
            $("#taskBackdrop").onclick = e => { if (e.target.id === "taskBackdrop") close(); };
            const delBtn = $("#delTaskModalBtn");
            if (delBtn) delBtn.onclick = () => {
                state.tasks = state.tasks.filter(x => x.id !== taskModal.id);
                save("tasks"); taskModal = null; render();
            };
            $("#saveTaskBtn").onclick = () => {
                const title = ($("#tkTitle").value || "").trim();
                if (!title) { $("#tkTitle").focus(); return; }
                const dVal = $("#tkDate").value, tVal = $("#tkTime").value || "23:59";
                const due = fmtDue(dVal, tVal);
                const dueIso = dVal ? `${dVal}T${tVal}` : "";
                const data = { title, category: $("#tkCat").value || "Assignment", due, dueIso, urgent: $("#tkUrgent").checked };
                if (taskModal.id) {
                    const idx = state.tasks.findIndex(x => x.id === taskModal.id);
                    if (idx !== -1) state.tasks[idx] = { ...state.tasks[idx], ...data };
                } else {
                    state.tasks.push({ id: state.tasks.reduce((m, x) => Math.max(m, x.id), 0) + 1, ...data });
                }
                save("tasks"); taskModal = null; render();
            };
            $("#tkTitle").focus();
        }
    }

    function todayRows() {
        const { esc } = S();
        const evs = eventsForDate(new Date());
        if (!evs.length) return `<p style="color:var(--muted)">No classes or events scheduled for today.</p>`;
        return evs.map(e => `<div class="h-sch-row"><span class="h-sch-time">${esc(e.start)} – ${esc(e.end)}</span><span class="h-sch-ev">${esc(e.title)}</span></div>`).join("");
    }

    return { html, bind, todayRows, updateNowLine, sortedTasks, taskStatus };
})();
