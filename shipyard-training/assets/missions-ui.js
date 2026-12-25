/* Crew dispatch, travel estimates, the return strip and expedition reports. */
(function () {
  'use strict';
  const app = window.KexShipyard;
  const M = window.KexMissions;
  const F = window.KexFabrication;
  const { CAT: cat, S, esc, fmt } = app;
  const E = window.KexEngine;
  const rules = window.KEX_TRAINING_RULES;
  const tiers = ['easy', 'medium', 'hard', 'extreme'];
  const roles = { captain: 'Captain', sergeant: 'Sergeant', rabbit: 'Rabbit', mage: 'Mage' };
  let draftKey = '', draft = {}, difficulty = 'all', phrase = '';
  const link = (url, title) => '<a class="btn sm" href="' + esc(url) + '">' + esc(title) + '</a>';
  const choice = (value, label, selected) =>
    '<option value="' + esc(value) + '"' + (value === selected ? ' selected' : '') + '>' + esc(label) +
    '</option>';
  const tidy = (t) =>
    String(t || '').replace(
      /\{(type|rarity|town|material|creature|reagent|craft|site)\}/g,
      (
        _,
        k,
      ) => ({
        type: 'item',
        rarity: 'requested',
        town: 'town',
        material: 'metal',
        creature: 'beast',
        reagent: 'reagent',
        craft: 'workshop',
        site: 'ruin',
      }[k]),
    ).replace(/\bitem item\b/g, 'item').replace(/\b([Aa]) item\b/g, '$1n item');
  const title = M.title;
  function formRow(label, field, values, selected) {
    return '<label class="field">' + esc(label) + ' <select data-mission-select="' + field + '">' +
      values.map((v) => choice(v, v, selected)).join('') + '</select></label>';
  }
  let openOnly = false;
  function card(m, t) {
    const n = S.state.sim.missions.done[m.id] || 0;
    const locks = M.locks(cat, S.state, m);
    return '<a href="' + M.route(m.id) + '"' + (locks.length ? ' class="locked"' : '') + '><b>' +
      esc(tidy(m.name)) + '</b><span>' +
      esc(m.roles.map((r) => roles[r]).join(' · ') || 'Any crew') + ' · ' +
      (m.approaches ? 'Extreme on foot · Hard with repaired wagon' : m.tiers ? 'varies by item' : fmt(rules.FOOT_DAYS[t]) + ' game days on foot') +
      (n ? ' · completed ' + fmt(n) : '') + '</span>' +
      (locks.length ? '<span class="mission-lock">Locked · needs ' + esc(tidy(locks.join(', '))) + '</span>' : '') +
      '</a>';
  }
  function groupsHtml() {
    let open = 0, total = 0;
    const groups = tiers.map((t) => {
      if (difficulty !== 'all' && t !== difficulty) return '';
      const matches = M.list().filter((m) =>
        (m.difficulty === t || (difficulty !== 'all' && Object.values(m.approaches || {}).some(a => a.difficulty === t))) &&
        (!phrase || (m.id + ' ' + tidy(m.name) + ' ' + tidy(m.area)).toLowerCase().includes(phrase))
      );
      total += matches.length;
      const isOpen = (m) => !M.locks(cat, S.state, m).length;
      open += matches.filter(isOpen).length;
      const shown = openOnly ? matches.filter(isOpen) : matches;
      if (!shown.length) return '';
      // Named jobs first; the supply runs that work for any chosen item sit in their own block.
      const named = shown.filter((m) => !m.tiers), supply = shown.filter((m) => m.tiers);
      const grid = (list) => '<div class="mission-links">' + list.map((m) => card(m, t)).join('') + '</div>';
      return '<section class="panel"><h2>' + t[0].toUpperCase() + t.slice(1) + ' · ' + fmt(shown.length) + '</h2>' +
        (named.length ? grid(named) : '') +
        (supply.length
          ? '<h3 class="mission-sub">Supply runs · pick the item on the next screen</h3>' + grid(supply)
          : '') + '</section>';
    }).join('');
    return '<p class="help">' + fmt(open) + ' of ' + fmt(total) + ' missions open now.</p>' +
      (groups || '<p>No matching missions.</p>');
  }
  function missionList() {
    return '<section class="page"><div class="page-head"><div><h1>Missions</h1><p class="lede">Choose an expedition, then assign its crew.</p></div></div><div class="panel form-row">' +
      formRow('Difficulty', 'difficulty', ['all', ...tiers], difficulty) +
      '<form data-mission-search><label>Search <input type="search" name="q" value="' + esc(phrase) +
      '" placeholder="Name or location"></label> <button class="btn sm">Search</button></form>' +
      '<button class="btn sm" data-ui="mission-open-only" aria-pressed="' + openOnly + '">' +
      (openOnly ? 'Showing open only · show all' : 'Show open only') + '</button></div>' +
      '<div id="mission-results">' + groupsHtml() + '</div></section>';
  }
  function setup(sub) {
    const [id, key = ''] = sub.split('~');
    const m = M.index.get(id);
    if (!m) return null;
    if (draftKey !== sub) {
      draftKey = sub;
      const item = key ? M.targets(cat, key) : null;
      const options = M.tiersFor(cat, m, key);
      const tier = options.includes(item?.rarity) ? item.rarity : (options[0] || '');
      draft = {
        id,
        target: key,
        rarity: tier,
        type: m.types?.includes(item?.type) ? item.type : m.types?.[0] || '',
        town: m.shuttle === 'only' ? 'Fort Victory' : 'Sin',
        shuttle: m.shuttle === 'only',
        approach: '',
        flightRoute: 'known',
        crew: [],
        donorSearch: '',
      };
    }
    return m;
  }
  function donorField(m) {
    if (!['T04', 'T10'].includes(m.id) || draft.target) return '';
    const q = draft.donorSearch.trim().toLowerCase();
    const available = F.list(cat).filter((i) =>
      i.name.toLowerCase().includes(q) && !i.protected && (i.variable || Object.hasOwn(m.tiers, i.rarity))
    ).slice(0, 35);
    return '<fieldset><legend>Donor item</legend><form data-donor-search><label>Find item <input name="q" type="search" value="' +
      esc(q) +
      '"></label> <button class="btn sm">Find</button></form><label>Donor <select data-mission-select="target"><option value="">Choose an item</option>' +
      available.map((i) => choice(i.key, i.name, '')).join('') + '</select></label></fieldset>';
  }
  function approachFields(m) {
    if (!m.approaches) return '';
    const missing = E.wagonRepairsLeft(cat, S.state).map(u => u.name);
    const buttons = Object.entries(m.approaches).map(([id, option]) =>
      '<button type="button" class="btn' + (draft.approach === id ? ' primary' : '') +
      '" data-ui="mission-approach" data-id="' + esc(id) + '" aria-pressed="' + (draft.approach === id) + '">' +
      esc(option.label) + ' · ' + esc(option.difficulty) + '</button>'
    ).join('');
    return '<fieldset><legend>Core recovery approach</legend><div class="form-row">' + buttons + '</div>' +
      (draft.approach ? '<p>' + esc(m.approaches[draft.approach].description) + '</p>' : '<p>Choose who carries the core out.</p>') +
      (!S.state.hulls.shuttle.found ? '<p class="help">Open the hangar to reach the wagon.</p>' : '') +
      (missing.length ? '<p class="help">For the wagon approach, finish ' + esc(missing.join(', ')) + '.</p>' : '') +
      (draft.approach === 'wagon' ? '<p><b>Wagon fare: ' + fmt(rules.WAGON_FARE_GP) + ' gp</b> for the round trip, paid when they leave.</p><p class="help">This is a practice price. Your GM sets the real one. The party’s passes cover travelers, not the wagon.</p>' : '') +
      '</fieldset><p class="help">Commission either inverse-core recipe to fly a known ley tether under ship power. The ley-tether interferometer finds other tethers and follows Unity’s lines. Extended off-line flight needs the orbital refit and draws heavily on the reserve.</p>';
  }
  function estimate(m, p) {
    if (m.approaches && !draft.approach) return '<button class="btn primary" data-ui="mission-send" disabled>Send crew</button>';
    const t = p.trip, gear = p.gear;
    const eligibility = p.errors.filter((e) => !e.startsWith('Select at least'));
    const timing = t.shuttle ? fmt(p.travelHours) + ' travel hours' : fmt(p.travelHours / 24) + (p.travelHours === 24 ? ' travel day' : ' travel days');
    const trip = '<p><b>' + esc(timing) + ' + ' + fmt(p.siteDays) + ' ' + (p.siteDays === 1 ? 'day' : 'days') + ' on site</b></p><p>' + fmt(p.odds) + '% success · ' +
      fmt(p.rations) + ' rations' + (p.price ? ' · ' + fmt(p.price) + ' gp paid now' : '') +
      (t.shuttle ? ' · ' + fmt(p.pu) + ' PU from reserve · ' + fmt(p.linePu) + ' PU from the line' : '') + '</p>';
    const power = p.spellPower;
    let slotNote = draft.crew.length ? 'No available caster in the selected crew.' : 'Choose crew to see which spell slots would go with them.';
    if (power.names.length) {
      const tripPower = power.today + power.perMorning * power.laterMorningsAway;
      slotNote = esc(power.names.join(', ')) + ' · unused slots worth ' + fmt(power.today) + ' PU today.';
      if (power.laterMorningsAway) {
        const mornings = power.laterMorningsAway === 1 ? 'the next morning' : 'each of the next ' + fmt(power.laterMorningsAway) + ' mornings';
        slotNote += ' Their slots refresh for ' + fmt(power.perMorning) + ' PU on ' + mornings + ' while away.';
      }
      slotNote += ' Leaving now puts up to ' + fmt(tripPower) + ' PU in spell slots out of reach of the ship until the crew returns.';
    }
    const odds = '<p class="help">Base ' + fmt(p.baseOdds) + '%' +
      (p.extra ? ' · crew +' + fmt(p.extra) : '') + (gear ? ' · gear +' + fmt(gear) : '') +
      (p.cert ? ' · dealer +' + fmt(p.cert) : '') + (p.missing.length
        ? ' · ' + esc(
          p.missing.map((k) => roles[k]).join(', '),
        ) + ' missing −' + fmt(p.missing.length * rules.MISSING_ROLE_PENALTY)
        : '') +
      (p.attention ? ' · ambush risk −' + fmt(p.attention) : '') + '.</p>';
    return trip + odds + '<p class="help">' + slotNote +
      (t.shuttle ? ' This flight can draw attention.' : '') + '</p>' +
      (eligibility.length ? '<ul>' + eligibility.map(e => '<li>' + esc(e) + '</li>').join('') + '</ul>' : '') +
      (window.KexThreatUI?.missionNote(p.trip?.days) || '') +
      '<button class="btn primary" data-ui="mission-send" ' + (p.errors.length ? 'disabled' : '') + '>Send crew</button>';
  }
  function mission(sub) {
    const m = setup(sub || '');
    if (!m) {
      return '<section class="page"><h1>Unknown mission</h1>' + link('#/missions', 'All missions') +
        '</section>';
    }
    const p = M.preview(cat, S.state, draft),
      t = p.trip,
      item = draft.target ? M.targets(cat, draft.target) : null;
    const needs = m.roles.map((k) => roles[k]).join(', ') || 'Any crew';
    const estimated = M.displayReward(cat, m, t, S.state);
    const crew = Object.entries(S.state.sim.crew).map(([id, c]) => {
      const isAway = c.status !== 'home', selected = draft.crew.includes(id);
      return '<button class="btn ' + (selected ? 'primary' : '') + '" data-ui="mission-crew" data-id="' +
        esc(id) + '" aria-pressed="' + selected + '" ' + (isAway ? 'disabled' : '') + '>' + esc(c.name) +
        ' · ' + esc(roles[id]) + (isAway ? ' · ' + esc(c.status) : '') + '</button>';
    }).join('');
    return '<section class="page"><div class="page-head"><div>' + link('#/missions', 'All missions') +
      '<h1>' + esc(title(m, t)) + '</h1><p class="lede">' + esc(tidy(m.hook)) + '</p></div></div>' +
      '<section class="panel"><h2>Expedition</h2><p>' + esc(tidy(m.area)) + '</p><p>Key roles: ' +
      esc(needs) + '</p><p><b>Success reward</b> · ' + esc(estimated) + '</p></section>' +
      '<section class="panel"><h2>Travel and crew</h2>' + approachFields(m) + donorField(m) +
      (item ? '<p>Target: ' + link('#/item/' + encodeURIComponent(item.key), item.name) + '</p>' : '') +
      '<div class="form-row">' +
      (m.tiers && (!item || item.variable || item.key.startsWith('stock:'))
        ? formRow('Rarity', 'rarity', M.tiersFor(cat, m, draft.target), t.rarity)
        : '') +
      (m.types && !item ? formRow('Item type', 'type', m.types, t.type) : '') +
      ((m.purchase || ['T19', 'T22'].includes(m.id))
        ? formRow('Town', 'town', ['Sin', 'Unity', 'Fort Victory'], t.town)
        : '') +
      '</div>' +
      '<div class="form-row">' + crew + '</div><div class="form-row">' +
      (m.approaches ? '' : m.shuttle === 'yes'
        ? '<button class="btn sm" data-ui="mission-shuttle" aria-pressed="' + t.shuttle + '">' +
          (t.shuttle ? 'Shuttle selected · switch to foot' : 'On foot · use shuttle') + '</button>'
        : '<span>' + (m.shuttle === 'only' ? 'Shuttle required' : 'On foot only') + '</span>') +
      '</div>' +
      (t.shuttle ? '<label class="field">Flight path <select data-mission-select="flightRoute">' +
        choice('known', 'Follow a known ley tether', draft.flightRoute) +
        choice('survey', 'Locate and follow a new tether', draft.flightRoute) +
        choice('offline', 'Fly off-line on reserve power', draft.flightRoute) + '</select></label>' : '') +
      '<div id="mission-estimate" aria-live="polite">' + estimate(m, p) + '</div></section></section>';
  }
  function countdown() {
    const l = S.state?.sim?.missions;
    if (!l) return '';
    const away = l.active.map((t) =>
      '<a href="' + M.route(t.id, t.target) + '">' + esc(title(M.index.get(t.id), t)) + ' · party back in ' +
      fmt(t.left) + ' ' + (t.left === 1 ? 'day' : 'days') + '</a>'
    );
    return away.join(' &nbsp;·&nbsp; ');
  }
  function showReport() {
    if (document.querySelector('.modal-back') || !S.state?.sim?.missions?.reports.length) return;
    const r = S.state.sim.missions.reports[0];
    app.modal(
      '<section class="modal" role="dialog" aria-modal="true" aria-labelledby="return-head"><h2 id="return-head">Crew returned · ' +
        esc(r.result) + '</h2><p>' + esc(r.text) +
        '</p><div class="form-row"><button class="btn primary" data-ui="mission-read" data-sequence="' +
        fmt(r.sequence).replace(/,/g, '') + '">Acknowledge</button></div></section>',
    );
  }
  app.registerUI('mission-read', (b) => {
    const ok = app.act('dismissMissionReport', { sequence: Number(b.dataset.sequence) });
    if (ok) app.closeModal();
  });
  app.registerUI('mission-crew', (b) => {
    const k = b.dataset.id;
    draft.crew = draft.crew.includes(k) ? draft.crew.filter((x) => x !== k) : [...draft.crew, k];
    app.render();
  });
  app.registerUI('mission-open-only', () => {
    openOnly = !openOnly;
    app.render();
  });
  // Typing filters the list at once; the Search button still works.
  document.addEventListener('input', (e) => {
    if (!e.target.closest?.('[data-mission-search]')) return;
    phrase = e.target.value.trim().toLowerCase();
    const box = document.getElementById('mission-results');
    if (box) box.innerHTML = groupsHtml();
  });
  app.registerUI('mission-approach', b => {
    if (!M.index.get(draft.id)?.approaches?.[b.dataset.id]) return;
    draft.approach = b.dataset.id;
    app.render();
  });
  app.registerUI('mission-shuttle', () => {
    draft.shuttle = !draft.shuttle;
    app.render();
  });
  app.registerUI('mission-send', () => {
    if (app.act('sendMission', draft)) {
      draftKey = '';
      app.go('missions');
    }
  });
  document.addEventListener('change', (e) => {
    const k = e.target?.dataset?.missionSelect;
    if (k === 'difficulty') difficulty = e.target.value;
    else if (k === 'target') {
      if (e.target.value) app.go('mission', draft.id + '~' + e.target.value);
      return;
    } else if (['rarity', 'type', 'town', 'flightRoute'].includes(k)) draft[k] = e.target.value;
    else return;
    app.render();
  });
  document.addEventListener('submit', (e) => {
    if (e.target.matches('[data-mission-search]')) phrase = e.target.elements.q.value.trim().toLowerCase();
    else if (e.target.matches('[data-donor-search]')) draft.donorSearch = e.target.elements.q.value;
    else return;
    e.preventDefault();
    app.render();
  });
  window.KexMissionUI = { countdown, showReport };
  app.registerView('missions', missionList);
  app.registerView('mission', mission);
  app.registerNav('missions', 'Missions');
})();
