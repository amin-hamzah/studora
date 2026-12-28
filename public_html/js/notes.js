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
        const model = S().store.get("model", "gemini-2.5-flash");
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
    async function importFiles(files, note, status) {
        for (const f of files) {
            status.textContent = "Reading " + f.name + "…";
            try {
                const t = (await extract(f)).trim();
                if (!t) { status.textContent = f.name + ": no readable text found."; continue; }
                append(note, t, "Added from file: " + f.name);
                status.textContent = "Added " + f.name + " ✓";
            } catch (e) { status.textContent = "⚠ " + f.name + ": " + e.message; return false; }
        }
        return true;
    }
    function append(note, text, label) {
        note.body = (note.body ? note.body.trimEnd() + "\n\n" : "") + (label ? "--- " + label + " ---\n" : "") + text;
        note.summary = null; note.keywords = null; note.explain = {};
        S().save("notes");
    }

    // ---------- sections (slides / pages) ----------
    function sections(text) {
        const re = /^=== (.+?) ===$/gm, marks = [];
        let m;
        while ((m = re.exec(text))) marks.push({ name: m[1], start: m.index + m[0].length });
        return marks.map((mk, i) => ({ name: mk.name, text: text.slice(mk.start, i + 1 < marks.length ? text.indexOf("=== ", mk.start) : undefined).trim() }));
    }

    // ---------- views ----------
    const note = () => S().state.notes.find(n => n.id === current);
    let nMode = "new"; // new | update
    function html() {
        const q = ($("#search").value || "").toLowerCase();
        if (current && !q && note()) return detailHtml(note());
        current = null;
        return listHtml(q);
    }
    function activeCourse() {
        const { state } = S();
        if (!state.courses.some(c => c.name === state.activeCourse)) { state.activeCourse = state.courses[0] ? state.courses[0].name : ""; S().save("activeCourse"); }
        return state.activeCourse;
    }
    function listHtml(q) {
        const { state, esc } = S();
        if (!state.courses.length) return `<h1 class="page">Notes</h1><p style="color:var(--muted);margin-bottom:16px">Notes belong to a course. Add or choose a course first.</p><a class="btn" href="#courses">Go to Courses</a>`;
        const course = activeCourse();
        const mine = state.notes.filter(n => n.course === course);
        const list = mine.filter(n => (n.title + n.body).toLowerCase().includes(q));
        if (!mine.length) nMode = "new";
        const mb = (m, label, dis) => `<button class="btn ${nMode === m ? "" : "ghost"}" data-nmode="${m}" ${dis ? "disabled" : ""} style="flex:0;white-space:nowrap">${label}</button>`;
        return `<h1 class="page">Notes</h1>
        <div class="form-row" style="align-items:center"><span style="flex:0;color:var(--muted)">Course</span>
          <select class="field" id="nCourse">${state.courses.map(c => `<option ${c.name === course ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
        <div class="form-row">${mb("new", "＋ New note")}${mb("update", "Update an existing note", !mine.length)}</div>
        ${nMode === "update"
            ? `<select class="field" id="nTarget" style="margin-bottom:12px">${mine.map(n => `<option value="${n.id}">${esc(n.title)}</option>`).join("")}</select>`
            : `<input class="field" id="nTitle" placeholder="Note title" style="margin-bottom:12px">`}
        <textarea class="field" id="nBody" placeholder="${nMode === "update" ? "Paste a new passage to add to this note… (or upload files below)" : "Paste a passage or write your note here… (or upload files below)"}"></textarea>
        <div class="form-row" style="margin-top:12px;align-items:center">
          <label class="btn ghost" style="flex:0;white-space:nowrap;cursor:pointer">📎 Upload files
            <input type="file" id="nFiles" multiple hidden accept=".pdf,.pptx,.docx,.txt,.md,.csv,.json,.html,.js,.java,.py,.c,.cpp,.xml,.rtf,text/*"></label>
          <span id="nFileNames" style="color:var(--muted);flex:1">PDF, PowerPoint (.pptx), Word (.docx) or text files</span>
          <button class="btn" id="createNote" style="flex:0;white-space:nowrap">${nMode === "update" ? "Add to note" : "Save note"}</button></div>
        <div id="nStatus" style="color:var(--muted)"></div>
        <h3 style="margin:28px 0 6px">Notes in ${esc(course)}</h3>
        ${list.map(n => `<div class="nrow"><div><strong>${esc(n.title)}</strong>
            <div class="snip">${esc((n.body || "").replace(/^=== .+? ===$/gm, "").replace(/^--- .+? ---$/gm, "").trim().slice(0, 110))}</div></div>
            <div style="white-space:nowrap"><button class="btn ghost" data-open="${n.id}">Open</button> <button class="btn del" data-rm="${n.id}">Delete</button></div></div>`).join("")
            || "<p style='color:var(--muted)'>No notes in this course yet.</p>"}`;
    }
    const openNote = id => { current = id; tab = "summary"; selection = ""; if (location.hash === "#notes") S().render(); else location.hash = "#notes"; };
    function detailHtml(n) {
        const { state, esc } = S();
        return `<button class="btn ghost" id="back">← All notes</button><br><br>
        <div class="form-row"><input class="field" id="dTitle" value="${esc(n.title)}" style="font-size:1.4rem;font-weight:700">
          <select class="field" id="dCourse" style="flex:0 0 260px">${state.courses.map(c => `<option ${c.name === n.course ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
        <div class="card" style="margin-bottom:18px">
          <div class="card-head"><h2 style="font-size:1.2rem">Content</h2><small id="wc" style="color:var(--muted)"></small></div>
          <textarea class="field" id="dBody" style="min-height:260px" placeholder="Your note content…">${esc(n.body || "")}</textarea>
          <div style="color:var(--muted);margin:8px 0 14px;font-size:.9rem">💡 Select any part of the text above, then use “Explain selection” or ask about it in the Ask AI tab. Edits save automatically.</div>
          <div class="form-row"><button class="btn" id="explainSel">✨ Explain selection</button></div>
          <hr style="border:0;border-top:1px solid var(--border);margin:6px 0 16px">
          <h3 style="margin-bottom:10px">Update this note</h3>
          <textarea class="field" id="addText" placeholder="Paste another passage to add…" style="min-height:70px"></textarea>
          <div class="form-row" style="margin-top:10px;align-items:center">
            <button class="btn ghost" id="addPassage" style="flex:0;white-space:nowrap">➕ Add passage</button>
            <label class="btn ghost" style="flex:0;white-space:nowrap;cursor:pointer">📎 Add files
              <input type="file" id="addFiles" multiple hidden accept=".pdf,.pptx,.docx,.txt,.md,.csv,.json,.html,.js,.java,.py,.c,.cpp,.xml,.rtf,text/*"></label>
            <span id="addStatus" style="color:var(--muted);flex:1"></span></div></div>
        <div class="form-row" id="tabs">
          ${[["summary", "📋 Summary"], ["keywords", "🔑 Keywords"], ["guide", "📚 Study Guide"], ["ask", "💬 Ask AI"]].map(([k, l]) =>
            `<button class="btn ${tab === k ? "" : "ghost"}" data-tab="${k}" style="flex:0;white-space:nowrap">${l}</button>`).join("")}
          <span style="flex:1;color:var(--muted);align-self:center">${hasKey() ? "🟢 Gemini AI connected" : "⚪ Offline mode — add a Gemini key in Settings for real AI"}</span></div>
        <div class="card" id="panel"></div>`;
    }

    function panelHtml(n) {
        const { esc } = S();
        if (tab === "summary") {
            return `<div class="card-head"><h2 style="font-size:1.2rem">Summary</h2><button class="btn" id="doSummary">${n.summary ? "Regenerate" : "Summarize"}</button></div>
              <div id="out">${n.summary ? mdLite(n.summary) : "<span style='color:var(--muted)'>Click “Summarize” to condense this note.</span>"}</div>`;
        }
        if (tab === "keywords") {
            const kws = n.keywords || [];
            return `<div class="card-head"><h2 style="font-size:1.2rem">Keywords</h2><button class="btn" id="doKeywords">${kws.length ? "Regenerate" : "Extract keywords"}</button></div>
              ${kws.length ? kws.map(k => `<div class="kw"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
                  <strong style="color:var(--accent)">${esc(k)}</strong>
                  <button class="btn ghost" data-kw="${esc(k)}">${(n.explain || {})[k] ? "Explain more" : "Explain"}</button></div>
                  ${(n.explain || {})[k] ? `<div class="kwx">${mdLite(n.explain[k])}</div>` : ""}</div>`).join("") :
                "<span style='color:var(--muted)'>Click “Extract keywords”, then press Explain on any keyword for more detail.</span>"}`;
        }
        if (tab === "guide") {
            const g = n.guide, st = S().state;
            return `<div class="card-head"><h2 style="font-size:1.2rem">Study Guide</h2><button class="btn" id="doGuide">${g ? "Regenerate" : "Generate study guide"}</button></div>` +
              (g ? `<div class="form-row"><input class="field" id="gTitle" value="${esc(n.guideTitle || "Study Guide: " + n.title)}">
                  <select class="field" id="gCourse" style="flex:0 0 240px">${st.courses.map(c => `<option ${c.name === n.course ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select>
                  <button class="btn" id="saveGuide" style="white-space:nowrap">💾 ${n.guideSavedId ? "Update in course" : "Save to course"}</button></div>
                  <div id="gMsg" style="color:var(--muted);margin-bottom:10px">${n.guideSavedId ? "Saved ✓ — find it in <a class='link' href='#courses'>Courses</a>." : ""}</div>
                  <div class="guide">${mdFull(g)}</div>`
                : "<span style='color:var(--muted)'>Turns this note into a complete, easy-to-read study guide (overview, key concepts, detailed notes, review questions). Then save it to a course.</span>");
        }
        const secs = sections(n.body || "");
        return `<h2 style="font-size:1.2rem;margin-bottom:12px">Ask AI about your note</h2>
          <div class="form-row"><select class="field" id="focus"><option value="-1">Whole note</option>
            ${secs.map((s, i) => `<option value="${i}">${esc(s.name)}</option>`).join("")}</select></div>
          <div id="selChip" class="chip ${selection ? "" : "hidden"}">${selection ? "Selected: “" + esc(selection.slice(0, 120)) + (selection.length > 120 ? "…" : "") + "”" : ""} <button class="btn del" id="clearSel" style="padding:0 6px">✕</button></div>
          <div id="chat">${(n.chat || []).map(m => chatHtml(m)).join("")}</div>
          <div class="form-row"><input class="field" id="question" placeholder="e.g. I don't understand this slide — explain it simply">
            <button class="btn" id="askBtn">Ask</button></div>`;
    }
    const chatHtml = m => `<div class="msg q">${S().esc(m.q)}${m.ctx ? `<small>re: “${S().esc(m.ctx.slice(0, 80))}…”</small>` : ""}</div><div class="msg a">${mdLite(m.a)}</div>`;

    // ---------- bindings ----------
    function bind() {
        const { state, save, render } = S();
        const v = $("#view");
        if (!current) {
            const files = $("#nFiles");
            if (!files) return;
            $("#nCourse").onchange = e => { state.activeCourse = e.target.value; save("activeCourse"); nMode = "new"; render(); };
            v.querySelectorAll("[data-nmode]").forEach(b => b.onclick = () => { nMode = b.dataset.nmode; render(); });
            files.onchange = () => $("#nFileNames").textContent = [...files.files].map(f => f.name).join(", ") || "PDF, PowerPoint (.pptx), Word (.docx) or text files";
            $("#createNote").onclick = async () => {
                const status = $("#nStatus"), body = $("#nBody").value.trim();
                let n;
                if (nMode === "update") {
                    n = state.notes.find(x => x.id === +$("#nTarget").value);
                    if (!n) return;
                    if (!body && !files.files.length) { status.textContent = "Paste a passage or choose a file to add."; return; }
                    if (body) append(n, body, "Added passage");
                } else {
                    const title = $("#nTitle").value.trim() || (files.files[0] ? files.files[0].name.replace(/\.[^.]+$/, "") : "");
                    if (!title) { status.textContent = "Please enter a title."; return; }
                    n = { id: state.notes.reduce((m, x) => Math.max(m, x.id), 0) + 1, title, course: $("#nCourse").value, body: body, chat: [], explain: {} };
                    state.notes.push(n);
                }
                const ok = files.files.length ? await importFiles([...files.files], n, status) : true;
                save("notes");
                if (ok) { nMode = "new"; current = n.id; tab = "summary"; render(); }
            };
            v.querySelectorAll("[data-open]").forEach(b => b.onclick = () => { current = +b.dataset.open; tab = "summary"; selection = ""; render(); });
            v.querySelectorAll("[data-rm]").forEach(b => b.onclick = () => { if (confirm("Delete this note?")) { state.notes = state.notes.filter(n => n.id !== +b.dataset.rm); save("notes"); render(); } });
            return;
        }
        const n = note();
        const body = $("#dBody"), wc = $("#wc");
        const count = () => wc.textContent = (body.value.trim() ? body.value.trim().split(/\s+/).length : 0) + " words";
        count();
        body.oninput = () => { n.body = body.value; save("notes"); count(); };
        const grab = () => {
            const s = body.value.substring(body.selectionStart, body.selectionEnd).trim();
            if (s) { selection = s; const chip = $("#selChip"); if (chip) { chip.classList.remove("hidden"); chip.firstChild.textContent = "Selected: “" + s.slice(0, 120) + "” "; } }
        };
        ["select", "mouseup", "keyup"].forEach(ev => body.addEventListener(ev, grab));
        $("#dTitle").oninput = e => { n.title = e.target.value; save("notes"); };
        $("#dCourse").onchange = e => { n.course = e.target.value; save("notes"); };
        $("#back").onclick = () => { current = null; render(); };
        $("#addPassage").onclick = () => {
            const t = $("#addText").value.trim();
            if (!t) return;
            append(n, t, "Added passage"); render();
        };
        $("#addFiles").onchange = async e => { const ok = await importFiles([...e.target.files], n, $("#addStatus")); if (ok) render(); };
        $("#explainSel").onclick = () => {
            grab();
            if (!selection) { alert("Select some text in the content box first."); return; }
            tab = "ask"; renderPanel(); ask("Explain this part simply, as if I'm a beginner.");
        };
        $("#tabs").onclick = e => { const t = e.target.dataset.tab; if (t) { tab = t; $("#tabs").querySelectorAll("[data-tab]").forEach(b => b.classList.toggle("ghost", b.dataset.tab !== tab)); renderPanel(); } };
        renderPanel();
    }

    function renderPanel() {
        const n = note(), p = $("#panel");
        if (!p) return;
        p.innerHTML = panelHtml(n);
        const run = async (btn, fn) => {
            if (busy) return; busy = true; const old = btn.textContent; btn.textContent = "Working…"; btn.disabled = true;
            try { await fn(); } catch (e) { alert("AI error: " + e.message); }
            busy = false; S().save("notes"); renderPanel();
        };
        if (tab === "summary") $("#doSummary").onclick = e => run(e.target, async () => {
            if (!(n.body || "").trim()) throw new Error("This note is empty.");
            n.summary = hasKey()
                ? await callAI("Summarize the following study material in clear concise bullet points (use '• ' bullets, max 10). Keep key definitions.\n\n" + clip(n.body))
                : localSummary(n.body);
        });
        if (tab === "keywords") {
            $("#doKeywords").onclick = e => run(e.target, async () => {
                if (!(n.body || "").trim()) throw new Error("This note is empty.");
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
                    n.explain[k] = ctx.length ? "How it appears in your note:\n" + ctx.map(s => "• " + s).join("\n") + "\n\n(Offline mode. Add a Gemini API key in Settings for real explanations.)" : "No context found.";
                }
            }));
        }
        if (tab === "guide") {
            $("#doGuide").onclick = e => run(e.target, async () => {
                if (!(n.body || "").trim()) throw new Error("This note is empty.");
                n.guide = hasKey()
                    ? await callAI("Create a comprehensive, beginner-friendly STUDY GUIDE in Markdown from the study material below. It must be long and thorough but easy to understand. Use this structure: '# <Title>', '## Overview', '## Key Concepts' (explain each concept in plain language with an analogy or example), '## Detailed Notes' (organised by topic, following the order of the slides/pages, with ### subsections and bullet points), '## Worked Examples' (if relevant), '## Common Mistakes', '## Review Questions' (with short answers), '## Quick Revision Cheat Sheet'. Use **bold** for key terms.\n\nMATERIAL:\n" + clip(n.body), 8192)
                    : localGuide(n);
            });
            const sg = $("#saveGuide");
            if (sg) sg.onclick = () => {
                const st = S().state, title = $("#gTitle").value.trim() || "Study Guide: " + n.title;
                n.guideTitle = title;
                let g = st.guides.find(x => x.id === n.guideSavedId);
                if (g) { g.title = title; g.course = $("#gCourse").value; g.body = n.guide; }
                else { g = { id: st.guides.reduce((m, x) => Math.max(m, x.id), 0) + 1, title, course: $("#gCourse").value, body: n.guide, noteId: n.id, created: Date.now() }; st.guides.push(g); n.guideSavedId = g.id; }
                S().save("guides"); S().save("notes"); renderPanel();
            };
        }
        if (tab === "ask") {
            $("#clearSel").onclick = () => { selection = ""; $("#selChip").classList.add("hidden"); };
            const go = () => { const q = $("#question").value.trim(); if (q) { $("#question").value = ""; ask(q); } };
            $("#askBtn").onclick = go;
            $("#question").onkeydown = e => { if (e.key === "Enter") go(); };
            const c = $("#chat"); c.scrollTop = c.scrollHeight;
        }
    }

    async function ask(q) {
        const n = note();
        if (busy) return;
        busy = true;
        const secs = sections(n.body || ""), f = +($("#focus") ? $("#focus").value : -1);
        const scope = f >= 0 && secs[f] ? secs[f].text : n.body || "";
        const scopeName = f >= 0 && secs[f] ? secs[f].name : "whole note";
        n.chat = n.chat || [];
        const entry = { q, a: "Thinking…", ctx: selection };
        n.chat.push(entry);
        const btn = $("#askBtn"); if (btn) btn.disabled = true;
        renderPanel();
        try {
            if (hasKey()) {
                entry.a = await callAI("You are a friendly tutor. A student is studying the material below and has a question. Answer clearly and simply, with an example if helpful.\n\n" +
                    "FOCUS: " + scopeName + "\n" + (selection ? "PART THE STUDENT DOESN'T UNDERSTAND:\n\"" + selection + "\"\n\n" : "") +
                    "STUDY MATERIAL:\n" + clip(scope) + (f >= 0 ? "" : "") + "\n\nQUESTION: " + q);
            } else entry.a = localAnswer(scope, q, selection);
        } catch (e) { entry.a = "⚠ " + e.message; }
        busy = false; S().save("notes"); renderPanel();
    }

    // ---------- saved guide viewer (opened from Courses) ----------
    let openGuide = null, editing = false;
    const guide = () => S().state.guides.find(g => g.id === openGuide);
    function guideHtml() {
        const g = guide(), { esc, state } = S();
        if (!g) return `<h1 class="page">Study guide not found</h1><a class="btn" href="#courses">← Back to Courses</a>`;
        return `<a class="btn ghost" href="#courses">← Back to Courses</a><br><br>
          <div class="form-row"><input class="field" id="gvTitle" value="${esc(g.title)}" style="font-size:1.4rem;font-weight:700">
            <select class="field" id="gvCourse" style="flex:0 0 260px">${state.courses.map(c => `<option ${c.name === g.course ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
          <div class="form-row"><button class="btn ghost" id="gvEdit" style="flex:0;white-space:nowrap">${editing ? "👁 View" : "✏️ Edit"}</button>
            <button class="btn ghost" id="gvCopy" style="flex:0;white-space:nowrap">📋 Copy</button>
            <button class="btn del" id="gvDel" style="flex:0;white-space:nowrap">Delete</button></div>
          <div class="card">${editing ? `<textarea class="field" id="gvBody" style="min-height:500px">${esc(g.body)}</textarea>` : `<div class="guide">${mdFull(g.body)}</div>`}</div>`;
    }
    function guideBind() {
        const g = guide(); if (!g) return;
        const { save, render } = S();
        $("#gvTitle").oninput = e => { g.title = e.target.value; save("guides"); };
        $("#gvCourse").onchange = e => { g.course = e.target.value; save("guides"); };
        $("#gvEdit").onclick = () => { editing = !editing; render(); };
        const b = $("#gvBody"); if (b) b.oninput = () => { g.body = b.value; save("guides"); };
        $("#gvCopy").onclick = () => navigator.clipboard.writeText(g.body).then(() => alert("Copied!"));
        $("#gvDel").onclick = () => { if (confirm("Delete this study guide?")) { S().state.guides = S().state.guides.filter(x => x !== g); save("guides"); location.hash = "#courses"; } };
    }
    const openGuideById = id => { openGuide = id; editing = false; location.hash = "#guide"; };

    return { html, bind, guideHtml, guideBind, openGuideById, openNote };
})();
