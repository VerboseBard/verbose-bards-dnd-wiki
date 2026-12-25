/* Single-player expedition rules. The action inputs contain the roll seed so a saved day plan can replay. */
(function () {
  'use strict';
  const E = window.KexEngine;
  const R = window.KEX_TRAINING_RULES;
  const piece = R.MISSING_PIECE;
  const rows = window.KEX_MISSIONS.missions.map((m) => {
    if (m.piece === 'locate') {
      return {
        ...m,
        news: 'The ' + piece.label + ' has been located. The recovery expedition is available.',
      };
    }
    if (m.piece === 'recover') {
      return {
        ...m,
        area: 'The site marked by the search party.',
        rewards: { [piece.item]: 1 },
        reveal: [piece.project],
        quest: [piece.project],
        news: 'The ' + piece.label + ' has been recovered. Installation costs await a ruling.',
      };
    }
    return m;
  });
  const index = new Map(rows.map((m) => [m.id, m]));
  const extreme = new Set(window.KEX_MISSIONS.extremeOnly);
  extreme.add(piece.item);
  const roles = ['captain', 'sergeant', 'rabbit', 'mage'];
  const towns = { Sin: 'sin_exchange', Unity: 'unity_broker', 'Fort Victory': 'fort_victory' };
  const rarityNames = ['common', 'uncommon', 'rare', 'very rare', 'legendary'];
  const exempt = new Set(R.ATTENTION_EXEMPT);
  const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  const fail = (text) => {
    throw new E.ActionError(text);
  };
  const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
  const num = (n, max = 1e9) => Number.isFinite(n) ? clamp(n, 0, max) : 0;
  const int = (n, max) => Math.floor(num(n, max));
  const round = (n) => Math.round(n * 100) / 100;
  const fab = () => window.KexFabrication;
  const findItem = (cat, key) => typeof key === 'string' && fab() ? fab().item(cat, key) : null;
  const isTownJob = (m) => m.purchase || ['T19', 'T22'].includes(m.id);
  const namedBar = (key) => key.startsWith('stock:bars:') ? key.slice(11) : '';
  const minBarTier = {
    standard: 'common',
    uncommon: 'uncommon',
    rare: 'rare',
    epic: 'legendary',
    legendary: 'legendary',
  };
  function barTier(cat, key) {
    return minBarTier[cat.materials.find((m) => m.id === key)?.tier] || '';
  }
  const allCrew = (crew) =>
    Array.isArray(crew) && crew.length >= R.MIN_MISSION_CREW && crew.length <= roles.length &&
    new Set(crew).size === crew.length && crew.every((c) => roles.includes(c));
  const flightDraw = () => R.SHUTTLE_FLIGHT_PU_PER_DAY;
  const usesTyndr = (t) => t.shuttle || t.approach === 'wagon';
  const route = (id, key) => '#/mission/' + encodeURIComponent(id + (key ? '~' + key : ''));
  function title(m, p = {}) {
    const fields = {
      type: p.type || 'item',
      rarity: p.rarity || 'requested',
      town: p.town || 'town',
      material: p.material?.replace(/_/g, ' ') || 'metal',
      creature: 'beast',
      reagent: 'reagent',
      craft: 'workshop',
      site: 'ruin',
    };
    return m.name.replace(/\{([a-z]+)\}/g, (_, k) => fields[k] || k);
  }
  function homeFraction(st, id) {
    const p = st.sim.crew[id];
    if (p.status === 'home') return 1;
    const flight = st.sim.missions?.active.find((t) => t.crew.includes(id));
    return flight ? Math.max(0, 1 - flight.left) : 0;
  }
  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let x = Math.imul(a ^ a >>> 15, a | 1);
      x = (x + Math.imul(x ^ x >>> 7, x | 61)) ^ x;
      return ((x ^ x >>> 14) >>> 0) / 4294967296;
    };
  }
  function counted(obj) {
    const out = {};
    for (const [k, v] of Object.entries(obj && typeof obj === 'object' ? obj : {})) {
      if (
        /^[A-Za-z0-9][a-zA-Z0-9:._ -]{0,119}$/.test(k) && !['constructor', 'prototype'].includes(k) &&
        int(v) > 0
      ) out[k] = int(v);
    }
    return out;
  }
  function normalize(cat, st, raw) {
    const src = raw.sim?.missions || {};
    const ledger = {
      active: [],
      done: counted(src.done),
      ready: counted(src.ready),
      stockWindows: {},
      buffs: {},
      reports: [],
      attention: int(src.attention, R.ATTENTION_MISSIONS),
      rng: int(src.rng, 0xffffffff),
      serial: int(src.serial),
      regulators: int(src.regulators),
    };
    for (const k of ['depot', 'second-depot']) {
      const v = src.stockWindows?.[k];
      if (v && int(v.until) > st.day) {
        ledger.stockWindows[k] = { until: int(v.until), used: int(v.used, R.DEPOT_LOT) };
      }
    }
    for (const [k, v] of Object.entries(src.buffs || {})) {
      if (/^(dealer|discount):[A-Za-z ]{1,24}$/.test(k) && v && int(v.until) > st.day) {
        ledger.buffs[k] = { until: int(v.until), bonus: int(v.bonus, 95) };
      }
    }
    for (const r of Array.isArray(src.reports) ? src.reports.slice(-100) : []) {
      if (r && index.has(r.id) && typeof r.text === 'string') {
        ledger.reports.push({
          id: r.id,
          text: r.text.slice(0, 2000),
          result: ['success', 'near miss', 'failure'].includes(r.result) ? r.result : 'failure',
          sequence: int(r.sequence),
        });
      }
    }
    const busy = new Set();
    let shuttleBusy = false;
    for (const t of Array.isArray(src.active) ? src.active : []) {
      if (
        !t || !index.has(t.id) || !allCrew(t.crew) || t.crew.some((k) => busy.has(k)) || !(num(t.left) > 0) ||
        (usesTyndr(t) && shuttleBusy)
      ) continue;
      const m = index.get(t.id);
      const rarity = m.tiers && own(m.tiers, t.rarity) ? t.rarity : '';
      const target = typeof t.target === 'string' && /^[a-z0-9:_-]{1,160}$/i.test(t.target) ? t.target : '';
      if (
        (m.tiers && !rarity) || (target && !canTarget(cat, st, t.id, target)) ||
        (['T04', 'T10'].includes(m.id) && !target)
      ) continue;
      const targetItem = target && !target.startsWith('stock:') ? targets(cat, target) : null;
      if (targetItem && !targetItem.variable && m.tiers && targetItem.rarity !== rarity) continue;
      const metal = t.material || namedBar(target);
      if (
        m.tiers && metal &&
        (barTier(cat, metal) !== rarity || extreme.has('stock:bars:' + metal) ||
          !m.yields[rarity]?.['stock:bars'])
      ) continue;
      const saved = {
        id: m.id,
        target,
        rarity,
        type: m.types?.includes(t.type) ? t.type : (m.types?.[0] || ''),
        town: own(towns, t.town) ? t.town : 'Sin',
        crew: t.crew.slice(),
        shuttle: t.shuttle === true,
        material: cat.materials.some((x) => x.id === t.material) ? t.material : '',
        left: num(t.left, 100),
        days: num(t.days, 100),
        odds: clamp(int(t.odds, 100), ...R.ODDS_BOUNDS),
        price: num(t.price),
        goods: num(t.goods),
        sequence: int(t.sequence),
      };
      if (m.approaches && own(m.approaches, t.approach)) {
        saved.approach = t.approach;
        saved.wagonFeeGp = saved.approach === 'wagon' ? num(t.wagonFeeGp) : 0;
      }
      // A flightRoute marks an expedition whose flight was already paid at launch.
      // Older saves continue settling their recorded flight time and daily draw.
      if (saved.shuttle && ['known', 'survey', 'offline'].includes(t.flightRoute)) saved.flightRoute = t.flightRoute;
      if (Number.isFinite(t.travelHours)) saved.travelHours = num(t.travelHours);
      if (Number.isFinite(t.siteDays)) saved.siteDays = num(t.siteDays);
      ledger.active.push(saved);
      for (const k of saved.crew) busy.add(k);
      if (usesTyndr(saved)) shuttleBusy = true;
    }
    for (const [id, c] of Object.entries(st.sim.crew)) {
      if (busy.has(id)) {
        c.status = 'away';
        c.backDay = st.day + Math.ceil(ledger.active.find((t) => t.crew.includes(id)).left);
      } else if (c.status !== 'injured' || c.backDay <= st.day) {
        c.status = 'home';
        c.backDay = 0;
      }
    }
    st.sim.missions = ledger;
  }
  function targets(cat, key) {
    const item = findItem(cat, key);
    if (!item) return null;
    const canon = item.key;
    const catalog = cat.items.find((i) => i.id === canon);
    let tier = String(item.rarity || catalog?.rarity || 'common').toLowerCase();
    tier = tier.replace(/_/g, ' ');
    const variable = !!item.variable || tier === 'varies';
    if (!rarityNames.includes(tier) && tier !== 'artifact') tier = variable ? 'uncommon' : 'rare';
    return {
      key: canon,
      name: item.name,
      type: item.type || 'Wondrous',
      rarity: tier,
      variable,
      hardware: !!catalog,
      protected: catalog?.protected === true,
      market: catalog?.marketGp || 0,
    };
  }
  function rewardSpec(m) {
    if (m.yield === 'regulators') return { fog_regulator: R.REGULATOR_YIELDS[m.difficulty] };
    if (m.yield === 'kits') return { 'stock:kits': R.SALVAGE_KITS[m.difficulty] };
    if (m.yield === 'ether') return { 'stock:raw': R.ETHER_CHUNKS[m.difficulty] };
    if (m.yield === 'coin') return { 'stock:gp': R.CONTRACT_GP[m.difficulty] };
    return m.rewards || {};
  }
  function itemRoutes(cat, st, key) {
    const item = targets(cat, key);
    const canon = item?.key || key;
    const out = { collect: [], purchase: [], reason: '' };
    if (!canon || typeof canon !== 'string') return out;
    if (!item || item.rarity === 'artifact') {
      out.reason = 'No training supplier or expedition offers this item.';
      return out;
    }
    const isStock = canon.startsWith('stock:');
    const material = namedBar(canon), metalTier = material && barTier(cat, material);
    const isExtreme = extreme.has(canon) || item.rarity === 'legendary' || metalTier === 'legendary';
    const isMoney = canon === 'stock:gp';
    const generic = namedBar(canon) ? 'stock:bars' : canon;
    for (const m of rows) {
      let ok = false;
      if (!m.tiers) {
        const grants = Object.keys(rewardSpec(m));
        ok = grants.includes(canon) || (canon === 'stock:bars' && grants.some((k) => namedBar(k))) ||
          (canon === 'stock:pu' && grants.includes('stock:raw'));
      } else if (!isMoney && !item?.protected && !extreme.has(canon)) {
        if (isStock) {
          ok = Object.entries(m.yields).some(([tier, y]) =>
            own(y, generic) && (!metalTier || tier === metalTier)
          );
          if (canon === 'stock:pu') ok = false;
        } else if (item && !isExtreme) {
          ok = m.id === 'T10' || (m.id === 'T04' && item.rarity !== 'very rare') ||
            (m.id === 'T07' && item.rarity === 'very rare');
        } else if (item && item.rarity === 'legendary' && !item.protected) ok = m.id === 'T30';
      }
      if (ok && (!isExtreme || m.difficulty === 'extreme' || m.tiers?.legendary === 'extreme')) {
        const name = title(m, {
          type: item.type === 'Supply' ? 'crafting' : item.type.toLowerCase(),
          rarity: item.rarity,
          material,
        });
        (m.purchase ? out.purchase : out.collect).push({ id: m.id, name });
      }
    }
    if (!out.purchase.length) {
      out.reason = canon === 'fractured_core'
        ? 'Recover a core on the controlled-fracture expedition. A repaired wagon makes the recovery Hard.'
        : isExtreme
        ? 'Available only on an extreme expedition.'
        : (isMoney ? 'Earn coin on contractor missions.' : 'No supplier offers this item.');
    }
    return out;
  }
  function canTarget(cat, st, id, key) {
    if (!key) return true;
    const r = itemRoutes(cat, st, key);
    return [...r.collect, ...r.purchase].some((x) => x.id === id);
  }
  function tiersFor(cat, m, key) {
    const all = Object.keys(m.tiers || {});
    if (!key) return all;
    if (key.startsWith('stock:')) {
      const material = namedBar(key);
      return all.filter((t) =>
        own(m.yields[t], material ? 'stock:bars' : key) && (!material || barTier(cat, material) === t)
      );
    }
    const item = targets(cat, key);
    return item?.variable ? all : all.filter((t) => t === item?.rarity);
  }
  function gate(cat, st, k) {
    const log = st.sim.missions;
    if (k === 'flight') return E.flightReady(cat, st);
    if (k.startsWith('known:')) return !!st.projects[k.slice(6)]?.revealed;
    if (k.startsWith('fitted:')) {
      const id = k.slice(7), p = st.projects[id], u = E.index(cat).up[id];
      return !!p &&
        (p.status === 'installed' ||
          (p.revealed && p.paid.gp >= u.gp && p.paid.kits >= u.kits && p.paid.pu >= u.pu &&
            u.components.every((c, i) => p.parts[i] >= c.qty)));
    }
    if (own(st.projects, k)) return E.installed(st, k);
    const [id, stage] = k.split(':');
    if (!stage) return !!log.done[id];
    return /^\d+$/.test(stage) ? (log.done[id] || 0) >= Number(stage) : !!log.done[k];
  }
  function gateLabel(cat, k) {
    if (k === 'flight') return 'a flight-ready shuttle';
    const [id, sub] = k.split(':');
    if (id === 'known' || id === 'fitted') {
      return (E.index(cat).up[sub]?.name || sub) + (id === 'known' ? ' revealed' : ' fully supplied');
    }
    return (index.get(id)?.name || E.index(cat).up[id]?.name || id) + (sub ? ' (' + sub + ')' : '');
  }
  const readyKey = (m, p) =>
    m.id + (isTownJob(m) ? ':' + p.town : '') + (m.id === 'T04' || m.id === 'T12' ? ':' + p.type : '');
  function coreApproach(cat, st, approach) {
    const m = index.get('E03');
    const errors = [];
    const option = own(m.approaches, approach) ? m.approaches[approach] : null;
    if (!option) errors.push('Choose a core recovery approach.');
    for (const k of m.needs) if (!gate(cat, st, k)) errors.push('Requires ' + gateLabel(cat, k) + '.');
    const ledger = st.sim.missions;
    if ((ledger.done[m.id] || 0) >= m.limit) errors.push('The available runs have been completed.');
    if (ledger.active.some(t => t.id === m.id)) errors.push('Another party is already on this run.');
    let wagonFeeGp = 0;
    if (approach === 'wagon') {
      if (!st.hulls.shuttle.found) errors.push('Open the hangar to reach Tyndr.');
      const missing = E.wagonRepairsLeft(cat, st).map(u => u.name);
      if (missing.length) errors.push('Repair Tyndr for field support: ' + missing.join(', ') + '.');
      if (ledger.active.some(usesTyndr)) errors.push('Tyndr is already away.');
      wagonFeeGp = R.WAGON_FARE_GP;
      if (st.treasury < wagonFeeGp) errors.push('Needs ' + E.fmt(wagonFeeGp) + ' gp for wagon transport.');
    }
    return { approach: option ? approach : '', difficulty: option?.difficulty || m.difficulty, wagonFeeGp, errors };
  }
  function preview(cat, st, a = {}) {
    const m = index.get(a.id);
    if (!m) return { errors: ['Unknown expedition.'] };
    const log = st.sim.missions, errors = [];
    const target = typeof a.target === 'string' ? a.target : '';
    const item = target ? targets(cat, target) : null;
    const targetIsItem = target && !target.startsWith('stock:');
    if (target && !canTarget(cat, st, m.id, target)) errors.push('Choose a listed route for this item.');
    let rarity = '', type = '', material = '';
    const town = own(towns, a.town) ? a.town : 'Sin';
    if (m.tiers) {
      type = m.types.includes(a.type) ? a.type : m.types[0];
      const fixed = targetIsItem && item && !item.variable ? item.rarity : null;
      rarity = fixed || a.rarity || tiersFor(cat, m, target)[0] || Object.keys(m.tiers)[0];
      if (!own(m.tiers, rarity)) errors.push('This expedition does not offer that rarity.');
      if (targetIsItem && item) type = item.type;
      const materialKey = namedBar(target) || a.material;
      if (materialKey) {
        const tier = barTier(cat, materialKey);
        if (
          !tier || tier !== rarity || !m.yields[rarity]?.['stock:bars'] ||
          extreme.has('stock:bars:' + materialKey) || (tier === 'legendary' && m.tiers[rarity] !== 'extreme')
        ) {
          errors.push(
            'Choose a supported metal of this rarity. Restricted metals require their named expedition.',
          );
        } else material = materialKey;
      }
      if (['T10', 'T04'].includes(m.id) && !targetIsItem) {
        errors.push('Choose a donor item from the item list.');
      }
      if (m.purchase && isTownJob(m) && town === 'Unity' && !log.done.D02) {
        errors.push('Get the Unity broker permit first.');
      }
      if (m.consume && fab().count(cat, st, m.consume) < 1) errors.push('Bring a blank component.');
      if (target && namedBar(target) && !m.yields[rarity]?.['stock:bars']) {
        errors.push('Choose a run that yields bars at this rarity.');
      }
      if (
        target && target.startsWith('stock:') && !m.yields[rarity]?.[namedBar(target) ? 'stock:bars' : target]
      ) errors.push('No stock of the selected kind at this rarity.');
    }
    const core = m.approaches ? coreApproach(cat, st, a.approach) : null;
    if (core) errors.push(...core.errors);
    const difficulty = core?.difficulty || m.tiers?.[rarity] || m.difficulty;
    const crew = Array.isArray(a.crew) ? a.crew : [];
    if (!allCrew(crew)) {
      errors.push('Select at least ' + R.MIN_MISSION_CREW + ' crew member(s), each only once.');
    }
    for (const k of crew) {
      if (roles.includes(k) && st.sim.crew[k].status !== 'home') {
        errors.push(st.sim.crew[k].name + ' is unavailable.');
      }
    }
    if (core && a.shuttle) errors.push('Choose the unassisted or wagon approach. Both enter by ground.');
    const shuttle = !core && (m.shuttle === 'only' || a.shuttle === true);
    const footDays = R.FOOT_DAYS[difficulty];
    const siteDays = Math.min(footDays, m.siteDays ?? R.MISSION_SITE_DAYS);
    const groundDays = footDays - siteDays;
    const flight = shuttle ? E.travelQuote(cat, st, groundDays, a.flightRoute ?? 'known') : null;
    const travelHours = flight ? flight.hours : groundDays * 24;
    const days = siteDays + travelHours / 24;
    const pu = flight?.pu || 0;
    if (shuttle) {
      if (m.shuttle === 'no' || (isTownJob(m) && town !== 'Fort Victory')) {
        errors.push('This route requires travel on foot.');
      }
      if (flight.blocked) errors.push(flight.blocked);
      if (log.active.some(usesTyndr)) errors.push('The shuttle is already away.');
    }
    if (!core) for (const k of m.needs || []) if (!gate(cat, st, k)) errors.push('Requires ' + gateLabel(cat, k) + '.');
    if (m.any && !m.any.some((k) => gate(cat, st, k))) {
      errors.push('Requires ' + m.any.map((k) => gateLabel(cat, k)).join(' or ') + '.');
    }
    if (!core && m.limit && (log.done[m.id] || 0) >= m.limit) errors.push('The available runs have been completed.');
    if (m.perType && (log.done[m.id + ':' + type] || 0) >= m.perType) {
      errors.push('This type of vault has been cleared.');
    }
    const key = readyKey(m, { town, type }), next = log.ready[key] || 0;
    if (next > st.day) errors.push('Supplier ready on day ' + next + '.');
    if (
      !core && (m.limit || m.week || m.weeks || m.perType) &&
      log.active.some((t) => readyKey(index.get(t.id), t) === key)
    ) errors.push('Another party is already on this run.');
    const lot = log.stockWindows[m.lot];
    if (lot && lot.until > st.day && lot.used >= R.DEPOT_LOT) {
      errors.push('The depot lot refills on day ' + lot.until + '.');
    }
    const rations = own(m.rewards || {}, 'stock:rations') ? 0 : round(days * crew.length * R.RATIONS_PER_CREW_DAY);
    if (st.sim.rations < rations) errors.push('Needs ' + rations + ' rations at departure.');
    const market = m.purchase ? (E.index(cat).market[towns[town]]?.multiplier || 1) : 1;
    const discount = log.buffs['discount:' + town];
    let base = m.prices?.[rarity] || 0;
    if (m.purchase && item?.market && targetIsItem) base = Math.max(base, item.market);
    const goods = Math.ceil(
      base * market * (m.purchase && discount?.until > st.day ? 1 - discount.bonus / 100 : 1),
    );
    const price = goods + (m.purchase ? Math.ceil(goods * R.FIXER_FEE) : 0) + (core?.wagonFeeGp || 0);
    if (!core && st.treasury < price) errors.push('Needs ' + E.fmt(price) + ' gp at departure.');
    const missing = m.roles.filter((k) => !crew.includes(k)), baseOdds = R.MISSION_ODDS[difficulty];
    const extra = Math.min(
      R.MAX_EXTRA_CREW_BONUS,
      Math.max(0, crew.length - R.MIN_MISSION_CREW) * R.EXTRA_CREW_BONUS,
    );
    const gearLevels = m.roles.filter((k) => crew.includes(k)).reduce(
      (n, k) => n + R.MISSION_GEAR_STATS.reduce((sum, stat) => sum + st.sim.crew[k].gear[stat], 0),
      0,
    );
    const gear = Math.min(R.MAX_GEAR_ODDS, gearLevels * R.GEAR_ODDS_PER_LEVEL);
    const attention = log.attention && !exempt.has(m.id) ? R.ATTENTION_PENALTY : 0;
    const dealer = log.buffs['dealer:' + type];
    const cert = m.purchase && dealer?.until > st.day ? dealer.bonus : 0;
    const odds = clamp(
      baseOdds + extra + gear + cert - missing.length * R.MISSING_ROLE_PENALTY - attention,
      ...R.ODDS_BOUNDS,
    );
    const trip = {
      id: m.id,
      crew: crew.slice(),
      shuttle,
      ...(core ? { approach: core.approach, wagonFeeGp: core.wagonFeeGp } : {}),
      ...(flight ? { flightRoute: flight.route } : {}),
      travelHours,
      siteDays,
      days,
      left: days,
      target,
      rarity,
      type,
      town,
      material,
      odds,
      goods,
      price,
    };
    // Casting is a player action. Crew return when Next day settles the last leg,
    // so even a half-day flight can span a morning slot refresh.
    const laterMorningsAway = Math.ceil(days) - 1;
    const departingCasters = window.KexSim.casters(st).filter(c => c.home && crew.includes(c.id));
    const spellPower = {
      today: departingCasters.reduce((sum, c) => sum + c.puLeft, 0),
      perMorning: departingCasters.reduce((sum, c) => sum + c.puFull, 0),
      laterMorningsAway,
      names: departingCasters.map(c => c.member.name),
    };
    return {
      m,
      trip,
      difficulty,
      wagonFeeGp: core?.wagonFeeGp || 0,
      travelHours,
      siteDays,
      linePu: flight?.linePu || 0,
      errors,
      days,
      shuttle,
      pu,
      rations,
      price,
      goods,
      odds,
      baseOdds,
      extra,
      gear,
      cert,
      attention,
      missing,
      spellPower,
    };
  }
  function send(cat, st, args, ctx) {
    const p = preview(cat, st, args);
    if (p.errors.length) fail(p.errors[0]);
    const l = st.sim.missions, t = p.trip;
    if (p.m.consume) fab().spend(cat, st, p.m.consume, 1);
    st.treasury = round(st.treasury - p.price);
    if (t.shuttle) st.hulls.shuttle.charge = round(st.hulls.shuttle.charge - p.pu);
    st.sim.rations = round(st.sim.rations - p.rations);
    t.sequence = ++l.serial;
    l.active.push(t);
    for (const k of t.crew) {
      Object.assign(st.sim.crew[k], { status: 'away', backDay: st.day + Math.ceil(t.days) });
    }
    if (l.attention && !exempt.has(t.id)) l.attention--;
    if (t.shuttle && !exempt.has(t.id)) l.attention = R.ATTENTION_MISSIONS;
    ctx.log(
      title(p.m, t) + ' departed. ' + t.travelHours + ' travel hours and ' + t.siteDays + ' field day(s), ' + p.rations + ' rations' +
        (t.approach ? ' · ' + p.m.approaches[t.approach].label + ' (' + p.difficulty + ')' : '') +
        (p.pu ? ', ' + p.pu + ' shuttle PU' : '') +
        (p.price ? ', ' + p.price + ' gp' : '') + '.' +
        (p.attention ? ' Ambushed along the route: −' + p.attention + ' success points.' : ''),
      'mission',
    );
  }
  function label(cat, key) {
    const labels = {
      'stock:gp': 'gp',
      'stock:pu': 'PU',
      'stock:raw': 'raw chunks',
      'stock:disks': 'refined disks',
      'stock:kits': 'kits',
      'stock:rations': 'rations',
      'stock:components': 'components',
      'stock:fragments': 'fragments',
      'stock:residue': 'residue',
      'stock:reagents': 'reagents',
      'stock:bars': 'bars',
    };
    return labels[key] || findItem(cat, key)?.name ||
      (key.startsWith('stock:bars:') ? key.slice(11).replace(/_/g, ' ') + ' bars' : key.replace(/_/g, ' '));
  }
  function expectation(m, t, st) {
    if (!m.tiers) {
      const rewards = rewardSpec(m);
      return st && m.firstOnly && st.sim.missions.done[m.id]
        ? Object.fromEntries(Object.entries(rewards).filter(([key]) => !m.firstOnly.includes(key)))
        : rewards;
    }
    const stock = t.target.startsWith('stock:');
    if (t.target && !stock && (m.id === 'T07' || m.id === 'T30')) return { [t.target]: 1 };
    const rewards = {};
    for (const [key, n] of Object.entries(m.yields[t.rarity] || {})) {
      let output = key;
      if (key === 'target') {
        if (!t.target || stock) continue;
        output = t.target;
      }
      if (key === 'stock:bars' && t.material) output = 'stock:bars:' + t.material;
      rewards[output] = (rewards[output] || 0) + n;
    }
    return rewards;
  }
  function displayReward(cat, m, t, st) {
    const rewards = Object.entries(expectation(m, t, st)).map(([k, v]) =>
      (Array.isArray(v) ? (v[0] === v[1] ? v[0] : v.join('–')) : v) + ' ' + label(cat, k)
    );
    if (m.news) rewards.push(m.news);
    if (m.id === 'T19') {
      rewards.push(
        'Certified dealer list: +' + R.DEALER_BONUS[1] + ' points on purchases of this type for ' +
          (R.DEALER_WEEKS * R.SUPPLY_WEEK) + ' days.',
      );
    }
    if (m.id === 'T22') rewards.push('A supplier discount in ' + t.town + ' for ' + R.SUPPLY_WEEK + ' days.');
    return rewards.join(', ') || 'Expedition progress';
  }
  function projectProgress(st, cat, m, t, full) {
    const l = st.sim.missions;
    if (full) {
      for (const id of m.reveal || []) {
        st.projects[id].revealed = true;
        if (st.decoding[cat.upgrades.find((u) => u.id === id).hull]?.id === id) {
          st.decoding[cat.upgrades.find((u) => u.id === id).hull] = null;
        }
      }
      for (const id of m.quest || []) {
        if (m.id !== 'D11' || (l.done.D11 >= 2 || gate(cat, st, 'fitted:' + id))) {
          st.projects[id].questDone = true;
        }
      }
      if (l.done.D08 >= 3) st.projects.k_navigation.questDone = true;
      if (l.done.E01 && l.done.E02) st.projects.k_reactor.questDone = true;
    }
    if (l.done.D01 && l.regulators >= R.DEPOT_LOT) {
      st.projects.k_fog_cloak.questDone = true;
      st.projects.k_fog_redundancy.revealed = true;
    }
    if (l.regulators >= 2 * R.DEPOT_LOT) st.projects.k_fog_redundancy.questDone = true;
  }
  function settle(cat, st, t, rng, ctx) {
    const m = index.get(t.id), l = st.sim.missions, roll = 1 + Math.floor(rng() * 100);
    const full = roll <= t.odds, near = !full && roll <= t.odds + R.NEAR_MISS_MARGIN;
    const result = full ? 'success' : near ? 'near miss' : 'failure';
    const details = [];
    let delivered = 0, ordered = 0;
    const lot = m.lot ? (l.stockWindows[m.lot] || { until: 0, used: 0 }) : null;
    if (lot && lot.until <= st.day) {
      lot.until = st.day + R.SUPPLY_WEEK;
      lot.used = 0;
    }
    if (full || near) {
      for (const [key, value] of Object.entries(expectation(m, t, st))) {
        const quantity = Array.isArray(value)
          ? value[0] + Math.floor(rng() * (value[1] - value[0] + 1))
          : value;
        let gain = full ? quantity : Math.floor(quantity * R.NEAR_REWARD_FRACTION);
        // These four depot partials are individually specified in the private catalog.
        if (near && m.yield === 'regulators') gain = R.DEPOT_PARTIALS[m.id];
        if (key === 'fog_regulator' && lot) gain = Math.min(gain, R.DEPOT_LOT - lot.used);
        if (gain > 0) {
          fab().grant(cat, st, key, gain);
          if (key === 'fog_regulator') {
            l.regulators += gain;
            if (lot) lot.used += gain;
          }
          details.push(gain + ' ' + label(cat, key));
        }
        const unitPrice = m.unitPrices?.[namedBar(key) ? 'stock:bars' : key] || 1;
        ordered += quantity * unitPrice;
        delivered += gain * unitPrice;
      }
      if (m.id === 'T19') {
        l.buffs['dealer:' + t.type] = {
          until: st.day + R.DEALER_WEEKS * R.SUPPLY_WEEK,
          bonus: R.DEALER_BONUS[full ? 1 : 0],
        };
      }
      if (m.id === 'T22') {
        l.buffs['discount:' + t.town] = {
          until: st.day + R.SUPPLY_WEEK,
          bonus: Math.floor(R.BULK_DISCOUNT[m.tiers[t.rarity]] * (full ? 1 : R.NEAR_REWARD_FRACTION)),
        };
      }
      if (m.id === 'T19' || m.id === 'T22') {
        details.push(m.id === 'T19' ? 'Dealer list certified.' : 'Town discount secured.');
      }
    }
    if (lot && lot.used) l.stockWindows[m.lot] = lot;
    if (!full && m.purchase) {
      const refund = near && ordered ? Math.floor(t.goods * (1 - delivered / ordered)) : t.goods;
      st.treasury = round(st.treasury + refund);
      details.push(E.fmt(refund) + ' gp refunded');
    }
    if (full) {
      for (const k of [m.id, ...(m.tiers ? [m.id + ':' + t.rarity, m.id + ':' + t.type] : [])]) {
        l.done[k] = (l.done[k] || 0) + 1;
      }
      if (m.news) details.push(m.news);
    }
    projectProgress(st, cat, m, t, full);
    const weeks = m.weeks || (m.week ? 1 : 0);
    if (weeks && (full || near)) l.ready[readyKey(m, t)] = st.day + weeks * R.SUPPLY_WEEK;
    for (const id of t.crew) Object.assign(st.sim.crew[id], { status: 'home', backDay: 0 });
    if (!full && !near && rng() < R.INJURY_CHANCE) {
      const c = st.sim.crew[t.crew[Math.floor(rng() * t.crew.length)]];
      const [lo, hi] = R.INJURY_DAYS, days = lo + Math.floor(rng() * (hi - lo + 1));
      c.status = 'injured';
      c.backDay = st.day + days;
      details.push(c.name + ' injured until day ' + c.backDay);
    }
    const outcome = details.length
      ? details.map((part) => part.replace(/[.!?]+$/, '')).join(', ') + '.'
      : 'The crew returned empty-handed.';
    const message = title(m, t) + ' — ' + result + ' (rolled ' + roll + ' against ' + t.odds + '%). ' +
      outcome;
    l.reports.push({ id: m.id, result, text: message, sequence: t.sequence });
    ctx.log(message, 'mission');
  }
  function tick(cat, st, args, ctx) {
    const l = st.sim.missions;
    for (const c of Object.values(st.sim.crew)) {
      if (c.status === 'injured' && c.backDay <= st.day) Object.assign(c, { status: 'home', backDay: 0 });
    }
    for (const key of Object.keys(l.buffs)) if (l.buffs[key].until <= st.day) delete l.buffs[key];
    for (const key of Object.keys(l.ready)) if (l.ready[key] <= st.day) delete l.ready[key];
    const rng = mulberry32(Number.isFinite(args?.seed) ? args.seed : l.rng);
    l.rng = Math.floor(rng() * 4294967296);
    for (const t of l.active) {
      t.left = Math.max(0, t.left - 1);
      if (t.left <= 0) settle(cat, st, t, rng, ctx);
    }
    l.active = l.active.filter((t) => t.left > 0);
  }
  function power(cat, st, hull, g, d) {
    if (hull !== 'shuttle') return;
    const trip = st.sim.missions?.active.find(usesTyndr);
    if (!trip) return;
    if (trip.flightRoute || trip.approach === 'wagon') {
      // Expedition flights pay their actual flying hours up front. Tyndr parks at the
      // field site and leaves its home ley line. Resume home loads on its return.
      const fractionAway = Math.min(1, trip.left);
      for (const meter of [g, d]) {
        const adjustment = round(meter.total * fractionAway);
        if (adjustment) meter.parts.push({ label: 'Away from home on expedition', pu: -adjustment });
        meter.total = round(meter.total - adjustment);
      }
      return;
    }
    const mode = st.hulls.shuttle.mode;
    const base = mode === 'docked' ? 0 : mode === 'standby' ? 2 : E.index(cat).hull.shuttle.baseDailyPu;
    const extra = round(Math.min(1, trip.left) * (flightDraw(cat) - base));
    if (extra) {
      d.parts.push({ label: 'Expedition flight', pu: extra });
      d.total = round(d.total + extra);
    }
  }
  function reserve(cat, st, name, a) {
    const trip = st.sim.missions?.active.find(usesTyndr);
    if (!trip) return;
    const affected = (name === 'transfer' && (a.from === 'shuttle' || a.to === 'shuttle')) ||
      (name === 'givePower' && a.source === 'shuttle') ||
      (name === 'beginDecode' && E.index(cat).up[a.id]?.hull === 'shuttle') ||
      (['setMode', 'channel', 'refuel'].includes(name) && a.hull === 'shuttle') || name === 'setLey';
    if (affected) fail('The shuttle is away on an expedition.');
  }
  E.use({
    normalize,
    afterDay: tick,
    power,
    beforeAction: reserve,
    logKinds: ['mission'],
    actions: {
      sendMission: send,
      dismissMissionReport(cat, st, args) {
        const list = st.sim.missions.reports;
        const at = list.findIndex((r) => r.sequence === args.sequence);
        if (at < 0) fail('This report has already been read.');
        list.splice(at, 1);
      },
    },
  });
  window.KexMissions = {
    list: () => rows,
    index,
    preview,
    coreApproach,
    routesForItem: itemRoutes,
    route,
    homeFraction,
    displayReward,
    label,
    targets,
    title,
    tiersFor,
    // What still has to happen before this run opens; empty when it is open.
    locks: (cat, st, m) =>
      (m.needs || []).filter((k) => !gate(cat, st, k)).map((k) => gateLabel(cat, k)).concat(
        m.any && !m.any.some((k) => gate(cat, st, k)) ? [m.any.map((k) => gateLabel(cat, k)).join(' or ')] : [],
      ),
  };
})();
