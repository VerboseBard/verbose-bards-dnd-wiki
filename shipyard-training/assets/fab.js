/* Training inventory, fabrication and the shared item identity used by missions. */
(function () {
  'use strict';
  const E = window.KexEngine;
  const R = window.KEX_TRAINING_RULES;
  const RARITIES = ['common', 'uncommon', 'rare', 'very rare', 'legendary'];
  const STOCK = {
    gp: 'Treasury gold', kits: 'Fabrication kits', pu: 'Kex reserve power', raw: 'Raw ether chunks',
    disks: 'Refined disks', rations: 'Mission rations', bars: 'Metal bars', components: 'Components',
    reagents: 'Reagents', residue: 'Arcane residue', fragments: 'Schematic fragments',
  };
  const QUANTITY_FIELDS = { 'stock:gp': 'treasury', 'stock:kits': 'kits', 'stock:raw': 'rawChunks', 'stock:disks': 'refinedDisks' };
  const GEAR = { atk: 'attack', def: 'defence', enh: 'enhancement' };
  // The existing codex uses the same flag for variable and unknown rarities. These slugs were unknown in the source TSV.
  const unknown = new Set(['5715467-dragongleam', '883363-gnomengarde-grenade', '7102424-horizon-puzzle-cube',
    '3001258-orcus-figurine', '3001259-radiance', '218255-revenant-double-bladed-scimitar',
    '5554585-shield-of-the-silver-dragon', '7247090-statuette-of-augury', '3001263-stonkys-ring',
    '5715530-tearulai', '2188449-the-codicil-of-white', '5554591-yester-hill-axe']);
  const catalogCache = new WeakMap();
  const fail = text => { throw new E.ActionError(text); };
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const validQty = n => Number.isSafeInteger(n) && n > 0 && n <= 1e6;
  const round = n => Math.round(n * 100) / 100;

  function index(cat) {
    if (catalogCache.has(cat)) return catalogCache.get(cat);
    const codex = window.KEX_CODEX;
    if (!codex) fail('The item codex is still loading.');
    const byKey = new Map(), list = [];
    const byName = new Map(cat.items.map(i => [i.name.toLowerCase(), i]));
    byName.set('wand of lightning bolts', cat.items.find(i => i.id === 'wand_lightning'));
    for (const row of codex.magic) {
      const [name, rank, rawType] = row, slug = row[8];
      const match = byName.get(name.toLowerCase());
      const obj = { key: match?.id || slug, slug, name, type: rawType === 'Wondrous Item' ? 'Wondrous' : rawType,
        rarity: unknown.has(slug) ? R.UNKNOWN_RARITY : codex.rules.rarity[rank].key,
        variable: !!row[9] && !unknown.has(slug), unknown: unknown.has(slug), consumable: !!row[6],
        kind: match ? 'catalog' : 'codex', protected: !!match?.protected };
      byKey.set(slug, obj); byKey.set(obj.key, obj); list.push(obj);
    }
    for (const it of cat.items) {
      if (byKey.has(it.id)) continue;
      const obj = { key: it.id, name: it.name, type: 'Wondrous', rarity: it.rarity || R.PART_RARITY?.[it.id] || R.UNKNOWN_RARITY,
        kind: 'catalog', protected: !!it.protected || !it.replicaPu, consumable: false };
      byKey.set(it.id, obj); list.push(obj);
    }
    for (const [id, name] of Object.entries(STOCK)) {
      const key = 'stock:' + id;
      byKey.set(key, { key, name, type: 'Supply', kind: 'stock', rarity: 'common' });
    }
    for (const metal of cat.materials) {
      const key = 'stock:bars:' + metal.id;
      byKey.set(key, { key, name: metal.name + ' bars', type: 'Supply', kind: 'stock', rarity: 'common' });
    }
    list.sort((a, b) => a.name.localeCompare(b.name));
    const result = { byKey, list };
    catalogCache.set(cat, result);
    return result;
  }

  const item = (cat, key) => index(cat).byKey.get(key) || null;
  const list = cat => index(cat).list;
  const supplyList = cat => [...index(cat).byKey.values()].filter(i => i.kind === 'stock');
  function directCount(st, key) {
    if (own(QUANTITY_FIELDS, key)) return st[QUANTITY_FIELDS[key]];
    if (key === 'stock:pu') return st.hulls.kex.charge;
    if (key === 'stock:rations') return st.sim.rations;
    return st.sim.stock[key] || 0;
  }
  function count(cat, st, key) {
    const it = item(cat, key);
    if (!it) return 0;
    if (it.kind === 'catalog') return st.inventory[it.key] || 0;
    if (it.key !== 'stock:bars') return directCount(st, it.key);
    return Object.entries(st.sim.stock).reduce((n, [k, v]) => n + (k.startsWith('stock:bars:') ? v : 0), directCount(st, it.key));
  }
  function writeCount(cat, st, it, n) {
    if (!Number.isFinite(n) || n < 0 || n > (it.key === 'stock:gp' ? 1e10 : 1e8)) fail('That inventory amount is outside the supported range.');
    const key = it.key;
    if (own(QUANTITY_FIELDS, key)) st[QUANTITY_FIELDS[key]] = n;
    else if (key === 'stock:rations') st.sim.rations = n;
    else if (key === 'stock:pu') st.hulls.kex.charge = Math.min(E.capacity(cat, st, 'kex'), round(n));
    else {
      const ledger = it.kind === 'catalog' ? st.inventory : st.sim.stock;
      if (n) ledger[key] = n; else delete ledger[key];
    }
  }
  function grant(cat, st, key, qty) {
    const it = item(cat, key);
    if (!it || !Number.isFinite(qty) || qty <= 0 || qty > 1e6 || (key !== 'stock:pu' && !Number.isInteger(qty))) fail('Choose a valid item and quantity.');
    const current = it.kind === 'catalog' ? st.inventory[it.key] || 0 : directCount(st, it.key);
    writeCount(cat, st, it, current + qty);
    return it.key === 'stock:pu' ? round(st.hulls.kex.charge - current) : qty;
  }
  function spend(cat, st, key, qty) {
    if (!qty) return;
    if (!Number.isFinite(qty) || qty < 0) fail('Choose a positive expenditure.');
    const it = item(cat, key), available = count(cat, st, key);
    if (!it || available < qty) fail('Need ' + qty + ' ' + (it?.name || key) + ' (have ' + available + ').');
    if (key !== 'stock:bars') { writeCount(cat, st, it, round(available - qty)); return; }
    // Unspecified bars first, then named lots in stable order. Each bar can only be spent once.
    const lots = [key, ...Object.keys(st.sim.stock).filter(k => k.startsWith('stock:bars:')).sort()];
    for (const lot of lots) {
      const owned = directCount(st, lot), used = Math.min(qty, owned);
      if (used) writeCount(cat, st, item(cat, lot), owned - used);
      qty -= used;
      if (!qty) break;
    }
  }
  function stockRecipe(type, rarity, consumable, cat) {
    const i = RARITIES.indexOf(rarity);
    if (i < 0) fail('Choose a buildable rarity.');
    const entries = { components: R.STOCK_COMPONENTS, fragments: R.STOCK_FRAGMENTS };
    if (!['Potion', 'Scroll'].includes(type)) entries.bars = R.STOCK_BARS;
    if (!['Ring', 'Wand', 'Rod'].includes(type)) entries.reagents = R.STOCK_REAGENTS;
    entries.residue = R.STOCK_RESIDUE;
    const result = {};
    for (const [id, values] of Object.entries(entries)) {
      const n = Math.ceil(values[i] * (consumable ? cat.itemRules.consumable : 1));
      if (n) result['stock:' + id] = n;
    }
    return result;
  }
  function recipe(cat, key, choice) {
    const it = item(cat, key);
    if (!it || it.kind === 'stock' || it.protected || it.rarity === 'artifact') return null;
    const rarity = it.variable ? choice || it.rarity : it.rarity;
    if (!RARITIES.includes(rarity)) fail('Choose a buildable rarity.');
    const value = E.itemValue(cat, rarity, it.consumable);
    return { rarity, stock: stockRecipe(it.type, rarity, it.consumable, cat), pu: value.blueprint.pu,
      learnPu: value.learnPu, fuel: value.fuel, days: R.FAB_DAYS[rarity] };
  }
  // Each learned variant retains its rarity so a common donor cannot unlock a legendary copy.
  const patternKey = (it, rarity) => it.variable ? it.key + '@' + rarity : it.key;
  function hasSchematic(cat, st, key, rarity) {
    const it = item(cat, key);
    if (!it) return false;
    if (it.kind === 'catalog' && !it.variable) return st.patterns.includes(it.key);
    return st.sim.schematics.includes(patternKey(it, rarity || it.rarity));
  }
  const patternsUsed = st => E.patternCount(st) + st.sim.schematics.length;
  function fabLimits(cat, st) {
    const upgrade = E.installed(st, 'k_clean_forge') && st.sim.fab.upgrade;
    return { slots: upgrade === 'slots' ? R.FAB_UPGRADED_SLOTS : R.FAB_BASE_SLOTS,
      speed: upgrade === 'speed' ? R.FAB_UPGRADED_SPEED : 1 };
  }

  function jobInfo(cat, st, args) {
    const { kind, key } = args;
    if (kind === 'drone') {
      const rule = key === 'worker' ? R.WORKER_RECIPE : key === 'defender' ? R.DEFENDER_RECIPE : null;
      if (!rule) fail('Choose a worker or defender drone.');
      return { kind, key, name: key + ' drone', cost: { repair_drone: rule.chassis, 'stock:kits': rule.kits, 'stock:pu': rule.pu }, days: R.FAB_DAYS[rule.rarity] };
    }
    if (kind === 'gear') {
      const member = st.sim.crew[args.crew];
      if (!member || !own(GEAR, key)) fail('Choose a crew member and gear upgrade.');
      const level = member.gear[key] + 1, rarity = R.GEAR_LEVEL_RARITY[level - 1];
      if (!rarity) fail('That gear is already fully upgraded.');
      return { kind, key, crew: args.crew, level, name: member.name + ' ' + GEAR[key] + ' ' + level, days: R.FAB_DAYS[rarity],
        cost: { ...stockRecipe('Wondrous', rarity, false, cat), 'stock:pu': E.itemValue(cat, rarity, false).blueprint.pu } };
    }
    const it = item(cat, key), rec = recipe(cat, key, args.rarity);
    if (!it || !rec) fail('This item cannot be fabricated, learned or recycled.');
    if (!['learn', 'build', 'recycle'].includes(kind)) fail('Choose a fabrication job.');
    const cost = kind === 'build' ? { ...rec.stock, 'stock:pu': rec.pu } : { [it.key]: 1 };
    if (kind === 'learn') cost['stock:pu'] = rec.learnPu;
    return { kind, key: it.key, name: it.name, rarity: rec.rarity, cost, days: rec.days * (kind === 'build' ? 1 : R.BREAKDOWN_TIME_MULTIPLIER) };
  }
  function checkJob(cat, st, job) {
    const queue = st.sim.fab.queue;
    if (queue.length >= fabLimits(cat, st).slots) fail('The fabricator is busy.');
    if (job.kind === 'build' && !hasSchematic(cat, st, job.key, job.rarity)) fail('LOCKED. Learn the schematic first.');
    if (job.kind === 'learn') {
      if (!E.installed(st, 'k_pattern_archive')) fail('Repair the pattern archive to learn schematics.');
      if (hasSchematic(cat, st, job.key, job.rarity) || queue.some(q => q.kind === 'learn' && q.key === job.key && q.rarity === job.rarity)) fail('This schematic is already known or being learned. Choose recycle.');
      if (patternsUsed(st) + queue.filter(q => q.kind === 'learn').length >= R.ARCHIVE_LIMIT) fail('The pattern archive is full.');
    }
    if (job.kind === 'drone' && st.sim.drones.length + queue.filter(q => q.kind === 'drone').length >= window.KexSim.droneCap(cat, st)) fail('Drone storage is full.');
    if (job.kind === 'gear') {
      if (!E.installed(st, 'k_personal_replicator')) fail('Install the personal replicator for crew gear.');
      if (queue.some(q => q.kind === 'gear' && q.crew === job.crew && q.key === job.key)) fail('This gear is already being upgraded.');
    }
    for (const [key, n] of Object.entries(job.cost)) {
      if (count(cat, st, key) < n) fail('Need ' + n + ' ' + item(cat, key).name + ' (have ' + count(cat, st, key) + ').');
    }
  }
  function preview(cat, st, args) {
    let job;
    try { job = jobInfo(cat, st, args); checkJob(cat, st, job); return { job, reason: '' }; }
    catch (err) { if (!(err instanceof E.ActionError)) throw err; return { job, reason: err.message }; }
  }
  function complete(cat, st, job, ctx) {
    if (job.kind === 'build') grant(cat, st, job.key, 1);
    if (job.kind === 'learn') {
      const it = item(cat, job.key);
      if (!hasSchematic(cat, st, it.key, job.rarity)) {
        if (it.kind === 'catalog' && !it.variable) st.patterns.push(it.key);
        else st.sim.schematics.push(patternKey(it, job.rarity));
      }
    }
    if (job.kind === 'recycle') {
      const rec = recipe(cat, job.key, job.rarity);
      const gained = grant(cat, st, 'stock:pu', rec.fuel);
      ctx.log('Recycled ' + job.name + ' for ' + gained + ' PU' + (gained < rec.fuel ? ' (reserve full)' : '') + '.', 'fab');
      return;
    }
    if (job.kind === 'gear') st.sim.crew[job.crew].gear[job.key] = Math.max(st.sim.crew[job.crew].gear[job.key], job.level);
    if (job.kind === 'drone') {
      let n = 1;
      while (st.sim.drones.some(d => d.id === job.key + '-' + n)) n++;
      st.sim.drones.push({ id: job.key + '-' + n, kind: job.key, on: true });
    }
    ctx.log((job.kind === 'learn' ? 'Learned schematic: ' : 'Fabrication complete: ') + job.name + '.', 'fab');
  }
  function normalize(cat, st, raw) {
    const source = raw?.sim || {}, stock = {}, schematics = [];
    if (Array.isArray(raw?.patterns)) {
      const valid = raw.patterns.filter(k => {
        const it = item(cat, k);
        return it?.kind === 'catalog' && !it.protected && it.key === k;
      });
      st.patterns = [...new Set(valid)].slice(0, R.ARCHIVE_LIMIT);
    }
    st.codexPatterns = st.codexPatterns.slice(0, Math.max(0, R.ARCHIVE_LIMIT - st.patterns.length));
    st.sim.stock = stock;
    for (const [k, n] of Object.entries(source.stock || {})) {
      if (!Number.isSafeInteger(n) || n <= 0 || n > 1e8) continue;
      const it = item(cat, k);
      if (it?.kind === 'codex' || (it?.kind === 'stock' && !own(QUANTITY_FIELDS, k) && !['stock:pu', 'stock:rations'].includes(k))) stock[it.key] = n;
    }
    const keys = Array.isArray(source.schematics) ? [...source.schematics] : [];
    const legacy = [];
    for (const record of st.codexPatterns) {
      const matches = list(cat).filter(it => it.name.toLowerCase() === record.name.toLowerCase() && it.rarity !== 'artifact' && !it.protected);
      if (matches.length === 1) keys.push(patternKey(matches[0], record.rarity));
      else legacy.push(record);
    }
    st.codexPatterns = legacy;
    for (const k of keys) {
      if (typeof k !== 'string') continue;
      const [id, variant] = k.split('@'), it = item(cat, id);
      if (!it || !recipe(cat, id) || (it.variable ? !RARITIES.includes(variant) : !!variant)) continue;
      if (st.patterns.length + st.codexPatterns.length + schematics.length >= R.ARCHIVE_LIMIT) break;
      if (it.kind === 'catalog' && !it.variable) {
        if (!st.patterns.includes(it.key)) st.patterns.push(it.key);
      } else if (!schematics.includes(k)) schematics.push(k);
    }
    st.sim.schematics = schematics;
    const oldFab = source.fab || {};
    st.sim.fab = { upgrade: ['slots', 'speed'].includes(oldFab.upgrade) ? oldFab.upgrade : '', queue: [] };
    const queue = st.sim.fab.queue;
    for (const q of (Array.isArray(oldFab.queue) ? oldFab.queue : []).slice(0, fabLimits(cat, st).slots)) {
      try {
        if (!q || !Number.isFinite(q.left) || q.left <= 0) continue;
        const job = jobInfo(cat, st, q);
        queue.push({ kind: job.kind, key: job.key, name: job.name, rarity: job.rarity, crew: job.crew, level: job.level,
          days: job.days, left: Math.min(job.days, q.left) });
      } catch (err) { if (!(err instanceof E.ActionError)) throw err; }
    }
  }
  E.use({ normalize, logKinds: ['fab', 'sandbox'], afterDay(cat, st, args, ctx) {
    if (st.sim.fab.queue.length && window.KexThreat?.unpaid()) { ctx.log('The fabricator stood still: no power.', 'fab', 'Kubix'); return; }
    const fab = st.sim.fab, speed = fabLimits(cat, st).speed;
    for (const q of fab.queue) {
      q.left = round(q.left - speed);
      if (q.left <= 0) complete(cat, st, q, ctx);
    }
    fab.queue = fab.queue.filter(q => q.left > 0);
  }, actions: {
    fabStart(cat, st, args, ctx) {
      const job = jobInfo(cat, st, args);
      checkJob(cat, st, job);
      for (const [key, n] of Object.entries(job.cost)) spend(cat, st, key, n);
      const { cost, ...progress } = job;
      st.sim.fab.queue.push({ ...progress, left: job.days });
      ctx.log('Started ' + job.kind + ': ' + job.name + ' (' + job.days + ' work days).', 'fab');
    },
    fabCancel(cat, st, { slot }, ctx) {
      if (!Number.isInteger(slot) || !st.sim.fab.queue[slot]) fail('Choose an active fabrication job.');
      const [job] = st.sim.fab.queue.splice(slot, 1);
      ctx.log('Cancelled ' + job.name + '. The supplies were spent.', 'fab');
    },
    fabUpgrade(cat, st, { choice }, ctx) {
      if (!E.installed(st, 'k_clean_forge') || st.sim.fab.upgrade || !['slots', 'speed'].includes(choice)) fail('A new manufacturing bay is required.');
      st.sim.fab.upgrade = choice; ctx.log('Manufacturing bay configured for ' + (choice === 'slots' ? 'extra capacity.' : 'faster fabrication.'), 'fab');
    },
    sandboxGrant(cat, st, { key, qty }, ctx) {
      if (!R.SANDBOX_ENABLED || !validQty(qty)) fail('Choose a whole practice quantity from 1 to 1,000,000.');
      const n = grant(cat, st, key, qty); ctx.log('Sandbox grant: ' + n + ' ' + item(cat, key).name + '.', 'sandbox');
    },
    sandboxWorkshop(cat, st, args, ctx) {
      if (!R.SANDBOX_ENABLED) fail('The training sandbox is disabled.');
      const ids = ['k_pattern_archive', 'k_personal_replicator'];
      if (ids.every(id => E.installed(st, id))) fail('Both workshop systems are already installed.');
      for (const id of ids) {
        const p = st.projects[id], u = E.index(cat).up[id];
        if (E.installed(st, id)) continue;
        Object.assign(p, { status: 'installed', revealed: true, daysLeft: 0, questDone: true,
          paid: { gp: u.gp, kits: u.kits, pu: u.pu }, parts: u.components.map(c => c.qty),
          partItem: u.components.map(c => c.options[0]), partFab: u.components.map(() => 0) });
        delete st.sim.assign[id];
        if (st.decoding[u.hull]?.id === id) st.decoding[u.hull] = null;
      }
      ctx.log('Sandbox workshop: installed the pattern archive and personal replicator for practice.', 'sandbox');
    },
    sandboxRetireDrone(cat, st, { id }, ctx) {
      if (!R.SANDBOX_ENABLED) fail('The training sandbox is disabled.');
      const index = st.sim.drones.findIndex(d => d.id === id);
      if (index < 0) fail('Choose an existing practice drone.');
      const [drone] = st.sim.drones.splice(index, 1);
      window.KexSim.trimAssignments(cat, st);
      ctx.log('Sandbox retired ' + drone.id + ' and freed its berth. No parts were returned.', 'sandbox');
    },
    // Opens the hangar at once so the shuttle side of the ship can be looked at without the four-day job.
    sandboxHangar(cat, st, args, ctx) {
      if (!R.SANDBOX_ENABLED) fail('The training sandbox is disabled.');
      if (E.found(st)) fail('The hangar is already open.');
      const u = E.index(cat).up.k_hangar, p = st.projects.k_hangar;
      Object.assign(p, { status: 'building', revealed: true, daysLeft: 1, questDone: true, paid: { gp: u.gp, kits: u.kits, pu: u.pu } });
      const done = E.actions.finishNow(cat, st, { id: 'k_hangar' }).state;
      Object.assign(st, done);
      delete st.sim.assign.k_hangar;
      ctx.log('Sandbox opened the hangar for practice.', 'sandbox');
    },
    sandboxSkip(cat, st, { days, seed }, ctx) {
      if (!R.SANDBOX_ENABLED || !Number.isInteger(days) || days < 1 || days > R.SANDBOX_SKIP_LIMIT) fail('Choose between 1 and ' + R.SANDBOX_SKIP_LIMIT + ' days.');
      let current = st; const from = st.day;
      for (let d = 0; d < days && !current.sim.threat?.waiting && !current.sim.threat?.over; d++) current = E.apply(cat, current, 'advanceDay', { seed: ((seed >>> 0) + d) >>> 0 }).state;
      Object.assign(st, current);
      const gone = current.day - from;
      ctx.log('Sandbox advanced ' + gone + ' game day' + (gone === 1 ? '' : 's') + '.' + (gone < days ? ' It stopped early: someone is at the hull.' : ''), 'sandbox');
    },
  } });
  window.KexFabrication = { item, list, supplyList, count, grant, spend, recipe, preview, fabLimits, hasSchematic, patternsUsed, rarities: RARITIES, gear: GEAR };
})();
