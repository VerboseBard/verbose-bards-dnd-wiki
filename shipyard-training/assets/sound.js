/* Ship ambience and interface tones, synthesized locally after a gesture. On unless the player turns it off (owner 2026-12-23). */
(function () {
  'use strict';
  const KEY = 'kex-training:sound';
  const read = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch (e) { return true; } };
  const write = (v) => { try { localStorage.setItem(KEY, v ? 'on' : 'off'); } catch (e) { /* private mode */ } };
  let on = read(); let ctx = null; let master = null; let amb = null; let gestured = false;

  function ensure() {
    if (!gestured) return null; // browsers only allow audio after a click, tap or key press
    if (ctx) { if (ctx.state !== 'running') ctx.resume().catch(() => {}); return ctx; } // 'suspended', or iOS 'interrupted'
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC(); master = ctx.createGain(); master.gain.value = 1; master.connect(ctx.destination);
    return ctx;
  }
  function tone({ f = 880, f2 = 0, type = 'sine', dur = 0.08, vol = 0.1, delay = 0 }) {
    if (!on || !ensure()) return;
    vol *= 2.4; // loud enough for a phone speaker
    const t = ctx.currentTime + delay; const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.03);
  }
  function brown(seconds) { // soft brown noise
    const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate); const d = b.getChannelData(0); let last = 0;
    for (let i = 0; i < d.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
    return b;
  }
  function whoosh(vol, dur) {
    if (!on || !ensure()) return;
    const t = ctx.currentTime; const s = ctx.createBufferSource(); s.buffer = brown(dur);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 3; bp.frequency.setValueAtTime(400, t); bp.frequency.exponentialRampToValueAtTime(2400, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(bp); bp.connect(g); g.connect(master); s.start(t);
  }
  const fx = {
    click: () => tone({ f: 1400, f2: 1000, type: 'triangle', dur: 0.045, vol: 0.05 }),
    nav: () => tone({ f: 660, f2: 990, dur: 0.07, vol: 0.05 }),
    step: () => { tone({ f: 520, dur: 0.06, vol: 0.06 }); tone({ f: 780, dur: 0.08, vol: 0.05, delay: 0.06 }); },
    open: () => { whoosh(0.06, 0.3); tone({ f: 300, f2: 900, dur: 0.25, vol: 0.035 }); },
    ok: () => [523, 659, 784].forEach((f, i) => tone({ f, dur: 0.18, vol: 0.05, delay: i * 0.07 })),
    err: () => tone({ f: 220, f2: 160, type: 'square', dur: 0.16, vol: 0.03 }),
  };
  // A low engine-room hum: filtered brown noise that breathes slowly, plus a faint 55 Hz drone.
  function ambient(start) {
    if (!start) {
      if (amb && ctx) { const a = amb; amb = null; a.g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.4); setTimeout(() => { try { a.src.stop(); a.o.stop(); a.lfo.stop(); } catch (e) { /* already stopped */ } }, 1500); }
      return;
    }
    if (amb || !ensure()) return;
    const buf = brown(12); const d = buf.getChannelData(0); const M = Math.floor(ctx.sampleRate * 0.25);
    for (let k = 0; k < M; k++) { const i = d.length - M + k; d[i] = d[i] * (1 - k / M) + d[0] * (k / M); } // seamless loop
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; // a phone speaker plays nothing much below 300 Hz
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07; const lfoG = ctx.createGain(); lfoG.gain.value = 90; lfo.connect(lfoG); lfoG.connect(lp.frequency);
    const o = ctx.createOscillator(); o.frequency.value = 55; const og = ctx.createGain(); og.gain.value = 0.15;
    const g = ctx.createGain(); g.gain.value = 0.0001;
    src.connect(lp); lp.connect(g); o.connect(og); og.connect(g); g.connect(master);
    src.start(); o.start(); lfo.start(); g.gain.setTargetAtTime(0.07, ctx.currentTime, 1.2);
    amb = { src, o, lfo, g };
  }

  // ---- Kubix's recorded tutorial lines (assets/voice/lines.js). A line plays only while the step it was read from is
  // unchanged. One player is reused: phones let a player that a tap has started go on to the next line by itself.
  const player = typeof Audio === 'function' ? new Audio() : null; if (player) player.preload = 'auto';
  let wanted = null; let blocked = false;
  const srcHash = (s) => { let h = 2166136261; s = s.replace(/\s+/g, ''); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };
  const line = (id, src) => { const l = (window.KEX_VOICE || {})[id]; return l && l.src === srcHash(src) ? l : null; };
  function setBlocked(v) { if (blocked === v) return; blocked = v; window.dispatchEvent(new Event('kex-voice')); }
  function playWanted() {
    if (!player || !on || !wanted) return;
    const l = wanted; player.src = 'assets/voice/' + l.file + '?h=' + l.audio; player.volume = 1;
    const p = player.play();
    if (p) p.then(() => { if (wanted === l) setBlocked(false); }).catch((e) => { if (wanted === l && e && e.name === 'NotAllowedError') setBlocked(true); });
  }
  function stopVoice() { wanted = null; setBlocked(false); if (player) player.pause(); }
  function speak(id, src) { const l = line(id, src); if (!l) { stopVoice(); return; } if (player) player.pause(); wanted = l; playWanted(); }
  // Held back until the first tap: any tap that is not a button of its own starts the line.
  document.addEventListener('click', (e) => { if (blocked && !(e.target.closest && e.target.closest('button, a'))) playWanted(); }, true);
  document.addEventListener('visibilitychange', () => { if (!player || !wanted) return; if (document.hidden) player.pause(); else if (on && !player.ended && player.currentTime > 0) player.play().catch(() => {}); });

  function setOn(v) {
    on = !!v; write(on);
    if (on) { ensure(); ambient(true); fx.ok(); playWanted(); } else { ambient(false); setBlocked(false); if (player) player.pause(); }
    window.dispatchEvent(new Event('kex-sound')); // lets the top bar redraw its Sound button
  }
  // Browsers only allow sound after a click or tap: a remembered "on" starts at the first one.
  const wake = () => {
    gestured = true;
    if (on) { ensure(); ambient(true); }
    document.removeEventListener('pointerdown', wake, true); document.removeEventListener('keydown', wake, true);
  };
  document.addEventListener('pointerdown', wake, true); document.addEventListener('keydown', wake, true);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && on && ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); });
  document.addEventListener('click', (e) => { if (on && e.target.closest && e.target.closest('button, a, .zone, .node')) fx.click(); }, true);
  window.addEventListener('hashchange', () => { if (on) fx.nav(); });

  window.KexSound = { on: () => on, toggle: () => setOn(!on), fx, speak, stopVoice, srcHash, voice: () => ({ file: wanted && wanted.file, blocked, playing: !!player && !!wanted && !player.paused, player }) };
})();
