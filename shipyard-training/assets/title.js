/* Title screen and update check.
   The title covers the page while the files load; its bar counts files that have really arrived.
   There is one published version. The page it is served from names that version, so a check reads that page again
   past every cache. Newer at the title: load it. Newer while someone is playing: offer it, never interrupt.
   The practice save lives in the browser and is not touched by either. */
(function () {
  'use strict';
  const el = document.getElementById('title-screen');
  const line = document.getElementById('title-line');
  const fill = document.getElementById('title-fill');
  const SEEN = 'kex-training:title-seen'; const TRIED = 'kex-training:update-tried';
  const CHECK_LIMIT_MS = 2500; const FIRST_SHOW_MS = 1600; const EVERY_MS = 10 * 60 * 1000; const RETURN_MS = 60 * 1000;
  const get = (k) => { try { return sessionStorage.getItem(k); } catch (e) { return null; } };
  const set = (k, v) => { try { if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) { /* private mode */ } };
  const began = Date.now();
  let version = ''; let lastCheck = 0; let offered = null; let later = ''; let leaving = false; let finished;
  const done = new Promise((resolve) => { finished = resolve; });

  const parts = (v) => (String(v).match(/\d+/g) || []).map(Number);
  function newer(a, b) {
    const x = parts(a); const y = parts(b);
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
    return false;
  }
  // The newer published version, or '' (up to date, offline, slow or unreadable: play on with what is here).
  async function published() {
    lastCheck = Date.now();
    const stop = new AbortController(); const timer = setTimeout(() => stop.abort(), CHECK_LIMIT_MS);
    try {
      const res = await fetch(`${location.pathname}?check=${Date.now()}`, { cache: 'no-store', signal: stop.signal });
      const m = res.ok && (await res.text()).match(/VERSION = '(T-[\d.]+)'/);
      return m && newer(m[1], version) ? m[1] : '';
    } catch (e) { return ''; } finally { clearTimeout(timer); }
  }
  function load(v) {
    leaving = true; set(TRIED, v);
    location.replace(`${location.pathname}?v=${encodeURIComponent(v)}${location.hash}`);
  }

  function close() {
    if (leaving || !el.isConnected) return;
    set(SEEN, '1');
    el.classList.add('gone');
    setTimeout(() => el.remove(), 350);
    finished();
  }
  const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

  function begin(v, total) {
    version = v;
    if (get(TRIED) === v) set(TRIED, null);
    if (/[?&]v=/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash);
    let count = 0; let ready;
    const loaded = new Promise((resolve) => { ready = resolve; });
    const check = published().then((found) => {
      if (!found || get(TRIED) === found) return; // tried once already: this copy works, so use it
      line.textContent = 'New version found. Loading it…';
      load(found);
    });
    const first = !get(SEEN);
    const tapped = new Promise((resolve) => { el.addEventListener('click', resolve, { once: true }); });
    Promise.all([loaded, check, first ? Promise.race([wait(FIRST_SHOW_MS - (Date.now() - began)), tapped]) : null]).then(close);
    return {
      file() { count += 1; fill.style.width = `${Math.round((count / total) * 100)}%`; if (count === total && !leaving) line.textContent = 'Checking for updates…'; },
      ready,
      failed() {
        if (leaving) return;
        leaving = true; // a half-loaded app stays covered
        line.textContent = 'Part of the training ship did not load. Check your connection.';
        const b = document.createElement('button'); b.type = 'button'; b.className = 'btn primary'; b.textContent = 'Try again';
        b.addEventListener('click', () => location.reload()); line.after(b);
      },
    };
  }

  // ---- while the page stays open
  function offer(v) {
    if (offered || v === later) return;
    if (window.KexTour && window.KexTour.active()) { setTimeout(() => offer(v), 15000); return; } // not over a lesson
    offered = document.createElement('section');
    offered.className = 'update-ready'; offered.setAttribute('role', 'status');
    offered.innerHTML = '<div><b>Update ready</b><span>Your saved game stays.</span></div><button type="button" class="btn primary" data-update="now">Update now</button><button type="button" class="btn" data-update="later">Later</button>';
    offered.addEventListener('click', (e) => {
      const b = e.target.closest('[data-update]'); if (!b) return;
      if (b.dataset.update === 'now') { load(v); return; }
      later = v; offered.remove(); offered = null;
    });
    document.body.appendChild(offered);
  }
  async function look(gap) {
    if (document.hidden || !version || offered || leaving || Date.now() - lastCheck < gap) return;
    const v = await published();
    if (v) offer(v);
  }
  setInterval(() => look(0), EVERY_MS);
  document.addEventListener('visibilitychange', () => look(RETURN_MS));
  window.addEventListener('pageshow', (e) => { if (e.persisted) look(0); });

  window.KexTitle = { begin, done, newer, look };
})();
