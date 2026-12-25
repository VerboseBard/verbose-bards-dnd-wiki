/* Power shutdown, discovery and attack. Rules only; the screens are in threat-ui.js.
   Owner ruling 2026-12-23: the cloak is the first thing to go when power runs out. While the ship can be seen, the
   chance of being found climbs every night. Salvagers come first; if word gets out a large force tries to seize the
   Kex; if that fails the military comes. Losing the ship or the crew ends the game.
   Every number is in KEX_TRAINING_RULES.THREAT and is a default, not a ruling. */
(function () {
  'use strict';
  const E = window.KexEngine;
  const R = window.KEX_TRAINING_RULES;
  const T = R.THREAT;
  const CLOAKS = ['k_fog_cloak', 'k_full_cloak'];
  const STAGES = ['quiet', 'salvagers', 'force', 'military'];
  const ENDS = {
    seized: 'The boarders hold the bridge. Kubix goes quiet, and the Kex belongs to someone else.',
    destroyed: 'The guns do not stop. The Kex breaks where it lies.',
    crew: 'The ship still stands, but nobody is left aboard to answer Kubix.',
  };
  const refuse = (message) => { throw new E.ActionError(message); };
  const round = (n) => Math.round(n * 100) / 100;
  const int = (v, lo, hi, fallback) => Number.isSafeInteger(v) ? Math.max(lo, Math.min(hi, v)) : fallback;
  function roller(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let x = Math.imul(a ^ a >>> 15, a | 1); x ^= x + Math.imul(x ^ x >>> 7, x | 61);
      return ((x ^ x >>> 14) >>> 0) / 4294967296;
    };
  }

  // ---- systems that can be switched off
  const isOff = (st, id) => !!st.sim?.off?.[id];
  const switchable = (cat, st) => cat.upgrades.filter((u) => u.hull === 'kex' && u.dailyPu > 0 && E.installed(st, u.id));
  const running = (cat, st, id) => E.installed(st, id) && !isOff(st, id) && st.hulls.kex.mode !== 'cold';
  // The full cloak extends the refuge cloak, so nothing hides the ship without the first one.
  const concealed = (cat, st) => running(cat, st, 'k_fog_cloak');
  // PU missing tonight if nothing changes; 0 when the reserve covers it.
  function shortfall(cat, st) {
    const p = E.power(cat, st, 'kex');
    return Math.max(0, round(-(p.charge + p.net)));
  }
  // The order systems fail in: hiding first, then the rest, dearest first.
  function shutdownOrder(cat, st) {
    const rank = (u) => CLOAKS.includes(u.id) ? CLOAKS.indexOf(u.id) : 10;
    return switchable(cat, st).filter((u) => !isOff(st, u.id)).sort((a, b) => rank(a) - rank(b) || b.dailyPu - a.dailyPu);
  }

  // What switching a system off does. Systems with no line here change nothing else in this practice ship.
  const OFF_NOTE = { k_fog_cloak: 'We can be seen without it. Its regulators still feed me.', k_shield: 'Weaker in a fight.', k_pattern_archive: 'No new patterns can be learned.' };
  const offNote = (id) => OFF_NOTE[id] || 'Nothing else changes.';
  // True while the night being settled could not be paid for. A night that lands exactly on zero was paid.
  let unpaid = false;

  function blank(day) {
    return { on: true, since: day, risk: 0, stage: 'quiet', due: 0, waiting: false, talked: false, penalty: 0, allies: 0, hadCloak: false, rng: 1, result: '', over: null, met: 0 };
  }
  function normalize(cat, st, raw) {
    const src = raw.sim?.threat || {};
    const t = blank(st.day);
    if (raw.sim?.threat) {
      t.on = src.on !== false; t.since = int(src.since, 1, 1e9, st.day); t.stage = STAGES.includes(src.stage) ? src.stage : 'quiet';
      t.risk = Number.isFinite(src.risk) ? Math.max(0, Math.min(T.RISK_CAP, src.risk)) : 0;
      t.due = int(src.due, 0, 1e9, 0); t.waiting = src.waiting === true && t.stage !== 'quiet'; t.talked = src.talked === true;
      t.penalty = int(src.penalty, 0, 50, 0); t.allies = int(src.allies, 0, 1e9, 0); t.hadCloak = src.hadCloak === true;
      t.rng = int(src.rng, 0, 4294967295, 1); t.met = int(src.met, 0, 1e6, 0);
      t.result = typeof src.result === 'string' ? src.result.slice(0, 600) : '';
      if (src.over && E.has(ENDS, src.over.kind)) t.over = { kind: src.over.kind, day: int(src.over.day, 1, 1e9, st.day) };
    }
    st.sim.threat = t;
    st.sim.off = {};
    for (const u of switchable(cat, st)) if (raw.sim?.off?.[u.id] === true) st.sim.off[u.id] = true;
  }
  function power(cat, st, hull, g, d) {
    if (hull !== 'kex' || !st.sim?.off || st.hulls.kex.mode === 'cold') return;
    for (const u of cat.upgrades) {
      if (!st.sim.off[u.id] || !u.dailyPu) continue;
      const at = d.parts.findIndex((p) => p.label === u.name);
      if (at >= 0) { d.total = round(d.total - d.parts[at].pu); d.parts.splice(at, 1); }
    }
  }

  // ---- odds: who is aboard and what is powered
  const home = (st) => Object.entries(st.sim.crew).filter(([, c]) => c.status === 'home').map(([id]) => id);
  function odds(cat, st, choice) {
    const t = st.sim.threat; const stage = t.stage === 'quiet' ? 'salvagers' : t.stage; const crew = home(st); const parts = [];
    const add = (label, n) => { if (n) parts.push({ label, n }); };
    const names = st.sim.crew;
    if (choice === 'talk') {
      add('Starting chance', T.TALK_BASE[stage]);
      for (const id of crew) add(names[id].name, T.TALK_CREW[id] || 0);
    } else {
      add('Starting chance', T.FIGHT_BASE[stage]);
      for (const id of crew) add(names[id].name, T.FIGHT_CREW[id] || 0);
      const gear = crew.reduce((n, id) => n + (names[id].gear.atk || 0) + (names[id].gear.def || 0), 0);
      add('Crew gear', Math.min(T.GEAR_CAP, gear * T.GEAR_EACH));
      const guards = st.sim.drones.filter((d) => d.kind === 'defender' && d.on).length;
      add(guards === 1 ? '1 defender drone' : guards + ' defender drones', guards * T.DEFENDER_EACH);
      if (running(cat, st, 'k_shield')) add('Hull shield', T.SHIELD);
      if (E.installed(st, 'k_armory_rebuild')) add('Armory', T.ARMORY);
      if (stage !== 'salvagers' && concealed(cat, st)) add('Cloak running', T.CLOAKED);
      if (t.allies) add('Allied salvagers', T.ALLIES);
      add('Talks broke down', -t.penalty);
    }
    const sum = parts.reduce((n, p) => n + p.n, 0);
    return { odds: Math.max(T.BOUNDS[0], Math.min(T.BOUNDS[1], sum)), parts, possible: choice !== 'talk' || (crew.length > 0 && !t.talked) };
  }
  // How fast the nightly chance moves, and what tonight's chance would be.
  // night = the day number the roll is made on: ending day 10 rolls on day 11.
  function outlook(cat, st, night = st.day) {
    const t = st.sim.threat; const hidden = concealed(cat, st); const grace = !t.hadCloak && !hidden ? Math.max(0, t.since + T.GRACE_DAYS - night) : 0;
    const step = hidden ? -T.RISK_FALL : grace ? 0 : (t.hadCloak ? T.RISK_CLOAK_DOWN : T.RISK_NO_CLOAK) * (t.allies ? 0.5 : 1);
    return { hidden, grace, step, tonight: Math.max(0, Math.min(T.RISK_CAP, round(t.risk + step))) };
  }

  function arrive(st, stage) { const t = st.sim.threat; Object.assign(t, { stage, waiting: true, talked: false, penalty: 0, due: 0, met: t.met + 1 }); }
  function warn(st, stage, days) { Object.assign(st.sim.threat, { stage, due: st.day + days, waiting: false, talked: false, penalty: 0 }); }
  function calm(st, risk = 0) { Object.assign(st.sim.threat, { stage: 'quiet', due: 0, waiting: false, talked: false, penalty: 0, risk }); }
  const ARRIVAL = {
    salvagers: 'Salvagers have found the Kex. They are at the hull and want aboard.',
    force: 'A large armed force has surrounded the Kex. They mean to seize it.',
    military: 'The military has arrived in strength. They will not leave the Kex in your hands.',
  };

  function afterDay(cat, st, args, ctx) {
    const t = st.sim.threat; if (t.over) return;
    const say = (text) => ctx.log(text, 'threat', 'Kubix');
    // An empty reserve cannot carry everything: systems drop in order until what is left can be paid for.
    if (unpaid && st.hulls.kex.mode !== 'cold' && E.power(cat, st, 'kex').net < 0) {
      const lost = [];
      // The cloaks go together: the full cloak only extends the first one and hides nothing alone.
      for (const u of shutdownOrder(cat, st)) { if (E.power(cat, st, 'kex').net >= 0 && !(CLOAKS.includes(u.id) && lost.length)) break; st.sim.off[u.id] = true; lost.push(u.name); }
      if (lost.length) say(`The reserve is empty. I had to shut down: ${lost.join(', ')}.${lost.some((n) => CLOAKS.some((id) => E.index(cat).up[id].name === n)) ? ' We can be seen.' : ''}`);
    }
    const hidden = concealed(cat, st);
    if (!t.on) return;
    const rng = roller(((Number.isFinite(args?.seed) ? args.seed : t.rng) ^ Math.imul(st.day, 0x9E3779B1)) >>> 0);
    if (t.allies && (st.day - t.allies) % 7 === 0) { st.kits += T.ALLY_KITS; say(`The salvagers who work with us brought ${T.ALLY_KITS} fabrication kits.`); }
    if (t.stage !== 'quiet') {
      if (!t.waiting && st.day >= t.due) { arrive(st, t.stage); t.rng = Math.floor(rng() * 4294967296); say(ARRIVAL[t.stage]); }
      if (hidden) t.hadCloak = true;
      return;
    }
    t.risk = outlook(cat, st).tonight;
    if (hidden) t.hadCloak = true;
    const roll = rng() * 100;
    if (!hidden && t.risk > 0 && roll < t.risk) { arrive(st, 'salvagers'); t.rng = Math.floor(rng() * 4294967296); say(ARRIVAL.salvagers); }
  }

  function injure(st, rng, days) {
    const crew = home(st); if (!crew.length) return '';
    const c = st.sim.crew[crew[Math.floor(rng() * crew.length)]]; c.status = 'injured'; c.backDay = st.day + days;
    return ` ${c.name} is injured until day ${c.backDay}.`;
  }
  // retry: how often this answer was taken back after a loss. It deals a new roll; talking and fighting never share one.
  function resolve(cat, st, { choice, retry }, ctx) {
    const t = st.sim.threat;
    if (!t.waiting) refuse('Nobody is at the hull.');
    if (!['fight', 'talk'].includes(choice)) refuse('Fight or negotiate.');
    const o = odds(cat, st, choice);
    if (!o.possible) refuse(t.talked ? 'They are done talking.' : 'Nobody is aboard to negotiate.');
    const rng = roller((t.rng ^ (choice === 'talk' ? 0x5BD1E995 : 0) ^ Math.imul(int(retry, 0, 1e6, 0), 0x9E3779B1)) >>> 0); const roll = 1 + Math.floor(rng() * 100); t.rng = Math.floor(rng() * 4294967296);
    const good = roll <= o.odds; const great = roll <= o.odds - T.GREAT_MARGIN; const stage = t.stage; let text = '';
    const end = (kind) => { t.over = { kind, day: st.day }; t.waiting = false; text += ' ' + ENDS[kind]; };
    if (stage === 'salvagers' && choice === 'fight') {
      if (great) { st.kits += T.LOOT_KITS[0]; calm(st); text = `None of them got away, so nobody else knows. You took ${T.LOOT_KITS[0]} kits from their gear.`; }
      else if (good) { warn(st, 'force', T.FORCE_DAYS[1]); text = `You drove them off, but some escaped. They will tell the story. Expect a large force in about ${T.FORCE_DAYS[1]} days.`; }
      else {
        const kits = Math.floor(st.kits * T.LOSS_SHARE); const raw = Math.floor(st.rawChunks * T.LOSS_SHARE); st.kits -= kits; st.rawChunks -= raw;
        const hurt = injure(st, rng, 2 + Math.floor(rng() * 3)); warn(st, 'force', T.FORCE_DAYS[0]);
        const took = [kits && `${kits} kit${kits === 1 ? '' : 's'}`, raw && `${raw} raw chunk${raw === 1 ? '' : 's'}`].filter(Boolean).join(' and ');
        text = `They got aboard and ${took ? `took ${took}` : 'found nothing worth taking'}.${hurt} Word is out. Expect a large force in about ${T.FORCE_DAYS[0]} days.`;
      }
    } else if (stage === 'salvagers') {
      if (great) { t.allies = t.allies || st.day; calm(st); text = `A real bargain. They will keep quiet and work with you, bringing ${T.ALLY_KITS} kits a week and standing with you in a fight.`; }
      else if (good) { warn(st, 'force', T.FORCE_DAYS[2]); text = `They leave in peace, but it was no friendship. The story will spread. Expect a large force in about ${T.FORCE_DAYS[2]} days.`; }
      else { warn(st, 'force', T.FORCE_DAYS[0]); text = `The talks go badly. They leave angry and will sell the story. Expect a large force in about ${T.FORCE_DAYS[0]} days.`; }
    } else if (choice === 'talk') {
      if (good && stage === 'force') { const paid = round(st.treasury * T.TRIBUTE_SHARE); st.treasury = round(st.treasury - paid); calm(st, T.RISK_AFTER_TRIBUTE); text = `They take ${E.fmt(paid)} gp to go away. They still know where you are.`; }
      else if (good) { calm(st); text = 'You reach terms. The military withdraws and calls the Kex a private vessel.'; }
      else { t.talked = true; t.penalty = T.TALK_FAILED; text = 'They will not hear it. You have to fight, and they are ready for you.'; }
    } else if (good) {
      if (stage === 'force') { st.kits += T.LOOT_KITS[1]; warn(st, 'military', T.MILITARY_DAYS); text = `You held the Kex and took ${T.LOOT_KITS[1]} kits. A battle that size gets noticed. Expect the military in about ${T.MILITARY_DAYS} days.`; }
      else { calm(st); text = 'Against all sense, you held. The military pulls back and leaves the Kex alone for now.'; }
    } else { text = 'The line breaks.'; const away = Object.values(st.sim.crew).some((c) => c.status === 'away'); end(stage === 'force' ? 'seized' : away || rng() < 0.5 ? 'destroyed' : 'crew'); }
    const label = { salvagers: 'Salvagers', force: 'The large force', military: 'The military' }[stage];
    t.result = `${label} · ${choice === 'fight' ? 'you fought' : 'you negotiated'} (rolled ${roll}, needed ${o.odds} or less). ${text}`;
    ctx.log(t.result, 'threat', 'Kubix');
  }

  E.use({
    logKinds: ['threat'],
    normalize, power, afterDay,
    beforeAction(cat, st, name, args) {
      const t = st.sim?.threat; if (!t) return;
      if (name === 'advanceDay') unpaid = shortfall(cat, st) > 0;
      if (t.over && !['dismissThreat', 'dismissMissionReport'].includes(name)) refuse('The Kex is lost. Undo the last move or start again.');
      if (t.waiting && ['advanceDay', 'sendMission', 'sandboxSkip'].includes(name)) refuse('They are at the hull. Answer them first.');
      if (name === 'fabStart' && args.kind === 'learn' && isOff(st, 'k_pattern_archive')) refuse('The pattern archive is switched off.');
    },
    actions: {
      setSystem(cat, st, { id, on }, ctx) {
        const u = switchable(cat, st).find((x) => x.id === id);
        if (!u || typeof on !== 'boolean') refuse('Choose a system and switch it on or off.');
        if (on !== isOff(st, id)) refuse(`${u.name} is already ${on ? 'on' : 'off'}.`);
        if (on) delete st.sim.off[id]; else st.sim.off[id] = true;
        if (on && st.hulls.kex.charge <= 0 && E.power(cat, st, 'kex').net < 0) refuse('The reserve is empty. Add power first.');
        ctx.log(`${u.name} switched ${on ? 'on' : 'off'}.`, 'power');
      },
      resolveThreat: resolve,
      dismissThreat(cat, st) { st.sim.threat.result = ''; },
      setThreats(cat, st, { on }, ctx) {
        if (typeof on !== 'boolean') refuse('Choose on or off.');
        const old = st.sim.threat; st.sim.threat = { ...blank(st.day), on, hadCloak: old.hadCloak, allies: old.allies };
        ctx.log(`Discovery and attacks turned ${on ? 'on' : 'off'} for this practice ship.`, 'sandbox');
      },
    },
  });
  window.KexThreat = { concealed, shortfall, shutdownOrder, switchable, isOff, odds, outlook, offNote, unpaid: () => unpaid, ENDS, ARRIVAL };
})();
