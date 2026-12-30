(function () {
    "use strict";
    const SUPABASE_URL = "https://qfynbnkymernhvnegvmj.supabase.co";
    const SUPABASE_KEY = "sb_publishable_NpSLMsFLcpqfirkGstfvDw_0cdVg8aj";

    const LOCAL_ONLY_KEYS = new Set(["apiKey"]);
    const LEGACY_KEYS = [
        "name", "fullName", "role", "avatar", "avatarBg",
        "courses", "activeCourse", "guides", "quizzes", "quizResults",
        "calEvents", "tasks", "events", "theme", "accent",
        "model", "availModels", "pomoCfg", "pomoToday", "sgDocSplit"
    ];

    const esc = s => String(s || "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

    const sb = (window.supabase && typeof window.supabase.createClient === "function")
        ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY)
        : null;

    let currentSession = null;
    let currentUser = null;
    const syncTimers = {};

    function getCurrentEmail() {
        return (currentUser && currentUser.email ? currentUser.email : "").trim().toLowerCase();
    }
    function getCurrentUser() {
        if (!currentUser) return null;
        const meta = currentUser.user_metadata || {};
        const appMeta = currentUser.app_metadata || {};
        return {
            id: currentUser.id,
            email: getCurrentEmail(),
            fullName: meta.full_name || meta.name || getCurrentEmail().split("@")[0] || "Student",
            avatarUrl: meta.avatar_url || meta.picture || "",
            provider: appMeta.provider === "google" ? "google" : "email"
        };
    }
    function prefix() {
        const em = getCurrentEmail();
        return em ? ("studora.u." + em + ".") : "studora.";
    }

    function hasLegacyData() {
        return LEGACY_KEYS.some(k => localStorage.getItem("studora." + k) !== null);
    }

    async function pullFromCloud() {
        if (!sb || !currentUser) return;
        const pfx = prefix();
        const { data, error } = await sb.from("user_data").select("key, value");
        if (error) {
            console.warn("Studora cloud pull error:", error.message);
            return;
        }
        const rows = data || [];
        if (rows.length > 0) {
            rows.forEach(r => {
                try { localStorage.setItem(pfx + r.key, JSON.stringify(r.value)); } catch (e) {}
            });
        } else {
            // New cloud account: migrate local legacy data if user opted in (or first time)
            const wantImport = localStorage.getItem("studora.auth.importPending") !== "0";
            if (wantImport && hasLegacyData()) {
                const upserts = [];
                LEGACY_KEYS.forEach(k => {
                    const raw = localStorage.getItem("studora." + k);
                    if (raw !== null) {
                        localStorage.setItem(pfx + k, raw);
                        localStorage.removeItem("studora." + k);
                        try { upserts.push({ user_id: currentUser.id, key: k, value: JSON.parse(raw), updated_at: new Date().toISOString() }); } catch (e) {}
                    }
                });
                if (upserts.length) await sb.from("user_data").upsert(upserts, { onConflict: "user_id,key" });
            }
            localStorage.removeItem("studora.auth.importPending");
        }

        // Seed profile from Google/Auth metadata if not set yet
        const u = getCurrentUser();
        if (u) {
            if (localStorage.getItem(pfx + "fullName") === null) {
                localStorage.setItem(pfx + "fullName", JSON.stringify(u.fullName));
            }
            if (localStorage.getItem(pfx + "name") === null) {
                localStorage.setItem(pfx + "name", JSON.stringify(u.fullName.split(/\s+/)[0] || "Student"));
            }
            if (u.avatarUrl && localStorage.getItem(pfx + "avatar") === null) {
                localStorage.setItem(pfx + "avatar", JSON.stringify(u.avatarUrl));
            }
        }
    }

    function syncKey(key, value) {
        if (!sb || !currentUser || LOCAL_ONLY_KEYS.has(key)) return;
        clearTimeout(syncTimers[key]);
        syncTimers[key] = setTimeout(async () => {
            try {
                await sb.from("user_data").upsert({
                    user_id: currentUser.id,
                    key,
                    value: value === undefined ? null : value,
                    updated_at: new Date().toISOString()
                }, { onConflict: "user_id,key" });
            } catch (e) {
                console.warn("Studora cloud sync error:", e);
            }
        }, 350);
    }

    async function clearCloudData() {
        if (!sb || !currentUser) return;
        await sb.from("user_data").delete().eq("user_id", currentUser.id);
    }

    async function signOut() {
        if (sb) {
            try { await sb.auth.signOut(); } catch (e) {}
        }
        currentSession = null;
        currentUser = null;
        location.reload();
    }

    const GOOGLE_SVG = `<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`;
    const LOGO_SVG = `<svg class="brand-logo" viewBox="0 0 36 36" width="38" height="38" aria-hidden="true"><defs><linearGradient id="stAuthLogo" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#c084fc"/><stop offset="100%" stop-color="#7c3aed"/></linearGradient></defs><path d="M18 4 3 11.5 18 19l15-7.5L18 4z" fill="url(#stAuthLogo)"/><path d="M8 15.5v7c0 2.8 4.5 5 10 5s10-2.2 10-5v-7l-10 5-10-5z" fill="#7c3aed" opacity=".88"/><path d="M31 12.5v9" stroke="#e9d5ff" stroke-width="2" stroke-linecap="round"/><circle cx="31" cy="22.5" r="2" fill="#e9d5ff"/></svg>`;

    function showAuthGate(onAuthenticated) {
        const old = document.getElementById("authGate");
        if (old) old.remove();

        let mode = "login";
        const legacyAvailable = hasLegacyData();
        const gate = document.createElement("div");
        gate.id = "authGate";
        gate.className = "auth-gate";
        document.body.appendChild(gate);

        function renderGate(errMsg = "", infoMsg = "", busy = false) {
            const importBox = legacyAvailable
                ? `<label class="auth-check"><input type="checkbox" id="authImport" checked> Import existing notes & courses from this browser</label>`
                : "";

            gate.innerHTML = `
              <div class="auth-card">
                <div class="auth-brand">
                  ${LOGO_SVG}
                  <div>
                    <h1>Studora</h1>
                    <p>Sign in to sync your courses, notes, quizzes & schedule.</p>
                  </div>
                </div>
                <div class="auth-tabs">
                  <button type="button" class="auth-tab${mode === "login" ? " active" : ""}" data-mode="login">Log In</button>
                  <button type="button" class="auth-tab${mode === "signup" ? " active" : ""}" data-mode="signup">Sign Up</button>
                </div>
                <button type="button" class="auth-google-btn" id="authGoogleBtn" ${busy ? "disabled" : ""}>${GOOGLE_SVG}<span>${busy ? "Redirecting to Google…" : "Continue with Google"}</span></button>
                <div class="auth-or"><span>or with email</span></div>
                <form id="authForm" class="auth-form">
                  ${mode === "signup" ? `<label>Full name</label><input class="field" id="afName" type="text" required placeholder="e.g. Alex Morgan" autocomplete="name">` : ""}
                  <label>Email address</label>
                  <input class="field" id="afEmail" type="email" required placeholder="you@gmail.com" autocomplete="email">
                  <label>Password</label>
                  <input class="field" id="afPass" type="password" required minlength="6" placeholder="${mode === "signup" ? "At least 6 characters" : "Enter your password"}" autocomplete="${mode === "signup" ? "new-password" : "current-password"}">
                  ${importBox}
                  ${errMsg ? `<div class="auth-err">${esc(errMsg)}</div>` : ""}
                  ${infoMsg ? `<div class="auth-info">${esc(infoMsg)}</div>` : ""}
                  <button class="btn auth-submit" type="submit" ${busy ? "disabled" : ""}>${busy ? "Please wait…" : (mode === "signup" ? "Create Account" : "Log In")}</button>
                </form>
              </div>`;

            gate.querySelectorAll(".auth-tab").forEach(b => {
                b.onclick = () => { mode = b.dataset.mode; renderGate(); };
            });

            const gBtn = gate.querySelector("#authGoogleBtn");
            if (gBtn) {
                gBtn.onclick = async () => {
                    if (!sb) { renderGate("Supabase client failed to load. Check your internet connection."); return; }
                    const imp = gate.querySelector("#authImport");
                    if (imp) localStorage.setItem("studora.auth.importPending", imp.checked ? "1" : "0");
                    renderGate("", "", true);
                    const redirectTo = window.location.origin + window.location.pathname;
                    const { error } = await sb.auth.signInWithOAuth({
                        provider: "google",
                        options: {
                            redirectTo,
                            queryParams: { prompt: "select_account" }
                        }
                    });
                    if (error) {
                        renderGate("Google Sign-In error: " + error.message);
                    }
                };
            }

            const form = gate.querySelector("#authForm");
            if (form) {
                form.onsubmit = async e => {
                    e.preventDefault();
                    if (!sb) { renderGate("Supabase client failed to load. Check your internet connection."); return; }
                    const email = (gate.querySelector("#afEmail").value || "").trim().toLowerCase();
                    const pass = gate.querySelector("#afPass").value || "";
                    const imp = gate.querySelector("#authImport");
                    if (imp) localStorage.setItem("studora.auth.importPending", imp.checked ? "1" : "0");

                    if (mode === "signup") {
                        const fullName = (gate.querySelector("#afName").value || "").trim() || email.split("@")[0];
                        if (pass.length < 6) { renderGate("Password must be at least 6 characters."); return; }
                        renderGate("", "", true);
                        const { data, error } = await sb.auth.signUp({
                            email,
                            password: pass,
                            options: { data: { full_name: fullName } }
                        });
                        if (error) { renderGate(error.message); return; }
                        if (data && data.session) {
                            currentSession = data.session;
                            currentUser = data.session.user;
                            await pullFromCloud();
                            gate.remove();
                            if (typeof onAuthenticated === "function") onAuthenticated();
                            else location.reload();
                        } else {
                            mode = "login";
                            renderGate("", "Account created! Check your email inbox to confirm your address, then Log In.");
                        }
                    } else {
                        renderGate("", "", true);
                        const { data, error } = await sb.auth.signInWithPassword({ email, password: pass });
                        if (error) { renderGate(error.message); return; }
                        currentSession = data.session;
                        currentUser = data.session.user;
                        await pullFromCloud();
                        gate.remove();
                        if (typeof onAuthenticated === "function") onAuthenticated();
                        else location.reload();
                    }
                };
            }
        }

        renderGate();
    }

    async function init() {
        if (!sb) return false;
        const { data } = await sb.auth.getSession();
        if (data && data.session && data.session.user) {
            currentSession = data.session;
            currentUser = data.session.user;
            // Clean OAuth hash/code params from URL if present
            if (location.hash && location.hash.includes("access_token=")) {
                history.replaceState(null, "", location.pathname + "#home");
            }
            await pullFromCloud();
            return true;
        }
        return false;
    }

    window.StudoraAuth = {
        init,
        getCurrentEmail,
        getCurrentUser,
        prefix,
        syncKey,
        clearCloudData,
        signOut,
        showAuthGate
    };
})();
