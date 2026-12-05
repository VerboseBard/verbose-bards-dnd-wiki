/* Training crew, power and project work. Only the training entry point loads this module. */
(function () {
  'use strict';
  const E = window.KexEngine;
  const R = window.KEX_TRAINING_RULES;
  const roster = {
    captain: ['Jose', 'Captain · monster fights'],
    sergeant: ['Jefferson Stone', 'Sergeant · planning'],
    rabbit: ['Alistair Hooley', 'The rabbit · long-range shots'],
    mage: ['Ship mage', 'Mage · spell power'],
  };
  const int = (v, max, fallback = 0) => Number.isSafeInteger(v) ? Math.max(0, Math.min(max, v)) : fallback;
  function refuse(message) { throw new E.ActionError(message); }
  function configureCatalog(cat) {
    const projects = E.index(cat).up;
    projects.k_hangar.days = R.HANGAR_DAYS;
    projects.k_hangar.benefit = `The hangar approach is half cleared. The materials are in place. Route ${projects.k_hangar.pu} PU and assign ${R.BIG_JOB_DRONES} worker drones for ${R.HANGAR_DAYS} work days to open it.`;
    projects.k_hangar.doneBenefit = 'The approach is cut through and the hangar bay is open.';
    projects.k_clean_forge.benefit = 'Choose a second fabrication slot or faster work at the fabricator.';
  }
  function droneCap(cat, st) {
    return E.installed(st, 'k_captain_network') ? R.NETWORK_DRONE_CAP : R.BASE_DRONE_CAP;
  }
  function initialDrones() {
    const units = [];
    for (const [kind, count] of [['worker', R.START_WORKERS], ['defender', R.START_DEFENDERS]]) {
      for (let i = 1; i <= count; i++) units.push({ id: kind + '-' + i, kind, on: true });
    }
    return units;
  }
  const poweredWorkers = (st) => st.sim.drones.filter(d => d.kind === 'worker' && d.on).length;
  function workersAvailable(st) {
    return poweredWorkers(st) - Object.values(st.sim.assign).reduce((sum, n) => sum + n, 0);
  }
  function dronesNeeded(cat, id) {
    return E.index(cat).up[id].days >= R.BIG_JOB_DAYS ? R.BIG_JOB_DRONES : R.SMALL_JOB_DRONES;
  }
  function workRate(cat, st, id) {
    const min = dronesNeeded(cat, id);
    const pw = E.power(cat, st, 'kex');
    const shortfall = Math.max(0, -pw.net - pw.charge);
    let funded = poweredWorkers(st);
    if (shortfall > 0 && R.DRONE_DAILY_PU > 0) {
      const on = st.sim.drones.filter(d => d.on).length;
      funded = Math.min(funded, Math.max(0, on - Math.ceil(shortfall / R.DRONE_DAILY_PU)));
    }
    for (const [project, assigned] of Object.entries(st.sim.assign)) {
      if (project === id) {
        const workers = Math.min(assigned, funded);
        return Math.min(min === R.SMALL_JOB_DRONES ? 1 : R.MAX_WORK_PER_DAY, Math.floor(workers / min));
      }
      if (st.projects[project]?.status === 'building') funded = Math.max(0, funded - assigned);
    }
    return 0;
  }
  function canAssign(cat, st, id) {
    return E.has(E.index(cat).up, id) && ['open', 'funding', 'ready', 'building'].includes(E.projectStatus(cat, st, id).state);
  }
  // Keep the oldest assignments first if powering down, repairing a save or completing a project.
  function trimAssignments(cat, st) {
    let remaining = poweredWorkers(st);
    for (const [id, requested] of Object.entries(st.sim.assign)) {
      const n = canAssign(cat, st, id) ? int(requested, remaining) : 0;
      if (n) st.sim.assign[id] = n;
      else delete st.sim.assign[id];
      remaining -= n;
    }
  }
  function normalize(cat, st, raw) {
    const src = raw.sim || {};
    const crew = {};
    for (const [id, [name, role]] of Object.entries(roster)) {
      const person = src.crew?.[id] || {};
      const gear = {};
      for (const k of ['atk', 'def', 'enh']) gear[k] = int(person.gear?.[k], R.GEAR_LEVEL_RARITY.length);
      crew[id] = { name, role, gear, status: ['away','injured'].includes(person.status) ? person.status : 'home', backDay: int(person.backDay, 1e9) };
    }
    const used = new Set();
    const drones = [];
    for (const d of Array.isArray(src.drones) ? src.drones : initialDrones()) {
      if (drones.length >= droneCap(cat, st)) break;
      if (!d || !['worker','defender'].includes(d.kind) || typeof d.id !== 'string' || !/^[a-zA-Z0-9_-]{1,40}$/.test(d.id) || used.has(d.id)) continue;
      used.add(d.id);
      drones.push({ id: d.id, kind: d.kind, on: d.on !== false });
    }
    const rations = Number.isFinite(src.rations) ? Math.max(0, Math.min(1e8, Math.floor(src.rations * 2) / 2)) : R.START_RATIONS;
    st.sim = { version: 1, crew, drones, assign: {}, rations };
    for (const [id, n] of Object.entries(src.assign || {})) if (E.has(E.index(cat).up, id)) st.sim.assign[id] = n;
    trimAssignments(cat, st);
    st.crew = ['Party fund', ...Object.values(crew).map(member => member.name)];
  }
  function power(cat, st, hull, generation, draw) {
    if (hull !== 'kex') return;
    const cost = st.sim.drones.filter(d => d.on).length * R.DRONE_DAILY_PU;
    draw.parts.push({ label: 'Powered drones', pu: cost });
    draw.total += cost;
    // Owner ruling 2026-12-05: spell power is never automatic. The mage adds power only when the player
    // chooses to channel it that day, because those spell slots may be needed elsewhere.
  }
  // How much the ship mage can still channel today: nothing while away or injured.
  function mageChannelLeft(st) {
    const mage = st.sim.crew.mage;
    if (mage.status !== 'home') return 0;
    const used = st.channeled?.['c:' + mage.name.toLowerCase()] || 0;
    return Math.max(0, Math.min(R.MAGE_HOME_PU, E.CHANNEL_CAP) - used);
  }
  function beforeAction(cat, st, name, args) {
    if (['recycle','learn','feedItem'].includes(name) || (name === 'givePart' && args.route === 'fabricate')) refuse('Use the training fabricator.');
    if (name === 'channel') {
      const mage = st.sim.crew.mage;
      if (args.caster !== mage.name) refuse('Only the ship mage can channel spell power.');
      if (mage.status !== 'home') refuse(`${mage.name} must be home to channel spell power.`);
      const left = mageChannelLeft(st);
      if (!left) refuse(`${mage.name} has no spell power left to channel today.`);
      if (args.levels > left) refuse(`${mage.name} can channel only ${left} more PU today.`);
    }
    if (['buyItem','buyKits','buyRaw'].includes(name) || (name === 'givePart' && args.route === 'buy') || (name === 'giveKits' && args.buy)) refuse('Use a purchase mission to bring supplies aboard.');
    if (['finishNow','refundProject','reveal','revealTier','adjust','setMarket','setCrew','setLabel','setQuest'].includes(name)) refuse('This action is unavailable in training.');
  }
  E.use({
    logKinds: ['drone','fab','mission','sandbox'],
    archiveLimit: () => R.ARCHIVE_LIMIT,
    normalize, power, beforeAction, workPerDay: workRate,
    startGate() { /* A funded project may wait for assigned workers. */ },
    afterDay(cat, st) { trimAssignments(cat, st); },
    actions: {
      setDrone(cat, st, { id, on }, ctx) {
        const d = st.sim.drones.find(unit => unit.id === id);
        if (!d || typeof on !== 'boolean') refuse('Choose a drone and its power setting.');
        if (d.on === on) refuse('That drone already has that power setting.');
        d.on = on;
        trimAssignments(cat, st);
        ctx.log(`${id} powered ${on ? 'up' : 'down'}.`, 'drone');
      },
      assignDrones(cat, st, { id, n }, ctx) {
        if (!canAssign(cat, st, id)) refuse('Select an available project.');
        const max = workersAvailable(st) + (st.sim.assign[id] || 0);
        if (!Number.isSafeInteger(n) || n < 0 || n > max) refuse(`Up to ${max} powered workers are available for this job.`);
        if (n) st.sim.assign[id] = n;
        else delete st.sim.assign[id];
        ctx.log(`${n} workers assigned to ${E.index(cat).up[id].name}.`, 'drone');
      },
    },
  });
  configureCatalog(window.KEX_CATALOG);
  window.KexSim = { droneCap, workersAvailable, dronesNeeded, workRate, trimAssignments, mageChannelLeft };
})();
