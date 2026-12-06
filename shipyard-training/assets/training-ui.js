/* Crew and drone controls for a single training save. */
(function () {
  'use strict';
  const app = window.KexShipyard;
  const sim = window.KexSim;
  const rules = window.KEX_TRAINING_RULES;
  const { CAT, E, S, esc, attr, fmt, icon } = app;
  let selectedJob = '';

  function assignmentPanel(id) {
    const state = S.state;
    const project = E.projectStatus(CAT, state, id);
    const assigned = state.sim.assign[id] || 0;
    const needed = sim.dronesNeeded(CAT, id);
    const possible = assigned + sim.workersAvailable(state);
    const progress = sim.workRate(CAT, state, id);
    const supplied = ['ready', 'building'].includes(project.state);
    let text = `Needs ${fmt(needed)} powered worker${needed === 1 ? '' : 's'}`;
    if (!supplied) text = assigned
      ? 'Not fully supplied yet. These workers are waiting. Work starts by itself once the checklist is paid.'
      : `Not fully supplied yet. Pay its checklist, then it needs ${fmt(needed)} worker${needed === 1 ? '' : 's'}.`;
    else if (progress) text = `${fmt(progress)} work day${progress === 1 ? '' : 's'} per day`;
    else if (assigned >= needed) text = 'Work paused. Add power to the Kex reserve.';
    else text = `Supplied. Work ${project.state === 'building' ? 'continues' : 'starts by itself'} when ${fmt(needed)} worker${needed === 1 ? ' is' : 's are'} assigned.`;
    return `<div class="assignment">
      <div class="assignment-summary"><b>${fmt(assigned)} / ${fmt(needed)} workers</b><span>${esc(text)}</span></div>
      <div class="bar"><i style="width:${Math.min(100, assigned / needed * 100)}%"></i></div>
      <div class="form-row">
        <button class="btn sm" data-act="assignDrones" data-args="${attr({ id, n: assigned - 1 })}"
          aria-label="Remove one worker from ${esc(project.u.name)}" ${assigned ? '' : 'disabled'}>− Worker</button>
        <button class="btn sm" data-act="assignDrones" data-args="${attr({ id, n: assigned + 1 })}"
          aria-label="Assign one worker to ${esc(project.u.name)}" ${assigned < possible ? '' : 'disabled'}>+ Worker</button>
      </div></div>`;
  }

  const memberId = (name) => Object.keys(S.state.sim.crew).find((id) => S.state.sim.crew[id].name === name) || '';
  const memberLink = (id) => `#/member/${encodeURIComponent(id)}`;
  const plural = (n, word) => `${fmt(n)} ${word}${n === 1 ? '' : 's'}`;
  const ratioLine = () => `Each spell slot gives ${fmt(rules.SLOT_PU_PER_LEVEL)} PU for each level of the slot: ${[1, 2, 3].map((l) => `level ${l} = ${fmt(sim.slotPu(l))} PU`).join(', ')}, and so on. There is no daily limit: a caster can give every slot they have. Slots come back each morning.`;

  // One caster's slots, one button per slot level. Nothing is added unless the player presses a button.
  function slotControls(c) {
    const name = c.member.name;
    if (!c.caster) return `<p class="help">${esc(name)} has no spell slots.</p>`;
    if (!c.home) return `<p class="help">${esc(name)} is ${c.member.status === 'injured' ? 'injured' : 'away'} and cannot give spell power.</p>`;
    const power = E.power(CAT, S.state, 'kex');
    const room = Math.max(0, Math.floor(power.capacity - power.charge));
    const rows = c.slots.map((max, i) => {
      if (!max) return '';
      const level = i + 1; const pu = sim.slotPu(level);
      const why = !c.left[i] ? 'All used today' : pu > room ? 'The reserve is full' : '';
      return `<div class="slot-row"><div><b>Level ${level} slots</b><div class="req-note">${fmt(c.left[i])} of ${fmt(max)} left · ${fmt(pu)} PU each${why ? ` · ${why}` : ''}</div></div>
        <button class="btn sm primary" data-act="castSlot" data-args="${attr({ member: c.id, level })}" aria-label="${esc(name)}: give a level ${level} slot to the Kex reserve" ${why ? 'disabled' : ''}>Give 1 slot · +${fmt(pu)} PU</button></div>`;
    }).join('');
    return `${rows}<p class="help">${esc(name)} can still give ${fmt(c.puLeft)} PU today.</p>`;
  }

  function crewCard(member) {
    const names = { home: 'Home', away: 'On mission', injured: 'Injured' };
    const label = names[member.status] || member.status;
    const until = member.backDay > S.state.day && member.status !== 'home' ? ` · day ${fmt(member.backDay)}` : '';
    const gear = member.gear || {};
    return `<article class="roster-card"><div class="roster-heading"><h3><a href="${memberLink(memberId(member.name))}">${esc(member.name)}</a></h3><span class="crew-status ${esc(member.status)}">${esc(label)}${until}</span></div>
      <p>${esc(member.role)}</p><div class="roster-gear">Attack ${fmt(gear.atk || 0)} · Defence ${fmt(gear.def || 0)} · Enhance ${fmt(gear.enh || 0)}</div></article>`;
  }

  function droneRows(drones) {
    const counts = { worker: 0, defender: 0 };
    return drones.map((drone) => {
      const worker = drone.kind === 'worker';
      counts[drone.kind] += 1;
      const name = `${worker ? 'Worker' : 'Defender'} ${counts[drone.kind]}`;
      const status = drone.on ? (worker ? 'Powered' : 'On guard') : 'Powered down';
      return `<div class="drone-row"><div><b>${esc(name)}</b><div class="req-note">${esc(status)} · ${fmt(drone.on ? rules.DRONE_DAILY_PU : 0)} PU/day</div></div>
        <button class="btn sm" data-act="setDrone" data-args="${attr({ id: drone.id, on: !drone.on })}"
          aria-label="${drone.on ? 'Power down' : 'Power up'} ${esc(name)}">${drone.on ? 'Power down' : 'Power up'}</button></div>`;
    }).join('');
  }

  function jobPanel() {
    const state = S.state;
    const statuses = CAT.upgrades.map((u) => E.projectStatus(CAT, state, u.id))
      .filter((s) => ['building', 'ready', 'funding', 'open'].includes(s.state) && (s.u.hull === 'kex' || E.found(state)));
    const priority = { building: 0, ready: 1, funding: 2, open: 3 };
    statuses.sort((a, b) => priority[a.state] - priority[b.state] || a.u.name.localeCompare(b.u.name));
    const selected = statuses.find((s) => s.id === selectedJob) || statuses[0];
    if (!selected) return '<p class="help">No projects are available for assignment.</p>';
    selectedJob = selected.id;
    const projectLink = `#/${selected.u.hull === 'kex' ? 'kex' : 'hangar'}/${encodeURIComponent(selected.id)}`;
    const remaining = selected.state === 'building' ? selected.p.daysLeft : selected.workDays;
    return `<label class="training-field">Project<select id="training-job" class="field">${statuses.map((s) =>
      `<option value="${esc(s.id)}" ${s.id === selected.id ? 'selected' : ''}>${esc(s.u.name)}</option>`).join('')}</select></label>
      <p class="help">${fmt(remaining)} work days ${selected.state === 'building' ? 'remaining' : 'once started'}.
      <a href="${projectLink}">Open project checklist</a></p>${assignmentPanel(selected.id)}`;
  }

  function crewView() {
    const state = S.state;
    const roster = state.sim.crew;
    const drones = state.sim.drones;
    const power = E.power(CAT, state, 'kex');
    const upkeep = drones.filter((d) => d.on).length * rules.DRONE_DAILY_PU;
    const spellPanel = sim.casters(state).map((c) =>
      `<div class="caster-block"><h3><a href="${memberLink(c.id)}">${esc(c.member.name)}</a></h3>${slotControls(c)}</div>`).join('');
    return `<div class="view-head"><div><div class="eyebrow">Refit crew · Day ${fmt(state.day)}</div><h1>Crew <span class="accent">&amp; drones</span></h1></div></div>
      <div class="training-grid">
      <section class="panel crew-roster"><div class="panel-head"><h2>Crew roster</h2></div><div class="panel-body">
        <div class="roster-list">${Object.values(roster).map(crewCard).join('')}</div><p class="help">Pick a name to see what that crew member can do for the ship today.</p></div></section>
      <section class="panel"><div class="panel-head"><h2>Spell power</h2></div><div class="panel-body">
        <p class="help">${ratioLine()} Nothing is added unless you choose it.</p>${spellPanel}</div></section>
      <section class="panel"><div class="panel-head"><h2>Drones</h2><span class="chip">${fmt(upkeep)} PU/day</span></div><div class="panel-body">
        ${droneRows(drones)}<p class="help">${fmt(drones.length)} of ${fmt(sim.droneCap(CAT, state))} drone berths occupied.</p></div></section>
      <section class="panel"><div class="panel-head"><h2>Power each day</h2><span class="chip">${power.net >= 0 ? '+' : '−'}${fmt(Math.abs(power.net))} PU/day</span></div><div class="panel-body">
        ${power.draw.parts.filter((p) => p.pu).map((p) => `<div class="power-row"><span>${esc(p.label)}</span><b>−${fmt(p.pu)} PU</b></div>`).join('')}
        ${power.generation.parts.filter((p) => p.pu).map((p) => `<div class="power-row"><span>${esc(p.label)}</span><b>+${fmt(p.pu)} PU</b></div>`).join('')}
        <p class="help">The reserve holds ${fmt(power.charge)} of ${fmt(power.capacity)} PU. Spell power and raw ether add nothing until you put them in: give spell slots above, or load ether in the Hold.</p></div></section>
      <section class="panel"><div class="panel-head"><h2>Work assignments</h2></div><div class="panel-body">
        <p class="help">${fmt(sim.workersAvailable(state))} powered workers available. Defenders stay on guard.</p>
        ${jobPanel()}</div></section></div>`;
  }

  // One crew member's own screen: what they can do for the ship today.
  function memberView() {
    const state = S.state;
    const id = E.has(state.sim.crew, S.sub) ? S.sub : '';
    if (!id) return crewView();
    const c = sim.casterStatus(state, id);
    const member = c.member; const name = member.name;
    const names = { home: 'Home', away: 'On mission', injured: 'Injured' };
    const until = member.backDay > state.day && member.status !== 'home' ? ` until day ${fmt(member.backDay)}` : '';
    const gear = member.gear || {};
    const chunks = state.rawChunks || 0;
    const free = sim.workersAvailable(state);
    const mine = state.log.filter((l) => l.who === name).slice(0, 5);
    const others = Object.keys(state.sim.crew).filter((k) => k !== id).map((k) => `<a href="${memberLink(k)}">${esc(state.sim.crew[k].name)}</a>`).join(' · ');
    const todo = c.home ? `
        <div class="power-row"><span>Load raw ether into the reserve<div class="req-note">${plural(chunks, 'chunk')} in the Hold · ${fmt(chunks * E.puPerChunk(CAT))} PU if loaded</div></span><a class="btn sm" href="#/hold">Open the Hold</a></div>
        <div class="power-row"><span>Give the worker drones a job<div class="req-note">${plural(free, 'powered worker')} with no job</div></span><a class="btn sm" href="#/crew">Open crew &amp; drones</a></div>
        <div class="power-row"><span>Make or learn something at the fabricator</span><a class="btn sm" href="#/fabricator">Open fabricator</a></div>
        <div class="power-row"><span>Go out on a mission<div class="req-note">Spell slots cannot be given while away.</div></span><a class="btn sm" href="#/missions">Open missions</a></div>`
      : `<p class="help">${esc(name)} is ${member.status === 'injured' ? 'injured' : 'away'}${until} and cannot help aboard today.</p>`;
    return `<div class="view-head"><div><div class="eyebrow">Crew member · Day ${fmt(state.day)}</div><h1>${esc(name)}</h1>
        <p class="lede">${esc(member.role)} · <span class="crew-status ${esc(member.status)}">${esc(names[member.status] || member.status)}${until}</span></p></div></div>
      <div class="training-grid">
      <section class="panel"><div class="panel-head"><h2>Spell power for the ship</h2>${c.caster ? `<span class="chip">${fmt(c.puLeft)} PU left today</span>` : ''}</div><div class="panel-body">
        ${c.caster ? `<p class="help">${ratioLine()}</p>` : ''}${slotControls(c)}</div></section>
      <section class="panel"><div class="panel-head"><h2>What ${esc(name)} can do today</h2></div><div class="panel-body">${todo}</div></section>
      <section class="panel"><div class="panel-head"><h2>Gear</h2></div><div class="panel-body">
        <div class="roster-gear">Attack ${fmt(gear.atk || 0)} · Defence ${fmt(gear.def || 0)} · Enhance ${fmt(gear.enh || 0)}</div>
        <p class="help">Better gear raises mission odds. It is made at the fabricator.</p></div></section>
      <section class="panel"><div class="panel-head"><h2>Logged by ${esc(name)}</h2></div><div class="panel-body">
        ${mine.length ? mine.map((l) => `<div class="power-row"><span>Day ${fmt(l.day)} · ${esc(l.text)}</span></div>`).join('') : '<p class="help">Nothing yet.</p>'}
        <p class="help">Other crew: ${others} · <a href="#/crew">Whole crew</a></p></div></section></div>`;
  }

  // Everything left undone today. Shown before the day advances so nothing is skipped by accident.
  function reminders() {
    const state = S.state;
    const list = [];
    const add = (text, note, route, label) => list.push({ text, note, route, label });
    const jobs = CAT.upgrades.map((u) => E.projectStatus(CAT, state, u.id)).filter((s) => ['building', 'ready', 'funding', 'open'].includes(s.state) && (s.u.hull === 'kex' || E.found(state)));
    const free = sim.workersAvailable(state);
    if (free > 0) add(`${plural(free, 'worker drone')} ${free === 1 ? 'has' : 'have'} no job`, jobs.length ? 'Assign them to a project.' : 'No project is open for them right now.', 'crew', 'Assign workers');
    const counts = { worker: 0, defender: 0 };
    for (const d of state.sim.drones) {
      counts[d.kind] += 1;
      if (!d.on) add(`${d.kind === 'worker' ? 'Worker' : 'Defender'} ${counts[d.kind]} is powered down`, 'It costs nothing and does nothing until it is powered up.', 'crew', 'Open drones');
    }
    for (const s of jobs.filter((j) => j.state === 'building')) {
      const need = sim.dronesNeeded(CAT, s.id); const has = state.sim.assign[s.id] || 0;
      if (has < need) add(`${s.u.name} will make no progress`, `${fmt(has)} of ${fmt(need)} workers assigned.`, 'crew', 'Assign workers');
      else if (!sim.workRate(CAT, state, s.id)) add(`${s.u.name} will make no progress`, 'Not enough power for its workers.', 'crew', 'Open power');
    }
    for (const s of jobs.filter((j) => j.state !== 'building')) {
      const need = sim.dronesNeeded(CAT, s.id); const has = state.sim.assign[s.id] || 0;
      const page = `${s.u.hull === 'kex' ? 'kex' : 'hangar'}/${s.id}`;
      if (s.state === 'ready') add(`${s.u.name} is supplied but not started`, `${fmt(has)} of ${fmt(need)} workers assigned. It starts by itself when it has them.`, 'crew', 'Assign workers');
      else if (has) add(`${s.u.name} has ${plural(has, 'worker')} waiting`, 'It is not fully supplied, so they are doing nothing.', page, 'Open checklist');
    }
    const power = E.power(CAT, state, 'kex');
    const room = Math.max(0, Math.floor(power.capacity - power.charge));
    for (const c of sim.casters(state)) {
      if (!c.home || !c.puLeft || !room) continue;
      const slots = c.left.map((n, i) => n ? `${fmt(n)} level ${i + 1}` : '').filter(Boolean).join(', ');
      add(`${c.member.name} has unused spell slots`, `${slots}. Up to ${fmt(Math.min(c.puLeft, room))} PU for the reserve.`, `member/${c.id}`, 'Give spell power');
    }
    const fab = state.sim.fab;
    if (fab && window.KexFabrication?.fabLimits) {
      const open = window.KexFabrication.fabLimits(CAT, state).slots - fab.queue.length;
      if (open > 0) add('The fabricator is idle', `${plural(open, 'free slot')}.`, 'fabricator', 'Open fabricator');
    } else if (fab && !fab.queue.length) add('The fabricator is idle', 'Nothing is being made or learned.', 'fabricator', 'Open fabricator');
    const home = Object.values(state.sim.crew).filter((m) => m.status === 'home');
    if (home.length) add(`${home.map((m) => m.name).join(', ')} ${home.length === 1 ? 'is' : 'are'} home`, 'Nobody home is out on a mission.', 'missions', 'Open missions');
    if (state.rawChunks > 0 && room > 0) add(`${plural(state.rawChunks, 'raw ether chunk')} in the Hold`, `${fmt(state.rawChunks * E.puPerChunk(CAT))} PU if loaded. The reserve has room for ${fmt(room)} PU.`, 'hold', 'Open the Hold');
    return list;
  }

  function nextDay() {
    const list = reminders();
    if (!list.length) { app.act('advanceDay'); return; }
    const power = E.power(CAT, S.state, 'kex');
    app.modal(`<section class="panel modal day-check" role="dialog" aria-modal="true" aria-label="Before the day ends">
      <div class="panel-head"><h2>Before day ${fmt(S.state.day)} ends</h2><button class="btn sm icon-only ghost" data-ui="close" aria-label="Stay on this day">${icon('x')}</button></div>
      <div class="panel-body"><p class="help">These could still help the ship today. Tonight the reserve goes from ${fmt(power.charge)} PU to ${fmt(Math.max(0, Math.min(power.capacity, Math.round((power.charge + power.net) * 100) / 100)))} PU.</p>
        <div class="day-check-list">${list.map((r) => `<div class="power-row"><span><b>${esc(r.text)}</b><div class="req-note">${esc(r.note)}</div></span>
          <button class="btn sm" data-ui="go" data-route="${esc(r.route)}">${esc(r.label)}</button></div>`).join('')}</div>
        <div class="form-row day-check-actions"><button class="btn" data-ui="close">Stay on day ${fmt(S.state.day)}</button>
          <button class="btn warn" data-ui="next-day-go">Next day anyway</button></div></div></section>`);
  }

  app.registerUI('next-day', nextDay);
  app.registerUI('next-day-go', () => { app.closeModal(); app.act('advanceDay'); });
  app.registerView('member', memberView);
  app.registerView('crew', crewView);
  app.registerNav('crew', 'Crew');
  document.addEventListener('change', (event) => {
    if (event.target.id !== 'training-job') return;
    selectedJob = event.target.value;
    app.render();
  });
  // Choosing a name in the top bar opens that crew member's screen; Party fund opens the whole crew.
  document.addEventListener('change', (event) => {
    if (event.target.dataset?.uiChange !== 'actor' || event.target.closest('.modal-back')) return;
    const id = memberId(event.target.value);
    const target = id ? memberLink(id) : '#/crew';
    if (location.hash === target) app.render(); else location.hash = target;
  });
  window.KexCrewUI = { assignmentPanel, reminders };
})();
