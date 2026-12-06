/* Player controls for the training inventory and fabricator. */
(function () {
  'use strict';
  const A = window.KexShipyard, F = window.KexFabrication, R = window.KEX_TRAINING_RULES;
  const { S, CAT, E, esc, attr, fmt } = A;
  const types = [...new Set(F.list(CAT).map(it => it.type))].sort();
  const filters = { search: '', type: '', rarity: '', limit: 60 };
  let variant = '', variantKey = '', gearCrew = 'captain', gearKey = 'atk', sandboxSearch = '';
  const state = () => S.state;
  const searchText = text => text.toLowerCase().replace(/[‘’]/g, "'").trim();
  const panel = (title, body) => '<section class="panel"><div class="panel-head"><h2>' + esc(title) + '</h2></div><div class="panel-body">' + body + '</div></section>';
  const head = (title, sub = '') => '<div class="view-head"><div><h1>' + esc(title) + '</h1>' + (sub ? '<p class="lede">' + esc(sub) + '</p>' : '') + '</div></div>';
  const route = key => '#/item/' + encodeURIComponent(key);
  const link = key => { const it = F.item(CAT, key); return it ? '<a href="' + esc(route(it.key)) + '">' + esc(it.name) + '</a>' : esc(key); };
  const select = (id, label, options, value) => '<label class="field-label" for="' + id + '">' + esc(label) + '</label> <select class="field" id="' + id + '">' +
    options.map(([key, name]) => '<option value="' + esc(key) + '"' + (key === value ? ' selected' : '') + '>' + esc(name) + '</option>').join('') + '</select>';
  const optionPairs = values => values.map(v => [v, v]);
  function actButton(action, args, text, disabled = false, title = '') {
    return '<button class="btn sm" data-act="' + action + '" data-args="' + attr(args) + '"' + (disabled ? ' disabled' : '') +
      (title ? ' title="' + esc(title) + '"' : '') + '>' + esc(text) + '</button>';
  }
  function itemState(it) {
    if (it.rarity === 'artifact' || it.protected) return 'Cannot replicate';
    return F.hasSchematic(CAT, state(), it.key, chosenRarity(it)) ? 'Schematic learned' : 'LOCKED';
  }
  function chosenRarity(it) {
    return it.variable && variantKey === it.key && variant ? variant : it.rarity;
  }
  function results() {
    const found = F.list(CAT).filter(it =>
      (!filters.type || it.type === filters.type) &&
      (!filters.rarity || (it.variable ? filters.rarity === 'Varies' : it.rarity === filters.rarity)) &&
      searchText(it.name).includes(searchText(filters.search)));
    const shown = found.slice(0, filters.limit);
    const picker = found.length ? select('fab-picker', 'Open an item', [['', 'Choose an item…'], ...shown.map(it => [it.key, it.name])], '') : '';
    return '<p class="help">' + fmt(found.length) + ' matching items' + (found.length > shown.length ? ' · showing ' + fmt(shown.length) : '') + '.</p>' + picker +
      '<ul class="fab-list">' + shown.map(it => '<li>' + link(it.key) + ' <span class="chip">' + esc(itemState(it)) + '</span></li>').join('') + '</ul>' +
      (found.length > shown.length ? '<button class="btn" data-ui="fab-more">Show more</button>' : '');
  }
  function queuePanel() {
    const fab = state().sim.fab;
    const limits = F.fabLimits(CAT, state());
    const jobs = fab.queue.map((q, slot) => '<article><h3>' + esc(q.name) + '</h3><p>' + esc(q.kind) + ' · ' +
      fmt(q.left / limits.speed) + ' game days left</p><div class="bar"><i style="width:' + Math.round(100 * (1 - q.left / q.days)) +
      '%"></i></div><p>' + actButton('fabCancel', { slot }, 'Cancel · no refund') + '</p></article>').join('');
    const choice = E.installed(state(), 'k_clean_forge') && !fab.upgrade
      ? '<p>Choose the manufacturing bay upgrade.</p><div class="form-row">' +
        actButton('fabUpgrade', { choice: 'slots' }, fmt(R.FAB_UPGRADED_SLOTS) + ' slots') +
        actButton('fabUpgrade', { choice: 'speed' }, fmt(R.FAB_UPGRADED_SPEED) + '× fabrication speed') + '</div>' : '';
    return panel('Fabricator queue', '<p>' + fmt(fab.queue.length) + ' of ' + fmt(limits.slots) + ' slots in use · ' +
      fmt(limits.speed) + '× speed.</p>' + (jobs || '<p class="empty">Fabricator ready.</p>') + choice);
  }
  function jobControl(args, label) {
    const { job, reason } = F.preview(CAT, state(), args);
    let costs = '';
    if (job) costs = '<ul class="fab-list">' + Object.entries(job.cost).map(([key, n]) => '<li>' + link(key) + ' · ' + fmt(n) + ' needed, ' +
      fmt(F.count(CAT, state(), key)) + ' held' + (F.count(CAT, state(), key) < n ? A.getBtn(key) : '') + '</li>').join('') + '</ul>';
    return '<article class="pd-section"><h3>' + esc(label) + '</h3>' +
      (job ? '<p>' + fmt(job.days / F.fabLimits(CAT, state()).speed) + ' game days</p>' : '') + costs +
      actButton('fabStart', args, label, !!reason, reason) + (reason ? '<p class="help">' + esc(reason) + '</p>' : '') + '</article>';
  }
  function gearPanel() {
    return panel('Crew gear', '<div class="form-row">' +
      select('fab-crew', 'Crew', Object.entries(state().sim.crew).map(([k, c]) => [k, c.name]), gearCrew) +
      select('fab-gear', 'Upgrade', Object.entries(F.gear), gearKey) +
      '</div><p>Current level ' + fmt(state().sim.crew[gearCrew].gear[gearKey]) + '.</p>' +
      jobControl({ kind: 'gear', crew: gearCrew, key: gearKey }, 'Make crew upgrade'));
  }
  function fabricator() {
    return head('Fabricator', F.patternsUsed(state()) + ' of ' + R.ARCHIVE_LIMIT + ' schematics stored.') + queuePanel() +
      panel('Item schematics', '<div class="form-row"><label for="fab-search">Search</label><input class="field" id="fab-search" type="search" placeholder="Item name" value="' + esc(filters.search) + '">' +
        select('fab-type', 'Type', [['', 'All types'], ...optionPairs(types)], filters.type) +
        select('fab-rarity', 'Rarity', [['', 'All rarities'], ...optionPairs([...F.rarities, 'artifact', 'Varies'])], filters.rarity) +
        '</div><p class="help">A locked item needs its schematic first. Open the item to see the missions that bring one home.</p><div id="fab-results">' + results() + '</div>') + gearPanel() +
      panel('Drone assembly', jobControl({ kind: 'drone', key: 'worker' }, 'Build a worker drone') + jobControl({ kind: 'drone', key: 'defender' }, 'Build a defender drone'));
  }
  function inventory() {
    const st = state();
    const owned = F.list(CAT).filter(it => F.count(CAT, st, it.key));
    const stocks = F.supplyList(CAT).filter(it => !it.key.startsWith('stock:bars:') || F.count(CAT, st, it.key));
    const rows = arr => '<ul class="fab-list">' + arr.map(it => '<li>' + link(it.key) + ' × ' + fmt(F.count(CAT, st, it.key)) + '</li>').join('') + '</ul>';
    const gear = Object.values(st.sim.crew).map(c => '<li>' + esc(c.name) + ' · Attack ' + fmt(c.gear.atk || 0) + ' · Defence ' + fmt(c.gear.def || 0) + ' · Enhance ' + fmt(c.gear.enh || 0) + '</li>').join('');
    // Training keeps one shared store: everything the crew finds, buys or makes lands here (owner 2026-12-06).
    return '<section class="panel span-3" id="stores"><div class="panel-head"><h2>Ship stores</h2><span class="chip">everything aboard</span></div><div class="panel-body">' +
      '<p class="help">Everything the crew owns, finds, buys or makes in training is kept here in one shared store.</p>' +
      '<div class="stores-grid"><div><h3>Items aboard</h3>' + (owned.length ? rows(owned) : '<p class="empty">No items aboard yet.</p>') + '</div>' +
      '<div><h3>Supplies</h3>' + rows(stocks) + '<p class="help">Metal bars includes all named bar lots.</p></div>' +
      '<div><h3>Crew gear</h3><ul class="fab-list">' + gear + '</ul><p class="help">Gear is made at the fabricator.</p></div></div></div></section>';
  }
  function missionsFor(key) {
    const M = window.KexMissions;
    if (!M) return '';
    const routes = M.routesForItem(CAT, state(), key);
    function section(title, entries, empty) {
      return '<h3>' + title + '</h3>' + (entries.length ? '<ul>' + entries.map(m => '<li><a href="' + esc(M.route(m.id, key)) + '">' + esc(m.name) + '</a></li>').join('') + '</ul>' : '<p class="help">' + esc(empty) + '</p>');
    }
    return panel('Mission routes', section('Mission to collect', routes.collect, routes.reason || 'No known collection run.') +
      section('Mission to purchase', routes.purchase, routes.reason || 'No purchase run is available.'));
  }
  function itemPage(key) {
    const it = F.item(CAT, key);
    if (!it) return head('Item unavailable') + '<a href="#/fabricator">Return to fabricator</a>';
    if (variantKey !== it.key) { variantKey = it.key; variant = it.rarity; }
    const owned = F.count(CAT, state(), key);
    const info = it.kind === 'stock' ? '' : '<p>' + esc(it.type) + ' · ' + esc(it.variable ? 'Varies' : it.rarity) +
      (it.unknown ? ' (unknown rarity default)' : '') + ' · <b>' + esc(itemState(it)) + '</b></p>';
    const picker = it.variable ? '<div class="form-row">' + select('fab-variant', 'Variant rarity', optionPairs(F.rarities), chosenRarity(it)) + '</div>' : '';
    const craft = it.kind !== 'stock' && it.rarity !== 'artifact' && !it.protected
      ? panel('Fabrication', picker + ['build', 'learn', 'recycle'].map(kind => jobControl({ kind, key, rarity: chosenRarity(it) },
        { build: 'Build a copy', learn: 'Learn schematic', recycle: 'Recycle for power' }[kind])).join('')) : '';
    // Ship parts explain themselves: what the part is, which jobs take it, and how it gets aboard.
    const part = CAT.items.find(p => p.id === it.key);
    const uses = !part ? [] : CAT.upgrades.filter(u => u.components.some(c => c.options.includes(part.id)) && E.projectStatus(CAT, state(), u.id).state !== 'classified');
    const about = !part ? '' : panel('What this is', '<p>' + esc(part.description || '') + '</p><p class="help">This is a part. It is not a schematic. Get one from a mission below' +
      (it.protected ? '' : ', or learn its schematic and build copies') + ', then install it from the checklist of the job that needs it.</p>' +
      (uses.length ? '<h3>Jobs that need it</h3><ul>' + uses.map(u => '<li><a href="#/' + (u.hull === 'kex' ? 'kex' : 'hangar') + '/' + esc(encodeURIComponent(u.id)) + '">' + esc(u.name) + '</a></li>').join('') + '</ul>' : ''));
    return head(it.name, fmt(owned) + ' held') + info + about + missionsFor(it.key) + craft +
      '<p><a href="#/fabricator">Fabricator</a> · <a href="#/hold">Ship stores</a></p>';
  }
  function sandboxOptions() {
    const q = searchText(sandboxSearch);
    const items = [...F.supplyList(CAT), ...F.list(CAT)].filter(it => searchText(it.name).includes(q)).slice(0, 100);
    return items.map(it => '<option value="' + esc(it.key) + '">' + esc(it.name) + '</option>').join('');
  }
  function sandbox() {
    if (!R.SANDBOX_ENABLED) return head('Sandbox disabled');
    return head('Training sandbox', 'Grants and skipped days are recorded in the ship log. Undo is available.') +
      panel('Practice workshop', '<p>Install the pattern archive and personal replicator in this practice ship to test learning and crew gear.</p>' +
        actButton('sandboxWorkshop', {}, 'Set up practice workshop', E.installed(state(), 'k_pattern_archive') && E.installed(state(), 'k_personal_replicator'))) +
      panel('Open the hangar', '<p>Open the hangar now to look at the shuttle and its repair jobs, without the four-day clearing job.</p>' +
        actButton('sandboxHangar', {}, 'Open the hangar now', E.found(state()))) +
      panel('Grant supplies or an item', '<div class="form-row"><label for="sb-search">Search</label><input class="field" id="sb-search" type="search" value="' + esc(sandboxSearch) +
        '" placeholder="Item or supply"><label for="sb-key">Grant</label><select class="field" id="sb-key">' + sandboxOptions() +
        '</select><label for="sb-qty">Count</label><input id="sb-qty" type="number" value="1" min="1" max="1000000">' +
        '<button data-ui="sb-grant" class="btn">Grant</button></div>') +
      panel('Free a drone berth', '<p>Retire one practice drone to test building a replacement. Its parts are spent. Undo restores the drone.</p>' +
        (state().sim.drones.length ? '<div class="form-row">' + select('sb-drone', 'Practice drone', state().sim.drones.map(d => [d.id, d.id + (d.on ? ' · powered' : ' · off')]), '') +
          '<button data-ui="sb-retire" class="btn">Retire selected drone</button></div>' : '<p>No drones aboard.</p>')) +
      panel('Advance game days', '<div class="form-row"><label for="sb-days">Days</label><input id="sb-days" type="number" min="1" max="' + R.SANDBOX_SKIP_LIMIT +
        '" value="1"><button data-ui="sb-skip" class="btn">Advance days</button></div><p class="help">Daily costs, fabrication and missions run each day.</p>');
  }
  A.registerView('fabricator', fabricator);
  // The old Inventory screen now lives on the Ship stores page.
  A.registerView('inventory', () => { location.replace('#/hold'); return ''; });
  window.KexStoresUI = { panel: inventory };
  A.registerView('item', itemPage);
  A.registerView('sandbox', sandbox);
  A.registerNav('fabricator', 'Fabricator');
  A.registerUI('fab-more', () => { filters.limit += 60; document.getElementById('fab-results').innerHTML = results(); });
  A.registerUI('sb-grant', () => A.act('sandboxGrant', { key: document.getElementById('sb-key').value, qty: Number(document.getElementById('sb-qty').value) }));
  A.registerUI('sb-retire', () => A.act('sandboxRetireDrone', { id: document.getElementById('sb-drone').value }));
  A.registerUI('sb-skip', () => A.act('sandboxSkip', { days: Number(document.getElementById('sb-days').value), seed: Math.random() * 0x100000000 >>> 0 }));
  document.addEventListener('input', ({ target }) => {
    if (target.id === 'fab-search') { filters.search = target.value; filters.limit = 60; document.getElementById('fab-results').innerHTML = results(); }
    if (target.id === 'sb-search') { sandboxSearch = target.value; document.getElementById('sb-key').innerHTML = sandboxOptions(); }
  });
  document.addEventListener('change', ({ target }) => {
    if (target.id === 'fab-picker' && target.value) A.go('item', target.value);
    if (['fab-type', 'fab-rarity'].includes(target.id)) {
      filters[target.id.slice(4)] = target.value; filters.limit = 60; document.getElementById('fab-results').innerHTML = results();
    }
    if (target.id === 'fab-variant') { variant = target.value; A.render(); }
    if (target.id === 'fab-crew') { gearCrew = target.value; A.render(); }
    if (target.id === 'fab-gear') { gearKey = target.value; A.render(); }
  });
})();
