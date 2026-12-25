/* Screens for power shutdown, discovery and attack. Rules live in threat.js. */
(function () {
  'use strict';
  const app = window.KexShipyard; const K = window.KexThreat; const sim = window.KexSim; const R = window.KEX_TRAINING_RULES; const T = R.THREAT;
  const { S, CAT, E, esc, attr, fmt } = app;
  const st = () => S.state; const t = () => st().sim.threat;
  const days = (n) => `${fmt(n)} day${n === 1 ? '' : 's'}`;
  const pct = (n) => `${fmt(n)}%`;
  const NAMES = { salvagers: 'Salvagers', force: 'Large force', military: 'The military' };

  // ---- low power: what can be switched off, in the order Kubix would choose
  function loads() {
    const s = st(); const list = []; let idle = sim.workersAvailable(s); const n = { worker: 0, defender: 0 };
    for (const d of s.sim.drones) {
      n[d.kind] += 1; if (!d.on) continue;
      const worker = d.kind === 'worker'; const free = worker && idle > 0; if (free) idle -= 1;
      list.push({ rank: free ? 0 : worker ? 3 : 2, label: `${worker ? 'Worker' : 'Defender'} ${n[d.kind]}`, note: free ? 'No job today.' : worker ? 'Busy. Its job slows or stops.' : 'One less guard in a fight.', pu: R.DRONE_DAILY_PU, act: 'setDrone', args: { id: d.id, on: false } });
    }
    for (const u of K.shutdownOrder(CAT, s)) {
      const note = K.offNote(u.id);
      list.push({ rank: /cloak/.test(u.id) ? 9 : note === 'Nothing else changes.' ? 0.5 : 1, label: u.name, note, pu: u.dailyPu, act: 'setSystem', args: { id: u.id, on: false } });
    }
    return list.sort((a, b) => a.rank - b.rank);
  }
  function plan(short) {
    const out = []; let left = short;
    for (const l of loads()) { if (left <= 0) break; if (l.rank === 9) continue; out.push(l); left -= l.pu; }
    return { list: out, covers: left <= 0 };
  }
  function goals() { return CAT.upgrades.filter((u) => st().projects[u.id].status === 'building').map((u) => u.name); }
  function consequence(s) {
    if (K.concealed(CAT, s)) return 'The cloak goes down first, and then we can be seen.';
    const work = CAT.upgrades.filter((u) => s.projects[u.id].status === 'building').map((u) => u.name);
    return work.length ? `Work stops on ${work.join(', ')}.` : 'Systems start shutting down and nothing can be built.';
  }
  function advice() {
    const s = st(); const short = K.shortfall(CAT, s); const p = E.power(CAT, s, 'kex');
    if (!short) return p.net < 0 && p.daysLeft <= T.WARN_DAYS ? `<div class="low-power"><b>Kubix: at this rate the reserve is empty in ${days(p.daysLeft)}.</b><p class="help">${consequence(s)}</p></div>` : '';
    const work = goals(); const mine = plan(short);
    return `<div class="low-power"><b>Kubix: we are ${fmt(short)} PU short tonight.</b>
      <p class="help">${consequence(s)}${work.length ? ` We are not on course to finish ${esc(work.join(', '))}.` : ''} What should I switch off?</p>
      ${loads().map((l) => `<div class="power-row"><span><b>${esc(l.label)}</b> · saves ${fmt(l.pu)} PU<div class="req-note">${esc(l.note)}</div></span><button class="btn sm" data-ui="shed" data-act-name="${l.act}" data-args="${attr(l.args)}">Switch off</button></div>`).join('') || '<p class="help">Nothing is left to switch off but the base systems. Add power, or use cold storage on the Kex deck.</p>'}
      ${mine.list.length ? `<button class="btn primary" data-ui="shed-plan">Do what Kubix suggests (${mine.list.length} off${mine.covers ? '' : ', still short'})</button>` : ''}</div>`;
  }
  const again = () => { app.closeModal(); window.KexCrewUI.nextDay(true); };
  app.registerUI('shed', (b) => { if (app.act(b.dataset.actName, JSON.parse(b.dataset.args))) again(); });
  app.registerUI('shed-plan', () => { for (const l of plan(K.shortfall(CAT, st())).list) app.act(l.act, l.args); again(); });

  // ---- "are you sure": spending that leaves tonight unpaid
  const SPENDS = new Set(['givePower', 'fabStart', 'beginDecode', 'setDrone', 'setSystem', 'transfer', 'setMode', 'startWork']);
  let held = null;
  function overspend(name, args, before, after) {
    if (!SPENDS.has(name) || args?.sure) return false;
    const short = K.shortfall(CAT, after);
    if (!short || K.shortfall(CAT, before)) return false; // already short: he knows
    const p = E.power(CAT, after, 'kex'); held = { name, args };
    app.modal(`<section class="panel modal" role="alertdialog" aria-modal="true" aria-label="Power deficit"><div class="panel-head"><h2>Are you sure?</h2></div><div class="panel-body">
      <p><b>This puts us in a deficit.</b> It leaves ${fmt(p.charge)} PU, and tonight needs ${fmt(-p.net)} PU. We would be ${fmt(short)} PU short.</p><p>${esc(consequence(after))}</p>
      <div class="form-row"><button class="btn primary" data-ui="close">No, keep the power</button><button class="btn warn" data-ui="deficit-go">Yes, do it anyway</button></div></div></section>`);
    return true;
  }
  app.registerUI('deficit-go', () => { const h = held; held = null; app.closeModal(); if (h) app.act(h.name, { ...h.args, sure: true }); });

  // ---- attack pop-ups
  const oddsList = (o) => `<ul class="odds">${o.parts.map((p) => `<li><span>${esc(p.label)}</span><b>${p.n > 0 ? '+' : '−'}${fmt(Math.abs(p.n))}</b></li>`).join('')}</ul>`;
  function eventHtml() {
    const x = t(); const fight = K.odds(CAT, st(), 'fight'); const talk = K.odds(CAT, st(), 'talk');
    const stake = x.stage === 'salvagers' ? 'If any get away, they will tell others.' : x.stage === 'force' ? 'If you lose this fight, you lose the Kex.' : 'If you lose this fight, the ship or the crew is gone.';
    return `<section class="panel modal threat-modal" role="alertdialog" aria-modal="true" aria-label="${esc(NAMES[x.stage])}"><div class="panel-head"><h2>${esc(NAMES[x.stage])} at the hull</h2></div><div class="panel-body">
      <p>${esc(K.ARRIVAL[x.stage])}</p><p><b>${esc(stake)}</b></p>
      <div class="threat-choices"><div><button class="btn warn" data-ui="threat-choose" data-choice="fight">Fight · ${pct(fight.odds)}</button>${oddsList(fight)}</div>
      <div><button class="btn primary" data-ui="threat-choose" data-choice="talk" ${talk.possible ? '' : 'disabled'}>Negotiate · ${pct(talk.odds)}</button>${talk.possible ? oddsList(talk) : `<p class="help">${x.talked ? 'They are done talking.' : 'Nobody is aboard to talk to them.'}</p>`}</div></div>
      <div class="form-row"><button class="btn ghost" data-ui="close">Look around the ship first</button></div></div></section>`;
  }
  function overHtml() {
    const x = t(); const s = st(); const built = CAT.upgrades.filter((u) => E.installed(s, u.id)).length; const runs = Object.entries(s.sim.missions.done).filter(([k]) => !k.includes(':')).reduce((n, [, v]) => n + v, 0);
    return `<section class="panel modal threat-modal" role="alertdialog" aria-modal="true" aria-label="The Kex is lost"><div class="panel-head"><h2>The Kex is lost</h2></div><div class="panel-body">
      <p>${esc(K.ENDS[x.over.kind])}</p><p class="help">${esc(x.result.replace(K.ENDS[x.over.kind], '').trim())}</p>
      <ul class="odds"><li><span>Days survived</span><b>${fmt(x.over.day)}</b></li><li><span>Systems online</span><b>${fmt(built)} of ${fmt(CAT.upgrades.length)}</b></li><li><span>Missions completed</span><b>${fmt(runs)}</b></li><li><span>Times found</span><b>${fmt(x.met)}</b></li></ul>
      <p class="help">This is a practice ship. Nothing here touches the real one.${S.undo.length ? ' Taking it back lets you answer them again with a new roll. To go back further, press Undo at the top after that.' : ''}</p>
      <div class="form-row">${S.undo.length ? '<button class="btn primary" data-ui="threat-undo">Take back the last move</button>' : ''}<button class="btn" data-ui="reset">Start again</button></div></div></section>`;
  }
  const looked = { key: '' }; let retry = 0;
  function show() {
    if (document.querySelector('.modal-back') || !st()?.sim?.threat || window.KexTour?.active()) return;
    const x = t();
    if (x.over) { app.modal(overHtml()); return; }
    if (x.result) { app.modal(`<section class="panel modal threat-modal" role="dialog" aria-modal="true" aria-label="What happened"><div class="panel-head"><h2>What happened</h2></div><div class="panel-body"><p>${esc(x.result)}</p><div class="form-row"><button class="btn primary" data-ui="threat-read">Continue</button></div></div></section>`); return; }
    const key = `${st().day}:${x.stage}:${x.talked}`;
    if (x.waiting && looked.key !== key) { looked.key = key; app.modal(eventHtml()); }
  }
  app.registerUI('threat-choose', (b) => { if (app.act('resolveThreat', { choice: b.dataset.choice, retry })) { app.closeModal(); looked.key = ''; } });
  app.registerUI('threat-read', () => { if (app.act('dismissThreat')) app.closeModal(); });
  app.registerUI('threat-open', () => { looked.key = ''; app.closeModal(); show(); });
  app.registerUI('threat-undo', () => { retry += 1; app.closeModal(); document.querySelector('.top-tools [data-ui="undo"]')?.click(); });

  // Next day while someone waits: show them instead of a list whose every road is refused.
  function answerFirst() {
    const x = t(); if (!x || !(x.waiting || x.over) || window.KexTour?.active()) return false;
    looked.key = ''; app.closeModal(); show(); return true;
  }
  function missionNote(away) {
    const x = t(); if (!x || x.over || x.stage === 'quiet') return '';
    if (x.waiting) return `<p class="req-note">${esc(NAMES[x.stage])} at the hull. Answer them before anyone leaves.</p>`;
    const left = Math.max(1, x.due - st().day);
    return !(away < left) ? `<p class="req-note">${esc(NAMES[x.stage])} in about ${days(left)}. Anyone still away then cannot fight or negotiate.</p>` : '';
  }

  // ---- Defence page
  function status() {
    const x = t(); const o = K.outlook(CAT, st(), st().day + 1);
    if (!x.on) return ['Practice setting: off', 'Nobody comes looking for this ship.'];
    if (x.over) return ['Lost', K.ENDS[x.over.kind]];
    if (x.waiting) return [`${NAMES[x.stage]} at the hull`, 'Time does not pass until you answer them.'];
    if (x.stage !== 'quiet') return [`${NAMES[x.stage]} coming`, `About ${days(Math.max(1, x.due - st().day))} away. Use the time to get ready.`];
    if (o.hidden) return ['Hidden', x.risk > 0 ? `The cloak is up. The trail goes cold: ${pct(x.risk)} and falling.` : 'The cloak is up and nobody is looking.'];
    if (o.grace) return ['In the open', `Nobody has noticed yet. In ${days(o.grace)} the chance of being found starts to climb.`];
    return ['In the open', `Tonight's chance of being found: ${pct(o.tonight)}. It climbs every night until the cloak is running.`];
  }
  function odd(choice) { const o = K.odds(CAT, st(), choice); return `<div><h3>${choice === 'fight' ? 'Fight' : 'Negotiate'} · ${pct(o.odds)}</h3>${oddsList(o)}</div>`; }
  function view() {
    const s = st(); const x = t(); const [head, note] = status(); const systems = K.switchable(CAT, s); const p = E.power(CAT, s, 'kex');
    const next = x.stage === 'quiet' ? 'If salvagers came today' : `Against: ${NAMES[x.stage].toLowerCase()}`;
    return `<div class="view-head"><div><div class="eyebrow">Day ${fmt(s.day)}</div><h1>Defence</h1></div></div><div class="training-grid">
      <section class="panel"><div class="panel-head"><h2>${esc(head)}</h2></div><div class="panel-body"><p>${esc(note)}</p>
        ${x.waiting ? '<button class="btn warn" data-ui="threat-open">Answer them</button>' : ''}
        ${!K.concealed(CAT, s) && !x.over ? `<p class="help">${E.installed(s, 'k_fog_cloak') ? 'The refuge cloak is built but not running.' : s.projects.k_fog_cloak.revealed ? 'The refuge cloak is what hides the Kex. Build it before the count runs out.' : 'The refuge cloak is what hides the Kex. A mission has to turn up its schematic first.'} <button class="btn sm" data-ui="open-project" data-id="k_fog_cloak">Open the cloak</button></p>` : ''}
        ${x.allies ? '<p class="help">Salvagers work with you. They bring kits each week and stand with you in a fight.</p>' : ''}</div></section>
      <section class="panel"><div class="panel-head"><h2>${esc(next)}</h2></div><div class="panel-body"><div class="threat-choices">${odd('fight')}${odd('talk')}</div><p class="help">Crew out on missions cannot help. Powered defenders, gear, a shield and an armory do.</p></div></section>
      <section class="panel"><div class="panel-head"><h2>Ship systems</h2><span class="chip">${p.net >= 0 ? '+' : '−'}${fmt(Math.abs(p.net))} PU/day</span></div><div class="panel-body">
        ${systems.map((u) => { const off = K.isOff(s, u.id); return `<div class="power-row"><span><b>${esc(u.name)}</b><div class="req-note">${off ? 'Switched off' : 'Running'} · ${fmt(u.dailyPu)} PU/day. If off: ${esc(K.offNote(u.id))}</div></span><button class="btn sm" data-act="setSystem" data-args="${attr({ id: u.id, on: off })}">${off ? 'Switch on' : 'Switch off'}</button></div>`; }).join('') || '<p class="help">No system that draws its own power is online yet. Drones are switched on the Crew screen.</p>'}
        <p class="help">If the reserve runs dry, the cloak goes down first, then the other systems. The fabricator and the drones stop until there is power. Systems stay off until you switch them on.</p></div></section>
      <section class="panel"><div class="panel-head"><h2>Practice setting</h2></div><div class="panel-body"><p class="help">Turn this off to try the ship without anyone coming for it. Turning it on again starts the count over.</p>
        <button class="btn sm" data-act="setThreats" data-args="${attr({ on: !x.on })}">${x.on ? 'Turn attacks off' : 'Turn attacks on'}</button></div></section></div>`;
  }
  app.registerView('defence', view); app.registerNav('defence', 'Defence');

  // The return strip and the pop-up queue belong to missions; this adds to both.
  const M = window.KexMissionUI; const strip = M.countdown; const report = M.showReport;
  M.countdown = () => {
    const x = st()?.sim?.threat; const out = [strip()].filter(Boolean);
    if (x && !x.over && x.stage !== 'quiet') out.push(x.waiting ? `<button class="btn sm warn" data-ui="threat-open">${esc(NAMES[x.stage])} at the hull · answer them</button>` : `<a class="threat-strip" href="#/defence">${esc(NAMES[x.stage])} in about ${days(Math.max(1, x.due - st().day))}</a>`);
    return out.join(' &nbsp;·&nbsp; ');
  };
  M.showReport = () => { report(); show(); };
  window.KexThreatUI = { advice, overspend, answerFirst, missionNote };
})();
