/* Studora - Quizzes dashboard & interactive MCQ runner */
window.StudoraQuizzes = (function () {
    "use strict";
    const S = () => window.Studora;
    const $ = (s, r = document) => r.querySelector(s);

    const STOP = new Set(("a about above after again all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its just me more most my no nor not now of off on once only or other our out over own same she should so some such than that the their them then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours may might must shall many much one two use used using like").split(" "));
    const ICONS = [
        { ic: "🧪", bg: "rgba(124,58,237,.22)", fg: "#a78bfa" },
        { ic: "📖", bg: "rgba(59,130,246,.22)", fg: "#60a5fa" },
        { ic: "⚛️", bg: "rgba(34,176,125,.22)", fg: "#34d399" },
        { ic: "</>", bg: "rgba(245,158,11,.22)", fg: "#fbbf24" },
        { ic: "📐", bg: "rgba(236,72,153,.22)", fg: "#f472b6" }
    ];

    let subTab = "all"; // all | course | results
    let searchQ = "";
    let createModal = null; // null | { course, scope: "overall" | "specific", selectedIds: [], count, diff }
    let activeId = null;    // currently open quiz id (runner mode)
    let busy = false;
    let qzSel = "";
    let qzAiExpanded = false;

    const quizzes = () => { const st = S().state; if (!st.quizzes) { st.quizzes = []; S().save("quizzes"); } return st.quizzes; };
    const results = () => { const st = S().state; if (!st.quizResults) { st.quizResults = []; S().save("quizResults"); } return st.quizResults; };
    const hasKey = () => !!S().store.get("apiKey", "");
    const iconFor = i => ICONS[i % ICONS.length];

    async function callAI(prompt) {
        const key = S().store.get("apiKey", "");
        const model = S().store.get("model", "gemini-3.5-flash-lite");
        const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent", {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": key },
            body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 4096 } })
        });
        const j = await r.json();
        if (!r.ok) throw new Error((j.error && j.error.message) || ("HTTP " + r.status));
        const parts = j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts;
        return parts ? parts.map(p => p.text).join("") : "";
    }

    function shuffle(arr) {
        const a = [...arr];
        for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
        return a;
    }

    function localGenerate(text, title, count, pastPaperText) {
        const clean = (text || "").replace(/^=== .+? ===$/gm, "").replace(/^--- .+? ---$/gm, "").replace(/^#+\s*/gm, "").replace(/\*\*/g, "");
        const sents = clean.split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(s => s.length >= 25 && s.length <= 260);
        const wordFreq = {};
        sents.forEach(s => {
            (s.match(/\b[A-Za-z][A-Za-z'-]{3,}\b/g) || []).forEach(w => {
                const lw = w.toLowerCase();
                if (!STOP.has(lw)) wordFreq[lw] = (wordFreq[lw] || 0) + 1;
            });
        });
        // Boost terms that also appear in the uploaded past paper so questions emphasize past-paper topics
        const ppWords = new Set();
        if (pastPaperText) {
            (pastPaperText.match(/\b[A-Za-z][A-Za-z'-]{3,}\b/g) || []).forEach(w => {
                const lw = w.toLowerCase();
                if (!STOP.has(lw)) { ppWords.add(lw); if (wordFreq[lw]) wordFreq[lw] += 3; }
            });
        }
        const pool = Object.entries(wordFreq).sort((a, b) => b[1] - a[1]).map(e => e[0]);
        if (!sents.length || pool.length < 4) throw new Error("Not enough text in this lecture note to generate a quiz. Add more notes or upload a file first.");
        const orderedSents = pastPaperText
            ? [...sents].sort((a, b) => {
                const score = s => (s.match(/\b[A-Za-z][A-Za-z'-]{3,}\b/g) || []).filter(w => ppWords.has(w.toLowerCase())).length;
                return score(b) - score(a);
            })
            : shuffle(sents);
        const qs = [], used = new Set();
        for (const s of orderedSents) {
            if (qs.length >= count) break;
            if (used.has(s)) continue;
            const cands = (s.match(/\b[A-Za-z][A-Za-z'-]{3,}\b/g) || []).filter(w => !STOP.has(w.toLowerCase()));
            if (!cands.length) continue;
            cands.sort((a, b) => (wordFreq[b.toLowerCase()] || 0) - (wordFreq[a.toLowerCase()] || 0) || b.length - a.length);
            const target = cands[0], tLow = target.toLowerCase();
            const distractors = shuffle(pool.filter(w => w !== tLow && !w.includes(tLow) && !tLow.includes(w))).slice(0, 3);
            if (distractors.length < 3) continue;
            const cap = w => target[0] === target[0].toUpperCase() ? w[0].toUpperCase() + w.slice(1) : w;
            const opts = shuffle([target, ...distractors.map(cap)]);
            const blanked = s.replace(new RegExp("\\b" + target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b"), "______");
            const prefix = pastPaperText ? "Based on exam-style concepts, complete the statement: " : "Fill in the blank: ";
            qs.push({ q: prefix + blanked, options: opts, answer: opts.indexOf(target), explain: "From your notes: “" + s + "”" });
            used.add(s);
        }
        if (!qs.length) throw new Error("Could not build questions from this text. Add more detailed notes.");
        return qs;
    }

    async function aiGenerate(text, title, count, diff, pastPaperText) {
        const clipped = text.length > 22000 ? text.slice(0, 22000) : text;
        const ppClipped = pastPaperText ? pastPaperText.slice(0, 14000) : "";
        const styleBlock = ppClipped
            ? `PAST PAPER STYLE REFERENCE (HIGH PRIORITY FOR STYLE):\n` +
              `Carefully analyze the past exam paper below and HEAVILY replicate its exact question style, phrasing, exam tone, structure, difficulty feel, and distractor style (e.g., scenario/application wording, notation, "Which of the following...", multi-step reasoning, etc.).\n` +
              `IMPORTANT: While closely mirroring the past paper's style and emphasis, every question and answer MUST stay 100% faithful to the student's LECTURE NOTES below — do not test content not covered in the lecture notes.\n\n` +
              `PAST PAPER:\n${ppClipped}\n\n`
            : "";
        const raw = await callAI(
            `Create a ${count}-question multiple-choice quiz (${diff} difficulty) about "${title}".\n` +
            styleBlock +
            `Return ONLY valid JSON (no markdown fences, no extra text) as an array of objects:\n` +
            `[{"q":"Question text","options":["Option A","Option B","Option C","Option D"],"answer":0,"explain":"Short clear explanation"}]\n` +
            `where "answer" is the 0-based index (0-3) of the correct option.\n\nLECTURE NOTES:\n${clipped}`
        );
        const m = raw.match(/\[[\s\S]*\]/);
        if (!m) throw new Error("AI returned an unexpected format. Please try again.");
        const parsed = JSON.parse(m[0]);
        const valid = parsed.filter(x => x && x.q && Array.isArray(x.options) && x.options.length === 4 && Number.isInteger(x.answer) && x.answer >= 0 && x.answer < 4);
        if (!valid.length) throw new Error("AI did not return valid questions. Please try again.");
        return valid.slice(0, count);
    }

    // ---------- views ----------
    function html() {
        // Remove any legacy auto-placeholder quizzes with no generated questions
        const st = S().state;
        if ((st.quizzes || []).some(q => q.auto && (!q.questions || !q.questions.length))) {
            st.quizzes = st.quizzes.filter(q => !q.auto || (q.questions && q.questions.length));
            S().save("quizzes");
        }
        const active = activeId ? quizzes().find(q => q.id === activeId) : null;
        if (active && active.questions && active.questions.length) return runnerHtml(active);
        activeId = null;

        const { esc } = S();
        const res = results();
        const taken = res.length;
        const avg = taken ? Math.round(res.reduce((a, r) => a + r.pct, 0) / taken) : 0;
        const passed = res.filter(r => r.pct >= 50).length;
        const weekAgo = Date.now() - 7 * 86400000;
        const thisWeek = res.filter(r => (r.ts || 0) >= weekAgo).length;

        const allQz = [...quizzes()].sort((a, b) => (b.created || 0) - (a.created || 0));
        const inProg = allQz.find(q => q.progress && !q.progress.done && Object.keys(q.progress.answers || {}).length > 0);
        const recentRes = [...res].sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, 5);

        return `<div class="page-banner">
          ${S().bannerScene("quizzes")}
          <div class="pb-ic">${S().navIcon("quizzes")}</div>
          <div class="pb-copy">
            <h1>Quizzes</h1>
            <p>Practice what you've learned and test your understanding.</p>
          </div>
        </div>
        <div class="qzd-bar">
          <div class="qzd-tabs" id="qzSubTabs">
            <button class="qzd-tab ${subTab === "all" ? "active" : ""}" data-sub="all">All Quizzes</button>
            <button class="qzd-tab ${subTab === "course" ? "active" : ""}" data-sub="course">📂 By Course</button>
            <button class="qzd-tab ${subTab === "results" ? "active" : ""}" data-sub="results">📊 My Results</button>
          </div>
          <button class="btn" id="openCreateQz">＋ Create Quiz</button>
        </div>

        <div class="qzd-grid">
          <div class="qzd-main">
            <div class="qzd-stats">
              <div class="qzd-stat"><div class="qzd-stat-ic" style="background:rgba(124,58,237,.2);color:#a78bfa">🎯</div><div><strong>${taken}</strong><span>Quizzes Taken</span></div></div>
              <div class="qzd-stat"><div class="qzd-stat-ic" style="background:rgba(59,130,246,.2);color:#60a5fa">📊</div><div><strong>${avg}%</strong><span>Average Score</span></div></div>
              <div class="qzd-stat"><div class="qzd-stat-ic" style="background:rgba(34,176,125,.2);color:#34d399">✓</div><div><strong>${passed}</strong><span>Passed</span></div></div>
              <div class="qzd-stat"><div class="qzd-stat-ic" style="background:rgba(168,85,247,.2);color:#c084fc">📅</div><div><strong>${thisWeek}</strong><span>This Week</span></div></div>
            </div>

            ${subTab === "results" ? resultsViewHtml(res) : subTab === "course" ? byCourseHtml(allQz) : allQuizzesHtml(allQz)}
          </div>

          <aside class="qzd-side">
            <div class="qzd-box">
              <h3 class="qzd-box-title"><span class="qzd-play-ic">▶</span> Continue Quiz</h3>
              ${inProg ? (() => {
                  const ansCount = Object.keys(inProg.progress.answers || {}).length;
                  const total = inProg.questions.length;
                  const pct = Math.round((ansCount / total) * 100);
                  return `<div class="qzd-cont" data-start-qz="${inProg.id}">
                    <div class="qzd-cont-top">
                      <div class="qzd-ic-sm">📄</div>
                      <div class="qzd-cont-mid">
                        <div class="qzd-cont-title">${esc(inProg.title)}</div>
                        <div class="qzd-cont-sub">${esc(inProg.course)} • ${ansCount}/${total} answered</div>
                      </div>
                      <span class="qzd-chev">›</span>
                    </div>
                    <div class="qzd-cont-prog">
                      <div class="qzd-prog-track"><div style="width:${pct}%"></div></div>
                      <span>${pct}%</span>
                    </div>
                  </div>`;
              })() : `<p class="qz-muted">No quiz in progress yet. Start a quiz to track your progress here.</p>`}
            </div>

            <div class="qzd-box">
              <div class="qzd-box-head">
                <h3 class="qzd-box-title">📊 Recent Results</h3>
                ${res.length ? `<button class="link" id="viewAllRes" style="font-size:.86rem">View All</button>` : ""}
              </div>
              <div class="qzd-rlist">
                ${recentRes.map((r, i) => {
                    const ic = iconFor(i);
                    const cls = r.pct >= 70 ? "good" : r.pct >= 50 ? "mid" : "low";
                    return `<div class="qzd-ritem">
                      <div class="qzd-ic-sm" style="background:${ic.bg};color:${ic.fg}">${ic.ic}</div>
                      <div class="qzd-cont-mid">
                        <div class="qzd-cont-title">${esc(r.title)}</div>
                        <div class="qzd-cont-sub">${esc(r.course)}</div>
                      </div>
                      <strong class="qzd-rpct ${cls}">${r.pct}%</strong>
                    </div>`;
                }).join("") || `<div class="qzd-res-empty"><p class="qz-muted">Complete a quiz to see your results here.</p><div class="qzd-res-ic">📋</div></div>`}
              </div>
            </div>
          </aside>
        </div>
        ${createModal ? createModalHtml() : ""}`;
    }

    function quizRowHtml(q, i) {
        const { esc } = S(), ic = iconFor(i);
        const inProg = q.progress && !q.progress.done && Object.keys(q.progress.answers || {}).length > 0;
        return `<div class="qzd-row">
          <div class="qzd-ic" style="background:${ic.bg};color:${ic.fg}">${ic.ic}</div>
          <div class="qzd-row-mid">
            <div class="qzd-row-title">${esc(q.title)}</div>
            <div class="qzd-row-sub">${esc(q.course)} • ${q.questions.length} questions • ${q.mins || Math.max(10, Math.round(q.questions.length * 1.5))} min${q.pastPaper ? ` • <span class="cat-badge">Past-paper style</span>` : ""}</div>
          </div>
          <div class="qzd-row-btns">
            <button class="btn sm" data-start-qz="${q.id}">${inProg ? "Resume" : "Start Quiz"}</button>
            <button class="up-del" data-del-qz="${q.id}" title="Delete quiz">✕</button>
          </div>
        </div>`;
    }

    function allQuizzesHtml(allQz) {
        const { esc } = S(), q = searchQ.toLowerCase();
        const list = allQz.filter(x => !q || (x.title + " " + x.course).toLowerCase().includes(q));
        return `<div class="qzd-panel">
            <h2 class="qzd-panel-title"><span>📚</span> Available Quizzes</h2>
            <input class="field qzd-search-full" id="qzSearch" type="search" placeholder="🔍 Search quizzes..." value="${esc(searchQ)}">
            <div class="qzd-cards">
              ${list.map((x, i) => quizRowHtml(x, i)).join("") || `<div class="qzd-empty">${allQz.length ? "No matching quizzes found." : "No quizzes yet. Click <b>＋ Create Quiz</b> to generate one from your lecture notes!"}</div>`}
            </div>
          </div>`;
    }

    function byCourseHtml(allQz) {
        const { state, esc } = S();
        const courseNames = [...new Set([...(state.courses || []).map(c => c.name), ...allQz.map(q => q.course)])];
        if (!courseNames.length) return `<div class="qzd-list"><div class="qzd-empty">No courses yet. Add a course in <a class="link" href="#courses">Courses</a> first.</div></div>`;
        return courseNames.map(cname => {
            const list = allQz.filter(q => q.course === cname);
            return `<div class="qzd-sec-head" style="margin-top:6px">
                <h2>${esc(cname)} <span class="pill-count">${list.length}</span></h2>
                <button class="btn ghost sm" data-create-for="${esc(cname)}">＋ Create Quiz</button>
              </div>
              <div class="qzd-list" style="margin-bottom:18px">
                ${list.map((x, i) => quizRowHtml(x, i)).join("") || `<div class="qzd-empty">No quizzes in ${esc(cname)} yet.</div>`}
              </div>`;
        }).join("");
    }

    function resultsViewHtml(res) {
        const { esc } = S();
        const sorted = [...res].sort((a, b) => (b.ts || 0) - (a.ts || 0));
        return `<div class="qzd-sec-head"><h2>My Results</h2></div>
          <div class="qzd-list">
            ${sorted.map((r, i) => {
                const ic = iconFor(i), cls = r.pct >= 70 ? "good" : r.pct >= 50 ? "mid" : "low";
                const dt = r.ts ? new Date(r.ts).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "Today";
                return `<div class="qzd-row">
                  <div class="qzd-ic" style="background:${ic.bg};color:${ic.fg}">${ic.ic}</div>
                  <div class="qzd-row-mid">
                    <div class="qzd-row-title">${esc(r.title)}</div>
                    <div class="qzd-row-sub">${esc(r.course)} • ${r.score}/${r.total} correct • ${dt}</div>
                  </div>
                  <strong class="qzd-rpct ${cls}" style="font-size:1.05rem">${r.pct}%</strong>
                </div>`;
            }).join("") || `<div class="qzd-empty">You haven't completed any quizzes yet.</div>`}
          </div>`;
    }

    function createModalHtml() {
        const { state, esc } = S(), m = createModal;
        const courses = state.courses || [];
        const guides = (state.guides || []).filter(g => g.course === m.course);
        const hasCourses = courses.length > 0;
        const allSelected = guides.length > 0 && guides.every(g => m.selectedIds.includes(g.id));
        return `<div class="sg-backdrop" id="qzBackdrop">
          <div class="sg-modal qzm-modal" role="dialog" aria-modal="true">
            <div class="sg-modal-head" style="margin-bottom:4px">
              <h3><span>✨</span> Create Quiz</h3>
              <button class="sg-modal-close" id="closeQzModal">✕</button>
            </div>
            <p class="qz-muted" style="margin-bottom:20px">Generate a quiz from your course materials.</p>

            ${!hasCourses
              ? `<p class="qz-muted" style="margin-bottom:18px">Add a course and lecture notes in <a class="link" href="#courses">Courses</a> first.</p>
                 <div class="sg-modal-foot"><a class="btn" href="#courses">Go to Courses</a></div>`
              : `
              <div class="qzm-step"><span class="qzm-num">1</span> Select Course</div>
              <select class="field qzm-select" id="cmCourse">${courses.map(c => `<option ${c.name === m.course ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select>

              <div class="qzm-step"><span class="qzm-num">2</span> Choose Content</div>
              <div class="qzm-scopes">
                <button class="qzm-scope ${m.scope === "overall" ? "active" : ""}" data-scope="overall">
                  <div class="qzm-scope-ic">📚</div>
                  <div class="qzm-scope-txt">
                    <strong>Overall Course</strong>
                    <small>Include all lecture notes and study guides</small>
                  </div>
                  <span class="qzm-radio ${m.scope === "overall" ? "on" : ""}"></span>
                </button>
                <button class="qzm-scope ${m.scope === "specific" ? "active" : ""}" data-scope="specific">
                  <div class="qzm-scope-ic">📄</div>
                  <div class="qzm-scope-txt">
                    <strong>Specific Lecture Notes</strong>
                    <small>Choose one or more lecture notes</small>
                  </div>
                  <span class="qzm-radio ${m.scope === "specific" ? "on" : ""}"></span>
                </button>
              </div>

              ${m.scope === "specific" ? `<div class="qzm-checklist">
                ${guides.length ? `
                  <label class="qzm-chk-all">
                    <input type="checkbox" id="cmAllNotes" ${allSelected ? "checked" : ""}>
                    <span>All Lecture Notes</span>
                    <small>(${guides.length})</small>
                  </label>
                  <div class="qzm-chk-list">
                    ${guides.map(g => {
                        const on = m.selectedIds.includes(g.id);
                        return `<label class="qzm-chk-row ${on ? "on" : ""}">
                          <input type="checkbox" data-cm-note="${g.id}" ${on ? "checked" : ""}>
                          <span class="qzm-note-ic">📄</span>
                          <span>${esc(g.title || "Untitled")}</span>
                        </label>`;
                    }).join("")}
                  </div>
                ` : `<div class="qzm-chk-empty">No lecture notes in ${esc(m.course)} yet. Add notes in <a class="link" href="#courses">Courses</a> first.</div>`}
              </div>` : (!guides.length ? `<div class="qzm-chk-empty" style="margin-bottom:16px">No lecture notes in ${esc(m.course)} yet. Add notes in <a class="link" href="#courses">Courses</a> first.</div>` : "")}

              <div class="qzm-bottom-grid">
                <div>
                  <div class="qzm-step"><span class="qzm-num">3</span> Number of Questions</div>
                  <div class="qz-pills" id="cmCounts">${[5, 10, 15, 20, 25].map(n => `<button class="qz-pill ${m.count === n ? "active" : ""}" data-mc="${n}">${n}</button>`).join("")}</div>
                </div>
                <div>
                  <div class="qzm-step"><span class="qzm-num">4</span> Difficulty</div>
                  <div class="qz-pills" id="cmDiffs">${["Easy", "Medium", "Hard"].map(d => `<button class="qz-pill ${m.diff === d ? "active" : ""}" data-md="${d}">${d}</button>`).join("")}</div>
                </div>
              </div>

              <div class="qzm-step"><span class="qzm-num">5</span> Past Paper Style <small style="color:var(--muted);font-weight:500">(Optional)</small></div>
              <label class="qzm-pp-drop" for="cmPastPaper">
                <span>📄 Upload past exam paper (PDF, DOCX, PPTX, TXT)</span>
                <small>Matches the past paper's style & phrasing while staying true to your lecture notes</small>
                <input type="file" id="cmPastPaper" multiple hidden accept=".pdf,.pptx,.docx,.txt,.md,.rtf,text/*">
              </label>
              ${(m.pastPapers || []).length ? `<div class="sg-mfiles" style="margin-top:8px">${m.pastPapers.map((f, i) => `<div class="file-chip"><span>📝 ${esc(f.name)}</span><button class="btn del xs" data-rm-pp="${i}" title="Remove">✕</button></div>`).join("")}</div>` : ""}

              <div class="sg-modal-foot" style="margin-top:20px">
                <span id="cmStatus" style="color:var(--muted);font-size:.86rem;flex:1">${hasKey() ? "🟢 Gemini AI" : "⚪ Offline mode"}</span>
                <button class="btn ghost" id="cancelQzModal">Cancel</button>
                <button class="btn" id="cmGen" ${!guides.length || busy ? "disabled" : ""}>${busy ? "Generating…" : "✨ Generate Quiz"}</button>
              </div>
            `}
          </div>
        </div>`;
    }

    function runnerHtml(qz) {
        const { esc } = S();
        const prog = qz.progress || (qz.progress = { idx: 0, answers: {}, done: false });
        const total = qz.questions.length;
        if (prog.done) {
            const correct = qz.questions.reduce((acc, q, i) => acc + (prog.answers[i] === q.answer ? 1 : 0), 0);
            const pct = Math.round((correct / total) * 100);
            const msg = pct >= 80 ? "Awesome job! You've got a strong grasp of this topic." : pct >= 50 ? "Good progress! Review any missed questions below." : "Keep practicing! Review the explanations and try again.";
            return `<div style="margin-bottom:14px"><button class="btn ghost sm" id="qzBack">← Back to Quizzes</button></div>
            <div class="qz-card qz-result">
              <div class="qz-score-ring ${pct >= 80 ? "good" : pct >= 50 ? "mid" : "low"}">${pct}%</div>
              <h2>${esc(qz.title)} — Complete!</h2>
              <p class="qz-res-sub">You scored <strong>${correct} out of ${total}</strong>. ${msg}</p>
              <div class="qz-res-btns">
                <button class="btn" id="qzRetake">↺ Retake Quiz</button>
                <button class="btn ghost" id="qzBack2">Back to Quizzes</button>
              </div>
              <div class="qz-review">
                <h3>Review Answers</h3>
                ${qz.questions.map((q, i) => {
                    const picked = prog.answers[i], ok = picked === q.answer;
                    return `<div class="qz-rev-item ${ok ? "ok" : "bad"}">
                      <div class="qz-rev-q"><strong>Q${i + 1}.</strong> ${esc(q.q)}</div>
                      <div class="qz-rev-a">${ok ? "✅" : "❌"} Your answer: <b>${esc(q.options[picked] ?? "—")}</b>${!ok ? ` · Correct: <b style="color:#34d399">${esc(q.options[q.answer])}</b>` : ""}</div>
                      ${q.explain ? `<div class="qz-rev-ex">${esc(q.explain)}</div>` : ""}
                    </div>`;
                }).join("")}
              </div>
            </div>`;
        }

        const q = qz.questions[prog.idx];
        const picked = prog.answers[prog.idx];
        const answered = picked !== undefined;
        const scoreSoFar = Object.entries(prog.answers).reduce((acc, [i, a]) => acc + (a === qz.questions[+i].answer ? 1 : 0), 0);
        const pct = ((Object.keys(prog.answers).length) / total) * 100;
        const letters = ["A", "B", "C", "D"];

        return `<div style="margin-bottom:14px"><button class="btn ghost sm" id="qzBack">← Save & Back to Quizzes</button></div>
        <div class="qz-run-grid ${qzAiExpanded ? "ai-expanded" : ""}">
          <div class="qz-card" id="qzCard">
            <div class="qz-top">
              <div>
                <span class="cat-badge">${esc(qz.course)}</span>
                <h2 style="margin-top:6px">${esc(qz.title)}</h2>
              </div>
              <div class="qz-meta">
                <span>Question <strong>${prog.idx + 1}</strong> / ${total}</span>
                <span class="qz-score-pill">Score: ${scoreSoFar}</span>
              </div>
            </div>
            <div class="qz-prog"><div style="width:${pct.toFixed(1)}%"></div></div>
            <div class="qz-q">${esc(q.q)}</div>
            <div class="qz-opts">
              ${q.options.map((opt, i) => {
                  let cls = "";
                  if (answered) { if (i === q.answer) cls = "correct"; else if (i === picked) cls = "wrong"; }
                  return `<button class="qz-opt ${cls}" data-opt="${i}" ${answered ? "disabled" : ""}>
                    <span class="qz-letter">${letters[i]}</span>
                    <span>${esc(opt)}</span>
                  </button>`;
              }).join("")}
            </div>
            ${answered ? `<div class="qz-next-row">
              <button class="btn" id="qzNext">${prog.idx + 1 < total ? "Next Question →" : "Finish & See Results →"}</button>
            </div>` : ""}
          </div>
          <aside class="sg-ai" id="qzAiPanel"></aside>
        </div>`;
    }

    const mdLite = s => S().esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/^\s*[*\-] (.+)$/gm, "• $1").replace(/\n/g, "<br>");
    const qzChatHtml = m => `<div class="msg q">${S().esc(m.q)}${m.ctx ? `<small>re: “${S().esc(m.ctx.slice(0, 80))}${m.ctx.length > 80 ? "…" : ""}”</small>` : ""}</div><div class="msg a">${mdLite(m.a)}</div>`;

    function qzAiHtml(qz) {
        const { esc } = S(), chat = qz.chat || [];
        const prog = qz.progress || { idx: 0, answers: {} };
        const curQ = qz.questions[prog.idx];
        const picked = prog.answers[prog.idx];
        const answered = curQ && picked !== undefined;
        const ok = answered && picked === curQ.answer;
        return `<div class="ai-head">
            <h3><span>✨</span> Ask AI</h3>
            <div class="ai-head-btns">
              ${chat.length ? `<button class="btn ghost xs" id="qzAiClear" title="Clear chat">Clear</button>` : ""}
              <button class="ai-expand" id="qzAiExpand" title="${qzAiExpanded ? "Restore size" : "Expand Ask AI"}">${qzAiExpanded ? "⤡" : "⤢"}</button>
            </div>
          </div>
          ${answered ? `<div class="qz-explain qz-explain-side ${ok ? "ok" : "bad"}">
            <strong>${ok ? "✅ Correct!" : "❌ Not quite."}</strong>
            ${curQ.explain ? `<p>${esc(curQ.explain)}</p>` : ""}
          </div>` : ""}
          ${chat.length
            ? `<div id="qzChat" class="ai-chat">${chat.map(m => qzChatHtml(m)).join("")}</div>`
            : `<div class="ai-empty"><div class="ai-empty-ic">💬</div><p>${answered ? "Still unsure? Ask AI about<br>this explanation or highlight<br>any words to focus." : "Ask a question about this<br>quiz, or highlight any words<br>beside it to focus."}</p></div>`}
          <div id="qzSelChip" class="chip ${qzSel ? "" : "hidden"}" style="margin-bottom:8px;max-width:100%"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Focused: “${esc(qzSel.slice(0, 90))}${qzSel.length > 90 ? "…" : ""}”</span><button class="btn del" id="qzClearSel" style="padding:0 4px;flex-shrink:0" title="Clear focus">✕</button></div>
          <div class="ai-input-wrap">
            <input class="field ai-input" id="qzQuestion" placeholder="${qzSel ? "Ask about highlighted text..." : "Ask a question..."}">
            <button class="btn ai-send" id="qzAskBtn" title="Send">➤</button>
          </div>`;
    }

    function updateQzSelChip() {
        const chip = $("#qzSelChip"), q = $("#qzQuestion");
        if (!chip) return;
        if (qzSel) {
            chip.classList.remove("hidden");
            chip.firstElementChild.textContent = "Focused: “" + qzSel.slice(0, 90) + (qzSel.length > 90 ? "…" : "") + "”";
            if (q) q.placeholder = "Ask about highlighted text...";
        } else {
            chip.classList.add("hidden");
            if (q) q.placeholder = "Ask a question...";
        }
    }

    function renderQzAiPanel(qz) {
        const a = $("#qzAiPanel");
        if (!a || !qz) return;
        a.innerHTML = qzAiHtml(qz);
        $("#qzAiExpand").onclick = () => { qzAiExpanded = !qzAiExpanded; S().render(); };
        const cl = $("#qzAiClear");
        if (cl) cl.onclick = () => { qz.chat = []; S().save("quizzes"); renderQzAiPanel(qz); };
        const cs = $("#qzClearSel");
        if (cs) cs.onclick = () => { qzSel = ""; updateQzSelChip(); };
        const go = () => { const q = $("#qzQuestion").value.trim(); if (q) { $("#qzQuestion").value = ""; askQuizAI(qz, q); } };
        $("#qzAskBtn").onclick = go;
        $("#qzQuestion").onkeydown = e => { if (e.key === "Enter") go(); };
        const c = $("#qzChat"); if (c) c.scrollTop = c.scrollHeight;
        const ex = a.querySelector(".qz-explain-side");
        if (ex) {
            const capEx = () => {
                const sel = window.getSelection();
                if (sel && sel.rangeCount && ex.contains(sel.anchorNode)) {
                    const s = sel.toString().trim();
                    if (s && s !== qzSel) { qzSel = s; updateQzSelChip(); }
                }
            };
            ex.onmouseup = capEx;
            ex.onkeyup = capEx;
        }
    }

    function quizContextText(qz) {
        const { state } = S();
        const prog = qz.progress || { idx: 0 };
        const curQ = qz.questions[prog.idx];
        const qText = curQ ? `CURRENT QUESTION:\n${curQ.q}\nOPTIONS:\n${curQ.options.map((o, i) => `${["A","B","C","D"][i]}. ${o}`).join("\n")}\n${curQ.explain ? "EXPLANATION: " + curQ.explain : ""}` : "";
        const courseNotes = (state.guides || []).filter(g => g.course === qz.course).map(g => `${g.title}:\n${(g.guide || g.body || "").slice(0, 3000)}`).join("\n\n");
        return qText + (courseNotes ? "\n\nCOURSE MATERIAL:\n" + courseNotes : "");
    }

    async function askQuizAI(qz, q) {
        if (busy) return;
        busy = true;
        const ctx = qzSel;
        const scope = quizContextText(qz);
        qz.chat = qz.chat || [];
        const entry = { q, a: "Thinking…", ctx };
        qz.chat.push(entry);
        const btn = $("#qzAskBtn"); if (btn) btn.disabled = true;
        renderQzAiPanel(qz);
        try {
            if (hasKey()) {
                entry.a = await callAI(
                    "You are a friendly tutor helping a student during a quiz. Explain clearly and concisely.\n\n" +
                    (ctx ? "HIGHLIGHTED PART THE STUDENT IS FOCUSING ON:\n\"" + ctx + "\"\n\n" : "") +
                    "QUIZ & COURSE CONTEXT:\n" + scope.slice(0, 24000) + "\n\nSTUDENT QUESTION: " + q
                );
            } else {
                const prog = qz.progress || { idx: 0 }, curQ = qz.questions[prog.idx];
                if (ctx) {
                    entry.a = `Focused text:\n“${ctx.slice(0, 400)}”\n\n` + (curQ && curQ.explain ? curQ.explain + "\n\n" : "") + "(Offline mode. Add a Gemini API key in Settings for full AI tutoring.)";
                } else {
                    entry.a = (curQ && curQ.explain ? curQ.explain + "\n\n" : "") + "(Offline mode. Add a Gemini API key in Settings for full AI tutoring.)";
                }
            }
        } catch (e) { entry.a = "⚠ " + e.message; }
        busy = false; S().save("quizzes"); renderQzAiPanel(qz);
    }

    // ---------- bindings ----------
    function bind() {
        const { state, save, render } = S();
        const active = activeId ? quizzes().find(q => q.id === activeId) : null;
        if (active) {
            const back = () => { activeId = null; qzSel = ""; save("quizzes"); render(); };
            if ($("#qzBack")) $("#qzBack").onclick = back;
            if ($("#qzBack2")) $("#qzBack2").onclick = back;
            document.querySelectorAll("[data-opt]").forEach(b => b.onclick = () => {
                const p = active.progress || (active.progress = { idx: 0, answers: {}, done: false });
                if (p.done || p.answers[p.idx] !== undefined) return;
                p.answers[p.idx] = +b.dataset.opt;
                save("quizzes"); render();
            });
            const nx = $("#qzNext");
            if (nx) nx.onclick = () => {
                const p = active.progress;
                qzSel = "";
                if (p.idx + 1 < active.questions.length) {
                    p.idx++;
                } else {
                    p.done = true;
                    const score = active.questions.reduce((acc, q, i) => acc + (p.answers[i] === q.answer ? 1 : 0), 0);
                    const total = active.questions.length, pct = Math.round((score / total) * 100);
                    results().push({ id: Date.now(), quizId: active.id, title: active.title, course: active.course, score, total, pct, ts: Date.now() });
                    save("quizResults");
                }
                save("quizzes"); render();
            };
            const rt = $("#qzRetake");
            if (rt) rt.onclick = () => { active.progress = { idx: 0, answers: {}, done: false }; qzSel = ""; save("quizzes"); render(); };
            if ($("#qzAiPanel")) {
                renderQzAiPanel(active);
                const card = $("#qzCard");
                if (card) {
                    const cap = () => {
                        const sel = window.getSelection();
                        if (sel && sel.rangeCount && card.contains(sel.anchorNode)) {
                            const s = sel.toString().trim();
                            if (s && s !== qzSel) { qzSel = s; updateQzSelChip(); }
                        }
                    };
                    card.onmouseup = cap;
                    card.onkeyup = cap;
                }
            }
            return;
        }

        const st = $("#qzSubTabs");
        if (st) st.onclick = e => { if (e.target.dataset.sub) { subTab = e.target.dataset.sub; render(); } };
        const va = $("#viewAllRes");
        if (va) va.onclick = () => { subTab = "results"; render(); };
        const sr = $("#qzSearch");
        if (sr) sr.oninput = e => {
            searchQ = e.target.value;
            const pos = e.target.selectionStart;
            render();
            const el = $("#qzSearch"); if (el) { el.focus(); el.setSelectionRange(pos, pos); }
        };
        $("#openCreateQz").onclick = () => openCreateForCourse();

        document.querySelectorAll("[data-create-for]").forEach(el => el.onclick = () => {
            openCreateForCourse(el.dataset.createFor);
        });
        document.querySelectorAll("[data-start-qz]").forEach(el => el.onclick = () => {
            const q = quizzes().find(x => x.id === +el.dataset.startQz);
            if (!q) return;
            if (!q.progress || q.progress.done) q.progress = { idx: 0, answers: {}, done: false };
            activeId = q.id; save("quizzes"); render();
        });
        document.querySelectorAll("[data-del-qz]").forEach(el => el.onclick = e => {
            e.stopPropagation();
            if (confirm("Delete this quiz?")) {
                state.quizzes = quizzes().filter(x => x.id !== +el.dataset.delQz);
                save("quizzes"); render();
            }
        });

        if (createModal) {
            const close = () => { createModal = null; render(); };
            $("#closeQzModal").onclick = close;
            if ($("#cancelQzModal")) $("#cancelQzModal").onclick = close;
            $("#qzBackdrop").onclick = e => { if (e.target.id === "qzBackdrop") close(); };
            const cmC = $("#cmCourse");
            if (cmC) cmC.onchange = e => {
                createModal.course = e.target.value;
                const gs = (state.guides || []).filter(x => x.course === createModal.course);
                createModal.selectedIds = gs.length ? [gs[0].id] : [];
                render();
            };
            document.querySelectorAll("[data-scope]").forEach(b => b.onclick = () => {
                createModal.scope = b.dataset.scope;
                render();
            });
            const allChk = $("#cmAllNotes");
            if (allChk) allChk.onchange = e => {
                const gs = (state.guides || []).filter(x => x.course === createModal.course);
                createModal.selectedIds = e.target.checked ? gs.map(g => g.id) : [];
                render();
            };
            document.querySelectorAll("[data-cm-note]").forEach(cb => cb.onchange = () => {
                const id = +cb.dataset.cmNote;
                if (cb.checked) { if (!createModal.selectedIds.includes(id)) createModal.selectedIds.push(id); }
                else createModal.selectedIds = createModal.selectedIds.filter(x => x !== id);
                render();
            });
            const cmCnt = $("#cmCounts"); if (cmCnt) cmCnt.onclick = e => { if (e.target.dataset.mc) { createModal.count = +e.target.dataset.mc; render(); } };
            const cmD = $("#cmDiffs"); if (cmD) cmD.onclick = e => { if (e.target.dataset.md) { createModal.diff = e.target.dataset.md; render(); } };
            const ppIn = $("#cmPastPaper");
            if (ppIn) ppIn.onchange = e => {
                createModal.pastPapers = createModal.pastPapers || [];
                createModal.pastPapers.push(...e.target.files);
                render();
            };
            document.querySelectorAll("[data-rm-pp]").forEach(b => b.onclick = () => {
                createModal.pastPapers.splice(+b.dataset.rmPp, 1);
                render();
            });
            const cmGen = $("#cmGen");
            if (cmGen) cmGen.onclick = async () => {
                if (busy) return;
                const courseGuides = (state.guides || []).filter(x => x.course === createModal.course);
                const chosen = createModal.scope === "overall"
                    ? courseGuides
                    : courseGuides.filter(g => createModal.selectedIds.includes(g.id));
                if (!chosen.length) {
                    $("#cmStatus").textContent = "Please select at least one lecture note.";
                    return;
                }
                const material = chosen.map(g => `### ${g.title || "Untitled"}\n${g.body || ""}\n${g.guide || ""}`).join("\n\n").trim();
                if (!material) { $("#cmStatus").textContent = "The selected lecture notes have no text yet."; return; }
                const quizTitle = createModal.scope === "overall"
                    ? `${createModal.course} — Overall`
                    : (chosen.length === 1 ? (chosen[0].title || "Untitled Quiz") : `${createModal.course} (${chosen.length} topics)`);

                busy = true; cmGen.disabled = true; cmGen.textContent = "Generating…";
                let pastPaperText = "";
                const ppFiles = createModal.pastPapers || [];
                if (ppFiles.length) {
                    $("#cmStatus").textContent = "Reading past paper…";
                    const ppParts = [];
                    for (const f of ppFiles) {
                        try {
                            const txt = (await window.StudoraNotes.extractFile(f)).trim();
                            if (txt) ppParts.push(`--- Past Paper: ${f.name} ---\n${txt}`);
                        } catch (e) {
                            alert("Past paper error (" + f.name + "): " + e.message);
                            busy = false; cmGen.disabled = false; cmGen.textContent = "✨ Generate Quiz";
                            return;
                        }
                    }
                    pastPaperText = ppParts.join("\n\n");
                }
                $("#cmStatus").textContent = hasKey()
                    ? (pastPaperText ? "Matching past paper style with Gemini AI…" : "Crafting questions with Gemini AI…")
                    : "Building quiz from your notes…";
                try {
                    const qs = hasKey()
                        ? await aiGenerate(material, quizTitle, createModal.count, createModal.diff, pastPaperText)
                        : localGenerate(material, quizTitle, createModal.count, pastPaperText);
                    const list = quizzes();
                    const item = {
                        id: list.reduce((m, x) => Math.max(m, x.id), 0) + 1,
                        title: quizTitle,
                        course: createModal.course || "General",
                        difficulty: createModal.diff,
                        pastPaper: ppFiles.length ? ppFiles.map(f => f.name).join(", ") : "",
                        mins: Math.max(10, Math.round(qs.length * 1.5)),
                        questions: qs,
                        progress: { idx: 0, answers: {}, done: false },
                        created: Date.now()
                    };
                    list.push(item);
                    save("quizzes");
                    createModal = null;
                    activeId = item.id;
                } catch (e) {
                    alert("Quiz error: " + e.message);
                }
                busy = false;
                render();
            };
        }
    }

    function openCreateForCourse(courseName) {
        const { state } = S();
        const defCourse = courseName || state.activeCourse || (state.courses[0] ? state.courses[0].name : "");
        const gs = (state.guides || []).filter(g => g.course === defCourse);
        createModal = { course: defCourse, scope: "specific", selectedIds: gs.length ? [gs[0].id] : [], count: 15, diff: "Medium", pastPapers: [] };
        activeId = null;
        if (location.hash === "#quizzes") S().render(); else location.hash = "#quizzes";
    }

    function startQuizById(id) {
        const q = quizzes().find(x => x.id === id);
        if (!q) return;
        if (!q.progress || q.progress.done) q.progress = { idx: 0, answers: {}, done: false };
        activeId = q.id;
        createModal = null;
        S().save("quizzes");
        if (location.hash === "#quizzes") S().render(); else location.hash = "#quizzes";
    }

    return { html, bind, openCreateForCourse, startQuizById };
})();
