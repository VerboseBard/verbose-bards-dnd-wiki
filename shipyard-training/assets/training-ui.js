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
    let text = `Needs ${fmt(needed)} powered worker${needed === 1 ? '' : 's'}`;
    if (progress) text = `${fmt(progress)} work day${progress === 1 ? '' : 's'} per day`;
    else if (assigned >= needed) text = 'Work paused. Add power to the Kex reserve.';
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

  function crewCard(member) {
    const names = { home: 'Home', away: 'On mission', injured: 'Injured' };
    const label = names[member.status] || member.status;
    const until = member.backDay > S.state.day && member.status !== 'home' ? ` · day ${fmt(member.backDay)}` : '';
    const gear = member.gear || {};
    return `<article class="roster-card"><div class="roster-heading"><h3>${esc(member.name)}</h3><span class="crew-status ${esc(member.status)}">${esc(label)}${until}</span></div>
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
    const mage = roster.mage;
    const left = sim.mageChannelLeft(state);
    const room = Math.max(0, Math.floor(power.capacity - power.charge));
    const give = Math.min(left, room);
    const mageLine = mage.status !== 'home'
      ? `${esc(mage.name)} is ${mage.status === 'injured' ? 'injured' : 'away'} and cannot channel spell power.`
      : `${esc(mage.name)} is home and can channel up to ${fmt(rules.MAGE_HOME_PU)} PU of spell slots a day into the reserve. Nothing is added unless you choose it. ${fmt(left)} PU left today.`;
    const mageControl = mage.status === 'home' && left > 0
      ? `<div class="form-row channel-row"><label class="field-label" for="q-channel">PU</label><input id="q-channel" type="number" min="1" max="${fmt(left)}" value="${fmt(Math.max(1, give))}">
          <button class="btn primary" data-act="channel" data-args="${attr({ hull: 'kex', caster: mage.name })}" data-from="#q-channel" data-field="levels" ${give ? '' : 'disabled'}>Channel into the Kex reserve</button></div>${give ? '' : '<p class="help">The reserve is full.</p>'}`
      : '';
    return `<div class="view-head"><div><div class="eyebrow">Refit crew · Day ${fmt(state.day)}</div><h1>Crew <span class="accent">&amp; drones</span></h1></div></div>
      <div class="training-grid">
      <section class="panel crew-roster"><div class="panel-head"><h2>Crew roster</h2></div><div class="panel-body">
        <div class="roster-list">${Object.values(roster).map(crewCard).join('')}</div><p class="help">${mageLine}</p>${mageControl}</div></section>
      <section class="panel"><div class="panel-head"><h2>Drones</h2><span class="chip">${fmt(upkeep)} PU/day</span></div><div class="panel-body">
        ${droneRows(drones)}<p class="help">${fmt(drones.length)} of ${fmt(sim.droneCap(CAT, state))} drone berths occupied.</p></div></section>
      <section class="panel"><div class="panel-head"><h2>Power each day</h2><span class="chip">${power.net >= 0 ? '+' : '−'}${fmt(Math.abs(power.net))} PU/day</span></div><div class="panel-body">
        ${power.draw.parts.filter((p) => p.pu).map((p) => `<div class="power-row"><span>${esc(p.label)}</span><b>−${fmt(p.pu)} PU</b></div>`).join('')}
        ${power.generation.parts.filter((p) => p.pu).map((p) => `<div class="power-row"><span>${esc(p.label)}</span><b>+${fmt(p.pu)} PU</b></div>`).join('')}
        <p class="help">The reserve holds ${fmt(power.charge)} of ${fmt(power.capacity)} PU. Spell power and raw ether add nothing until you put them in: channel above, or load ether in the Hold.</p></div></section>
      <section class="panel"><div class="panel-head"><h2>Work assignments</h2></div><div class="panel-body">
        <p class="help">${fmt(sim.workersAvailable(state))} powered workers available. Defenders stay on guard.</p>
        ${jobPanel()}</div></section></div>`;
  }

  app.registerView('crew', crewView);
  app.registerNav('crew', 'Crew');
  document.addEventListener('change', (event) => {
    if (event.target.id !== 'training-job') return;
    selectedJob = event.target.value;
    app.render();
  });
  window.KexCrewUI = { assignmentPanel };
})();
