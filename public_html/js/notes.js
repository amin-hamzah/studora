/* Studora - Notes module: import files/passages, summary, keywords, Ask AI */
window.StudoraNotes = (function () {
    "use strict";
    const S = () => window.Studora;
    const $ = (s, r = document) => r.querySelector(s);
    let current = null;   // open note id
    let tab = "summary";  // summary | keywords | ask
    let selection = "";   // text selected in the note
    let busy = false;

    const STOP = new Set(("a about above after again all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its just me more most my no nor not now of off on once only or other our out over own same she should so some such than that the their them then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours may might must shall many much one two use used using like").split(" "));

    // ---------- text helpers ----------
    const mdLite = s => S().esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/^\s*[*\-] (.+)$/gm, "• $1").replace(/\n/g, "<br>");
    function mdFull(src) {
        const inline = s => S().esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, "<code>$1</code>");
        let out = "", inList = false;
        const close = () => { if (inList) { out += "</ul>"; inList = false; } };
        String(src).split("\n").forEach(line => {
            let m;
            if ((m = line.match(/^(#{1,4})\s+(.*)/))) { close(); const l = Math.min(m[1].length + 1, 5); out += "<h" + l + ">" + inline(m[2]) + "</h" + l + ">"; }
            else if ((m = line.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)/))) { if (!inList) { out += "<ul>"; inList = true; } out += "<li>" + inline(m[1]) + "</li>"; }
            else if (!line.trim()) close();
            else { close(); out += "<p>" + inline(line) + "</p>"; }
        });
        close();
        return out;
    }
    function localGuide(n) {
        const text = n.body || "", kws = localKeywords(text).slice(0, 8), secs = sections(text);
        let g = "# Study Guide: " + n.title + "\n\n## Overview\n" + (localSummary(text) || "") + "\n\n## Key Concepts\n";
        kws.forEach(k => { const c = contextFor(text, k, 2); g += "### " + k.replace(/^./, ch => ch.toUpperCase()) + "\n" + (c.length ? c.map(s => "- " + s).join("\n") : "- (see notes)") + "\n\n"; });
        g += "## Detailed Notes\n";
        if (secs.length) secs.forEach(s => { g += "### " + s.name + "\n" + (sentences(s.text).slice(0, 8).map(x => "- " + x).join("\n") || "- (no text)") + "\n\n"; });
        else { const ss = sentences(text); for (let i = 0; i < ss.length; i += 4) g += "### Part " + (i / 4 + 1) + "\n" + ss.slice(i, i + 4).map(x => "- " + x).join("\n") + "\n\n"; }
        g += "## Review Questions\n" + kws.slice(0, 6).map(k => "- What is **" + k + "** and why does it matter?").join("\n");
        if (kws.length > 1) g += "\n- How are **" + kws[0] + "** and **" + kws[1] + "** related?";
        g += "\n\n## Quick Revision Checklist\n" + kws.map(k => "- I can explain " + k).join("\n");
        g += "\n\n*Generated offline from your note. Add a Gemini API key in Settings for a much richer, fully explained study guide.*";
        return g;
    }
    const stripMarkers = t => t.replace(/^=== .+? ===$/gm, "");
    const sentences = t => stripMarkers(t).split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(s => s.length >= 15);
    const words = s => (s.toLowerCase().match(/[\p{L}][\p{L}'-]{2,}/gu) || []).filter(w => !STOP.has(w));

    function localSummary(text) {
        const sents = sentences(text);
        if (!sents.length) return "";
        if (sents.length <= 3) return sents.map(s => "• " + s).join("\n");
        const freq = {};
        sents.forEach(s => words(s).forEach(w => freq[w] = (freq[w] || 0) + 1));
        const scored = sents.map((s, i) => {
            const w = words(s);
            const sc = w.reduce((a, x) => a + freq[x], 0) / Math.pow(Math.max(w.length, 1), 0.7) + (i < 2 ? 1 : 0);
            return { s, i, sc };
        });
        const k = Math.min(8, Math.max(3, Math.ceil(sents.length * 0.2)));
        return scored.sort((a, b) => b.sc - a.sc).slice(0, k).sort((a, b) => a.i - b.i).map(x => "• " + x.s).join("\n");
    }

    function localKeywords(text) {
        const uni = {}, bi = {};
        sentences(text).forEach(s => {
            const raw = (s.toLowerCase().match(/[\p{L}][\p{L}'-]{2,}/gu) || []);
            raw.forEach((w, i) => {
                if (STOP.has(w)) return;
                uni[w] = (uni[w] || 0) + 1;
                if (i + 1 < raw.length && !STOP.has(raw[i + 1])) { const b = w + " " + raw[i + 1]; bi[b] = (bi[b] || 0) + 1; }
            });
        });
        const top = o => Object.entries(o).sort((a, b) => b[1] - a[1]);
        const bigrams = top(bi).filter(e => e[1] >= 2).slice(0, 5).map(e => e[0]);
        const inBi = new Set(bigrams.join(" ").split(" "));
        const unis = top(uni).filter(e => !inBi.has(e[0])).slice(0, 12 - bigrams.length).map(e => e[0]);
        return [...bigrams, ...unis];
    }

    function contextFor(text, term, n = 3) {
        const t = term.toLowerCase();
        return sentences(text).filter(s => s.toLowerCase().includes(t)).slice(0, n);
    }

    function localAnswer(text, question, sel) {
        const q = new Set(words(sel + " " + question));
        if (sel) {
            const direct = "Selected passage:\n\"" + sel.slice(0, 600) + "\"\n\n";
            const ks = localKeywords(sel).slice(0, 5);
            return direct + (ks.length ? "Key terms in it: " + ks.join(", ") + ".\n\n" : "") +
                "(Offline mode can't truly explain text. Add a Gemini API key in Settings for real AI answers.)";
        }
        const ranked = sentences(text).map(s => ({ s, sc: words(s).filter(w => q.has(w)).length }))
            .filter(x => x.sc > 0).sort((a, b) => b.sc - a.sc).slice(0, 3);
        if (!ranked.length) return "I couldn't find anything related in this note. (Add a Gemini API key in Settings for real AI answers.)";
        return "Most relevant parts of your note:\n" + ranked.map(x => "• " + x.s).join("\n") +
            "\n\n(Offline mode. Add a Gemini API key in Settings for real AI answers.)";
    }

    // ---------- AI (Gemini, optional key) ----------
    const hasKey = () => !!S().store.get("apiKey", "");
    async function callAI(prompt, maxTokens) {
        const key = S().store.get("apiKey", "");
        const model = S().store.get("model", "gemini-3.5-flash-lite");
        const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent", {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": key },
            body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: maxTokens || 2048 } })
        });
        const j = await r.json();
        if (!r.ok) throw new Error((j.error && j.error.message) || ("HTTP " + r.status));
        const parts = j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts;
        return parts ? parts.map(p => p.text).join("") : "(empty response)";
    }
    const clip = t => t.length > 30000 ? t.slice(0, 30000) + "\n...[truncated]" : t;

    // ---------- file import ----------
    const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
    const PDFW = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    const JSZIP = "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js";
    const loaded = {};
    function loadScript(src) {
        return loaded[src] || (loaded[src] = new Promise((res, rej) => {
            const s = document.createElement("script");
            s.src = src; s.onload = res;
            s.onerror = () => rej(new Error("Could not load a helper library (internet connection needed for PDF/PPTX/DOCX)."));
            document.head.appendChild(s);
        }));
    }
    const decode = s => { const t = document.createElement("textarea"); t.innerHTML = s; return t.value; };
    const numOf = n => parseInt(n.match(/(\d+)\.xml$/)[1], 10);
    function xmlText(xml, p) {
        return xml.split("</" + p + ":p>").map(par =>
            [...par.matchAll(new RegExp("<" + p + ":t[^>]*>([^<]*)</" + p + ":t>", "g"))].map(m => m[1]).join(""))
            .filter(s => s.trim()).map(decode).join("\n");
    }
    async function extract(file) {
        if (file.size > 20 * 1024 * 1024) throw new Error("File is too large (max 20 MB).");
        const ext = file.name.split(".").pop().toLowerCase();
        if (ext === "pdf") {
            await loadScript(PDFJS);
            window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFW;
            const doc = await window.pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
            const out = [];
            for (let i = 1; i <= doc.numPages; i++) {
                const c = await (await doc.getPage(i)).getTextContent();
                out.push("=== Page " + i + " ===\n" + c.items.map(x => x.str + (x.hasEOL ? "\n" : " ")).join("").trim());
            }
            return out.join("\n\n");
        }
        if (ext === "pptx" || ext === "docx") {
            await loadScript(JSZIP);
            const zip = await window.JSZip.loadAsync(await file.arrayBuffer());
            if (ext === "pptx") {
                const names = Object.keys(zip.files).filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => numOf(a) - numOf(b));
                const out = [];
                for (let i = 0; i < names.length; i++) out.push("=== Slide " + (i + 1) + " ===\n" + xmlText(await zip.file(names[i]).async("string"), "a"));
                return out.join("\n\n");
            }
            return xmlText(await zip.file("word/document.xml").async("string"), "w");
        }
        if (["ppt", "doc", "xls", "xlsx", "png", "jpg", "jpeg", "gif", "zip"].includes(ext))
            throw new Error("." + ext + " isn't supported. Use PDF, PPTX, DOCX, or text files.");
        const text = await file.text();
        if (text.includes("\u0000")) throw new Error("Unsupported binary file.");
        return text;
    }
    async function importFiles(files, item, status) {
        item.files = item.files || [];
        for (const f of files) {
            status.textContent = "Reading " + f.name + "…";
            try {
                const t = (await extract(f)).trim();
                if (!t) { status.textContent = f.name + ": no readable text found."; continue; }
                const hadManual = !!(item.body && item.body.trim() && item.sourceType !== "file");
                append(item, t, "Added from file: " + f.name);
                if (!item.files.includes(f.name)) item.files.push(f.name);
                item.sourceType = hadManual || item.sourceType === "both" ? "both" : "file";
                status.textContent = "Added " + f.name + " ✓";
            } catch (e) { status.textContent = "⚠ " + f.name + ": " + e.message; return false; }
        }
        return true;
    }
    function append(item, text, label) {
        item.body = (item.body ? item.body.trimEnd() + "\n\n" : "") + (label ? "--- " + label + " ---\n" : "") + text;
        item.summary = null; item.keywords = null; item.explain = {}; item.guide = null;
        if (item.id) S().save("guides");
    }

    // ---------- sections (slides / pages) & file removal ----------
    function sections(text) {
        const re = /^=== (.+?) ===$/gm, marks = [];
        let m;
        while ((m = re.exec(text))) marks.push({ name: m[1], headerStart: m.index, start: m.index + m[0].length });
        return marks.map((mk, i) => {
            const nextEq = i + 1 < marks.length ? marks[i + 1].headerStart : text.length;
            const nextSep = text.indexOf("\n--- ", mk.start);
            const end = (nextSep !== -1 && nextSep < nextEq) ? nextSep : nextEq;
            return { name: mk.name, headerStart: mk.headerStart, end, text: text.slice(mk.start, end).trim() };
        });
    }
    function removeFileFromBody(body, fileName) {
        const marker = "--- Added from file: " + fileName + " ---";
        const idx = body.indexOf(marker);
        if (idx === -1) return body;
        const after = idx + marker.length;
        const next = body.indexOf("\n--- ", after);
        const end = next === -1 ? body.length : next;
        return (body.slice(0, idx).trimEnd() + "\n\n" + body.slice(end).trimStart()).trim();
    }

    // ---------- views ----------
    let listSearch = "";
    let modal = null; // null | { mode: "new" | "edit", input: "file" | "notes", course: string, topic: string, body: string, files: File[], existingFiles: string[], removedFiles: string[] }
    let menuOpen = null; // null | { id, top, left }
    let editingGuide = false;
    let aiExpanded = false;
    let aiOff = {}; // map of unchecked source keys for current guide: { "file:name": true, "pasted": true }

    const guideById = id => S().state.guides.find(g => g.id === id);
    const wordCount = g => {
        const t = ((g && (g.body || g.guide)) || "").trim();
        return t ? t.split(/\s+/).length : 0;
    };
    function relDate(ts) {
        if (!ts) return "Today";
        const d = new Date(ts), now = new Date();
        const start = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
        const diff = Math.round((start(now) - start(d)) / 86400000);
        if (diff === 0) return "Today";
        if (diff === 1) return "Yesterday";
        return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    }
    const lastUpdated = ts => {
        const r = relDate(ts);
        return r === "Today" ? "Last updated today" : r === "Yesterday" ? "Last updated yesterday" : "Updated " + r;
    };
    const itemIcon = g => g.sourceType === "file" ? "📑" : g.sourceType === "both" ? "📚" : "📄";

    function ensureCurrent(filtered) {
        if (current && !guideById(current)) current = null;
        if (!current && filtered.length) current = filtered[0].id;
    }

    function html() {
        const { state, esc, store } = S();
        const allGuides = [...state.guides].sort((a, b) => (b.updated || b.created || 0) - (a.updated || a.created || 0));
        ensureCurrent(allGuides);
        const cur = current ? guideById(current) : null;
        if (!["summary", "keywords", "guide"].includes(tab)) tab = "guide";
        const split = store.get("sgDocSplit", 60);

        if (!cur) {
            return `<div class="sg-empty-main">
              <div style="font-size:2.6rem;margin-bottom:10px">📖</div>
              <h2>No Study Guide Yet</h2>
              <p>Upload lecture files (PDF, PPTX, DOCX) or paste your notes to generate a structured study guide, summary, keywords, and Ask AI.</p>
              <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
                <button class="btn" id="openNewModalEmpty">＋ New Lecture Notes</button>
                <a class="btn ghost" href="#courses">Go to Courses</a>
              </div>
            </div>${modal ? modalHtml() : ""}`;
        }

        const siblings = allGuides.filter(g => g.course === cur.course);
        const tabs = [
            ["summary", "📋", "Summary"],
            ["keywords", "🏷️", "Keywords"],
            ["guide", "📖", "Study Guide"]
        ];
        return `<div class="sg-ws ${aiExpanded ? "ai-expanded" : ""}" id="sgWs">
          <div class="sg-main-head sg-hero-head">
            ${S().bannerScene("study")}
            <div class="sg-main-title" style="position:relative;z-index:2">
              <div class="sg-crumb"><a class="link" href="#courses">← ${esc(cur.course || "Courses")}</a></div>
              <div style="display:flex;align-items:center;gap:12px">
                <div class="pb-ic" style="width:42px;height:42px">${S().navIcon("notes")}</div>
                <div>
                  <h1>${esc(cur.title || "Untitled")}</h1>
                  <div class="sg-main-sub">${esc(cur.course || "General")} • ${lastUpdated(cur.updated || cur.created)} • <button class="link sg-edit-link" id="editSourcesBtn">✏️ Edit / Add Sources</button></div>
                </div>
              </div>
            </div>
            <div class="sg-head-right" style="position:relative;z-index:2">
              ${siblings.length > 1 ? `<select class="field sg-switch" id="sgSwitch" title="Switch lecture note in this course">${siblings.map(g => `<option value="${g.id}" ${g.id === cur.id ? "selected" : ""}>${esc(g.title || "Untitled")}</option>`).join("")}</select>` : ""}
            </div>
          </div>
          <div class="sg-split2" id="sgSplit2" style="--doc-split:${split}%">
            <section class="sg-doc">
              <div class="sg-tabs sg-doc-tabs" id="sgTabs">
                ${tabs.map(([k, ic, label]) => `<button class="sg-tab ${tab === k ? "active" : ""}" data-tab="${k}"><span>${ic}</span> ${label}</button>`).join("")}
              </div>
              <div class="sg-doc-body" id="panel"></div>
            </section>
            <div class="ws-resizer" id="sgResizer" title="Drag to resize panels"></div>
            <aside class="sg-ai" id="aiPanel"></aside>
          </div>
        </div>
        ${modal ? modalHtml() : ""}`;
    }

    function panelHtml(n) {
        const { esc } = S();
        const aiHint = hasKey() ? "🟢 Gemini AI" : "⚪ Offline mode";
        if (tab === "summary") {
            return `<div class="sg-bar"><span class="sg-bar-hint">${aiHint}</span><button class="btn sm" id="doSummary">${n.summary ? "Regenerate" : "Summarize"}</button></div>
              <div class="sg-body-text">${n.summary ? mdLite(n.summary) : "<p class='sg-muted'>Click <b>Summarize</b> to condense your notes and uploaded files into key bullet points.</p>"}</div>`;
        }
        if (tab === "keywords") {
            const kws = n.keywords || [];
            return `<div class="sg-bar"><span class="sg-bar-hint">${aiHint}</span><button class="btn sm" id="doKeywords">${kws.length ? "Regenerate" : "Extract keywords"}</button></div>
              ${kws.length ? kws.map(k => `<div class="kw"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
                  <strong style="color:var(--accent)">${esc(k)}</strong>
                  <button class="btn ghost sm" data-kw="${esc(k)}">${(n.explain || {})[k] ? "Explain more" : "Explain"}</button></div>
                  ${(n.explain || {})[k] ? `<div class="kwx">${mdLite(n.explain[k])}</div>` : ""}</div>`).join("") :
                "<p class='sg-muted'>Click <b>Extract keywords</b>, then press Explain on any term for more detail.</p>"}`;
        }
        const g = n.guide;
        return `<div class="sg-bar">
            <span class="sg-bar-hint">${aiHint}</span>
            <div class="sg-bar-btns">
              ${g ? `<button class="btn ghost sm" id="gvEdit">${editingGuide ? "👁 View" : "✍️ Rewrite"}</button><button class="btn ghost sm" id="gvCopy">📋 Copy</button>` : ""}
              <button class="btn sm" id="doGuide">${g ? "Regenerate" : "Generate Study Guide"}</button>
            </div>
          </div>
          ${g ? (editingGuide ? `<textarea class="field" id="gvBody" style="min-height:420px">${esc(g)}</textarea>` : `<div class="sg-doc-banner"><span>Study Guide: ${esc(n.title || "Untitled")}</span></div><div class="guide sg-guide-body">${mdFull(g)}</div>`)
            : "<p class='sg-muted'>Click <b>Generate Study Guide</b> to create a detailed, easy-to-read study guide from your notes and files.</p>"}`;
    }

    function extractFileBlock(body, fileName) {
        const marker = "--- Added from file: " + fileName + " ---";
        const idx = body.indexOf(marker);
        if (idx === -1) return "";
        const after = idx + marker.length;
        const next = body.indexOf("\n--- ", after);
        return body.slice(after, next === -1 ? body.length : next).trim();
    }
    function extractPastedOnly(body) {
        return (body || "").replace(/--- Added from file: .+? ---[\s\S]*?(?=\n--- |$)/g, "").trim();
    }

    function aiPanelHtml(n) {
        const { esc } = S();
        const chat = n.chat || [];
        return `<div class="ai-head">
            <h3><span>✨</span> Ask AI</h3>
            <div class="ai-head-btns">
              ${chat.length ? `<button class="btn ghost xs" id="aiClear" title="Clear chat">Clear</button>` : ""}
              <button class="ai-expand" id="aiExpand" title="${aiExpanded ? "Restore size" : "Expand Ask AI"}">${aiExpanded ? "⤡" : "⤢"}</button>
            </div>
          </div>
          ${chat.length
            ? `<div id="chat" class="ai-chat">${chat.map(m => chatHtml(m)).join("")}</div>`
            : `<div class="ai-empty">
                <img src="img/ai-bot.jpg" class="ai-bot-img" alt="" onerror="this.style.display='none'">
                <p>Ask AI about this study guide,<br>explain concepts, or summarise<br>key points.</p>
                <div class="ai-quick-list">
                  <button class="ai-quick" data-quick="Explain this topic simply">✨ Explain this topic simply</button>
                  <button class="ai-quick" data-quick="Give example questions">📖 Give example questions</button>
                  <button class="ai-quick" data-quick="Summarise the key points">📋 Summarise the key points</button>
                </div>
              </div>`}
          <div id="selChip" class="chip ${selection ? "" : "hidden"}" style="margin-bottom:8px;max-width:100%"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Focused: “${esc(selection.slice(0, 90))}${selection.length > 90 ? "…" : ""}”</span><button class="btn del" id="clearSel" style="padding:0 4px;flex-shrink:0" title="Clear focus">✕</button></div>
          <div class="ai-input-wrap">
            <input class="field ai-input" id="question" placeholder="${selection ? "Ask about highlighted text..." : "Ask a question..."}">
            <button class="btn ai-send" id="askBtn" title="Send">➤</button>
          </div>`;
    }
    const chatHtml = m => `<div class="msg q">${S().esc(m.q)}${m.ctx ? `<small>re: “${S().esc(m.ctx.slice(0, 80))}${m.ctx.length > 80 ? "…" : ""}”</small>` : ""}</div><div class="msg a">${mdLite(m.a)}</div>`;

    function modalHtml() {
        const { state, esc } = S();
        const courses = state.courses.map(c => c.name);
        const courseList = courses.length ? courses : ["General"];
        const selCourse = courseList.includes(modal.course) ? modal.course : courseList[0];
        const isEdit = modal.mode === "edit";
        const newFileCount = modal.files.length;
        const existFiles = modal.existingFiles.filter(f => !modal.removedFiles.includes(f));
        return `<div class="sg-backdrop" id="sgBackdrop">
          <div class="sg-modal" role="dialog" aria-modal="true">
            <div class="sg-modal-head">
              <h3><span class="sg-modal-plus">${isEdit ? "✏️" : "＋"}</span> ${isEdit ? "Update Lecture Notes" : "New Lecture Notes"}</h3>
              <button class="sg-modal-close" id="closeModal" title="Close">✕</button>
            </div>
            ${!isEdit ? `<div class="sg-modal-body">
              <label class="sg-modal-label">Lecture Notes Name</label>
              <input class="field" id="mTopic" placeholder="Enter lecture notes name..." value="${esc(modal.topic)}">
            </div>` : ""}
            <div class="sg-modal-label">Input Method</div>
            <div class="sg-method-grid">
              <label class="sg-method ${modal.input === "file" ? "active" : ""}" for="mFileInput" data-minput="file" style="cursor:pointer">
                <div class="sg-method-ic">☁️</div>
                <strong>Upload File</strong>
                <small>(PDF, PPTX, DOCX, TXT)</small>
                <input type="file" id="mFileInput" multiple hidden accept=".pdf,.pptx,.docx,.txt,.md,.csv,.json,.html,.js,.java,.py,.c,.cpp,.xml,.rtf,text/*">
              </label>
              <button class="sg-method ${modal.input === "notes" ? "active" : ""}" data-minput="notes">
                <div class="sg-method-ic">📋</div>
                <strong>Paste Notes</strong>
                <small>Type or paste passages</small>
              </button>
            </div>

            ${existFiles.length || newFileCount ? `<div class="sg-modal-body">
              ${existFiles.length ? `<div class="sg-mfiles">${existFiles.map(f => `<div class="file-chip"><span>📄 ${esc(f)}</span><button class="btn del xs" data-m-rmexist="${esc(f)}" title="Remove file">✕</button></div>`).join("")}</div>` : ""}
              ${newFileCount ? `<div class="sg-mfiles">${modal.files.map((f, i) => `<div class="file-chip"><span>🆕 ${esc(f.name)}</span><button class="btn del xs" data-m-rmnew="${i}" title="Remove">✕</button></div>`).join("")}</div>` : ""}
            </div>` : ""}

            <div class="sg-modal-body ${modal.input === "notes" ? "" : "hidden"}">
              <textarea class="field" id="mNotesInput" rows="10" placeholder="Paste or type your notes here… (you can also click Upload File to combine both)">${esc(modal.body)}</textarea>
            </div>

            <div class="sg-modal-foot">
              <span id="mStatus" style="color:var(--muted);font-size:.88rem;flex:1"></span>
              <button class="btn sg-gen-btn" id="mSubmit">✨ ${isEdit ? "Update & Regenerate" : "Generate"}</button>
            </div>
          </div>
        </div>`;
    }

    function openNewModal(courseOverride) {
        const { state } = S();
        const defCourse = courseOverride || state.activeCourse || (state.courses[0] ? state.courses[0].name : "General");
        modal = { mode: "new", input: "file", course: defCourse, topic: "", body: "", files: [], existingFiles: [], removedFiles: [] };
        menuOpen = null;
        S().render();
    }

    function openEditModal(id) {
        const g = guideById(id);
        if (!g) return;
        modal = {
            mode: "edit", id: g.id,
            input: g.sourceType === "file" ? "file" : "notes",
            course: g.course, topic: g.title || "", body: g.body || "",
            files: [], existingFiles: [...(g.files || [])], removedFiles: []
        };
        menuOpen = null;
        S().render();
    }

    const openGuideById = id => {
        const g = guideById(id);
        if (g) { S().state.activeCourse = g.course; S().save("activeCourse"); }
        current = id; tab = "guide"; editingGuide = false; modal = null; menuOpen = null;
        if (location.hash === "#notes") S().render(); else location.hash = "#notes";
    };
    const openNew = () => {
        const { state } = S();
        modal = { mode: "new", input: "file", course: state.activeCourse || (state.courses[0] ? state.courses[0].name : "General"), topic: "", body: "", files: [], existingFiles: [], removedFiles: [] };
        menuOpen = null;
        if (location.hash === "#notes") S().render(); else location.hash = "#notes";
    };

    // ---------- bindings ----------
    function bind() {
        const { store, render } = S();
        const openBtn = $("#openNewModal"), openEmpty = $("#openNewModalEmpty");
        if (openBtn) openBtn.onclick = () => openNewModal();
        if (openEmpty) openEmpty.onclick = () => openNewModal();

        const sw = $("#sgSwitch");
        if (sw) sw.onchange = e => { current = +e.target.value; editingGuide = false; selection = ""; render(); };

        const editBtn = $("#editSourcesBtn");
        if (editBtn && current) editBtn.onclick = () => openEditModal(current);

        const tabsEl = $("#sgTabs");
        if (tabsEl) tabsEl.onclick = e => {
            const btn = e.target.closest("[data-tab]");
            if (btn) {
                tab = btn.dataset.tab;
                tabsEl.querySelectorAll("[data-tab]").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
                renderPanel();
            }
        };

        // Resizable split between Study Guide and Ask AI
        const resizer = $("#sgResizer"), splitEl = $("#sgSplit2");
        if (resizer && splitEl) {
            resizer.onpointerdown = e => {
                e.preventDefault();
                resizer.setPointerCapture(e.pointerId);
                resizer.classList.add("dragging");
                const move = ev => {
                    const r = splitEl.getBoundingClientRect();
                    const pct = Math.min(75, Math.max(35, ((ev.clientX - r.left) / r.width) * 100));
                    splitEl.style.setProperty("--doc-split", pct.toFixed(1) + "%");
                    store.set("sgDocSplit", Math.round(pct));
                };
                const up = () => { resizer.classList.remove("dragging"); resizer.onpointermove = null; resizer.onpointerup = null; };
                resizer.onpointermove = move;
                resizer.onpointerup = up;
            };
        }

        if (modal) bindModal();
        if (current && guideById(current)) {
            renderPanel();
            renderAiPanel();
            const docEl = $("#panel");
            if (docEl) {
                const captureSel = () => {
                    const ta = $("#gvBody");
                    let s = "";
                    if (ta && document.activeElement === ta) {
                        s = ta.value.substring(ta.selectionStart, ta.selectionEnd).trim();
                    } else {
                        const sel = window.getSelection();
                        if (sel && sel.rangeCount && docEl.contains(sel.anchorNode)) s = sel.toString().trim();
                    }
                    if (s && s !== selection) { selection = s; updateSelChip(); }
                };
                docEl.onmouseup = captureSel;
                docEl.onkeyup = captureSel;
            }
        }
    }

    function updateSelChip() {
        const chip = $("#selChip"), q = $("#question");
        if (!chip) return;
        if (selection) {
            chip.classList.remove("hidden");
            chip.firstElementChild.textContent = "Focused: “" + selection.slice(0, 90) + (selection.length > 90 ? "…" : "") + "”";
            if (q) q.placeholder = "Ask about highlighted text...";
        } else {
            chip.classList.add("hidden");
            if (q) q.placeholder = "Ask a question...";
        }
    }

    function bindModal() {
        const { state, save, render } = S();
        const close = () => { modal = null; render(); };
        $("#closeModal").onclick = close;
        $("#sgBackdrop").onclick = e => { if (e.target.id === "sgBackdrop") close(); };
        document.querySelectorAll("[data-minput]").forEach(b => b.onclick = () => {
            const ta = $("#mNotesInput"); if (ta) modal.body = ta.value;
            const tp = $("#mTopic"); if (tp) modal.topic = tp.value;
            if (b.dataset.minput === "notes") { modal.input = "notes"; render(); }
            else { modal.input = "file"; }
        });
        const ta = $("#mNotesInput"); if (ta) ta.oninput = e => { modal.body = e.target.value; };
        const tp = $("#mTopic"); if (tp) tp.oninput = e => { modal.topic = e.target.value; };
        const fi = $("#mFileInput");
        if (fi) fi.onchange = e => {
            const added = [...e.target.files];
            modal.files.push(...added);
            modal.input = "file";
            if (modal.mode === "new" && !modal.topic.trim() && added[0]) modal.topic = added[0].name.replace(/\.[^.]+$/, "");
            render();
        };
        document.querySelectorAll("[data-m-rmnew]").forEach(b => b.onclick = () => { modal.files.splice(+b.dataset.mRmnew, 1); render(); });
        document.querySelectorAll("[data-m-rmexist]").forEach(b => b.onclick = () => { modal.removedFiles.push(b.dataset.mRmexist); render(); });

        $("#mSubmit").onclick = async () => {
            if (busy) return;
            const status = $("#mStatus"), btn = $("#mSubmit");
            const isEdit = modal.mode === "edit";
            const course = modal.course || state.activeCourse || (state.courses[0] ? state.courses[0].name : "General");
            const topic = (isEdit ? modal.topic : ($("#mTopic") ? $("#mTopic").value : modal.topic) || "").trim();
            const pasted = ($("#mNotesInput") ? $("#mNotesInput").value : modal.body).trim();
            if (!isEdit && !topic) {
                status.textContent = "Please enter a name for the lecture notes.";
                if ($("#mTopic")) $("#mTopic").focus();
                return;
            }
            if (!pasted && !modal.files.length && !modal.existingFiles.filter(f => !modal.removedFiles.includes(f)).length) {
                status.textContent = "Please upload a file or paste some notes first.";
                return;
            }
            if (!state.courses.some(c => c.name === course)) {
                state.courses.push({ id: state.courses.reduce((m, x) => Math.max(m, x.id), 0) + 1, name: course });
                save("courses");
            }
            state.activeCourse = course; save("activeCourse");

            busy = true; btn.disabled = true; btn.textContent = "Working…";
            let item;
            if (isEdit) {
                item = guideById(modal.id);
                if (!item) { busy = false; modal = null; render(); return; }
                item.body = pasted;
                modal.removedFiles.forEach(fn => {
                    item.files = (item.files || []).filter(x => x !== fn);
                    item.body = removeFileFromBody(item.body || "", fn);
                });
                item.summary = null; item.keywords = null; item.explain = {}; item.guide = null;
            } else {
                const autoTitle = topic || (modal.files[0] ? modal.files[0].name.replace(/\.[^.]+$/, "") : pasted.split(/\s+/).slice(0, 5).join(" "));
                item = {
                    id: state.guides.reduce((m, x) => Math.max(m, x.id), 0) + 1,
                    title: autoTitle || "Untitled", course, body: pasted,
                    guide: null, summary: null, keywords: null, explain: {}, chat: [],
                    sourceType: pasted ? "notes" : "file", files: [],
                    created: Date.now(), updated: Date.now(), unified: true
                };
            }

            if (modal.files.length) {
                const ok = await importFiles(modal.files, item, status);
                if (!ok) { busy = false; btn.disabled = false; btn.textContent = "✨ " + (isEdit ? "Update & Regenerate" : "Generate"); return; }
            }

            const hasFiles = (item.files && item.files.length > 0);
            const hasManual = !!(item.body.replace(/--- Added from file: .+? ---[\s\S]*?(?=\n--- |$)/g, "").trim());
            item.sourceType = hasFiles && hasManual ? "both" : hasFiles ? "file" : "notes";
            item.updated = Date.now();

            status.textContent = "Generating study guide…";
            try {
                if ((item.body || "").trim()) {
                    item.guide = hasKey()
                        ? await callAI("Create a comprehensive, beginner-friendly STUDY GUIDE in Markdown from the study material below. It must be long and thorough but easy to understand. Use this structure: '# <Title>', '## Introduction', '## Key Concepts' (explain each concept in plain language with an analogy or example), '## Detailed Notes' (organised by topic, with ### subsections and bullet points), '## Applications', '## Review Questions' (with short answers), '## Quick Revision Cheat Sheet'. Use **bold** for key terms.\n\nMATERIAL:\n" + clip(item.body), 8192)
                        : localGuide(item);
                }
            } catch (e) {
                alert("AI error: " + e.message);
            }

            if (!isEdit) state.guides.push(item);
            save("guides");
            current = item.id;
            tab = "guide";
            editingGuide = false;
            modal = null;
            busy = false;
            if (!isEdit && location.hash !== "#notes") location.hash = "#notes";
            else render();
        };
    }

    function renderPanel() {
        const n = current ? guideById(current) : null, p = $("#panel");
        if (!p || !n) return;
        p.innerHTML = panelHtml(n);
        const run = async (btn, fn) => {
            if (busy) return;
            busy = true; btn.textContent = "Working…"; btn.disabled = true;
            try { await fn(); n.updated = Date.now(); } catch (e) { alert("AI error: " + e.message); }
            busy = false; S().save("guides"); renderPanel();
        };
        if (tab === "summary") $("#doSummary").onclick = e => run(e.target, async () => {
            if (!(n.body || "").trim()) throw new Error("No source notes or files yet. Click Edit / Add Sources.");
            n.summary = hasKey()
                ? await callAI("Summarize the following study material in clear concise bullet points (use '• ' bullets, max 10). Keep key definitions.\n\n" + clip(n.body))
                : localSummary(n.body);
        });
        if (tab === "keywords") {
            $("#doKeywords").onclick = e => run(e.target, async () => {
                if (!(n.body || "").trim()) throw new Error("No source notes or files yet. Click Edit / Add Sources.");
                if (hasKey()) {
                    const r = await callAI("List the 12 most important keywords or key terms from this study material. Return ONLY a comma-separated list, no numbering or extra text.\n\n" + clip(n.body));
                    n.keywords = r.split(/[,\n]/).map(s => s.replace(/^[-•*\d.\s]+/, "").trim()).filter(Boolean).slice(0, 15);
                } else n.keywords = localKeywords(n.body);
                n.explain = {};
            });
            p.querySelectorAll("[data-kw]").forEach(b => b.onclick = () => run(b, async () => {
                const k = b.dataset.kw; n.explain = n.explain || {};
                if (hasKey()) {
                    const more = n.explain[k] ? " Give a deeper, more detailed explanation with an example, building on: " + n.explain[k] : "";
                    n.explain[k] = await callAI("Explain the term \"" + k + "\" clearly for a student, in the context of this study material. Be concise." + more + "\n\nMaterial:\n" + clip(n.body));
                } else {
                    const ctx = contextFor(n.body, k, n.explain[k] ? 6 : 3);
                    n.explain[k] = ctx.length ? "How it appears in your study material:\n" + ctx.map(s => "• " + s).join("\n") + "\n\n(Offline mode. Add a Gemini API key in Settings for real explanations.)" : "No context found.";
                }
            }));
        }
        if (tab === "guide") {
            $("#doGuide").onclick = e => run(e.target, async () => {
                if (!(n.body || "").trim()) throw new Error("No source notes or files yet. Click Edit / Add Sources.");
                n.guide = hasKey()
                    ? await callAI("Create a comprehensive, beginner-friendly STUDY GUIDE in Markdown from the study material below. It must be long and thorough but easy to understand. Use this structure: '# <Title>', '## Introduction', '## Key Concepts' (explain each concept in plain language with an analogy or example), '## Detailed Notes' (organised by topic, with ### subsections and bullet points), '## Applications', '## Review Questions' (with short answers), '## Quick Revision Cheat Sheet'. Use **bold** for key terms.\n\nMATERIAL:\n" + clip(n.body), 8192)
                    : localGuide(n);
                editingGuide = false;
            });
            const ge = $("#gvEdit");
            if (ge) ge.onclick = () => { editingGuide = !editingGuide; renderPanel(); };
            const gb = $("#gvBody");
            if (gb) gb.oninput = () => { n.guide = gb.value; n.updated = Date.now(); S().save("guides"); };
            const gc = $("#gvCopy");
            if (gc) gc.onclick = () => navigator.clipboard.writeText(n.guide || "").then(() => alert("Copied!"));
        }
    }

    function renderAiPanel() {
        const n = current ? guideById(current) : null, a = $("#aiPanel");
        if (!a || !n) return;
        a.innerHTML = aiPanelHtml(n);
        $("#aiExpand").onclick = () => { aiExpanded = !aiExpanded; S().render(); };
        const cl = $("#aiClear");
        if (cl) cl.onclick = () => { n.chat = []; S().save("guides"); renderAiPanel(); };
        const cs = $("#clearSel");
        if (cs) cs.onclick = () => { selection = ""; updateSelChip(); };
        a.querySelectorAll("[data-quick]").forEach(b => b.onclick = () => ask(b.dataset.quick));
        const go = () => { const q = $("#question").value.trim(); if (q) { $("#question").value = ""; ask(q); } };
        $("#askBtn").onclick = go;
        $("#question").onkeydown = e => { if (e.key === "Enter") go(); };
        const c = $("#chat"); if (c) c.scrollTop = c.scrollHeight;
    }

    async function ask(q) {
        const n = current ? guideById(current) : null;
        if (!n || busy) return;
        busy = true;
        const scope = n.guide || n.body || "";
        const ctx = selection;
        n.chat = n.chat || [];
        const entry = { q, a: "Thinking…", ctx };
        n.chat.push(entry);
        const btn = $("#askBtn"); if (btn) btn.disabled = true;
        renderAiPanel();
        try {
            if (hasKey()) {
                entry.a = await callAI("You are a friendly tutor. A student is reading the study guide below and has a question. Answer clearly and simply, with an example if helpful.\n\n" +
                    (ctx ? "HIGHLIGHTED PART THE STUDENT IS FOCUSING ON:\n\"" + ctx + "\"\n\n" : "") +
                    "STUDY GUIDE:\n" + clip(scope) + "\n\nQUESTION: " + q);
            } else entry.a = localAnswer(scope, q, ctx);
        } catch (e) { entry.a = "⚠ " + e.message; }
        busy = false; S().save("guides"); renderAiPanel();
    }

    return { html, bind, openGuideById, openNew, openNewModal, openEditModal, modalHtml: () => modal ? modalHtml() : "", bindModal: () => { if (modal) bindModal(); }, relDate, wordCount, itemIcon, extractFile: extract };
})();
