/* Kex Shipyard Training — interface for the local practice ship.
   Rule for this file: every value placed into HTML goes through esc() (strings) or fmt() (numbers). */
(function () {
  'use strict';
  const CAT = window.KEX_CATALOG;
  const E = window.KexEngine;
  const ART = window.KexArt;
  const IX = E.index(CAT);
  const KEY = 'kex-training:v1';
  const UNDO_KEY = 'kex-training:undo';
  const SAVE_KIND = 'kex-training-save';
  const UNDO_LIMIT = window.KEX_TRAINING_RULES.UNDO_LIMIT;
  const fmt = E.fmt;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const attr = (o) => esc(JSON.stringify(o));
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const MAPS = 'assets/maps/';

  const STATE_LABEL = { installed: 'Online', building: 'Under construction', ready: 'Ready to build', funding: 'Supplying', open: 'Available', locked: 'Locked', classified: 'Encrypted', unknown: 'Not worked out yet' };
  const ROUTES = ['bridge', 'kex', 'hangar', 'tree', 'hold', 'codex', 'log'];
  const extraViews = new Map();
  const HULL_OF_ROUTE = { kex: 'kex', hangar: 'shuttle' };
  const ROUTE_OF_HULL = { kex: 'kex', shuttle: 'hangar' };

  // Recent errors on this page, for "Report a problem" (plain text only, last five).
  const ERRORS = [];
  const noteError = (msg) => { ERRORS.push(`${new Date().toISOString().slice(11, 19)} ${String(msg).slice(0, 240)}`); if (ERRORS.length > 5) ERRORS.shift(); };
  window.addEventListener('error', (e) => noteError(`${e.message || 'error'}${e.filename ? ` (${String(e.filename).split('/').pop()}:${e.lineno})` : ''}`));
  window.addEventListener('unhandledrejection', (e) => noteError(`unhandled: ${e.reason && e.reason.message ? e.reason.message : e.reason}`));

  // ------------------------------------------------------------------ state & storage
  const startingState = E.normalize(CAT, window.KEX_TRAINING_START);
  const S = {
    state: null, undo: [], actor: '', route: 'bridge',
    sel: { kex: { zone: null, project: null }, shuttle: { zone: null, project: null } },
    logFilter: 'all', marketFilter: '', mounted: null, mapIndex: {}, lightbox: null, kexDeck: 'mid', shop: {},
  };

  function readStore(key) {
    try { return JSON.parse(localStorage.getItem(key)); }
    catch (e) { return null; }
  }
  function writeStore() {
    // The state identifies its exact undo history, including when two tabs have been open.
    const stamp = Array.from(crypto.getRandomValues(new Uint32Array(3))).join('-');
    const data = { state: S.state, actor: S.actor, shop: S.shop, stamp };
    try {
      localStorage.setItem(UNDO_KEY, JSON.stringify({ stamp, entries: S.undo }));
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch (e) {
      // Keep the current ship first if the browser has too little room for its history.
      try {
        localStorage.removeItem(UNDO_KEY);
        localStorage.setItem(KEY, JSON.stringify(data));
        toast('Training saved. Browser storage is full, so undo history is available only in this tab.', 'err');
      } catch (err) {
        toast('This browser could not store your changes. Use Download save in the Office.', 'err');
      }
    }
  }
  function cleanShop(input) {
    const shop = {};
    for (const [key, qty] of Object.entries(input || {})) {
      if (shopKeyOk(key) && Number.isFinite(qty) && qty >= 1) shop[key] = Math.min(1e6, Math.floor(qty));
    }
    return shop;
  }
  function hasShip(record) {
    return !!record && !!record.state && typeof record.state === 'object' &&
      !!record.state.projects && typeof record.state.projects === 'object' && !Array.isArray(record.state.projects);
  }
  function normalizeRecord(record) {
    const state = E.normalize(CAT, record.state);
    return { state, actor: state.crew.includes(record.actor) ? record.actor : state.crew[0], shop: cleanShop(record.shop) };
  }
  function load() {
    const saved = readStore(KEY);
    if (!hasShip(saved)) {
      Object.assign(S, normalizeRecord({ state: startingState }), { undo: [] });
      writeStore();
      return;
    }
    Object.assign(S, normalizeRecord(saved));
    const history = readStore(UNDO_KEY);
    S.undo = history && saved.stamp === history.stamp && Array.isArray(history.entries)
      ? history.entries.slice(-UNDO_LIMIT).filter(hasShip).map((entry) => ({
          ...normalizeRecord(entry), label: typeof entry.label === 'string' ? entry.label.slice(0, 160) : '',
        }))
      : [];
  }
  const found = () => E.found(S.state);
  const hullName = (h) => E.hullLabel(CAT, S.state, h);
  const status = (id) => E.projectStatus(CAT, S.state, id);
  const snapshot = () => ({ state: S.state, actor: S.actor, shop: { ...S.shop } });
  function pushUndo(label) {
    S.undo.push({ ...snapshot(), label: label || '' });
    if (S.undo.length > UNDO_LIMIT) S.undo.shift();
  }

  // ------------------------------------------------------------------ actions
  function act(name, args) {
    try {
      const input = { ...args, who: S.actor, gm: false };
      if (name === 'advanceDay' && input.seed === undefined) input.seed = crypto.getRandomValues(new Uint32Array(1))[0];
      const before = S.state;
      const res = E.apply(CAT, S.state, name, input);
      if (window.KexThreatUI && window.KexThreatUI.overspend(name, args, S.state, res.state)) return false;
      const openedHangar = !E.found(S.state) && E.found(res.state);
      // Closing a report is reading, not a move: Undo must still reach the day before the crew came home.
      if (!['dismissMissionReport', 'dismissThreat'].includes(name)) pushUndo();
      S.state = res.state;
      writeStore();
      const daily = name === 'advanceDay' && before.sim && window.KexSim;
      if (daily) dayReport(before, res.state);
      // The answer to an attack has its own pop-up; a toast would repeat it over the buttons.
      if (name !== 'resolveThreat') react(daily ? res.log.filter((l) => l.kind !== 'day') : res.log, openedHangar);
      render();
      return true;
    } catch (e) {
      if (e instanceof E.ActionError) { toast(e.message, 'err'); if (window.KexSound) KexSound.fx.err(); }
      else { console.error(e); noteError(`action ${name}: ${e && e.message}`); toast('Something went wrong with that action.', 'err'); }
      return false;
    }
  }

  // One plain line per press of Next day: the power change, then each job's progress or why it stalled.
  function dayReport(before, after) {
    const sim = window.KexSim;
    const was = before.hulls.kex.charge; const now = after.hulls.kex.charge; const d = Math.round((now - was) * 100) / 100;
    toast(`Day ${fmt(after.day)} · Kex reserve ${fmt(now)} PU (${d >= 0 ? '+' : '−'}${fmt(Math.abs(d))})`);
    for (const u of CAT.upgrades) {
      if (before.projects[u.id].status !== 'building' || after.projects[u.id].status !== 'building') continue;
      const left = after.projects[u.id].daysLeft;
      if (left < before.projects[u.id].daysLeft) { toast(`${u.name}: ${fmt(left)} work day${left === 1 ? '' : 's'} left.`); continue; }
      const need = sim.dronesNeeded(CAT, u.id); const has = before.sim.assign[u.id] || 0;
      toast(has < need
        ? `${u.name} made no progress: ${fmt(has)} of ${fmt(need)} workers assigned.`
        : `${u.name} made no progress: not enough power for its workers.`, 'err');
    }
  }

  function react(log, openedHangar) {
    const installs = log.filter((l) => l.kind === 'install');
    const revealed = log.some((l) => l.kind === 'reveal');
    const reportTexts = new Set((S.state.sim?.missions?.reports || []).map(report => report.text));
    const shown = log.filter(l => l.kind !== 'day' && !reportTexts.has(l.text));
    const feedback = shown.length || reportTexts.size ? shown : log;
    feedback.slice(0, 3).forEach((l) => toast(l.text, l.kind === 'install' || l.kind === 'reveal' ? 'install' : l.kind === 'warn' ? 'err' : '', l.who));
    if ((installs.length || revealed) && window.KexSound) KexSound.fx.ok();
    if (openedHangar) setTimeout(() => { if (found() && !$('.modal-back')) showRevealModal(); }, installs.length ? 1400 : 0);
    if (installs.length) {
      const u = CAT.upgrades.find((x) => installs[0].text.startsWith(`${x.name} commissioned`));
      celebrate(u ? u.name : 'System');
    }
  }


  // ------------------------------------------------------------------ small renderers
  const icon = ART.icon;
  const gp = (n) => `${fmt(n)} gp`;
  const kitsTxt = (n) => `${fmt(n)} kit${n === 1 ? '' : 's'}`;
  const pill = (state) => `<span class="pill s-${state}">${STATE_LABEL[state]}</span>`;
  const ringColor = { installed: 'var(--teal)', building: 'var(--amber)', ready: 'var(--green)', funding: 'var(--amber)', open: 'var(--cyan)', locked: 'var(--dim)', classified: 'var(--violet)', unknown: 'var(--violet)' };
  function ring(s) {
    const pct = Math.round((s.state === 'building' ? 1 - s.p.daysLeft / Math.max(1, s.workDays) : s.progress) * 100);
    return `<div class="ring" style="--p:${pct};--c:${ringColor[s.state]}">${icon(s.u.track)}</div>`;
  }
  // A prerequisite's name, unless the player may not see it yet.
  // Decoding encrypted schematics (GM request 2026-10-01).
  const decodeSub = (s) => {
    const d = S.state.decoding && S.state.decoding[s.u.hull]; if (d && d.id === s.id) return `Decoding · ${fmt(d.daysLeft)} day${d.daysLeft === 1 ? '' : 's'} left`;
    if (s.u.gmHeld || s.u.tbd) return 'A schematic Kubix cannot reach yet';
    if (heldChain(s.u)) return 'A schematic Kubix cannot reach yet';
    return decodeFirst(s.u) ? `Tier ${s.u.tier} schematic · decode what it builds on first` : `Tier ${s.u.tier} schematic · tap to decode`;
  };
  // The still-encrypted schematic a card builds on (tester T1): decoding never jumps past it.
  function decodeFirst(u) {
    const hidden = (r) => !S.state.projects[r].revealed;
    const r = u.requires.find(hidden) || ((u.requiresAny || []).find((g) => g.every(hidden)) || [])[0];
    return r ? IX.up[r] : null;
  }
  const prereqLabel = (m) => (m.ids.every((id) => status(id).state !== 'classified') ? m.label : 'an encrypted system');
  // Parts tied to a still-hidden system (item.revealWith) stay encrypted for players until the GM reveals that system.
  const secretItem = (st, o) => !!IX.item[o].revealWith && !st.projects[IX.item[o].revealWith].revealed && !(st.inventory[o] > 0);
  const partMasked = (st, c, locked) => !locked && c.options.every((o) => secretItem(st, o));
  function needSummary(s) {
    if (s.state === 'installed') return 'Online';
    if (s.state === 'building') return `${fmt(s.p.daysLeft)} work day${s.p.daysLeft === 1 ? '' : 's'} left`;
    if (s.state === 'ready') return 'Everything supplied — ready to start work';
    if (s.state === 'locked') return `Needs ${s.missingPrereqs.map(prereqLabel).join(', ')}`;
    if (s.state === 'unknown') return 'Cost and conditions are still unknown';
    if (s.exclusive) return s.exclusive;
    const out = [];
    s.u.components.forEach((c, i) => { if (s.need.parts[i]) out.push(`${s.need.parts[i]} × ${partMasked(S.state, c, s.p.partItem[i]) ? 'encrypted part' : c.label}`); });
    if (s.need.quest) out.push('field objective');
    if (s.need.gp) out.push(`${fmt(s.need.gp)} gp of coin metal`);
    if (s.need.kits) out.push(kitsTxt(s.need.kits));
    if (s.need.pu) out.push(`${fmt(s.need.pu)} PU`);
    return `Needs ${out.slice(0, 4).join(' · ')}${out.length > 4 ? ' …' : ''}`;
  }
  function powerTags(u, done) {
    const t = [];
    if (u.generationPu) t.push(u.generationCondition === 'ley' ? `+${fmt(u.generationPu)} PU/day with a core and ley access` : u.generationCondition === 'reactor_fueled' ? `+${fmt(u.generationPu)} PU/day per loaded cask` : `Generates +${fmt(u.generationPu)} PU/day`);
    if (u.capacityPu) t.push(`+${fmt(u.capacityPu)} PU capacity`);
    if (u.slotCapacity) t.push(`+${u.slotCapacity} system slots`);
    if (u.dailyPu) t.push(`Draws ${fmt(u.dailyPu)} PU/day online`);
    if (u.slots) t.push(`Uses ${u.slots} system slot${u.slots > 1 ? 's' : ''}`);
    if (!done) t.push(`${fmt(u.pu)} PU to commission`);
    return t.map((x) => `<span class="tag">${esc(x)}</span>`).join('');
  }
  // The reactor room goes to red alarm lighting while the Kex is losing power.
  function kexAlarm() {
    const pw = E.power(CAT, S.state, 'kex');
    return S.state.hulls.kex.mode === 'active' && (pw.net < 0 || pw.charge < 15);
  }
  // Maps behind a sealed door stay hidden until its project is installed (`needs`); `after` swaps in the later state
  // once its project is installed (the hangar after the wreckage is lifted off the shuttle).
  // A gated place counts as reached once its project is installed or the GM has ticked its objective (the armory is found).
  const reached = (id) => E.installed(S.state, id) || !!(S.state.projects[id] && S.state.projects[id].questDone);
  const shownMaps = (zone) => ((zone && zone.maps) || []).filter((m) => !m.needs || reached(m.needs));
  const later = (m) => !!(m.after && E.installed(S.state, m.after.project));
  const mapSrc = (m) => `${MAPS}${m.alarm && kexAlarm() ? m.alarm : later(m) ? m.after.file : m.file}`;
  const mapCap = (m) => (later(m) && m.after.caption) || m.caption;

  // ------------------------------------------------------------------ top bar, resources, banner
  function renderTop() {
    requestAnimationFrame(navEdges);
    $$('.nav a, .training-nav a').forEach((a) => {
      const section = S.route === 'mission' ? 'missions' : S.route === 'item' ? 'hold' : S.route;
      const active = a.dataset.route === section;
      a.classList.toggle('active', active);
      if (active) a.setAttribute('aria-current', section === S.route ? 'page' : 'location');
      else a.removeAttribute('aria-current');
      if (a.dataset.route === 'hangar') a.innerHTML = `${icon('ship')}<span>${found() ? esc(IX.hull.shuttle.name) : 'Hangar'}</span>${found() ? '' : '<i class="lock-dot" title="Sealed"></i>'}`;
    });
    const m = IX.market[S.state.market] || CAT.markets[0];
    const marketCtl = `<b title="Estimated going rate">Going rate ×${fmt(m.multiplier)}</b>`;
    $('#tools').innerHTML = `
      <span class="chip day">${icon('day')}<span class="lbl">Day</span> <b>${fmt(S.state.day)}</b></span>
      <span class="chip market">${icon('gold')}${marketCtl}</span>
      <label class="chip actor-picker" title="Who is acting? Contributions are logged under this name.">${icon('bridge')}${actorPicker()}</label>
      <button class="btn warn sm" ${E.has(UI, 'next-day') ? 'data-ui="next-day"' : 'data-act="advanceDay"'} title="Advance one game day">${icon('day')}<span class="lbl">Next day</span></button>
      <button class="btn sm icon-only" data-ui="undo" title="Undo last change" ${S.undo.length ? '' : 'disabled'}>${icon('undo')}</button>
      ${window.KexSound ? `<button class="btn sm ${KexSound.on() ? 'on' : ''}" data-ui="sound" aria-pressed="${KexSound.on()}" title="Sound on or off: interface sounds and the ship's hum"><svg class="icon" viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/>${KexSound && KexSound.on() ? '<path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>' : '<path d="M16 9l5 6M21 9l-5 6"/>'}</svg><span class="lbl">Sound</span></button>` : ''}
      <button class="btn sm" data-ui="office" title="Training Office">${icon('save')}<span class="lbl">Office</span></button>`;
  }

  // Narrow screens: keep the active tab in view and fade the edges that have more tabs behind them (tester T4).
  function navEdges(center) {
    const nav = $('.nav'); if (!nav) return;
    const a = $('.nav a.active');
    if (center !== false && a && nav.scrollWidth > nav.clientWidth + 2) nav.scrollLeft = Math.max(0, a.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2);
    nav.classList.toggle('more-left', nav.scrollLeft > 4);
    nav.classList.toggle('more-right', nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 4);
  }
  function hullRes(h) {
    if (h === 'shuttle' && !found()) return `<div class="res hullres sealed"><div class="res-k">${icon('lock')}Hangar bay</div><div class="res-v">SEALED</div><div class="meter-row"><span>No readings</span></div></div>`;
    const pw = E.power(CAT, S.state, h);
    const pct = Math.min(100, (pw.charge / pw.capacity) * 100);
    const netCls = pw.net > 0 ? 'net-pos' : pw.net < 0 ? 'net-neg' : 'net-zero';
    const days = pw.net < 0 ? ` · ${fmt(pw.daysLeft)} day${pw.daysLeft === 1 ? '' : 's'} left` : '';
    return `<div class="res hullres ether"><div class="res-k">${icon('power')}${esc(IX.hull[h].name)} reserve</div>
      <div class="res-v">${fmt(pw.charge)}<small>/ ${fmt(pw.capacity)} PU</small></div>
      <div class="meter ${pct < 15 ? 'low' : ''}"><i style="width:${pct}%"></i></div>
      <div class="meter-row"><span>+${fmt(pw.generation.total)} / ${pw.draw.total ? '−' : ''}${fmt(pw.draw.total)} a day</span><span class="${netCls}">${pw.net < 0 ? `${fmt(pw.daysLeft)} day${pw.daysLeft === 1 ? '' : 's'} left` : pw.net > 0 ? `+${fmt(pw.net)}/day` : 'holding steady'}</span></div></div>`;
  }
  function renderResources() {
    const st = S.state;
    const lb = st.rawChunks / CAT.economy.rawChunksPerLb;
    $('#resources').innerHTML = `
      <div class="res gold"><div class="res-k">${icon('gold')}Treasury</div><div class="res-v">${fmt(st.treasury)}<small>gp</small></div><div class="meter-row"><span>${fmt(st.treasury / CAT.economy.gpPerPp)} pp</span></div></div>
      <div class="res ether"><div class="res-k">${icon('ether')}Raw ether</div><div class="res-v">${fmt(st.rawChunks)}<small>chunks</small></div><div class="meter-row"><span>${fmt(lb)} lb · ${fmt(st.rawChunks * E.puPerChunk(CAT))} PU if loaded</span></div></div>
      <div class="res"><div class="res-k">${icon('ether')}Refined disks</div><div class="res-v">${fmt(st.refinedDisks)}</div><div class="meter-row"><span>ammunition</span></div></div>
      <div class="res"><div class="res-k">${icon('kit')}Fabrication kits</div><div class="res-v">${fmt(st.kits)}</div><div class="meter-row"><span>${fmt(Object.values(st.inventory).reduce((a, b) => a + b, 0))} parts in hold</span></div></div>
      ${hullRes('kex')}${hullRes('shuttle')}`;
  }


  // ------------------------------------------------------------------ ship svg state
  const FIRST_SIX = [0, 2, 4, 7, 9, 11];
  function zoneState(hull, zone) {
    const ids = CAT.upgrades.filter((u) => u.hull === hull && u.zone === zone).map((u) => u.id);
    if (!ids.length) return 'none';
    const states = ids.map((id) => status(id).state);
    if (states.some((x) => ['building', 'ready', 'funding', 'open'].includes(x))) return 'active';
    if (states.includes('installed')) return 'installed';
    return 'locked';
  }
  function applyShip(svg, hull, selectedZone) {
    const st = S.state;
    $$('.feature', svg).forEach((f) => { const on = E.installed(st, f.dataset.feature); f.classList.toggle('on', f.dataset.invert ? !on : on); });
    if (hull === 'kex') {
      svg.classList.toggle('hangar-open', E.installed(st, 'k_hangar'));
      svg.classList.toggle('armory-back', E.installed(st, 'k_armory_recovery'));
      const lit1 = E.installed(st, 'k_fog_cloak'); const lit2 = E.installed(st, 'k_fog_redundancy');
      const sup1 = st.projects.k_fog_cloak.parts[0]; const sup2 = st.projects.k_fog_redundancy.parts[0];
      let second = 0;
      $$('.emitter', svg).forEach((el) => {
        const i = Number(el.dataset.slot); const a = FIRST_SIX.indexOf(i);
        const b = a >= 0 ? -1 : second++;
        const cls = a >= 0 ? (lit1 ? 'lit' : a < sup1 ? 'supplied' : '') : (lit2 ? 'lit' : b < sup2 ? 'supplied' : '');
        el.classList.remove('lit', 'supplied'); if (cls) el.classList.add(cls);
      });
    }
    const pw = E.power(CAT, st, hull);
    svg.classList.toggle('powered', pw.charge > 0 && pw.net >= 0);
    svg.classList.toggle('draining', pw.charge > 0 && pw.net < 0);
    $$('.zone', svg).forEach((z) => {
      const zs = zoneState(hull, z.dataset.zone);
      z.classList.remove('z-installed', 'z-active', 'z-locked', 'z-selected');
      if (zs !== 'none') z.classList.add(`z-${zs}`);
      if (z.dataset.zone === selectedZone) z.classList.add('z-selected');
    });
  }

  // ------------------------------------------------------------------ battle maps
  const zoneOf = (hull, id) => IX.hull[hull].zones.find((z) => z.id === id);
  function roomMaps(hull, zone) {
    const maps = shownMaps(zone);
    if (!maps.length) return '';
    const key = `${hull}:${zone.id}`;
    const i = Math.min(S.mapIndex[key] || 0, maps.length - 1);
    const m = maps[i];
    const alarm = m.alarm && kexAlarm();
    const cold = m.alarm && S.state.hulls.kex.mode === 'cold';
    return `<figure class="room-map ${alarm ? 'alarm' : ''} ${cold ? 'cold' : ''}">
      <button class="map-main" data-ui="lightbox" data-hull="${hull}" data-zone="${esc(zone.id)}" data-i="${i}" aria-label="Open ${esc(mapCap(m))} full screen">
        <img src="${esc(mapSrc(m))}" alt="${esc(mapCap(m))} battle map" loading="lazy">
        <span class="map-zoom">${icon('plus')}Full screen</span>
      </button>
      <figcaption>${esc(mapCap(m))}${alarm ? ' <span class="alarm-tag">RESERVE DRAINING · ALARM LIGHTING</span>' : ''}${cold ? ' <span class="alarm-tag cold">POWERED DOWN</span>' : ''}</figcaption>
      ${maps.length > 1 ? `<div class="map-thumbs">${maps.map((x, j) => `<button class="${j === i ? 'on' : ''}" data-ui="map-pick" data-key="${esc(key)}" data-i="${j}" aria-label="${esc(mapCap(x))}"><img src="${esc(mapSrc(x))}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
    </figure>`;
  }
  function openLightbox(hull, zoneId, i) {
    const zone = zoneOf(hull, zoneId); const n = shownMaps(zone).length; if (!n) return;
    S.lightbox = { hull, zoneId, i: Math.max(0, Math.min(i, n - 1)) };
    renderLightbox();
  }
  function renderLightbox() {
    $$('.lightbox').forEach((x) => x.remove());
    if (!S.lightbox) return;
    const zone = zoneOf(S.lightbox.hull, S.lightbox.zoneId); const maps = shownMaps(zone); const m = maps[Math.min(S.lightbox.i, maps.length - 1)]; if (!m) { S.lightbox = null; return; }
    const el = document.createElement('div');
    el.className = 'lightbox'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', `${mapCap(m)} battle map`);
    el.innerHTML = `<img src="${esc(mapSrc(m))}" alt="${esc(mapCap(m))} battle map">
      <div class="lb-bar"><span class="lb-cap">${esc(zone.name)} · ${esc(mapCap(m))}${maps.length > 1 ? ` (${S.lightbox.i + 1}/${maps.length})` : ''}</span>
      ${maps.length > 1 ? `<button class="btn sm" data-ui="lb-step" data-d="-1" aria-label="Previous map">◂</button><button class="btn sm" data-ui="lb-step" data-d="1" aria-label="Next map">▸</button>` : ''}
      <button class="btn sm" data-ui="lb-close" aria-label="Close">${icon('x')}Close</button></div>`;
    el.addEventListener('click', (e) => { if (e.target === el) closeLightbox(); });
    document.body.appendChild(el);
    el.querySelector('[data-ui="lb-close"]').focus();
  }
  function closeLightbox() { S.lightbox = null; renderLightbox(); }

  // ------------------------------------------------------------------ views: bridge
  function shipCard(hull) {
    const route = ROUTE_OF_HULL[hull];
    if (hull === 'shuttle' && !found()) {
      const hs = status('k_hangar');
      return `<section class="panel ship-card"><div class="sealed-card"><div><div class="sc-title">HANGAR SEALED</div><div class="sc-sub">Collapsed framing blocks the bay. Kubix cannot read what is inside.</div></div></div>
        <div class="info"><div class="ship-title"><h3>Hangar bay</h3><span class="tier-badge">No signal</span></div>
        <p class="lede" style="margin:0">Open it with <b>${esc(hs.u.name)}</b> — ${esc(needSummary(hs).replace(/^N/, 'n'))}.</p>
        <div><button class="btn primary" data-ui="open-project" data-id="k_hangar">${icon('access')}Clear the hangar</button></div></div></section>`;
    }
    const t = E.tier(CAT, S.state, hull);
    const h = IX.hull[hull];
    const pw = E.power(CAT, S.state, hull);
    const all = CAT.upgrades.filter((u) => u.hull === hull).map((u) => status(u.id));
    const online = all.filter((s) => s.state === 'installed').length;
    const building = all.filter((s) => s.state === 'building').length;
    const supplying = all.filter((s) => ['ready', 'funding'].includes(s.state)).length;
    const open = all.filter((s) => s.state === 'open').length;
    return `<section class="panel ship-card">
      <div class="mini card-link" data-hull="${hull}" data-ui="go" data-route="${route}" tabindex="0" role="link" aria-label="Open ${esc(h.name)} deck">${hull === 'kex' ? ART.kex('mid', { hangarOpen: found() }) : ART.tyndr()}</div>
      <div class="info">
        <div class="ship-title"><h3>${esc(h.name)}</h3><span class="tier-badge">Tier ${t} · ${esc(h.tiers[t - 1].name)}</span></div>
        <div class="tier-pips">${h.tiers.map((x) => `<i class="${x.tier <= t ? 'on' : ''}"></i>`).join('')}</div>
        <div class="statline"><span><b>${online}</b> online</span>${supplying ? `<span><b>${supplying}</b> being supplied</span>` : ''}<span><b>${building}</b> under construction</span><span><b>${open}</b> available</span><span>Reserve <b>${fmt(pw.charge)}</b>/${fmt(pw.capacity)}</span><span class="${pw.net >= 0 ? 'net-pos' : 'net-neg'}">${pw.net > 0 ? '+' : ''}${fmt(pw.net)} PU/day</span></div>
        <div><button class="btn primary" data-ui="go" data-route="${route}">${icon('arrow')}Open ${esc(h.short)} deck</button></div>
      </div></section>`;
  }
  const ORDER = { building: 0, ready: 1, funding: 2, open: 3 };
  function objectives() {
    return CAT.upgrades.map((u) => status(u.id)).filter((s) => s.state in ORDER)
      .sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.u.tier - b.u.tier || (a.u.hull > b.u.hull ? 1 : -1));
  }
  function objCard(s) {
    return `<button class="obj" data-ui="open-project" data-id="${esc(s.id)}">${ring(s)}
      <div><div class="o-hull">${esc(hullName(s.u.hull))} · Tier ${s.u.tier}</div><div class="o-name">${esc(s.u.name)}</div><div class="o-need">${esc(needSummary(s))}</div></div>${pill(s.state)}</button>`;
  }
  function logItems(list) {
    if (!list.length) return '<p class="empty">Nothing logged yet.</p>';
    return `<ul class="log-list">${list.map((l) => `<li class="k-${esc(l.kind)}"><span class="l-day">DAY ${fmt(l.day)}</span><span class="l-text">${l.kind === 'day' ? esc(l.text) : `${l.who ? `<span class="l-who">${esc(l.who)}</span> ` : ''}${esc(l.text)}`}</span></li>`).join('')}</ul>`;
  }
  function viewBridge() {
    const objs = objectives();
    const ext = shownMaps(zoneOf('kex', 'hull'))[0];
    const approach = status('k_hangar');
    let briefing = 'Review the open work orders and the ship’s reserves before advancing the day.';
    let next = '';
    if (!found()) {
      const workers = window.KexSim.dronesNeeded(CAT, 'k_hangar');
      const remaining = approach.state === 'building' ? approach.p.daysLeft : approach.workDays;
      briefing = approach.state === 'funding' ? `Clear the hangar approach. Give the job its ${fmt(approach.u.pu)} PU first, then ${fmt(workers)} powered workers.` : `Clear the hangar approach with ${fmt(workers)} powered workers. ${fmt(remaining)} work day${remaining === 1 ? '' : 's'} remaining.`;
      next = '<button class="btn primary" data-ui="open-project" data-id="k_hangar">Hangar work order</button>';
    } else if (extraViews.has('missions') && !E.installed(S.state, 'k_fog_cloak')) {
      if (S.state.projects.k_fog_cloak.revealed) {
        briefing = 'Restore concealment to bring the Kex up to Tier 2.';
        next = '<button class="btn primary" data-ui="open-project" data-id="k_fog_cloak">Open cloak work order</button>';
      } else {
        briefing = 'The hangar is open. Seek a release for the former border depot.';
        next = '<a class="btn primary" href="#/mission/D01">Investigate the depot</a>';
      }
    }
    return `<section class="hero ${ext ? 'has-img' : ''}">${ext ? `<img class="hero-img" src="${esc(MAPS + ext.file)}" alt="">` : ''}
      <div class="hero-text"><div class="eyebrow">Ship's bridge · Day ${fmt(S.state.day)}</div><h1>Kex <span class="accent">Shipyard</span></h1><p class="lede">${esc(briefing)}</p>
      <div class="legend" style="margin-top:14px">${next}<button class="btn" data-ui="go" data-route="tree">${icon('tree')}Upgrade tree</button><button class="btn" data-ui="go" data-route="hold">${icon('hold')}Ship stores & workshop</button></div></div></section>
      <div class="bridge-grid">
        ${shipCard('kex')}${shipCard('shuttle')}
        <section class="panel side-col" style="grid-row: span 2"><div class="panel-head"><h2>Work orders</h2><span class="chip">${objs.length} open</span></div>
          <div class="panel-body"><div class="obj-list">${objs.slice(0, 9).map(objCard).join('') || '<p class="empty">No open work. Reveal new schematics or recover more of the ship.</p>'}</div>
          ${objs.length > 9 ? `<p class="help" style="margin-top:10px">+ ${objs.length - 9} more on the <a href="#/tree">upgrade tree</a>.</p>` : ''}</div></section>
        <section class="panel span-2"><div class="panel-head"><h2>Ship's log</h2><a class="btn sm ghost" href="#/log">Full log</a></div><div class="panel-body">${logItems(S.state.log.slice(0, 8))}</div></section>
      </div>`;
  }

  // ------------------------------------------------------------------ views: deck
  const sealedNow = (hull) => hull === 'shuttle' && !found();
  const deckOf = (hull) => (hull === 'kex' ? S.kexDeck : 'main');
  const mountKey = (hull) => `${hull}:${sealedNow(hull) ? 'sealed' : 'open'}:${deckOf(hull)}:${found()}`;
  // Show the deck a room lives on (the hull ring is on every deck).
  function followDeck(hull, zoneId) {
    const z = zoneOf(hull, zoneId);
    if (hull === 'kex' && z && z.deck !== 'all') S.kexDeck = z.deck;
  }
  function mountDeck(hull) {
    const sealed = sealedNow(hull);
    const svg = sealed ? ART.sealedBay() : hull === 'kex' ? ART.kex(S.kexDeck, { hangarOpen: found() }) : ART.tyndr();
    $('#view').innerHTML = `<div class="deck">
      <section class="panel deck-map"><div class="map-head" id="maphead"></div>
        ${hull === 'kex' ? '<div class="deck-picker" id="deckpick"></div>' : ''}
        <div class="map-wrap"><div class="map-scroll"><div class="map-stage ${hull === 'kex' ? 'kex' : ''}" id="stage">${svg}</div></div><div id="sealed"></div></div>
        <div class="zone-chips" id="zchips"></div></section>
      <aside class="panel side"><div class="panel-body" id="side"></div></aside></div>`;
    const svgEl = $('#stage > svg');
    if (!sealed) {
      $$('.zone', svgEl).forEach((z) => {
        const zone = zoneOf(hull, z.dataset.zone);
        z.setAttribute('tabindex', '0'); z.setAttribute('role', 'button');
        z.setAttribute('aria-label', zone ? zone.name : z.dataset.zone);
      });
      svgEl.addEventListener('click', (e) => { const z = e.target.closest('.zone'); if (z) selectZone(hull, z.dataset.zone); });
      svgEl.addEventListener('keydown', (e) => { const z = e.target.closest('.zone'); if (z && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); selectZone(hull, z.dataset.zone); } });
    }
    S.mounted = mountKey(hull);
  }
  function selectZone(hull, zone) {
    S.sel[hull] = { zone, project: null };
    followDeck(hull, zone);
    history.replaceState(null, '', `#/${ROUTE_OF_HULL[hull]}/${zone}`);
    renderView();
  }
  function selectDeck(deck) {
    if (!IX.hull.kex.decks.some((d) => d.id === deck)) return;
    S.kexDeck = deck;
    const sel = S.sel.kex; const zid = sel.project ? IX.up[sel.project].zone : sel.zone; const z = zid && zoneOf('kex', zid);
    if (z && z.deck !== 'all' && z.deck !== deck) { S.sel.kex = { zone: null, project: null }; history.replaceState(null, '', '#/kex'); }
    // The picker is re-drawn, so keep keyboard focus on the same control for the new deck.
    const a = document.activeElement; const pick = a && a.closest && a.closest('#deckpick');
    const kind = pick && (a.closest('.deck-band') ? '.deck-band' : '.deck-tabs button');
    renderView();
    if (kind) { const b = document.querySelector(`#deckpick ${kind}[data-deck="${deck}"]`); if (b) b.focus({ preventScroll: true }); }
  }
  function deckPicker() {
    const h = IX.hull.kex;
    return `${ART.kexElevation(S.kexDeck)}<div class="deck-tabs" role="group" aria-label="Decks">${h.decks.map((d, i) => `<button class="${d.id === S.kexDeck ? 'on' : ''}" data-ui="deck" data-deck="${esc(d.id)}"><b>${i + 1}</b>${esc(d.short)}</button>`).join('')}</div>`;
  }
  function zoneChip(hull, z, zoneId) {
    const zs = zoneState(hull, z.id);
    return `<button class="zchip ${zs !== 'none' ? `z-${zs}` : ''} ${z.id === zoneId ? 'on' : ''}" data-ui="zone" data-hull="${hull}" data-zone="${esc(z.id)}"><i></i>${esc(z.name)}${shownMaps(z).length ? ` ${icon('map', 'tiny-ic')}` : ''}</button>`;
  }
  function updateDeck(hull) {
    const h = IX.hull[hull];
    const sel = S.sel[hull];
    const sealed = sealedNow(hull);
    const zoneId = sel.project ? IX.up[sel.project].zone : sel.zone;
    const t = E.tier(CAT, S.state, hull);
    const pw = E.power(CAT, S.state, hull);
    const st = S.state.hulls[hull];
    const groundJobs = hull === 'shuttle' ? E.wagonRepairsLeft(CAT, S.state) : [];
    const flightBlock = hull === 'shuttle' ? E.flightBlock(CAT, S.state) : '';
    function modeBlock(mode) {
      if (hull !== 'shuttle' || mode === 'docked') return '';
      if (mode === 'standby') return groundJobs.length ? 'Finish ' + groundJobs.map(u => u.name).join(', ') : '';
      return flightBlock || (st.leyAccess ? E.travelQuote(CAT, S.state, 24 / CAT.travel.hoursPerGroundDay).blocked : 'Confirm access to a usable ley line for a full flight day.');
    }
    const modes = hull === 'kex' ? [['active', 'Maintenance'], ['cold', 'Cold storage']] : [['docked', 'Docked'], ['standby', 'Standby'], ['flight', 'Flight day']];
    if (hull === 'kex' && $('#deckpick')) $('#deckpick').innerHTML = deckPicker();
    const slotCap = E.slotCapacity(CAT, S.state, hull); const slotUsed = E.slotsUsed(CAT, S.state, hull);
    $('#maphead').innerHTML = sealed ? `<div><div class="eyebrow">Kex · deck 2</div><h3>Hangar bay</h3></div><div class="spacer"></div><span class="pill s-classified">No signal</span>` : `
      <div><div class="eyebrow">Tier ${t} · ${esc(h.tiers[t - 1].name)}</div><h3>${esc(h.name)}</h3></div>
      <div class="tier-pips" style="width:120px">${h.tiers.map((x) => `<i class="${x.tier <= t ? 'on' : ''}" title="Tier ${x.tier}: ${esc(x.name)}"></i>`).join('')}</div>
      <div class="spacer"></div>
      <div class="power-read"><span>Reserve <b>${fmt(pw.charge)}</b>/${fmt(pw.capacity)}</span><span>Gen <b class="net-pos">+${fmt(pw.generation.total)}</b></span><span>Draw <b class="${pw.draw.total ? 'net-neg' : ''}">${pw.draw.total ? '−' : ''}${fmt(pw.draw.total)}</b></span><span>Net <b class="${pw.net >= 0 ? 'net-pos' : 'net-neg'}">${pw.net > 0 ? '+' : ''}${fmt(pw.net)}/day</b></span><span>Slots <b>${slotUsed}</b>/${slotCap}</span></div>
      <div class="seg" role="group" aria-label="Operating mode">${modes.map(([m, l]) => { const block = modeBlock(m); return `<button class="${st.mode === m ? 'on' : ''}" ${hull === 'kex' && m === 'cold' && st.mode !== 'cold' ? 'data-ui="cold-confirm" title="Systems off: no draw, no generation, cloak down, decoding paused"' : `data-act="setMode" data-args="${attr({ hull, mode: m })}"`} ${block ? 'disabled title="' + esc(block) + '"' : ''}>${l}</button>`; }).join('')}</div>
      ${flightBlock ? `<span class="req-note">Flight · ${esc(flightBlock)}</span>` : ''}
      ${hull === 'shuttle' && found() ? `<button class="btn sm ${st.leyAccess ? 'go' : ''}" data-act="setLey" data-args="${attr({ on: !st.leyAccess })}">${icon('ether')}Ley line · ${st.leyAccess ? 'connected' : 'confirm connection'}</button>` : ''}`;
    if (!sealed) applyShip($('#stage > svg'), hull, zoneId);
    $('#sealed').innerHTML = sealed ? `<div class="sealed-overlay"><div><div class="sc-title">HANGAR SEALED</div><p class="lede" style="margin:10px auto 16px">Collapsed framing has blocked this bay since the crash. Kubix's sensors return nothing.</p>
      <button class="btn primary" data-ui="open-project" data-id="k_hangar">${icon('access')}Clear the hangar approach</button>
      </div></div>` : '';
    $('#zchips').innerHTML = sealed ? '' : hull === 'kex'
      ? h.zones.filter((z) => z.deck === 'all').map((z) => zoneChip(hull, z, zoneId)).join('') + h.decks.map((d, i) => `<span class="zchip-deck">Deck ${i + 1}</span>${h.zones.filter((z) => z.deck === d.id).map((z) => zoneChip(hull, z, zoneId)).join('')}`).join('')
      : h.zones.map((z) => zoneChip(hull, z, zoneId)).join('');
    $('#side').innerHTML = sealed ? sealedSide() : sel.project ? projectDetail(sel.project) : sel.zone ? zoneDetail(hull, sel.zone) : shipOverview(hull);
  }
  function sealedSide() {
    const s = status('k_hangar');
    return `<div class="zone-intro"><div class="eyebrow">Kex · deck 2</div><h3>Hangar bay</h3><p>This bay has been cut off since the crash. Whatever is in there has been sitting in the dark for a long time.</p></div>
      <button class="pcard" data-ui="open-project" data-id="k_hangar">${ring(s)}<div><div class="p-name">${esc(s.u.name)}</div><div class="p-sub">${esc(needSummary(s))}</div></div>${pill(s.state)}</button>`;
  }
  function shipOverview(hull) {
    const h = IX.hull[hull];
    const tierNow = E.tier(CAT, S.state, hull);
    const next = h.tiers.find((t) => t.tier === tierNow + 1);
    const nextVisible = next && next.requires.every((id) => status(id).state !== 'classified');
    return `<div class="zone-intro"><div class="eyebrow">${esc(h.name)} · systems</div><h3>Tap a room on the map</h3>
      <p>${esc(h.tiers[tierNow - 1].meaning)}</p></div>
      ${next ? `<div class="objective"><span>${icon('arrow')}</span><div><div class="ob-k">Next tier · ${nextVisible ? esc(next.name) : 'Encrypted'}</div><p>${nextVisible ? `Bring online: ${next.requires.map((id) => `<b>${esc(IX.up[id].name)}</b>${E.installed(S.state, id) ? ' ✓' : ''}`).join(', ')}` : 'Restore more of the ship to decode the next milestone.'}</p></div></div>` : ''}
      ${(h.decks.length > 1 ? [{ id: 'all', name: 'Whole ship' }].concat(h.decks) : [{ id: null, name: 'Rooms' }]).map((d) => `<div class="pd-section">${esc(d.name)}</div>` + h.zones.filter((z) => d.id === null || z.deck === d.id).map((z) => { const ids = CAT.upgrades.filter((u) => u.hull === hull && u.zone === z.id).map((u) => status(u.id)); const on = ids.filter((s) => s.state === 'installed').length; const vis = ids.filter((s) => s.state !== 'classified').length; const zs = zoneState(hull, z.id);
        return `<button class="pcard" data-ui="zone" data-hull="${hull}" data-zone="${esc(z.id)}">${shownMaps(z).length ? `<img class="pcard-thumb" src="${esc(mapSrc(shownMaps(z)[0]))}" alt="" loading="lazy">` : `<div class="pd-icon">${icon(ids[0] ? ids[0].u.track : 'habitation')}</div>`}<div><div class="p-name">${esc(z.name)}</div><div class="p-sub">${ids.length ? `${on} online · ${vis} known${ids.length - vis ? ` · ${ids.length - vis} encrypted` : ''}` : 'No refit projects'}${shownMaps(z).length ? ` · ${shownMaps(z).length} map${shownMaps(z).length > 1 ? 's' : ''}` : ''}</div></div><span class="pill s-${zs === 'active' ? 'open' : zs === 'installed' ? 'installed' : 'locked'}">${zs === 'active' ? 'Work' : zs === 'installed' ? 'Online' : '—'}</span></button>`; }).join('')).join('')}`;
  }
  function zoneDetail(hull, zoneId) {
    const h = IX.hull[hull];
    const z = zoneOf(hull, zoneId) || h.zones[0];
    const list = CAT.upgrades.filter((u) => u.hull === hull && u.zone === z.id).map((u) => status(u.id)).sort((a, b) => a.u.tier - b.u.tier);
    const vis = list.filter((s) => s.state !== 'classified');
    const hidden = list.length - vis.length;
    return `<div class="crumbs"><button data-ui="zone" data-hull="${hull}" data-zone="">${esc(h.name)}</button> › ${esc(z.name)}</div>
      <div class="zone-intro"><h3>${esc(z.name)}</h3><p>${esc(z.blurb)}</p></div>
      ${roomMaps(hull, z)}
      ${list.length ? '<div class="pd-section">Systems</div>' : ''}
      ${vis.map((s) => `<button class="pcard" data-ui="open-project" data-id="${esc(s.id)}">${ring(s)}<div><div class="p-name">${esc(s.u.name)}</div><div class="p-sub">Tier ${s.u.tier} · ${esc(needSummary(s))}</div></div>${pill(s.state)}</button>`).join('')}
      ${hidden ? list.filter((s) => s.state === 'classified').map((s) => `<button class="pcard classified" data-ui="open-project" data-id="${esc(s.id)}"><div class="pd-icon">${icon('lock')}</div><div><div class="p-name">ENCRYPTED</div><div class="p-sub">${esc(decodeSub(s))}</div></div>${pill('classified')}</button>`).join('') : ''}
      ${!list.length ? '<p class="empty">No refit projects in this space.</p>' : ''}`;
  }

  // ------------------------------------------------------------------ project detail
  function itemLink(key, label) {
    return extraViews.has('item') ? `<a href="#/item/${esc(encodeURIComponent(key))}">${esc(label)}</a>` : esc(label);
  }
  function reqRow(title, ic, done, total, unit, body, note, keepNote, cls) {
    const met = done >= total - 1e-9;
    if (met && !keepNote) note = '';
    return `<div class="req ${met ? 'met' : ''} ${cls || ''}"><div class="req-top"><div class="req-name">${icon(met ? 'check' : ic)}${title}</div><div class="req-count">${fmt(done)} / ${fmt(total)}${unit ? ` ${unit}` : ''}</div></div>
      <div class="bar"><i style="width:${Math.min(100, total ? (done / total) * 100 : 100)}%"></i></div>${met ? '' : body || ''}${note ? `<div class="req-note">${note}</div>` : ''}</div>`;
  }
  const qtyInput = (id, val, max) => `<span class="qty"><input type="number" id="${esc(id)}" min="1" ${max ? `max="${max}"` : ''} value="${Math.max(1, Math.round(val * 100) / 100)}" aria-label="Amount"></span>`;
  // ------------------------------------------------------------------ shopping list (estimates only)
  const shopKeyOk = (k) => typeof k === 'string' && (k === 'kits' || k === 'raw' || (k.startsWith('item:') && E.has(IX.item, k.slice(5))));
  const shopName = (k) => (k === 'kits' ? 'Fabrication kits' : k === 'raw' ? 'Raw ether chunks' : IX.item[k.slice(5)].name);
  const shopUnit = (k, st) => { if (k === 'kits') return E.kitPrice(CAT); if (k === 'raw') return E.chunkPrice(CAT, st); const it = IX.item[k.slice(5)]; return it.availability === 'quest' ? null : E.buyPrice(CAT, st, it.marketGp); };
  const partNote = (it) => `<div class="req-note">${it.protected ? 'Unique component. Install it from the hold.' : it.availability === 'quest' ? 'Recovered in the field.' : 'Find acquisition routes on the item page.'}</div>`;
  function shopText() {
    const st = S.state; const m = CAT.markets.find((x) => x.id === st.market) || CAT.markets[0]; let total = 0;
    const lines = Object.entries(S.shop).filter(([k, q]) => shopKeyOk(k) && q > 0).map(([k, q]) => { const hidden = k.startsWith('item:') && secretItem(st, k.slice(5)); const u = hidden ? null : shopUnit(k, st); if (u !== null) total += u * q; return `${fmt(q)} × ${hidden ? 'encrypted part' : shopName(k)} — ${hidden ? 'no estimate yet' : u === null ? 'must be found' : `est. ${fmt(u * q)} gp`}`; });
    return `Kex shopping list (estimated going rate ×${fmt(m.multiplier)})\n${lines.join('\n')}\nEstimated total: ${fmt(total)} gp`;
  }
  // Missions that can bring a shopping-list line aboard: runs to collect it and runs to buy it.
  const shopOpen = new Set();
  const shopMissionKey = (k) => (k === 'kits' ? 'stock:kits' : k === 'raw' ? 'stock:raw' : k.slice(5));
  function shopMissions(k) { return missionsForKey(shopMissionKey(k)); }
  function missionsForKey(key) {
    const M = window.KexMissions; if (!M) return '';
    const routes = M.routesForItem(CAT, S.state, key);
    const all = M.list();
    const entry = (r) => {
      const m = all.find((x) => x.id === r.id); const locks = m ? M.locks(CAT, S.state, m) : [];
      const note = locks.length ? `Locked. Needs: ${locks.join(', ')}` : `Open${m && m.difficulty ? ` · ${m.difficulty}` : ''}`;
      return `<div class="power-row"><span><b>${esc(r.name)}</b><div class="req-note">${esc(note)}</div></span><a class="btn sm ${locks.length ? 'ghost' : 'primary'}" href="${esc(M.route(r.id, key))}" data-ui="go-remember">${locks.length ? 'View' : 'Begin this mission'}</a></div>`;
    };
    const open = (list) => list.slice().sort((a, b) => M.locks(CAT, S.state, all.find((x) => x.id === a.id) || {}).length - M.locks(CAT, S.state, all.find((x) => x.id === b.id) || {}).length);
    const group = (title, list, empty) => `<div class="pd-section">${title}</div>${list.length ? open(list).map(entry).join('') : `<p class="help">${esc(empty)}</p>`}`;
    return `<div class="shop-missions">${group('Missions to collect it', routes.collect, routes.reason || 'No known collection run.')}${group('Missions to purchase it', routes.purchase, routes.reason || 'No purchase run is available.')}</div>`;
  }
  // "Get it": wherever something is required, one press lists the missions that bring it aboard.
  const getBtn = (key) => (window.KexMissions && extraViews.has('item') ? ` <button class="btn sm ghost get-it" data-ui="get-item" data-key="${esc(key)}">${icon('ship')}Get it</button>` : '');
  function showGetItem(key) {
    const F = window.KexFabrication; const it = F && F.item(CAT, key); if (!it) return;
    const have = F.count(CAT, S.state, key);
    const canBuild = it.kind !== 'stock' && F.hasSchematic(CAT, S.state, key);
    modal(`<section class="panel modal day-check" role="dialog" aria-modal="true" aria-label="Get ${esc(it.name)}">
      <div class="panel-head"><h2>Get: ${esc(it.name)}</h2><button class="btn sm icon-only ghost" data-ui="close" aria-label="Close">${icon('x')}</button></div>
      <div class="panel-body"><p class="help">You have ${fmt(have)}. Begin a mission here to collect or buy it. A back arrow will bring you to this screen again.</p>
        ${canBuild ? `<div class="power-row"><span><b>Build a copy at the fabricator</b><div class="req-note">Its schematic is learned.</div></span><a class="btn sm primary" href="#/item/${esc(encodeURIComponent(key))}" data-ui="go-remember">Open fabricator page</a></div>` : ''}
        ${missionsForKey(key)}
        <div class="form-row day-check-actions"><a class="btn sm" href="#/item/${esc(encodeURIComponent(key))}" data-ui="go-remember">About this item</a><button class="btn" data-ui="close">Close</button></div></div></section>`);
  }
  // Where the player was when they went off to get something, for the back arrow.
  function placeName(hash) {
    const parts = hash.replace(/^#\/?/, '').split('/');
    const sub = (() => { try { return decodeURIComponent(parts[1] || ''); } catch (e) { return ''; } })();
    if (HULL_OF_ROUTE[parts[0]] && IX.up[sub]) return IX.up[sub].name;
    return { bridge: 'the Bridge', kex: 'the Kex', hangar: 'the hangar', tree: 'Upgrades', hold: 'Ship stores', codex: 'the Codex', log: 'the Log', crew: 'Crew', member: 'the crew member', inventory: 'Inventory', fabricator: 'the Fabricator', missions: 'Missions', item: 'the item page', sandbox: 'the sandbox' }[parts[0]] || 'where you were';
  }
  function renderBack() {
    let bar = $('#back-bar');
    if (!bar) { bar = document.createElement('div'); bar.id = 'back-bar'; bar.className = 'back-bar'; $('#view').before(bar); }
    if (S.back && S.back === (location.hash || '#/bridge')) S.back = null;
    bar.hidden = !S.back;
    bar.innerHTML = S.back ? `<button class="btn sm primary" data-ui="go-back">← Back to ${esc(placeName(S.back))}</button><button class="btn sm icon-only ghost" data-ui="back-clear" aria-label="Dismiss the back arrow">${icon('x')}</button>` : '';
  }
  const saveTxt = (t) => { download('kex-training-shopping-list.txt', t, 'text/plain'); toast('Shopping list downloaded.'); };
  function shopList(st) {
    const rows = Object.entries(S.shop).filter(([k, q]) => shopKeyOk(k) && q > 0);
    if (!rows.length) return '<p class="empty">Empty. Use <b>Add to list</b> here, in the catalog below, or on any project\'s supply checklist.</p>';
    let total = 0;
    const body = rows.map(([k, q]) => {
      const it = k.startsWith('item:') ? IX.item[k.slice(5)] : null; const hidden = !!it && secretItem(st, it.id);
      const u = hidden ? null : shopUnit(k, st); const line = u === null ? null : u * q; if (line) total += line;
      return `<tr><td style="white-space:nowrap"><button class="btn sm ghost" data-ui="shop-del" data-key="${esc(k)}" aria-label="Remove ${esc(hidden ? 'encrypted part' : shopName(k))}">${icon('x')}</button> <b>${esc(hidden ? 'Encrypted part' : shopName(k))}</b>${it && it.availability === 'limited' ? ' <span class="avail limited">rare</span>' : k === 'raw' ? ' <span class="avail limited">scarce</span>' : ''}</td>
        <td class="num" style="white-space:nowrap"><button class="btn sm ghost" data-ui="shop-step" data-key="${esc(k)}" data-d="-1" aria-label="One fewer ${esc(shopName(k))}">−</button> ${fmt(q)} <button class="btn sm ghost" data-ui="shop-step" data-key="${esc(k)}" data-d="1" aria-label="One more ${esc(shopName(k))}">+</button></td>
        <td class="num">${u === null ? '—' : gp(u)}</td><td class="num">${hidden ? '—' : line === null ? 'must be found' : gp(line)}</td></tr>
        ${window.KexMissions && !hidden ? `<tr class="shop-get"><td colspan="4"><button class="btn sm" data-ui="shop-missions" data-key="${esc(k)}" aria-expanded="${shopOpen.has(k)}">${icon('ship')}${shopOpen.has(k) ? 'Hide missions' : 'Get it: show missions'}</button>${shopOpen.has(k) ? shopMissions(k) : ''}</td></tr>` : ''}`;
    }).join('');
    const keys = rows.filter(([k]) => !(k.startsWith('item:') && secretItem(st, k.slice(5)))).map(([k]) => k);
    const allOpen = keys.length > 0 && keys.every((k) => shopOpen.has(k));
    return `<div style="overflow-x:auto"><table class="market-table shop-table"><thead><tr><th>Item</th><th>Qty</th><th>Est. each</th><th>Est. total</th></tr></thead><tbody>${body}</tbody>
      <tfoot><tr><td colspan="3"><b>Estimated total</b></td><td class="num"><b>${gp(total)}</b></td></tr></tfoot></table></div>
      <p class="help">Prices are estimates. The shopping list is saved with your practice ship.</p>
      <div class="form-row">${window.KexMissions && keys.length ? `<button class="btn sm primary wrap" data-ui="shop-missions-all">${icon('ship')}${allOpen ? 'Hide all missions' : 'Get these: show all missions'}</button>` : ''}<button class="btn sm" data-ui="shop-copy">${icon('save')}Copy list</button><button class="btn sm ghost" data-ui="shop-clear">Clear list</button></div>`;
  }
  // Follows the still-encrypted chain down: does it end at a schematic only the GM reveals? (re-test N8)
  function heldChain(u) { let b = decodeFirst(u); for (let i = 0; b && i < 8; i++) { if (b.gmHeld || b.tbd) return true; b = decodeFirst(b); } return false; }
  // The mission that turns up a schematic nobody can decode, so an encrypted page is never a dead end.
  function missionFor(id) {
    const m = extraViews.has('missions') && ((window.KEX_MISSIONS || {}).missions || []).find((x) => (x.reveal || []).includes(id));
    return m ? `<p class="help">A mission turns it up: <b>${esc(m.name)}</b></p><a class="btn primary" href="#/mission/${esc(m.id)}">Open the mission</a>` : '';
  }
  function blockedNote(u) {
    const b = decodeFirst(u); if (!b) return '';
    if (heldChain(u)) return '<p class="req-note">It builds on a schematic that is still out of reach.</p>';
    const z = zoneOf(b.hull, b.zone);
    return b.gmHeld || b.tbd ? '<p class="req-note">It builds on a schematic that is still out of reach.</p>'
      : `<div class="form-row" style="margin-top:6px"><button class="btn sm" data-ui="open-project" data-id="${esc(b.id)}">${icon('lock')}First decode the tier ${fmt(b.tier)} schematic${z ? ` in ${esc(z.name)}` : ''}</button></div>`;
  }
  function projectDetail(id) {
    const s = status(id);
    const u = s.u; const p = s.p;
    const hull = u.hull; const h = IX.hull[hull];
    const zone = zoneOf(hull, u.zone);
    const crumbs = `<div class="crumbs"><button data-ui="zone" data-hull="${hull}" data-zone="">${esc(hullName(hull))}</button> › <button data-ui="zone" data-hull="${hull}" data-zone="${esc(u.zone)}">${esc(zone.name)}</button></div>`;
    if (s.state === 'classified') {
      const ai = hull === 'kex' ? 'Kubix' : IX.hull.shuttle.ai; const c = E.decodeCost(CAT, id); const why = E.decodeBlock(CAT, S.state, id);
      const dec = S.state.decoding && S.state.decoding[hull]; const days = (n) => `${fmt(n)} day${n === 1 ? '' : 's'}`;
      let box;
      if (dec && dec.id === id) box = `<div class="work-box building"><div class="wb-k">Decoding</div><div class="wb-v">${days(dec.daysLeft)} <small style="font-size:14px;color:var(--muted)">left</small></div><div class="help" style="margin:0">${ai} will show what this system needs when the work is done.</div><div class="form-row" style="margin-top:8px"><button class="btn sm ghost" data-act="cancelDecode" data-args="${attr({ hull })}" title="The power already spent is not refunded">Stop decoding (no refund)</button></div></div>`;
      else if (u.gmHeld || u.tbd || heldChain(u)) box = `<div class="work-box"><div class="wb-k">Out of reach</div><div class="help" style="margin:0">${ai} can't reach this schematic yet.</div>${missionFor(id)}</div>`;
      else box = `<div class="work-box"><div class="wb-k">Decode it</div><div class="wb-v">${fmt(c.pu)} PU · ${days(c.days)}</div><div class="help" style="margin:0">${ai} works out what this system is and what it takes to build: parts, costs and anything that has to happen in play. The power comes from ${hull === 'kex' ? 'the Kex' : esc(hullName(hull))}'s reserve, one schematic at a time.</div>`
        + `<div class="form-row" style="margin-top:8px"><button class="btn primary" data-act="beginDecode" data-args="${attr({ id })}" ${why ? 'disabled' : ''}>${icon('power')}Begin decoding</button></div>${why ? `<p class="req-note">${esc(why)}</p>` : ''}${blockedNote(u)}</div>`;
      return `${crumbs}<div class="zone-intro"><h3>Encrypted schematic</h3><p>Tier ${u.tier} · ${esc(zone.name)}. ${ai} cannot read this system yet.</p></div>${box}`;
    }
    const canAct = !['installed', 'building', 'locked', 'unknown'].includes(s.state) && !s.exclusive && (hull !== 'shuttle' || found());
    const st = S.state;
    const dis = (cond) => (cond ? '' : 'disabled');
    const first = shownMaps(zone)[0];
    const banner = first ? `<button class="map-banner" data-ui="lightbox" data-hull="${hull}" data-zone="${esc(zone.id)}" data-i="0" aria-label="Open ${esc(mapCap(first))} full screen"><img src="${esc(mapSrc(first))}" alt="" loading="lazy"><span>${esc(zone.name)}</span></button>` : '';
    let html = `${crumbs}${banner}
      <div class="pd-head"><div class="pd-icon">${icon(u.track, 'lg')}</div><div><h3>${esc(u.name)}</h3>
        <div class="pd-tags">${pill(s.state)}<span class="tag">Tier ${u.tier}</span><span class="tag">${esc(u.track)}</span>${s.hidden ? '<span class="tag" style="color:var(--violet)">Hidden from players</span>' : ''}</div></div></div>
      <p class="pd-summary">${esc(u.summary)}</p>
      <div class="pd-benefit">${esc(s.state === 'installed' && u.doneBenefit ? u.doneBenefit : u.benefit)}</div>
      ${s.state === 'unknown' ? '' : `<div class="pd-powers">${powerTags(u, s.state === 'installed')}</div>`}`;
    const groups = u.requires.map((r) => [r]).concat(u.requiresAny || []);
    if (groups.length) {
      html += `<div class="pd-section">Requires</div><div class="prereq">${groups.map((g) => {
        const ok = g.some((r) => E.installed(st, r)); const hiddenG = g.every((r) => status(r).state === 'classified');
        const label = hiddenG ? 'Encrypted system' : g.map((r) => IX.up[r].name).join(' or ');
        return `<button class="${ok ? 'done' : 'missing'}" data-ui="open-project" data-id="${esc(g[0])}" ${hiddenG ? 'disabled' : ''}>${icon(ok ? 'check' : 'lock')}${esc(label)}</button>`;
      }).join('')}</div>`;
    }
    if (s.exclusive) html += `<p class="req-note" style="color:var(--amber)">${esc(s.exclusive)}</p>`;
    if (u.quest) {
      html += `<div class="pd-section">Field objective</div><div class="objective ${p.questDone ? 'done' : ''}"><span>${icon(p.questDone ? 'check' : 'navigation')}</span><div><div class="ob-k">${p.questDone ? 'Complete' : 'Objective incomplete'}</div><p>${esc(u.quest)}</p>
        ${!p.questDone && extraViews.has('missions') ? '<a href="#/missions">Open missions</a>' : ''} </div></div>`;
    }
    if (s.state === 'unknown') {
      html += `<div class="work-box"><div class="wb-k">Status</div><div class="wb-v" style="color:var(--violet)">NOT WORKED OUT YET</div><div class="help" style="margin:0">Its cost and condition are unknown.</div></div>`;
      return html;
    }
    if (s.state === 'installed') {
      html += `<div class="work-box"><div class="wb-k">Status</div>${window.KexThreat && window.KexThreat.isOff(S.state, id) ? `<div class="wb-v" style="color:var(--amber)">SWITCHED OFF</div><div class="help" style="margin:0">Built, but not running.${id === 'k_fog_cloak' ? ' Its regulators still feed the reserve.' : ''} Switch it on from <a href="#/defence">Defence</a>.</div></div>` : `<div class="wb-v" style="color:var(--teal)">ONLINE</div><div class="help" style="margin:0">Built and commissioned.</div></div>`}`;
      if (id === 'k_reactor') {
        const fuel = S.state.reactorFuel; const held = S.state.inventory.uranium_cask || 0;
        html += `<div class="work-box"><div class="wb-k">Fuel</div><div class="wb-v">${fmt(fuel)} PU</div><div class="help" style="margin:0">${fuel > 0 ? `About ${fmt(Math.ceil(fuel / u.generationPu))} days left in this cask. Load the next one when it is empty.` : S.state.sim.reactorPrimed ? 'The cask is spent. The reactor makes no power until you load another.' : 'The first cask lights with the next day.'}</div>
          ${fuel > 0 || !S.state.sim.reactorPrimed ? '' : `<div class="form-row" style="margin-top:8px"><button class="btn primary" data-act="loadCask" ${held ? '' : 'disabled'}>${icon('power')}Load a cask (${fmt(held)} aboard)</button>${held ? '' : getBtn('uranium_cask')}</div>`}</div>`;
      }
      return html;
    }
    const noSlot = window.KexSim ? window.KexSim.slotShortage(CAT, st, id) : '';
    if (noSlot) html += `<p class="req-note" style="color:var(--amber)">${esc(noSlot)} Fitted systems stay fitted, so supplies cannot be added.</p>`;
    if (id !== 'k_hangar' && !['building', 'installed'].includes(p.status) && (p.paid.gp || p.paid.kits || p.paid.pu || p.parts.some((n) => n > 0))) html += `<div class="form-row"><button class="btn sm" data-act="refundProject" data-id="${esc(id)}">${icon('undo')}Take supplies back</button></div>`;
    html += '<div class="pd-section">Supply checklist</div>';
    if (u.gp) {
      html += reqRow(itemLink('stock:gp', 'Precious-metal feedstock') + (s.need.gp ? getBtn('stock:gp') : ''), 'gold', p.paid.gp, u.gp, 'gp', canAct ? `<div class="req-actions">${qtyInput(`q-gp-${id}`, Math.min(s.need.gp, Math.max(1, st.treasury)))}<button class="btn sm" data-act="payGold" data-id="${esc(id)}" data-from="#q-gp-${esc(id)}" data-field="gp" ${dis(st.treasury > 0)}>${icon('gold')}Feed coins</button></div>` : '', `The ship takes metal, not payment: coins are melted for conductors and lattices. Treasury: ${gp(st.treasury)}`);
    }
    if (u.kits) {
      html += reqRow(itemLink('stock:kits', 'Fabrication kits') + (s.need.kits ? getBtn('stock:kits') : ''), 'kit', p.paid.kits, u.kits, '', !canAct && s.need.kits && ['locked', 'open', 'funding', 'ready'].includes(s.state) ? `<div class="req-actions"><button class="btn sm" data-ui="shop-add" data-key="kits" data-qty="${s.need.kits}">${icon('plus')}Add ${fmt(s.need.kits)} kits to list · est. ${gp(E.kitPrice(CAT))} ea</button></div>` : canAct ? `<div class="req-actions">${qtyInput(`q-kit-${id}`, s.need.kits, s.need.kits)}<button class="btn sm" data-act="giveKits" data-id="${esc(id)}" data-from="#q-kit-${esc(id)}" data-field="qty" ${dis(st.kits > 0)}>${icon('kit')}From hold (${fmt(st.kits)})</button><button class="btn sm" data-ui="shop-add" data-key="kits" data-from="#q-kit-${esc(id)}">${icon('plus')}Add to list · est. ${gp(E.kitPrice(CAT))} ea</button></div>` : '', 'Graded metal, conductors and fasteners.');
    }
    if (u.pu) {
      const kexC = st.hulls.kex.charge; const shC = found() ? st.hulls.shuttle.charge : 0;
      const chunksNeed = Math.ceil(s.need.pu / E.puPerChunk(CAT));
      html += reqRow(itemLink('stock:pu', 'Commissioning power') + (s.need.pu ? getBtn('stock:pu') : ''), 'power', p.paid.pu, u.pu, 'PU', canAct ? `<div class="req-actions">${qtyInput(`q-pu-${id}`, Math.min(s.need.pu, Math.max(1, kexC)))}<button class="btn sm" data-act="givePower" data-id="${esc(id)}" data-from="#q-pu-${esc(id)}" data-field="pu" data-args="${attr({ source: 'kex' })}" ${dis(kexC > 0)}>${icon('power')}From Kex reserve</button>${found() ? `<button class="btn sm" data-act="givePower" data-id="${esc(id)}" data-from="#q-pu-${esc(id)}" data-field="pu" data-args="${attr({ source: 'shuttle' })}" ${dis(shC > 0)}>${icon('power')}From ${esc(IX.hull.shuttle.short)}</button>` : ''}</div>
        <div class="req-actions" style="margin-top:6px">${qtyInput(`q-ch-${id}`, Math.min(chunksNeed, Math.max(1, st.rawChunks)))}<button class="btn sm" data-act="givePower" data-id="${esc(id)}" data-from="#q-ch-${esc(id)}" data-field="chunks" data-args="${attr({ source: 'raw' })}" ${dis(st.rawChunks > 0)}>${icon('ether')}Feed raw chunks (${fmt(st.rawChunks)})</button></div>` : '', `${chunksNeed} raw chunk${chunksNeed === 1 ? '' : 's'} would cover the rest · 1 chunk = ${fmt(E.puPerChunk(CAT))} PU; leftovers go to the Kex reserve`);
    }
    u.components.forEach((c, line) => {
      const locked = p.partItem[line];
      const masked = partMasked(st, c, locked);
      const opts = locked ? [locked] : c.options.filter((o) => !secretItem(st, o));
      const need = s.need.parts[line];
      let body = '';
      const planOnly = !canAct && !masked && ['locked', 'open', 'funding', 'ready'].includes(s.state);
      if (planOnly && need) {
        body = opts.map((itemId) => { const it = IX.item[itemId];
          return `<div class="opt"><div class="opt-name"><b>${itemLink(itemId, it.name)}</b></div><div class="req-actions">${getBtn(itemId)}<button class="btn sm" data-ui="shop-add" data-key="item:${esc(itemId)}" data-qty="${need}" ${dis(it.availability !== 'quest')}>${icon('plus')}Add ${fmt(need)} to list${it.availability === 'quest' ? '' : ` · est. ${gp(E.buyPrice(CAT, st, it.marketGp))} ea`}</button></div>${partNote(it)}</div>`; }).join('');
      } else if (canAct && !masked) {
        body = `<div class="req-actions">${qtyInput(`q-part-${id}-${line}`, need, need)}<span class="req-note" style="margin:0">units per click</span></div>` + opts.map((itemId) => {
          const it = IX.item[itemId]; const have = E.has(st.inventory, itemId) ? st.inventory[itemId] : 0;
          const base = { id, line, itemId };
          return `<div class="opt"><div class="opt-name"><b>${itemLink(itemId, it.name)}</b>${have ? '' : getBtn(itemId)}<span>${have ? `${fmt(have)} in hold` : 'none in hold'}${st.patterns.includes(itemId) ? ' · <span class="badge-pattern">PATTERN</span>' : ''}</span></div>
            <div class="req-actions">
              <button class="btn sm" data-act="givePart" data-from="#q-part-${esc(id)}-${line}" data-field="qty" data-args="${attr(Object.assign({ route: 'owned' }, base))}" ${dis(have > 0)}>${icon('hold')}Install from hold</button>
              <button class="btn sm" data-ui="shop-add" data-key="item:${esc(itemId)}" data-from="#q-part-${esc(id)}-${line}" ${dis(it.availability !== 'quest')}>${icon('plus')}Add to list${it.availability === 'quest' ? '' : ` · est. ${gp(E.buyPrice(CAT, st, it.marketGp))}`}</button>
            </div>${partNote(it)}</div>`;
        }).join('');
      }
      const opted = masked ? 'Kubix cannot decode this part yet' : locked ? `using ${IX.item[locked].name}` : `any one of: ${opts.map((o) => IX.item[o].name).join(' / ')}`;
      const title = masked ? 'Encrypted part' : opts.length === 1 ? itemLink(opts[0], c.label)
        : `${esc(c.label)} · ${opts.map((key) => itemLink(key, IX.item[key].name)).join(' / ')}`;
      html += reqRow(title, 'item', p.parts[line], c.qty, '', body, esc(opted), true, 'part');
    });
    if (s.state === 'building') {
      html += `<div class="work-box building"><div class="wb-k">Under construction</div><div class="wb-v">${fmt(p.daysLeft)} <small style="font-size:14px;color:var(--muted)">of ${fmt(s.workDays)} work days left</small></div><div class="bar"><i style="width:${(1 - p.daysLeft / Math.max(1, s.workDays)) * 100}%;background:var(--amber)"></i></div><div class="help" style="margin:0">Work advances in game days.</div></div>`;
    } else if (s.state === 'locked') {
      html += `<div class="work-box"><div class="wb-k">Locked</div><div class="help" style="margin:0">Bring the required systems online first. ${fmt(s.workDays)} work days once supplied.</div></div>`;
    } else {
      const required = window.KexSim.dronesNeeded(CAT, id);
      const slotCap = E.slotCapacity(CAT, st, hull); const slotUsed = E.slotsUsed(CAT, st, hull);
      const slotsOk = !u.slots || slotUsed + u.slots <= slotCap;
      html += `<div class="work-box ${s.funded ? 'ready' : ''}"><div class="wb-k">${s.funded ? 'Ready' : 'Work'}</div><div class="wb-v">${fmt(s.workDays)} work day${s.workDays === 1 ? '' : 's'}</div>
        <div class="help" style="margin:0">${fmt(required)} powered worker${required === 1 ? '' : 's'} needed for progress.${u.slots ? ` System slots: ${slotUsed} of ${slotCap} used, ${u.slots} needed.` : ''}</div>
        <button class="btn go" data-act="startWork" data-id="${esc(id)}" ${dis(s.funded && slotsOk && !s.exclusive)}>${icon('fabrication')}Start work</button>
        ${!slotsOk ? '<div class="req-note">This project needs more system slots.</div>' : ''}</div>`;
    }
    if (s.state !== 'locked' && window.KexCrewUI) html += window.KexCrewUI.assignmentPanel(id);
    return html;
  }

  // ------------------------------------------------------------------ views: tree
  const allNeeds = (u) => u.requires.concat(...(u.requiresAny || []));
  // What a locked job is waiting for, by name, so "Locked" explains itself.
  function lockedSub(u) {
    const name = (r) => status(r).state === 'classified' ? 'an encrypted system' : IX.up[r].name;
    const waiting = u.requires.filter((r) => !E.installed(S.state, r)).map(name);
    (u.requiresAny || []).forEach((g) => { if (!g.some((r) => E.installed(S.state, r))) waiting.push(g.map(name).join(' or ')); });
    const unique = [...new Set(waiting)];
    return unique.length ? `Needs: ${unique.slice(0, 2).join(' + ')}${unique.length > 2 ? ` + ${unique.length - 2} more` : ''}` : STATE_LABEL.locked;
  }
  function viewTree() {
    const lane = (hull) => {
      const h = IX.hull[hull];
      const t = E.tier(CAT, S.state, hull);
      if (hull === 'shuttle' && !found()) {
        return `<div class="lane sealed-lane"><div class="lane-name"><h3>Hangar bay</h3><span>Sealed</span></div>
          <button class="node st-classified sealed-node" data-ui="open-project" data-id="k_hangar">${icon('lock')}<div><div class="n-name">NO SIGNAL</div><div class="n-sub">Open the hangar to find out what is in there</div></div></button></div>`;
      }
      return `<div class="lane" data-hull="${hull}"><div class="lane-name"><h3>${esc(hullName(hull))}</h3><span>${`Tier ${t} of ${h.maxTier}`}</span></div>
        ${h.tiers.map((tier) => {
          // Order each tier as a small tree: a job sits under the job it needs, indented one step.
          const inTier = CAT.upgrades.filter((u) => u.hull === hull && u.tier === tier.tier);
          const parentOf = (u) => allNeeds(u).map((r) => IX.up[r]).filter((r) => r && r.hull === hull && r.tier === tier.tier).pop();
          const ordered = []; const depth = {};
          const place = (u, d) => { if (E.has(depth, u.id)) return; depth[u.id] = d; ordered.push(u); inTier.filter((c) => parentOf(c) === u).forEach((c) => place(c, d + 1)); };
          inTier.filter((u) => !parentOf(u)).forEach((u) => place(u, 0));
          inTier.forEach((u) => place(u, 0));
          const nodes = ordered.map((u) => status(u.id));
          const known = nodes.some((n) => n.state !== 'classified');
          return `<div class="tier-col"><div class="tier-col-head ${tier.tier <= t && known ? 'reached' : ''}">Tier ${tier.tier}<b>${known ? esc(tier.name) : 'Encrypted'}</b></div>
            ${nodes.map((n) => `<button class="node st-${n.state}" data-node="${esc(n.id)}" data-ui="open-project" data-id="${esc(n.id)}"${n.state !== 'classified' && depth[n.id] ? ` style="margin-left:${depth[n.id] * 18}px;width:calc(100% - ${depth[n.id] * 18}px)"` : ''}>${icon(n.state === 'classified' ? 'lock' : n.u.track)}
              <div><div class="n-name">${n.state === 'classified' ? 'ENCRYPTED' : esc(n.u.name)}</div><div class="n-sub">${n.state === 'classified' ? esc(decodeSub(n)) : n.state === 'locked' ? esc(lockedSub(n.u)) : STATE_LABEL[n.state]}</div></div>
              ${['funding', 'building'].includes(n.state) ? `<div class="mini-bar"><i style="width:${Math.round((n.state === 'building' ? 1 - n.p.daysLeft / Math.max(1, n.workDays) : n.progress) * 100)}%"></i></div>` : ''}</button>`).join('')}</div>`;
        }).join('')}</div>`;
    };
    return `<div class="view-head"><div><div class="eyebrow">Refit program</div><h1>Upgrade <span class="accent">tree</span></h1><p class="lede">Each tier needs named systems online. Money buys labor and ordinary parts; the rare pieces have to be found. Encrypted schematics decode as the ship recovers, or tap one to start decoding it.</p></div>
      <div class="legend">${['installed', 'building', 'ready', 'funding', 'open', 'locked', 'classified'].concat(CAT.upgrades.some((u) => status(u.id).state === 'unknown') ? ['unknown'] : []).map(pill).join('')}</div></div>
      <section class="panel"><div class="panel-body tree-wrap"><div class="tree" id="tree"><svg class="links" id="links"></svg>${lane('kex')}${lane('shuttle')}</div></div></section>`;
  }
  function drawLinks() {
    const tree = $('#tree'); const svg = $('#links'); if (!tree || !svg) return;
    const box = tree.getBoundingClientRect();
    const pos = {};
    $$('.node[data-node]', tree).forEach((n) => { const r = n.getBoundingClientRect(); pos[n.dataset.node] = { l: r.left - box.left, r: r.right - box.left, y: r.top - box.top + r.height / 2, b: r.bottom - box.top }; });
    const paths = [];
    CAT.upgrades.forEach((u) => {
      const s = status(u.id); if (s.state === 'classified') return;
      u.requires.concat(...(u.requiresAny || [])).forEach((r) => {
        const a = pos[r]; const b = pos[u.id]; if (!a || !b || status(r).state === 'classified') return;
        const x1 = a.r; const x2 = b.l; const mx = (x1 + x2) / 2;
        const cls = E.installed(S.state, u.id) ? 'done' : E.installed(S.state, r) && ['funding', 'building', 'ready'].includes(s.state) ? 'hot' : E.installed(S.state, r) ? 'done' : '';
        // Same tier: a short elbow down the left side, from the job above to the job under it. Lines never cross a card.
        if (IX.up[r].tier === u.tier && IX.up[r].hull === u.hull) {
          if (b.y > a.b && b.l > a.l) paths.push(`<path class="${cls}" d="M${a.l + 9} ${a.b}V${b.y}H${b.l}"/>`);
          return;
        }
        if (x2 <= x1) return;
        // Next tier: one shared trunk down the gap between the columns, with a square branch to each job.
        paths.push(`<path class="${cls}" d="M${x1} ${a.y}H${mx}V${b.y}H${x2}"/>`);
      });
    });
    svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
    svg.innerHTML = paths.join('');
  }

  // ------------------------------------------------------------------ views: hold
  function patternsHelp(archive) {
    const step = (n, ic, title, text) => `<li class="pf-step"><div class="pf-k">${icon(ic)}<span>${n}</span>${title}</div><p>${text}</p></li>`;
    return `<div class="pd-section">How patterns work</div>
      <ol class="pattern-flow" id="patterns-help">
        ${step(1, 'hold', 'Collect an item', 'Find a donor item on a mission, or practice with the sandbox.')}
        ${step(2, 'fabrication', 'Learn its schematic', `Break down the item in the fabricator. ${archive ? 'The pattern archive stores its schematic.' : 'Restore the pattern archive to keep the schematic.'}`)}
        ${step(3, 'kit', 'Build a copy', 'Supply the materials and power listed in the recipe. Advance game days until the work finishes.')}
        ${step(4, 'ship', 'Install it', 'The finished copy goes into ship stores. Select Install from hold on the project checklist.')}
      </ol>`;
  }
  function viewHold() {
    const st = S.state; const m = IX.market[st.market] || CAT.markets[0];
    const hullOpts = (sel) => ['kex', 'shuttle'].filter((h) => h === 'kex' || found()).map((h) => `<option value="${h}" ${h === sel ? 'selected' : ''}>${esc(IX.hull[h].name)}</option>`).join('');
    const archive = E.installed(st, 'k_pattern_archive');
    const filter = S.marketFilter.toLowerCase();
    // Stock becomes visible when its schematic or item is discovered.
    const unrevealed = (i) => !!i.revealWith && !st.projects[i.revealWith].revealed && !(st.inventory[i.id] > 0);
    const market = CAT.items.filter((i) => !unrevealed(i) && (!filter || `${i.name} ${i.family}`.toLowerCase().includes(filter)));
    return `<div class="view-head"><div><div class="eyebrow">Cargo · fuel · workshop</div><h1>Ship <span class="accent">stores</span></h1><p class="lede">Every magic item can do <b>one</b> job: <b>install</b> it into a system, <b>learn</b> it (destroyed so the archive can copy its pattern), or <b>recycle</b> it (destroyed for a little fuel). Raw ether is the real fuel.</p></div></div>
    <div class="hold-grid">
      ${window.KexStoresUI ? window.KexStoresUI.panel() : ''}
      <section class="panel"><div class="panel-head"><h2>Load fuel</h2></div><div class="panel-body">
        <p class="help">1 raw chunk = ${fmt(E.puPerChunk(CAT))} PU (4 chunks = 1 lb). 1 refined disk = ${fmt(CAT.economy.refinedPuEach)} PU — disks are ammunition; burning them is wasteful.</p>
        <div class="form-row"><label for="rf-hull">Into</label><select class="field" id="rf-hull">${hullOpts('kex')}</select></div>
        <div class="form-row"><label for="rf-ch">Chunks</label><input type="number" id="rf-ch" min="0" value="${Math.min(4, st.rawChunks)}"><label for="rf-dk">Disks</label><input type="number" id="rf-dk" min="0" value="0"></div>
        <button class="btn primary" data-ui="refuel">${icon('ether')}Load into reserve</button></div></section>
      <section class="panel"><div class="panel-head"><h2>Spell power</h2></div><div class="panel-body">
        <p class="help">Any crew member with spell slots can give them to the reserve while home: ${fmt(window.KEX_TRAINING_RULES.SLOT_PU_PER_LEVEL)} PU for each level of the slot, with no daily limit. Nothing is added unless you choose it.</p><a href="#/crew">Open crew roster</a></div></section>
      <section class="panel"><div class="panel-head"><h2>Going rates</h2><span class="chip">×${fmt(m.multiplier)}</span></div><div class="panel-body">
        <p class="help">Use the shopping list to estimate supplies. The going rate is ×${fmt(m.multiplier)}. Kits are base metal and cost the same everywhere. ${fmt(CAT.itemRules.metalLbPerKit)} lb of metal gear makes one kit.</p>
        <div class="form-row"><input type="number" id="by-ch" min="1" value="20" aria-label="Raw chunks"><button class="btn wrap" data-ui="shop-add" data-key="raw" data-from="#by-ch">${icon('ether')}Add raw chunks · est. ${gp(E.chunkPrice(CAT, st))} ea · scarce</button></div>
        <div class="form-row"><input type="number" id="by-kit" min="1" value="5" aria-label="Kits"><button class="btn wrap" data-ui="shop-add" data-key="kits" data-from="#by-kit">${icon('kit')}Add kits · est. ${gp(E.kitPrice(CAT))} ea</button></div>
        ${found() ? `<div class="pd-section">Transfer charge</div><div class="form-row"><select class="field" id="tr-from"><option value="kex">Kex → ${esc(IX.hull.shuttle.name)}</option><option value="shuttle">${esc(IX.hull.shuttle.name)} → Kex</option></select><input type="number" id="tr-pu" min="1" value="20" aria-label="PU"><button class="btn" data-ui="transfer">${icon('power')}Transfer</button></div>` : ''}
        </div></section>
      <section class="panel span-3" id="shopping"><div class="panel-head"><h2>Shopping list</h2><span class="chip">estimates, not purchases</span></div><div class="panel-body">${shopList(st)}</div></section>
      <section class="panel span-3" id="workshop"><div class="panel-head"><h2>Workshop</h2></div><div class="panel-body">
        ${patternsHelp(archive)}
        ${extraViews.has('inventory') ? '<div class="form-row"><a class="btn" href="#/fabricator">Fabricator</a></div>' : ''}
        </div></section>
      ${materialsPanel(st)}
      <section class="panel span-3"><div class="panel-head"><h2>Market & salvage catalog</h2><input type="text" id="mk-filter" placeholder="Filter…" value="${esc(S.marketFilter)}" style="width:200px" aria-label="Filter catalog"></div><div class="panel-body"><div style="overflow-x:auto" data-keep="market">
        <table class="market-table"><thead><tr><th>Item</th><th>Family</th><th>Availability</th><th>Est. price</th><th>Recycle</th><th class="acts"></th></tr></thead><tbody>
        ${market.map((i) => `<tr><td><b>${itemLink(i.id, i.name)}</b><div class="req-note">${esc(i.description)}</div></td><td>${esc(i.family)}</td><td><span class="avail ${esc(i.availability)}">${esc(i.availability)}</span></td>
          <td class="num">${i.availability === 'quest' ? '—' : gp(E.buyPrice(CAT, st, i.marketGp))}</td><td class="num">${i.salvagePu ? `${fmt(i.salvagePu)} PU` : '—'}</td>
          <td class="acts">${i.availability === 'quest' ? '<span class="req-note">Must be found</span>' : `<button class="btn sm" data-ui="shop-add" data-key="item:${esc(i.id)}" data-qty="1">${icon('plus')}Add to list</button>`}</td></tr>`).join('')}
        </tbody></table></div></div></section>
    </div>`;
  }
  // Material analysis: Kubix only knows the metals it has been fed (GM ruling 2026-09-30).
  function materialsPanel(st) {
    const list = CAT.materials || [];
    if (!list.length) return '';
    const byId = Object.fromEntries(list.map((m) => [m.id, m]));
    const stageOf = (m) => E.materialStage(CAT, st, m.id);
    const nameIfKnown = (id) => (byId[id] && stageOf(byId[id]) !== 'unknown' ? esc(byId[id].name) : 'unknown material');
    const seen = list.filter((m) => stageOf(m) !== 'unknown');
    const unknown = list.length - seen.length;
    const card = (m) => {
      const s = stageOf(m); const fed = (st.materials || {})[m.id] || 0;
      const roles = m.roles.length ? m.roles.map(([r, n]) => `<span class="tag role">${esc(r)} ${'★'.repeat(n)}</span>`).join(' ') : '<span class="req-note">No ship use</span>';
      const more = `${m.note ? `<div class="req-note">${esc(m.note)}</div>` : ''}${m.recipe ? `<div class="req-note">Recipe: ${m.recipe.inputs.map(([id, q]) => `${fmt(q)} ${nameIfKnown(id)}`).join(' + ')}${m.recipe.ritual ? ' · needs a ritual Kubix cannot perform' : ''}</div>` : ''}`;
      const body = s === 'sampled'
        ? `<div class="bar"><i style="width:${Math.min(100, (fed / m.researchBars) * 100)}%"></i></div><div class="req-note">Analyzing: ${fmt(fed)} / ${fmt(m.researchBars)} bar-equivalents</div>`
        : `<div class="ic-meta">${roles}</div>${more ? `<details class="mat-more"><summary>Details</summary>${more}</details>` : ''}`;
      return `<div class="mat-card ${s}"><div class="ic-top"><div class="ic-name">${esc(m.name)}</div><span class="tag">${esc(m.tier)}</span></div>${body}</div>`;
    };
    const unknownRow = unknown ? `<div class="mat-unknown">${Array.from({ length: unknown }, () => '<span class="mat-q" title="Unknown material: feed Kubix a sample to identify it">Unknown</span>').join('')}<span class="req-note">${unknown} unknown material${unknown === 1 ? '' : 's'}: feed Kubix a sample to identify one.</span></div>` : '';
    return `<section class="panel span-3 materials-panel"><div class="panel-head"><h2>Material analysis</h2><span class="chip">${seen.filter((m) => stageOf(m) === 'analyzed').length} understood · ${unknown} unknown</span></div><div class="panel-body">
      <p class="help">Kubix only knows the metals and crystals it has been fed. A sample identifies a new material; enough of it and Kubix understands what it can do for the ship.</p>
      <div class="mat-grid">${seen.map(card).join('')}</div>${unknownRow}</div></section>`;
  }

  // ------------------------------------------------------------------ views: log
  const LOG_FILTERS = [['all', 'All'], ['build', 'Builds', ['build', 'install', 'reveal', 'quest']], ['power', 'Power', ['power', 'recycle', 'warn']], ['gold', 'Purchases', ['gold', 'kits']], ['part', 'Parts', ['part', 'learn']], ['drone', 'Drones', ['drone']], ['fab', 'Fabricator', ['fab']], ['mission', 'Missions', ['mission']], ['sandbox', 'Sandbox', ['sandbox']]];
  function viewLog() {
    const f = LOG_FILTERS.find((x) => x[0] === S.logFilter) || LOG_FILTERS[0];
    const list = f[2] ? S.state.log.filter((l) => f[2].includes(l.kind) || l.kind === 'day') : S.state.log;
    return `<div class="view-head"><div><div class="eyebrow">Day ${fmt(S.state.day)}</div><h1>Ship's <span class="accent">log</span></h1><p class="lede">Every contribution, build and correction, newest first.</p></div>
      <div class="legend"><div class="seg">${LOG_FILTERS.map(([k, l]) => `<button class="${k === f[0] ? 'on' : ''}" data-ui="log-filter" data-k="${k}">${l}</button>`).join('')}</div><button class="btn sm" data-ui="copy-log">${icon('log')}Copy as text</button></div></div>
      <section class="panel"><div class="panel-body">${logItems(list)}</div></section>`;
  }


  // ------------------------------------------------------------------ views: codex (every item's worth to the ship)
  const CODEX_TABS = [['magic', 'Magic items'], ['gear', 'Equipment & salvage'], ['spells', 'Spells'], ['campaign', 'Campaign items']];
  S.codex = { tab: 'magic', q: '', rarity: '', role: '', limit: 120 };
  function loadCodex() {
    if (window.KEX_CODEX || S.codexLoading) return;
    S.codexLoading = true;
    const sc = document.createElement('script');
    sc.src = `data/codex.js?v=${encodeURIComponent(window.KEX_ASSET_VERSION || CAT.version)}`;
    sc.onload = () => { S.codexLoading = false; if (S.route === 'codex') renderView(); };
    sc.onerror = () => { S.codexLoading = false; toast('Could not load the item codex.', 'err'); };
    document.body.appendChild(sc);
  }
  const rarityChip = (key, star) => `<span class="rar r-${key.replace(' ', '-')}">${esc(key)}${star ? ' *' : ''}</span>`;
  const roleChips = (idx, names) => idx.map((i) => `<span class="tag role">${esc(names[i])}</span>`).join('');
  function viewCodex() {
    const head = '<div class="view-head"><div><div class="eyebrow">Ship reference</div><h1>Item <span class="accent">codex</span></h1></div></div>';
    if (!window.KEX_CODEX) { loadCodex(); return `${head}<section class="panel"><div class="panel-body"><p class="empty">Loading the codex…</p></div></section>`; }
    const C = window.KEX_CODEX; const c = S.codex; const q = c.q.trim().toLowerCase();
    const tabs = `<div class="seg codex-tabs">${CODEX_TABS.map(([k, l]) => `<button class="${k === c.tab ? 'on' : ''}" data-ui="codex-tab" data-k="${k}">${l}</button>`).join('')}</div>`;
    const rarityOpts = `<option value="">Any rarity</option>${C.rules.rarity.map((r, i) => `<option value="${i}" ${String(i) === c.rarity ? 'selected' : ''}>${esc(r.key)}</option>`).join('')}`;
    const roleOpts = `<option value="">Any ship system</option>${C.roles.map((r, i) => `<option value="${i}" ${String(i) === c.role ? 'selected' : ''}>${esc(r)}</option>`).join('')}`;
    const filters = `<div class="form-row codex-filters"><input type="text" id="codex-q" placeholder="Search…" value="${esc(c.q)}" aria-label="Search the codex">
      ${c.tab === 'magic' || c.tab === 'campaign' ? `<select class="field" data-ui-change="codex-rarity" aria-label="Rarity">${rarityOpts}</select><select class="field" data-ui-change="codex-role" aria-label="Ship system">${roleOpts}</select>` : ''}</div>`;
    let rows = []; let table = '';
    if (c.tab === 'magic') {
      rows = C.magic.filter((m) => (!q || `${m[0]} ${m[2]} ${m[3]} ${m[5]}`.toLowerCase().includes(q)) && (c.rarity === '' || String(m[1]) === c.rarity) && (c.role === '' || m[7].includes(Number(c.role))));
      table = `<thead><tr><th>Item</th><th>Rarity</th><th>Ship systems</th></tr></thead><tbody>${rows.slice(0, c.limit).map((m) => {
        const key = C.rules.rarity[m[1]].key;
        return `<tr><td>${itemLink(m[8], m[0])}${m[4] ? ' <span class="tag">attune</span>' : ''}<div class="req-note">${esc(m[2])}${m[3] ? ` · ${esc(m[3])}` : ''}${m[5] ? ` · ${esc(m[5])}` : ''}</div></td>
          <td>${rarityChip(key, m[9])}${m[6] ? '<div class="req-note">Consumable</div>' : ''}</td><td>${roleChips(m[7], C.roles)}</td></tr>`; }).join('')}</tbody>`;
    } else if (c.tab === 'gear') {
      rows = C.equipment.filter((e) => !q || `${e[0]} ${e[1]}`.toLowerCase().includes(q));
      const val = (e) => (e[4] === 'metal' ? `≈ ${fmt(e[5])} kit${e[5] === 1 ? '' : 's'} of base metal` : e[4] === 'precious' ? `${fmt(e[5])} gp of feedstock` : e[4] === 'magic' ? 'consumable magic: see Magic items' : e[4] === 'vehicle' ? 'salvage hull' : '—');
      table = `<thead><tr><th>Item</th><th>Category</th><th>Cost</th><th>Weight</th><th>Worth to the ship</th></tr></thead><tbody>${rows.slice(0, c.limit).map((e) => `<tr><td>${e[6] ? `<a href="https://www.dndbeyond.com${esc(e[6])}" target="_blank" rel="noopener">${esc(e[0])}</a>` : esc(e[0])}</td><td>${esc(e[1])}</td><td class="num">${e[2] === null ? '—' : `${fmt(e[2])} gp`}</td><td class="num">${e[3] === null ? '—' : `${fmt(e[3])} lb`}</td><td class="gear-${esc(e[4])}">${val(e)}</td></tr>`).join('')}</tbody>`;
    } else if (c.tab === 'spells') {
      rows = C.spells.filter((s) => !q || `${s[0]} ${s[2]}`.toLowerCase().includes(q));
      table = `<thead><tr><th>Spell</th><th>Level</th><th>Channeled</th><th>Ship uses</th><th>Its scroll, fed to the archive</th></tr></thead><tbody>${rows.slice(0, c.limit).map((s) => {
        const key = C.rules.scrollRarity[s[1]] || 'common'; const v = E.itemValue(CAT, key, true);
        return `<tr><td><a href="https://www.dndbeyond.com/spells/${esc(s[5])}" target="_blank" rel="noopener">${esc(s[0])}</a><div class="req-note">${esc(s[2])} · ${esc(s[3])}</div></td><td>${s[1] ? `${s[1]}` : 'cantrip'}</td>
          <td class="num">${s[1] ? `${s[1]} PU per slot` : '0 (no cantrips)'}</td><td>${s[4].map((i) => `<span class="tag role">${esc(C.spellUses[i])}</span>`).join('') || '<span class="req-note">—</span>'}</td>
          <td class="num">${rarityChip(key)} learn ${fmt(v.learnPu)} PU</td></tr>`; }).join('')}</tbody>`;
    } else {
      rows = C.campaign.filter((i) => (!q || i[0].toLowerCase().includes(q)) && (c.rarity === '' || String(i[1]) === c.rarity) && (c.role === '' || i[4].includes(Number(c.role))));
      table = `<thead><tr><th>Item</th><th>Rarity</th><th>Ship systems</th></tr></thead><tbody>${rows.slice(0, c.limit).map((i) => {
        const key = i[1] >= 0 ? C.rules.rarity[i[1]].key : '';
        return `<tr><td><b>${esc(i[0])}</b>${i[5] ? ' <span class="tag prot">protected</span>' : ''}${i[7] ? `<div class="req-note">${esc(i[7])}</div>` : ''}</td>
          <td>${key ? rarityChip(key) : '—'}${i[2] ? '<div class="req-note">estimated</div>' : ''}</td><td>${roleChips(i[4], C.roles)}</td></tr>`; }).join('')}</tbody>`;
    }
    const more = rows.length > c.limit ? `<div class="form-row" style="margin-top:10px"><button class="btn" data-ui="codex-more">Show more (${rows.length - c.limit} left)</button></div>` : rows.length ? '' : `<p class="empty">Nothing matches “${esc(c.q)}”. Clear the search box or pick another tab.</p>`;
    return `${head}<section class="panel"><div class="panel-head">${tabs}<span class="chip">${rows.length} match${rows.length === 1 ? '' : 'es'}</span></div><div class="panel-body">${filters}
      <div style="overflow-x:auto" data-keep="codex"><table class="market-table codex-table">${table}</table></div>${more}</div></section>`;
  }

  // ------------------------------------------------------------------ office modal
  function actorPicker() {
    return `<select data-ui-change="actor" aria-label="Acting crew member">${S.state.crew.map((c) =>
      `<option ${c === S.actor ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>`;
  }
  function openOffice() {
    modal(`<section class="panel modal" role="dialog" aria-modal="true" aria-label="Training Office"><div class="panel-head"><h2>Training Office</h2><button class="btn sm icon-only ghost" data-ui="close" aria-label="Close">${icon('x')}</button></div><div class="panel-body">
      <div><h2>Training save</h2><p class="help">Your practice ship saves automatically in this browser. Download a copy to continue on another device.</p>
        <div class="form-row"><button class="btn" data-ui="export">${icon('save')}Download save</button><button class="btn" data-ui="import">${icon('undo')}Load save…</button><input type="file" id="import" accept=".json,application/json" hidden><button class="btn danger" data-ui="reset">Reset training</button></div></div>
      <div class="office-actor"><label class="training-field">Log contributions as ${actorPicker()}</label></div>
      ${extraViews.has('sandbox') ? '<div><h2>Practice supplies</h2><button class="btn" data-ui="go" data-route="sandbox">Open sandbox</button></div>' : ''}
      <div><h2>About</h2><p class="help">Training build ${esc(window.KEX_ASSET_VERSION)} · catalog ${esc(CAT.version)}.</p><button class="btn" data-ui="report">${icon('guide')}Report a problem</button></div>
    </div></section>`);
    const imp = $('#import');
    if (imp) imp.addEventListener('change', importSave);
  }
  // ------------------------------------------------------------------ confirmations (tester T3, T9, T18)
  function confirmBox(title, text, okLabel, onOk, danger) {
    closeModal();
    S.onConfirm = onOk;
    modal(`<section class="panel modal" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="panel-head"><h2>${esc(title)}</h2><button class="btn sm icon-only ghost" data-ui="close" aria-label="Cancel">${icon('x')}</button></div><div class="panel-body">
      <p class="lede" style="margin:0 0 14px">${text}</p>
      <div class="form-row"><button class="btn ${danger ? 'danger' : 'primary'}" data-ui="confirm-ok">${esc(okLabel)}</button><button class="btn ghost" data-ui="close">Cancel</button></div></div></section>`);
  }

  // ------------------------------------------------------------------ report a problem
  function reportDetails() {
    const st = S.state;
    const lines = [
      `Kex Shipyard Training ${window.KEX_ASSET_VERSION || '?'} · catalog ${CAT.version}`,
      `When: ${new Date().toString()}`,
      `Page: ${location.hash || '#/bridge'}`,
      `Screen: ${window.innerWidth}×${window.innerHeight} at ${window.devicePixelRatio || 1}x · ${navigator.userAgent}`,
      `Sound: ${window.KexSound && KexSound.on() ? 'on' : 'off'}`,
      `Training day: ${fmt(st.day)}`,
      'Last log lines:', ...st.log.slice(0, 5).map((l) => `  Day ${l.day}: ${l.who ? `${l.who} ` : ''}${l.text}`),
      `Recent errors: ${ERRORS.length ? '' : 'none'}`, ...ERRORS.map((e) => `  ${e}`),
    ];
    return lines.join('\n');
  }
  function reportText() {
    const what = ($('#rp-what') && $('#rp-what').value.trim()) || '(no description)';
    return `KEX SHIPYARD TRAINING REPORT\n\nWhat happened:\n${what}\n\n--- details from this device ---\n${reportDetails()}\n`;
  }
  function openReport() {
    closeModal();
    modal(`<section class="panel modal" role="dialog" aria-modal="true" aria-label="Report a problem"><div class="panel-head"><h2>Report a problem</h2><button class="btn sm icon-only ghost" data-ui="close" aria-label="Close">${icon('x')}</button></div><div class="panel-body">
      <p class="help">Describe the problem, then copy or download the report.</p>
      <label for="rp-what" class="help" style="display:block;margin-bottom:6px"><b>What did you do, what happened, and what did you expect?</b></label>
      <textarea id="rp-what" rows="5" maxlength="4000" style="width:100%;background:rgba(3,10,18,.85);border:1px solid var(--line-2);border-radius:7px;color:var(--text);padding:8px"></textarea>
      <details style="margin-top:10px"><summary class="help">Details added to the report automatically</summary><pre style="white-space:pre-wrap;word-break:break-word;font-size:12px;color:var(--muted);margin:8px 0 0">${esc(reportDetails())}</pre></details>
      <div class="form-row" style="margin-top:12px"><button class="btn primary" data-ui="report-copy">${icon('save')}Copy report</button><button class="btn" data-ui="report-save">Save as a file</button></div>
    </div></section>`);
    const t = $('#rp-what'); if (t) t.focus();
  }

  function modal(html) { const back = document.createElement('div'); back.className = 'modal-back'; back.innerHTML = html; back.addEventListener('click', (e) => { if (e.target === back) closeModal(); }); document.body.appendChild(back); const f = back.querySelector('button, input, select'); if (f) f.focus(); }
  function checkReports() {
    if (!document.querySelector('.modal-back') && window.KexMissionUI) window.KexMissionUI.showReport();
  }
  function closeModal() {
    $$('.modal-back').forEach((m) => m.remove());
    requestAnimationFrame(checkReports);
  }

  function download(name, text, type) {
    const blob = new Blob([text], { type: type || 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function importSave(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    e.target.value = '';
    if (file.size > 2e6) { toast('That file is too large to be a training save.', 'err'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const raw = JSON.parse(reader.result);
        if (!raw || raw.kind !== SAVE_KIND || !hasShip(raw.training)) {
          throw new Error('Choose a Kex Training save downloaded from this Office.');
        }
        const restored = normalizeRecord(raw.training);
        pushUndo('loading a training save');
        Object.assign(S, restored);
        writeStore(); closeModal(); render(); toast('Training save loaded.', 'install');
      } catch (err) { toast(`Could not load that file: ${err.message}`, 'err'); }
    };
    reader.onerror = () => toast('The browser could not read that file.', 'err');
    reader.readAsText(file);
  }


  // Toasts are plain text; nothing from saves or names is ever parsed as HTML.
  function toast(text, cls, who) {
    const el = document.createElement('div'); el.className = `toast ${cls || ''}`; el.setAttribute('role', 'status');
    if (who) { const b = document.createElement('b'); b.textContent = `${who} `; el.appendChild(b); }
    el.appendChild(document.createTextNode(String(text)));
    $('#toasts').appendChild(el);
    setTimeout(() => { el.style.transition = 'opacity .4s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 400); }, cls === 'err' ? 5200 : 3800);
    while ($('#toasts').children.length > 4) $('#toasts').firstChild.remove();
  }
  function celebrate(name) {
    if (reduceMotion) return;
    const el = document.createElement('div'); el.className = 'celebrate';
    el.innerHTML = `<div class="burst"></div><div class="burst b2"></div><div class="c-text"><div class="c-k">SYSTEM ONLINE</div><div class="c-v">${esc(name)}</div></div>`;
    document.body.appendChild(el); setTimeout(() => el.remove(), 2600);
  }
  function showRevealModal() {
    modal(`<section class="panel modal reveal-modal" role="dialog" aria-modal="true" aria-label="New contact"><div class="panel-body">
      <div class="rv-k">HANGAR OPEN · NEW CONTACT</div>${ART.avatar('tyndr')}<h3>${esc(IX.hull.shuttle.name.toUpperCase())}</h3>
      <p class="lede" style="margin:0 auto">A shuttle with its own intelligence, buried under the fallen framing. Clear the wreckage, survey it and seal the hull to use it as a ground wagon. Flight also needs repaired lift engines, flight controls and a commissioned inverse core.</p>
      <div class="form-row" style="justify-content:center"><button class="btn primary" data-ui="go" data-route="hangar">${icon('ship')}Go to the hangar</button></div></div></section>`);
  }

  // ------------------------------------------------------------------ routing & render
  function parseHash() {
    const parts = (location.hash || '#/bridge').replace(/^#\/?/, '').split(/[/?]/);
    const route = (ROUTES.includes(parts[0]) || extraViews.has(parts[0])) ? parts[0] : 'bridge';
    try { S.sub = decodeURIComponent(parts[1] || ''); } catch (e) { S.sub = ''; }
    const hull = HULL_OF_ROUTE[route];
    if (hull && parts[1]) {
      const u = /^x\d+$/.test(parts[1]) ? CAT.upgrades[Number(parts[1].slice(1))] : IX.up[parts[1]];
      if (u && u.hull !== hull) { location.replace(`#/${ROUTE_OF_HULL[u.hull]}/${parts[1]}`); return false; }
      if (u) { S.sel[hull] = { zone: u.zone, project: u.id }; followDeck(hull, u.zone); S.scrollToSide = true; }
      else if (zoneOf(hull, parts[1])) { S.sel[hull] = { zone: parts[1], project: null }; followDeck(hull, parts[1]); }
      else S.sel[hull] = { zone: null, project: null };
    } else if (hull) S.sel[hull] = { zone: null, project: null };
    if (route !== S.route) { S.route = route; S.mounted = null; window.scrollTo(0, 0); }
    return true;
  }
  function go(route, sub) { location.hash = `#/${route}${sub ? `/${encodeURIComponent(sub)}` : ''}`; }
  function openProject(id) {
    const u = IX.up[id]; if (!u) return;
    closeModal();
    S.scrollToSide = true;
    // An encrypted schematic gets an opaque key in the address bar, never its internal id (audit V13-2).
    const hash = `#/${ROUTE_OF_HULL[u.hull]}/${status(id).state === 'classified' ? `x${CAT.upgrades.indexOf(u)}` : id}`;
    if (location.hash === hash) renderView(); else location.hash = hash;
  }

  // The deck map above the work order keeps growing while its pictures load, so one jump lands short on a
  // phone. Jump now, then again as the page settles, and stop the moment the player scrolls for themselves.
  let sideJump = 0;
  function scrollToSide() {
    const run = ++sideJump;
    const stop = () => { if (run === sideJump) sideJump += 1; };
    ['touchstart', 'wheel', 'keydown'].forEach((t) => window.addEventListener(t, stop, { once: true, passive: true }));
    const jump = (first) => {
      if (run !== sideJump) return;
      const side = $('#side'); if (!side) return;
      const top = side.getBoundingClientRect().top; const head = $('.training-header').offsetHeight + 12;
      if (first ? top > window.innerHeight * 0.6 : Math.abs(top - head) > 24 && top > head) side.scrollIntoView({ block: 'start' });
    };
    jump(true);
    [120, 400, 900, 1600].forEach((ms) => setTimeout(() => jump(false), ms));
  }
  function renderView() {
    const hull = HULL_OF_ROUTE[S.route];
    if (hull) {
      if (S.mounted !== mountKey(hull)) mountDeck(hull);
      updateDeck(hull);
      if (S.scrollToSide) { S.scrollToSide = false; scrollToSide(); }
      return;
    }
    S.mounted = null;
    const v = extraViews.get(S.route) || { bridge: viewBridge, tree: viewTree, hold: viewHold, codex: viewCodex, log: viewLog }[S.route] || viewBridge;
    const keep = {}; $$('[data-keep]').forEach((el) => { keep[el.dataset.keep] = el.scrollLeft; });
    $('#view').innerHTML = v(S.sub);
    $$('[data-keep]').forEach((el) => { if (keep[el.dataset.keep]) el.scrollLeft = keep[el.dataset.keep]; });
    if (S.route === 'bridge') $$('.ship-card .mini').forEach((m) => applyShip($('svg', m), m.dataset.hull, null));
    if (S.route === 'tree') requestAnimationFrame(drawLinks);
  }
  function render() {
    try {
      renderTop(); renderResources(); renderView();
      const strip = $('#training-countdown');
      strip.innerHTML = window.KexMissionUI ? window.KexMissionUI.countdown() : '';
      strip.hidden = !strip.textContent.trim();
      checkReports();
      setTopHeight();
      renderBack();
    } catch (e) {
      console.error(e); noteError(`render: ${e && e.message}`);
      $('#view').innerHTML = `<section class="panel crash"><div class="panel-body"><h2>Something on this device can't be displayed</h2>
        <p class="lede">The saved ship data in this browser looks damaged. Reset to start this practice ship again.</p>
        <div class="form-row"><button class="btn danger" data-ui="hard-reset">Reset training</button><button class="btn" data-ui="report">Report a problem</button></div></div></section>`;
    }
  }
  function setTopHeight() { document.documentElement.style.setProperty('--top-h', `${$('.training-header').offsetHeight}px`); }

  // ------------------------------------------------------------------ events
  function num(sel) { const el = $(sel); return el ? Number(el.value) : NaN; }
  function resetTraining() {
    pushUndo('the training reset');
    Object.assign(S, normalizeRecord({ state: startingState }));
    writeStore(); closeModal(); render(); toast('Training reset to day one.', 'install');
  }
  const UI = {
    undo: () => {
      const u = S.undo.pop(); if (!u) return;
      const last = S.state.log[0]; const was = u.label || (last && JSON.stringify(last) !== JSON.stringify(u.state.log[0]) ? `${last.who ? `${last.who} ` : ''}${last.text}` : '');
      Object.assign(S, { state: u.state, actor: u.actor, shop: u.shop }); writeStore(); render();
      toast(was ? `Undone: ${was.length > 140 ? `${was.slice(0, 140)}…` : was}` : 'Undone.');
    },
    office: openOffice,
    close: closeModal,
    import: () => { const f = $('#import'); if (f) f.click(); },
    go: (b) => { closeModal(); go(b.dataset.route); },
    'open-project': (b) => openProject(b.dataset.id),
    zone: (b) => { const hull = b.dataset.hull; if (b.dataset.zone) selectZone(hull, b.dataset.zone); else { S.sel[hull] = { zone: null, project: null }; history.replaceState(null, '', `#/${ROUTE_OF_HULL[hull]}`); updateDeck(hull); } },
    deck: (b) => selectDeck(b.dataset.deck),
    sound: () => { if (window.KexSound) { KexSound.toggle(); render(); } },
    lightbox: (b) => openLightbox(b.dataset.hull, b.dataset.zone, Number(b.dataset.i) || 0),
    'lb-step': (b) => { if (!S.lightbox) return; const n = shownMaps(zoneOf(S.lightbox.hull, S.lightbox.zoneId)).length; if (!n) return; S.lightbox.i = (S.lightbox.i + Number(b.dataset.d) + n) % n; renderLightbox(); },
    'lb-close': closeLightbox,
    'map-pick': (b) => { S.mapIndex[b.dataset.key] = Number(b.dataset.i) || 0; renderView(); },
    reset: () => confirmBox('Reset training?', 'Start this practice ship again with its original supplies. Undo can restore this save.', 'Reset training', resetTraining, true),
    'confirm-ok': () => { const f = S.onConfirm; S.onConfirm = null; closeModal(); if (f) f(); },
    'cold-confirm': () => confirmBox('Put the Kex into cold storage?', 'Kubix switches the ship\'s systems off: the cloak goes down and decoding pauses. Powered drones still draw power.', 'Switch to cold storage', () => act('setMode', { hull: 'kex', mode: 'cold' })),
    'hard-reset': resetTraining,
    export: () => {
      const filename = `kex-training-day${S.state.day}.json`;
      // The live importer accepts raw ship records or a top-level "state". Keep the practice record nested.
      const save = { kind: SAVE_KIND, exported: new Date().toISOString(), catalog: CAT.version, training: snapshot() };
      download(filename, JSON.stringify(save, null, 1));
      toast(`Training save downloaded as ${filename}.`);
    },
    refuel: () => act('refuel', { hull: $('#rf-hull').value, chunks: num('#rf-ch') || 0, disks: num('#rf-dk') || 0 }),
    'shop-add': (b) => {
      const k = b.dataset.key; if (!shopKeyOk(k)) return;
      const q = Math.floor(b.dataset.from ? num(b.dataset.from) : Number(b.dataset.qty) || 1); if (!(q > 0)) return;
      pushUndo('adding to the shopping list');
      S.shop[k] = Math.min(1e6, (S.shop[k] || 0) + q); writeStore();
      if (S.route !== 'hold') toast(`Added to your shopping list: ${fmt(q)} × ${shopName(k)}. It is on the Ship stores page, under Shopping list.`);
      if (window.KexSound) KexSound.fx.ok(); render();
    },
    'get-item': (b) => showGetItem(b.dataset.key),
    'go-remember': (b) => {
      const here = location.hash || '#/bridge'; const to = b.getAttribute('href');
      if (!S.back && to !== here) S.back = here;
      closeModal(); if (to === here) render(); else location.hash = to;
    },
    'go-back': () => { const to = S.back; S.back = null; closeModal(); if (to) location.hash = to; renderBack(); },
    'back-clear': () => { S.back = null; renderBack(); },
    'shop-missions': (b) => { const k = b.dataset.key; if (shopOpen.has(k)) shopOpen.delete(k); else shopOpen.add(k); renderView(); },
    'shop-missions-all': () => {
      const keys = Object.keys(S.shop).filter((k) => shopKeyOk(k) && !(k.startsWith('item:') && secretItem(S.state, k.slice(5))));
      if (keys.every((k) => shopOpen.has(k))) shopOpen.clear(); else keys.forEach((k) => shopOpen.add(k));
      renderView();
    },
    'shop-step': (b) => {
      const key = b.dataset.key;
      if (!shopKeyOk(key)) return;
      const qty = Math.min(1e6, (S.shop[key] || 0) + Number(b.dataset.d));
      pushUndo('changing the shopping list');
      if (qty > 0) S.shop[key] = qty; else delete S.shop[key];
      writeStore(); render();
    },
    'shop-del': (b) => {
      pushUndo('removing a shopping list item');
      delete S.shop[b.dataset.key]; writeStore(); render();
    },
    'shop-clear': () => {
      pushUndo('clearing the shopping list');
      S.shop = {}; writeStore(); render();
    },
    'shop-copy': () => {
      const text = shopText();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => toast('Shopping list copied.'), () => saveTxt(text));
      } else saveTxt(text);
    },
    transfer: () => { const from = $('#tr-from').value; act('transfer', { from, to: from === 'kex' ? 'shuttle' : 'kex', pu: num('#tr-pu') }); },
    'log-filter': (b) => { S.logFilter = b.dataset.k; renderView(); },
    'codex-tab': (b) => { S.codex.tab = b.dataset.k; S.codex.limit = 120; S.codex.rarity = ''; S.codex.role = ''; renderView(); },
    'codex-more': () => { S.codex.limit += 200; renderView(); },
    report: openReport,
    'report-copy': () => { const t = reportText(); const done = () => toast('Training report copied.'); const save = () => { download('kex-training-report.txt', t, 'text/plain'); toast('Your browser would not copy, so the report was saved as a file instead.'); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, save); else save(); },
    'report-save': () => download('kex-training-report.txt', reportText(), 'text/plain'),
    'copy-log': () => {
      const f = LOG_FILTERS.find((x) => x[0] === S.logFilter) || LOG_FILTERS[0];
      const text = S.state.log.filter((l) => !f[2] || f[2].includes(l.kind)).map((l) => `Day ${l.day}: ${l.who ? `${l.who} ` : ''}${l.text}`).join('\n');
      const what = f[0] === 'all' ? 'Log' : `${f[1]} entries`;
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject(new Error('no clipboard'))).then(() => toast(`${what} copied.`), () => { download('kex-log.txt', text, 'text/plain'); toast(`Your browser would not copy, so the ${what.toLowerCase()} were saved as kex-log.txt.`); });
    },
  };

  document.addEventListener('click', (e) => {
    const u = e.target.closest('[data-ui]');
    if (u && !u.disabled) { e.preventDefault(); const fn = E.has(UI, u.dataset.ui) ? UI[u.dataset.ui] : null; if (fn) fn(u); return; }
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    let args = {};
    try { args = b.dataset.args ? JSON.parse(b.dataset.args) : {}; } catch (err) { return; }
    if (b.dataset.id) args.id = b.dataset.id;
    if (b.dataset.from) args[b.dataset.field] = num(b.dataset.from);
    act(b.dataset.act, args);
  });
  document.addEventListener('keydown', (e) => {
    if (S.lightbox) {
      if (e.key === 'Escape') { closeLightbox(); return; }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { UI['lb-step']({ dataset: { d: e.key === 'ArrowRight' ? 1 : -1 } }); return; }
    }
    if (e.key === 'Escape') closeModal();
    const band = e.target.closest && e.target.closest('.deck-band');
    if (band && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); selectDeck(band.dataset.deck); return; }
    const link = e.target.closest && e.target.closest('.card-link');
    if (link && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); link.click(); }
  });
  document.addEventListener('change', (e) => {
    const k = e.target.dataset && e.target.dataset.uiChange;
    if (k === 'actor') { S.actor = e.target.value; writeStore(); }
    if (k === 'codex-rarity') { S.codex.rarity = e.target.value; S.codex.limit = 120; renderView(); }
    if (k === 'codex-role') { S.codex.role = e.target.value; S.codex.limit = 120; renderView(); }
  });
  document.addEventListener('input', (e) => {
    if (e.target.id === 'codex-q') {
      S.codex.q = e.target.value; S.codex.limit = 120; const pos = e.target.selectionStart;
      renderView(); const f = $('#codex-q'); if (f) { f.focus(); f.setSelectionRange(pos, pos); }
      return;
    }
    if (e.target.id === 'mk-filter') {
      S.marketFilter = e.target.value; const pos = e.target.selectionStart;
      renderView(); const f = $('#mk-filter'); if (f) { f.focus(); f.setSelectionRange(pos, pos); }
    }
  });
  window.addEventListener('hashchange', () => { if (!S.state || !parseHash()) return; closeModal(); closeLightbox(); render(); });
  window.addEventListener('kex-sound', () => renderTop());
  { const nav = $('.nav'); if (nav) nav.addEventListener('scroll', () => navEdges(false), { passive: true }); }
  window.addEventListener('resize', () => { setTopHeight(); navEdges(); if (S.route === 'tree') drawLinks(); });
  // The training save is written last, after its corresponding undo snapshots.
  window.addEventListener('storage', (e) => {
    if (!S.state || e.key !== KEY) return;
    load(); closeModal(); render();
  });

  const header = $('.training-header');
  const trainingNav = document.createElement('nav');
  trainingNav.className = 'training-nav';
  trainingNav.setAttribute('aria-label', 'Training');
  trainingNav.hidden = true;
  header.after(trainingNav);
  const countdown = document.createElement('div');
  countdown.id = 'training-countdown'; countdown.className = 'training-countdown'; countdown.hidden = true;
  countdown.setAttribute('aria-live', 'polite');
  trainingNav.after(countdown);
  window.KexShipyard = {
    registerView(route, renderer) { extraViews.set(route, renderer); },
    registerUI(name, handler) { UI[name] = handler; },
    registerNav(route, label) {
      const link = document.createElement('a');
      link.href = '#/' + encodeURIComponent(route); link.dataset.route = route; link.textContent = label;
      trainingNav.appendChild(link); trainingNav.hidden = false;
    },
    act, render, go, esc, attr, icon, fmt, S, CAT, E, modal, closeModal, toast, openProject, getBtn,
    state: () => S.state, found,
    start() {
      if (S.state) return;
      // A strip can appear above the page while it loads; a restored scroll position would then hide it.
      if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
      load();
      parseHash();
      render();
    },
  };
})();
