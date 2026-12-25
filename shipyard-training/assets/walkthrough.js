/* Kex Shipyard Training: Kubix's walkthrough.
   Same format as the live shipyard's tour (site/public/assets/tour.js): chapters made of steps; each step opens a
   screen, spotlights one real thing on it and explains it. Opening cards fill the middle of the screen.
   Two differences, both from PLAN-kubix-tutorial-2026-12-05.md:
   1. "Do" steps. The whole training app is already a practice ship, so on a do step the spotlit control is live:
      the player presses the real button and the walkthrough moves on by itself. Everything else stays blocked.
   2. Voice: recorded lines in assets/voice (made in ship-system/voice/training). An edited step goes quiet until re-recorded.
   Numbers come from the catalog and the rules file, never typed into the script. */
(function () {
  'use strict';
  const APP = window.KexShipyard;
  if (!APP) return;
  const CAT = APP.CAT; const E = APP.E; const fmt = APP.fmt; const R = window.KEX_TRAINING_RULES || {};
  const DONE_KEY = 'kex-training:intro-done';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const storeGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const storeSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } };
  const phone = () => window.innerWidth < 720;
  const st = () => APP.state();
  const HANGAR = 'k_hangar';
  const hangar = () => st().projects[HANGAR];
  const hangarState = () => E.projectStatus(CAT, st(), HANGAR).state;
  // Someone at the hull (or a lost ship) stops the clock, so the lessons that end a day step aside.
  const stopped = () => { const x = st().sim?.threat; return !!x && (x.waiting || !!x.over); };
  const freeWorkers = () => window.KexSim.workersAvailable(st()) + (st().sim.assign[HANGAR] || 0);
  const hangarOpen = () => hangar().status === 'installed';
  // A panel is found by its heading, so the script does not depend on panel order.
  const panel = (title) => () => $$('#view section.panel, #view .panel').find((p) => { const h = $('h2', p); return h && h.textContent.trim().toLowerCase().startsWith(title.toLowerCase()); });
  const all = (sel) => () => $$(sel);

  function numbers() {
    const s = st(); const p = E.power(CAT, s, 'kex'); const h = CAT.upgrades.find((u) => u.id === HANGAR);
    const draw = p.draw.total;
    return {
      charge: fmt(p.charge), draw: fmt(draw), base: fmt(E.index(CAT).hull.kex.baseDailyPu), daysLeft: draw > 0 ? fmt(Math.floor(p.charge / draw)) : 'many',
      perChunk: fmt(E.puPerChunk(CAT)),
      hPu: fmt(h.pu), hDays: fmt(h.days), need: fmt(window.KexSim ? window.KexSim.dronesNeeded(CAT, HANGAR) : 3),
      undo: fmt(R.UNDO_LIMIT || 10), day: fmt(s.day),
    };
  }

  // ---- the script ------------------------------------------------------------------------------------------
  // step: { title, text(v), route, target (selector, or a function returning an element or a list of them), splash,
  //         overlay (leave an open pop-up alone), when() (skip the step if false), enter(mem), act: { done(mem), hint } }
  const TOUR = { who: 'kubix', label: 'KUBIX · TRAINING', title: 'Kubix walks you through the ship', chapters: [
    { name: 'This is Kubix', steps: [
      { splash: true, route: '#/bridge', title: 'This is Kubix', nextLabel: 'Start the tutorial',
        text: () => `<p>This is Kubix. I am the mind of the Kex.</p><p>The ship is grounded and running on what is left in my reserve. You are going to get me working again.</p><p>This is a practice ship. Nothing you do here touches the real one, so try anything.</p>` },
      { splash: true, route: '#/bridge', title: 'How a day works',
        text: () => `<p>Nothing happens until you press <b>Next day</b>.</p><p>Each day I spend power to stay alive. Each day your drones work and your crew travels.</p><p>So every day you choose: who works, who goes out, and what you feed me.</p>` },
      { splash: true, route: '#/bridge', title: 'What I need from you',
        text: () => `<p>Three things keep me going.</p><p><b>Power.</b> I drain a little every day, and nothing refills it until you repair more of me.</p><p><b>Parts.</b> Every repair has a list. Your crew goes out and brings them home.</p><p><b>Hands.</b> Drones do the building. A job needs enough of them.</p><p>When I am short of something, press <b>Get it</b> and I will show you where to find it.</p>` },
      { splash: true, route: '#/bridge', title: 'Your first job',
        text: () => `<p>Start with the hangar. The way in is half cleared and something is behind the wreckage. I cannot see what.</p><p>I will walk you through it. You can skip this, and every lesson stays under the <b>Tutorial</b> button.</p>` },
    ] },
    { name: 'The console', steps: [
      { route: '#/bridge', target: '.nav', title: 'A copy of my refit board',
        text: () => `These tabs are my refit board.<br><br><b>Bridge</b> is the overview. <b>Kex</b> is my three decks. <b>Hangar</b> is the sealed bay. <b>Upgrades</b> is every job I know of. <b>Ship stores</b> is what is aboard. <b>Codex</b> explains the rules. <b>Log</b> keeps the record.` },
      { route: '#/bridge', target: '.training-nav', title: 'Your four tools',
        text: () => `These four are yours to work with.<br><br><b>Crew</b>: your people and your drones. <b>Fabricator</b>: what I can build. <b>Missions</b>: where you send the crew to fetch what I need. <b>Defence</b>: whether anyone can find us.` },
      { route: '#/bridge', target: '#resources', title: 'The readouts',
        text: () => `This strip is always on screen. It shows the treasury, raw ether, refined disks, fabrication kits, my reserve, and what I can read of the hangar.<br><br>If a number here is red, something is running out.` },
      { route: '#/bridge', target: all('#banner, [data-ui="office"]'), title: 'Practice only',
        text: () => `The amber strip is the reminder: this is a practice save, kept in this browser.<br><br><b>Office</b> holds the save tools. There you can start over, download your save, or put one back.` },
    ] },
    { name: 'Power', steps: [
      { route: '#/bridge', target: '.res.hullres.ether', title: 'Now everything costs',
        text: (v) => `This is my reserve: <b>${v.charge} PU</b> right now.<br><br>The fog that used to feed me is gone. Every light, every drone and every repair is paid for out of this number.` },
      { route: '#/bridge', target: '.res.ether:not(.hullres)', title: 'Power units',
        text: (v) => `Raw ether is fuel. One chunk is worth <b>${v.perChunk} PU</b> once it is loaded into me.<br><br>Sitting in Ship stores it does nothing. Load it from <b>Ship stores</b>, or feed it straight into a job.` },
      { route: '#/crew', target: panel('Spell power'), title: 'Nothing fills it by itself yet',
        text: () => {
          const sim = window.KexSim;
          const mage = sim.casterStatus(st(), 'mage');
          const terms = mage.slots.map((count, i) => `${fmt(count)} × ${fmt(sim.slotPu(i + 1))}`).join(' + ');
          const today = mage.home ? `His unused slots are worth <b>${fmt(mage.puLeft)} PU</b> today.` :
            `He is ${mage.member.status === 'injured' ? 'recovering from an injury' : 'away'} and cannot power the ship today.`;
          return `You choose which spell slots to give me. Each slot gives <b>${fmt(R.SLOT_PU_PER_LEVEL)} PU per level</b>.<br><br>Take the ship mage. Count his slots at each level, starting with level one. A fresh set gives <b>${terms} = ${fmt(mage.puFull)} PU</b>. ${today}<br><br>Any available caster aboard can contribute. Slots refresh each morning in training.`;
        } },
      { route: '#/crew', target: panel('Drones'), title: 'What drains it',
        text: (v) => `I draw <b>${v.base} PU</b> a day just to stay alive.<br><br>Every powered drone adds 1 PU a day, working or idle. Power a drone down when it has nothing to do.<br><br>Today that comes to <b>${v.draw} PU</b> a day.` },
      { route: '#/crew', target: panel('Power each day'), title: 'Reading the day',
        text: (v) => `This panel adds it up: what comes in, what goes out, and what is left tonight.<br><br>At today's rate the reserve lasts about <b>${v.daysLeft} days</b>. When I reach zero, work stops.` },
    ] },
    { name: 'Days', steps: [
      { route: '#/bridge', target: '.chip.day', title: 'The day counter',
        text: (v) => `It is <b>day ${v.day}</b>. Nothing on this ship moves until a day passes. You can look at every screen and change your mind for free.` },
      { route: '#/bridge', target: '[data-ui="next-day"]', title: 'Next day', when: () => !stopped(), enter: (m) => { m.day = st().day; },
        act: { done: (m) => stopped() || !!$('.day-check') || st().day > m.day, hint: 'Press <b>Next day</b> now.' },
        text: () => `This button ends the day. Power settles, jobs move forward and crews travel.<br><br>Try it. I will stop you before anything is lost.` },
      { overlay: true, target: '.day-check-list', title: 'Before the day ends', when: () => !!$('.day-check'),
        text: () => `Before a day ends I list what is still undone: idle workers, powered-down drones, unused spell slots, an idle fabricator, crew aboard with no mission, raw ether not loaded.<br><br>Each line has a button that takes you to the right screen.` },
      { overlay: true, target: '[data-ui="next-day-go"]', title: 'End the day anyway', when: () => !!$('.day-check'), enter: (m) => { m.day = st().day; },
        act: { done: (m) => st().day > m.day, hint: 'Press <b>Next day anyway</b>.' },
        text: () => `You can stay and fix those, or go on. For this lesson, go on.` },
      { target: '#toasts', title: 'The day report',
        text: () => `Each new day I report in the corner: how the reserve changed, then one line for every job, with the days it has left or the reason it stood still.` },
      { route: '#/bridge', target: '[data-ui="undo"]', title: 'Undo',
        text: (v) => `A mistake is cheap here. <b>Undo</b> takes back your last change, up to ${v.undo} of them. That includes ending a day.` },
    ] },
    { name: 'Your first job: the hangar', steps: [
      { route: `#/kex/${HANGAR}`, target: '#side .pd-head', title: 'We stopped halfway',
        text: () => (hangarOpen() ? `This was your first job, and it is done. I will use its work order to show you how every job reads.` : `This is the work order for the hangar approach. The crew cleared half of it before the power ran low. The materials are already in place.`) },
      { route: `#/kex/${HANGAR}`, target: '#side .pd-tags', title: 'Its name and state',
        text: () => `Every job shows its state here.<br><br><b>Supplying</b>: it still needs something. <b>Ready</b>: supplied, waiting for workers. <b>Under construction</b>: being built. <b>Online</b>: finished.` },
      { route: `#/kex/${HANGAR}`, target: all('#side .req'), title: 'The supply checklist',
        text: () => `Each line is one thing the job needs. A filled line is ticked.<br><br>A job cannot take workers until every line is filled.` },
      { route: `#/kex/${HANGAR}`, target: '#side [data-ui="get-item"]', title: 'Get it', when: () => !!$('#side [data-ui="get-item"]'),
        text: () => `Beside anything a job is short of you will find <b>Get it</b>.<br><br>It lists the ways to fill that line: what is aboard, and the missions that collect or buy it. Pick one and I open it for you. A back arrow under the header brings you back here.` },
      { route: `#/kex/${HANGAR}`, target: '#side .req:not(.met) .req-actions', title: 'Give it power', when: () => !hangarOpen() && hangarState() === 'funding',
        act: { done: () => hangarState() !== 'funding', hint: 'Press <b>From Kex reserve</b>.' },
        text: (v) => `The hangar is short one thing: <b>${v.hPu} PU</b> of commissioning power.<br><br>You can send it from my reserve, or feed raw chunks straight in.${E.power(CAT, st(), 'kex').charge < E.index(CAT).up[HANGAR].pu ? '<br><br>My reserve is too low for it today. Use raw chunks, or skip this step.' : ''}` },
      { route: `#/kex/${HANGAR}`, target: '#side .assignment', title: 'Put workers on it', when: () => !hangarOpen(),
        act: { done: () => hangar().status === 'building' && (st().sim.assign[HANGAR] || 0) >= (window.KexSim ? window.KexSim.dronesNeeded(CAT, HANGAR) : 3), hint: 'Press <b>+ Worker</b> until the job has its workers.' },
        text: (v) => `A big job needs <b>${v.need} powered workers</b>. With fewer it stands still.<br><br>You do not need to press Start work. A supplied job starts by itself the moment it has its workers.${hangarState() === 'funding' ? '<br><br>It has no power yet, so it cannot take workers. Skip this step for now.' : freeWorkers() < window.KexSim.dronesNeeded(CAT, HANGAR) ? '<br><br>You do not have enough free powered workers today. Skip this step for now.' : ''}` },
      { target: () => $('[data-ui="next-day-go"]') || $('[data-ui="next-day"]'), overlay: true, title: 'Days do the work', when: () => !hangarOpen() && !stopped(),
        act: { done: () => stopped() || hangar().status !== 'building' || hangar().daysLeft <= 1, hint: 'Press <b>Next day</b>, then <b>Next day anyway</b>, until one work day is left.' },
        text: (v) => `The job takes <b>${v.hDays} work days</b>. Each day with its workers and their power is one day done.<br><br>${hangar().status === 'building' ? `It has <b>${fmt(hangar().daysLeft)}</b> left.` : ''} Keep an eye on my reserve while you go.` },
      { target: '#toasts', title: 'When work stalls',
        text: () => `If a job makes no progress, the day report says why. There are only two reasons.<br><br><b>Workers short</b>: not enough powered workers on the job. <b>Power short</b>: I could not pay for the drones that day.` },
      { route: '#/kex', target: '.map-wrap', title: 'Behind the wreckage',
        text: () => (hangarOpen() ? `The bay is open. What was inside is yours to look over.` : `One more day opens the bay. I cannot read what is inside. That last day is yours to press.`) },
      { splash: true, title: 'That is the core of it', choice: 'pause',
        text: () => `<p>Power, a checklist, workers, days. Every job on this ship works the same way.</p><p>I can keep going through the crew, the stores, the fabricator, missions and the long game. Or you can explore, and find the rest under <b>Tutorial</b> when you want it.</p>` },
    ] },
    { name: 'Crew and drones', steps: [
      { route: '#/crew', target: '.crew-roster', title: 'The four of you',
        text: () => `Your crew. Each has a role, and each is <b>Home</b>, <b>On mission</b> or <b>Injured</b>.<br><br>Only people who are home can give spell slots, and only people who are home can be sent out.` },
      { route: '#/crew', target: '.roster-gear', title: 'Gear numbers',
        text: () => `<b>Attack</b>, <b>Defence</b> and <b>Enhance</b> come from a person's gear. Higher numbers raise the odds on missions.<br><br>You make better gear later, at the fabricator.` },
      { route: '#/crew', target: panel('Drones'), title: 'Drones',
        text: () => `<b>Workers</b> build. The <b>defender</b> guards the ship. Each one costs power while it is on.<br><br>Power one down to save its share, and power it up again when there is work.` },
      { route: '#/crew', target: panel('Work assignments'), title: 'Work assignments',
        text: () => `Every job that can use workers is in this list, in two groups.<br><br><b>Ready for workers</b> can be staffed now. <b>Short of resources</b> cannot; pick one and I show what it still needs.` },
      { route: '#/crew', target: () => $('.roster-card a[href^="#/member/"]') || $('.roster-heading'), title: 'One person at a time',
        text: () => `Press a name to open that person's own screen: their spell slots, what they can do today, their gear and their log lines.<br><br>On a wide screen the picker in the top bar does the same.` },
    ] },
    { name: 'Stores and making things', steps: [
      { route: '#/hold', target: '#stores', title: 'Ship stores',
        text: () => `Everything the crew owns, finds, buys or makes is in this one shared store: items aboard, supplies, and crew gear.` },
      { route: '#/hold', target: panel('Load fuel'), title: 'Loading fuel',
        text: (v) => `This is where raw ether becomes power. Choose how many chunks to load. Each one adds <b>${v.perChunk} PU</b> to my reserve.` },
      { route: '#/hold', target: panel('Going rates'), title: 'Metal, not money',
        text: () => `Coins are metal to me. What you pay into a job is melted and used.<br><br>These are the going rates, and the quick way to put fuel or kits on your shopping list.` },
      { route: '#/hold', target: '#shopping', title: 'The shopping list',
        text: () => `Add what a job needs, then press <b>Get it: show missions</b> on a line, or one button for the whole list. I show every run that brings it home.` },
      { route: '#/fabricator', target: panel('Fabricator queue'), title: 'The fabricator',
        text: () => `This is where I make things. I work on one thing at a time, and rarer things take longer.<br><br>The queue at the top shows what is being made and when it will be done.` },
      { route: '#/fabricator', target: '#fab-results', title: 'What LOCKED means',
        text: () => `The list is everything I know exists. A <b>locked</b> item needs its schematic first: I must learn it before I can build it.<br><br>Use the search and the filters above to find one.` },
      { route: '#/hold', target: '#patterns-help', title: 'What a pattern is',
        text: () => `To learn an item I take one copy apart. The copy is destroyed and I keep the recipe.<br><br>After that I can build more of it from materials, power and time. This needs my pattern archive, which is one of the jobs ahead.` },
      { route: '#/hold', target: panel('Material analysis'), title: 'Feed me samples',
        text: () => `I only know the metals and crystals I have been fed. A sample identifies a new material. Enough of it and I learn what it can do for the ship.` },
    ] },
    { name: 'Missions', steps: [
      { route: '#/missions', target: '#mission-results section.panel', title: 'The mission board',
        text: () => `Open a lead to see its requirements. On dungeon-core recovery, going on foot is Extreme. Bringing the repaired disguised wagon makes the extraction Hard and adds its teleport fare.` },
      { route: '#/missions', target: () => { const h = $('h3.mission-sub'); return h ? [h, h.nextElementSibling].filter(Boolean) : null; }, title: 'Supply runs',
        text: () => `Supply runs fetch whatever you choose. You pick the item or the stock on the next screen.` },
      { route: '#/mission/D01', target: panel('Expedition'), title: 'Reading one run',
        text: () => `Each run says where it goes, which roles matter most, and what it brings back.` },
      { route: '#/mission/D01', target: all('[data-ui="mission-crew"]'), title: 'Picking the crew',
        text: () => `Choose who goes. A missing key role costs you odds. Extra people add odds.<br><br>Whoever goes is away from the ship until the run is over.` },
      { route: '#/mission/D01', target: panel('Travel and crew'), title: 'The cost of going',
        text: () => `Pick a caster and look at the spell slots that would leave with them. I count their unused slots today and a fresh set each morning they are still away. Anything they already gave me stays in my reserve.<br><br>Travel days and days on site both count.` },
      { route: '#/mission/D01', target: '[data-ui="mission-send"]', title: 'Coming home',
        text: () => `<b>Send crew</b> starts the run. When they return I give you a report.<br><br>A near miss pays half of any goods, but opens nothing new. A bad miss can leave someone injured.` },
    ] },
    { name: 'The long game', steps: [
      { route: '#/kex', target: '#deckpick', title: 'Three decks',
        text: () => `I have three decks: Command on top, Habitation in the middle, Engineering below. Choose one to see its rooms.` },
      { route: '#/kex', target: '#zchips', title: 'Room by room',
        text: () => `Every room is listed here. Press one to see its jobs. A locked room has nothing you can work on yet.` },
      { route: '#/tree', target: '#tree', title: 'The upgrade tree',
        text: () => `Every job, laid out in tiers. A job sits under the job it needs, and a locked job says <b>Needs:</b> and names it.<br><br>Finish a tier's key jobs and the next tier opens.` },
      { route: '#/tree', target: '.node.st-classified', title: 'Encrypted schematics',
        text: () => `Some of my own schematics are encrypted. I can decode them, but it costs power and days. Open one to see the price.` },
    ] },
    { name: 'Staying hidden', steps: [
      { route: '#/defence', target: panel('Ship systems'), title: 'If the power runs out',
        text: () => `If my reserve runs dry, the cloak goes down first, then the other systems. I will warn you before you spend too much, and ask what to switch off.` },
      { route: '#/defence', target: panel('In the open'), when: () => !!panel('In the open')(), title: 'Staying hidden',
        text: () => `Nobody notices us for the first ${fmt(R.THREAT.GRACE_DAYS)} days. After that, without a cloak, the chance of being found climbs every night. The cloak starts with a mission: <b>Who owns the machines?</b><br><br> Salvagers come first. If they get away and talk, worse follows, and we can lose the ship.<br><br>You can fight or negotiate. Who is aboard decides the odds.` },
      { route: '#/bridge', target: '[data-ui="tutorial"]', title: 'Replay any time',
        text: () => `That is the ship. Every chapter is under <b>Tutorial</b>, and it can explain whichever screen you are on.<br><br>Now get me working again.` },
    ] },
  ] };
  TOUR.steps = [];
  TOUR.chapters.forEach((c, ci) => c.steps.forEach((s) => TOUR.steps.push(Object.assign({ chapter: ci }, s))));
  // Which chapter explains which screen.
  const SCREEN = { bridge: 1, crew: 5, member: 5, hold: 6, fabricator: 6, item: 6, missions: 7, mission: 7, hangar: 4, kex: 8, tree: 8, codex: 1, log: 1, defence: 9 };

  // ---- engine ----------------------------------------------------------------------------------------------
  let idx = -1; let layer = null; let targetEl = null; let inerted = []; let returnFocus = null; let watch = null; let mem = {}; let doneAtEntry = false; let moving = false;
  const active = () => idx >= 0;

  function lockPage(on) {
    inerted.forEach((el) => { el.inert = false; }); inerted = [];
    document.body.classList.toggle('touring', !!on || active());
    if (!on) return;
    inerted = Array.from(document.body.children).filter((el) => el !== layer && !el.classList.contains('tour-menu') && el.tagName !== 'SCRIPT' && !el.inert);
    inerted.forEach((el) => { el.inert = true; });
  }
  const remember = () => { const a = document.activeElement; if (a && a !== document.body && !a.closest('.tour-layer, .tour-menu')) returnFocus = a; };
  function restoreFocus() {
    const back = returnFocus && document.body.contains(returnFocus) ? returnFocus : $('[data-ui="tutorial"]');
    returnFocus = null;
    if (back) setTimeout(() => back.focus({ preventScroll: true }), 50);
  }

  function ensureLayer() {
    if (layer) return layer;
    layer = document.createElement('div');
    layer.className = 'tour-layer';
    layer.innerHTML = `<div class="tour-block"></div><div class="tour-hole"></div>
      <section class="tour-card" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="tour-title">
        <div class="tc-head"><div class="tc-avatar"></div>
          <div><div class="tc-k"></div><div class="tc-chapter"></div></div>
          <button class="tc-x tc-sound" data-tour="sound"></button><button class="tc-x" data-tour="exit" aria-label="Close tutorial">✕</button></div>
        <h3 class="tc-title" id="tour-title"></h3>
        <div class="tc-body"></div>
        <div class="tc-listen" hidden>Tap anywhere to hear me.</div>
        <div class="tc-hint" hidden></div>
        <div class="tc-foot"><span class="tc-count"></span><span class="tc-spacer"></span>
          <button class="btn sm ghost" data-tour="menu">Chapters</button>
          <button class="btn sm" data-tour="back">◂ Back</button>
          <button class="btn sm ghost" data-tour="skip">Skip</button>
          <button class="btn sm" data-tour="explore">I'll explore</button>
          <button class="btn sm primary" data-tour="next">Next ▸</button></div>
      </section>`;
    layer.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tour]'); if (!b) return;
      const a = b.dataset.tour;
      if (a === 'next') show(idx + 1, 1); else if (a === 'back') show(idx - 1, -1);
      else if (a === 'exit' || a === 'skip' || a === 'explore') finish(a === 'explore');
      else if (a === 'menu') menu();
      else if (a === 'sound' && window.KexSound) KexSound.toggle();
    });
    document.body.appendChild(layer);
    soundButton();
    return layer;
  }

  // The page's own Sound button is blocked during a lesson, so the card carries one.
  function soundButton() {
    const b = layer && $('.tc-sound', layer); if (!b) return;
    const S = window.KexSound; b.hidden = !S; if (!S) return;
    const on = S.on(); b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', on ? 'Turn sound off' : 'Turn sound on');
    b.innerHTML = '<svg class="icon" viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/>' + (on ? '<path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>' : '<path d="M16 9l5 6M21 9l-5 6"/>') + '</svg>';
    $('.tc-listen', layer).hidden = !S.voice().blocked;
  }
  window.addEventListener('kex-sound', soundButton); window.addEventListener('kex-voice', soundButton);
  const voiceId = (step) => { const id = step.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); return hangarOpen() && (window.KEX_VOICE || {})[id + '-open'] ? id + '-open' : id; };

  const visible = (el) => { if (!el || !document.body.contains(el)) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  // A step's target as a list of visible elements (one spotlight is drawn around all of them).
  function targets(step) {
    let t = step.target; if (!t) return [];
    if (typeof t === 'function') t = t();
    if (typeof t === 'string') t = $(t);
    const list = (Array.isArray(t) ? t : [t]).filter(visible);
    return list;
  }
  function rectOf(list) {
    let l = Infinity; let t = Infinity; let r = -Infinity; let b = -Infinity;
    list.forEach((el) => { const q = el.getBoundingClientRect(); l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom); });
    return { left: l, top: t, right: r, bottom: b, width: r - l, height: b - t };
  }

  function stopWatch() { if (watch) { clearInterval(watch); watch = null; } }

  function show(i, dir) {
    if (!active() && idx !== -2) return;
    dir = dir || 1;
    // Steps that do not apply right now are passed over in the direction of travel.
    while (i >= 0 && i < TOUR.steps.length && TOUR.steps[i].when && !TOUR.steps[i].when()) i += dir;
    if (i < 0) { i = 0; while (TOUR.steps[i].when && !TOUR.steps[i].when()) i += 1; }
    if (i >= TOUR.steps.length) { finish(true); return; }
    stopWatch();
    idx = i; moving = true;
    const step = TOUR.steps[i];
    if (i === TOUR.steps.length - 1) storeSet(DONE_KEY, '1');
    if (!step.overlay) APP.closeModal();
    ensureLayer();
    if (window.KexSound) KexSound.speak(voiceId(step), step.text.toString());
    if (step.enter) step.enter(mem);
    doneAtEntry = !!(step.act && step.act.done(mem));
    lockPage(!(step.act && !doneAtEntry));
    const needsRoute = step.route && location.hash !== step.route;
    if (needsRoute) location.hash = step.route;
    const at = idx; let tries = 0;
    const attempt = () => {
      if (idx !== at) return;
      if (step.target && !step.splash && !targets(step).length && tries++ < 12) { setTimeout(attempt, 150); return; }
      place(step);
    };
    setTimeout(attempt, needsRoute ? 280 : 30);
  }

  function place(step) {
    const L = ensureLayer();
    const card = $('.tour-card', L); const hole = $('.tour-hole', L);
    const doing = !!(step.act && !doneAtEntry);
    L.classList.toggle('splash', !!step.splash);
    L.classList.toggle('doing', doing);
    $('.tc-avatar', L).innerHTML = window.KexArt ? window.KexArt.avatar(TOUR.who) : '';
    $('.tc-k', L).textContent = TOUR.label;
    $('.tc-chapter', L).textContent = `Chapter ${step.chapter + 1} of ${TOUR.chapters.length} · ${TOUR.chapters[step.chapter].name}`;
    $('.tc-title', L).textContent = step.title;
    $('.tc-count', L).textContent = `${idx + 1} / ${TOUR.steps.length}`;
    $('[data-tour="back"]', L).disabled = idx === 0;
    $('[data-tour="back"]', L).hidden = idx === 0;
    $('[data-tour="skip"]', L).hidden = idx !== 0;
    $('[data-tour="explore"]', L).hidden = step.choice !== 'pause';
    $('[data-tour="menu"]', L).hidden = !!step.splash;
    const nextBtn = $('[data-tour="next"]', L);
    nextBtn.textContent = step.nextLabel || (step.choice === 'pause' ? 'Keep going ▸' : idx === TOUR.steps.length - 1 ? 'Done ▸' : doing ? 'Skip this step ▸' : 'Next ▸');
    nextBtn.classList.toggle('primary', !doing);
    const hint = $('.tc-hint', L);
    hint.hidden = !step.act;
    if (step.act) { hint.innerHTML = doneAtEntry ? 'Done. Press <b>Next</b>.' : `<b>Your turn.</b> ${step.act.hint}`; hint.classList.toggle('done', doneAtEntry); }
    const body = $('.tc-body', L);
    body.innerHTML = step.text(numbers());
    if (!reduceMotion) { body.classList.remove('reveal'); void body.offsetWidth; body.classList.add('reveal'); }
    const list = step.splash ? [] : targets(step);
    targetEl = list[0] || null;
    if (targetEl) {
      const r0 = rectOf(list);
      const pinned = list.some((el) => { for (let n = el; n && n !== document.body; n = n.parentElement) { if (getComputedStyle(n).position === 'fixed') return true; } return false; });
      const inView = r0.top >= 0 && r0.bottom <= window.innerHeight * (phone() ? 0.5 : 1) && r0.left >= 0 && r0.right <= window.innerWidth;
      if (!inView && !(pinned && r0.top >= 0 && r0.bottom <= window.innerHeight)) {
        const instant = reduceMotion || document.hidden || Math.abs(r0.top) > window.innerHeight * 1.5;
        const inline = r0.width > window.innerWidth ? 'start' : 'center';
        if (phone()) {
          const el = targetEl;
          el.style.scrollMarginTop = '14px';
          el.scrollIntoView({ block: 'start', inline, behavior: instant ? 'auto' : 'smooth' });
          setTimeout(() => { el.style.scrollMarginTop = ''; }, 1000);
        } else targetEl.scrollIntoView({ block: r0.height > window.innerHeight * 0.7 ? 'start' : 'center', inline, behavior: instant ? 'auto' : 'smooth' });
      }
      const at = idx;
      setTimeout(() => { if (idx === at) position(step); }, 60);
      setTimeout(() => { if (idx === at) { position(step); moving = false; } }, reduceMotion ? 120 : 420);
    } else {
      hole.style.display = 'none'; $('.tour-block', L).style.clipPath = '';
      card.classList.remove('docked', 'at-top'); card.style.left = ''; card.style.top = ''; card.classList.add('centered');
      moving = false;
    }
    (doing ? card : nextBtn).focus({ preventScroll: true });
    // A do step keeps watching: the screen redraws under it, and it moves on when the job is done.
    if (step.act || step.target) {
      const at = idx;
      watch = setInterval(() => {
        if (idx !== at) { stopWatch(); return; }
        // The spotlit control can move (Next day becomes the button in the end-of-day check): follow it into view.
        const now = targets(step)[0];
        if (now && now !== targetEl) { const q = now.getBoundingClientRect(); if (q.top < 0 || q.bottom > window.innerHeight) now.scrollIntoView({ block: 'end', behavior: 'auto' }); }
        if (!moving) position(step);
        if (doing && step.act.done(mem)) settled(at);
      }, 250);
    }
  }

  // The player did what a do step asked: close the window in the block at once (a second press must not land on
  // whatever is now under it), then move on.
  function settled(at) {
    if (idx !== at || !layer || !layer.classList.contains('doing')) return;
    stopWatch();
    layer.classList.remove('doing'); $('.tour-block', layer).style.clipPath = '';
    lockPage(true);
    const hint = $('.tc-hint', layer); hint.innerHTML = 'Done.'; hint.classList.add('done');
    setTimeout(() => { if (idx === at) show(at + 1, 1); }, 700);
  }
  document.addEventListener('click', () => {
    if (!active() || !layer || !layer.classList.contains('doing')) return;
    const at = idx; const step = TOUR.steps[at];
    setTimeout(() => { if (idx === at && step.act.done(mem)) settled(at); }, 0);
  }, true);

  function position(step) {
    if (!layer) return;
    const card = $('.tour-card', layer); const hole = $('.tour-hole', layer); const block = $('.tour-block', layer);
    const list = step.splash ? [] : targets(step);
    targetEl = list[0] || null;
    if (!targetEl) { hole.style.display = 'none'; block.style.clipPath = ''; card.classList.remove('docked', 'at-top'); card.style.left = ''; card.style.top = ''; card.classList.add('centered'); return; }
    const r = rectOf(list); const pad = 8; const vw = window.innerWidth; const vh = window.innerHeight;
    const L = Math.max(2, r.left - pad); const T = Math.max(2, r.top - pad); const Rr = Math.min(vw - 2, r.right + pad); const B = Math.min(vh - 2, r.bottom + pad);
    hole.style.display = 'block';
    hole.style.left = `${L}px`; hole.style.top = `${T}px`; hole.style.width = `${Math.max(0, Rr - L)}px`; hole.style.height = `${Math.max(0, B - T)}px`;
    // On a do step the block has a window cut in it, so the spotlit control takes the press.
    block.style.clipPath = layer.classList.contains('doing')
      ? `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${L}px ${T}px, ${L}px ${B}px, ${Rr}px ${B}px, ${Rr}px ${T}px, ${L}px ${T}px)` : '';
    if (phone()) {
      card.classList.remove('centered'); card.classList.add('docked'); card.style.left = ''; card.style.top = '';
      card.classList.toggle('at-top', T > vh * 0.42); // the thing is low on the screen: the card goes to the top
      return;
    }
    card.classList.remove('centered', 'docked', 'at-top');
    const cw = card.offsetWidth; const ch = card.offsetHeight; const gap = 16;
    let top; let left;
    if (B + gap + ch < vh) top = B + gap;
    else if (T - gap - ch > 0) top = T - gap - ch;
    else { top = Math.max(gap, Math.min(vh - ch - gap, T)); left = Rr + gap + cw < vw ? Rr + gap : L - gap - cw > 0 ? L - gap - cw : Math.max(gap, vw - cw - gap); }
    if (left === undefined) left = Math.max(gap, Math.min(vw - cw - gap, r.left + r.width / 2 - cw / 2));
    top = Math.max(gap, Math.min(vh - ch - gap, top));
    card.style.left = `${left}px`; card.style.top = `${top}px`;
  }

  function teardown() {
    stopWatch(); idx = -1; targetEl = null; if (window.KexSound) KexSound.stopVoice();
    if (layer) { layer.remove(); layer = null; }
    lockPage(false);
  }

  function finish(completed) {
    const first = !storeGet(DONE_KEY);
    storeSet(DONE_KEY, '1');
    teardown(); closeMenu(true);
    document.body.classList.remove('touring');
    if (first && !completed) hint(); else { restoreFocus(); waitingNews(); }
  }

  // Reports and attacks hold back while the tutorial is open; show them once it closes.
  function waitingNews() { if (!document.querySelector('.modal-back') && window.KexMissionUI) window.KexMissionUI.showReport(); }

  function begin(chapter) {
    if (!layer) remember();
    closeMenu(true);
    mem = {};
    idx = -2; // starting
    const i = TOUR.steps.findIndex((s) => s.chapter === (chapter || 0));
    show(i < 0 ? 0 : i, 1);
  }

  function menu() {
    if (active()) remember();
    teardown(); closeMenu(true);
    if (!returnFocus) remember();
    const here = SCREEN[(location.hash.match(/^#\/([a-z]+)/) || [])[1] || 'bridge'];
    const back = document.createElement('div');
    back.className = 'modal-back tour-menu';
    back.innerHTML = `<section class="panel modal" role="dialog" aria-modal="true" aria-label="Tutorial chapters"><div class="panel-head"><h2>Tutorial</h2><button class="btn sm icon-only ghost" data-tour-menu="close" aria-label="Close">✕</button></div>
      <div class="panel-body"><div class="form-row" style="margin-bottom:12px"><button class="btn primary" data-tour-menu="chapter" data-c="0">Play from the beginning</button>
        ${here !== undefined ? `<button class="btn" data-tour-menu="chapter" data-c="${here}">Explain this screen</button>` : ''}</div>
        <div class="tour-chapters">${TOUR.chapters.map((c, i) => `<button class="pcard" data-tour-menu="chapter" data-c="${i}"><div class="pd-icon"><b>${i + 1}</b></div><div><div class="p-name">${c.name}</div><div class="p-sub">${c.steps.length} step${c.steps.length > 1 ? 's' : ''}</div></div></button>`).join('')}</div></div></section>`;
    back.addEventListener('click', (e) => {
      if (e.target === back) { closeMenu(); return; }
      const b = e.target.closest('[data-tour-menu]'); if (!b) return;
      if (b.dataset.tourMenu === 'close') closeMenu(); else begin(Number(b.dataset.c));
    });
    document.body.appendChild(back);
    lockPage(true);
    const f = back.querySelector('.btn.primary'); if (f) f.focus();
  }
  function closeMenu(keep) {
    const open = $$('.tour-menu');
    open.forEach((m) => m.remove());
    if (open.length && !keep) { lockPage(false); document.body.classList.remove('touring'); restoreFocus(); }
  }

  // Skipped on a first visit: one small card that points at the Tutorial button.
  let hintLayer = null;
  function closeHint() { if (!hintLayer) return; hintLayer.remove(); hintLayer = null; restoreFocus(); waitingNews(); }
  function placeHint() {
    const btn = $('[data-ui="tutorial"]'); if (!hintLayer || !btn) return;
    const r = btn.getBoundingClientRect(); const hole = $('.tour-hole', hintLayer); const card = $('.tour-card', hintLayer);
    hole.style.cssText = `display:block;left:${r.left - 5}px;top:${r.top - 5}px;width:${r.width + 10}px;height:${r.height + 10}px`;
    const w = card.offsetWidth; const left = Math.max(12, Math.min(window.innerWidth - w - 12, r.left + r.width / 2 - w / 2));
    card.style.left = `${left}px`; card.style.top = `${r.bottom + 14}px`;
  }
  function hint() {
    if (!$('[data-ui="tutorial"]')) return;
    hintLayer = document.createElement('div');
    hintLayer.className = 'tour-layer tour-hint';
    hintLayer.innerHTML = `<div class="tour-block"></div><div class="tour-hole"></div>
      <section class="tour-card" role="dialog" aria-modal="true" aria-label="Tutorial button">
        <div class="tc-body">Every lesson is here when you want it.</div>
        <div class="tc-foot"><span class="tc-spacer"></span><button class="btn primary" data-tour="ok">OK</button></div>
      </section>`;
    hintLayer.addEventListener('click', (e) => { if (e.target.closest('[data-tour="ok"]') || !e.target.closest('.tour-card')) closeHint(); });
    document.body.appendChild(hintLayer);
    placeHint();
    $('.btn', hintLayer).focus();
  }

  document.addEventListener('keydown', (e) => {
    if (hintLayer) { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); closeHint(); } return; }
    const m = $('.tour-menu');
    if (m && !active()) {
      if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); closeMenu(); return; }
      if (e.key !== 'Tab') return;
      const f = $$('button:not([disabled])', m); if (!f.length) return;
      const first = f[0]; const last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      else if (!m.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      return;
    }
    if (!active()) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); finish(false); }
    else if (e.key === 'ArrowRight') show(idx + 1, 1);
    else if (e.key === 'ArrowLeft') show(idx - 1, -1);
    else if (e.key === 'Tab' && layer && !layer.classList.contains('doing')) { // keep focus inside the card
      const f = $$('button:not([disabled]):not([hidden])', layer); if (!f.length) return;
      const first = f[0]; const last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      else if (!layer.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    }
  }, true);
  const again = () => { if (hintLayer) placeHint(); if (active() && layer && !moving) position(TOUR.steps[idx]); };
  window.addEventListener('resize', again);
  window.addEventListener('scroll', again, { passive: true });

  APP.registerUI('tutorial', () => menu());
  window.KexTour = { start: begin, menu, active, steps: () => TOUR.steps, chapters: () => TOUR.chapters, targets, index: () => idx, voiceId, DONE_KEY };

  // First visit: the walkthrough opens once the shell has drawn.
  const start = APP.start;
  APP.start = function () {
    const out = start.apply(this, arguments);
    if (!storeGet(DONE_KEY)) Promise.resolve(window.KexTitle && window.KexTitle.done).then(() => setTimeout(() => begin(0), 300));
    return out;
  };
})();
