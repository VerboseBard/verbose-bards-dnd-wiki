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
    if (E.installed(st, 'k_captain_network')) return R.NETWORK_DRONE_CAP;
    return E.installed(st, 'k_hangar') ? R.HANGAR_DRONE_CAP : R.BASE_DRONE_CAP;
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
    // Owner ruling 2026-12-06: workers only go to a job whose resources are all in (supplied or already under way).
    return E.has(E.index(cat).up, id) && ['ready', 'building'].includes(E.projectStatus(cat, st, id).state);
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
    const rations = Number.isFinite(src.rations) ? Math.max(0, Math.min(1e8, Math.round(src.rations * 100) / 100)) : R.START_RATIONS;
    const slotsUsed = {};
    for (const id of Object.keys(roster)) {
      slotsUsed[id] = slotsOf(id).map((max, i) => int(src.slotsUsed?.[id]?.[i], max));
    }
    st.sim = { version: 1, crew, drones, assign: {}, rations, slotsUsed, reactorPrimed: src.reactorPrimed === true };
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
  // Owner ruling 2026-12-06: every crew member with spell slots can give them, one slot at a time.
  const slotsOf = (id) => R.CREW_SLOTS[id] || [];
  const slotPu = (level) => level * R.SLOT_PU_PER_LEVEL;
  const powerFromSlots = (slots) => slots.reduce((sum, count, i) => sum + count * slotPu(i + 1), 0);
  // One caster's spell slots today. left[i] = unused slots of level i + 1; puLeft = the most they can still give.
  function casterStatus(st, id) {
    const member = st.sim.crew[id];
    const slots = slotsOf(id);
    const used = st.sim.slotsUsed?.[id] || [];
    const home = member.status === 'home';
    const left = slots.map((max, i) => home ? Math.max(0, max - (used[i] || 0)) : 0);
    return { id, member, slots, left, puLeft: powerFromSlots(left), puFull: powerFromSlots(slots), home, caster: slots.some(n => n > 0) };
  }
  const casters = (st) => Object.keys(st.sim.crew).map(id => casterStatus(st, id)).filter(c => c.caster);
  function slotShortage(cat, st, id) {
    const u = E.has(E.index(cat).up, id) ? E.index(cat).up[id] : null;
    if (!u || !u.slots || ['installed', 'building'].includes(st.projects[id].status)) return '';
    const free = E.slotCapacity(cat, st, u.hull) - E.slotsUsed(cat, st, u.hull);
    return free < u.slots ? `${u.name} needs ${u.slots} free system slot${u.slots === 1 ? '' : 's'}. ${E.hullLabel(cat, st, u.hull)} has ${Math.max(0, free)}.` : '';
  }
  function beforeAction(cat, st, name, args) {
    if (['recycle','learn','feedItem'].includes(name) || (name === 'givePart' && args.route === 'fabricate')) refuse('Use the training fabricator.');
    if (name === 'channel') refuse('Choose a spell slot on the crew screen.');
    if (['buyItem','buyKits','buyRaw'].includes(name) || (name === 'givePart' && args.route === 'buy') || (name === 'giveKits' && args.buy)) refuse('Use a purchase mission to bring supplies aboard.');
    if (['finishNow','reveal','revealTier','adjust','setMarket','setCrew','setLabel','setQuest'].includes(name)) refuse('This action is unavailable in training.');
    if (name === 'refundProject' && args.id === 'k_hangar') refuse('The hangar materials are already cut to fit.');
    // Say so before anything is spent: a fitted system keeps its slot, so a job without room could never start.
    if (['payGold','giveKits','givePower','givePart'].includes(name) || (name === 'assignDrones' && args.n > 0)) {
      const short = slotShortage(cat, st, args.id);
      if (short) refuse(short);
    }
  }
  E.use({
    logKinds: ['drone','fab','mission','sandbox'],
    archiveLimit: () => R.ARCHIVE_LIMIT,
    normalize, power, beforeAction, workPerDay: workRate,
    startGate() { /* A funded project may wait for assigned workers. */ },
    // A job that is fully supplied and has its workers starts by itself, whichever of the two came last.
    afterAction(cat, result, name) {
      if (name === 'startWork') return result;
      if (name === 'refundProject') trimAssignments(cat, result.state);
      let out = result;
      for (const u of cat.upgrades) {
        const st = out.state;
        if ((st.sim.assign[u.id] || 0) < dronesNeeded(cat, u.id) || E.projectStatus(cat, st, u.id).state !== 'ready') continue;
        const started = E.actions.startWork(cat, st, { id: u.id, who: 'Kubix' });
        out = { ...started, log: out.log.concat(started.log) };
      }
      return out;
    },
    afterDay(cat, st) {
      trimAssignments(cat, st);
      // The cask paid into the plant is its first load. Later loads are the player's choice (loadCask).
      if (!st.sim.reactorPrimed && E.installed(st, 'k_reactor')) {
        st.sim.reactorPrimed = true;
        st.reactorFuel = E.REACTOR_CASK_PU;
      }
      for (const id of Object.keys(st.sim.slotsUsed)) st.sim.slotsUsed[id] = st.sim.slotsUsed[id].map(() => 0);
    },
    actions: {
      castSlot(cat, st, { member: id, level }, ctx) {
        if (!E.has(st.sim.crew, id)) refuse('Choose a crew member.');
        const c = casterStatus(st, id);
        const name = c.member.name;
        if (!c.caster) refuse(`${name} has no spell slots.`);
        if (!c.home) refuse(`${name} must be home to give spell power.`);
        if (!Number.isSafeInteger(level) || level < 1 || level > c.slots.length || !c.slots[level - 1]) refuse(`${name} has no spell slots of that level.`);
        if (!c.left[level - 1]) refuse(`${name} has no level ${level} slots left today.`);
        const pu = slotPu(level);
        const hull = st.hulls.kex;
        const room = Math.round((E.capacity(cat, st, 'kex') - hull.charge) * 100) / 100;
        if (pu > room) refuse(`The Kex reserve only has room for ${Math.max(0, room)} more PU.`);
        hull.charge = Math.round((hull.charge + pu) * 100) / 100;
        st.sim.slotsUsed[id][level - 1] += 1;
        ctx.log(`gave a level ${level} spell slot to the Kex reserve: +${pu} PU.`, 'power', name);
      },
      loadCask(cat, st, args, ctx) {
        if (!E.installed(st, 'k_reactor')) refuse('Commission the reactor first.');
        if (st.reactorFuel > 0) refuse('The loaded cask must burn out first.');
        const F = window.KexFabrication;
        if (F.count(cat, st, 'uranium_cask') < 1) refuse('No sealed fuel cask aboard.');
        F.spend(cat, st, 'uranium_cask', 1);
        st.sim.reactorPrimed = true;
        st.reactorFuel = E.REACTOR_CASK_PU;
        ctx.log(`A sealed cask is loaded: ${E.fmt(E.REACTOR_CASK_PU)} PU of fuel.`, 'power', 'Kubix');
      },
      setDrone(cat, st, { id, on }, ctx) {
        const d = st.sim.drones.find(unit => unit.id === id);
        if (!d || typeof on !== 'boolean') refuse('Choose a drone and its power setting.');
        if (d.on === on) refuse('That drone already has that power setting.');
        d.on = on;
        trimAssignments(cat, st);
        const nth = st.sim.drones.filter(unit => unit.kind === d.kind).indexOf(d) + 1;
        ctx.log(`${d.kind === 'worker' ? 'Worker' : 'Defender'} ${nth} powered ${on ? 'up' : 'down'}.`, 'drone');
      },
      assignDrones(cat, st, { id, n }, ctx) {
        if (!E.has(E.index(cat).up, id)) refuse('Select an available project.');
        if (!canAssign(cat, st, id)) {
          if (['open', 'funding'].includes(E.projectStatus(cat, st, id).state)) refuse('Resources not available for this job. Supply its checklist first.');
          refuse('Select an available project.');
        }
        const max = workersAvailable(st) + (st.sim.assign[id] || 0);
        if (!Number.isSafeInteger(n) || n < 0 || n > max) refuse(`Up to ${max} powered workers are available for this job.`);
        if (n) st.sim.assign[id] = n;
        else delete st.sim.assign[id];
        ctx.log(`${n} worker${n === 1 ? '' : 's'} assigned to ${E.index(cat).up[id].name}.`, 'drone');
      },
    },
  });
  configureCatalog(window.KEX_CATALOG);
  window.KexSim = { slotShortage, droneCap, workersAvailable, dronesNeeded, workRate, trimAssignments, casterStatus, casters, slotPu, slotsOf };
})();
