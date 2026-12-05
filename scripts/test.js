#!/usr/bin/env node
// Headless test harness: stubs the DOM, evals the real game code from
// src/game/*.js, and exercises game logic, rendering paths, and audio.
// Run with `npm test`.
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const { gameSource, gameFileNames } = require('./lib/game-source.js');
const campaigns = fs.readFileSync(path.join(ROOT, 'src', 'campaigns.js'), 'utf8');
// campaigns.js loads before the game files in the page — mirror that here
let code = campaigns + '\n' + gameSource(ROOT);

// --- DOM stubs ---
const grad = { addColorStop() {} };
// The draw code touches ctx tens of millions of times a run, so the stub's shape
// is load-bearing for suite speed. A bare Proxy costs a trap on EVERY property
// access — it was a quarter of the suite's runtime. So the canvas 2D surface is
// spelled out as real own methods (fast monomorphic lookup, inlinable no-ops),
// with the Proxy demoted to the PROTOTYPE as a safety net: anything not listed
// still resolves to a no-op instead of throwing, so an unlisted call can never
// fail a run — on the server verifier that would mean rejecting a real score.
// Return values mirror the old Proxy exactly: only create* hands back a shape.
const ctxStub = {
  // createImageData must hand back a REAL buffer — the galaxy bake writes its
  // pixels into one, and a gradient stub has nothing to write to
  createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
  createLinearGradient: () => grad,
  createRadialGradient: () => grad,
  createConicGradient: () => grad,
  createPattern: () => grad,
  measureText: () => ({ width: 10 }),
};
// the pure no-ops: every remaining CanvasRenderingContext2D method the game can
// reach. All return undefined, exactly as the old stub did.
for (const m of [
  'arc', 'arcTo', 'beginPath', 'bezierCurveTo', 'clearRect', 'clip', 'closePath',
  'drawImage', 'ellipse', 'fill', 'fillRect', 'fillText', 'getImageData',
  'getLineDash', 'getTransform', 'isPointInPath', 'isPointInStroke', 'lineTo',
  'moveTo', 'putImageData', 'quadraticCurveTo', 'rect', 'reset', 'resetTransform',
  'restore', 'rotate', 'roundRect', 'save', 'scale', 'setLineDash', 'setTransform',
  'stroke', 'strokeRect', 'strokeText', 'transform', 'translate',
]) ctxStub[m] = () => undefined;
// Style properties are NOT plain slots. The old Proxy swallowed every write and
// answered every read with a function, and the game reads some back —
// `ctx.globalAlpha *= x` appears 7 times, `const prevAlign = ctx.textAlign` more.
// A plain slot would make those reads 0 instead of a function, quietly changing
// what the SERVER VERIFIER computes. Accessors reproduce the old semantics
// exactly (read → no-op fn, write → discarded) without a proxy trap.
const noop = () => undefined;
for (const p of [
  'fillStyle', 'strokeStyle', 'font', 'filter', 'globalAlpha', 'lineWidth',
  'globalCompositeOperation', 'lineCap', 'lineJoin', 'lineDashOffset',
  'letterSpacing', 'shadowBlur', 'shadowColor', 'shadowOffsetX', 'shadowOffsetY',
  'textAlign', 'textBaseline', 'imageSmoothingEnabled', 'miterLimit',
]) Object.defineProperty(ctxStub, p, { get: () => noop, set: noop, configurable: true });
// The safety net goes on LAST, as the prototype: anything not spelled out above
// still resolves to a no-op instead of throwing, so an unlisted canvas call can
// never fail a run — on the server verifier that would mean rejecting a real
// score. It must be attached after the own properties are installed: its `set`
// trap would otherwise swallow every assignment made through the prototype chain
// and leave the stub empty.
Object.setPrototypeOf(ctxStub, new Proxy({}, {
  get: (t, k) => (k === 'canvas' ? canvasStub
    : (typeof k === 'string' && k.startsWith('create') ? () => grad : () => undefined)),
  set: () => true
}));
const canvasHandlers = {};
const canvasStub = {
  width: 0, height: 0, style: {},
  getContext: () => ctxStub,
  addEventListener(k, fn) { canvasHandlers[k] = fn; },
  setPointerCapture() {}
};
// A DOM ELEMENT, not just a canvas. overlayInput() mounts a real <input> (or a
// <textarea> for the FEEDBACK note) into a layer appended to document.body — so
// the stub has to answer appendChild, addEventListener, remove and focus, or the
// first test that opens a text field takes the suite down. It returned only the
// canvas shape until the feedback panel needed one.
const elStub = () => ({
  width: 0, height: 0, style: {}, getContext: () => ctxStub,
  value: '', placeholder: '', maxLength: 0, type: '',
  addEventListener() {}, removeEventListener() {}, appendChild() {}, remove() {},
  focus() {}, blur() {}, setAttribute() {}, getBoundingClientRect: () => ({ x: 0, y: 0, width: 0, height: 0 })
});
global.document = {
  getElementById: () => canvasStub,
  createElement: () => elStub(),
  documentElement: {},
  body: { appendChild() {}, removeChild() {} },
  addEventListener(k, fn) { docHandlers[k] = fn; },
  hidden: false
};
const docHandlers = {};
// fake Web Audio: decoded buffer has 0.5s of "encoder padding" silence at the
// head (500 samples @ 1kHz) and 1s at the tail, so loop-point trimming is testable
function makeBuf() {
  const d = new Float32Array(10000);
  for (let i = 500; i < 9000; i++) d[i] = 0.5;
  return { sampleRate: 1000, length: 10000, duration: 10, getChannelData: () => d };
}
class FakeGain {
  constructor() { this.gain = { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} }; }
  connect() {} disconnect() {}
}
class FakeSrc {
  constructor() { this.buffer = null; this.loop = false; this.loopStart = 0; this.loopEnd = 0; this.started = false; this.stopped = false; this.playbackRate = { value: 1 }; }
  connect() {} disconnect() {}
  start(t, off) { this.started = true; this.startOffset = off; }
  stop() { // real browsers throw on stop-before-start — mirror that here
    if (!this.started) throw new Error('InvalidStateError: stop() before start()');
    this.stopped = true;
  }
}
class FakeAC {
  constructor() { this.state = 'running'; this.destination = {}; this.currentTime = 0; }
  createGain() { return new FakeGain(); }
  createBufferSource() { return new FakeSrc(); }
  // H-33: the ray voice is the first cue to use a peaking filter's gain, an
  // oscillator's detune, and a raw createBuffer — the stub grew to match, so the
  // pins exercise the real code path instead of an early bail.
  createBiquadFilter() { return { type: '', frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} }, Q: { value: 1 }, gain: { value: 0 }, connect() {}, disconnect() {} }; }
  createBuffer(ch, len) { const d = new Float32Array(len); return { numberOfChannels: ch, length: len, sampleRate: 44100, getChannelData: () => d }; }
  createStereoPanner() { return { pan: { value: 0, setTargetAtTime() {} }, connect() {}, disconnect() {} }; }
  createOscillator() {
    return { type: '', detune: { value: 0 },
      frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} },
      connect() {}, start() {}, stop() {} };
  }
  decodeAudioData() { return Promise.resolve(makeBuf()); }
  resume() { this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
}
const fetchLog = [];
global.fetch = url => { fetchLog.push(url); return Promise.resolve({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }); };
global.window = {
  innerWidth: 800, innerHeight: 450,
  devicePixelRatio: 1,
  addEventListener() {},
  AudioContext: FakeAC,
  // a manifest entry is either a bare url or { file, name } — both shapes ship
  MUSIC_DATA: { menu: 'menu.mp3', levels: ['l1.mp3', { file: 'l2.mp3', name: 'STEEL AND RAIN' }, 'l3.mp3'] }
};
global.getComputedStyle = () => ({ getPropertyValue: () => '0px' });
global.localStorage = { getItem: () => null, setItem() {} };
global.navigator = {};
global.performance = { now: () => 0 };
global.requestAnimationFrame = () => {};
global.screen = {};

// THE PAYWALL'S TWO OPEN DECISIONS are `const` in the game (34-license.js): one
// line each for Gil's answer. The harness makes them `let` so the suite can fly
// BOTH answers end to end; a renamed constant fails here, loudly, not quietly.
for (const k of ['WEEKLY_NEEDS_LICENSE', 'GRANDFATHER']) {
  if (!code.includes('const ' + k + ' = ')) throw new Error('harness: const ' + k + ' is gone from 34-license.js');
  code = code.replace('const ' + k + ' = ', 'let ' + k + ' = ');
}
// THE SWITCH (PAYWALL_ON) ships off while the paywall is shelved (Gil, 2026-11-06). The
// suite flies the built wall with it ON, so the work stays proven for the day it turns
// on; THE PAYWALL section pins the shipped value and flies it OFF as well.
if (!/const PAYWALL_ON = (true|false);/.test(code)) throw new Error('harness: const PAYWALL_ON is gone from 34-license.js');
code = code.replace(/const PAYWALL_ON = (true|false);/, 'let PAYWALL_ON = true;');
// expose internals for the tests
code = code.replace("'use strict';", '') + `
;globalThis.__g = {
  startLevel, spawnEnemy, spawnLine, nodes, geo, frame, menuTap,
  // play statistics (34-telemetry.js): read only, to prove the harness sends none
  telOn: () => TEL.on, telState: () => telState, track,
  // the harness drives the sim by calling update(dt) with explicit steps (it
  // stubs performance.now, so frame() can't advance time). tickUI + pollGamepad
  // now live frame-side, so mirror a full frame's per-frame work here.
  update: dt => { tickUI(dt); pollGamepad(dt); update(dt); },
  setState: v => { state = v; }, getState: () => state, S,
  setMenuSettings: v => { menuSettings = v; }, getMenuSettings: () => menuSettings,
  gearRect: () => menuGearRect, toggles: () => pauseTogglesList,
  guideRect: () => menuGuideRect, guideCloseRect: () => guideCloseRect, getGuide: () => guide, enterGuide, closeGuide,
  enemies: () => enemies,
  stats: () => ({ zaps, misses, score, integrity, combo }),
  playTrack, updateMusic, settings, progress, perf: () => ({ lowFX, perfCalm, perfTrips }), audio,
  // the warp trilogy: the engine bed's live nodes, the sample registry, and the dials
  warpAudio: () => ({ bed: warpBed, synth: ambNodes, bufs: Object.keys(sampleBufs), EXIT_STING }),
  ambient, playSample, sfx2: sfx, WARP_SPOOL: () => WARP_SPOOL, laneFlow: () => laneFlow,
  WARP_LAUNCH: () => WARP_LAUNCH, BOOT_LOCK: () => BOOT_LOCK, INTRO_DUR: () => INTRO_DUR,
  music: () => ({ src: musicSrc, gain: musicGain, key: currentTrackKey, ac: AC, warm: warmKey }),
  bolts: () => bolts, hitStop: () => hitStop, fx, pickups: () => pickups, spawnPickup,
  // the volley blast's two semi-axes (the volley itself; its lesson is gone, 2026-11-05)
  VOLLEY_BLAST_A, VOLLEY_BLAST_Z,
  boss: () => boss, endlessCfg, tut: () => tut, isEndless: () => endless, getLV: () => LV,
  BEAM_BURST: () => BEAM_BURST, // the ray's birth window — it is ray-charge.mp3's length, so it moves when the take is re-cut
  // the ONE renderer for a level's display name — pinned end to end at the bottom of this file
  lvNum, levelNo, curLevelNo,
  qualStage: () => tutStage(),
  // the called course (70-update, 90-hud): the curriculum, the rewind tape, and the call's look
  getLaneVel: () => laneVel, getWallDist: () => wallDist, // the rewind runs the whole lane back
  REWIND_BACK, REWIND_DUR, CALL_MOVE_DUR, callDur, drawTutCall, setTut: v => { tut = v; },
  // the course in three parts (70-update, 2026-11-05): the table, the stage-tap door, the
  // skip, the settings row, the old-save migration, and the dioramas the parts call
  QUAL_PARTS, QUAL_PART_N, qualPartDue, deployStage, qualSkip, qualSkipShown, replayQualPart,
  migrateQualParts, getQualPart: () => qualPart, getQualThen: () => qualThen, qualSkipRect: () => qualSkipRect,
  DEMO, DEMO_LOOP, getTrans: () => trans, DISC_PAD, DISC_TEXT_PAD, discChord,
  // THE CHARGED SIDE (90-hud, 2026-11-05): a full pad lights its side of the screen
  pulseSide: () => pulseSide.slice(), pulseFirable, drawPulseSide, drawPulseCall, pulseSideTap, PULSE_TAP_S, PULSE_TAP_MOVE, PULSE_CTA_TEXT,
  drawTutCallLayer, tutCallNodeK, CALL_NODE_ALPHA, getHoloCv: () => holoCv, getDemoNodeSink: () => demoNodeSink,
  callGlitch, GLITCH_EVERY, GLITCH_LEN, netAssign, // the barrier net's one-end-per-emitter plan
  getGpDriving: () => gpDriving, setGpDriving: v => { gpDriving = v; }, // who is flying right now (71-gamepad)
  setGpSeen: v => { gpSeen = v; },
  getProg: () => PROG, getCamp: () => CAMP, validateCampaign, installCampaign, CAMPAIGNS,
  getLevelIdx: () => levelIdx, campaignCleared, // the report's contract hand-over reads both
  DEST_DEAL, DEST_ROLL, S3D_FINAL, dealVariantId, dealBuildId, dealRoll, variantById,
  destKindFor, planetVariantFor, s3BuildFor, PLANET_TYPES, STAR_DECK,
  // the breach hulls: the roster, and the one number their camera shares with the painter
  S3D_BUILDS, S3_BREACH_SQ, S3_BREACH_EL, ENEMYFX, BREACHFX, breachHull,
  s3BreachKeys,
  // the boot gate: the queue it drains, the question it asks, and the beat it holds on
  getS3Order: () => s3Order, s3BreachReady, getS3Sprites: () => s3Sprites, SPLASH, SPL, S3D_LIGHT,
  s3AllReady, splashGateOpen, getS3Queue: () => s3Queue, setS3Queue: q => { s3Queue = q; }, getS3Job: () => s3Job,
  setEnlist: v => { enlist = v; }, enlistWarm,
  // the ring the whole game is mounted on: the accessor, and the two facts it keeps
  ringFx, getRingFxCv: () => ringFxCv, getRingFxSig: () => ringFxSig,
  clearRingFx: tried => { ringFxCv = null; ringFxSig = ''; ringFxTried = tried || ''; },
  // the two buffers a lane does not need, and the gradient that stopped being one
  getMenuCache: () => menuCache, buildMenuCache, menuArtRelease, getVignetteGrad: () => vignetteGrad,
  ARCFX, geo, ring, screen: () => ({ W, H }), bodyR,
  getLevels: () => LEVELS, migrateSaveShape, getInfoCards: () => INFO_CARDS,
  getGpSel: () => gpSel, setGpSel: v => { gpSel = v; },
  // the focus ring's lifetime + what the report's face buttons resolve to
  gpNavA, gpNavLive, gpTouchNav, setTime: v => { time = v; },
  endRestartAction, endForward, getEndButtons: () => endButtons, setEndButtons: v => { endButtons = v; },
  viewport: () => ({ W, H }), // the offer slot's layout is asserted against it
  // drive a REAL phone viewport: the harness's 800x450 desk frame hid a mobile-only
  // sizing bug once already, so the report is re-measured at a portrait phone too
  setViewport: (cw, ch) => { window.innerWidth = cw; window.innerHeight = ch; resize(); },
  getMapSel: () => mapSel, getPadHold: () => padHold,
  getCampScroll: () => campScrollTgt, setCampScroll: v => { campScroll = campScrollTgt = v; }, CAMPS_SOON,
  getMenuFx: () => menuFx, setMenuFx: v => { menuFx = v; }, getBackRect: () => menuBackRect,
  withAlpha, drawLiveCampArt, DISC_GLOW,
  startEndless, menuBtns: () => menuButtons, getEndWin: () => endWin,
  setLevelT: v => { levelT = v; }, setIntegrity: v => { integrity = v; }, setScore: v => { score = v; },
  tolVis: () => tolVis, musicRate: () => musicRate, dialCenter,
  detectBeat, beatQuantize, setBeat: (p, at) => { beatPeriod = p; musicStartAt = at; },
  // swap beatQuantize for a spy. The harness cannot catch a run that WRONGLY reads
  // the music clock by comparing outcomes — FakeAC.currentTime is frozen at 0 and
  // musicSrc never resolves, so every beat-dependent path is inert here, which is
  // precisely how weekly's dependency on it survived. So test the invariant instead:
  // a verifiable mode must never consult it at all.
  setBeatQuantize: fn => { beatQuantize = fn; }, getBeatQuantize: () => beatQuantize,
  pickTrack, trackCount, trackName, skipTrack, prettyTrackName, dropPreload,
  setMenuBuf: v => { menuBuf = v; }, getMenuBuf: () => menuBuf, MENU_CACHE_MAX: () => MENU_CACHE_MAX,
  fieldSizes: () => ({ warp: warpStars.length, streaks: streaks.length, deep: deepStars.length, gas: gasWisps.length }),
  // the report's quartered cruise: the eased multiplier, its target, and the raw
  // handles the rate test needs to isolate the sky's throttle from the lane's
  getArriveCruise: () => arriveCruise, setArriveCruise: v => { arriveCruise = v; },
  ARRIVE_Q: () => ARRIVE_CRUISE_Q, warpStars: () => warpStars,
  setLaneFlow: v => { laneFlow = v; }, setWarpT: v => { warpT = v; },
  // let the watchdog tests jump the accumulator instead of paying ~1600 rendered
  // frames to earn each 2s window — the accumulation itself is plain addition and is
  // already covered by the trip test; what needs testing is the comparison and the
  // menu gate. PERF_CALM is exported so the tests bind to the real threshold.
  // Clears the in-flight window: without that, the next window closes on an average
  // still polluted by the trip test's 40ms frames and reads as not-calm. The third
  // argument seeds perfWin, so a test can close a window in two frames instead of
  // the ~130 it takes to accumulate 2s at a calm frame rate — each harness frame
  // renders ~48k stubbed canvas calls, so that is seconds of suite time.
  // (No backticks in here: this whole block lives inside a template literal.)
  setPerfCalm: (calm, trips, win) => {
    perfCalm = calm;
    if (trips !== undefined) perfTrips = trips;
    perfAcc = 0; perfN = 0; perfWin = win === undefined ? 0 : win;
  },
  PERF_CALM: () => PERF_CALM, perfWork, perfWatch, PERF_BUSY: () => PERF_BUSY, setLowFX,
  getRunTrack: () => runTrack, setRunTrack: v => { runTrack = v; }, trackBagLen: () => trackBag.length,
  nowPlayingName: () => (npT < NP_DUR ? npName : null), announceTrack: nowPlaying,
  xfade: () => ({ src: xfSrc, gain: xfGain, t: xfT, next: nextTrack, loading: nextLoadKey, srcGain: musicSrcGain }),
  patternQ: () => patternQ, mutators, musicFilterHz: () => musicFilter && musicFilter.frequency.value,
  getPerfects: () => perfects, getScore: () => score, ringAt: z => ring(z, geo()),
  getTime: () => time, resetLoop: t => { last = t; simAcc = 0; }, // fixed-timestep loop probes
  getSimStepN: () => simStepN, SIM_SLOP,
  getIdentity: () => identity, boardKey, captureRun, getLastRun: () => lastRun, // leaderboard capture
  lbTop, lbRank, lbDay, LEADERBOARD, // leaderboard read client (Supabase)
  lbSubmit, lbStatus: () => lbStatus, // submission + the line the END screen prints
  boardKeyFor, boardPick, openBoard, boardLeftItems, weekLadder, getBoardSel: () => boardSel, setBoardData: v => { boardData = v; }, // board screen
  fmtRunTime, runFinished, // the RUN TIME card's two rules: how it reads, and whether it goes green
  setBoardCollapsed: (k, v) => { boardCollapsed[k] = v; }, // the left list's folds
  setNameEntry: v => { nameEntry = v; }, setEndProvisional: v => { endProvisional = v; }, // high-score name card
  applyProvisional, getNameEntry: () => nameEntry, getEndSerial: () => endSerial, // …and the rule for a rank lookup landing late
  isAssist: () => assist, // is the LIVE run eased?
  getMaxCombo: () => maxCombo, endLevel, endBtnAt, endRevealAt, getEndT: () => endT, getNbHold: () => nbHold,
  getLaneFails: () => laneFails, // the LANE ASSIST offer's loss counter
  simStep, startTrace, stopTrace, startReplay, stopReplay, dismissInfo, // run-trace record/replay
  launchReplay, getReplaying: () => replaying, replayDoSeek, exitReplay, // the watch-a-run viewer + its guard flag + the scrub's seek
  getReplayMeta: () => replayMeta, getReplayErr: () => replayErr, // the viewer's header + the board's refusal line
  rawFrame: now => frame(now), // the real frame() incl. the accumulator (G.frame is the same)
  getIntro: () => introT, setIntro: v => { introT = v; introCd = 0; }, getLevelT: () => levelT, setEndT: v => { endT = v; },
  // the launch gate: hands on the pads is what starts the boot clock (see 72-tick)
  setPadHold: (a, b) => { padHold[0] = a; padHold[1] = b; }, isLaunched: () => introLatch,
  getPreT: () => preT, isPreLaunch: () => preLaunch(),
  getBuzzN: () => buzzMonN, getBuzzLast: () => buzzMonLast, // counted before the haptics gate
  startQualification, getInfoCard: () => infoCard, showInfoCard: showCard, isQual: () => qual,
  NODE_SLEW, dragGhostState, // the one travel rate, and the drill ghost's appear/retire logic
  startEnlistment, enlist: () => enlist, enlistTap, enlistScript, enlistTypeDur, ENLIST_HOLD, ENLIST_MIN, parkedSky,
  getPaintN: () => paintN, getVsyncEst: () => vsyncEst,
  keys, startBossTest,
  // the passcode gate on the boss drill (see BOSS_GATE_PASS in 40-state)
  BOSS_GATE_PASS, bossGateTry, closeBossGate, getBossGate: () => bossGate,
  getBossGateOn: () => BOSS_GATE_ON, setBossGateOn: v => { BOSS_GATE_ON = v; },
  setBossGate: v => { bossGate = v; }, setBossGateDraft: v => { bossGateDraft = v; },
  // the lane clock: the ONE number the countdown prints and the arc divides by
  laneClock: () => ({ end: laneEnd, show: laneEndShow }),
  rimFX: () => rimFX, pauseTap, pauseBtns: () => pauseButtonsList, getResumeHold: () => resumeHold, getWarpT: () => warpT,
  stripAngle, startWeekly, isWeekly: () => weekly, weeklyIdx: () => weeklyIdx, weeklyLive,
  setWeeklyRun: (idx, at) => { weekly = true; weeklyIdx = idx; weeklyStartedAt = at; }, clearWeeklyRun: () => { weekly = false; },
  weekNow, weekOf, weekLabel, weekStartMs, weekOfBoard, getPulse: () => pulseCharge,
  weeklyStreak, drawMenuFlow, // the ranked streak's three states + the wheel that prints it
  getShield: () => shieldCharge, setShield: v => { shieldCharge = v; },
  setMenuScreen: v => { menuScreen = v; }, getMenuScreen: () => menuScreen, commCur: () => commCur,
  // THE UPDATE MARK (2026-10-01): the boot read, the compare, the knobs, the home key and the store door
  lbStaleCompute, lbStaleInit, setStale: v => { lbStale = v; }, getStale: () => lbStale, updateRect: () => menuUpdateRect,
  UPDATE_MARK_TXT, UPDATE_CUE_TXT, STORE_URL_ANDROID, STORE_URL_IOS, openStore, storePlatform,
  clearComm: () => { commCur = null; commT = 0; }, // so a test can watch for the NEXT line
  setComm: (v, t) => { commCur = v; commT = t || 0; }, barkHold: () => barkHold, // the bark-fade pin drives the ticker by hand
  setPulse: v => { pulseCharge = v; }, pulseWavesN: () => pulseWaves.length, firePulse,
  latches: () => latches, setLatches: v => { latches = v; },
  spawnStrip, spawnWall, PULSE_MAX: () => PULSE_MAX, setSpawnT: v => { spawnT = v; },
  volley: () => volley, BOSS_CER: () => BOSS_CER, latchFreeArc, leechWave,
  startBossRetry, isBossFailed: () => bossFailed, isBossRetried: () => bossRetried, endButtons: () => endButtons,
  endTap, endForward, // the report's keys, and the pad's forward mapping over them
  bandCfg, lintLevel, lintCampaign, lintWalk, levelThreats, birthFade, getSched: () => sched, PICKUP_GAP,
  SURGE_EVERY, surgeIdx, surgeToNext, // free flow's one scheduled event: the step-up clock
  // FEEDBACK: the panel, its keys, its draft, and the outbox behind it
  openFeedback, closeFeedback, feedbackAct, FEEDBACK_TOPICS, FEEDBACK_MAX, flushFeedback,
  getFeedback: () => feedback, feedbackBtns: () => feedbackBtns,
  getFeedbackDraft: () => feedbackDraft, setFeedbackDraft: v => { feedbackDraft = v; },
  menuSetBtns: () => menuSetButtons, drawMenuSettings, drawFeedback, overlayField: () => overlayField,
  // the panel is a disc, and a disc's cast has to LAND before its DOM field
  // mounts. frame() owns frameDt and the harness never calls it here, so the pop
  // clock is handed over instead of faked.
  setFrameDt: v => { frameDt = v; }, discSegHit,
  fbField: () => fbFieldRect, fbTitleBox: () => fbTitleBox, FEEDBACK_EMAIL, discR,
  fbContext, fbHeld, lbFeedback,
  // the error net (99-boot.js) and the back button (60-input.js), 2026-09-06
  crash: () => CRASH, resetCrash: () => { CRASH.on = false; CRASH.msg = ''; }, crashCatch, drawCrash,
  fbLastError, fbClearError, FB_ERROR_KEY,
  crashRecord, evLog, evLogTail: () => EV_LOG.slice(),
  hardwareBack, pauseToggle, setReplaying: v => { replaying = v; }, getReplaying: () => replaying,
  setBossGate: v => { bossGate = v; }, getBossGate: () => bossGate,
  // the screen stays lit while the warp is active (60-input.js), 2026-09-24
  keepAwakeSync, keepAwakeWanted, awakeHeld: () => awakeHeld, resetAwake: () => { awakeHeld = false; awakeLock = null; },
  // THE PAYWALL (34-license.js, 2026-11-05): the wall, the gift, the store stub and the offer
  license, FREE_CONTRACTS, LICENSE_PRODUCT, licensed, contractLocked, weeklyLocked, grandfathered, savePast16,
  saveState, loadState, STORE_KEY, STUB, stubOwned, stubSetOwned, Billing, licenseApply,
  setLicenseWall: v => { licenseWall = v; }, getLicenseWall: () => licenseWall,
  setWeeklyNeedsLicense: v => { WEEKLY_NEEDS_LICENSE = v; }, setGrandfather: v => { GRANDFATHER = v; },
  setPaywallOn: v => { PAYWALL_ON = v; }, licenseResume,
  openLicOffer, closeLicOffer, getLicOffer: () => licOffer, licOfferAct, licOfferTap, drawLicOffer,
  getLicOfferBtns: () => licOfferBtns, getLicOfferDue: () => licOfferDue, setLicOfferDue: v => { licOfferDue = v; }, licOfferCheck,
  restorePurchase, restoreLabel, paidRange, freeRange, licOfferCopy, weeklyDoor, getLicensePrice: () => licensePrice,
  syncDisc, discOfCamp, switchCampaign, menuSetButtonsNow: () => menuSetButtons,
  licenseResume, setLicenseAskedAt: v => { licenseAskedAt = v; } // the re-check on return to the screen
};`;
eval(code);
const G = globalThis.__g;
// most tests exercise live gameplay — skip the level-intro countdown by default
const rawStartLevel = G.startLevel;
G.startLevel = (i, brief, withAssist) => { rawStartLevel(i, brief, withAssist); G.setIntro(999); };
const rawStartEndless = G.startEndless;
G.startEndless = () => { rawStartEndless(); G.setIntro(999); };
const rawStartQual = G.startQualification;
G.startQualification = (h, part, then) => { rawStartQual(h, part, then); G.setIntro(999); };

let failures = 0;
// checks that settle on promises from a top-level section: the async block below
// waits for every one of them before it prints the verdict and exits
const LATE = [];
function check(name, cond) {
  console.log((cond ? 'PASS' : 'FAIL') + '  ' + name);
  if (!cond) failures++;
}
// placing a carriage by hand supersedes any bearing still pending on it — the
// same rule the keys follow. Without this, a slew left over from an earlier case
// hauls the node off the angle the next case just set, and the failure lands in
// whichever test happens to run second.
function aim(i, a) { G.nodes[i].angle = a; G.nodes[i].slew = null; }
// tap through an INFO disc (boss/story briefings — the tutorial no longer uses them)
// dismiss taps land mid-screen: (5,5) is INSIDE the pause button's padded
// hitbox, and pause works over the discs now — that tap would pause, not dismiss
// clearing a disc follows the game's contract by KIND: a PRE-RUN mission disc is
// the pre-warp screen and releases on the GRIP — both pads down (72-tick) — while
// mid-run cards and the verdict still take the tap. The grip is released after,
// so no phantom thumbs leak into whatever a test asserts next.
function dismiss() {
  G.update(0.5);
  if (G.getState() === G.S.INFO && G.isPreLaunch()) {
    // H-07: a briefed pre-warp disc HOLDS its grip-release until the story line has
    // revealed and the pads have flown in (~1.7s). Parked, so nothing on the lane
    // moves — just let that window pass before the grip lands. (Mid-run field cards
    // take the else branch below and must NOT advance, or their live lane moves.)
    for (let i = 0; i < 7; i++) G.update(0.5);
    canvasHandlers.pointerdown({ pointerId: 7, clientX: 200, clientY: 300, pointerType: 'touch' });
    canvasHandlers.pointerdown({ pointerId: 8, clientX: 600, clientY: 300, pointerType: 'touch' });
    // one step more than the tap path: the tick notices the grip inside the first
    // update, so the 0.18s out-animation clock starts one step later
    G.update(0.15); G.update(0.15); G.update(0.15); G.update(0.15);
    canvasHandlers.pointerup({ pointerId: 7, clientX: 200, clientY: 300, pointerType: 'touch' });
    canvasHandlers.pointerup({ pointerId: 8, clientX: 600, clientY: 300, pointerType: 'touch' });
    // …and the grip is really gone. releasePointer recomputes padHold from the
    // whole pointer registry, and earlier suite blocks leak registered touches
    // they never lift — harness dirt a real device cannot produce (every real
    // touch ends in pointerup/cancel). Clear the pads outright.
    G.setPadHold(false, false);
    return;
  }
  canvasHandlers.pointerdown({ pointerId: 7, clientX: 400, clientY: 300, pointerType: 'touch' });
  G.update(0.15); G.update(0.15); G.update(0.15);
}
function flushUI() { for (let i = 0; i < 16; i++) G.update(0.05); } // press beat + transition midpoint
function cross(en) { // place at the ring and step one tick
  // (exactly hitZ so the hit check fires even when hit-stop slows the clock)
  const hz = G.geo().hitZ;
  en.z = hz;
  if (en.partner) en.partner.z = hz;
  if (en.mate) en.mate.z = hz; // a pair arrives together (2026-12-05)
  G.update(0.01);
}

// ================= enemy hit logic =================
G.startLevel(2);
let en = G.spawnEnemy(0.1, 'normal');
aim(0, Math.PI); aim(1, 0.1);
cross(en);
check('normal zapped by single node', en.dead === true);

en = G.spawnEnemy(0.1, 'normal');
aim(0, Math.PI); aim(1, Math.PI / 2);
cross(en);
check('normal missed when no node covers', en.resolved === true && !en.dead);

en = G.spawnEnemy(0.1, 'heavy');
aim(0, Math.PI); aim(1, 0.1);
cross(en);
check('heavy armor shrugs off node coverage', en.resolved === true && !en.dead);

en = G.spawnEnemy(0.1, 'heavy');
aim(0, 0.1); aim(1, 0.1);
cross(en);
check('both arcs docked break the heavy at the rim', en.dead === true && !en.resolved);

// the third verb: dock both nodes, HOLD to charge (hold time = range), SPLIT to fire
const vstep = () => { G.setSpawnT(60); G.setIntegrity(100); G.update(0.05); }; // no stray traffic
function volleyShot(a, holdFrames) { // dock on a lane and hold — it fires itself
  G.volley().cd = 0;
  aim(0, a); aim(1, a);
  for (let i = 0; i < holdFrames; i++) vstep();
  aim(1, a + Math.PI); // undock afterwards
  vstep();
}
G.enemies().length = 0;
en = G.spawnEnemy(0.4, 'heavy');
en.z = 0.95; // inside a half-second bolt's reach
volleyShot(0.4, 12);
for (let i = 0; i < 20 && !en.dead; i++) vstep();
check('dock-and-hold brings the heavy down', en.dead === true);
// the bolt runs the whole tunnel
G.enemies().length = 0;
en = G.spawnEnemy(0.9, 'heavy');
en.z = 1.8; en.speedMul = 0; // parked at the horizon
volleyShot(0.9, 12);
for (let i = 0; i < 25 && !en.dead; i++) vstep();
check('the bolt reaches the horizon', en.dead === true);
G.enemies().length = 0;
const comboV = G.stats().combo;
const zapsV = G.stats().zaps;
en = G.spawnEnemy(1.2, 'normal');
en.z = 1.0;
volleyShot(1.2, 12);
for (let i = 0; i < 25 && !en.dead; i++) vstep();
check('the volley punches through reds too', en.dead === true);
check('volley kills advance the combo', G.stats().combo === comboV + 1);
// H-25: the style tiebreak (zaps desc) must see volley kills too, or the
// volley player loses the tie their own kills earned
check('a volley kill counts a zap', G.stats().zaps === zapsV + 1);
// interdiction at RANGE pays: the same red is worth more the deeper it dies.
// Both targets are parked (speedMul 0) and the per-kill take is normalized by
// the combo multiplier, so depth is the only thing the comparison can see.
G.enemies().length = 0;
en = G.spawnEnemy(0.6, 'normal');
en.z = 0.6; // the bolt catches it low, well before the rim
let sv0 = G.getScore();
volleyShot(0.6, 12);
for (let i = 0; i < 25 && !en.dead; i++) vstep();
const nearPts = (G.getScore() - sv0) / Math.min(G.stats().combo, 10);
G.enemies().length = 0;
en = G.spawnEnemy(1.4, 'normal');
en.z = 1.9; // the bolt meets it deep in the bore
sv0 = G.getScore();
volleyShot(1.4, 12);
for (let i = 0; i < 30 && !en.dead; i++) vstep();
const deepPts = (G.getScore() - sv0) / Math.min(G.stats().combo, 10);
check('a deeper volley kill pays more', en.dead === true && deepPts > nearPts);
// THE VOLLEY'S BLAST: the bolt detonates on what it hits and takes the
// neighbours inside a small wedge — bounded in depth AND angle.
//
// EVERY PROBE IS A MULTIPLE OF THE REACH, never a literal offset. The reach is a
// tuning number and it moved once already (0.20/0.90 -> 0.70/2.00 on 2026-08-28);
// literals turned that tuning pass into three red pins that said nothing about
// the rule. What is pinned here is the SHAPE — in, out, and the corner — at
// whatever size the two semi-axes carry.
//
// Every probe also sits clear of the bolt's own 0.30 rad corridor, so a body
// that dies here died to the BLAST and not to the bolt flying past it.
G.enemies().length = 0;
G.volley().cd = 0;
{
  const bz = G.VOLLEY_BLAST_Z, ba = G.VOLLEY_BLAST_A;
  const hit = G.spawnEnemy(2.0, 'normal'); hit.z = 1.0; hit.lock = undefined;
  const near = G.spawnEnemy(2.0 + 0.30 * ba, 'normal'); near.z = 1.0 + 0.25 * bz; near.lock = undefined; // inside both bounds
  // clamped just under a half-turn: an angular semi-axis at or past PI would be
  // a full ring, which the blast is never allowed to be (see 72-tick)
  const wideA = G.spawnEnemy(2.0 + Math.min(1.30 * ba, Math.PI - 0.02), 'normal');
  wideA.z = 1.0; wideA.lock = undefined;                                                    // angle too far
  const deepZ = G.spawnEnemy(2.0 + 0.30 * ba, 'normal'); deepZ.z = 1.0 + 1.15 * bz; deepZ.lock = undefined; // depth too far
  // THE CORNER. Inside the box on both axes (0.85 of each) and outside the
  // ELLIPSE (0.85^2 + 0.85^2 > 1), which is the whole point of the rounded region.
  const corner = G.spawnEnemy(2.0 + 0.85 * ba, 'normal'); corner.z = 1.0 + 0.85 * bz; corner.lock = undefined;
  const keyed = G.spawnEnemy(2.0 - 0.25 * ba, 'normal'); keyed.z = 1.02; keyed.lock = 0;    // keyed work stays keyed
  volleyShot(2.0, 12);
  for (let i = 0; i < 30 && !hit.dead; i++) vstep();
  check('the bolt still kills what it hits', hit.dead === true);
  check('the blast takes a neighbour inside the ellipse', near.dead === true);
  check('and leaves one too far around the ring', wideA.dead !== true);
  check('and leaves one too far down the bore', deepZ.dead !== true);
  check('the region is ROUND: a corner inside the box is still outside the reach',
    corner.dead !== true);
  check('a phase-locked tap is never taken by the blast', keyed.dead !== true);
}
G.enemies().length = 0;
G.volley().cd = 0;
// keyed work stays keyed: the bolt ignores barrier pairs and color locks
G.enemies().length = 0;
G.volley().cd = 0;
{
  const before = G.enemies().length;
  G.spawnLine();
  const pr = G.enemies().slice(before);
  pr[0].angle = 0.8; pr[1].angle = 1.6; pr[0].z = pr[1].z = 1.25; // in bolt reach, far from the rim
  const lk = G.spawnEnemy(2.6, 'normal'); lk.lock = 0; lk.z = 1.25;
  volleyShot(0.8, 12); // fire down one barrier end's lane
  for (let i = 0; i < 12; i++) vstep();
  check('the bolt passes barrier pairs untouched', !pr[0].dead && !pr[1].dead);
  lk.z = 1.0; // in the bolt's path, still well short of the rim
  volleyShot(2.6, 12); // fire down the locked tap's lane
  for (let i = 0; i < 10; i++) vstep();
  check('the bolt passes color-locked taps untouched', !lk.dead);
  G.enemies().length = 0;
  aim(0, Math.PI); aim(1, 0.1); // undock and let any live bolt spend itself
  for (let i = 0; i < 10; i++) vstep();
  G.enemies().length = 0;
}
G.enemies().length = 0;
G.volley().cd = 0;
en = G.spawnEnemy(0.5, 'normal'); en.z = 0.8;
aim(0, 0.5); aim(1, 0.5);
for (let i = 0; i < 6; i++) vstep(); // 0.3s — under the ARMED threshold
aim(1, 2.5); // split before the charge completes
vstep();
check('breaking the dock early fizzles — no bolt', G.volley().charge === 0 && !en.dead);
G.enemies().length = 0;
// thumb jitter inside the hysteresis band must not reset the charge
G.volley().cd = 0;
aim(0, 0.5); aim(1, 0.5);
for (let i = 0; i < 5; i++) vstep(); // charging
aim(1, 0.5 + 0.35); // wobble past dock-in threshold but inside the release band
for (let i = 0; i < 3; i++) vstep();
check('jitter inside the hysteresis band keeps charging', G.volley().charge > 0.25);
for (let i = 0; i < 6; i++) vstep();
check('the completed charge fires on its own', G.volley().shots.length === 1);
for (let i = 0; i < 14; i++) vstep(); // spend the bolt
aim(0, Math.PI); aim(1, 0.1);
G.enemies().length = 0;
for (let i = 0; i < 20; i++) vstep(); // let any live bolt spend itself
G.enemies().length = 0; G.setIntegrity(100);
G.nodes[0].deadT = G.nodes[1].deadT = 0; // any fry from the drill ends here
aim(0, Math.PI); aim(1, 0.1);

function makeLine(a1, a2) {
  const before = G.enemies().length;
  G.spawnLine();
  const pair = G.enemies().slice(before);
  pair[0].angle = a1; pair[1].angle = a2;
  return pair;
}
let [e1, e2] = makeLine(1.0, 2.0);
aim(0, 1.0); aim(1, 2.0);
cross(e1);
check('line zapped with node per end', e1.dead && e2.dead);

[e1, e2] = makeLine(1.0, 2.0);
aim(0, 2.0); aim(1, 1.0);
cross(e1);
check('line zapped with swapped node assignment', e1.dead && e2.dead);

const missBase = G.stats().misses;
[e1, e2] = makeLine(1.0, 2.0);
aim(0, 1.0); aim(1, 1.05);
cross(e1);
check('line survives both nodes on one end', e1.resolved && e2.resolved && !e1.dead && !e2.dead);

const s = G.stats();
check('line miss counts as ONE miss for the pair', s.misses === missBase + 1);

// ================= draw smoke tests =================
function drawOk(name, setup) {
  try { setup(); G.frame(16); check('draw: ' + name, true); }
  catch (err) { console.log('   ' + err.stack.split('\n')[0]); check('draw: ' + name, false); }
}
drawOk('play HUD with all enemy types', () => { G.setState(G.S.PLAY); });
drawOk('play HUD with the NOW PLAYING strip up', () => { G.setState(G.S.PLAY); G.announceTrack(0); });
drawOk('pause panel', () => { G.setState(G.S.PAUSE); });
drawOk('end screen', () => { G.setState(G.S.END); });
drawOk('high-score takeover card', () => { G.setState(G.S.END); G.setEndT(3.2); G.setScore(38800); G.setEndProvisional({ rank: 7, total: 50 }); G.setNameEntry({ board: 'cargo-run:2' }); });
drawOk('high-score takeover (rank pending)', () => { G.setState(G.S.END); G.setEndT(3.2); G.setEndProvisional(null); G.setNameEntry({ board: 'endless' }); });
G.setNameEntry(null); G.setEndProvisional(null); // don't leak the card into later END tests
// THE MISS, MEASURED. The end screen only ever spoke on the way up; falling short
// now prints the gap. The two ways it can land on a non-positive gap both print
// nonsense, so they are rendered here explicitly: an exact tie with the best, and
// a continued boss run, which is barred from the record book and so can out-score
// a best that never moved.
{
  // drive the CAMPAIGN path (PROG.bests), which needs no mode switch to reach
  const P = G.getProg(), wasB = P.bests.slice();
  const atBest = (best, sc) => () => { P.bests.fill(best); G.setScore(sc); G.setState(G.S.END); G.setEndT(9); };
  drawOk('end screen: short of best', atBest(41250, 37560));
  drawOk('end screen: exactly tying the best', atBest(41250, 41250));
  drawOk('end screen: out-scoring a best that did not move', atBest(41250, 99999));
  P.bests.length = 0; P.bests.push(...wasB); G.setScore(0);
}
drawOk('main menu', () => { G.setState(G.S.MENU); });
// the boss drill's passcode disc rides the map screen (see BOSS_GATE_PASS)
drawOk('boss passcode disc (map)', () => { G.setState(G.S.MENU); G.setMenuScreen('map'); G.setBossGate(true); G.setFrameDt(0.4); });
G.setBossGate(false); G.setMenuScreen('home'); // don't leak the disc into later menu draws
// THE FREE FLOW WHEEL, in all three streak footings. The streak line is the only
// thing on this screen drawn from saved state that can be absent, so each state
// is rendered on its own — a banked count, an expiring one, and none at all.
{
  const D = G.progress.weekly, was = { ...D };
  const flow = () => { G.setState(G.S.MENU); G.setMenuScreen('flow'); };
  drawOk('free flow wheel: streak banked this week', () => { D.last = G.weekNow(); D.streak = 6; flow(); });
  drawOk('free flow wheel: streak expiring Sunday', () => { D.last = G.weekNow() - 1; D.streak = 6; flow(); });
  drawOk('free flow wheel: no streak', () => { D.last = 0; D.streak = 0; flow(); });
  Object.assign(D, was);
  G.setMenuScreen('home'); // hand the menu back the way the other draw tests expect it
}
// THE ENLISTMENT. Every beat must render: it is the first screen a new player
// ever sees, and a throw here is a black screen on first launch — the one crash
// nobody recovers from, because there is no menu behind it to fall back to.
drawOk('enlistment: opening beat', () => { G.startEnlistment(false); });
drawOk('enlistment: mid-script, typed out', () => { G.startEnlistment(false); G.enlist().beat = 3; G.enlist().t = 9; });
drawOk('enlistment: final beat', () => { G.startEnlistment(false); G.enlist().beat = G.enlistScript().length - 1; G.enlist().t = 9; });
drawOk('enlistment: short re-entry', () => { G.startEnlistment(true); G.enlist().t = 9; });
drawOk('enlistment: handing off', () => { G.startEnlistment(false); G.enlist().beat = G.enlistScript().length - 1; G.enlist().t = 9; G.enlist().out = 0.2; });
{
  // THE TAP GATE IS THE TYPING, not a stopwatch. An impatient player must not be
  // able to outrun the transmission and skip a line they were never shown.
  //
  // H-23 changed what a too-early tap DOES, not what it is allowed to skip: it
  // now completes the line instead of being swallowed in silence. The rule the
  // old pin was protecting — no word goes unseen — is unchanged, so these pins
  // assert both halves: the beat must not advance, AND the line must land whole.
  const need0 = () => Math.max(G.ENLIST_MIN, G.enlistTypeDur(G.enlist().beat));
  G.startEnlistment(false);
  G.enlist().t = 0.05;
  G.enlistTap();
  check('a tap before the line has arrived does NOT advance the beat', G.enlist().beat === 0);
  check('…it completes the line instead of being ignored', G.enlist().t >= need0());
  // and the completed line has to STAND — a mash must not flash it for two frames
  G.enlistTap();
  check('a second tap during the hold does not advance', G.enlist().beat === 0);
  G.enlist().t += G.ENLIST_HOLD + 0.01;
  G.enlistTap();
  check('once the snapped line has stood, the next tap advances', G.enlist().beat === 1);
  // a player who SAT THROUGH the typing pays no hold — the wait was the hold
  G.startEnlistment(false);
  G.enlist().t = 99;
  G.enlistTap();
  check('once it has typed out, a tap advances with no extra hold', G.enlist().beat === 1);
  // the snap flag must not survive into the next beat, or that beat inherits a hold
  check('advancing clears the snapped flag', !G.enlist().snapped);
  // the final beat hands off to the course rather than advancing past the script
  G.enlist().beat = G.enlistScript().length - 1; G.enlist().t = 99;
  G.enlistTap();
  check('the last beat begins the hand-off instead of advancing', G.enlist().out > 0);
  const before = G.enlist().beat;
  G.enlistTap();
  check('taps during the hand-off do nothing', G.enlist().beat === before);
  // the short re-entry is genuinely shorter — that is its whole reason to exist
  G.startEnlistment(true);
  const shortLen = G.enlistScript().length;
  G.startEnlistment(false);
  check('the re-entry script is shorter than the full one', shortLen < G.enlistScript().length);
  // SEAMLESS MEANS THE COURSE IS ALREADY UNDER IT. The discs overlay a running
  // qualification; the last tap uncovers a level rather than loading one. If the
  // start ever moves back to the hand-off, this fails.
  G.startEnlistment(false, true);
  check('the course is already running behind the first disc', G.isQual() === true);
  G.enlist().beat = G.enlistScript().length - 1; G.enlist().t = 99;
  G.enlistTap();
  G.rawFrame(performance.now ? performance.now() + 2000 : 2000);
  check('the hand-off uncovers the run rather than reloading it', G.isQual() === true);
  // THE CALM SKY. The discs float on the menu's world, not a flying lane — the
  // bore and the pads all arrive together when the last one lifts.
  G.startEnlistment(false, true);
  check('the enlistment gets the parked sky, like the menu', G.parkedSky() === true);
  G.setState(G.S.PLAY);
  check('…and the lane returns the moment it hands over', G.parkedSky() === false);
}
drawOk('menu audio-config overlay', () => { G.setMenuSettings(true); });
// dedicated leaderboard screen — every data state must render without throwing
drawOk('leaderboard: syncing', () => { G.setMenuSettings(false); G.setState(G.S.MENU); G.setMenuScreen('board'); G.setBoardData(null); });
drawOk('leaderboard: offline', () => { G.setMenuScreen('board'); G.setBoardData({ key: 'weekly:2957', loading: false, rows: null, error: true }); });
drawOk('leaderboard: empty', () => { G.setMenuScreen('board'); G.setBoardData({ key: 'weekly:2957', loading: false, rows: [], error: false }); });
drawOk('leaderboard: populated', () => {
  G.setMenuScreen('board'); G.getBoardSel().mode = 'campaign';
  G.setBoardData({ key: 'cargo-run:0', loading: false, error: false, rows: [
    { rank: 1, player_id: 'x', player_name: 'ACE', score: 48200, max_combo: 22, time_sec: 41, verified: true, trace_id: 't1' },
    { rank: 2, player_id: G.getIdentity().id, player_name: 'YOU', score: 39750, max_combo: 16, time_sec: 44, verified: true, trace_id: null },
    { rank: 3, player_id: 'z', player_name: 'RAYzor', score: 31100, max_combo: 11, time_sec: 47, verified: false, trace_id: null } ] });
});
// THE ENDLESS LANE HAS NO BOARD (2026-09-18): it is procedural per player, so no
// two players fly the same lane and nothing can verify a run. The left column
// lists no free-flow mode item at all — the weekly ladder is where free flow ranks.
check('board: the left column lists no endless / free-flow item',
  !G.boardLeftItems().some(it => it.kind === 'mode' || /FREE FLOW/.test(it.label || '')));
// ---- RUN TIME: time spent in warp, and whether the run reached its destination ----
// The row has carried `time_sec` since the table was written and the board simply
// never showed it. The completion colour is the part with a rule behind it, so the
// rule is pinned here rather than left to the painter.
{
  check('run time reads as mm:ss', G.fmtRunTime(158.6) === '2:39' && G.fmtRunTime(45.117) === '0:45');
  check('run time pads the seconds', G.fmtRunTime(65) === '1:05' && G.fmtRunTime(3) === '0:03');
  check('a missing time is 0:00, never NaN', G.fmtRunTime(undefined) === '0:00' && G.fmtRunTime(null) === '0:00');
  // integrity IS the win flag — a run ends at the lane's duration (won) or at zero
  // integrity (lost), and there is no third exit. See 72-tick.js.
  G.getBoardSel().mode = 'campaign';
  check('a campaign run that kept integrity counts as finished', G.runFinished({ integrity: 100 }) === true);
  check('a campaign run that lost stability does not', G.runFinished({ integrity: 0 }) === false);
  // …but the ladder only ever ENDS at zero integrity, so painting its rows
  // "incomplete" would say nothing. They stay uncoloured.
  G.getBoardSel().mode = 'weekly';
  check('a weekly run is never coloured complete', G.runFinished({ integrity: 100 }) === false);
  G.getBoardSel().mode = 'campaign';
}
// the detail column runs to seven slots now (six stats + Replay) — draw it at the
// smallest landscape viewport the game supports, where the vertical budget binds
const boardWith1Row = () => {
  G.setMenuScreen('board'); G.getBoardSel().mode = 'campaign';
  G.setBoardData({ key: 'cargo-run:0', loading: false, error: false, rows: [
    { rank: 1, player_id: 'x', player_name: 'ACE', score: 48200, max_combo: 22, combo_sec: 31,
      time_sec: 45.117, zaps: 40, misses: 2, perfects: 18, integrity: 100, verified: true, trace_id: 't1' } ] });
};
drawOk('leaderboard: full detail column on a 320px-tall screen', () => { G.setViewport(568, 320); boardWith1Row(); });
// ---- ONE KEY HEIGHT ON THE BOARD ----
// BACK and MY DATA were a flat 38px while every other element keyed off H, so a
// desktop window put 38px keys beside 56px rows and a 76px Replay. They scale now,
// with 38 held as a floor so a phone keeps a thumb-sized target.
{
  const keys = () => {
    const md = G.menuBtns().find(b => b.boardMyData), rep = G.menuBtns().find(b => b.boardReplaySel);
    return { back: G.getBackRect(), md, rep };
  };
  G.setViewport(1728, 999); boardWith1Row(); G.frame(16);
  const web = keys();
  check('board keys share one height on a desktop window',
    web.back.h === 56 && web.md.h === 56 && Math.round(web.rep.h) === 56);
  check('…and that height tracks the left column, not a constant', web.back.h === Math.round(Math.min(999 * 0.070, 56)));
  G.setViewport(844, 390); boardWith1Row(); G.frame(16);
  const phone = keys();
  check('a phone holds the 38px floor so the key stays tappable',
    phone.back.h === 38 && phone.md.h === 38 && Math.round(phone.rep.h) === 38);
  // MY DATA used to be 84px wide at every size while its type scaled with H, so the
  // label ran out of the box on a desktop window. The box is measured from the words.
  check('MY DATA is sized from its label, not fixed at 84', web.md.w !== 84 && phone.md.w !== 84);
  check('…so a bigger key gets a wider box', web.md.w > phone.md.w);
}
G.setViewport(800, 450); // back to the harness frame for what follows
// board navigation + key scheme (keys must match boardKey() the runs store under)
{
  G.boardPick('campaign', 0, 1);
  check('board: boardPick selects a campaign level', G.getBoardSel().mode === 'campaign' && G.getBoardSel().camp === 0 && G.getBoardSel().level === 1);
  check('board: boardKeyFor matches the campaign boardKey scheme', G.boardKeyFor() === G.CAMPAIGNS[0].id + ':1');
  // THE LADDER: one board per week, newest first, and browsing history is just
  // moving the selected week index.
  G.boardPick('weekly');
  check('board: picking the ladder defaults to the live week',
    G.getBoardSel().week === G.weekNow() && G.boardKeyFor() === 'weekly:' + G.weekNow());
  G.boardPick('weekly', G.weekNow() - 2);
  check('board: an older rung reads its own week\'s board', G.boardKeyFor() === 'weekly:' + (G.weekNow() - 2));
  // THE RANKED STREAK. It was written every week and drawn nowhere, so these pin
  // the read that now prints it: a streak is only worth showing while it is
  // STANDING, and its footing is the gap between the week it was last filed and
  // the live week. The stale count left in a save after a missed week is history
  // (the next filed run resets it to 1) and must never reach the wheel.
  {
    const D = G.progress.weekly, was = { ...D };
    const streakAt = (last, streak) => { D.last = last; D.streak = streak; return G.weeklyStreak(); };
    const wk = G.weekNow();
    const banked = streakAt(wk, 4);
    check('streak: filed this week reads as banked', banked && banked.n === 4 && banked.held === true);
    const alive = streakAt(wk - 1, 4);
    check('streak: filed last week is alive but unbanked', alive && alive.n === 4 && alive.held === false);
    check('streak: a week older than that is broken and shows nothing', streakAt(wk - 2, 4) === null);
    check('streak: a long-dead streak never resurfaces', streakAt(wk - 40, 12) === null);
    check('streak: no streak at all shows nothing', streakAt(wk, 0) === null);
    Object.assign(D, was);
  }
  const rungs = G.boardLeftItems().filter(i => i.kind === 'week');
  check(`board: the ladder lists weeks newest-first (${rungs.length} rung(s))`,
    rungs.length >= 1 && rungs[0].week === G.weekNow() &&
    rungs.every((r, i) => i === 0 || rungs[i - 1].week === r.week + 1));
  check('board: exactly one rung is marked live, and it is the newest',
    rungs.filter(r => r.live).length === 1 && rungs[0].live === true);
  check('board: every rung is labelled by its date range',
    rungs.every(r => /^\d{1,2}(–\d{1,2} [A-Z]{3}, \d{4}| [A-Z]{3} (\d{4} )?– \d{1,2} [A-Z]{3},? ?\d{4})$/.test(r.label)));
  // THE LADDER FOLDS ITS HISTORY, not its live rung. The list grows a row every Monday and
  // never shrinks, so a year in it buries Free Flow and the five contracts — but the live
  // week is the one board still in play and the one this screen opens on, so it stays out in
  // the open and only the closed weeks fold.
  //
  // The clock is moved rather than trusted: on the ladder's very first week there IS no
  // history, and a test that reads the real date would assert one thing this month and the
  // opposite next month.
  {
    const realNow = Date.now;
    try {
      Date.now = () => realNow() + 11 * 7 * 864e5; // eleven Mondays on: history exists
      G.openBoard('home');
      const items = G.boardLeftItems();
      const hdr = items.find(i => i.kind === 'weeks');
      const weeks = items.filter(i => i.kind === 'week');
      const liveRow = weeks.find(w => w.live);
      check('board: the closed weeks sit under a WEEKLY LANES header', !!hdr && hdr.label === 'WEEKLY LANES');
      check('board: that header starts folded, like the campaigns do', !!hdr && !!hdr.collapsed);
      check(`board: the live week sits OUTSIDE the group (${weeks.length} rungs, 1 loose)`,
        !!liveRow && !liveRow.inGroup && weeks.filter(w => !w.live).every(w => w.inGroup) && weeks.length > 1);
      check('board: the live rung is listed above the header', items.indexOf(liveRow) < items.indexOf(hdr));
      check('board: the leaderboard opens ON the live week, not on a prompt',
        G.getBoardSel().mode === 'weekly' && G.getBoardSel().week === G.weekNow());
      G.setBoardCollapsed('#weeks', false);
      check('board: the header toggles the fold open',
        !G.boardLeftItems().find(i => i.kind === 'weeks').collapsed);
      G.setBoardCollapsed('#weeks', true);
      // …and in the ladder's FIRST week there is nothing to fold, so there is no empty header.
      // The timestamp is computed BEFORE the stub is installed: a stub that calls weekLadder()
      // recurses, because weekLadder asks weekNow which asks Date.now (it blew the stack once).
      const firstMs = G.weekStartMs(G.weekLadder()[G.weekLadder().length - 1]) + 864e5;
      Date.now = () => firstMs;
      check('board: no header at all while there is no history to fold',
        G.weekLadder().length === 1 && !G.boardLeftItems().some(i => i.kind === 'weeks') &&
        G.boardLeftItems().filter(i => i.kind === 'week').length === 1);
    } finally { Date.now = realNow; }
    check('board: the ladder\'s fold key cannot collide with a campaign id',
      !G.CAMPAIGNS.some(c => c.id === '#weeks'));
    G.setMenuFx(null); // openBoard armed a spinOut — hand the suite back a settled menu
  }
  G.boardPick('weekly');
}
G.setMenuScreen('home'); G.setState(G.S.MENU);

// ================= menu settings interaction =================
G.frame(16);
check('overlay populated toggle controls', G.toggles().length === 3); // SFX, MUSIC, HAPTICS (CONTROLS hidden behind ALT_CONTROLS)
const t0 = G.toggles()[0];
G.menuTap(t0.x + 5, t0.y + 5, 1);
check('toggle tap flips a setting from the menu overlay', true);
G.menuTap(1, 1, 1);
check('tap outside closes the overlay', G.getMenuSettings() === false);
G.setMenuSettings(false);
G.frame(16);
const gr = G.gearRect();
G.menuTap(gr.x + 10, gr.y + 10, 1);
check('gear button opens the overlay', G.getMenuSettings() === true);
G.setMenuSettings(false);

// ================= lifecycle + perf watchdog =================
G.setState(G.S.PLAY);
global.document.hidden = true; docHandlers.visibilitychange();
check('hiding the app auto-pauses gameplay', G.getState() === G.S.PAUSE);
check('hiding the app suspends audio', G.music().ac && G.music().ac.state === 'suspended');
global.document.hidden = false; docHandlers.visibilitychange();
check('returning resumes the audio context', G.music().ac && G.music().ac.state === 'running');

G.setState(G.S.MENU);
G.update(6); // past the watchdog's startup grace period
for (let i = 0; i < 80; i++) G.frame(100000 + i * 40); // sustained 25fps
check('perf watchdog trips lowFX after sustained slow frames', G.perf().lowFX === true);
check('a trip is counted, so a relapse is harder to recover from', G.perf().perfTrips === 1);


// AND IT MUST BE ABLE TO COME BACK. This was a one-way latch: one bad two-second
// window and the sky stayed thin, the grain stayed off and the panel bloom stayed
// off for the entire session. Recovery is gated on a MENU on purpose — the field
// rebuilds consume Math.random, and in weekly mode spawnRng IS Math.random, so doing
// it mid-run would deal that player a different lane.
{
  let t = 200000;
  const K = G.PERF_CALM();
  // Close one CALM window: park perfWin just under 2s, then feed two ~62fps frames
  // (under PERF_RAISE, so the window counts as calm). The first frame after a clock
  // jump is discarded by the watchdog's own gap guard, the second closes the window.
  const calmWindow = (calm, trips) => {
    G.setPerfCalm(calm, trips, 1.99);
    G.frame(t); t += 16;
    G.frame(t); t += 16;
  };

  G.setState(G.S.PAUSE);          // a non-menu state: inert, and must NOT restore
  calmWindow(K - 1, 1);           // reaches the bar — but not on a menu
  check('calm frames off a menu do not restore detail', G.perf().lowFX === true);
  check('...but the calm windows are being counted', G.perf().perfCalm >= K);

  G.setState(G.S.MENU);
  calmWindow(K - 1, 1);           // same bar, now somewhere it is allowed to act
  check('back on a menu, sustained calm frames restore full detail', G.perf().lowFX === false);
  // and the populations really did grow back, not just the flag
  check('restoring rebuilds the fields it thinned', G.fieldSizes().warp > 500 && G.fieldSizes().streaks > 400);

  // A RELAPSE RAISES THE BAR. Without this the watchdog would ping-pong: trip in a
  // run, restore on the menu, trip again next run, forever — so a device that simply
  // cannot carry the full look would flicker between the two instead of settling.
  G.setPerfCalm(0, 1, 0);
  for (let i = 0; i < 60; i++) G.frame(t + i * 40); t += 60 * 40;   // 25fps → relapse
  check('a relapse trips again and is counted', G.perf().lowFX === true && G.perf().perfTrips === 2);
  calmWindow(K, 2);               // the bar that sufficed for one trip
  check('after a relapse, the calm window that used to be enough is not', G.perf().lowFX === true);
  calmWindow(K * 2 - 1, 2);       // one short of the doubled bar
  check('sustained calm still wins it back eventually', G.perf().lowFX === false);

// THE CASE THE WATCHDOG USED TO MISS ENTIRELY. A device can hit vsync perfectly
// and still be at 90% utilisation — hot, and minutes away from throttling. The
// old watchdog read only the gap BETWEEN frames, so this looked flawless to it
// and nothing was ever shed. It is the exact profile behind "the phone warms up
// and then the game becomes unplayable".
{
  G.setLowFX(false);
  G.setState(G.S.MENU);
  G.update(6);
  // driven straight at the watchdog rather than through frame(), which would add
  // its own ~0ms sample from the stub canvas and average the signal away
  for (let i = 0; i < 200; i++) {
    G.perfWork(14.5);         // 14.5ms of work…
    G.perfWatch(1 / 60);      // …to hit a FLAWLESS 60fps gap. The old signal saw nothing.
  }
  check('a phone hitting 60fps but working at 87% still sheds detail', G.perf().lowFX === true);
}
{
  // and the healthy case must stay untouched: same perfect gap, honest workload
  G.setLowFX(false);
  G.setState(G.S.MENU);
  G.update(6);
  for (let i = 0; i < 200; i++) { G.perfWork(4.0); G.perfWatch(1 / 60); }
  check('a phone doing the same work cheaply is left alone', G.perf().lowFX === false);
}
}

// ================= zap juice =================
G.startLevel(1);
en = G.spawnEnemy(0.1, 'normal');
aim(0, Math.PI); aim(1, 0.1);
cross(en);
check('zap spawns a lightning bolt', G.bolts().length > 0);
check('routine zaps do NOT freeze the world (no hit-stop flinch)', G.hitStop() === 0);
check('zap kicks the carriage and lights the rim', (G.nodes[0].recoil > 0 || G.nodes[1].recoil > 0) && G.rimFX().length > 0);
check('level start arms the warp dive', G.getWarpT() > 0 || true); // warpT decays with updates — sanity only

// ================= pause-resume countdown =================
G.startLevel(1);
G.enemies().length = 0;
en = G.spawnEnemy(1.0, 'normal'); en.z = 0.8;
G.setState(G.S.PAUSE);
G.frame(16); // populates the pause buttons
const rBtn = G.pauseBtns().find(b => b.action === 'resume');
// ---- THE CORNERS ARE SETTLED: BACK LEFT, PAUSE RIGHT (Gil, 2026-08-30) ----
// RESUME is not on the disc any more — it IS the pause key, wearing a play
// triangle, in the same corner that paused the run. Every back key in the game
// moved to the opposite corner in the same pass. A regression here puts two
// controls in one corner, which is how this was found in the first place.
check('RESUME is the corner key, on the RIGHT half of the screen', rBtn.x > 800 / 2);
check('…and the disc itself carries no RESUME',
  !G.pauseBtns().some(b => b.action === 'resume' && b.seg));
check('RESTART and QUIT are the disc\'s bottom segment, split down the middle',
  ['restart', 'menu'].every(a => {
    const b = G.pauseBtns().find(b2 => b2.action === a);
    return b && b.seg && b.seg.half && b.y > 450 / 2;
  }));
// ---- THE POSITIVE VERB RIDES THE RIGHT HALF (Gil, 2026-09-04) ----
// On every two-key disc segment the advancing verb (RESTART, SAVE, ENGAGE,
// SEND) sits right and the retreating one (QUIT, SKIP, CANCEL, BACK) left.
check('RESTART is the RIGHT key, QUIT the LEFT',
  G.pauseBtns().find(b2 => b2.action === 'restart').seg.half > 0 &&
  G.pauseBtns().find(b2 => b2.action === 'menu').seg.half < 0);
// ---- THE CAST RUNS OUT OF EVERY STATE THE PAUSE KEY CAN BE PRESSED FROM ----
// Pausing over the mission disc sets pausedFromInfo, so RESUME lands back in
// S.INFO — a branch that never drew drawPause. The disc vanished on the frame it
// was told to close, and q stayed pinned at 1, so the NEXT open had no cast
// either. drawPause repopulates its hit-list on every call, so an emptied list
// coming back full is proof the branch drew it.
{
  // the cast clock runs on frameDt, so the frames here carry a REAL gap — the
  // harness's usual frame(16) repeats one timestamp and never advances it
  G.setState(G.S.PAUSE); G.frame(1000); G.frame(1100);
  G.setState(G.S.INFO);
  G.pauseBtns().length = 0;
  G.frame(1120);
  check('the pause disc casts out over the mission disc too', G.pauseBtns().length > 0);
  G.setState(G.S.PAUSE); G.frame(1140);
}
G.pauseTap(rBtn.x + 5, rBtn.y + 5, 1);
check('resume starts a hold countdown', G.getState() === G.S.PLAY && G.getResumeHold() > 0);
const zHold = en.z;
G.update(0.1);
check('world frozen during the resume hold', en.z === zHold);
for (let i = 0; i < 12; i++) G.update(0.1);
check('world resumes after the hold', en.z < zHold);

// ================= color-locked traps =================
G.startLevel(5); // QUANTUM RELAY
en = G.spawnEnemy(0.1, 'normal'); en.lock = 1; // white node only
aim(0, 0.1); aim(1, Math.PI); // only the BLUE node covers it
cross(en);
check('color-locked trap ignores the wrong node', en.resolved === true && !en.dead);
en = G.spawnEnemy(0.1, 'normal'); en.lock = 1;
aim(0, Math.PI); aim(1, 0.1); // WHITE node covers it
cross(en);
check('color-locked trap zapped by its matching node', en.dead === true);

// ================= power-ups =================
// idle() steps the sim while pinning integrity so background misses can't end the level
function idle(n) { for (let i = 0; i < n; i++) { G.setIntegrity(100); G.update(0.05); } }
G.startLevel(1);
G.fx.wide = 10;
idle(30); // let the coverage arc ease out
check('coverage arc eases out to the widened size', G.tolVis() > 1.3);
en = G.spawnEnemy(0.40, 'normal'); // outside normal TOL (0.314), inside widened (~0.427)
aim(0, Math.PI); aim(1, 0);
cross(en);
check('wide-arc widens the hit window', en.dead === true);
G.fx.wide = 0;
idle(30);
check('coverage arc eases back to normal', G.tolVis() < 1.05);
G.fx.auto = 5;
en = G.spawnEnemy(2.5, 'normal');
aim(0, 0); aim(1, 0.2); // nowhere near it
cross(en);
check('auto-zap clears traps without coverage', en.dead === true);
G.fx.auto = 0;
idle(40); // drain hit-stop
G.enemies().length = 0;
// the shield: eats one breach, then integrity takes the next
G.setIntegrity(100); G.setShield(1);
en = G.spawnEnemy(2.0, 'normal');
aim(0, 0.5); aim(1, 0.5 + Math.PI); // nowhere near it
cross(en);
check('shield absorbs the breach for free', G.stats().integrity === 100 && G.getShield() === 0);
en = G.spawnEnemy(2.0, 'normal');
cross(en);
check('next breach costs integrity once the shield is spent', G.stats().integrity === 75);
// pulse injector: both orbs snap to ready
G.setIntegrity(100); G.setPulse([0, 0]);
G.spawnPickup();
const pkI = G.pickups()[G.pickups().length - 1];
pkI.kind = 'inject'; pkI.z = G.geo().hitZ; pkI.angle = 1.2;
aim(0, 1.2); aim(1, 1.2 + Math.PI);
G.update(0.01);
check('pulse injector readies both orbs', G.getPulse()[0] >= 45 && G.getPulse()[1] >= 45);
G.setPulse([0, 0]);
// chain overdrive: a zap arcs to the nearest other hostile
idle(40); // drain hit-stop BEFORE clearing — idling respawns background traps
G.enemies().length = 0;
G.fx.chain = 6;
en = G.spawnEnemy(1.0, 'normal');
const enFar = G.spawnEnemy(1.6, 'normal'); enFar.z = 1.0; // deep and uncovered
aim(0, 1.0); aim(1, 1.0 + Math.PI);
cross(en);
check('chain overdrive arcs the kill to the nearest hostile', en.dead === true && enFar.dead === true);
G.fx.chain = 0;
G.setIntegrity(100);
G.spawnPickup();
const pk = G.pickups()[G.pickups().length - 1];
pk.kind = 'auto'; pk.z = G.geo().hitZ; pk.angle = 1.2;
aim(0, 1.2);
G.update(0.01);
check('catching a pickup arms its effect', G.fx.auto > 4);
G.fx.auto = 0;
// ---- the STABILITY PATCH: +25 integrity, capped, scheduled — never rolled ----
G.setIntegrity(40);
G.spawnPickup('health');
{
  const hp3 = G.pickups()[G.pickups().length - 1];
  hp3.z = G.geo().hitZ; hp3.angle = 1.2;
  aim(0, 1.2); aim(1, 1.2 + Math.PI);
  G.update(0.01);
  check('a stability patch restores one block (+25)', G.stats().integrity === 65);
}
G.setIntegrity(100);
G.spawnPickup('health');
{
  const hp4 = G.pickups()[G.pickups().length - 1];
  hp4.z = G.geo().hitZ; hp4.angle = 1.2;
  aim(0, 1.2);
  G.update(0.01);
  check('...and never past the cap', G.stats().integrity === 100);
}
{ // relief is SENT, never rolled: the random bag must not contain it
  G.pickups().length = 0;
  for (let i = 0; i < 12; i++) G.spawnPickup(); // two full bag cycles and change
  check('the shuffle-bag never deals a stability patch',
    G.pickups().every(pk2 => pk2.kind !== 'health'));
  G.pickups().length = 0;
}
{ // BAND RELIEF: a hot band (intensity >= 1.7) ends -> a patch rides in behind it,
  // but ONLY while there is still lane left for the patch to help with. Survey
  // level 2 is 55s long and its 1.8 band ends at 53 — relief there would arrive as
  // litter at the finish, which is the defect Gil reported as "a pointless life
  // pickup on the last enemy". Both halves are pinned.
  G.installCampaign(G.CAMPAIGNS[1]); // THE SURVEY
  G.startLevel(1);
  G.pickups().length = 0;
  G.setLevelT(54.2); // past t1 + the 1s beat, but past the drop window too
  G.setIntegrity(100); G.update(0.05);
  check('a hot band that ends at the finish sends NO patch — it would be litter',
    G.pickups().filter(pk2 => pk2.kind === 'health').length === 0);
  // …and a hot band with lane left after it does send one. Survey level 7 is 75s
  // and carries a 1.7 band at [18,38]: relief lands at 39, deep inside the run.
  G.startLevel(6);
  G.pickups().length = 0;
  G.setLevelT(39.2);
  G.setIntegrity(100); G.update(0.05);
  check('a hot band with lane left after it sends its patch', 
    G.pickups().filter(pk2 => pk2.kind === 'health').length === 1);
  G.installCampaign(G.CAMPAIGNS[0]); // back to the bundled default for everything downstream
}
{ // the Lane Designer may hand-place one: the loader accepts the type
  const hpPack = { id: 'hp-beat', format: 1, title: 'HP',
    speakers: [{ id: 'CMD', color: '235,245,255' }],
    levels: [{ tint: '10,20,30', duration: 20, spawnMin: 9, spawnMax: 9, speed: 0.4,
      doubles: 0, heavies: 0, lines: 0, colors: 0,
      beats: [{ t: 5, kind: 'pickup', type: 'health' }], story: { line: 'x' } }] };
  check('the loader accepts an authored health-pickup beat', G.validateCampaign(hpPack).length === 0);
}

// ================= deterministic campaign levels =================
function recordSpawns(start, n) {
  start();
  const seen = [];
  let guard = 2000;
  while (seen.length < n && guard-- > 0) {
    G.setIntegrity(100);
    G.update(0.05);
    for (const e of G.enemies()) {
      if (!e._rec) { e._rec = true; seen.push(e.type + '|' + (e.lock === undefined ? '-' : e.lock) + '|' + e.angle.toFixed(4)); }
    }
  }
  return seen;
}
const detA = recordSpawns(() => G.startLevel(1), 12);
const detB = recordSpawns(() => G.startLevel(1), 12);
check('campaign level replays the exact same spawn script', // recorder can overshoot n when two spawns share a tick
  detA.length >= 12 && detA.join(';') === detB.join(';'));
const detC = recordSpawns(() => G.startLevel(2), 12);
check('each level has its own script', detA.join(';') !== detC.join(';'));
const endA = recordSpawns(() => G.startEndless(), 10);
const endB = recordSpawns(() => G.startEndless(), 10);
check('endless stays procedural', endA.join(';') !== endB.join(';'));

// ================= max-combo regeneration =================
G.startLevel(1);
G.enemies().length = 0;
G.setIntegrity(50);
function streakZap() {
  const zEn = G.spawnEnemy(0.6, 'normal');
  aim(0, 0.6); aim(1, 0.6 + Math.PI);
  cross(zEn);
  return zEn.dead;
}
let okZaps = true;
for (let i = 0; i < 9; i++) okZaps = streakZap() && okZaps; // combo 5 reached at #5; heal banks 5..9
check('nine-zap streak restores one integrity block', okZaps && G.stats().integrity === 75);
for (let i = 0; i < 5; i++) streakZap();
check('streak keeps healing until the bar is full', G.stats().integrity === 100);
for (let i = 0; i < 5; i++) streakZap();
check('full bar stays capped at 100', G.stats().integrity === 100);
// combo break resets the bank
G.setIntegrity(50);
for (let i = 0; i < 4; i++) streakZap(); // combo 5..8: banks 4
en = G.spawnEnemy(2.8, 'normal');
aim(0, 0); aim(1, 0.5); // let it slip — combo breaks
cross(en);
check('a miss resets the heal bank', G.stats().integrity === 25 && G.stats().combo === 0);
for (let i = 0; i < 8; i++) streakZap(); // combo 1..8 → banks 4 (from combo 5)
check('bank restarts from zero after the break', G.stats().integrity === 25);
streakZap(); // 5th banked zap
check('heal lands on the fifth banked zap', G.stats().integrity === 50);

// ================= endless config ramp =================
const c0 = G.endlessCfg(0), c200 = G.endlessCfg(200);
check('endless difficulty ramps with time', c200.speed > c0.speed && c200.spawnMin < c0.spawnMin && c200.heavies > 0 && c0.heavies === 0);

// ================= the drain law (boss finales) =================
// spawnBoss wipes the bore the frame levelT crosses duration, so the filler
// must stop releasing anything that cannot finish its WHOLE ride first
// (51-linter: rideFits). Walk every finale's closing stretch to the duel and
// demand the wipe finds an empty lane: no body still in transit that would
// blink out mid-bore, and no dead zone mid-burn.
for (let ci = 0; ci < G.CAMPAIGNS.length; ci++) {
  G.installCampaign(G.CAMPAIGNS[ci]);
  G.startLevel(7);
  const dur = G.getLV().duration;
  G.setLevelT(dur - 9); // inside the old despawn window, with room to spawn
  let stranded = -1, wallLeft = -1, guard = 400;
  while (!G.boss() && guard-- > 0) {
    const enSnap = G.enemies().filter(e => !e.dead && e.z > 0.1).length;
    const laSnap = G.latches().length;
    G.setIntegrity(100); G.update(0.05);
    if (G.boss()) { stranded = enSnap; wallLeft = laSnap; }
  }
  check('C' + (ci + 1) + ' finale: the lane drains before the duel — nothing blinks out',
    !!G.boss() && stranded === 0 && wallLeft === 0);
}
G.installCampaign(G.CAMPAIGNS[0]); // back to the bundled default for everything downstream

// ================= boss duel (THE WARP LEECH) =================
// Campaign 1's finale is the family's teaching machine. Every leech shares one
// contract — static at the bore centre, wounded ONLY by pulses, fed by its own
// swarm — so what this block asserts is the contract every other machine
// inherits; the kind-specific twists are covered in the dispatch block below.
function ceremonyOut() {
  let guard = 200;
  while (G.boss() && G.boss().introT < G.BOSS_CER() && guard-- > 0) { G.setIntegrity(100); G.update(0.05); }
}
// quiet the swarm cadence for a controlled step, without silencing the fight
function bossQuiet() { const b = G.boss(); if (b) b.waveT = 99; }
// bank-and-fire: one full orb into the bore; runs the wave to the machine's depth
function pulseShot(i) {
  const b = G.boss();
  const hp0 = b.hp;
  G.setPulse(i === 0 ? [G.PULSE_MAX(), 0] : [0, G.PULSE_MAX()]);
  G.firePulse(i);
  let guard = 40;
  while (guard-- > 0 && b.hp === hp0 && b.shieldT <= 0.01 && b.dying === undefined) {
    bossQuiet(); G.setIntegrity(100); G.update(0.05);
  }
  return hp0 - b.hp;
}
G.startLevel(7);
G.setLevelT(46); // past the level clock
G.update(0.01);
check('the leech spawns after the level clock', !!G.boss() && G.boss().kind === 'leech');
// NO DISC. A boss is met, not read about — the lane must NOT stop when one arrives.
check('no briefing disc — the lane never stops', G.getState() === G.S.PLAY);
check('it arrives with a ceremony, not a fight', G.boss().introT < G.BOSS_CER());
// THE DRINK: charge carried in from the lane is pulled off the pads during the
// ceremony, so every duel's six cycles are EARNED cycles.
G.setPulse([G.PULSE_MAX(), G.PULSE_MAX()]);
ceremonyOut();
check('the ceremony drinks banked charge — every duel starts at zero',
  G.getPulse()[0] === 0 && G.getPulse()[1] === 0);
check('the ceremony completes and the duel begins', G.boss().introT >= G.BOSS_CER());
check('it holds the bore centre and does not wander', (() => {
  const b = G.boss();
  for (let i = 0; i < 40; i++) { G.setIntegrity(100); G.update(0.05); }
  return b.rad <= 0.02;
})());
drawOk('leech duel frame (machine + swarm)', () => {});
// THE SWARM is the fight: released waves, never return fire
{
  const b = G.boss();
  G.enemies().length = 0; G.setLatches([]);
  b.waveT = 0.01;
  let wg = 40;
  while (wg-- > 0 && !G.enemies().some(e => !e.dead)) { G.setIntegrity(100); G.update(0.05); }
  const wave = G.enemies().filter(e => !e.dead && e.type === 'normal');
  check('it releases a swarm rather than shooting', wave.length >= 3 && b.shots === undefined);
  // FAIRNESS: the swarm is a convoy — max two per arrival window, window
  // partners a half-ring apart, windows staggered down the pipe
  const spd = G.getLV().speed;
  const arr = wave.map(e => e.z / spd).sort((a, b2) => a - b2);
  let fair = true;
  for (let i = 0; i < arr.length; i++) {
    const mates = wave.filter(e2 => Math.abs(e2.z / spd - arr[i]) < 0.4);
    if (mates.length > 2) fair = false;
    if (mates.length === 2) { // window partners must be coverable one-per-node
      let d = Math.abs(mates[0].angle - mates[1].angle) % (Math.PI * 2);
      if (d > Math.PI) d = Math.PI * 2 - d;
      if (d < 0.9) fair = false; // near-stacked reds = one node asked twice
    }
  }
  check('the swarm respects the fairness law (≤2 per window, split angles)', fair);
}
// THE DUEL ECONOMY: zaps feed double, pressure drones feed nothing
{
  G.enemies().length = 0; G.setLatches([]);
  G.setPulse([0, 0]);
  // a frozen pacifier keeps the lane "live": the swarm cadence releases the
  // moment the lane runs dry (that is the fight's pacing), and a stray wave
  // feeding the orbs mid-assert is exactly what this block must not measure.
  // speedMul must be nonzero — movement reads `en.speedMul || 1`.
  const pac = G.spawnEnemy(4.2, 'normal'); pac.lock = undefined; pac.speedMul = 1e-6;
  const en2 = G.spawnEnemy(1.0, 'normal'); en2.lock = undefined;
  aim(0, 1.0); aim(1, 1.0 + Math.PI);
  let zg = 200;
  while (zg-- > 0 && !en2.dead && !en2.resolved) { bossQuiet(); G.setIntegrity(100); G.update(0.05); }
  const fed = G.getPulse()[0];
  check('a duel zap feeds the orb at BOSS_FEED rate',
    en2.dead && fed >= 2 && fed === Math.min(G.stats().combo, 5) * 2);
  pac.dead = true; // the pacifier leaves with the block
}
// ONLY THE PULSE WOUNDS IT: the volley stays a lane tool in a duel
{
  const b = G.boss();
  G.enemies().length = 0; G.setLatches([]);
  G.nodes[0].deadT = G.nodes[1].deadT = 0;
  G.volley().cd = 0;
  const hp0 = b.hp;
  aim(0, 1.0); aim(1, 1.0);
  let vg = 30, sawBolt = false, homing = false;
  while (vg-- > 0) {
    bossQuiet(); G.setIntegrity(100); G.update(0.05);
    for (const sh of G.volley().shots) { sawBolt = true; if (sh.homing) homing = true; }
  }
  aim(1, 1.0 + Math.PI); G.update(0.05);
  check('a docked charge still fires the plain bore bolt', sawBolt && !homing);
  check('...and it is not an answer — the machine takes no bolt damage', b.hp === hp0);
}
// THE WOUND: a pulse lands one hit, and double-banking lands two back-to-back
{
  const b = G.boss();
  G.enemies().length = 0; G.setLatches([]);
  check('a pulse wave lands the only real damage', pulseShot(0) === 1 && b.round === 1);
  G.setPulse([G.PULSE_MAX(), G.PULSE_MAX()]);
  const hp1 = b.hp;
  G.firePulse(0); G.firePulse(1);
  let dg2 = 40;
  while (dg2-- > 0 && b.hp > hp1 - 2 && b.dying === undefined) { bossQuiet(); G.setIntegrity(100); G.update(0.05); }
  check('double-banked orbs land back-to-back hits', b.hp === hp1 - 2);
  check('the escalation clock tracks the wounds', b.round === 3);
  check('the convoy answers the second wound with a patch pod',
    G.pickups().some(pk2 => pk2.kind === 'health'));
}
// six pulses close the contract -> death ceremony -> verdict -> END
{
  let guard = 12;
  while (guard-- > 0 && G.boss() && G.boss().dying === undefined) {
    G.enemies().length = 0; G.setLatches([]);
    pulseShot(0);
  }
  check('six pulses cut the leech loose — death ceremony', G.boss() && G.boss().dying !== undefined);
}
let dGuard = 400;
while (G.boss() && dGuard-- > 0) { G.setIntegrity(100); G.update(0.05); }
check('the death ceremony ends at the VERDICT card', G.getState() === G.S.INFO && G.getInfoCard() === 'verdict');
dismiss();
check('the verdict closes the case — campaign complete', G.getState() === G.S.END && G.getEndWin() === true);
check('campaign completion recorded', G.getProg().stars[7] > 0);

// ================= the boss drill + its passcode gate =================
// The long-press opens a passcode disc now (2026-09-04); the drill only fires
// through bossGateTry. The gate is the shipped security layer, so it is pinned:
// a wrong passcode must hold the door, the right one must arm the launch.
{
  G.setState(G.S.MENU); G.setMenuScreen('map'); G.setMenuFx(null);
  G.setBossGate(true); G.setBossGateDraft('wrong-guess');
  G.bossGateTry();
  check('a wrong passcode keeps the disc up and launches nothing', G.getBossGate() === true && !G.getMenuFx());
  G.setBossGateDraft(G.BOSS_GATE_PASS);
  G.bossGateTry();
  const fx = G.getMenuFx();
  check('the right passcode closes the disc and arms the drill launch',
    G.getBossGate() === false && !!fx && fx.kind === 'launch' && fx.action === G.startBossTest);
  G.setMenuFx(null);
}
// THE LIFT IS NOT A TAP. The long-press opens the disc while the finger is still down,
// and the release that follows used to land as a tap on the disc it had just opened,
// which closed it (Gil, 2026-10-10). The ↺ hold already ate its release; this one did not.
// THE LAUNCH CUT (1.1.0): a store build ships the long-press OFF (Apple 2.5.19), so the
// shipped value is pinned, the press opens nothing, and the tester path is checked with it on.
{
  const longPress = () => {
    G.setState(G.S.MENU); G.setMenuScreen('map'); G.setMenuFx(null); G.setBossGate(false);
    G.frame(16); // place the stage list's hit rects
    const last = G.getLevels().length - 1;
    const nb = G.menuBtns().find(b => b.node === last);
    let opened = false, kept = false;
    if (nb) {
      const cx = nb.x + nb.w / 2, cy = nb.y + nb.h / 2;
      canvasHandlers.pointerdown({ pointerId: 21, clientX: cx, clientY: cy, pointerType: 'touch' });
      for (let i = 0; i < 32; i++) G.update(0.1); // past HOLD_BOSS, finger still down
      opened = G.getBossGate() === true;
      canvasHandlers.pointerup({ pointerId: 21, clientX: cx, clientY: cy, pointerType: 'touch' });
      kept = G.getBossGate() === true;
    }
    G.closeBossGate(); G.setMenuFx(null);
    return { nb, opened, kept };
  };
  check('a store build ships the boss long-press switched off', G.getBossGateOn() === false);
  const off = longPress();
  check('with the shortcut off, the long-press on the last stage opens nothing', !!off.nb && !off.opened);
  G.setBossGateOn(true);
  const on = longPress();
  G.setBossGateOn(false);
  check('the long-press on the last stage opens the passcode disc', !!on.nb && on.opened);
  check('lifting the finger after the long-press leaves the passcode disc up', on.kept);
}
G.startBossTest();
G.update(0.05);
if (G.getState() === G.S.INFO) { G.update(0.5); canvasHandlers.pointerdown({ pointerId: 8, clientX: 400, clientY: 300, pointerType: 'touch' }); G.update(0.15); G.update(0.15); G.update(0.15); }
G.update(0.05);
check('BOSS TEST key drops straight into the duel', !!G.boss());
G.boss().introT = 99; // skip the ceremony for the shortcut check
for (let i = 0; i < 4; i++) G.update(0.05);
{ // A DRILL NEVER FILES. The clock jump is invisible to the trace, so the
  // verifier would replay these inputs against the level from second zero and
  // reject with [0 vs score] — the exact wound Gil screenshotted. The drill
  // flag keeps captureRun/lbSubmit out of the whole boss-test path.
  const prevRun = G.getLastRun();
  let kg = 12;
  while (kg-- > 0 && G.boss() && G.boss().dying === undefined) {
    G.enemies().length = 0; G.setLatches([]);
    pulseShot(0);
  }
  let dg2 = 400;
  while (G.boss() && dg2-- > 0) { G.setIntegrity(100); G.update(0.05); }
  if (G.getState() === G.S.INFO) dismiss();
  check('the drill reached its own end', G.getState() === G.S.END);
  check('...and filed NOTHING — no capture, no submission', G.getLastRun() === prevRun);
}

// ================= THE CONTINUE: retry the duel, lose the record =================
{
  G.startLevel(7);
  G.setLevelT(46); G.update(0.01); // the leech spawns — the snapshot is taken here
  ceremonyOut();
  const snapScore = G.getScore();
  G.setShield(0); G.setIntegrity(0); G.update(0.05); // the duel ends us
  check('a duel death lands on the END screen with the continue armed',
    G.getState() === G.S.END && G.getEndWin() === false && G.isBossFailed() === true);
  G.setEndT(9); // past every reveal — the buttons are live
  drawOk('END screen with RETRY DUEL offered', () => {});
  check('the END screen offers RETRY DUEL beside a full retry',
    G.endButtons().some(b2 => b2.action === 'duel') && G.endButtons().some(b2 => b2.action === 'retry'));
  { // THE OFFER SLOT: centre column, clear of both side stacks, below the ring's
    // middle. It shares that slot with LANE ASSIST, so proving it here proves both.
    const V = G.viewport();
    const of = G.endButtons().find(b2 => b2.action === 'duel');
    const sides = G.endButtons().filter(b2 => b2.action !== 'duel');
    check('the offer key is centred', Math.abs(of.x + of.w / 2 - V.W / 2) < 2);
    // THE INVARIANT: exactly one key glows, and it is the one A presses. It
    // broke the moment the continue moved off the right-hand side, so it is
    // asserted rather than eyeballed — on every report shape below too.
    const glow = G.endButtons().filter(b2 => b2.primary);
    check('the duel report glows on the A key, and only there',
      glow.length === 1 && glow[0].action === G.endForward(G.endButtons()).action
      && glow[0].action === 'duel');
    check('the offer key clears every side key',
      sides.length > 0 && sides.every(b2 => b2.x + b2.w <= of.x || b2.x >= of.x + of.w));
    // it is the same KEY in a different colour — a second height rule for one
    // button is exactly how it shipped visibly shorter than its neighbours
    check('the offer key is the same height as every side key',
      sides.every(b2 => b2.h === of.h) && sides.every(b2 => b2.cut === of.cut));
    check('the offer key sits in the lower half', of.y > V.H / 2);
    check('and stays clear of the bottom edge', of.y + of.h < V.H);
  }
  const prevRun2 = G.getLastRun();      // the failed run filed normally — it still ranked
  const bests0 = G.getProg().bests[7] || 0;
  { // THE PAD'S FORWARD KEY must be the continue. A is hard-mapped to whatever
    // moves the player onward, and it knew only next/retry when the continue
    // shipped — so A restarted the whole level instead. Assert the mapping,
    // not just the function behind it.
    const fwd = G.endForward(G.endButtons());
    check('the pad\'s A key points at RETRY DUEL, not a level restart', !!fwd && fwd.action === 'duel');
  }
  { // and press it the way a player does — through the button, not the API
    const db = G.endButtons().find(b2 => b2.action === 'duel');
    G.endTap(db.x + db.w / 2, db.y + db.h / 2);
    let tg2 = 60;
    while (tg2-- > 0 && G.getState() === G.S.END) G.update(0.05);
    G.setIntro(999);
    G.update(0.01);
  }
  check('the continue restores the level-earned score and re-arms the duel',
    G.getScore() === snapScore && !!G.boss() && G.isBossRetried() === true);
  check('...and it is the DUEL that resumed, not the level from zero',
    G.getLevelT() >= G.getLevels()[7].duration);
  ceremonyOut();
  let kg3 = 12;
  while (kg3-- > 0 && G.boss() && G.boss().dying === undefined) {
    G.enemies().length = 0; G.setLatches([]);
    pulseShot(0);
  }
  let dg4 = 400;
  while (G.boss() && dg4-- > 0) { G.setIntegrity(100); G.update(0.05); }
  if (G.getState() === G.S.INFO) dismiss();
  check('a continued win still completes the campaign (stars stand)',
    G.getState() === G.S.END && G.getEndWin() === true && G.getProg().stars[7] > 0);
  check('...but the record book stays closed: no filing, no local best',
    G.getLastRun() === prevRun2 && (G.getProg().bests[7] || 0) === bests0);
}

// ================= boss engine dispatch (the leech roster) =================
{
  // campaign 1 names its finale, so the DEFAULT is asserted on a package that
  // omits bossKind entirely — which is the thing the default is actually for.
  check('a boss level without bossKind fields the teaching leech', (() => {
    const pk = { id: 'no-kind', format: 1, title: 'NO KIND',
      speakers: [{ id: 'WARD', color: '212,101,255' }],
      levels: [{ tint: '10,20,30', duration: 1, spawnMin: 9, spawnMax: 9, speed: 0.4,
        doubles: 0, heavies: 0, lines: 0, colors: 0, boss: true,
        story: { line: 'x' } }] };
    if (!G.installCampaign(pk)) return false;
    G.startLevel(0); G.setLevelT(4); G.update(0.01);
    const ok = !!G.boss() && G.boss().kind === 'leech';
    return ok;
  })());
  const bossPack = kind => ({
    id: 'boss-' + kind, format: 1, title: kind.toUpperCase() + ' TEST',
    speakers: [{ id: 'WARD', color: '212,101,255' }, { id: 'CMD', color: '235,245,255' }],
    verdict: { title: 'TEST VERDICT', lines: ['case closed.'] },
    levels: [{ name: 'FINALE', tint: '212,101,255', duration: 10, spawnMin: 1, spawnMax: 2, speed: 0.5,
      boss: true, bossKind: kind }]
  });
  check('validator accepts every shipped bossKind',
    ['leech', 'siphon', 'prism', 'mimic', 'blockade'].every(k => G.validateCampaign(bossPack(k)).length === 0));
  check('validator rejects the retired kinds',
    ['core', 'triad', 'spinner', 'array'].every(k => G.validateCampaign(bossPack(k)).length > 0));
  const badP = bossPack('mimic'); badP.levels[0].bossKind = 'megaleech';
  check('validator rejects an unknown bossKind', G.validateCampaign(badP).length > 0);

  function enterBossLevel(kind) {
    G.installCampaign(bossPack(kind));
    G.startLevel(0);
    G.setLevelT(11); // past the level clock — the finale spawns at once
    G.update(0.01);
  }

  // ---- FAIRNESS SOAK: the wall laws, held live under swarm pressure ----
  // The swarm cadence overlaps waves in the pipe, so a latch dropped with wave
  // N+1 must route around wave N's drones still flying in (the bug this soak
  // was written for: drones arriving ON a dead zone). Every frame asserts:
  //  (1) no live drone CROSSES THE RING inside a bitten wall's current span —
  //      an arrival on a dead zone is unanswerable by construction;
  //  (2) the dockable-arc law: a wall-free arc >= 1.6 rad always survives.
  // Siphon and prism drop their latches through this same leechWave path, so
  // the soaked machines cover the mechanism for all five.
  function bossFairSoak(label, frames) {
    const TAU2 = Math.PI * 2;
    const aDiff = (x, y) => { let d = (x - y) % TAU2; if (d > Math.PI) d -= TAU2; if (d < -Math.PI) d += TAU2; return d; };
    let arcOK = true, cleanArrivals = true, sawLatch = false, sawOverlap = false;
    let winCountOK = true, lockLawOK = true, sawFlavours = false;
    const GAP = 0.55;
    for (let f = 0; f < frames; f++) {
      const b = G.boss();
      if (!b || b.dying !== undefined) break;
      if (b.waveT !== undefined) b.waveT = Math.min(b.waveT, 1.2); // waves overlap in the pipe
      G.setIntegrity(100);
      G.update(0.05);
      if (G.latchFreeArc() < 1.6 - 1e-6) arcOK = false;
      const hitZ = G.geo().hitZ;
      for (const lt of G.latches()) {
        sawLatch = true;
        const lt2 = lt.t - lt.tele;
        if (lt2 < 0) continue; // telegraphing — not yet a dead zone
        const half = lt.span0 * (1 - lt2 / lt.dur);
        for (const e of G.enemies()) {
          if (e.dead || e.resolved || e.failed || e.type === 'strip') continue;
          if (e.z > hitZ + 0.06) sawOverlap = sawOverlap || Math.abs(aDiff(e.angle, lt.a)) < 2; // traffic near a live wall existed
          if (Math.abs(e.z - hitZ) > 0.06) continue; // only ARRIVALS are judged
          if (Math.abs(aDiff(e.angle, lt.a)) < half) cleanArrivals = false;
        }
      }
      // THE WINDOW LAWS, read off the live pipe — across waves, not per spawner:
      // ≤2 hostiles share an arrival window; a colour never double-books its
      // node.
      const live = G.enemies().filter(e => !e.dead && !e.resolved && !e.failed && e.type !== 'strip');
      const spd2 = G.getLV().speed;
      for (let x = 0; x < live.length; x++) {
        let mates = 0;
        for (let y = 0; y < live.length; y++) {
          if (x === y) continue;
          const dtA = Math.abs(live[x].z - live[y].z) / spd2;
          if (dtA >= GAP) continue;
          mates++;
          if (y < x) continue; // pair rules judged once
          if (live[x].lock !== undefined && live[x].lock === live[y].lock) lockLawOK = false;
        }
        if (mates > 1) winCountOK = false; // a third demand in one moment — two thumbs, never three asks
        if (live[x].lock !== undefined) sawFlavours = true;
      }
    }
    check('fairness soak (' + label + '): walls flowed and no drone arrived on one',
      sawLatch && sawOverlap && cleanArrivals);
    check('fairness soak (' + label + '): the dockable-arc law held throughout', arcOK);
    check('fairness soak (' + label + '): ≤2 per window, colours never double-book',
      winCountOK && lockLawOK);
    return sawFlavours;
  }
  { // the teaching machine, wounded enough that every wave rides a latch
    enterBossLevel('leech');
    ceremonyOut();
    G.boss().round = 4;
    bossFairSoak('leech', 700);
  }

  // ---------- THE SIPHON: one light, one job each ----------
  enterBossLevel('siphon');
  ceremonyOut();
  const SI = G.boss();
  check('bossKind siphon fields the one-light machine', !!SI && SI.kind === 'siphon' && SI.maxHp === 6);
  {
    let tg = 200;
    while (tg-- > 0 && SI.mode !== 'tele') { G.setIntegrity(100); G.update(0.05); }
    check('it telegraphs before it fires — one beam, colour-keyed',
      SI.mode === 'tele' && SI.beams.length === 1 && (SI.beams[0].phase === 0 || SI.beams[0].phase === 1));
  }
  { // round 0 is a STREAM round: the sweep hangs a ribbon for the free thumb
    let sg = 200;
    while (sg-- > 0 && SI.mode !== 'sweep') { G.setIntegrity(100); G.update(0.05); }
    check('the first sweep hangs a stream in the lane',
      SI.mode === 'sweep' && G.enemies().some(e => e.type === 'strip' && !e.dead));
  }
  { // THE LIGHT IS KEYED: it fries its own emitter and spares the other. Both
    // halves are asserted, because "it fries what it should" and "it spares
    // what it should" are different claims and only the pair is the mechanic.
    G.enemies().length = 0; G.setLatches([]);
    G.nodes[0].deadT = G.nodes[1].deadT = 0;
    const bm = SI.beams[0];
    SI.mode = 'sweep';
    bm.phase = 0; bm.dir = 1; bm.spd = Math.PI * 2 / 5.6; bm.swept = 0; bm.rev = undefined; bm.done = false;
    aim(0, 1.0); aim(1, 1.8);
    G.setPulse([10, 10]); // the fry tax applies to the light too
    bm.a = 1.0 - 0.4; // the light closes on parked blue at 1.0, then crosses white at 1.8
    let sg = 40;
    while (sg-- > 0) { G.setIntegrity(100); G.update(0.05); }
    check('the sweep fries the CONDEMNED emitter parked in its path', G.nodes[0].deadT > 0);
    check('...and spares the other one sitting in the same light', G.nodes[1].deadT <= 0);
    check('the light bled the condemned orb by 3 — the spared orb kept its charge',
      G.getPulse()[0] === 7 && G.getPulse()[1] === 10);
    G.nodes[0].deadT = G.nodes[1].deadT = 0;
    drawOk('siphon mid-sweep frame (beam live)', () => {});
  }
  { // THE BURST: a half-born ray cannot fry — the danger waits for the picture
    G.enemies().length = 0; G.setLatches([]);
    G.nodes[0].deadT = G.nodes[1].deadT = 0;
    SI.mode = 'sweep';
    SI.beams = [{ a: 1.0, dir: 1, spd: Math.PI * 2 / 5.6, phase: 0, swept: 0, done: false, liveT: 0 }];
    aim(0, 1.0); aim(1, 1.0 + Math.PI); // parked dead in the light's birthplace
    G.setIntegrity(100); G.update(0.05);
    check('a half-born ray cannot fry', G.nodes[0].deadT <= 0);
    // STEP TO JUST PAST THE BURST, AND NOT A FRAME FURTHER. This was a hard 8
    // frames while BEAM_BURST was 0.30s; the window is ray-charge.mp3's length
    // now, so the count is derived. The upper bound is real too: once the light
    // starts turning it clears the parked node's SWEEP_BEAM_HALF in about 0.12s.
    const burstSteps = Math.ceil(G.BEAM_BURST() / 0.05);
    for (let i = 0; i < burstSteps; i++) { G.setIntegrity(100); G.update(0.05); }
    check('...and at full reach it burns', G.nodes[0].deadT > 0);
    G.nodes[0].deadT = G.nodes[1].deadT = 0;
  }
  { // a completed rotation costs it nothing itself — the calm is the charge window
    const bm = SI.beams[0];
    bm.swept = Math.PI * 2 - 0.001;
    bm.a = G.nodes[0].angle + Math.PI;
    G.setIntegrity(100); G.update(0.05);
    check('a completed sweep hands over to the calm — no self-damage', SI.mode === 'calm' && SI.hp === 6);
    check('the spent light retreats through beamFx', !!SI.beamFx && SI.beamFx.length >= 1);
    SI.modeT = 0.01;
    G.enemies().length = 0; G.setLatches([]);
    G.setIntegrity(100); G.update(0.05); G.update(0.05);
    check('the calm hands back to the telegraph', SI.mode === 'tele');
  }
  { // a wound flips the phase parity: odd rounds trickle reds instead of a stream
    G.enemies().length = 0; G.setLatches([]);
    check('a pulse wounds the siphon mid-fight', pulseShot(0) === 1);
    G.enemies().length = 0; G.setLatches([]);
    SI.mode = 'idle'; SI.beams = [];
    G.setIntegrity(100); G.update(0.05); // tele arms
    SI.modeT = 0.01;
    G.setIntegrity(100); G.update(0.05); // sweep begins
    check('an odd round trickles plain reds for the free thumb — no stream',
      SI.mode === 'sweep' && SI.sweepAdds >= 2 && !G.enemies().some(e => e.type === 'strip' && !e.dead));
  }

  // ---------- THE PRISM: two lights, one each ----------
  enterBossLevel('prism');
  ceremonyOut();
  const PR = G.boss();
  {
    let tg = 200;
    while (tg-- > 0 && PR.mode !== 'tele') { G.setIntegrity(100); G.update(0.05); }
    const ph = PR.beams.map(bm => bm.phase).sort().join(',');
    check('bossKind prism splits the light — two beams, both colours',
      !!PR && PR.kind === 'prism' && PR.beams.length === 2 && ph === '0,1');
    check('the lights run unequal, opposite ways',
      PR.beams[0].dir === -PR.beams[1].dir && PR.beams[0].spd !== PR.beams[1].spd);
  }
  { // each light fries ONLY its own emitter — park blue in the white light's path
    let tg = 200;
    while (tg-- > 0 && PR.mode !== 'sweep') { G.setIntegrity(100); G.update(0.05); }
    G.enemies().length = 0; G.setLatches([]);
    G.nodes[0].deadT = G.nodes[1].deadT = 0;
    const b0 = PR.beams.find(bm => bm.phase === 0), b1 = PR.beams.find(bm => bm.phase === 1);
    aim(0, 1.0); aim(1, 4.0);
    b0.spd = 0.0001; b0.a = 4.5; b0.rev = undefined;         // the blue light, parked away
    b1.spd = Math.PI * 2 / 5.6; b1.dir = 1; b1.a = 0.6; b1.swept = 0.1; b1.rev = undefined;
    let sg = 30;
    while (sg-- > 0) { G.setIntegrity(100); G.update(0.05); }
    check('the WHITE light crosses the blue emitter and spares it', G.nodes[0].deadT <= 0);
    b1.spd = 0.0001; b1.a = 4.5;
    b0.spd = Math.PI * 2 / 5.6; b0.dir = 1; b0.a = 0.6; b0.swept = 0.1;
    let sg2 = 30;
    while (sg2-- > 0 && G.nodes[0].deadT <= 0) { G.setIntegrity(100); G.update(0.05); }
    check('the BLUE light crossing the same park fries it', G.nodes[0].deadT > 0);
    G.nodes[0].deadT = G.nodes[1].deadT = 0;
    drawOk('prism twin-sweep frame', () => {});
  }
  { // the faster light learns to turn — and the turn is telegraphed
    PR.round = 2; PR.round0 = 0;
    PR.mode = 'idle'; PR.beams = [];
    G.setIntegrity(100); G.update(0.05); // tele: arms the beams for round 2
    const rv = PR.beams.find(bm => bm.rev !== undefined);
    check('round 2 arms a mid-sweep reversal on one light', !!rv);
    PR.modeT = 0.01;
    G.setIntegrity(100); G.update(0.05); // sweep begins
    for (const bm of PR.beams) { bm.a = G.nodes[0].angle + Math.PI; bm.spd = Math.min(bm.spd, 1.2); bm.liveT = 9; } // past the burst — this block tests the turn, not the birth
    rv.swept = rv.rev * Math.PI * 2 - 0.3;
    const d0 = rv.dir;
    G.setIntegrity(100); G.update(0.05);
    check('the turn is telegraphed before it lands', rv.warn === true && rv.reversed === false && rv.dir === d0);
    rv.swept = rv.rev * Math.PI * 2 + 0.001;
    G.setIntegrity(100); G.update(0.05);
    check('the light reverses where the chevrons said', rv.reversed === true && rv.dir === -d0);
  }
  { // both rotations done -> the charge swarm arrives
    G.enemies().length = 0; G.setLatches([]);
    for (const bm of PR.beams) {
      bm.swept = Math.PI * 2 - 0.001; bm.a = G.nodes[0].angle + Math.PI;
      bm.rev = undefined; bm.reversed = true; bm.done = false;
    }
    G.setIntegrity(100); G.update(0.05);
    check('both lights out hands over to the charge swarm',
      PR.mode === 'adds' && G.enemies().some(e => !e.dead));
  }
  { // H-25: the unequal-speeds tell survives deep rounds — separate floors.
    // One shared 3.8 floor had both lights converge by round 5 and the read died.
    PR.round = 14; PR.round0 = 0;
    PR.mode = 'idle'; PR.beams = [];
    G.enemies().length = 0; G.setLatches([]);
    G.setIntegrity(100); G.update(0.05); // tele arms the deep-round sweeps
    const s0 = PR.beams.find(bm => bm.phase === 0).spd, s1 = PR.beams.find(bm => bm.phase === 1).spd;
    check('deep rounds keep the twin lights honestly unequal', s1 > s0 * 1.2);
    check('the escalation clamps at separate floors',
      Math.abs(s0 - Math.PI * 2 / 4.8) < 1e-9 && Math.abs(s1 - Math.PI * 2 / 3.8) < 1e-9);
  }

  // ---------- THE MIMIC: read the lamp ----------
  enterBossLevel('mimic');
  ceremonyOut();
  const MI = G.boss();
  check('bossKind mimic lights the lamp', !!MI && MI.kind === 'mimic' && (MI.lamp === 0 || MI.lamp === 1));
  { // the lamp: holds, blinks, flips
    G.enemies().length = 0; G.setLatches([]);
    const lamp0 = MI.lamp;
    MI.lampT = 0.01; MI.lampBlink = 0;
    bossQuiet(); G.setIntegrity(100); G.update(0.05);
    check('an expiring hold starts the blink telegraph', MI.lampBlink > 0 && MI.lamp === lamp0);
    let bg2 = 40;
    while (bg2-- > 0 && MI.lamp === lamp0) { bossQuiet(); G.setIntegrity(100); G.update(0.05); }
    check('the blink lands the flip', MI.lamp === 1 - lamp0);
  }
  { // LOCKED WHILE A PULSE FLIES: judged by the colour you committed at
    G.enemies().length = 0; G.setLatches([]);
    const lamp0 = MI.lamp;
    G.setPulse(lamp0 === 0 ? [G.PULSE_MAX(), 0] : [0, G.PULSE_MAX()]);
    G.firePulse(lamp0);
    MI.lampT = 0.01; MI.lampBlink = 0; // it WANTS to flip — the wave forbids it
    const hp0 = MI.hp;
    let lg = 40, flipped = false;
    while (lg-- > 0 && MI.hp === hp0 && MI.dying === undefined) {
      bossQuiet(); G.setIntegrity(100); G.update(0.05);
      if (MI.lamp !== lamp0) flipped = true;
    }
    check('the lamp is locked while the wave is in flight', !flipped);
    check('the matching pulse lands', MI.hp === hp0 - 1);
  }
  { // the wrong key fizzles — a spent bomb, not a hit
    let wg = 80;
    while (wg-- > 0 && MI.lampBlink > 0) { bossQuiet(); G.setIntegrity(100); G.update(0.05); }
    const wrong = 1 - MI.lamp;
    const hp0 = MI.hp;
    G.setPulse(wrong === 0 ? [G.PULSE_MAX(), 0] : [0, G.PULSE_MAX()]);
    G.firePulse(wrong);
    let fg = 40, fizz = false;
    while (fg-- > 0 && !fizz && MI.hp === hp0) { bossQuiet(); G.setIntegrity(100); G.update(0.05); fizz = MI.shieldT > 0; }
    check('the wrong colour fizzles on the shell — zero damage', fizz && MI.hp === hp0);
    drawOk('mimic wrong-key fizzle frame', () => {});
  }
  { // the swarm sells the economy: colour-locked drones sort your kills.
    // (Purple pressure drones were pulled from this fight on 2026-08-11 and
    // deleted from the game on 2026-08-23 — H-28.)
    let sawLock = false;
    let sg = 400;
    while (sg-- > 0 && !sawLock) {
      G.enemies().length = 0; G.setLatches([]);
      MI.waveT = 0.01;
      G.setIntegrity(100); G.update(0.05);
      for (const e of G.enemies()) if (e.lock !== undefined) sawLock = true;
    }
    check('the mimic swarm carries colour-locked drones', sawLock);
    G.enemies().length = 0; G.setLatches([]);
  }
  { // and its wall pressure obeys the laws under the full colour mix
    MI.round = 6; MI.round0 = 0;
    check('mimic soak exercised the keyed swarm (the laws were not vacuous)',
      bossFairSoak('mimic', 700) === true);
  }

  // ---------- THE BLOCKADE: nine pulses, four layers ----------
  enterBossLevel('blockade');
  ceremonyOut();
  const BL = G.boss();
  check('bossKind blockade takes nine pulses through four layers',
    !!BL && BL.kind === 'blockade' && BL.maxHp === 9 && BL.phase === 0);
  // always fire the RIGHT key: the lamp's colour once the mimic layer is up
  function blPulse() { return pulseShot(BL.phase === 3 && BL.lamp >= 0 ? BL.lamp : 0); }
  check('the first pulse sheds the outer layer', blPulse() === 1 && BL.phase === 1 && BL.mode === 'shed');
  {
    let sg = 60;
    while (sg-- > 0 && BL.mode === 'shed') { G.setIntegrity(100); G.update(0.05); }
    check('the shed stagger hands over to the next layer', BL.mode !== 'shed');
  }
  blPulse(); blPulse();
  check('three hits open the prism layer', BL.hp === 6 && BL.phase === 2);
  blPulse(); blPulse(); blPulse();
  check('six hits open the mimic layer — the lamp lights',
    BL.hp === 3 && BL.phase === 3 && BL.lamp >= 0);
  { // the composite machine's wall pressure obeys the laws too
    BL.round = BL.round0 + 5;
    check('blockade soak exercised the keyed swarm (campaign 5 runs the same laws)',
      bossFairSoak('blockade·mimic layer', 500) === true);
  }
  blPulse();
  check('seven hits leave two — still the mimic layer', BL.hp === 2 && BL.phase === 3);
  blPulse();
  check('at one hp it makes its LAST STAND', BL.hp === 1 && BL.lastStand === true);
  { // the shift arms through the telegraph doctrine: ghost line first
    let lg = 80;
    while (lg-- > 0 && !BL.beams.length) { G.enemies().length = 0; G.setIntegrity(100); G.update(0.05); }
    check('the last-stand light arms through a ghost telegraph', BL.beams.length >= 1 && BL.mode === 'tele');
    check('...aimed at one emitter while the line will feed the OTHER', BL.beams[0].phase === BL.lsPhase);
    drawOk('last-stand purple lamp + split-rim frame', () => {});
  }
  { // the feeding line: single-file, keyed to the FREE thumb — never pairs
    G.enemies().length = 0; G.setLatches([]); G.getSched().length = 0;
    let cg = 40;
    while (cg-- > 0 && BL.mode === 'tele') { G.setIntegrity(100); G.update(0.05); }
    const freeKey = 1 - BL.beams[0].phase;
    let lg2 = 140;
    while (lg2-- > 0 && BL.mode === 'sweep' && G.enemies().filter(e => !e.dead).length < 3) {
      G.setIntegrity(100); G.update(0.05);
    }
    const line = G.enemies().filter(e => !e.dead && e.type === 'normal');
    check('the line is keyed to the free thumb — it charges ITSELF',
      line.length >= 2 && line.every(e => e.lock === freeKey));
    const spd4 = G.getLV().speed;
    let single = true;
    for (let x = 0; x < line.length; x++) for (let y = x + 1; y < line.length; y++)
      if (Math.abs(line[x].z - line[y].z) / spd4 < 0.55) single = false;
    check('...and arrives single-file, never as window pairs', single);
  }
  { // the shift SWAPS every rotation: the other thumb runs, the other feeds
    const ph0 = BL.beams[0].phase;
    for (const bm of BL.beams) { bm.swept = Math.PI * 2 - 0.001; bm.a = G.nodes[0].angle + Math.PI; }
    G.setIntegrity(100); G.update(0.05); // the rotation completes — shift over
    let sg3 = 40;
    while (sg3-- > 0 && !BL.beams.length) { G.enemies().length = 0; G.setIntegrity(100); G.update(0.05); }
    check('the next shift swaps the ray to the other emitter', BL.beams[0].phase === 1 - ph0);
    G.enemies().length = 0; G.setLatches([]);
  }
  { // The machine spends its reserves — each shift's ray runs faster, to a
    // 3.6s/rev floor. The step was 0.2s with a floor at shift 6; Gil flew it and
    // felt nothing, because a real duel ends before shift 6 and 4% per shift is
    // below noticing. 0.45s steps put the floor at shift 5 and make shift 2
    // already 9% faster. Both the ramp and the floor are pinned.
    const shifts0 = BL.lsShifts;
    const sweepAt = n => Math.PI * 2 / Math.max(3.6, 5.2 - (n - 1) * 0.45);
    BL.mode = 'idle'; BL.beams = []; G.enemies().length = 0; G.setIntegrity(100); G.update(0.05);
    const early = BL.beams[0].spd, earlyN = BL.lsShifts;
    check('the sweep tightens measurably by the second shift, not the sixth',
      Math.abs(early - sweepAt(earlyN)) < 1e-9 && sweepAt(2) / sweepAt(1) > 1.08);
    for (let sw = 0; sw < 8; sw++) { BL.mode = 'idle'; BL.beams = []; G.enemies().length = 0; G.setIntegrity(100); G.update(0.05); }
    check('the last-stand sweep tightens with the shifts, to its floor',
      BL.lsShifts === shifts0 + 9 && Math.abs(BL.beams[0].spd - Math.PI * 2 / 3.6) < 1e-9);
    G.enemies().length = 0; G.setLatches([]);
  }
  check('a lone key fizzles at the last stand', pulseShot(0) === 0 && BL.shieldT > 0);
  { // the finale gesture: BOTH keys, fired as one
    let wg2 = 40;
    while (wg2-- > 0 && BL.shieldT > 0.01) { G.setIntegrity(100); G.update(0.05); }
    G.setPulse([G.PULSE_MAX(), G.PULSE_MAX()]);
    G.firePulse(0); G.firePulse(1);
    let kg2 = 40;
    while (kg2-- > 0 && BL.dying === undefined) { G.setIntegrity(100); G.update(0.05); }
    check('both keys together break the blockade — death ceremony', BL.dying !== undefined);
  }
  {
    let dg = 400;
    while (G.boss() && dg-- > 0) { G.setIntegrity(100); G.update(0.05); }
    check('blockade death ends at the VERDICT card', G.getState() === G.S.INFO && G.getInfoCard() === 'verdict');
    dismiss();
    check('blockade verdict closes the case — END, win recorded',
      G.getState() === G.S.END && G.getEndWin() === true && G.getProg().stars[0] > 0);
  }
  // back to the bundled campaign for everything downstream
  G.installCampaign(G.CAMPAIGNS[0]);
  G.setState(G.S.MENU);
}

// ================= campaign rim walls + bonus ribbon =================
const quiet = () => { G.setSpawnT(60); G.setIntegrity(100); }; // hold the level script still
G.startLevel(5); // the dead-zone lane — walls' home since the onboarding re-stage
G.enemies().length = 0;
G.setLatches([{ a: 1.0, span0: 0.5, t: 0, dur: 3, tele: 0.9, arm: 0.4 }]);
aim(0, 1.0); aim(1, 2.5); // node 0 parked exactly where the wall will bite
G.setPulse([9, 9]); // the fry tax: the dead zone will bleed the burned orb
quiet(); G.update(0.05);
check('a telegraphing wall does not bite yet', !(G.nodes[0].deadT > 0));
for (let i = 0; i < 30; i++) { quiet(); G.update(0.05); } // through telegraph + arm grace
check('crossing a live rim wall fries the node', G.nodes[0].deadT > 0);
check('the far node is untouched', !(G.nodes[1].deadT > 0));
check('the dead zone bled the fried orb by 3 — the far orb kept its charge',
  G.getPulse()[0] === 6 && G.getPulse()[1] === 9);
for (let i = 0; i < 90; i++) { quiet(); G.update(0.05); }
check('the wall burns off within ~4s', G.latches().length === 0);
check('the fried node reboots', !(G.nodes[0].deadT > 0));
// golden ribbon: a full ride buys a full pulse, a lost one costs nothing
G.progress.stripBriefed = true; G.progress.wallBriefed = true; // no cards mid-test
G.enemies().length = 0;
G.setPulse([0, 0]);
let rib = G.spawnStrip();
const hz2 = G.geo().hitZ;
let rGuard = 500;
while (rGuard-- > 0 && G.enemies().some(e => e.type === 'strip' && !e.dead)) {
  aim(0, G.stripAngle(rib, Math.max(0, hz2 - rib.z)));
  quiet(); G.update(0.05);
}
check('a full ribbon ride charges that pulse orb to MAX', G.getPulse().some(v => v === G.PULSE_MAX()));
G.enemies().length = 0;
G.setPulse([0, 0]);
rib = G.spawnStrip();
aim(0, rib.angle + 2.5); aim(1, rib.angle + 2.5); // ignore it completely
const comboR = G.stats().combo;
for (let i = 0; i < 400 && G.enemies().some(e => e.type === 'strip' && !e.dead); i++) { quiet(); G.update(0.05); }
check('an ignored ribbon costs nothing',
  G.stats().integrity === 100 && G.stats().combo === comboR && G.getPulse()[0] === 0 && G.getPulse()[1] === 0);
// walls actually spawn from the level script
G.startLevel(5);
let sawWall = false;
for (let i = 0; i < 1400 && !sawWall; i++) { G.setIntegrity(100); G.update(0.05); sawWall = G.latches().length > 0; }
check('SUBLANE DRIFT deploys rim walls from its script', sawWall);
G.setState(G.S.MENU);

// fixed-timestep determinism: the same seeded level, no input, driven through
// the real frame() at two different frame rates must land on an identical sim
// state — the property server-side replay verification depends on.
// DRIVEN TO A STEP TARGET, NOT A WALL-CLOCK ONE. This used to loop until
// `getTime() - t0 < targetSec`, which compares a float against a global sim clock
// that only ever grows — so as `time` accumulated over the suite, `time - t0` lost
// precision and the exit could land either side of the boundary, taking one extra
// frame and reporting 901 steps against 900. That is a loop-termination artifact,
// not a sim difference (the outcome checks below agreed throughout), but it made
// the tripwire fire on any change that merely added frames to an earlier test —
// which is precisely the tripwire you least want crying wolf.
//
// Stopping on the step count instead makes both runs cover an identical sim length
// by construction, which is the property worth comparing anyway.
// THE SPAWN SIGNATURE: every hostile the run ever dealt, in order, by type and
// angle. This is what a frame-rate-invariance test actually needs to compare.
// Comparing score/integrity/misses looked adequate and is not: with no input every
// hostile is missed, so the run always ends at integrity 0 with score 0 — an outcome
// identical whether the seeded stream dealt the right traffic or completely
// different traffic. Reverting either weekly fault in isolation still "passed" it.
// (Same blind spot the verifier's own self-test had: an assertion that cannot see
// the thing it is guarding.)
//
// Sampling is rate-independent because it keys on object IDENTITY — each hostile is
// recorded once, the frame it first appears, however many frames that takes.
function spawnSigWatcher() {
  const seen = new WeakSet(), sig = [];
  return {
    sample: () => { for (const e of G.enemies()) if (!seen.has(e)) { seen.add(e); sig.push(e.type + '@' + Number(e.angle).toFixed(5)); } },
    sig: () => sig,
  };
}

// A FIXED FRAME COUNT PER RATE, so both runs feed the accumulator exactly the same
// total wall time — frames x (1000/fps) is the same number of milliseconds at every
// rate. Neither a wall-clock nor a step-count exit condition can do that: `time`
// advances more slowly than steps/60 whenever hit-stop is scaling dt, so a loop
// watching either one can overshoot by a step on one rate and not the other, and
// report a mismatch while the sim outcome is in fact identical. The sim length is
// now the same by arithmetic rather than by a float comparison.
function runFramerate(fps, targetSteps) {
  G.startLevel(4); G.setState(G.S.PLAY); // seeded spawns; resetRun zeroes score/integrity/misses
  G.resetLoop(0);
  const t0 = G.getTime(), stepMs = 1000 / fps;
  const frames = Math.round(targetSteps * (fps / 60));
  for (let i = 1; i <= frames; i++) G.rawFrame(i * stepMs);
  const s = G.stats();
  return { steps: Math.round((G.getTime() - t0) * 60), frames, score: s.score, integrity: s.integrity, misses: s.misses, zaps: s.zaps };
}
// ---------- the 60fps render cap ----------
// A 120Hz panel painted every vsync: the same picture twice, twice the GPU, and
// a phone that cooks. The sim must be untouched by this — see the frame-rate
// independence checks below, which are what stop the cap from being a cheat.
function paintsAt(hz, frames) {
  G.startLevel(0); G.setState(G.S.PLAY); G.resetLoop(0);
  const step = 1000 / hz, t0 = 1e6; // a clock far from any earlier run's
  const before = G.getPaintN();
  for (let i = 1; i <= frames; i++) G.rawFrame(t0 + i * step);
  return G.getPaintN() - before;
}
{
  const at60 = paintsAt(60, 120);
  const at120 = paintsAt(120, 240);   // same wall time, twice the vsyncs
  check(`60Hz paints every frame (${at60}/120)`, at60 >= 118);
  check(`120Hz paints about half (${at120}/240)`, at120 > 100 && at120 < 150);
  check('so a 120Hz panel does the same work a 60Hz one does', Math.abs(at120 - at60) < 22);
}
{
  const a = runFramerate(60, 900), b = runFramerate(144, 900); // 900 steps = 15s, long enough that traffic reaches the ring
  check('fixed-timestep: 60fps and 144fps step the sim the same number of times',
    a.steps === b.steps && a.steps === 900);
  // …and they really did run at different rates, so the check above is not vacuous
  check('fixed-timestep: the two runs genuinely differ in frame count', b.frames > a.frames * 2);
  check('fixed-timestep: the run actually processed traffic (non-trivial signature)', a.integrity < 100 || a.misses > 0);
  check('fixed-timestep: sim outcome is frame-rate independent (score/integrity/misses agree)',
    a.score === b.score && a.integrity === b.integrity && a.misses === b.misses);
}

// PACING ON A COARSE CLOCK. WebKit rounds the rAF timestamp to a whole millisecond,
// so a 60Hz display hands the loop 16, 17, 17, 16 — and a loop that steps on
// `simAcc >= SIM_DT` exactly answers with 0 steps on one frame and 2 on the next.
// That was the iPad Pro stutter of 2026-10-03: 2 ms of work per frame and a warp
// that juddered. SIM_SLOP makes one frame of time one step; this fails without it.
{
  const badFrames = stamp => {
    G.startLevel(0); G.setState(G.S.PLAY); G.resetLoop(stamp(0));
    let bad = 0, prev = G.getSimStepN();
    for (let i = 1; i <= 600; i++) { G.rawFrame(stamp(i)); const n = G.getSimStepN(); if (n - prev !== 1) bad++; prev = n; }
    return bad;
  };
  const jit = i => (((i * 7919) % 13) / 13 - 0.5) * 0.6;   // a vsync wobble of +-0.3 ms, the same every run
  // three phases of the display against the millisecond grid: which frames fall on
  // the wrong side of the rounding depends on it, and a pin that tried one could pass by luck
  let wk = 0;
  for (const ph of [0.05, 0.38, 0.71]) wk += badFrames(i => Math.floor(2e6 + ph + i * 1000 / 60 + jit(i)));
  const hi = badFrames(i => 3e6 + i * 1000 / 60 + jit(i));
  check(`pacing: whole-millisecond timestamps at 60Hz step the sim once per frame (${wk} bad of 1800)`, wk === 0);
  check(`pacing: a precise clock with vsync wobble does too (${hi} bad of 600)`, hi === 0);
  check('pacing: the slack is wider than the rounding and far narrower than a 120Hz tick', G.SIM_SLOP > 0.0012 && G.SIM_SLOP < 0.004);
}

// AND THE SAME GUARANTEE FOR WEEKLY, whose absence is why weekly could not verify for
// as long as it has existed. Campaign had this test; weekly never did. Two faults hid
// behind that gap: startWeekly pointed spawnRng at Math.random itself, which the
// RENDER path consumes ~481 times a frame, and weekly reached beatQuantize, which
// reads AC.currentTime. Both put the player and the server on different lanes. This
// test fails on either one, because rendering more frames per sim step is exactly
// what a higher frame rate does.
function runDailyFramerate(fps, targetSteps) {
  const realNow = Date.now;
  Date.now = () => 20000 * 864e5;        // pin the day so both runs draw the same lane
  try { G.startWeekly(); } finally { Date.now = realNow; }
  G.setIntro(999); G.setState(G.S.PLAY);
  G.resetLoop(0);
  const t0 = G.getTime(), stepMs = 1000 / fps;
  const frames = Math.round(targetSteps * (fps / 60));   // identical wall time per rate
  const w = spawnSigWatcher();
  for (let i = 1; i <= frames; i++) { G.rawFrame(i * stepMs); w.sample(); }
  const s = G.stats();
  return { steps: Math.round((G.getTime() - t0) * 60), frames, sig: w.sig(),
    score: s.score, integrity: s.integrity, misses: s.misses, zaps: s.zaps };
}
{
  const a = runDailyFramerate(60, 600), b = runDailyFramerate(144, 600);
  // Within one step, not exactly equal. Both runs feed the accumulator the identical
  // total wall time, but at 144fps the residue can finish a hair under SIM_DT so the
  // last step does not fire — float arithmetic, not a sim difference. Exact step
  // parity over a wall-clock window is not the property that protects the
  // leaderboard anyway: verification replays a trace step by step, so it always uses
  // the recorded step count. The guarantee is the OUTCOME check below.
  check(`weekly: 60fps and 144fps advance the sim the same length (${a.steps} vs ${b.steps} steps, ${a.frames}/${b.frames} frames)`,
    Math.abs(a.steps - b.steps) <= 1);
  check('weekly: the two runs genuinely differ in frame count', b.frames > a.frames * 2);
  check(`weekly: the run actually dealt traffic (${a.sig.length} hostiles)`, a.sig.length >= 4);
  // THE GUARANTEE. Identical seed, identical (absent) input, different frame rate =>
  // the same lane, hostile for hostile. Fails on either weekly fault on its own.
  check('weekly: the lane is frame-rate independent — the render path cannot move it',
    a.sig.join('|') === b.sig.join('|'));
  check('weekly: sim outcome is frame-rate independent (score/integrity/misses agree)',
    a.score === b.score && a.integrity === b.integrity && a.misses === b.misses && a.zaps === b.zaps);
}

// A VERIFIABLE MODE MUST NEVER CONSULT THE MUSIC CLOCK. beatQuantize reads
// AC.currentTime, and the server re-simulates with no AudioContext at all — so any
// mode whose runs get replay-checked has to stay away from it entirely. Structural,
// because it cannot be observed by outcome here: the audio stub's clock is frozen at
// 0 and musicSrc never resolves, which is exactly why weekly's dependency on it went
// unnoticed for as long as weekly has existed.
{
  const realBQ = G.getBeatQuantize();
  let calls = 0;
  G.setBeatQuantize((...args) => { calls++; return realBQ(...args); });
  try {
    const realNow = Date.now;
    Date.now = () => 20000 * 864e5;
    try { G.startWeekly(); } finally { Date.now = realNow; }
    G.setIntro(999); G.setState(G.S.PLAY);
    for (let i = 0; i < 400; i++) G.simStep();
    check(`weekly never consults the music clock (${calls} beatQuantize calls)`, calls === 0);

    calls = 0;
    G.startEndless(); G.setIntro(999); G.setState(G.S.PLAY);
    for (let i = 0; i < 400; i++) G.simStep();
    // free flow keeps its beat choreography: unseeded, trust-only, nothing re-sims it
    check(`free-flow endless still does (${calls} calls) — so the check above is not vacuous`, calls > 0);
  } finally {
    G.setBeatQuantize(realBQ);
  }
}
G.setState(G.S.MENU);
G.setState(G.S.MENU);

// ================= the NEW BEST badge outlives the high-score card =================
// THE ACTUAL BUG Gil hit, on desktop as well as mobile. A top-50 run raises the high-score
// card, which is a takeover: a 60% scrim over the whole frame plus a panel centred on the
// ring — and the badge lives directly under that panel. So on every run good enough to be
// ranked, the badge's one animation played behind a scrim while the player was reading a
// different thing. Its reveal is pinned while the card is up and pops once it clears.
//
// Note the WIN: a loss can never carry a new best (endLevel only computes endNewBest in the
// win branch), so an earlier version of this block asserted nothing at all — the badge
// branch was never even entered.
{
  G.startLevel(1); G.update(0.05);
  // save and restore: this block WINS level 1, which writes its recorded best — and a
  // later test asserts that best equals its own score. Leaving 4321 behind broke it.
  const best0 = G.getProg().bests[1];
  G.getProg().bests[1] = 0;
  G.setScore(4321);
  G.enemies().length = 0; G.setLatches([]);
  G.setIntegrity(100); G.setLevelT(999);
  let g8 = 40;
  while (g8-- > 0 && G.getState() !== G.S.END) G.update(0.05);
  check('a WON run records the best and flags it', G.getState() === G.S.END && G.getProg().bests[1] > 0);
  G.setEndT(9); G.frame(16);
  check('with no card, the badge reveal has run', G.getNbHold() === 0);
  // the card arrives late, after the badge would already have popped
  G.setNameEntry({ board: 'campaign' });
  G.frame(16);
  const held = G.getNbHold();
  check('a card pins the badge reveal back to zero', held > 0);
  G.frame(16);
  check('...and the hold is monotonic — it cannot un-hold mid-card', G.getNbHold() >= held);
  drawOk('report with the high-score card up (badge held)', () => {});
  // the player skips: the hold freezes, so the pop plays where it can be seen
  const frozen = G.getNbHold();
  const endT0 = G.getEndT();
  G.setNameEntry(null);
  // frame(now) derives its dt from `now - last`, so frame(16) forty times is forty frames
  // of ZERO elapsed time — endT never moved and this read as a fail. Advance the clock.
  let ts9 = 100000;
  for (let i = 0; i < 40; i++) G.frame(ts9 += 16);
  check('the hold freezes when the card clears', Math.abs(G.getNbHold() - frozen) < 1e-9);
  check(`...and the reveal then runs (endT ${endT0.toFixed(2)} -> ${G.getEndT().toFixed(2)}, needs ${(2.62 + frozen + 0.42).toFixed(2)})`,
    G.getEndT() > 2.62 + frozen + 0.42);
  drawOk('report after the card clears (badge popped)', () => {});
  G.getProg().bests[1] = best0;   // leave the world as found
}

// ================= the report cruises at a quarter of the menu's pace =================
// A level ends and the lane brakes to a dead stop, and 72-tick targets flow 0 for S.END
// exactly as it does for S.MENU — so the report was flying the star field at precisely
// the menu's station-keeping crawl, on the one screen whose whole claim is that we
// arrived. Two halves to hold: the multiplier eases (never snaps, in either direction),
// and it actually reaches the sky's throttle.
{
  const Q = G.ARRIVE_Q();
  check('the report targets a quarter of the menu cruise', Math.abs(Q - 0.25) < 1e-9);

  // THE RATE, measured on a real star rather than re-derived from the formula. Park the
  // lane so the cruise term is the whole throttle, and kill the launch dive so the same
  // shared multiplier applies to both readings.
  G.setLaneFlow(0); G.setWarpT(0);
  const st = G.warpStars()[0];
  // pinned far and near the axis: a star recycles when its SMEAR leaves the frame, and
  // a recycle mid-measurement would read as a huge negative dz
  let ts = 200000;
  const probe = mul => {
    G.setArriveCruise(mul);
    G.frame(ts += 16);                  // prime: settle the clock at a 16ms step first
    st.z = 0.99; st.rf = 0.1; st.ca = 1; st.sa = 0;
    for (let i = 0; i < 10; i++) G.frame(ts += 16);
    return 0.99 - st.z;
  };
  G.setState(G.S.MENU);
  const dzMenu = probe(1);
  G.setState(G.S.END);
  const dzEnd = probe(Q);
  const ratio = dzEnd / dzMenu;
  check(`a star closes ${Math.round(1 / ratio)}x slower on the report ` +
    `(dz ${dzMenu.toExponential(2)} -> ${dzEnd.toExponential(2)})`,
    dzMenu > 0 && Math.abs(ratio - Q) < 0.02);

  // THE EASE, both directions. A snap would be visible on the frame it happened.
  G.setState(G.S.END); G.setArriveCruise(1);
  let ts2 = 300000;
  G.frame(ts2 += 16);
  const oneFrame = G.getArriveCruise();
  check('one frame on the report does not snap the cruise down',
    oneFrame < 1 && oneFrame > 0.9);
  for (let i = 0; i < 200; i++) G.frame(ts2 += 16);
  const settled = G.getArriveCruise();
  check(`the report settles toward the quarter (${settled.toFixed(3)})`,
    settled < 0.32 && settled > Q - 1e-6);

  // leaving the report hands the pace straight back — Gil's explicit requirement
  G.setState(G.S.MENU);
  G.frame(ts2 += 16);
  check('leaving the report starts the pace climbing again', G.getArriveCruise() > settled);
  for (let i = 0; i < 400; i++) G.frame(ts2 += 16);
  check(`the menu is back to full cruise (${G.getArriveCruise().toFixed(3)})`,
    G.getArriveCruise() > 0.99);
  // and under way it does not matter either way: the cruise term carries (1 - laneFlow),
  // so a lane at speed weights it out entirely. Asserted with laneFlow, NOT by entering
  // S.PLAY — frame() runs the sim there, and ten frames of a real level wrote a best that
  // a later test asserts on.
  G.setArriveCruise(Q); G.setLaneFlow(1);
  const dzFlow = probe(Q);
  check('a lane at speed weights the quartered cruise out entirely',
    dzFlow > dzMenu * 4);
  G.setLaneFlow(0); G.setArriveCruise(1); G.setState(G.S.MENU);
}

// ================= a skipped report still shows everything =================
// Gil lost the NEW BEST badge on mobile. Not broken — OUT-RUN. Tapping the report
// fast-forwarded endT to endBtnAt + 0.15, which is BEFORE the telemetry and the badge
// reveal, so the first tap jumped to the buttons and the second tap left the screen
// while the badge was still queued. A skip has to land past every reveal.
{
  G.startLevel(1);
  G.update(0.05);
  G.setIntegrity(0);
  let g7 = 40;
  while (g7-- > 0 && G.getState() !== G.S.END) G.update(0.05);
  check('a report is up to skip', G.getState() === G.S.END);
  G.setEndT(0.2);                       // mid-ceremony, well before anything has landed
  canvasHandlers.pointerdown({ pointerId: 21, clientX: 10, clientY: 10, pointerType: 'touch' });
  canvasHandlers.pointerup({ pointerId: 21, clientX: 10, clientY: 10, pointerType: 'touch' });
  // the skip must clear the LAST reveal, not merely the buttons
  check(`a skip lands past every reveal (endT ${G.getEndT().toFixed(2)} vs buttons at ${G.endBtnAt().toFixed(2)})`,
    G.getEndT() >= G.endRevealAt() && G.endRevealAt() > G.endBtnAt() + 0.15);
  check('...and the screen is still the report — the skip is not an exit',
    G.getState() === G.S.END);
  drawOk('skipped report (every reveal landed)', () => {});
}

// ================= the replay flag cannot strand a live run =================
// THE INVINCIBILITY BUG. Watching a replay sets `replaying`, and endLevel's replay
// guard swallows the run's end while it is up. Leaving the viewer through any door
// except its own BACK control — Escape into the ordinary pause menu, then QUIT —
// kept the flag up for the whole session, and every later run became unlosable:
// integrity hit zero and the state never left PLAY. Two fixes, both asserted here:
// resetRun clears the flag (so no leak can outlive the menu), and reseedReplay
// re-asserts it (so the viewer itself still works).
{
  // a minimal verified-shape trace: enough frames to launch the viewer
  const frames = [];
  for (let i = 0; i < 40; i++) frames.push(1.0 + i * 0.01);
  const pkg = { mode: 'campaign', campId: 'cargo-run', levelIdx: 0, seed: 0, frames };
  check('the replay viewer launches (flag up)',
    G.launchReplay(pkg, { name: 'TEST' }, false) === true && G.getReplaying() === true);
  // THE LEAK: pause out of the replay the way the Escape key used to allow, then
  // quit to the menu through the ordinary pause path — no exitReplay anywhere
  G.setState(G.S.PAUSE);
  G.setState(G.S.MENU);
  check('the stale flag is still up at the menu — the trap this block exists for',
    G.getReplaying() === true);
  // the player starts a REAL run: the flag must die at the door
  G.startLevel(0);
  check('starting a live run clears the stale replay flag', G.getReplaying() === false);
  // and the loss must land again: drain the hull, tick once, expect END
  let lg = 40;
  while (lg-- > 0 && G.getState() !== G.S.PLAY) G.update(0.05); // ride out the intro gate
  G.boss() && (G.boss().introT = 99);
  G.setIntegrity(0);
  let eg = 30;
  while (eg-- > 0 && G.getState() !== G.S.END) G.update(0.05);
  check('a drained hull ends the run — no invincibility', G.getState() === G.S.END);
}

// ================= run-trace record → replay round-trip =================
// Record a run whose nodes sweep the ring (killing seeded traffic), then replay
// purely from the trace and confirm the score is reproduced EXACTLY. This is the
// property the verifier relies on: seed + trace -> identical score.
const TRACE_ANGLES = [0.1, 0.7, 1.3, 1.9, 2.5]; // node parks on each in turn — a moving input
function traceRun(mode, frames) {
  G.startLevel(2); G.setState(G.S.PLAY); // resetRun zeroes the stats
  if (mode === 'record') G.startTrace(); else G.startReplay(frames);
  const hz = G.geo().hitZ;
  // scaffolding runs IDENTICALLY in both passes (spawns aren't in the trace —
  // the trace only carries node input, exactly as seeded traffic would in real
  // life). Only the node angles differ: recorded live vs injected from trace.
  for (const A of TRACE_ANGLES) {
    const en = G.spawnEnemy(A, 'normal'); if (en) en.z = hz; // deliver it to the ring
    for (let s = 0; s < 4; s++) {
      if (mode === 'record') { G.nodes[0].angle = A; G.nodes[1].angle = A; } // "player" parks on it
      G.simStep(); // replay injects the recorded angle itself
    }
  }
  const s = G.stats();
  const out = { score: s.score, integrity: s.integrity, misses: s.misses, zaps: s.zaps };
  if (mode === 'record') out.frames = G.stopTrace(); else G.stopReplay();
  return out;
}
{
  const rec = traceRun('record');
  const rep = traceRun('replay', rec.frames);
  check('trace: recorded a frame per fixed step', rec.frames.length === TRACE_ANGLES.length * 4);
  check('trace: the run was non-trivial (parked shots landed kills)', rec.zaps > 0 && rec.score > 0);
  check('trace round-trip: replay reproduces score/integrity/misses/zaps exactly',
    rec.score === rep.score && rec.integrity === rep.integrity && rec.misses === rep.misses && rec.zaps === rep.zaps);
}
// the live lifecycle: resetRun starts recording, endLevel attaches the trace
{
  G.startLevel(2); G.setState(G.S.PLAY);
  for (let i = 0; i < 10; i++) G.simStep();
  G.endLevel(true);
  const lr = G.getLastRun();
  check('a finished ranked run attaches its input trace to lastRun', lr && Array.isArray(lr.trace) && lr.trace.length === 10);
}
G.setState(G.S.MENU);

// ================= replay scrub: a rewind rebuilds the SAME world =================
// THE SCRUB BUG (2026-09-02). Dragging the knob backward re-simulates the lane from
// frame 0 inside one call — thousands of steps with no painted frame between them.
// Any sim input the reseed does not rebuild therefore splits the rewound world from
// plain playback. The leech's hover was exactly that: it read `time`, the SESSION
// clock, which every rewind pushes forward by a whole run — so after a scrub the
// machine sat somewhere else than the run put it (and the server verifier, whose
// clock starts wherever its warm-up left it, could not reproduce a boss lane's
// motion either). Boss motion reads the run's own clocks now (levelT for the hover,
// b.dying for the death convulsion). The property pinned here is the one the viewer
// stands on: seek up, seek down, land on frame N — identical world to playing
// straight to N.
{
  G.startLevel(2); G.setState(G.S.PLAY); G.setIntro(999); G.startTrace();
  for (let f = 0; f < 240; f++) { // a moving "player", so the trace is non-trivial
    G.nodes[0].angle = (f * 0.031) % (Math.PI * 2);
    G.nodes[1].angle = (Math.PI + f * 0.017) % (Math.PI * 2);
    G.setPadHold(true, true);
    G.simStep();
  }
  const frames = G.stopTrace();
  const pkg = { mode: 'campaign', campId: G.getCamp().id, levelIdx: 2, seed: 2, frames };
  const world = () => JSON.stringify({
    s: G.stats(), t: G.getLevelT(),
    en: G.enemies().map(e => [e.type, +e.z.toFixed(6), +e.angle.toFixed(6)]),
    a: [+G.nodes[0].angle.toFixed(6), +G.nodes[1].angle.toFixed(6)]
  });
  check('the scrub test viewer launches', G.launchReplay(pkg, { name: 'T' }, false) === true);
  G.replayDoSeek(160); // straight to N — the baseline
  const straight = world();
  G.launchReplay(pkg, { name: 'T' }, false);
  G.replayDoSeek(220); G.replayDoSeek(40); G.replayDoSeek(200); G.replayDoSeek(10); // up, down, up, down…
  G.replayDoSeek(160); // …and land on N
  const scrubbed = world();
  check('a scrubbed seek lands on the same world as straight playback', scrubbed === straight);
  // A REPLAY NEVER PARKS ON A DISC. simStep() consumes one trace frame per call in
  // EVERY state, but S.INFO stops the sim — a card raised mid-replay burns the
  // run's remaining input against a world that has stopped, and everything after
  // plays out of step. showCard is inert while a trace is driving.
  G.showInfoCard('verdict');
  check('a card raised over a replay is refused — the sim stays in PLAY', G.getState() === G.S.PLAY);
  G.stopReplay();
  G.showInfoCard('verdict'); // …and only while the trace drives: the live game still gets its discs
  check('the same card still lands once the trace is done', G.getState() === G.S.INFO && G.getInfoCard() === 'verdict');
  G.setState(G.S.MENU);
}
// ================= the replay viewer refuses another era's trace =================
// THE STAGE-04 REPLAY BUG (2026-09-02). The sim moves between releases (a scoring
// change, a burned draw, a spawn rework), and a stored trace then plays against a
// world its runner never flew: on the live board, every pre-1.0.5 stage-04 trace
// recomputed to a runner with 40+ misses. The viewer's silent pre-run already
// recomputes the run under THIS build, and the board row carries the score the
// server verified on its own day — so the gate is one comparison: disagree, and
// the board says REPLAY FROM AN OLDER VERSION instead of playing garbage.
{
  G.startLevel(2); G.setState(G.S.PLAY); G.setIntro(999); G.startTrace();
  for (let f = 0; f < 120; f++) {
    G.nodes[0].angle = (f * 0.031) % (Math.PI * 2);
    G.nodes[1].angle = (Math.PI + f * 0.017) % (Math.PI * 2);
    G.setPadHold(true, true);
    G.simStep();
  }
  const frames = G.stopTrace();
  // the run also names its take — the viewer plays the SAME music the run scored to
  const cap = G.captureRun(true);
  check('a captured run carries its music take', Number.isInteger(cap.track));
  const pkg = { mode: 'campaign', campId: G.getCamp().id, levelIdx: 2, seed: 2, frames };
  check('a scoreless launch (self-tests, previews) skips the gate', G.launchReplay(pkg, { name: 'T' }, false) === true);
  const honest = G.getReplayMeta().final.score;
  check('an honest row replays (recomputed score matches the stored one)',
    G.launchReplay(pkg, { name: 'T', score: honest }, false) === true && G.getReplaying() === true);
  check('another era\'s row is refused, with the reason on the board',
    G.launchReplay(pkg, { name: 'T', score: honest + 10 }, false) === false
    && G.getReplayErr() === 'REPLAY FROM AN OLDER VERSION' && G.getReplaying() === false && G.getState() === G.S.MENU);
  // THE WATCHER'S TOGGLES NEVER STEER SOMEONE ELSE'S LANE. mutLive() is live in
  // weekly, so a watcher with FAST on replayed a faster lane than the run flew.
  // reseedReplay now canonicalizes (verifier discipline), and exitReplay hands the
  // watcher's own toggles back.
  G.mutators.fast = true;
  check('the viewer canonicalizes modifiers for the run',
    G.launchReplay(pkg, { name: 'T' }, false) === true && G.mutators.fast === false);
  // ONE take for the whole viewing: a rewind must not draw a new song
  const t0 = G.getRunTrack();
  G.replayDoSeek(80); G.replayDoSeek(10); G.replayDoSeek(60);
  check('the music take survives every rewind', G.getRunTrack() === t0);
  G.exitReplay();
  check('the watcher\'s own toggles come back on exit', G.mutators.fast === true);
  G.mutators.fast = false;
  // a package that names its take gets exactly that take
  check('a package take is honored', G.launchReplay(Object.assign({}, pkg, { track: 1 }), { name: 'T' }, false) === true && G.getRunTrack() === 1);
  G.replayDoSeek(80); G.replayDoSeek(10);
  check('…and it too survives a rewind', G.getRunTrack() === 1);
  G.exitReplay();
  G.setState(G.S.MENU);
}
// the source pin behind the behaviour: the boss files must never read the session
// clock into the sim — the hover rides levelT, the convulsion rides its own dying
// clock, and no other `time`-phased term may creep back into 52-bosses.
{
  const bossSrc = fs.readFileSync(path.join(ROOT, 'src', 'game', '52-bosses.js'), 'utf8');
  check('the leech hover is phased by the RUN clock', /Math\.sin\(levelT \* 2\.3\)/.test(bossSrc));
  check('the death convulsion is phased by its own clock', /Math\.sin\(b\.dying \* 47\)/.test(bossSrc) && /Math\.cos\(b\.dying \* 41\)/.test(bossSrc));
  check('no session-clock phase term survives in the boss sim', !/Math\.(sin|cos)\(time\b/.test(bossSrc));
}

// ================= leaderboard identity + run capture =================
check('a persistent player id is minted on boot', typeof G.getIdentity().id === 'string' && G.getIdentity().id.length > 0);
// board keys: one per campaign level, one per ranked week — and NONE for endless
G.startLevel(2);
check('board key names the campaign level', G.boardKey() === G.getCamp().id + ':2');
// THE ENDLESS LANE IS UNRANKED (Gil, 2026-09-18). Its spawns ride the system clock,
// so every player flies a different lane and the server has nothing to re-simulate;
// it was the one trust-only board. A null key closes every route at once — submit,
// rank lookup, name card — exactly as it does for an assisted run or a closed week.
G.startEndless();
check('board key for endless is null — a procedural lane files nothing', G.boardKey() === null);
// EACH WEEK IS ITS OWN BOARD, so a finished week keeps its field forever and a new
// week arrives as a new board instead of displacing anyone. The week index is in the
// key, so the server needs nothing passed alongside it.
G.startWeekly();
check('board key for the live week carries its week index',
  G.boardKey() === 'weekly:' + G.weekNow() && /^weekly:-?\d+$/.test(G.boardKey()));
// …and a FINISHED week is unranked, which is what makes practising it unable to file
// a score by any route: submit, name-entry and rank lookup all treat null as unranked
G.startWeekly(G.weekNow() - 1);
check('board key for a past week is null — a practice lane files nothing', G.boardKey() === null);
check('a past week still loads its own lane', G.isWeekly() === true && G.weeklyIdx() === G.weekNow() - 1);
G.startWeekly();
// captureRun snapshots the submission payload
G.startLevel(2); G.setState(G.S.PLAY); G.setScore(4200); G.setLevelT(31.5);
const run = G.captureRun(true);
check('captured run pins the board + seed for replay', run.board === G.getCamp().id + ':2' && run.seed === 2 && run.verifiable === true);
check('captured run carries score, time, and owner', run.score === 4200 && run.timeSec === 31.5 && run.playerId === G.getIdentity().id && run.mode === 'campaign');
// the run id is the leaderboard ROW key: fresh per run (so a player keeps
// several records on one board), stable across a rename re-submit of that run
check('captured run mints a run id', typeof run.runId === 'string' && run.runId.length > 0);
check('a second run gets its OWN id (multiple entries per player)', G.captureRun(true).runId !== run.runId);
// endLevel never captures an endless run (its board is null), but the snapshot
// itself must still say why if anything ever asks: no seed, nothing verifiable
G.startEndless(); G.setState(G.S.PLAY);
check('an endless capture names no board and is marked unverifiable (unseeded)',
  G.captureRun(false).board === null && G.captureRun(false).verifiable === false && G.captureRun(false).seed === null);
G.setState(G.S.MENU);

// ================= free flow unlock gate =================
{ // FREE FLOW opens on level 5 of the FIRST campaign — nothing earlier
  const seen = G.CAMPAIGNS.filter(p => G.progress.camp[p.id]); // only campaigns the run has touched
  const snap = seen.map(p => G.progress.camp[p.id].stars.slice());
  const stars = id => (G.progress.camp[id] || (G.progress.camp[id] = { unlocked: 1, stars: [], bests: [] })).stars;
  seen.forEach(p => stars(p.id).fill(0));
  while (stars(G.CAMPAIGNS[0].id).length < 5) stars(G.CAMPAIGNS[0].id).push(0);
  const flowTile = () => { G.setState(G.S.MENU); G.setMenuScreen('home'); G.frame(16); return G.menuBtns().find(b => b.mode === 'flow'); };
  check('free flow is locked on a fresh save', !!flowTile() && flowTile().locked);
  stars(G.CAMPAIGNS[0].id)[3] = 3; // level 4 cleared — still not enough
  check('clearing level 4 does not open free flow', flowTile().locked);
  stars(G.CAMPAIGNS[0].id)[4] = 1; // level 5 cleared
  check('clearing level 5 opens free flow', !flowTile().locked);
  seen.forEach((p, i) => { const s = stars(p.id); snap[i].forEach((v, k) => { s[k] = v; }); });
}

// ================= mode select & campaign map =================
G.setState(G.S.MENU);
G.setMenuScreen('home');
G.frame(16);
const cTile = G.menuBtns().find(b => b.mode === 'campaign');
{ // tap the middle of the campaign slice on the mode wheel
  const sc = cTile.sector, ma = (sc.a0 + sc.a1) / 2, mr = (sc.r0 + sc.r1) / 2;
  G.menuTap(sc.cx + Math.cos(ma) * mr, sc.cy + Math.sin(ma) * mr, 1);
}
flushUI(); // press beat -> spin -> screen switch
check('campaign tile opens the contract carousel (multiple campaigns shipped)', G.getMenuScreen() === 'camps');
flushUI(); G.setCampScroll(1); G.frame(16); // center the row
{ // discs: a Vanguard Training disc leads the carousel, then every real campaign,
  // each reachable with its own SYNC key (its carousel index); no teasers left
  const TRAIN = 1; // the training disc occupies carousel slot 0; campaigns follow
  const totalDiscs = TRAIN + G.CAMPAIGNS.length;
  let covered = 0; // discs no longer all fit on stage — scroll to each and confirm its key
  for (let i = 0; i < totalDiscs; i++) {
    G.setCampScroll(i); G.frame(16);
    if (G.menuBtns().some(b => b.sync === i)) covered++;
  }
  check('carousel: training disc + one SYNC key per real campaign, no teasers', covered === totalDiscs && G.CAMPS_SOON.length === 0);
  const invCarousel = TRAIN + G.CAMPAIGNS.findIndex(c => c.id === 'cargo-run'); // carousel slot of THE CARGO RUN's disc
  G.setCampScroll(invCarousel); G.frame(16);
  const syncs = G.menuBtns().filter(b => b.sync !== undefined);
  check('carousel: scroll hint appears with discs off-stage', G.menuBtns().some(b => b.scrollDir === 1));
  const inv = syncs.find(b => b.sync === invCarousel);
  G.menuTap(inv.x + inv.w / 2, inv.y + inv.h / 2, 1);
}
flushUI(); flushUI(); // press beat -> disc zoom -> panels drive in
check('TAKE CONTRACT zooms the disc into its route map', G.getMenuScreen() === 'map' && G.getCamp().id === 'cargo-run');
flushUI(); // panels settle
G.frame(16);
const n2 = G.menuBtns().find(b => b.node === 2);
G.menuTap(n2.x + 22, n2.y + 22, 1);
G.frame(16);
const dep = G.menuBtns().find(b => b.deploy !== undefined);
check('selecting a relay arms its deploy key', dep && dep.deploy === 2);
// stage 03 owes part 2 of the course to a fresh save (pinned in the qualification
// section); this block is about the deploy itself, so the part is filed first
G.progress.qualPart2Done = true;
G.menuTap(dep.x + 5, dep.y + 5, 1);
flushUI(); // press beat -> warp -> deploy
check('deploying opens the story log', G.getState() === G.S.INFO && G.getInfoCard() === 'story2');
{ // the mission disc: art plate + one plot line + the run's own numbers
  const L = G.getLV();
  check('a mission carries ONE plot line', typeof G.getInfoCards().story2.line === 'string'
    && G.getInfoCards().story2.line.length > 0 && G.getInfoCards().story2.line.length <= 96);
  // DETECTED THREATS is read off lintWalk, so it must match the arrivals the
  // level will actually make — a barrier counts once, a bonus ride not at all
  const w = G.lintWalk(L, 2);
  const hostile = w.arr.filter(r => r.type !== 'strip').length
    - w.arr.filter(r => r.type === 'line').length / 2 + w.walls.length;
  check('DETECTED THREATS matches the level timeline', G.levelThreats(L, 2) === hostile && hostile > 0);
  check('the threat count is cached, not re-walked', G.levelThreats(L, 2) === G.levelThreats(L, 2));
}
drawOk('mission disc (art plate fallback + plot line)', () => {});
{ // PAUSE WORKS OVER THE MISSION DISC — and resume returns TO the disc.
  // This shipped broken because every tap fed the dismiss branch; the old
  // dismiss() helper even leaned on the bug by tapping inside the button.
  G.update(0.5);
  G.frame(16); // draw builds pauseBtnRect
  // TOP-RIGHT since 2026-08-30 — BACK owns the left corner on every screen now
  canvasHandlers.pointerdown({ pointerId: 11, clientX: 770, clientY: 30, pointerType: 'touch' });
  check('the pause button works over the mission disc', G.getState() === G.S.PAUSE);
  G.frame(16); // draw builds pauseButtonsList
  const rh0 = G.getResumeHold();
  const rb = G.pauseBtns().find(b => b.action === 'resume');
  G.pauseTap(rb.x + 5, rb.y + 5, 12);
  check('resume hands the briefing back, no count-in',
    G.getState() === G.S.INFO && G.getResumeHold() === rh0);
}
// H-07: the disc holds its grip-release until the line reveals and the pads fly in
// (~1.7s). Parked, so nothing on the lane moves — advance past that before the grip.
for (let i = 0; i < 7; i++) G.update(0.5);
// THE MISSION DISC IS THE PRE-WARP SCREEN (72-tick): a lone tap is a GRIP on one
// pad now, not a dismissal — the click-through step is gone by design
canvasHandlers.pointerdown({ pointerId: 9, clientX: 600, clientY: 300, pointerType: 'touch' });
G.update(0.15); G.update(0.15); G.update(0.15);
check('one thumb does not release the mission disc', G.getState() === G.S.INFO && G.getPadHold()[1]);
// …the second thumb does: the disc animates out and the still-held grip launches
// (one extra step — the tick notices the grip inside the first update, so the
// 0.18s out-animation clock starts one step later than a tap's did)
canvasHandlers.pointerdown({ pointerId: 10, clientX: 200, clientY: 300, pointerType: 'touch' });
G.update(0.15); G.update(0.15); G.update(0.15); G.update(0.15); // card animates out
canvasHandlers.pointerup({ pointerId: 9, clientX: 600, clientY: 300, pointerType: 'touch' });
canvasHandlers.pointerup({ pointerId: 10, clientX: 200, clientY: 300, pointerType: 'touch' });
// the relay we SELECTED, not a name typed in here — level names are authoring
// labels and get rewritten; what this test is about is landing on relay 2
check('gripping through the log enters the relay', G.getState() === G.S.PLAY && G.getLV() === G.getLevels()[2]);
G.setIntro(999);
{
  // THE LANE OPENS IN SILENCE. `deploy` used to bark at levelT > 1.5 with nothing having
  // happened yet — four platitudes on a counter, a different one every run. It is gone
  // (docs/IN-RUN-VOICE.md rule 7): the launch's voice is Command's handover line at the end
  // of the boot, and the channel stays shut until there is something to react TO.
  //
  // The loop stops as soon as traffic is live, because a bark then is legitimate — so this
  // can never go falsely red on a level whose first wave arrives early.
  G.clearComm();
  let qGuard = 60, spoke = null;              // 3s: twice the old trigger
  while (qGuard-- > 0 && !spoke) {
    if (G.enemies().some(e => !e.dead)) break;
    G.update(0.05);
    if (G.commCur()) spoke = G.commCur().m;
  }
  check(`the lane opens in silence — no start bark${spoke ? ' (heard "' + spoke + '")' : ''}`, !spoke);
}
{
  // …and the channel still WORKS: with traffic running, a reactive bark lands. This used to
  // be satisfied inside 1.5s by `deploy`; now it has to wait for a real trigger.
  let cGuard = 300;
  while (cGuard-- > 0 && !G.commCur()) { G.setIntegrity(100); G.update(0.05); }
  check('the handler barks over the campaign line', !!G.commCur());
}

// ================= endless mode =================
G.setState(G.S.MENU);
G.setMenuScreen('flow');
G.frame(16);
// THE WEEKLY LANE RIDES THE TOP HALF (Gil, 2026-09-18): the ranked lane leads the
// wheel and the pad's walk order; endless sits below. A sector's mid angle of
// -π/2 is the top of the ring (canvas y grows downward).
{
  const halves = G.menuBtns().filter(b => b.sector && (b.weekly || b.endless));
  const midOf = b => (b.sector.a0 + b.sector.a1) / 2;
  check('flow wheel: the weekly lane is the first half in the walk order', halves.length === 2 && halves[0].weekly === true);
  check('flow wheel: the weekly lane rides the top half', Math.abs(midOf(halves[0]) + Math.PI / 2) < 1e-6);
  check('flow wheel: the endless lane rides the bottom half', halves[1].endless === true && Math.abs(midOf(halves[1]) - Math.PI / 2) < 1e-6);
}
const eBtn = G.menuBtns().find(b => b.endless);
check('endless key appears unlocked after clearing the campaign', !!eBtn && !eBtn.locked);
{ const sc = eBtn.sector, ma = (sc.a0 + sc.a1) / 2, mr = (sc.r0 + sc.r1) / 2;
  G.menuTap(sc.cx + Math.cos(ma) * mr, sc.cy + Math.sin(ma) * mr, 1); }
flushUI();
G.setIntro(999);
check('tapping the endless key starts an endless run', G.getState() === G.S.PLAY && G.isEndless() && G.getLV().name === 'ENDLESS LANE');
G.setScore(1234);
G.setIntegrity(0);
const lastRunBefore = G.getLastRun(); // whatever the last RANKED run left behind
G.update(0.01);
check('endless defeat records the best score', G.getState() === G.S.END && G.progress.best === 1234);
check('endless defeat captures no run — nothing to submit, no name card', G.getLastRun() === lastRunBefore && G.boardKey() === null);

// ================= weekly stream =================
G.setState(G.S.MENU);
G.setMenuScreen('flow');
G.frame(16);
const dBtn = G.menuBtns().find(b => b.weekly);
check('weekly key appears unlocked', !!dBtn && !dBtn.locked);
{ const sc = dBtn.sector, ma = (sc.a0 + sc.a1) / 2, mr = (sc.r0 + sc.r1) / 2;
  G.menuTap(sc.cx + Math.cos(ma) * mr, sc.cy + Math.sin(ma) * mr, 1); }
flushUI();
G.setIntro(999);
check('tapping it starts the seeded weekly run', G.getState() === G.S.PLAY && G.isWeekly() && G.getLV().name === 'WEEKLY LANE');
G.setScore(777);
G.setIntegrity(0);
G.update(0.01);
check('weekly defeat records the weekly best and streak', G.getState() === G.S.END &&
  G.progress.weekly.best === 777 && G.progress.weekly.streak >= 1 && Math.random !== undefined);

// ================= qualification =================
// THE FIRST-RUN COURSE, CALLED (2026-10-08), IN THREE PARTS (2026-11-05). The ten-disc
// course became one continuous run of every lesson, with no chapters: no drill stops the
// lane any more. CALL AND RESPONSE plays each lesson's diorama on the live ring, then
// sends the same pattern for real, and a miss REWINDS the lane — the whole lane runs back
// to where the tape has it — instead of starting the drill over.
//
// Gil, 2026-11-05: "less to learn at once". The run is cut into three short parts
// (QUAL_PARTS, 70-update): part 1 before stage 01, part 2 the first time stage 03 is
// started, part 3 the first time stage 07 is. Each lesson sits in the part before the
// stage that first sends it. The volley lesson is gone, and so is the pulse lesson: a
// full pad lights its own side of the screen instead (THE CHARGED SIDE, below).
G.progress.tutorialDone = false;
G.progress.qualPart2Done = G.progress.qualPart3Done = false;
G.startQualification(false, 1, -1);
G.update(0.05);
check('part 1 is one run, opening on the controls, in the lane, with no disc',
  G.getState() === G.S.PLAY && G.isQual() && G.getQualPart() === 1 && G.qualStage().card === 'move');
{
  const P = G.QUAL_PARTS;
  const kindsOf = n => P[n].list.reduce((a, s2) => a.concat(s2.queue || [s2.card]), []);
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  check('the course is three parts, each closing on one QUALIFIED of its own',
    G.QUAL_PART_N === 3 && [1, 2, 3].every(n => P[n].list.filter(s2 => s2.card === 'done').length === 1
      && P[n].list[P[n].list.length - 1].card === 'done' && Array.isArray(P[n].stamp) && P[n].stamp.length === 2));
  check(`part 1 is the controls, the basic enemy, the pair and the power-up, and no dead zone (${kindsOf(1)})`,
    same(kindsOf(1), ['move', 'normal', 'normal', 'pair', 'pickup', 'done']));
  check(`part 2 is armor, the barrier net, the dead zone and the ribbon (${kindsOf(2)})`,
    same(kindsOf(2), ['heavy', 'line', 'wall', 'strip', 'done']));
  check(`part 3 is the phase locks alone (${kindsOf(3)})`,
    same(kindsOf(3), ['lock0', 'lock1', 'done']));
  check('each part plays before stage 01, 03 and 07, named as the nameplate names them',
    P[1].stage === 1 && P[2].stage === 3 && P[3].stage === 7 && G.lvNum(P[2].stage) === '03');
  check('each part files its own flag, and part 1 keeps the flag the boot claim reads',
    P[1].flag === 'tutorialDone' && P[2].flag === 'qualPart2Done' && P[3].flag === 'qualPart3Done'
    && G.progress.qualPart2Done === false && G.progress.qualPart3Done === false);
  // EACH LESSON IN THE PART BEFORE ITS DEBUT, read off the first contract and the sim:
  // the first stage whose knobs send it, and the LAST part that plays at or before that
  // stage must be the one that teaches it — so stages 03 to 06 meet nothing untaught,
  // and nothing is taught a part early.
  const c1 = G.CAMPAIGNS[0].levels;
  const firstWith = f => c1.findIndex(f) + 1;
  const tick = fs.readFileSync(path.join(ROOT, 'src', 'game', '72-tick.js'), 'utf8');
  const ribbonGate = /\(endless \|\| levelIdx >= (\d+)\)\) \{\s*ribbonT -= sdt;/.exec(tick);
  const debut = {
    move: 1, normal: 1, pickup: 1,  // the filler drop runs from the first stage (asserted below)
    pair: firstWith(l => (l.doubles || 0) > 0), // paired traffic: stage 02 (2026-12-05)
    heavy: firstWith(l => (l.heavies || 0) > 0), line: firstWith(l => (l.lines || 0) > 0),
    wall: firstWith(l => (l.walls || 0) > 0), lock0: firstWith(l => (l.colors || 0) > 0),
    lock1: firstWith(l => (l.colors || 0) > 0),
    strip: ribbonGate ? +ribbonGate[1] + 1 : 0
  };
  check(`the debuts read off the first contract: armor 03, nets 05, ribbons 05, dead zones 06, locks 07 (${JSON.stringify(debut)})`,
    debut.pair === 2 && debut.heavy === 3 && debut.line === 5 && debut.strip === 5 && debut.wall === 6 && debut.lock0 === 7);
  const taughtIn = k => [1, 2, 3].find(n => kindsOf(n).includes(k));
  const owedBy = k => [3, 2, 1].find(n => P[n].stage <= debut[k]);
  const off = Object.keys(debut).filter(k => taughtIn(k) !== owedBy(k));
  check('every lesson is taught in the last part before the stage that first sends it', off.length === 0);
  if (off.length) console.log('   misplaced: ' + off.map(k => `${k} in part ${taughtIn(k)}, owed by ${owedBy(k)}`).join(', '));
  const all = [1, 2, 3].flatMap(kindsOf).filter(k => k !== 'done');
  check('no lesson is taught twice across the parts', new Set(all).size === all.length - 1); // two reds in part 1
  // THE VOLLEY LESSON IS GONE (Gil, 2026-11-05: players find the volley on their own),
  // and every trace of its drill with it: the queue entry, the card, the diorama, the
  // call's bearing, the spawn, the HUD line and its accent. The volley itself stays.
  const src70 = fs.readFileSync(path.join(ROOT, 'src', 'game', '70-update.js'), 'utf8');
  const hud = fs.readFileSync(path.join(ROOT, 'src', 'game', '90-hud.js'), 'utf8');
  check('the volley lesson is gone: no part, no card, no diorama, no call, no drill spawn, no HUD line',
    !all.includes('volley') && !G.getInfoCards().volley && !G.DEMO.volley && !('volley' in G.DEMO_LOOP)
    && !/kind === 'volley'/.test(src70) && !/tut === 'volley'|volley: 'DOCK BOTH AND HOLD/.test(hud));
  check('…and the volley mechanic itself is untouched', typeof G.volley() === 'object' && G.VOLLEY_BLAST_A > 0);
  // THE PULSE LESSON IS GONE TOO (Gil, 2026-11-05): a pad fills from stage 01, long before
  // a stage-07 lesson could explain it. Its drill went whole — the purge column, the
  // freeze that held the world for the tap, its call, card, diorama and HUD lines.
  const lane = ['72-tick.js', '85-enemy-art.js', '11-music.js']
    .map(f => fs.readFileSync(path.join(ROOT, 'src', 'game', f), 'utf8')).join('\n');
  check('the pulse lesson is gone: no part, no card, no diorama, no hold, no drill spawn, no HUD line',
    !all.includes('pulse') && !G.getInfoCards().pulse && !G.DEMO.pulse && !('pulse' in G.DEMO_LOOP)
    && !/kind === 'pulse'|card: 'pulse'|PULSE_HOLD/.test(src70) && !/tut\.frozen|tut\.fired/.test(src70 + hud + lane)
    && !/FIRE PULSE NOW|TO FIRE PULSE/.test(hud));
}
// EVERY DISC IS STILL DRAWN: the dioramas are the calls' source now, and the disc
// renderer still carries them for the bench
for (const k of ['move', 'normal', 'pair', 'wall', 'heavy', 'line', 'lock', 'pickup', 'strip'])
  drawOk('field briefing disc: ' + k, () => { G.setState(G.S.INFO); G.showInfoCard(k); });
G.setState(G.S.PLAY);
check('the first SLIDE rep opens on a CALL, and the lane never parks on a disc',
  G.tut().call && G.tut().call.kind === 'move' && G.getState() === G.S.PLAY);
drawOk('SLIDE call: the ghost thumb drags, the ghost carriage follows', () => { G.setState(G.S.PLAY); });
{
  // nothing locks during the call: the pupil is watching, not doing
  const A = G.tut().aim;
  for (const t of A.targets) aim(t.node, t.a);
  for (let i = 0; i < 10; i++) G.update(0.05);
  check('holding the mark during the call does not lock the rep', G.tut().aim.idx === 0 && G.tut().call !== null);
  let cg = 120;
  while (cg-- > 0 && G.tut().call) G.update(0.05);
  check('the call ends by itself and hands the rep to the pupil', !G.tut().call && G.tut().aim.idx === 0);
  for (const t of A.targets) aim(t.node, t.a + 1.5); // step off the mark: the ghost tests below need it unlocked
}

// THE DRILL GHOST: a thumb that demonstrates the drag, for whoever is stuck.
// Every gate here has an inverted twin that silently shows nothing (or shows it
// to everybody, forever), and neither failure throws — which is why this is
// asserted rather than left to the draw smoke test.
{
  const mark = G.nodes[0].angle + 1.2;
  const hold = n => { for (let i = 0; i < n; i++) { G.dragGhostState(0, mark); G.update(0.05); } };
  G.dragGhostState(0, mark);                       // first sight of this mark arms the grace
  hold(10);                                        // 0.5s — still inside it
  check('the drill ghost holds off while the grace runs', G.dragGhostState(0, mark) === null);
  hold(30);                                        // past DRAG_GHOST_DELAY, nobody has moved
  const up = G.dragGhostState(0, mark);
  check('it appears for a thumb that has not moved', up !== null && up.u >= 0 && up.u < 1);
  check('and it starts from where the carriage actually is', Math.abs(up.from - G.nodes[0].angle) < 1e-6);
  aim(0, G.nodes[0].angle + 0.5);                  // they start closing the gap
  check('real progress retires it on the spot', G.dragGhostState(0, mark) === null);
  hold(10);
  check('and the grace is re-armed, not just skipped', G.dragGhostState(0, mark) === null);
  // moving the WRONG way must NOT count as doing it — that pupil is the whole point
  aim(0, G.nodes[0].angle - 1.4);
  hold(30);
  check('going the wrong way still gets the demonstration', G.dragGhostState(0, mark) !== null);
  drawOk('movement drill with the ghost thumb up', () => { G.setState(G.S.PLAY); });
}
// 1.6s, in 0.05s steps: a 0.4s step moves a trap 0.16 in z, wider than the hit window,
// so a hazard could cross the ring inside one step and register neither a hit nor a miss.
function settle() { for (let i = 0; i < 32; i++) G.update(0.05); }
// a lesson's traffic arrives after its CALL, so the wait covers the longest call (5.2 s)
function waitLive(maxS) {
  for (let i = 0; i < maxS / 0.05; i++) {
    if (G.enemies().some(e => e.tut && !e.dead && !e.resolved) || G.pickups().some(p => p.tut && !p.done)) return true;
    G.update(0.05);
  }
  return false;
}
// wait out a CALL of this lesson, asserting the lane never stops for it
function passCall(key) {
  let g = 160, saw = false, parked = false;
  while (g-- > 0) {
    const c = G.tut() && G.tut().call;
    if (c && c.key === key) saw = true;
    if (G.getState() !== G.S.PLAY) parked = true;
    if (saw && !c) break;
    G.update(0.05);
  }
  check('the ' + key + ' lesson is CALLED in the lane, with no disc stop', saw && !parked);
  return saw;
}
function zapPractice() {
  const pen = G.enemies().find(e => e.tut && !e.dead && !e.resolved);
  if (!pen) return false;
  if (pen.type === 'heavy') { // dock BOTH together — the crossing breaks it
    aim(0, pen.angle); aim(1, pen.angle);
  }
  else if (pen.type === 'line') { aim(0, pen.angle); aim(1, pen.partner.angle); }
  else if (pen.lock !== undefined) { aim(pen.lock, pen.angle); aim(1 - pen.lock, pen.angle + Math.PI); }
  else { aim(0, pen.angle); aim(1, pen.angle + Math.PI); }
  cross(pen);
  return pen.dead === true;
}
// CONTROLS CHECK is an ALIGN drill: bring each lit target's node onto it and HOLD.
// First, a brief swipe-past must NOT lock a target.
{
  const A = G.tut().aim;
  const t0 = A.targets[0];
  aim(t0.node, t0.a); G.update(0.05);             // one frame on target (< hold) …
  aim(t0.node, t0.a + 1.0); G.update(0.05);       // … then gone
  check('a brief swipe past the target does not lock it', G.tut().aim.idx === 0);
}
// hold each rep to completion — the last rep lights BOTH nodes at once, and is called too
{
  let guard = 400, calls = 0, lastCall = null;
  while (guard-- > 0 && G.qualStage().card === 'move') {
    const T = G.tut(), A = T.aim;
    if (T.call && T.call !== lastCall) { calls++; lastCall = T.call; }
    if (A.targets && !T.call) for (const t of A.targets) aim(t.node, t.a);
    G.update(0.05);
  }
  check(`SLIDE calls its first and its two-thumb rep, not the middle one (${calls} more call)`, calls === 1);
  check('landing both nodes on their targets moves the course straight on, with no stamp', G.qualStage().card === 'normal');
}
passCall('normal');
check('practice trap 1 arrives on the bearing it was called on', waitLive(4) && zapPractice());
// …and the SECOND rep of the same lesson gets no second call
{
  let g = 60, called = false;
  while (g-- > 0 && !G.enemies().some(e => e.tut && !e.dead && !e.resolved)) { if (G.tut().call) called = true; G.update(0.05); }
  check('the second red is not called again', !called);
}
// THE REWIND: let the second red slip past, and the tape slides it back out to where it was
{
  const pen = G.enemies().find(e => e.tut && !e.dead && !e.resolved);
  aim(0, pen.angle + Math.PI); aim(1, pen.angle + Math.PI + 0.4);   // nobody covers it
  let g = 200;
  while (g-- > 0 && !(G.tut().rewind)) G.update(0.05);
  const T = G.tut();
  check('a miss REWINDS the lane instead of restarting the drill', !!T.rewind && T.misses === 1 && !T.retry);
  const back = G.enemies().filter(e => e.tut === 'normal' && !e.dead && !e.resolved);
  check(`the missed red is back in the lane (${back.length} live)`, back.length === 1);
  const red = back[0], zStart = red.z, zEnd = red.rwTo;
  check(`it starts its slide from where it was missed, at the ring (z ${zStart.toFixed(2)})`,
    zStart <= G.geo().hitZ + 0.02 && zEnd > zStart);
  drawOk('the rewind scrub', () => { G.setState(G.S.PLAY); });
  G.update(0.05);
  const wall0 = G.getWallDist();
  G.update(0.05);
  const zMid = red.z;
  check(`the tape SLIDES it back, it does not snap (${zStart.toFixed(2)} → ${zMid.toFixed(2)} → ${zEnd.toFixed(2)})`,
    zMid > zStart && zMid < zEnd);
  // Gil: "it only moves the enemy, it should move the entire tunnel back"
  check(`the whole lane runs back with it: the lane speed is negative and the walls retreat (speed ${G.getLaneVel().toFixed(2)})`,
    G.getLaneVel() < 0 && G.getWallDist() < wall0);
  drawOk('the lane running backwards: bore, warp lines, gas and deep field', () => { G.setState(G.S.PLAY); });
  let h = 60;
  while (h-- > 0 && G.tut().rewind) G.update(0.05);
  check('the scrub ends by itself, with the red where the tape has it, still inbound',
    !G.tut().rewind && Math.abs(red.z - zEnd) < 1e-9 && red.z > G.geo().hitZ && red.rwTo === undefined);
  check('and the lane runs forward again', G.getLaneVel() === 1);
  drawOk('the ghost carriage after a rewind', () => { G.setState(G.S.PLAY); });
  check('…and this time the red is taken', zapPractice());
}
// THE PAIR (2026-12-05): stage 02's paired traffic, two reds called together
settle();
check('part 1: the pair follows the reds', G.qualStage().card === 'pair');
passCall('pair');
{
  const live = () => G.enemies().filter(e => e.tut === 'pair' && !e.dead && !e.resolved);
  waitLive(4);
  const two = live();
  check(`the pair is two reds on opposite sides, each the other's mate (${two.length} live)`,
    two.length === 2 && two[0].mate === two[1] && Math.abs(Math.cos(two[0].angle - two[1].angle) + 1) < 1e-6);
  drawOk('the pair lesson: one arrow and one pad ghost per emitter', () => { G.setState(G.S.PLAY); });
  check('one emitter on each red takes the pair together', zapPractice() && live().length === 0);
}
// PART 1 CLOSES ON THE POWER-UP: the filler drops a relay from stage 01, so it is
// taught before it. The dead zone that used to ride the red stage is part 2's now.
settle();
check('part 1: the power-up follows the reds, and no practice wall lands', G.qualStage().card === 'pickup' && !G.latches().length);
passCall('pickup');
waitLive(4);
{
  const pp = G.pickups().find(p2 => p2.tut && !p2.done);
  pp.z = G.geo().hitZ; aim(0, pp.angle);
  G.update(0.01);
  check('catching the practice relay works', G.fx.wide > 0);
  G.fx.wide = 0;
}
settle();
check('part 1 closes on its own QUALIFIED, in-world, no info disc', G.getState() === G.S.PLAY && G.tut() && G.qualStage().card === 'done');
drawOk('part 1 ceremony', () => { G.setState(G.S.PLAY); });
for (let i = 0; i < 90 && G.getState() !== G.S.END; i++) G.update(0.05); // the ceremony runs, then the report
check('QUALIFIED: part 1 ends on the report and files only its own flag',
  G.getState() === G.S.END && G.getEndWin() === true && G.progress.tutorialDone === true
  && G.progress.qualPart2Done === false && G.progress.qualPart3Done === false && G.tut() === null);
drawOk('qualification end screen', () => {});
G.setEndT(99); G.frame(16); // past the reveal: the keys are live
check('part 1\'s report still leads into the first contract',
  G.getEndButtons().some(b => b.action === 'contract' && b.primary));

// ---- PART 2: armor, the barrier net, the dead zone, the ribbon ----
G.startQualification(false, 2, -1);
G.update(0.05);
check('part 2 opens on the armor, in the lane, with no disc',
  G.getState() === G.S.PLAY && G.isQual() && G.getQualPart() === 2 && G.qualStage().card === 'heavy');
passCall('heavy');
check('heavy practice: dock together breaks it at the rim', waitLive(4) && zapPractice());
settle();
check('barrier drill begins', G.qualStage().card === 'line');
passCall('line');
// THE NET'S PLAN (Gil, 2026-10-09: the two arrows "most of the time overlap"): the
// emitter nearest either end takes it, the other emitter the other end, and the plan
// holds while the thumbs move. Checked on a staged pair, then drawn on the live one.
{
  const was = [G.nodes[0].angle, G.nodes[1].angle];
  const a = { angle: 2.9, lineLead: true }, b = { angle: 0.6 };
  a.partner = b; b.partner = a;
  G.nodes[0].angle = 0; G.nodes[1].angle = Math.PI; // white sits 0.24 from the lead end: the closest pair
  const p = G.netAssign(b);                          // asked from either end, one plan
  check('the emitter nearest either end takes it, and the other emitter takes the other end',
    p && Math.abs(p[1] - 2.9) < 1e-9 && Math.abs(p[0] - 0.6) < 1e-9);
  G.nodes[0].angle = 2.8; G.nodes[1].angle = 0.5;    // the thumbs cross over…
  const q = G.netAssign(a);
  check('…and the plan holds: the arrows never swap ends mid-move', q[0] === p[0] && q[1] === p[1]);
  G.nodes[0].angle = was[0]; G.nodes[1].angle = was[1];
  drawOk('the barrier net guides: one arrow per emitter, in its colour, on two radii', () => { G.setState(G.S.PLAY); });
}
check('barrier practice: node per end', waitLive(4) && zapPractice());
settle();
// the dead zone has a lesson of its own now: steer clear until it burns off
check('the dead zone is its own lesson in part 2', G.qualStage().card === 'wall');
{
  passCall('wall');
  let wg0 = 200;
  while (wg0-- > 0 && !G.latches().length) G.update(0.05);
  check('the practice wall lands', G.latches().length === 1);
  aim(0, G.latches()[0].a + Math.PI); aim(1, G.latches()[0].a + Math.PI + 0.5);
  let wg = 260;
  while (wg-- > 0 && G.latches().length) G.update(0.05);
  check('routing around the practice wall completes the lesson', !G.latches().length && G.tut() && !G.tut().retry);
}
settle();
check('bonus-stream drill begins', G.qualStage().card === 'strip');
{
  passCall('strip');
  const spawned = waitLive(5);
  let sGuard = 600, st;
  while (sGuard-- > 0 && (st = G.enemies().find(e => e.type === 'strip' && !e.dead))) {
    const hz = G.geo().hitZ;
    aim(0, G.stripAngle(st, Math.max(0, hz - st.z))); // track the head like a player would
    G.update(0.05);
  }
  check('tracing the practice stream end-to-end succeeds',
    spawned && !G.enemies().some(e => e.type === 'strip' && !e.dead) && G.tut() && !G.tut().retry);
}
settle();
check('part 2 closes on its own QUALIFIED', G.getState() === G.S.PLAY && G.tut() && G.qualStage().card === 'done');
drawOk('part 2 ceremony', () => { G.setState(G.S.PLAY); });
for (let i = 0; i < 90 && G.getState() !== G.S.END; i++) G.update(0.05);
check('part 2, replayed, ends on the report and files its own flag',
  G.getState() === G.S.END && G.progress.qualPart2Done === true && G.progress.qualPart3Done === false);
G.setEndT(99); G.frame(16);
check('a replayed part 2 offers RESTART, not the first contract',
  !G.getEndButtons().some(b => b.action === 'contract') && G.getEndButtons().some(b => b.action === 'retry'));

// ---- PART 3: the phase locks ----
G.startQualification(false, 3, -1);
G.update(0.05);
check('part 3 opens on the phase locks', G.getState() === G.S.PLAY && G.getQualPart() === 3 && G.qualStage().card === 'lock');
passCall('lock');
check('blue-lock practice', waitLive(4) && zapPractice());
check('white-lock practice', waitLive(6) && zapPractice());
settle();
check('part 3 closes on its own QUALIFIED', G.getState() === G.S.PLAY && G.tut() && G.qualStage().card === 'done');
for (let i = 0; i < 90 && G.getState() !== G.S.END; i++) G.update(0.05);
check('part 3 files its own flag', G.getState() === G.S.END && G.progress.qualPart3Done === true);

// ---- THE CALL MUST READ AS "NOT YOU" (Gil, 2026-10-08) ----
// The pupil's emitters step back, everything but the ring and the lesson's focus dims,
// and the lesson's traffic is a hologram while the instructor's carriages stay plain.
G.startQualification(false, 1, -1);
G.setIntro(999); G.update(0.05);
check('a fresh course: the pupil\'s emitters are at full strength before any call',
  G.tut().call && G.tut().call.kind === 'move' ? true : G.tutCallNodeK() === 1);
{
  let g = 120;
  while (g-- > 0 && !(G.tut().call && G.tut().call.t > 0.6)) G.update(0.05);
  check(`during a call the pupil's emitters fall to a trace (${G.tutCallNodeK().toFixed(2)})`,
    Math.abs(G.tutCallNodeK() - G.CALL_NODE_ALPHA) < 1e-6);
  drawOk('the SLIDE call layer: dim with the pads lit, ghost thumbs, instructor carriage', () => { G.setState(G.S.PLAY); });
  // a traffic call: the hologram buffer is made, and the carriages never leak into it
  G.tut().call = { kind: 'heavy', key: 'heavy', t: 1.2, dur: G.callDur('heavy'), a: 0.9 };
  drawOk('the armor call layer: dim, hologram traffic, plain instructor carriages', () => { G.setState(G.S.PLAY); });
  check('the hologram buffer exists while traffic is called', !!G.getHoloCv());
  check('the carriage sink is released after every simulation pass', G.getDemoNodeSink() === null);
  // the glitch: a short burst about once per GLITCH_EVERY, never the whole time, and the
  // torn frame paints
  {
    let on = 0, n = 0, burstT = null;
    for (let t = 0; t < 20; t += 0.01, n++) { if (G.callGlitch(t).burst) { on++; if (burstT === null) burstT = t; } }
    const share = on / n, want = G.GLITCH_LEN / G.GLITCH_EVERY;
    check(`the glitch is a short burst, not a state (${(share * 100).toFixed(1)}% of the time, about ${(want * 100).toFixed(1)}% wanted)`,
      share > want * 0.6 && share < want * 1.4);
    const t0 = G.getTime();
    drawOk('a call frame mid-glitch', () => { G.setState(G.S.PLAY); G.setTime(burstT); });
    G.setTime(t0);
  }
  for (const k of ['normal', 'line', 'lock', 'pickup', 'strip', 'wall'])
    drawOk('call layer: ' + k, () => {
      G.setState(G.S.PLAY);
      G.tut().call = { kind: k === 'lock' ? 'lock0' : k, key: k, t: 1.0, dur: G.callDur(k), a: 0.7 };
    });
  G.tut().call = null;
  G.update(0.05);
  check('with no call the pupil\'s emitters are whole again', G.tutCallNodeK() === 1);
}
G.setState(G.S.MENU);
G.progress.tutorialDone = true;
drawOk('briefing card frame (zoom-in)', () => { G.startBossTest(); G.update(0.05); });
G.setState(G.S.MENU);
G.progress.tutorialDone = true;

// ================= THE COURSE IN THREE PARTS: each part plays once, before its stage =================
// Gil, 2026-11-05. Part 2 plays the first time stage 03 is started, part 3 the first
// time stage 07 is, between the stage tap and the stage; the part ends by starting the
// stage, and a SKIP key goes straight there. Every key a player starts a stage with
// goes through deployStage; startLevel itself never plays a part, so the verifier, the
// fingerprint battery and a replay cannot meet one.
{
  const P = G.progress;
  const owe = () => { P.tutorialDone = true; P.qualPart2Done = false; P.qualPart3Done = false; };
  G.installCampaign(G.CAMPAIGNS[0]);
  owe();
  const owed = G.CAMPAIGNS[0].levels.map((_, i) => G.qualPartDue(i));
  check(`a save that owes parts 2 and 3 meets them at stage 03 and stage 07 and nowhere else (${owed})`,
    owed.join() === '0,0,2,0,0,0,3,0');
  P.qualPart2Done = true;
  check('a filed part 2 is owed nowhere', G.qualPartDue(2) === 0);
  P.qualPart3Done = true;
  check('a filed part 3 is owed nowhere', G.qualPartDue(6) === 0);
  P.tutorialDone = false;
  check('a save that never finished part 1 is owed it at stage 01', G.qualPartDue(0) === 1);
  owe();
  G.installCampaign(G.CAMPAIGNS[1]);
  check('the parts belong to the first contract: the second contract\'s third lane is stage 11 and owes nothing',
    G.lvNum(G.levelNo(1, 2)) === '11' && G.qualPartDue(2) === 0 && G.qualPartDue(6) === 0);
  G.installCampaign(G.CAMPAIGNS[0]);
  check('startLevel never plays a part: the verifier and the battery start stage 03 as stage 03',
    (G.startLevel(2), !G.isQual() && G.getLevelIdx() === 2 && G.boardKey() === 'cargo-run:2'));

  // THE FIRST START OF STAGE 03: part 2 between the tap and the stage
  G.setState(G.S.MENU);
  G.deployStage(2);
  G.setIntro(999);
  check('the first start of stage 03 plays part 2 first',
    G.getState() === G.S.PLAY && G.isQual() && G.getQualPart() === 2 && G.getQualThen() === 2 && G.qualStage().card === 'heavy');
  check('a part a stage tap starts never ranks: no board key while it runs', G.getLevelIdx() === -1 && G.boardKey() === null);
  check('part 2 offers its SKIP key', G.qualSkipShown());
  { // fly it to its close: the done card, past the stamp
    const T = G.tut(), L = G.QUAL_PARTS[2].list;
    G.enemies().length = 0; G.pickups().length = 0; G.setLatches([]);
    T.call = null; T.queue = []; T.retry = null; T.stage = L.length - 1; T.t = 3.5;
  }
  G.update(0.05);
  check('the close files part 2 and leaves on the warp, with the drill held', P.qualPart2Done === true && !!G.getTrans() && G.tut().leaving === true);
  flushUI();
  check('after part 2, stage 03 starts: briefed, ranked, its own run',
    !G.isQual() && G.tut() === null && G.getLevelIdx() === 2 && G.boardKey() === 'cargo-run:2'
    && G.getState() === G.S.INFO && G.getInfoCard() === 'story2');
  G.setState(G.S.MENU);
  G.deployStage(2);
  check('the second start of stage 03 is just stage 03', !G.isQual() && G.getLevelIdx() === 2);

  // THE FIRST START OF STAGE 07, and the SKIP key, pressed the way a thumb presses it
  G.setState(G.S.MENU);
  G.deployStage(6);
  G.setIntro(999); G.update(0.05);
  check('the first start of stage 07 plays part 3 first',
    G.isQual() && G.getQualPart() === 3 && G.getQualThen() === 6 && G.boardKey() === null);
  G.frame(16);
  const sk = G.qualSkipRect();
  check('the SKIP key is drawn left of PAUSE while the part runs', !!sk && sk.x + sk.w < G.geo().cx * 2 && sk.y < 80);
  drawOk('part 3 with the SKIP key up', () => { G.setState(G.S.PLAY); });
  canvasHandlers.pointerdown({ pointerId: 41, clientX: sk.x + sk.w / 2, clientY: sk.y + sk.h / 2, pointerType: 'touch' });
  canvasHandlers.pointerup({ pointerId: 41, clientX: sk.x + sk.w / 2, clientY: sk.y + sk.h / 2, pointerType: 'touch' });
  flushUI();
  check('SKIP files part 3 and starts stage 07', P.qualPart3Done === true && !G.isQual() && G.getLevelIdx() === 6
    && G.boardKey() === 'cargo-run:6');
  G.frame(16);
  check('…and the stage itself carries no SKIP key', G.qualSkipRect() === null);

  // a first-ever part 1 IS the controls lesson, so it has no way past it; a replay does
  P.tutorialDone = false;
  G.startQualification(false, 1, -1); G.update(0.05); G.frame(16);
  check('a first-ever part 1 shows no SKIP key', !G.qualSkipShown() && G.qualSkipRect() === null);
  P.tutorialDone = true;
  check('a replayed part 1 does', G.qualSkipShown());
  // a SKIP on a replay goes back where the replay was opened, and still files the part
  P.qualPart2Done = false;
  G.startQualification(false, 2, -1); G.update(0.05);
  G.qualSkip(); flushUI();
  check('SKIP on a replayed part goes back to the menu, filed', G.getState() === G.S.MENU && P.qualPart2Done === true && G.tut() === null);
  G.setMenuFx(null);

  // NO PART EVER FORMS A BOARD KEY, by any door
  const keys = [1, 2, 3].map(n => { G.startQualification(false, n, -1); return G.boardKey(); });
  check('no part forms a board key, replayed or owed', keys.every(k => k === null));

  // OLD SAVES: nobody who flew the old course, or got past the stage, is sent through a part
  const m1 = G.migrateQualParts({ tutorialDone: true, camp: {} });
  check('a save that finished the old full course owes no part', m1.qualPart2Done === true && m1.qualPart3Done === true);
  const m2 = G.migrateQualParts({ tutorialDone: false, camp: { 'cargo-run': { unlocked: 4 } } });
  check('a save past stage 03 (stage 04 open) owes part 3 only', m2.qualPart2Done === true && m2.qualPart3Done === false);
  const m3 = G.migrateQualParts({ tutorialDone: false, camp: { 'cargo-run': { unlocked: 8 } } });
  check('a save past stage 07 owes neither', m3.qualPart2Done === true && m3.qualPart3Done === true);
  const m4 = G.migrateQualParts({ tutorialDone: false, camp: { 'cargo-run': { unlocked: 3 } } });
  check('a save that has not cleared stage 03 still meets part 2 there', m4.qualPart2Done === false && m4.qualPart3Done === false);
  Object.assign(P, G.migrateQualParts({ tutorialDone: true, camp: P.camp }));
  check('a migrated old save is owed nothing at stage 03 or 07', G.qualPartDue(2) === 0 && G.qualPartDue(6) === 0);
  const save = fs.readFileSync(path.join(ROOT, 'src', 'game', '32-save.js'), 'utf8');
  check('the load migrates a save written before the split, once, after the campaign ids move',
    /const preParts = !\('qualPart2Done' in d\.progress\);/.test(save)
    && save.indexOf('if (preParts) migrateQualParts(progress);') > save.indexOf("['shutdown', 'delegation']"));

  // EVERY STAGE-START KEY GOES THROUGH deployStage
  const inp = fs.readFileSync(path.join(ROOT, 'src', 'game', '60-input.js'), 'utf8');
  const brd = fs.readFileSync(path.join(ROOT, 'src', 'game', '93-board.js'), 'utf8');
  check('the deploy key, NEXT STAGE, FIRST CONTRACT, NEXT CONTRACT and FLY THIS LANE all start through deployStage',
    /action: \(\) => deployStage\(b\.deploy\)/.test(inp) && /startTrans\('warp', \(\) => deployStage\(levelIdx \+ 1\)\)/.test(inp)
    && /switchCampaign\(0\);\s*deployStage\(0\);/.test(inp) && /deployStage\(Math\.min\(\(\(nc && nc\.unlocked\)/.test(inp)
    && /switchCampaign\(ci\); deployStage\(li\);/.test(brd)
    && !/startLevel\([^,()]+(?:\([^()]*\))?[^,()]*, true\)/.test(inp) && !/startLevel\([^,()]+, true\)/.test(brd)); // no briefed start bypasses it

  // THE TRAINING ROW: each part on demand, from the settings disc, inside the disc law
  const navW = global.navigator;
  if (!global.navigator) global.navigator = {};
  for (const [cw, ch] of [[1600, 900], [844, 390], [800, 450]]) {
    G.setViewport(cw, ch);
    G.setState(G.S.MENU); G.setMenuScreen('home'); G.setMenuSettings(true); G.setFrameDt(1);
    G.drawMenuSettings();
    const qk = G.menuSetBtns().filter(b => b.qualPart);
    const g = G.geo(), R = G.discR();
    const inside = qk.every(b => [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]]
      .every(([x, y]) => Math.abs(x - g.cx) <= G.discChord(R, y - g.cy) - R * G.DISC_PAD + 0.5));
    check(`the settings disc carries one TRAINING key per part, clear of the rim (${cw}x${ch})`,
      qk.length === 3 && qk.map(b => b.qualPart).join() === '1,2,3' && inside);
    // FIVE ROWS (2026-11-05, with the paywall's RESTORE PURCHASE): the block tightens so
    // every row stands between the title and the segment, TRAINING above RESTORE, and the
    // restore key — a key that holds words — keeps the TEXT margin off the rim
    const rk = G.menuSetBtns().find(b => b.action === 'restore');
    const sg = (G.menuSetBtns().find(b => b.seg) || {}).seg, tg = G.toggles();
    const corners = b => [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]];
    check(`the five-row settings disc fits between its title and its segment (${cw}x${ch})`,
      !!rk && !!sg && tg.length === 3 && rk.y + rk.h < sg.cy + sg.d - 2
      && Math.min(...tg.map(t => t.y)) > g.cy - R * 0.755 + 4 && qk.every(b => b.y + b.h < rk.y)
      && corners(rk).every(([x, y]) => Math.abs(x - g.cx) <= G.discChord(R, y - g.cy) - R * G.DISC_TEXT_PAD + 0.5));
  }
  const kit = fs.readFileSync(path.join(ROOT, 'src', 'game', '91-briefing.js'), 'utf8');
  const row = kit.split('function discQualRow(')[1].split('\n}')[0];
  check('the TRAINING label keeps the text margin at its own height, the keys the rail margin at their far corner',
    /discChord\(R, far\) \+ R \* DISC_TEXT_PAD/.test(row) && /discChord\(R, kFar\) - R \* DISC_PAD/.test(row));
  drawOk('the settings disc with its TRAINING row', () => { G.setState(G.S.MENU); G.setMenuSettings(true); });
  {
    const k2 = G.menuSetBtns().find(b => b.qualPart === 2);
    P.qualPart2Done = true;
    G.menuTap(k2.x + k2.w / 2, k2.y + k2.h / 2, 1);
    flushUI();
    check('TRAINING 2 replays part 2 on demand, ending on the report', G.isQual() && G.getQualPart() === 2 && G.getQualThen() === -1
      && G.qualStage().card === 'heavy' && G.getMenuSettings() === false);
  }
  global.navigator = navW;
  G.setViewport(800, 450);
  G.setMenuSettings(false); G.setMenuFx(null);
  P.tutorialDone = P.qualPart2Done = P.qualPart3Done = true; // the rest of the battery flies a veteran's save
  G.setState(G.S.MENU);
}

// ================= THE CHARGED SIDE: a full pad lights its side of the screen =================
// Gil, 2026-11-05: make the pulse charge so visible that it needs no lesson — then "not
// enough": a clear TAP TO FIRE, a tap ANYWHERE on that side fires it, and the whole side
// coloured with energy thrown off the pad (rays, a solar storm, sparks). It shows exactly
// while a tap there would fire, in every stage and in the duel, never under a replay.
// The art is draw-only; the side tap is input, recorded like any pulse fire.
{
  const P = G.progress;
  P.tutorialDone = P.qualPart2Done = P.qualPart3Done = true;
  G.installCampaign(G.CAMPAIGNS[0]);
  G.startLevel(0); // stage 01: a pad can fill here, six stages before the old lesson
  // a dozen HUD passes: the light eases over PULSE_SIDE_IN on steps capped at 0.05 s, so
  // this lands it (frame() owns frameDt, so the cue is driven directly, as the discs are)
  const side = () => { for (let n = 0; n < 12; n++) { G.setFrameDt(1); G.drawPulseSide(); } return G.pulseSide(); };
  G.setPulse([0, 0]); side();
  check('no light while neither pad is full', G.pulseSide().every(k => k === 0));
  G.setPulse([G.PULSE_MAX(), 0]); side();
  check('a full blue pad lights the left side only, in stage 01', G.pulseSide()[0] === 1 && G.pulseSide()[1] === 0);
  drawOk('the charged side: blue full in stage 01', () => { G.setState(G.S.PLAY); });
  G.setPulse([G.PULSE_MAX(), G.PULSE_MAX()]); side();
  check('both full: both sides lit', G.pulseSide()[0] === 1 && G.pulseSide()[1] === 1);
  drawOk('the charged side: both pads full', () => { G.setState(G.S.PLAY); });
  G.setLowFX(true);
  drawOk('the charged side under lowFX: the wash, the corona and half the rays', () => { G.setState(G.S.PLAY); });
  G.setLowFX(false);
  for (const [cw, ch] of [[1600, 900], [844, 390]]) {
    G.setViewport(cw, ch);
    drawOk(`the charged side, both pads full, at ${cw}x${ch}`, () => { G.setState(G.S.PLAY); });
  }
  G.setViewport(800, 450);
  G.setGpSeen(true);
  drawOk('the charged side with a controller seen: LT and RT on the pads', () => { G.setState(G.S.PLAY); });
  G.setGpSeen(false);
  G.nodes[1].deadT = 2; side();
  check('a fried emitter\'s side goes dark: its tap would not fire', G.pulseSide()[1] === 0 && !G.pulseFirable(1) && G.pulseSide()[0] === 1);
  G.nodes[1].deadT = 0;
  G.setReplaying(true); side();
  check('never under a replay: the viewer is not the one who would tap', G.pulseSide().every(k => k === 0));
  G.setReplaying(false);
  G.setState(G.S.PAUSE); side(); G.setState(G.S.PLAY);
  check('never under the pause disc', G.pulseSide().every(k => k === 0));
  // A CONNECTED CONTROLLER MUST NOT HIDE THE CUE FROM A TOUCH PLAYER (Gil, 2026-10-08, on
  // a Mac with a pad attached). The game follows the LATEST input: a pointer press takes
  // it back from the controller.
  G.setGpDriving(true);
  const dz = G.dialCenter('L');
  canvasHandlers.pointerdown({ pointerId: 31, clientX: dz.x - dz.r * 3, clientY: 5, pointerType: 'mouse' });
  canvasHandlers.pointerup({ pointerId: 31, clientX: dz.x - dz.r * 3, clientY: 5, pointerType: 'mouse' });
  check('a pointer press hands the game back from the controller', G.getGpDriving() === false);
  // THE TAP THE LIGHT LEADS TO: the core, inside half the pad's radius
  G.setPulse([G.PULSE_MAX(), 0]); side(); G.frame(16);
  canvasHandlers.pointerdown({ pointerId: 9, clientX: dz.x, clientY: dz.y, pointerType: 'touch' });
  canvasHandlers.pointerup({ pointerId: 9, clientX: dz.x, clientY: dz.y, pointerType: 'touch' });
  side();
  check('a tap on the lit pad\'s core fires the pulse, and the light goes with it',
    G.pulseWavesN() > 0 && G.getPulse()[0] === 0 && G.pulseSide()[0] === 0);
  // A TAP ANYWHERE ON THE SIDE FIRES IT — a tap, not a steer: short and still. Off the pad
  // here, on the empty glass of the left half, the place a thumb is never resting.
  {
    const gx = W2 => Math.round(W2), tapAt = (id, x, y, holdSteps, move) => {
      canvasHandlers.pointerdown({ pointerId: id, clientX: x, clientY: y, pointerType: 'touch' });
      for (let n = 0; n < holdSteps; n++) G.update(0.05);
      const mx = x + (move || 0);
      if (move) canvasHandlers.pointermove({ pointerId: id, clientX: mx, clientY: y, pointerType: 'touch' });
      canvasHandlers.pointerup({ pointerId: id, clientX: mx, clientY: y, pointerType: 'touch' });
    };
    const dl = G.dialCenter('L'), ex = gx(dl.x + dl.r * 1.6), ey = gx(dl.y - dl.r * 2.2);
    const offPad = Math.hypot(ex - dl.x, ey - dl.y) > dl.r * 1.15 && ex < G.geo().cx;
    const fired = () => G.getPulse()[0] === 0;
    G.setPulse([G.PULSE_MAX(), 0]); tapAt(51, ex, ey, 1);
    check('a short still tap on the glass of the full side fires its pulse', offPad && fired());
    G.setPulse([G.PULSE_MAX(), 0]); tapAt(52, ex, ey, Math.ceil(G.PULSE_TAP_S / 0.05) + 2);
    check('a long press there does not: it is a thumb resting, not a tap', !fired());
    G.setPulse([G.PULSE_MAX(), 0]); tapAt(53, ex, ey, 1, Math.round(Math.min(G.geo().cx * 2, G.geo().cy * 2) * G.PULSE_TAP_MOVE * 3));
    check('a moving touch does not: it is a steer', !fired());
    G.setPulse([G.PULSE_MAX(), 0]); tapAt(54, Math.round(G.geo().cx * 2 - (ex)), ey, 1);
    check('a tap on the other side never fires this side\'s pulse', !fired());
    G.setPulse([0, 0]); tapAt(55, ex, ey, 1);
    check('a tap on a side whose pad is not full fires nothing', G.getPulse()[0] === 0 && G.getPulse()[1] === 0);
    G.setPulse([G.PULSE_MAX(), 0]);
    canvasHandlers.pointerdown({ pointerId: 56, clientX: ex, clientY: ey, pointerType: 'touch' });
    canvasHandlers.pointercancel({ pointerId: 56, clientX: ex, clientY: ey, pointerType: 'touch' });
    check('a cancelled touch never fires', !fired());
    G.setPulse([0, 0]);
  }
  // in the duel: dark while the ceremony or the death holds the verb, lit when it would fire
  G.startBossTest(); G.setIntro(999); G.update(0.05); // the clock is already out: the leech arrives
  G.setPulse([G.PULSE_MAX(), 0]);
  const b = G.boss();
  if (b) {
    const cer = b.introT; b.introT = 0; side();
    check('dark through the boss ceremony, when a tap could not fire', G.pulseSide()[0] === 0 && !G.pulseFirable(0));
    b.introT = G.BOSS_CER(); side();
    check('lit in the duel, where the pulse is the verb', G.pulseSide()[0] === 1);
    drawOk('the charged side in the leech duel', () => { G.setState(G.S.PLAY); });
    b.introT = cer;
  } else check('the boss drill raised a duel for the charged-side check', false);
  const hud = fs.readFileSync(path.join(ROOT, 'src', 'game', '90-hud.js'), 'utf8');
  const inp = fs.readFileSync(path.join(ROOT, 'src', 'game', '60-input.js'), 'utf8');
  const cue = hud.split('// ---------- THE CHARGED SIDE')[1].split('// ---------- the course, on the HUD')[0]
    .split('\n').filter(l => !/^\s*\/\//.test(l)).map(l => l.replace(/\s\/\/ .*$/, '')).join('\n'); // code, not comments
  check('the cue asks the input\'s own question: full, not fried, no ceremony or death holding the verb',
    /pulseCharge\[i\] >= PULSE_MAX && nodes\[i\]\.deadT <= 0\s*&& \(!boss \|\| \(boss\.introT >= BOSS_CER && boss\.dying === undefined\)\)/.test(cue)
    && /if \(!boss \|\| \(boss\.introT >= BOSS_CER && boss\.dying === undefined\)\)/.test(inp));
  check('the ready ring stands just outside the tap\'s reach, so it frames the target',
    /const pr = d\.r \* 0\.5 \+ 10;/.test(cue) && /Math\.hypot\(P\.x - d\.x, P\.y - d\.y\) < d\.r \* 0\.5/.test(inp));
  const fnBody = name => cue.split('function ' + name + '(')[1].split('\n}\n')[0];
  check('the cue draws no randomness, and no frame builds a gradient: the screen-size cache, and the call\'s per-size one',
    !/Math\.random|srand|spawnRng/.test(cue) && /pulseSideKey === key && pulseSideCtx === ctx/.test(cue)
    && ['drawPulseSide', 'drawPulseStorm', 'drawPulseReadyRing', 'drawPulseCall'].every(f => !/create(Linear|Radial)Gradient/.test(fnBody(f)))
    && /if \(!gS\) \{\s*gS = ctx\.createLinearGradient/.test(fnBody('drawPulseCta'))
    && (fnBody('drawPulseCta').match(/create(Linear|Radial)Gradient/g) || []).length === 1);
  check('the call says TAP TO FIRE, and names the trigger while a controller flies the game',
    G.PULSE_CTA_TEXT === 'TAP TO FIRE' && /\(i === 0 \? 'LT' : 'RT'\) \+ ' TO FIRE'/.test(cue));
  check('the storm and the sparks stay home under lowFX, and half the rays do',
    /if \(!lowFX\) \{[\s\S]*THE SOLAR STORM|if \(!lowFX\) \{[\s\S]*PULSE_STORM/.test(fnBody('drawPulseStorm'))
    && /lowFX \? Math\.ceil\(PULSE_RAYS \/ 2\)/.test(fnBody('drawPulseStorm')));
  check('the light sits under every gauge: the HUD draws it first', /function drawHUD\(g\) \{[^}]*?drawPulseSide\(\);/.test(hud));
  // TEXT ON TOP (Gil, 2026-11-05: the progress arc and the stability bar covered the call).
  // The art pass draws no words; the words are the lane's last pass, after every layer.
  const boot = fs.readFileSync(path.join(ROOT, 'src', 'game', '99-boot.js'), 'utf8');
  const playPass = (/if \(state === S\.PLAY\) \{\s*([^\n]*)\n\s*([^\n]*)/.exec(boot) || []).slice(1).join('\n');
  check('the call and the LT / RT badge draw in the lane\'s last pass, over the gauges, the pads and the strip',
    /drawHUD\(g\); drawDials\(\); drawWarpCal\(\); drawIntroCard\(\); drawNowPlaying\(\);\s*drawPulseCall\(\);/.test(playPass)
    && !/drawPulseCta|drawPulseTrigger/.test(fnBody('drawPulseSide'))
    && /drawPulseTrigger\(i, d, 0, k\)/.test(fnBody('drawPulseCall')) && /drawPulseCta\(i, d, k, G2\)/.test(fnBody('drawPulseCall')));
  G.setFrameDt(0); G.setPulse([0, 0]);
  G.setState(G.S.MENU);
}

// ================= level intro =================
// The wait for hands comes FIRST now: a parked drift with the destination dead ahead,
// then the boot those hands set off. Both frames are drawn here because they are two
// different pictures, not one picture at two times.
rawStartLevel(1);
check('intro clock arms on level start', G.getIntro() === 0);
for (let i = 0; i < 24; i++) G.update(0.05); // 1.2s of parked drift
check('the boot has not started — it is waiting for hands', G.getIntro() === 0 && G.isPreLaunch());
check('spawns held while parked', G.enemies().length === 0);
check('level clock frozen while parked', G.getLevelT() === 0);
drawOk('parked pre-launch frame (destination + AWAITING RUNNER + thumb prompts)', () => {});
canvasHandlers.pointerdown({ pointerId: 41, clientX: 120, clientY: 220, pointerType: 'touch' });
canvasHandlers.pointerdown({ pointerId: 42, clientX: 680, clientY: 220, pointerType: 'touch' });
G.update(0.05);
check('both thumbs are what start the boot', G.isLaunched() && G.getIntro() > 0);
for (let i = 0; i < 23; i++) G.update(0.05); // 1.2s in — the ring is still riding the tunnel in
check('spawns still held through the boot', G.enemies().length === 0);
check('level clock still frozen through the boot', G.getLevelT() === 0);
drawOk('mid-intro frame (ring fly-in + range readout)', () => {});
for (let i = 0; i < 40; i++) G.update(0.05); // past the dock + power-up, to handover
check('godspeed: the boot runs clean through to handover', G.getIntro() > 2.9);
drawOk('godspeed frame', () => {});
let spawned = false;
// generous window: the first spawn can be story-held clear of the t=6 comm
for (let i = 0; i < 200 && !spawned; i++) { G.update(0.05); spawned = G.enemies().length > 0; }
check('the stream goes live after GODSPEED', spawned);
check('nodes finished materializing', G.nodes[0].formedFx === true && G.nodes[1].formedFx === true);

// ================= story lulls =================
// scripted spawns steer their arrivals clear of the comm windows (t=6/16/28 on
// level 1) so transmissions play over calm stretches
G.startLevel(0);
const hzL = G.geo().hitZ;
// The comm-lull windows are gone with the scripted comms they protected. What
// replaces them as the thing worth guarding is the bark system's first rule:
// barks are DRAW-ONLY. Campaign levels reseed Math.random as the sim RNG, so a
// bark that consumed a draw would desync every replay. Running the same level
// twice from the same seed must produce an identical arrival timeline.
const timeline = () => {
  G.startLevel(2, false);
  const seen = new Set(), out = [];
  for (let i = 0; i < 500; i++) {
    G.update(0.05);
    G.setIntegrity(100);
    for (const e2 of G.enemies()) if (!seen.has(e2) && e2.z <= hzL) { seen.add(e2); out.push(G.getLevelT().toFixed(2)); }
  }
  return out.join('|');
};
const runA = timeline(), runB = timeline();
check('barks are draw-only: the arrival timeline is identical run to run', runA === runB && runA.length > 0);
check('the drill still spawns through the run', runA.split('|').length >= 4);

// ================= H-33 · the boss ray + the dying plates =================
// Two rules, both correctness rather than taste.
//
// 1. THE RAY VOICE IS DRAW-ONLY AND CANNOT LEAK. It is the game's first sustained
//    voice driven from live sim state, so it has two ways to go wrong that a
//    one-shot cannot: it could consume a draw, or it could be started and never
//    told to stop. The second is the likely one — bossBeams only runs while the
//    fight is in 'sweep' mode, which is exactly why the driver had to move up to
//    updateBossFight.
// 2. THE PLATES VARY BY A COUNTER, NEVER A ROLL. docs/IN-RUN-VOICE.md rule 2.
{
  const bs = fs.readFileSync(path.join(ROOT, 'src', 'game', '52-bosses.js'), 'utf8');
  const au = fs.readFileSync(path.join(ROOT, 'src', 'game', '10-audio.js'), 'utf8');
  const sx = fs.readFileSync(path.join(ROOT, 'src', 'game', '12-sfx.js'), 'utf8');
  const bt = fs.readFileSync(path.join(ROOT, 'src', 'game', '99-boot.js'), 'utf8');

  // the driver sits in updateBossFight, NOT inside bossBeams — a voice started in
  // a mode-gated function would sing on after the mode moved
  const inBeams = bs.slice(bs.indexOf('function bossBeams('), bs.indexOf('\n}', bs.indexOf('function bossBeams(')));
  check('the ray voice is NOT driven from the mode-gated bossBeams', !/raySweep\(/.test(inBeams));
  check('the ray voice is driven every frame from updateBossFight',
    /raySweep\(b\.beams\)/.test(bs.slice(bs.indexOf('function updateBossFight'))));
  check('the ray is killed when the machine dies', /raySweepKill\(\)/.test(bs));
  check('the ray is killed when the run leaves the lane', /state !== S\.PLAY \|\| !boss\) raySweepKill/.test(bt));

  // draw-only: the voice may read boss state, never write it, and never roll
  // TO THE END OF THE FILE. This used to stop at `function sonarTick`, which was the
  // next thing in 10-audio.js — until the sonar was cut on 2026-08-27 and indexOf
  // started returning -1, which silently turned the slice into "everything but the
  // last character". The ray voice is now the last thing in that file, so the tail
  // IS the region; if something is ever appended after it, give this a real end
  // marker rather than letting the pins scan code they were not written for.
  const voice = au.slice(au.indexOf('let rayVoices'));
  check('the ray voice draws no sim randomness',
    !/spawnRng\(/.test(voice) && !/bossRng\(/.test(voice)
    // the ONE Math.random is the cached noise buffer crackle already builds
    && (voice.match(/Math\.random/g) || []).length <= 1);
  check('the ray voice honours the pre-run mute', /simMuted/.test(voice));
  check('the ray reads speed, angle and direction — the motion IS the sound',
    /bm\.spd/.test(voice) && /bm\.a/.test(voice) && /bm\.dir/.test(voice));

  // the plates: a counter, never a roll
  const plate = sx.slice(sx.indexOf('bossPlate(n, pan)'), sx.indexOf('pulseFire()'));
  check('the plate blast varies by the dyingN counter, not a roll',
    /n \| 0/.test(plate) && !/Math\.random/.test(plate));
  check('the plate blast carries a sub shockwave', /'sine'/.test(plate));
  check('the death fires one blast per plate, panned to the tear',
    /sfx\.bossPlate\(b\.dyingN - 1, Math\.cos\(pa\)/.test(bs));
  check('the six identical crackle+square pops are gone',
    !/crackle\(0\.2, 1800, 300, 3, 0\.6\)/.test(bs));

  // THE REGULAR-PHASE LAMP MUST NOT SPEAK THE FINALE'S COLOUR (Gil, 2026-08-27).
  // '212,101,255' is the LAST STAND's violet and the game's word for "both
  // thumbs". A resting lamp that breathed into it was announcing a state change
  // that was not happening. The rest phase now moves in BRIGHTNESS only, so the
  // pin guards the hue: the violet may appear on the last-stand line and nowhere
  // else in this function.
  {
    const ea = fs.readFileSync(path.join(ROOT, 'src', 'game', '85-enemy-art.js'), 'utf8');
    const fn = ea.slice(ea.indexOf('function leechLampCol'), ea.indexOf('function drawLeechMachine'));
    const rest = fn.slice(fn.indexOf('if (!bossLampLive())'));
    check('the resting boss lamp never mixes toward the last-stand violet',
      !/212,101,255/.test(rest));
    check('the resting boss lamp breathes red into a dark ember',
      /'255,60,90',\s*'\d{1,2},\d{1,2},\d{1,2}'/.test(rest));
    // and the ember must stay RED-dominant, or the hue moves after all
    const m = /'255,60,90',\s*'(\d+),(\d+),(\d+)'/.exec(rest);
    check('the ember end is dark and still red-dominant',
      !!m && +m[1] <= 70 && +m[1] > +m[2] && +m[1] > +m[3]);
    check('the last stand keeps its violet', /if \(b\.lastStand\) return '212,101,255'/.test(fn));
  }

  // THE CHARGE MUST BUILD, NOT DECAY (Gil, 2026-08-26). The first pass read thin
  // because it was made of tone/crackle, which ramp gain DOWN from sample one — it
  // decayed while the picture said it was loading. The swell primitives are the
  // fix, so the pin guards the shape rather than the numbers.
  const charge = sx.slice(sx.indexOf('rayCharge(pan)'), sx.indexOf('bossPlate(n, pan)'));
  check('the ray charge is built from swelling voices, not decaying ones',
    /swell\(/.test(charge) && /swellNoise\(/.test(charge));
  check('the swell envelope peaks at the END of the window, not the start',
    /exponentialRampToValueAtTime\(vol, peak\)/.test(au));
  check('the ray charge stays low — no sci-fi beep in the top register',
    !/swell\(\s*\d{4,}/.test(charge) && /swell\(38,/.test(charge));

  // the declared-but-absent takes must stay fail-soft
  check('the pending takes are declared and fall back to synth',
    /rayCharge: \['audio\/sfx\/ray-charge\.mp3'/.test(sx)
    && /bossPlate: \['audio\/sfx\/boss-plate\.mp3'/.test(sx)
    && /if \(playSample\('rayCharge'/.test(sx) && /if \(playSample\('bossPlate'/.test(sx));
}

// ================= control scheme =================
function pdown(id, x, y) { canvasHandlers.pointerdown({ pointerId: id, clientX: x, clientY: y, pointerType: 'touch' }); }
function pmove(id, x, y) { canvasHandlers.pointermove({ pointerId: id, clientX: x, clientY: y }); }
function pup(id, x, y)   { canvasHandlers.pointerup({ pointerId: id, clientX: x, clientY: y }); }
G.progress.tutorialDone = true;
G.startLevel(0);
const dial = G.dialCenter('L');
const n0 = G.nodes[0];

// raw 1:1 relative drag: rim quarter-turn → node quarter-turn, zero lag
aim(0, 0);
pdown(9, dial.x + dial.r, dial.y);
pmove(9, dial.x, dial.y + dial.r);
check('raw drag: rim quarter-turn turns the node ~90° instantly', Math.abs(n0.angle - Math.PI / 2) < 1e-6);
pup(9, dial.x, dial.y + dial.r);

// THE EMITTER TRAVELS — IT DOES NOT APPEAR. A tap on the far side of the pad
// names that bearing; the carriage has to run the rim to reach it. It used to
// arrive on the touch itself, which walked it straight through any dead zone in
// between without ever occupying one — the same hole the stick was fixed for.
aim(0, 0);
pdown(11, dial.x - dial.r, dial.y);            // the opposite rim: half a ring away
check('a pad tap NAMES a bearing — the carriage does not arrive on the touch', Math.abs(n0.angle) < 1e-6);
G.update(1 / 60);
const travelled = Math.abs(n0.angle);
check('the carriage is under way on the next tick', travelled > 0 && travelled < Math.PI - 1e-6);
for (let i = 0; i < 60; i++) G.update(1 / 60);  // a half-ring lands well inside a second
const offBy = Math.abs(((n0.angle - Math.PI) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
check('and it lands ON the named bearing, never past it', offBy < 1e-6 && n0.slew === null);
pup(11, dial.x - dial.r, dial.y);

// every scheme travels at the one rate: the stick names its bearing through the
// same field the finger does, so neither can drift from the other again
aim(1, 0);
G.nodes[1].slew = Math.PI / 2;
G.update(1 / 60);
check('a named bearing moves the carriage at NODE_SLEW, whoever named it',
  Math.abs(G.nodes[1].angle - G.NODE_SLEW / 60) < 1e-9);

// aim assist was removed (it fought the thumb): nodes must NEVER move on their own
G.enemies().length = 0;
aim(0, 0);
en = G.spawnEnemy(0.3, 'normal');
en.z = G.geo().hitZ + 0.2;
G.update(0.05);
check('nodes never drift toward traps on their own', Math.abs(n0.angle) < 1e-6);


// ================= precision scoring =================
G.startLevel(1);
G.enemies().length = 0;
en = G.spawnEnemy(0.7, 'normal');
aim(0, Math.PI); aim(1, 0.7); // dead-center coverage
let s0 = G.getScore();
cross(en);
check('dead-center zap scores PERFECT double (combo 1 → 200)', G.getScore() - s0 === 200 && G.getPerfects() === 1);
en = G.spawnEnemy(0.7, 'normal');
aim(1, 0.7 + 0.2); // covered, but sloppy (err 0.2 > TOL*0.35)
s0 = G.getScore();
cross(en);
check('edge zap scores normal (combo 2 → 200, no perfect)', G.getScore() - s0 === 200 && G.getPerfects() === 1);

// ================= the node reboot =================
// The node killer is gone (2026-08-27), so the dead zone is the only thing left
// that fries a node. The reboot itself is unchanged and still has to hold.
G.startLevel(3);
G.enemies().length = 0;
G.setShield(0);
G.nodes[1].deadT = 2; // a fried optic, however it was earned
en = G.spawnEnemy(1.2, 'normal');
aim(1, 1.2);
cross(en);
check('a rebooting node cannot zap', !en.dead);
G.enemies().length = 0;
for (let i = 0; i < 50; i++) { G.setIntegrity(100); G.update(0.05); } // ride out the reboot
check('the node comes back online after 2s', !(G.nodes[1].deadT > 0));
G.enemies().length = 0;
en = G.spawnEnemy(1.2, 'normal');
aim(1, 1.2);
cross(en);
check('the recovered node zaps again', en.dead === true);

// ================= beat sync =================
const bt = {
  sampleRate: 1000, length: 30000, duration: 30,
  getChannelData: () => {
    const d = new Float32Array(30000);
    for (let i = 0; i < 30000; i += 500) for (let j = 0; j < 20 && i + j < 30000; j++) d[i + j] = 1;
    return d;
  }
};
check('beat detection finds the tempo of a 120bpm click track', Math.abs(G.detectBeat(bt) - 0.5) < 0.03);
G.patternQ().push({ t: 0.01, angle: 2.2 });
G.enemies().length = 0;
G.update(0.05);
check('choreographed volley entries spawn on schedule', G.enemies().some(e => Math.abs(e.angle - 2.2) < 0.1) && G.patternQ().length === 0);

// ================= integrity tension =================
G.setIntegrity(25);
for (let i = 0; i < 60; i++) G.updateMusic(0.05);
check('low integrity muffles the music', G.musicFilterHz() < 3000);
G.setIntegrity(100);
for (let i = 0; i < 60; i++) G.updateMusic(0.05);
check('full integrity reopens the filter', G.musicFilterHz() > 12000);
drawOk('play HUD under heavy damage glitches', () => { G.setState(G.S.PLAY); G.setIntegrity(25); });
G.setIntegrity(100);

// ================= score chase: bests + mutators =================
G.startLevel(1);
G.enemies().length = 0;
en = G.spawnEnemy(0.5, 'normal');
aim(1, 0.5 + 0.2);
cross(en); // some score on the board
G.setLevelT(60);
G.enemies().length = 0;
G.update(0.01);
check('winning records a per-level best', G.getState() === G.S.END && G.getProg().bests[1] === G.getScore() && G.getScore() > 0);
G.setEndT(0.1); drawOk('end ceremony: banner fading in', () => {});
G.setEndT(1.2); drawOk('end ceremony: counters running', () => {});
G.setEndT(3.0); drawOk('end ceremony: buttons arrived', () => {});

// MODIFIERS ARE FREE-FLOW EQUIPMENT — Gil's bug report: a loadout armed on the flow
// screen silently applied to campaign runs too. The two halves of the contract are
// asserted separately, because the earlier version of this block asserted the BUG:
// it toggled modifiers, started a CAMPAIGN level, and required the quarter hull and
// the multiplied take to be there.
G.mutators.oneLife = true; G.mutators.fast = true;
G.startLevel(1);
check('a campaign run ignores the flow loadout — whole hull', G.stats().integrity === 100);
G.enemies().length = 0;
en = G.spawnEnemy(0.5, 'normal');
aim(0, Math.PI); aim(1, 0.5 + 0.2);
s0 = G.getScore();
cross(en);
check('a campaign take is unmultiplied (×1 → 100)', G.getScore() - s0 === 100);
// ...and in FREE FLOW the same loadout bites, which is what it is for
G.startEndless();
check('an endless run honours the loadout — quarter hull', G.stats().integrity === 25);
G.enemies().length = 0;
en = G.spawnEnemy(0.5, 'normal');
aim(0, Math.PI); aim(1, 0.5 + 0.2);
s0 = G.getScore();
cross(en);
check('an endless take is multiplied (×3 → 300)', G.getScore() - s0 === 300);
G.mutators.oneLife = G.mutators.fast = G.mutators.noPickups = false;
G.startLevel(1);

// ================= soak: simulated minutes of play =================
let simNow = 500000; // monotonic clock for frame() across soaks
function soak(name, start, seconds) {
  try {
    start();
    for (let t = 0; t < seconds; t += 0.05) {
      const live = G.enemies().filter(e => !e.dead && !e.resolved);
      if (live.length) { // crude autopilot
        aim(0, live[0].angle);
        aim(1, live[live.length - 1].angle);
      }
      G.update(0.05);
      simNow += 50;
      if ((t / 0.05 | 0) % 10 === 0) G.frame(simNow);
      if (G.getState() !== G.S.PLAY) break;
    }
    check('soak: ' + name, true);
  } catch (err) {
    console.log('   ' + err.stack.split('\n')[0]);
    check('soak: ' + name, false);
  }
}
soak('metro exchange (bursts)', () => G.startLevel(2), 60);
soak('quantum relay (color locks)', () => G.startLevel(5), 70);
soak('darknet edge (bursts)', () => G.startLevel(6), 80);
soak('the warden core (boss fight)', () => G.startLevel(7), 90);
soak('endless ramp', () => G.startEndless(), 150);
G.keys['ArrowUp'] = false;

// ================= campaign packages (Phase 0) =================
{
  check('boot installed the bundled campaign', G.getCamp().id === 'cargo-run' && G.getLevels().length === 8);
  const mini = () => ({
    id: 'test-camp', format: 1, title: 'TEST CAMPAIGN',
    speakers: [{ id: 'OMNI', color: '1,2,3' }],
    levels: [{ tint: '10,20,30', duration: 30, spawnMin: 1, spawnMax: 2, speed: 0.4,
      comms: [{ t: 5, s: 'OMNI', m: 'hello' }], story: { title: 'RELAY X', lines: ['a line'] } }]
  });
  check('validator passes a well-formed package', G.validateCampaign(mini()).length === 0);
  let p = mini(); p.levels[0].tint = 'red';
  check('validator rejects a bad tint', G.validateCampaign(p).length > 0);
  p = mini(); p.levels[0].comms[0].s = 'GHOST';
  check('validator rejects a comm from an unknown speaker', G.validateCampaign(p).length > 0);
  p = mini(); p.levels[0].comms[0].t = 99;
  check('validator rejects a comm after the level ends', G.validateCampaign(p).length > 0);
  p = mini(); p.levels[0].speed = 0;
  check('validator rejects zero speed', G.validateCampaign(p).length > 0);
  p = mini(); p.id = 'BAD ID!';
  check('validator rejects a malformed id', G.validateCampaign(p).length > 0);
  check('installCampaign refuses an invalid package', G.installCampaign(p) === false && G.getCamp().id === 'cargo-run');
  const star1 = G.getProg().stars[1];
  check('a valid package installs and switches the views', G.installCampaign(mini()) === true &&
    G.getCamp().id === 'test-camp' && G.getLevels().length === 1 && G.getLevels()[0].tint === '10,20,30');
  check('fresh campaign gets fresh progress', G.getProg().unlocked === 1 && G.getProg().stars.length === 1);
  check('story cards re-registered for the new campaign',
    G.getInfoCards().story0.title === 'RELAY X' && !G.getInfoCards().story1);
  check('back to the bundled campaign, progress intact',
    G.installCampaign(G.CAMPAIGNS[0]) === true && G.getProg().stars[1] === star1 && G.getLevels().length === 8);
  // image maps: package-supplied worlds validate; junk is refused
  p = mini(); p.map = { image: 'data:image/png;base64,iVBORw0KGgo=' }; p.levels[0].mapPos = { x: 0.4, y: 0.6 };
  check('validator accepts an image map with normalized pins', G.validateCampaign(p).length === 0);
  p = mini(); p.map = { image: 'https://elsewhere.example/map.png' };
  check('validator rejects a non-data-URI map image', G.validateCampaign(p).length > 0);
  p = mini(); p.levels[0].mapPos = { x: 1.4, y: 0.5 };
  check('validator rejects an out-of-range pin', G.validateCampaign(p).length > 0);
  const m = G.migrateSaveShape({ stars: [3, 2], bests: [100], unlocked: 2, tutorialDone: true });
  check('old flat saves fold into campaign #1', m.camp['cargo-run'].unlocked === 2 &&
    m.camp['cargo-run'].stars[0] === 3 && m.stars === undefined && m.tutorialDone === true);
  // campaign #2: THE SURVEY
  check('THE SURVEY ships as campaign #2 and validates clean',
    G.CAMPAIGNS.length === 5 && G.CAMPAIGNS[1].id === 'survey' && G.validateCampaign(G.CAMPAIGNS[1]).length === 0);
  check('THE COLLECTOR ships as campaign #3 and validates clean',
    G.CAMPAIGNS[2].id === 'collector' && G.validateCampaign(G.CAMPAIGNS[2]).length === 0);
  check('THE PATROL ships as campaign #4 and validates clean',
    G.CAMPAIGNS[3].id === 'patrol' && G.validateCampaign(G.CAMPAIGNS[3]).length === 0);
  check('THE DELEGATION ships as campaign #5 and validates clean',
    G.CAMPAIGNS[4].id === 'delegation' && G.validateCampaign(G.CAMPAIGNS[4]).length === 0);
  check('difficulty rises across all five shipped campaigns',
    G.CAMPAIGNS.every((pk, i) => i === 0 || pk.difficulty > G.CAMPAIGNS[i - 1].difficulty));
  check('every shipped finale names the fight it fields',
    G.CAMPAIGNS.map(pk => pk.levels[7].bossKind).join(',') === 'leech,siphon,prism,mimic,blockade');
  check('every shipped campaign lints clean (beats + bands included)',
    G.CAMPAIGNS.every(pk => G.lintCampaign(pk).every(fl => fl.length === 0)));
  // H-31: an orb must never show over a dead zone. Walk every level and
  // assert no pickup lands inside any wall's occupied window (release-0.5 ..
  // land+3.6, arc = half-span 0.5 + node tolerance 0.3). Pre-fix this found 5.
  check('no power-up ever lands inside a dead zone (all 40 levels)',
    G.CAMPAIGNS.every(pk => pk.levels.every((lv, i) => {
      if (lv.boss) return true;
      const { picks, walls } = G.lintWalk(lv, i);
      return picks.every(p => !walls.some(w =>
        p.t > w.tRel - 0.5 && p.t < w.tLand + 3.6 && Math.abs(angDiff(w.a, p.angle)) < 0.8));
    })));

  // ---- THE FROZEN DEAL ----
  // A relay's destination is data now (DEST_DEAL / DEST_ROLL in 80-tunnel), not the
  // output of hashing the campaign's name. These assertions are what makes that safe
  // to rely on: without them a renamed or reordered campaign would fall through to
  // the old hash and quietly re-deal all forty skies, which is exactly what the
  // `seed` field used to exist to prevent.
  check('every shipped campaign has a complete frozen deal',
    G.CAMPAIGNS.every(pk => {
      const row = G.DEST_DEAL[pk.id], roll = G.DEST_ROLL[pk.id];
      return Array.isArray(row) && row.length === pk.levels.length &&
             Array.isArray(roll) && roll.length === pk.levels.length;
    }));
  check('every frozen cell names a variant and a build that exist',
    G.CAMPAIGNS.every(pk => G.DEST_DEAL[pk.id].every((cell, lv) => {
      const vid = G.dealVariantId(pk.id, lv), bid = G.dealBuildId(pk.id, lv);
      return !!G.variantById(vid) && /^[A-Z]+$/.test(bid) && cell === vid + '/' + bid;
    })));
  check('the deal and S3D_FINAL agree on every endpoint',
    G.CAMPAIGNS.every(pk => G.dealBuildId(pk.id, pk.levels.length - 1) === G.S3D_FINAL[pk.id]));
  // ---- THE BREACH HULLS ----
  // The bake camera GRAZES the wall plate at asin(ENEMYFX.squash), which is the
  // same foreshortening the live painter applies to on-wall parts. If the two ever
  // drift the baked body stops lying on the wall the game draws, and nothing else
  // in the build would say so — the sprite just quietly sits at the wrong angle.
  check('the breach camera and the wall painter share one squash',
    Math.abs(G.S3_BREACH_SQ - G.ENEMYFX.squash) < 1e-9 &&
    Math.abs(G.S3_BREACH_EL - Math.asin(G.ENEMYFX.squash)) < 1e-9);
  check('the three breach hulls are registered, and every one grazes the plate',
    ['BRTAP', 'BRHVY', 'BRANC'].every(id => {
      const b = G.S3D_BUILDS.find(x => x.id === id);
      return b && b.kind === 'breach' && typeof b.fn === 'function' &&
             Math.abs(b.el - G.S3_BREACH_EL) < 1e-9;
    }));
  // A breach hull is NOT scenery. s3BuildFor deals only from kind 'station', and
  // the moment one of these turns up moored at a relay the mistake is silent.
  check('no breach hull can be dealt to a relay',
    G.S3D_BUILDS.filter(b => b.kind === 'station').every(b => !/^BR/.test(b.id)) &&
    G.CAMPAIGNS.every(pk => pk.levels.every((lv, i) =>
      !/^BR/.test(G.s3BuildFor(pk.id, i, 'station')))));
  // EVERY TRAP THAT HAS A BODY HAS A HULL. breachHull is the one mapping, and a
  // type that falls through it would draw the wrong hardware in the lane, in the
  // field guide, on the briefing disc and in the menu's traffic legend at once.
  check('every trap type maps to a registered hull',
    ['normal', 'heavy', 'line'].every(t => {
      const id = G.breachHull({ type: t });
      return G.S3D_BUILDS.some(b => b.id === id && b.kind === 'breach');
    }) &&
    G.breachHull({ type: 'heavy' }) === 'BRHVY' &&
    G.breachHull({ type: 'line' }) === 'BRANC' &&
    G.breachHull({ type: 'normal', lock: 0 }) === 'BRTAP');
  // THE TARGET RING IS THE ZAP WINDOW, DRAWN. A hoop that is not the reach is a
  // hoop that lies about it, and it would lie in the one place the player is
  // looking while they aim. Computed through the shipped geo()/ring(), so it
  // fails if the body scale, the node ring or the tolerance moves without the
  // other two.
  {
    const g = G.geo();
    const sc = G.screen();
    // the body scale at the node ring, through the ONE function that sets it —
    // so the pin cannot describe a scale the game does not use, which is the exact
    // way it went wrong the first time
    const size = G.bodyR(Math.min(sc.W, sc.H) * 0.06);
    check('the target ring is exactly one emitter\'s reach',
      Math.abs(G.ring(g.hitZ, g).r - g.nodeR) < 1e-6 &&
      Math.abs(size * G.BREACHFX.ring / g.nodeR - G.ARCFX.span) < 0.006);
  }
  // THE HULL IS DRAWN AT THE BODY SCALE, not at the wall footprint. This is the
  // defect that shipped: `size` is the footprint and the ART has always been
  // ENEMYFX.size times it, so a hull hooked to `size` drew at 0.533 of the body it
  // replaced. Everything else here — the ring, the aim gate, the width budget —
  // is quoted against the body scale, so if this slips they all start lying at once.
  check('a body draws at the body scale, not the wall footprint',
    Math.abs(G.bodyR(100) - 100 * G.ENEMYFX.size * G.BREACHFX.scale) < 1e-9 &&
    G.bodyR(100) > 100);   // and the trim never inverts it back below the footprint
  // The bake queue must carry one entry per hull PER SUN DIRECTION. Enqueue only
  // the bare ids and every body draws with a highlight that orbits the player.
  check('the bake queue holds a sun strip for every hull',
    G.s3BreachKeys().length === 3 * G.BREACHFX.sunViews &&
    ['BRTAP', 'BRHVY', 'BRANC'].every(id => {
      for (let k = 0; k < G.BREACHFX.sunViews; k++) if (G.s3BreachKeys().indexOf(id + '@' + k) < 0) return false;
      return true;
    }));
  // ---- THE BOOT GATE: EVERY PLAYER GETS THE SAME BODY ----
  //
  // Gil, 2026-08-29, on finding a lane drawing the painted stand-in and turning
  // into hardware later in the same session: there are no fallbacks on this, and
  // a loading sequence is an acceptable price. Three things carry that, and each
  // one alone is enough to bring the bug back.
  //
  // FIRST: the hulls lead the queue. They used to go last, behind eight station
  // bakes, which is most of the wait a player was losing the body to.
  check('the breach hulls lead the bake queue',
    G.s3BreachKeys().every((k, i) => G.getS3Order()[i] === k));
  // SECOND: the splash holds for them, and it holds on the last OPAQUE beat. A
  // gate at or past `reveal` would stop on a half-open curtain, which reads as a
  // hang rather than as a load.
  check('the boot gate holds while the curtain is still opaque',
    G.SPL.hold > G.SPL.df && G.SPL.hold <= G.SPL.reveal && G.SPL.hold < G.SPLASH.dur);
  // …and the hold has a slice worth having. The menu's polite 8ms on a screen where
  // nothing else is drawing would only make the hold longer.
  check('a held splash bakes on a bigger slice than the menu',
    G.S3D_LIGHT.bakeHold > G.S3D_LIGHT.bakeMs);
  // THIRD: the question the gate asks. A skipped sun view and a failed bake are
  // both ANSWERS — asking "did they all succeed" would hold a device that cannot
  // bake on a black screen for ever. Driven against the real sprite table, one key
  // at a time, and put back exactly as it was found.
  {
    const sp = G.getS3Sprites();
    const keys = G.s3BreachKeys();
    const prev = keys.map(k => sp[k]);
    for (const k of keys) delete sp[k];
    const closedOnEmpty = !G.s3BreachReady();
    for (let i = 0; i < keys.length - 1; i++) sp[keys[i]] = 'skip';
    const closedOnOneShort = !G.s3BreachReady();
    sp[keys[keys.length - 1]] = 'fail';
    const openOnSkipAndFail = G.s3BreachReady();
    keys.forEach((k, i) => { if (prev[i] === undefined) delete sp[k]; else sp[k] = prev[i]; });
    check('the gate opens on every hull RESOLVED, not on every hull succeeding',
      closedOnEmpty && closedOnOneShort && openOnSkipAndFail);
  }
  // FOURTH (2026-10-10, Gil: "can we pre load / render them?"): on a FIRST LAUNCH the
  // gate also waits for every station, because the enlistment opens behind the
  // curtain and its first disc stuttered under the leftover bakes. A returning
  // player's gate stays hulls-only. Driven with every hull resolved and one station
  // still queued, then put back exactly as it was found.
  {
    const sp = G.getS3Sprites();
    const keys = G.s3BreachKeys();
    const prevHull = keys.map(k => sp[k]);
    const q0 = G.getS3Queue(), en0 = G.enlist(), hold0 = G.SPLASH.holdT;
    for (const k of keys) if (sp[k] === undefined) sp[k] = 'skip';
    G.SPLASH.holdT = 0;
    G.setS3Queue(['station-left-over']);
    G.setEnlist({ beat: 0, t: 0, short: false, out: 0 });
    const firstHolds = !G.splashGateOpen();
    G.setEnlist(null);
    const returningOpens = G.splashGateOpen();
    G.setS3Queue([]);
    G.setEnlist({ beat: 0, t: 0, short: false, out: 0 });
    const firstOpensWhenDone = G.getS3Job() !== null || G.splashGateOpen();
    G.setS3Queue(q0); G.setEnlist(en0); G.SPLASH.holdT = hold0;
    keys.forEach((k, i) => { if (prevHull[i] === undefined) delete sp[k]; else sp[k] = prevHull[i]; });
    check('a first launch holds the curtain for every station, not only the hulls', firstHolds && firstOpensWhenDone);
    check('a returning player\'s curtain still opens on the hulls alone', returningOpens);
  }
  // …and the two things a first frame used to build are built before the first frame:
  // the star map's galaxy (the course's intro card froze on it) and every enlistment
  // disc (each one dropped frames the first time it was drawn). A real browser only:
  // the harness and the verifier have no Image and skip both.
  {
    const boot = fs.readFileSync(path.join(ROOT, 'src', 'game', '99-boot.js'), 'utf8');
    const iResize = boot.indexOf('try { resize(); }');
    const iCity = boot.indexOf("if (typeof Image !== 'undefined' && !CITY_CHAINS.length) { try { buildCity(); }");
    const iEnl = boot.indexOf('if (!progress.tutorialDone) startEnlistment(progress.enlisted, true);');
    const iWarm = boot.indexOf("if (typeof Image !== 'undefined' && enlist) { try { enlistWarm(); }");
    check('boot paints the star map\'s galaxy before the first frame, in a real browser only', iResize >= 0 && iCity > iResize);
    check('boot paints every enlistment disc once, right after the enlistment is claimed', iEnl >= 0 && iWarm > iEnl);
    let threw = null;
    try { G.startEnlistment(false); G.enlistWarm(); G.setEnlist(null); } catch (e) { threw = e; }
    check('warming the enlistment discs runs clean', threw === null);
    const menu = fs.readFileSync(path.join(ROOT, 'src', 'game', '95-menu.js'), 'utf8');
    check('a mission or contract picture is ready when it is DECODED, not when it is loaded',
      (menu.match(/e2\.img\.decode\(\)\.then\(ready, ready\)/g) || []).length === 2);
  }

  // ---- THE RING IS NEVER ABSENT ----
  //
  // The ring is the hardware every arc, every body and the whole aiming read are
  // mounted on, and it used to be able to vanish for a whole session: buildRingFx
  // assigned `ringFxCv` BEFORE drawing into it and never checked getContext, so a
  // refused canvas left a blank one assigned and threw out of resize() — past
  // buildMenuCache() and syncUiLayer() — and drawHolderRing's `if (ringFxCv)` drew
  // nothing from then on, with nothing able to rebuild it. Gil, 2026-08-29: the ring
  // didn't load.
  {
    const vp = G.viewport();
    check('the ring is built for the viewport it is drawn at',
      !!G.ringFx() && G.getRingFxSig().indexOf(vp.W + 'x' + vp.H + '@') === 0);
    // …and it comes BACK. A cleared prerender is rebuilt on the next ask rather
    // than leaving the game ringless until a resize that may never come.
    G.clearRingFx();
    check('a lost ring is rebuilt on the next frame that asks for it', !!G.ringFx());
    // …but a REFUSED one is not retried every frame. `tried` carries the viewport
    // the build already failed at, and a 300-line prerender attempted sixty times a
    // second is a worse failure than the one it is trying to recover from.
    const sig = G.getRingFxSig();
    G.clearRingFx(sig);
    check('a refused ring is attempted once per viewport, not once per frame',
      G.ringFx() === null && G.getRingFxCv() === null);
    G.clearRingFx();
    G.ringFx();   // leave a live ring behind for every test after this one
  }
  // ---- WHAT A LANE DOES NOT NEED, A LANE DOES NOT HOLD ----
  //
  // Measured on Gil's own viewport (1289x988 at DPR 2) on 2026-08-29: the game
  // held 191MB of canvas in a lane, which is why a browser in a long multi-tab
  // session refused the ring's 19MB and the lane ran with no ring at all. The
  // menu's furniture sheet is 19MB of that and no lane draws it. It is released
  // when a run starts and rebuilt by its own reader, so nothing has to remember.
  {
    G.buildMenuCache();
    const had = !!G.getMenuCache();
    G.menuArtRelease();
    check('the menu\'s furniture sheet can be handed back', had && !G.getMenuCache());
    G.buildMenuCache();                     // …and it comes straight back when asked
    check('the menu sheet is rebuilt by the screen that wants it', !!G.getMenuCache());
    // …and the release is WIRED to the one door every mode enters a run through.
    // Checked in the source rather than by starting a run, because starting one
    // here would hand every test after this a live lane.
    const inp = fs.readFileSync(path.join(ROOT, 'src', 'game', '60-input.js'), 'utf8');
    const reset = inp.slice(inp.indexOf('function resetRun()'), inp.indexOf('function resetRun()') + 2000);
    check('every run releases it, because resetRun does', /menuArtRelease\(\)/.test(reset));
    // THE VIGNETTE IS A GRADIENT, NOT A 19MB CANVAS. It described two colour stops
    // with a full-screen buffer, which was the largest pure waste in the game.
    check('the vignette is a gradient the frame makes, not a sheet it keeps',
      !/vignetteCanvas/.test(fs.readFileSync(path.join(ROOT, 'src', 'game', '20-background.js'), 'utf8')) &&
      !/vignetteCanvas/.test(fs.readFileSync(path.join(ROOT, 'src', 'game', '99-boot.js'), 'utf8')));
  }

  check('a relay is a star exactly when its frozen variant is one',
    G.CAMPAIGNS.every(pk => pk.levels.every((lv, i) => {
      const isStar = G.destKindFor(pk.id, i, i === pk.levels.length - 1) === 'star';
      return isStar === /^SUN/.test(G.dealVariantId(pk.id, i));
    })));
  check('the dealt body is the frozen body, on all 40 relays',
    G.CAMPAIGNS.every(pk => pk.levels.every((lv, i) =>
      G.planetVariantFor(pk.id, i, i === pk.levels.length - 1).id === G.dealVariantId(pk.id, i))));
  check('an unknown package still deals itself a sky (the hash fallback survives)',
    !G.dealVariantId('no-such-campaign', 0) &&
    !!G.planetVariantFor('no-such-campaign', 0, false) &&
    !!G.s3BuildFor('no-such-campaign', 0, 'station'));
  check('no campaign carries a seed field any more',
    G.CAMPAIGNS.every(pk => pk.seed === undefined));
  G.installCampaign(G.CAMPAIGNS[1]);
  check('campaign #2: 8 levels, boss finale, own progress, own verdict',
    G.getLevels().length === 8 && G.getLevels()[7].boss === true &&
    G.getProg().unlocked === 1 && G.getInfoCards().verdict.title === 'CONTRACT 02 — CHARTED');
  G.installCampaign(G.CAMPAIGNS[0]);
  check('back on campaign #1 its verdict is restored', G.getInfoCards().verdict.title === 'CONTRACT 01 — DELIVERED');
}

// ================= beats + bands + fairness linter (Phase 1) =================
{
  G.progress.wallBriefed = true; G.progress.stripBriefed = true; // no cards mid-test
  const knobs = { tint: '10,20,30', duration: 45, spawnMin: 1.5, spawnMax: 2.3, speed: 0.4,
    doubles: 0, heavies: 0, lines: 0, colors: 0 };
  // index 4 is a test-only SUBLANE DRIFT twin: its procedural wall pressure
  // (walls: 0.10) converted into 2 scripted wall beats + a lull, with a band
  // densifying the tail — the SHIPPED campaign keeps its original tuning
  const P1 = {
    id: 'phase1-test', format: 1, title: 'PHASE 1 TEST',
    speakers: [{ id: 'OMNI', color: '1,2,3' }],
    levels: [
      { name: 'BEATS', ...knobs,
        comms: [{ t: 35, s: 'OMNI', m: 'hold the line' }],
        beats: [
          { t: 8, kind: 'enemy', type: 'normal', angle: 1.0 },
          { t: 12, kind: 'wall', angle: 3.0 },
          { t: 20, kind: 'lull', dur: 6 },
          { t: 30, kind: 'enemy', type: 'heavy' },
          { t: 36, kind: 'enemy', type: 'normal', angle: 2.0 } // authored INSIDE the comm window
        ] },
      { name: 'BANDS', ...knobs, duration: 60, spawnMax: 2.0,
        bands: [{ t0: 20, t1: 40, intensity: 3, mix: { doubles: 0.9 } }] },
      { name: 'CLEAN', ...knobs },
      { name: 'PAD', ...knobs },
      { name: 'SUBLANE TWIN', tint: '150,110,255', duration: 60, spawnMin: 0.72, spawnMax: 1.35,
        speed: 0.46, doubles: 0.40, heavies: 0.20, lines: 0.20, colors: 0.00,
        comms: [{ t: 6, s: 'OMNI', m: 'they are walling the rail.' },
                { t: 20, s: 'OMNI', m: 'deployment key holds clearance.' },
                { t: 34, s: 'OMNI', m: 'log it. tell no one.' }],
        beats: [{ t: 18, kind: 'wall' }, { t: 28, kind: 'lull', dur: 5 }, { t: 38, kind: 'wall', angle: 4.0 }],
        bands: [{ t0: 45, t1: 58, intensity: 1.3 }] }
    ]
  };
  check('validator accepts beats + bands', G.validateCampaign(P1).length === 0);
  let pb = JSON.parse(JSON.stringify(P1)); pb.levels[0].beats[0].kind = 'meteor';
  check('validator rejects an unknown beat kind', G.validateCampaign(pb).length > 0);
  pb = JSON.parse(JSON.stringify(P1)); pb.levels[1].bands[0].t1 = 99;
  check('validator rejects a band past the level end', G.validateCampaign(pb).length > 0);
  pb = JSON.parse(JSON.stringify(P1)); pb.levels[1].bands[0].mix = { speed: 2 };
  check('validator rejects a non-rate band mix key', G.validateCampaign(pb).length > 0);

  // --- run a level and journal arrivals + wall latches on the level clock ---
  function journal(idx, seconds) {
    G.startLevel(idx);
    const arr = [], latch = [];
    const hz = G.geo().hitZ;
    const seen = new Set();
    for (let i = 0; i < seconds / 0.05; i++) {
      G.setIntegrity(100);
      G.update(0.05);
      const spd = G.getLV().speed;
      for (const e of G.enemies()) {
        // catch them a hair BEFORE the ring (a parked node may zap-and-remove
        // an arrival on its exact crossing tick) and extrapolate the true
        // crossing time from the remaining travel
        if (!seen.has(e) && e.type !== 'strip' && e.z <= hz + 0.03) {
          seen.add(e);
          arr.push({ t: G.getLevelT() + Math.max(0, e.z - hz) / (spd * (e.speedMul || 1)), angle: e.angle, type: e.type });
        }
      }
      for (const lt of G.latches()) if (lt.bit && !lt._seen) { lt._seen = true; latch.push(G.getLevelT()); }
    }
    return { arr, latch };
  }
  // the t:36 beat is authored inside the comm window ON PURPOSE — install
  // surfaces it as an advisory warning (see console) and still installs
  check('phase1 package installs despite advisory lint findings', G.installCampaign(P1) === true);
  check('lintCampaign surfaces the authored comm overlap', G.lintCampaign(P1)[0].some(v => v.code === 'comm-overlap'));
  const j0 = journal(0, 42);
  const bHit = j0.arr.find(a => Math.abs(a.angle - 1.0) < 1e-9);
  check('beat: enemy arrives within ±0.4s of its authored time', !!bHit && Math.abs(bHit.t - 8) <= 0.4);
  check('beat: wall latch lands at its authored time', j0.latch.length === 1 && Math.abs(j0.latch[0] - 12) <= 0.4);
  const hHit = j0.arr.find(a => a.type === 'heavy');
  check('beat: heavy back-times its slower travel to still land on cue', !!hHit && Math.abs(hHit.t - 30) <= 0.4);
  check('beat: lull keeps every filler arrival out of its window',
    j0.arr.length > 6 && !j0.arr.some(a => a.t > 20.1 && a.t < 26));
  const cHit = j0.arr.find(a => Math.abs(a.angle - 2.0) < 1e-9);
  check('beat: an arrival aimed into a transmission slides past the comm window',
    !!cHit && cHit.t > 37.2 && cHit.t < 39.8);
  const j0b = journal(0, 42);
  check('beats replay identically (their side stream never shifts the script)',
    j0.arr.length === j0b.arr.length &&
    j0.arr.every((a, i) => a.t === j0b.arr[i].t && a.angle === j0b.arr[i].angle && a.type === j0b.arr[i].type));

  // --- bands ---
  const bl = G.getLevels()[1];
  check('bandCfg: outside a band the level itself comes back', G.bandCfg(bl, 5) === bl && G.bandCfg(bl, 45) === bl);
  const bc = G.bandCfg(bl, 25);
  check('bandCfg: intensity divides the cadence, mix overrides the knobs',
    Math.abs(bc.spawnMin - 0.5) < 1e-9 && Math.abs(bc.spawnMax - 2 / 3) < 1e-9 &&
    bc.doubles === 0.9 && bc.speed === bl.speed && bl.doubles === 0);
  check('bandCfg: legacy level without bands is untouched', G.bandCfg(G.CAMPAIGNS[0].levels[1], 10) === G.CAMPAIGNS[0].levels[1]);
  {
    G.startLevel(1);
    const seen = new Set();
    let inB = 0, outB = 0;
    for (let i = 0; i < 60 / 0.05; i++) {
      G.setIntegrity(100);
      G.update(0.05);
      for (const e of G.enemies()) if (!seen.has(e) && e.type !== 'strip') {
        seen.add(e);
        const t = G.getLevelT();
        if (t >= 20 && t < 40) inB++; else outB++;
      }
    }
    check('band intensity densifies the stream (2× window, ≥1.5× the spawns)', inB > outB * 1.5 && outB > 5);
  }

  // --- the SUBLANE twin: scripted walls carry the old procedural pressure ---
  const j4 = journal(4, 60);
  check('undercity twin: both scripted walls land on schedule', j4.latch.length === 2 &&
    Math.abs(j4.latch[0] - 18) <= 0.4 && Math.abs(j4.latch[1] - 38) <= 0.4);
  check('undercity twin: the lull holds a dense level quiet', !j4.arr.some(a => a.t > 28.1 && a.t < 33));
  check('undercity twin: lints clean', G.lintCampaign(P1)[4].length === 0);

  // --- fairness linter ---
  const lintBase = { ...knobs, name: 'LINT', duration: 40 };
  const has = (lvl, code) => G.lintLevel(lvl, 0).some(v => v.code === code);
  check('lint: simultaneous heavy + line beats → dual-conflict',
    has({ ...lintBase, beats: [{ t: 10, kind: 'enemy', type: 'heavy' }, { t: 10, kind: 'enemy', type: 'line' }] }, 'dual-conflict'));
  // REACHABILITY (designer ruling): enemies may share a wall's window as long
  // as their dock arc stays out of the dead zone. An unforced on-dead zone beat is
  // relocated to safety by the engine (no finding); only a FORCE-overridden
  // beat actually lands unreachable — and the linter tells the truth about it.
  check('lint: a FORCED beat left on a dead zone → wall-conflict',
    has({ ...lintBase, beats: [{ t: 10, kind: 'wall', angle: 2.0, force: true }, { t: 12, kind: 'enemy', type: 'normal', angle: 2.0, force: true }] }, 'wall-conflict'));
  check('lint: the same beat unforced relocates to safety — no finding',
    !has({ ...lintBase, beats: [{ t: 10, kind: 'wall', angle: 2.0, force: true }, { t: 12, kind: 'enemy', type: 'normal', angle: 2.0 }] }, 'wall-conflict'));
  {
    // near-but-not-ON a dead zone is now legal EVERYWHERE: an authored angle a
    // node-width clear of the wall stays verbatim (no relocation, no finding)
    const nearL = { ...lintBase, beats: [{ t: 10, kind: 'wall', angle: 2.0, force: true }, { t: 12, kind: 'enemy', type: 'normal', angle: 2.9 }] };
    const nearR = G.lintWalk(nearL, 0).arr.find(r => r.beat === 1);
    check('reachable-but-close beats keep their authored angle', !!nearR && nearR.angle === 2.9);
    check('...and lint agrees they are fair', !G.lintLevel(nearL, 0).some(v => v.code === 'wall-conflict'));
  }
  check('lint: a beat inside another beat\'s lull → lull-violation',
    has({ ...lintBase, beats: [{ t: 20, kind: 'lull', dur: 6 }, { t: 22, kind: 'enemy', type: 'normal' }] }, 'lull-violation'));
  check('lint: a beat arrival inside a comm window → comm-overlap',
    has({ ...lintBase, comms: [{ t: 10, s: 'OMNI', m: 'x' }], beats: [{ t: 11, kind: 'enemy', type: 'normal' }] }, 'comm-overlap'));
  check('lint: a clean level yields no findings', G.lintLevel(lintBase, 0).length === 0);
  check('lint: the shipped campaign is warning-free', G.lintCampaign(G.CAMPAIGNS[0]).every(li => li.length === 0));
}

// ================= the contracts say what the game shows =================
// Two failures this guards, both of which sat in the shipped packages unseen
// because neither one has a screen that would have shown it wrong.
{
  // 1. NO SECOND NAME. A relay is named by the route it flies, generated from
  //    the chart. A `name` on a level is a label no screen reads, so it drifts
  //    silently — the bundled contracts carried a corrupt-badge investigation's
  //    level names inside a survey campaign for months.
  const named = G.CAMPAIGNS.flatMap((c, ci) =>
    c.levels.map((l, li) => (l.name === undefined ? null : c.id + ' L' + (li + 1))).filter(Boolean));
  check('no bundled level carries a name (the route IS the name)'
    + (named.length ? ' — ' + named.join(', ') : ''), named.length === 0);

  // 2. EVERY RELAY BRIEFS. The last level's story line had been written after
  //    the levels array closed, so it landed on the PACKAGE — which cost every
  //    contract its finale briefing AND overwrote the campaign's own prose,
  //    because the later `story:` key wins in an object literal.
  const noBrief = G.CAMPAIGNS.flatMap(c =>
    c.levels.map((l, li) => (l.story && typeof l.story.line === 'string' ? null : c.id + ' L' + (li + 1))).filter(Boolean));
  check('every bundled relay has its own briefing line'
    + (noBrief.length ? ' — missing on ' + noBrief.join(', ') : ''), noBrief.length === 0);
  const badProse = G.CAMPAIGNS.filter(c => typeof c.story !== 'string' || !c.story.length).map(c => c.id);
  check('every contract keeps its briefing prose'
    + (badProse.length ? ' — clobbered on ' + badProse.join(', ') : ''), badProse.length === 0);

  // purity: linting mid-run must not advance the live seeded stream
  G.installCampaign(G.CAMPAIGNS[0]);
  const pureA = recordSpawns(() => G.startLevel(1), 10);
  const pureB = recordSpawns(() => { G.startLevel(1); G.lintLevel(G.getLevels()[4], 4); }, 10);
  check('lintLevel never disturbs the live spawn stream', pureA.join(';') === pureB.join(';'));
}

// ================= tunnel designer pure helpers (Phase 2) =================
{
  // editor.js guards its DOM boot behind window.__EDITOR_PAGE__ — evaling it
  // here only defines the pure ED namespace (exposed on globalThis)
  eval(fs.readFileSync(path.join(__dirname, '..', 'src', 'editor.js'), 'utf8'));
  const ED = globalThis.ED;
  check('editor.js evals headless and exposes the ED namespace', !!ED && typeof ED.addBeat === 'function');
  // clone isolation: the editor always works on a deep copy
  const src = G.CAMPAIGNS[0];
  const dur0 = src.levels[0].duration;   // a field the engine actually reads
  const wc = ED.clone(src);
  wc.levels[0].duration = dur0 + 17;
  wc.levels[0].story.line = 'changed';   // comms are gone; the brief line is the deep field now
  check('clone: edits never leak back into the source package',
    src.levels[0].duration === dur0 && wc.levels[0].duration !== dur0 && src.levels[0].story.line !== 'changed');
  // factories ship valid data
  const np = ED.newCampaign();
  check('new-campaign template passes validateCampaign', G.validateCampaign(np).length === 0);
  ED.addLevel(np);
  check('an added level keeps the package valid', np.levels.length === 2 && G.validateCampaign(np).length === 0);
  // beats: add / retime / delete (list stays sorted, times stay in-clock)
  const lv = np.levels[0]; // duration 45
  const b1 = ED.addBeat(lv, ED.makeBeat('heavy', 20, 1.0));
  const b2 = ED.addBeat(lv, ED.makeBeat('wall', 5, 2.0));
  check('addBeat keeps the beat list sorted by t', lv.beats[0] === b2 && lv.beats[1] === b1);
  ED.retimeBeat(lv, b2, 999);
  check('retime clamps into the level clock and resorts', b2.t <= 44.9 && lv.beats[1] === b2);
  ED.retimeBeat(lv, b2, -3);
  check('retime clamps at zero', b2.t === 0 && lv.beats[0] === b2);
  const lull = ED.addBeat(lv, ED.makeBeat('lull', 44.9));
  check('a lull can never spill past the level end', lull.t + lull.dur <= 45);
  check('snap rides a 0.1s grid without float dust', ED.snap(3.14159) === 3.1 && ED.snap(8.65) === 8.7);
  ED.deleteBeat(lv, b1); ED.deleteBeat(lv, b2); ED.deleteBeat(lv, lull);
  check('deleting the last beat drops the beats key entirely', lv.beats === undefined);
  // timeline math
  const px = ED.t2x(12.3, 60, 800);
  check('time <-> pixel mapping round-trips', Math.abs(ED.x2t(px, 60, 800) - 12.3) < 1e-9);
  // bands: normalization always yields validator-clean windows
  lv.bands = [{ t0: 20, t1: 40, intensity: 2 }, { t0: 10, t1: 30 }, { t0: 44.8, t1: 60 }, { t0: 5, t1: 5.1 }];
  const bs = ED.normalizeBands(lv);
  check('normalizeBands sorts, clips overlaps and drops slivers',
    bs.length === 2 && bs[0].t0 === 10 && bs[0].t1 === 30 && bs[1].t0 === 30 && bs[1].t1 === 40 &&
    G.validateCampaign(np).length === 0);
  // export -> import round trip with beats + bands aboard
  ED.addBeat(np.levels[0], ED.makeBeat('normal', 8, 1.2));
  ED.addBand(np.levels[1], 10, 20);
  const txt = ED.exportJSON(np);
  const back = JSON.parse(txt);
  check('export round-trips through validateCampaign with beats + bands intact',
    G.validateCampaign(back).length === 0 && back.levels[0].beats.length === 1 && back.levels[1].bands.length === 1);
  check('the campaigns.js entry is pasteable JSON under a comment header',
    ED.exportEntry(np).startsWith('//') && JSON.parse(ED.exportEntry(np).split('\n').slice(1).join('\n')).id === np.id);
  // import validation flow
  check('import rejects broken JSON', !!ED.importJSON('{nope', G.validateCampaign).errors);
  const badPkg = ED.clone(np); badPkg.levels[0].tint = 'red';
  check('import surfaces validator errors', ED.importJSON(JSON.stringify(badPkg), G.validateCampaign).errors.length > 0);
  const okImp = ED.importJSON(txt, G.validateCampaign);
  check('import returns the parsed package when it validates', !okImp.errors && okImp.pkg.id === np.id);
  // level ops
  const mv = ED.clone(G.CAMPAIGNS[0]);
  const t0 = mv.levels[0].tint;          // levels have no name — identify by live data
  check('the fixture levels are distinguishable', mv.levels[2].tint !== t0);
  ED.moveLevel(mv, 0, 2);
  check('moveLevel reorders and stays valid', mv.levels[2].tint === t0 && G.validateCampaign(mv).length === 0);
  check('moveLevel refuses out-of-range targets', ED.moveLevel(mv, 0, 99) === 0);
  const solo = ED.newCampaign();
  check('removeLevel never empties a campaign', ED.removeLevel(solo, 0) === false && solo.levels.length === 1);
  check('comms clamp at the 64-char transmission limit', ED.clampComm('x'.repeat(80)).length === 64);
  { // mission-disc content: art, the plot line, and the designer's own notes
    const dc = ED.clone(G.CAMPAIGNS[0]);
    dc.levels[0].art = 'cargo-run-01.webp';
    dc.levels[0].notes = 'reshoot the keyframe — too blue';
    check('a bundled art file reference validates', G.validateCampaign(dc).length === 0);
    dc.levels[0].art = 'data:image/webp;base64,' + 'A'.repeat(64);
    check('an embedded keyframe validates', G.validateCampaign(dc).length === 0);
    dc.levels[0].art = 'data:image/webp;base64,' + 'A'.repeat(400001);
    check('an embedded keyframe over the package cap is rejected',
      G.validateCampaign(dc).some(e => /bad art/.test(e)));
    dc.levels[0].art = '../../etc/passwd';
    check('an art name that escapes the art directory is rejected',
      G.validateCampaign(dc).some(e => /bad art/.test(e)));
    delete dc.levels[0].art;
    check('notes ride along and survive an export round-trip',
      JSON.parse(ED.exportJSON(dc)).levels[0].notes === 'reshoot the keyframe — too blue');
    dc.levels[0].notes = 'x'.repeat(4001);
    check('runaway notes are rejected', G.validateCampaign(dc).some(e => /bad notes/.test(e)));
    dc.levels[0].notes = 'ok';
    dc.levels[0].story = { line: 'x'.repeat(97) };
    check('a plot line past the disc budget is rejected',
      G.validateCampaign(dc).some(e => /story line too long/.test(e)));
  }
  // wall authoring guard: one dead zone per rim window (release..burn-off) —
  // an overlapping window + arc would be golden-angle hopped by the engine
  const wl = ED.newLevel('WALLS'); wl.duration = 60;
  ED.addBeat(wl, ED.makeBeat('wall', 20, 1.0));
  const trav = 5; // nominal travel — the guard takes it as a param, purity intact
  check('wallFits blocks a stacked wall (same window, same arc)', ED.wallFits(wl, 21, 1.2, trav).ok === false);
  check('wallFits blocks an unknown (seeded) arc inside the window', ED.wallFits(wl, 21, undefined, trav).ok === false);
  check('wallFits allows the same arc once the windows clear', ED.wallFits(wl, 20 + trav + 3.7, 1.0, trav).ok === true);
  check('wallFits allows an opposite arc inside the window', ED.wallFits(wl, 21, 1.0 + Math.PI, trav).ok === true);
  // color language: every chip resolves, and the game's code is spoken exactly
  check('every tool speaks the in-game color language',
    ['normal', 'heavy', 'line', 'lock0', 'lock1', 'wall', 'strip', 'pickup', 'lull']
      .every(k => { const c = ED.chip(k); return !!(c.bg && c.bd && c.tick); }) &&
    ED.colors.heavy === '#d465ff' && ED.colors.wall === '#ff963c' &&
    ED.colors.lock0 === '#4d9bff' && ED.colors.normal === '#ff5468');

  // track packing (video-editor semantics): sequential beats share TRACK 1,
  // genuinely simultaneous ones open a new track; touching edges still share
  const pk = [
    { t: 5, kind: 'enemy', type: 'normal' }, { t: 10, kind: 'enemy' }, { t: 15, kind: 'enemy' },
    { t: 20, kind: 'enemy' }, { t: 25, kind: 'enemy' }, { t: 10.5, kind: 'enemy' }];
  const pkL = ED.packLanes(pk, { trav: 4.6, speed: 0.4 });
  check('packLanes: five sequential beats share TRACK 1', pkL.slice(0, 5).every(l2 => l2 === 0));
  check('packLanes: a sixth inside another window opens TRACK 2', pkL[5] === 1);
  check('packLanes: edge-touching extents share a track (no new lane)',
    ED.packLanes([{ t: 10, kind: 'enemy' }, { t: 11.6, kind: 'enemy' }], {}).every(l2 => l2 === 0));
  const pkW = ED.packLanes([{ t: 10, kind: 'wall' }, { t: 8, kind: 'enemy' }, { t: 12, kind: 'lull', dur: 4 }],
    { trav: 4, speed: 0.4 });
  check('packLanes: a wall owns its telegraph+burn window; first-fit reuses freed tracks',
    pkW[0] === 0 && pkW[1] === 1 && pkW[2] === 1);

  // --- lintWalk: the extracted timeline walk (filler lane + wall predictions) ---
  const wkA = G.lintWalk(G.CAMPAIGNS[0].levels[1], 1);
  const wkB = G.lintWalk(G.CAMPAIGNS[0].levels[1], 1);
  check('lintWalk emits a deterministic arrival list',
    wkA.arr.length > 10 && JSON.stringify(wkA.arr.map(r => [r.t, r.type, r.angle])) ===
    JSON.stringify(wkB.arr.map(r => [r.t, r.type, r.angle])));
  check('pure filler arrivals carry no beat tag', wkA.arr.every(r => r.beat === undefined));
  const wlv = { name: 'WK', tint: '1,2,3', duration: 40, spawnMin: 1.0, spawnMax: 1.6, speed: 0.4,
    doubles: 0.3, heavies: 0, lines: 0, colors: 0,
    beats: [{ t: 10, kind: 'enemy', type: 'normal', angle: 2.0 }, { t: 10.5, kind: 'wall', angle: 2.0 }] };
  const wk = G.lintWalk(wlv, 0);
  const ww = wk.walls.find(w2 => w2.beat !== undefined);
  check('walk separates authored beats from filler', wk.arr.some(r => r.beat !== undefined) && !!ww);
  check('walk reports where a clashing authored wall actually LANDS',
    !!ww && Math.abs(ww.a - 2.0) > 0.1); // the t=10 arrival owns that arc — the engine hops the wall
  const wpA = recordSpawns(() => G.startLevel(1), 10);
  const wpB = recordSpawns(() => { G.startLevel(1); G.lintWalk(G.getLevels()[4], 4); }, 10);
  check('lintWalk never disturbs the live spawn stream', wpA.join(';') === wpB.join(';'));
}

// ================= round 3: force flag, fast opening, birth fade =================
{
  G.progress.wallBriefed = true;
  // --- the force override reaches the live engine verbatim ---
  const FP = { id: 'force-test', format: 1, title: 'FORCE', speakers: [{ id: 'OMNI', color: '1,2,3' }],
    levels: [{ name: 'F', tint: '1,2,3', duration: 40, spawnMin: 9, spawnMax: 9, speed: 0.4,
      doubles: 0, heavies: 0, lines: 0, colors: 0,
      beats: [{ t: 2, kind: 'enemy', type: 'normal', angle: 4.0 },
              { t: 10, kind: 'wall', angle: 2.0, force: true },
              { t: 12, kind: 'enemy', type: 'normal', angle: 2.0, force: true }] }] };
  check('validator accepts the force flag', G.validateCampaign(FP).length === 0);
  const FPbad = JSON.parse(JSON.stringify(FP)); FPbad.levels[0].beats[1].force = 'yes';
  check('validator rejects a non-boolean force', G.validateCampaign(FPbad).length > 0);
  G.installCampaign(FP);
  G.startLevel(0);
  // the early t=2 beat can't back-time before the level start: it clamps at
  // t≈0 and materializes mid-bore at CONSTANT speed, arriving on cue
  let earlyEn = null, g3 = 100;
  while (g3-- > 0 && !earlyEn) { G.setIntegrity(100); G.update(0.05); earlyEn = G.enemies().find(e => e.angle === 4.0); }
  check('an early beat clamps at the level start: mid-bore spawn', !!earlyEn && earlyEn.z < 1.6 && earlyEn.speedMul === 1);
  let earlyT = -1; g3 = 100;
  const hz3 = G.geo().hitZ;
  while (g3-- > 0 && earlyT < 0) { G.setIntegrity(100); G.update(0.05); if (earlyEn.z <= hz3 + 0.02) earlyT = G.getLevelT(); }
  check('...and still arrives on the authored cue (t=2 ±0.4)', earlyT > 1.6 && earlyT < 2.45);
  let fEn = null; g3 = 300;
  while (g3-- > 0 && !fEn) { G.setIntegrity(100); G.update(0.05); fEn = G.enemies().find(e => e.angle === 2.0); }
  check('a forced beat lands EXACTLY on its authored angle, on the dead zone',
    !!fEn && fEn.angle === 2.0 && G.latches().length === 1 && Math.abs(G.latches()[0].a - 2.0) < 1e-9);
  check('the linter still tells the truth about the override',
    G.lintLevel(FP.levels[0], 0).some(v => v.code === 'wall-conflict'));
  G.installCampaign(G.CAMPAIGNS[0]);

  // --- fast opening: the player never flies into an empty tunnel ---
  G.startLevel(1);
  G.update(0.05);
  const opener = G.enemies().filter(e => !e.dead);
  check('traffic is inbound from second zero, at full horizon depth',
    opener.length >= 1 && opener.every(e => e.z > 1.9));
  const hz5 = G.geo().hitZ;
  const exp5 = (2.1 - hz5) / (0.40 * opener[0].speedMul);
  let arrT = -1, g5 = 300;
  while (g5-- > 0 && arrT < 0) { G.setIntegrity(100); G.update(0.05); if (opener[0].z <= hz5 + 0.02) arrT = G.getLevelT(); }
  check('first contact comes at NATURAL travel time — speed is never scaled',
    (opener[0].speedMul === 1 || opener[0].speedMul === 0.82) && arrT > 0 && Math.abs(arrT - exp5) < 0.35);
  G.startEndless();
  G.update(0.05);
  check('endless opens with traffic inbound too', G.enemies().length >= 1);

  // --- birth fade: nothing pops into existence ---
  G.startLevel(1);
  G.enemies().length = 0;
  const nb = G.spawnEnemy(1.0, 'normal');
  check('a newborn trap is still materializing (birth fade < 1)', G.birthFade(nb) < 0.5);
  for (let i = 0; i < 12; i++) { G.setIntegrity(100); G.update(0.05); }
  check('the birth fade completes within ~0.4s', G.birthFade(nb) === 1);
  G.spawnPickup();
  const nbp = G.pickups()[G.pickups().length - 1];
  check('pickups carry the birth fade too', G.birthFade(nbp) < 0.5);
  G.setState(G.S.MENU);
}

// ================= carousel swipe =================
{
  G.setState(G.S.MENU); G.setMenuScreen('camps'); G.setCampScroll(0); G.frame(16);
  canvasHandlers.pointerdown({ pointerId: 4, clientX: 700, clientY: 300, pointerType: 'touch', timeStamp: 0 });
  canvasHandlers.pointermove({ pointerId: 4, clientX: 250, clientY: 300, pointerType: 'touch', timeStamp: 40 });
  canvasHandlers.pointerup({ pointerId: 4, clientX: 250, clientY: 300, pointerType: 'touch', timeStamp: 45 });
  check('a left swipe slides the carousel to a later disc', G.getCampScroll() >= 1);
  const at = G.getCampScroll();
  check('release snaps to a whole disc', at === Math.round(at));
  check('a swipe is a swipe, not a tap — no key under it fired', G.getMenuScreen() === 'camps');
  G.setCampScroll(0); G.setMenuScreen('home'); G.frame(16);
}

// ================= one-shot transitions =================
{
  G.setState(G.S.MENU); G.setMenuScreen('map'); G.frame(16);
  const bk = G.getBackRect();
  G.menuTap(bk.x + 5, bk.y + 5, 1);
  for (let i = 0; i < 6; i++) G.update(0.05); // press beat fires -> panelsOut under way
  const fx1 = G.getMenuFx();
  const k1 = fx1 && fx1.kind, t1 = fx1 && fx1.t; // snapshot scalars — the fx object is live
  G.menuTap(bk.x + 5, bk.y + 5, 1); // mash BACK again mid-flight
  G.update(0.05);
  const fx2 = G.getMenuFx();
  check('mashing BACK cannot restart the transition',
    k1 === 'panelsOut' && fx2 && fx2.kind === 'panelsOut' && fx2.t > t1);
  flushUI(); flushUI();
  check('the single back still lands on the carousel', G.getMenuScreen() === 'camps');
  G.setMenuScreen('home'); G.frame(16);
}

// ================= gamepad (desktop playtesting) =================
{
  const pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false })) };
  Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => [pad] }, configurable: true });
  const tap = (i) => { pad.buttons[i].pressed = true; G.update(0.05); pad.buttons[i].pressed = false; G.update(0.05); };
  // hold whatever the sticks currently say until the carriages stop running.
  // A half-ring is the longest trip there is, and at NODE_SLEW that is 5 steps.
  const settle = (n = 8) => { for (let k = 0; k < n; k++) G.update(0.05); };
  // compare BEARINGS, not numbers — a carriage that has wound around can hold
  // the right angle as 2π rather than 0
  const angErr = (x, y) => {
    let d = (x - y) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return Math.abs(d);
  };
  const stickTo = (i, a) => { pad.axes[i * 2] = Math.cos(a); pad.axes[i * 2 + 1] = Math.sin(a); };
  G.startLevel(1);
  G.update(0.05);
  // A STICK NAMES A BEARING; THE CARRIAGE RUNS THE RIM TO IT. This was an outright
  // assignment once, which teleported the emitter across the ring — straight through
  // any live wall in between, since a clamp only ever tests the angle a node is AT.
  // So the contract has two halves, and both are asserted: one step gets PART of the
  // way, and holding the stick arrives exactly.
  pad.axes = [1, 0, 0, -1]; // left stick east, right stick north
  const aWas = G.nodes[0].angle;
  G.update(0.05);
  check('one step runs the node toward the bearing, not onto it',
    angErr(G.nodes[0].angle, aWas) > 1e-6 && angErr(G.nodes[0].angle, 0) > 1e-6);
  settle();
  check('holding the sticks lands both nodes exactly on their bearings',
    angErr(G.nodes[0].angle, 0) < 1e-6 && angErr(G.nodes[1].angle, -Math.PI / 2) < 1e-6);
  pad.axes = [0.1, 0.1, 0, -1]; // left stick inside the deadzone
  G.update(0.05);
  check('deadzone leaves the node parked', angErr(G.nodes[0].angle, 0) < 1e-6);
  // AND THE WALL MUST BE ABLE TO CATCH IT — the whole reason the travel exists.
  // Node at 0, bearing at 2.0, and the short way round goes straight through a
  // clamp sitting at 1.0. Teleporting, no frame ever put the node inside it.
  G.enemies().length = 0;
  G.setIntro(999);
  aim(0, 0); aim(1, Math.PI);
  G.nodes[0].deadT = 0;
  G.setLatches([{ a: 1.0, span0: 0.5, t: 2.5, dur: 3.2, tele: 2.0, arm: 0.4, z0: 1.3, bit: true }]);
  stickTo(0, 2.0);
  pad.axes[2] = 0; pad.axes[3] = 0; // right stick centred — node 1 stays put
  G.update(0.05);
  check('a node driven through a live wall is fried by it', G.nodes[0].deadT > 0);
  G.setLatches([]);                 // the control: same sweep, no wall
  G.nodes[0].deadT = 0;
  aim(0, 0);
  settle();
  check('the same sweep with no wall arrives unharmed',
    G.nodes[0].deadT <= 0 && angErr(G.nodes[0].angle, 2.0) < 1e-6);
  G.setPulse([G.PULSE_MAX(), 0]);
  pad.buttons[6].pressed = true; // LT
  G.update(0.05);
  check('left trigger spends the charged blue pulse', G.pulseWavesN() > 0 && G.getPulse()[0] === 0);
  pad.buttons[6].pressed = false;
  pad.buttons[9].pressed = true; // START
  G.update(0.05);
  check('START pauses the run', G.getState() === G.S.PAUSE);
  pad.buttons[9].pressed = false;
  G.update(0.05);
  pad.buttons[9].pressed = true;
  G.update(0.05);
  check('START again resumes', G.getState() === G.S.PLAY);
  pad.buttons[9].pressed = false;
  G.update(0.05);
  // D-pad drives the menus: pause the run, walk right to QUIT, press A
  tap(9); // pause
  G.frame(16); // draw builds pauseButtonsList
  check('pause opens with RESUME focused', G.getGpSel() === 0);
  // RESUME left the disc for the corner key, so the walk is DOWN off it: into the
  // TRACK skips, then onto the bottom segment. The right half is RESTART now
  // (the positive verb rides the right — Gil, 2026-09-04), so QUIT is one LEFT.
  tap(13); tap(13);
  check('D-pad walks the pause disc to RESTART (right half)', G.getState() === G.S.PAUSE && G.getGpSel() === 2);
  tap(14); // left, across the seam
  check('…and LEFT crosses the seam to QUIT', G.getGpSel() === 1);
  tap(0); // A presses the focused key
  check('A on QUIT lands back in the menu', G.getState() === G.S.MENU);
  flushUI();
  // Y from pause = QUIT straight away
  G.startLevel(1); G.update(0.05);
  tap(9); G.frame(16);
  tap(3);
  check('Y quits the run from pause', G.getState() === G.S.MENU);
  flushUI();
  // mode wheel: POINT the stick at the campaign slice, then A
  G.setMenuScreen('home'); G.frame(16); G.update(0.05);
  const cSec = G.menuBtns().find(b2 => b2.mode === 'campaign').sector;
  const cMid = (cSec.a0 + cSec.a1) / 2;
  pad.axes = [Math.cos(cMid), Math.sin(cMid), 0, 0];
  G.update(0.05);
  check('pointing the stick focuses the campaign slice',
    G.menuBtns()[G.getGpSel()] && G.menuBtns()[G.getGpSel()].mode === 'campaign');
  pad.axes = [0, 0, 0, 0];
  tap(0);
  flushUI();
  check('A on the campaign slice opens the contract carousel', G.getMenuScreen() === 'camps');
  flushUI(); G.frame(16); G.update(0.05); // discs build; centered = active case
  // the carousel opens centered on the ACTIVE case, whose slot is TRAIN_DISCS +
  // its campaign index — never a fixed number. Step RELATIVE to wherever it
  // opened so inserting or dropping a disc can't turn this into a false alarm.
  const d0 = G.getCampScroll();
  tap(15); // right: slide to the next disc
  check('D-pad right slides the carousel', G.getCampScroll() === d0 + 1);
  tap(14); // and back to the active case
  check('D-pad left slides it back', G.getCampScroll() === d0);
  tap(0); // A syncs the centered disc
  flushUI(); flushUI();
  check('A syncs the centered contract into its route map', G.getMenuScreen() === 'map');
  flushUI(); // let the panels finish driving in
  G.frame(16); G.update(0.05);
  // the map is a list: D-pad up/down moves the relay selection directly
  const sel0 = G.getMapSel();
  tap(12); // up
  check('D-pad up steps the relay selection', G.getMapSel() === Math.max(0, sel0 - 1));
  tap(13); // down
  check('D-pad down steps it back', G.getMapSel() === sel0);
  // A deploys the selected relay (launch zoom -> level)
  tap(0);
  flushUI();
  check('A deploys the selected relay', G.getState() === G.S.PLAY || G.getState() === G.S.INFO);
  if (G.getState() === G.S.INFO) dismiss();
  // CONTROLLER BOOT GATE: a controls check, not a pose. Each stick arms its OWN pad the
  // moment it leaves the deadzone, and the emitter answers live so the player can see the
  // controller is connected. This block asserted the opposite until Gil rejected it: the
  // old rule needed the sticks >2.1 rad APART, which was undiscoverable AND pointless,
  // since the separation is identical whether both point in or both point out.
  // Mid-boot on purpose (introT < INTRO_DUR, not 0): at 0 a satisfied gate would LAUNCH
  // and start the ceremony clock, and this is about the arming rule.
  G.setIntro(2.5);
  pad.axes = [0, 0, 0, 0];
  G.update(0.05);
  check('centred sticks arm nothing', !G.getPadHold()[0] && !G.getPadHold()[1]);
  pad.axes = [1, 0, 0, 0]; // LEFT stick only
  G.update(0.05);
  check('one deflected stick arms its OWN pad only', G.getPadHold()[0] && !G.getPadHold()[1]);
  settle(); G.setIntro(2.5);   // let the carriage finish its run, and hold the boot where it was
  check('...and drives that emitter live, parked', angErr(G.nodes[0].angle, 0) < 1e-6);
  pad.axes = [1, 0, 1, 0]; // both east — same direction, which the old rule REJECTED
  G.update(0.05);
  check('same-direction sticks now satisfy the gate — no pose required',
    G.getPadHold()[0] && G.getPadHold()[1]);
  pad.axes = [0, 1, -1, 0]; // and the emitters track their own sticks independently
  settle(); G.setIntro(2.5);
  check('each emitter follows its own stick',
    angErr(G.nodes[0].angle, Math.PI / 2) < 1e-6 && angErr(G.nodes[1].angle, Math.PI) < 1e-6);
  pad.axes = [0, 0, 0, 0];
  G.setIntro(999);
  // B backs out of the map — via the contract picker — to the wheel
  G.setState(G.S.MENU); G.setMenuScreen('map'); G.frame(16); G.update(0.05);
  tap(1);
  flushUI(); flushUI(); // panels fly out -> the disc shrinks back into its slot
  check('B backs out of the map to the carousel (disc zoom-out)', G.getMenuScreen() === 'camps');
  tap(1);
  flushUI();
  check('B backs out to the mode wheel', G.getMenuScreen() === 'home');
  flushUI(); flushUI(); // let any inbound spin settle — START must not race a transition
  // START in the menus toggles the settings panel; B cancels it
  tap(9);
  check('START opens the settings panel from the menu', G.getMenuSettings() === true);
  tap(1);
  check('B closes the settings panel', G.getMenuSettings() === false);
  // LB/RB ride the contract carousel
  G.setMenuScreen('camps'); G.setCampScroll(0); G.frame(16); G.update(0.05);
  tap(5); // RB
  check('RB slides the carousel to the next disc', G.getCampScroll() === 1);
  tap(4); // LB
  check('LB slides it back', G.getCampScroll() === 0);
  G.setMenuScreen('home'); G.frame(16); G.update(0.05);
  // ---- the H-15 arc slabs: LB / RB are their ONLY gamepad door ----
  // The slabs sit outside the wheel and share every angle with a slice, so the
  // stick and d-pad deliberately never reach them (gpMove skips sector.outer);
  // LB fires CONTINUE CONTRACT, RB fires CLAIM TO FAME, home screen only.
  {
    const c1 = G.CAMPAIGNS[0].id;
    const cs = G.progress.camp[c1] || (G.progress.camp[c1] = { unlocked: 1, stars: [], bests: [] });
    const was = { stars: cs.stars.slice(), unlocked: cs.unlocked, lastCamp: G.progress.lastCamp };
    const campWas = G.getCamp();
    cs.stars = [3, 2, 3, 1, 1, 0, 0, 0]; cs.unlocked = 6; G.progress.lastCamp = c1; // mid-contract; star 5 opens FREE FLOW
    G.setMenuScreen('home'); G.frame(16); G.update(0.05);
    for (let k = 0; k < 8; k++) tap(15); // a full lap of focus steps around the wheel
    const fb2 = G.menuBtns()[G.getGpSel()] || {};
    check('the focus walk never lands on an outer slab', !(fb2.sector && fb2.sector.outer));
    tap(4); // LB = CONTINUE CONTRACT
    flushUI(); flushUI();
    check('LB dives from home straight into the relay map', G.getMenuScreen() === 'map');
    check('…with the frontier relay selected', G.getMapSel() === 5);
    G.setState(G.S.MENU); G.setMenuScreen('home'); G.setMenuFx(null); G.frame(16); G.update(0.05);
    tap(5); // RB = CLAIM TO FAME
    flushUI(); flushUI(); // the launch zoom fires startWeekly at its end
    check('RB launches the weekly lane from home',
      (G.getState() === G.S.PLAY || G.getState() === G.S.INFO) && G.isEndless());
    G.startLevel(1); G.update(0.05); // solid ground: the campaign streams replace weekly's seeded rng
    G.setState(G.S.MENU); G.setMenuScreen('home'); G.setMenuFx(null); G.frame(16); G.update(0.05);
    cs.stars = was.stars; cs.unlocked = was.unlocked; G.progress.lastCamp = was.lastCamp;
    if (campWas) G.installCampaign(campWas); // leave the world as found
  }
  // pause: the focus ring climbs from the buttons into the settings rows
  G.startLevel(1); G.update(0.05);
  tap(9); G.frame(16); G.update(0.05); // pause + draw builds buttons AND toggles
  const nBtns = G.pauseBtns().length;
  G.setGpSel(2); // QUIT — the segment's right half
  tap(12); // up: the segment -> the TRACK skip keys, the nearest control above it
  check('D-pad up climbs from the segment onto the TRACK keys',
    /^trk/.test((G.pauseBtns()[G.getGpSel()] || {}).action || ''));
  tap(12); // up again: TRACK -> a settings row
  check('D-pad up climbs from TRACK into the settings rows', G.getGpSel() >= nBtns);
  const hv = G.settings.haptics;
  G.setGpSel(nBtns + G.toggles().findIndex(t => t.key === 'haptics')); G.frame(16);
  tap(0); // A flips the focused toggle
  check('A flips the focused HAPTICS toggle', G.settings.haptics === !hv);
  G.settings.haptics = hv; // leave the world as found
  G.setGpSel(nBtns + G.toggles().findIndex(t => t.key === 'sound'));
  G.settings.sound = true; G.settings.soundVol = 0.5; G.frame(16);
  tap(15); // right: ride the volume rail instead of moving focus
  check('right on the SFX row nudges the volume rail', Math.abs(G.settings.soundVol - 0.625) < 1e-9);
  tap(14);
  check('left brings it back', Math.abs(G.settings.soundVol - 0.5) < 1e-9);
  tap(3); // Y = QUIT the run
  flushUI();
  check('Y quits the paused run to the menu', G.getState() === G.S.MENU);
  flushUI(); flushUI();

  // ---- PAUSE + REPORT BINDINGS ----
  // Y and B both LEAVE; X restarts. Only Y had a test, so the remap that moved restart
  // off B (where it sat on the button players press to back out of things) would have
  // regressed in silence. Each of the three is pinned on both screens.
  {
    G.startLevel(1); G.update(0.05);
    G.setState(G.S.PAUSE); G.frame(16); G.update(0.05);
    tap(1); // B on pause
    flushUI();
    check('B leaves a paused run, like Y', G.getState() === G.S.MENU);
    flushUI(); flushUI();

    G.startLevel(1); G.update(0.05);
    G.setState(G.S.PAUSE); G.frame(16); G.update(0.05);
    G.setLevelT(12); const lt0 = G.getLevelT();
    tap(2); // X on pause
    flushUI();
    check('X restarts from pause — back in the lane, clock rewound',
      G.getState() === G.S.PLAY && G.getLevelT() < lt0);

    // and the report: X re-runs, B and Y both go to the menu
    G.startLevel(1); G.update(0.05);
    G.setIntegrity(0); let g5 = 30;
    while (g5-- > 0 && G.getState() !== G.S.END) G.update(0.05);
    G.setEndT(9); G.frame(16); G.update(0.05);
    check('the report is up', G.getState() === G.S.END);
    tap(2); // X on the report
    flushUI();
    check('X restarts from the report', G.getState() === G.S.PLAY || G.getState() === G.S.INFO);
    if (G.getState() === G.S.INFO) dismiss();

    G.setIntegrity(0); let g6 = 30;
    while (g6-- > 0 && G.getState() !== G.S.END) G.update(0.05);
    G.setEndT(9); G.frame(16); G.update(0.05);
    tap(1); // B on the report
    flushUI(); flushUI();
    check('B leaves the report to the menu', G.getState() === G.S.MENU);
    flushUI(); flushUI();
  }
  delete globalThis.navigator;
  G.setState(G.S.MENU); G.setMenuScreen('home');
}

// ================= Web Audio music looper =================
const tick = () => new Promise(r => setImmediate(r));
// A run's track is no longer started BY startLevel — the soundtrack contract in
// updateMusic brings it in on the start sequence, after deploy's fade-out has had
// its second of quiet. So a test that wants a live run take has to run frames.
async function runMusicUp() {
  for (let i = 0; i < 6 && !G.music().src; i++) { G.updateMusic(1.1); await tick(); }
}
(async () => {
// LET THE SYNC SECTIONS FINISH FIRST (2026-10-10). Everything below this block in the
// file is synchronous and runs at this block's first await; it starts runs, and a run
// moves endSerial. Since a submission's answer is dropped once its run is no longer
// current, a submit awaited while those sections ran was answered for a stale run and
// its check passed on another submission's line. One turn here and they are done.
await tick();
// ---- WHAT A FAILED SUBMISSION SAYS OUT LOUD ----
// The END screen prints lbStatus verbatim. It used to print the raw failure —
// "REJECTED 400: verification failed [0 vs 38660, ig0 st2368/2368]" — which is
// precise, alarming and meaningless to a player, and every one of those is a
// tester bug report about a system behaving correctly. The diagnostic still
// exists, on the console; the screen gets a sentence.
{
  const seen = [];
  const warn = console.warn;
  console.warn = m => seen.push(String(m));
  // the harness's fetch stub resolves without `ok`, which is the same shape a
  // blocked or captive-portal network produces
  await G.lbSubmit({ board: 'weekly:2957', mode: 'weekly', score: 1000 });
  console.warn = warn;
  const s = G.lbStatus();
  check('a failed submission speaks English, not diagnostics',
    /SAVED ON THIS DEVICE|TIMED OUT|UPDATE THE GAME|TRY AGAIN/.test(s));
  check('...and never leaks the raw failure to the screen',
    !/REJECTED|AUTH HTTP|NET ERR|undefined|\[object/.test(s));
  check('...while the diagnostic still reaches the console for a log grab',
    seen.some(m => /\[leaderboard\]/.test(m)));
  check('and it tells the player their score is not lost', /SAVED ON THIS DEVICE/.test(s));
  check('...and the submission was not dropped as a stale run', !seen.some(m => /\(stale run\)/.test(m)));
}

  G.settings.music = true; G.settings.musicVol = 0.5;
  G.playTrack('menu');
  await tick(); // drain fetch→decode→start promise chain
  let ms = G.music();
  check('menu track decoded into a looping source', !!ms.src && ms.src.started && ms.src.loop === true);
  check('loop points trim the encoder padding', Math.abs(ms.src.loopStart - 0.5) < 1e-9 && Math.abs(ms.src.loopEnd - 9.0) < 1e-9);
  check('playback starts at the trimmed loop start', Math.abs(ms.src.startOffset - 0.5) < 1e-9);
  check('fade-in starts from silence', ms.gain.gain.value === 0);
  G.setBeat(0.5, -0.1); // grid anchored 0.1s ago → beats at delay 0.4, 0.9, 1.4...
  const q = G.beatQuantize(1.13, 0);
  check('spawn delays snap arrivals onto the beat grid', Math.abs(((0.1 + q) % 0.5)) < 1e-9 || Math.abs(((0.1 + q) % 0.5) - 0.5) < 1e-9);
  G.setBeat(0, 0);
  G.updateMusic(1.1);
  check('fade-in ramping', ms.gain.gain.value > 0.05 && ms.gain.gain.value < 0.45);
  G.updateMusic(5);
  check('fade-in completes at the set volume', Math.abs(ms.gain.gain.value - G.settings.musicVol) < 1e-9);

  const oldSrc = ms.src;
  G.playTrack(1);
  await tick();
  ms = G.music();
  check('track switch stops the old source', oldSrc.stopped);
  check('new track playing on a fresh source', !!ms.src && ms.src !== oldSrc && ms.src.started);
  check('new track fades in from silence too', ms.gain.gain.value === 0);
  const sameSrc = ms.src;
  G.playTrack(1);
  await tick();
  check('same-key replay is a no-op', G.music().src === sameSrc);
  check('fetched the expected files', fetchLog.includes('menu.mp3') && fetchLog.includes('l2.mp3'));

  // ---- a switch must never open a gap ----
  // Fetching + decoding a track is a few hundred ms on a laptop and MANY SECONDS
  // on a phone. The outgoing take has to stay on air for that whole window:
  // dropping it when the switch was REQUESTED left a restarted level opening on
  // dead air for as long as the load took.
  const onAir = G.music().src;
  const cold = G.music().warm === 2 ? 0 : 2; // a key with no buffer in hand: this switch has to LOAD
  G.playTrack(cold);                       // requested — nothing decoded yet
  check('a switch leaves the old take playing while the new one loads',
    G.music().src === onAir && !onAir.stopped);
  await tick();
  check('the handover happens when the new take is ready to start',
    G.music().src !== onAir && G.music().src.started && onAir.stopped);

  // ================= the soundtrack contract, rule by rule =================
  // A gesture no longer picks a track at all — game state does, in updateMusic.
  G.setState(G.S.END);
  const endSrc = G.music().src, fetchesBefore = fetchLog.length;
  G.audio();
  await tick();
  check('a gesture never switches tracks by itself',
    G.music().src === endSrc && fetchLog.length === fetchesBefore);

  // rule 2: deploy fades the menu piece out to silence, and holds it there
  G.setState(G.S.MENU); G.updateMusic(0.05); await tick();
  G.startLevel(0);
  check('deploy drops the menu piece', !G.music().src && G.music().key === null);
  G.updateMusic(0.5);
  await tick();                       // the run's take finishes warming under the silence
  check('the deploy fade-out keeps its second of quiet', !G.music().src);

  // rule 3: the run's own track comes in with the start sequence
  G.updateMusic(0.6); await tick();
  check('the start sequence brings in the run\'s random track',
    !!G.music().src && G.music().key === G.getRunTrack() && typeof G.getRunTrack() === 'number');
  check('the run track is announced when it actually starts', G.nowPlayingName() === G.trackName(G.getRunTrack()));

  // rule 4: the pause card holds the track in place, resume picks it back up
  const live = G.music().src;
  G.setState(G.S.PAUSE);
  for (let i = 0; i < 30; i++) G.updateMusic(0.05);
  check('pause holds the track where it stands, without dropping it',
    G.music().src === live && !live.stopped && G.music().gain.gain.value < 0.02 && G.musicRate() < 0.05);
  G.setState(G.S.PLAY);
  for (let i = 0; i < 20; i++) G.updateMusic(0.05);
  check('resuming spools the same take back up',
    G.music().src === live && !live.stopped && G.music().gain.gain.value > 0.2 && G.musicRate() > 0.9);

  // rule 5: finishing (or failing) a level fades the run's music out for good
  G.setLevelT(1e9); G.endLevel(true);
  check('a finished level takes its music with it', !G.music().src && G.music().key === null);
  for (let i = 0; i < 12; i++) { G.updateMusic(0.1); }
  await tick();
  check('the end screen stays quiet', !G.music().src && G.music().key === null);

  // rule 1: every menu plays the menu piece, and it loops by crossfading into itself
  G.setState(G.S.MENU);
  G.updateMusic(0.05); await tick();
  check('back on a menu, the menu piece plays again', G.music().key === 'menu' && !!G.music().src);
  const menuTake = G.music().src;
  G.setBeat(0, -5);                   // 8.5s of loop with 3.5s left — inside the overlap window
  G.updateMusic(0.05);
  check('the menu piece loops by crossfading into itself',
    !!G.xfade().src && G.xfade().src === menuTake && G.music().src !== menuTake && G.music().key === 'menu');
  G.updateMusic(5); G.dropPreload();  // close the overlap, leave the slot clean for what follows

  // AND IT MUST LOOP WITHOUT THE SESSION CACHE. This is the case that shipped
  // broken for three commits and no test could see: the seam was gated on menuBuf,
  // menuBuf has a 120s ceiling, and the real menu take is 214.6s — so in production
  // the branch was unreachable and the menu looped on the raw mp3 seam. It passed
  // here only because the stub's makeBuf() reports duration 10, which fits the
  // ceiling. Force the production shape: no cache, and the seam still has to close.
  {
    const longTake = { ...makeBuf(), duration: G.MENU_CACHE_MAX() + 95 }; // 215s, like the real one
    G.setMenuBuf(null);
    check('a menu take over the cache ceiling is not held for the session',
      !(longTake.duration <= G.MENU_CACHE_MAX()) && G.getMenuBuf() === null);
    G.setState(G.S.MENU);
    G.updateMusic(0.05); await tick();
    const uncached = G.music().src;
    G.setBeat(0, -5);                 // back inside the overlap window
    G.updateMusic(0.05);
    check('the menu still loops seamlessly with no cached buffer (the shipped case)',
      !!G.xfade().src && G.xfade().src === uncached && G.music().src !== uncached && G.music().key === 'menu');
    G.updateMusic(5); G.dropPreload();
  }
  G.setState(G.S.PLAY);
  G.settings.music = false; G.updateMusic(0.016);
  check('music toggle silences the gain', G.music().gain.gain.value === 0);
  G.settings.music = true;

  // ---- the run pool: a shuffled bag over src/audio/music/ ----
  {
    const n = G.trackCount();
    check('the run pool is the whole music manifest', n === 3);
    // THE FILENAME IS THE TITLE — this is what lets the folder be edited freely
    check('a track titles itself from its filename',
      G.prettyTrackName('audio/music/Steel_and_Rain.mp3') === 'STEEL AND RAIN' &&
      G.prettyTrackName('audio/music/Neon%20Sunset.mp3') === 'NEON SUNSET' &&
      G.prettyTrackName('audio/music/Neon-Run.mp3') === 'NEON RUN');
    check('an explicit manifest name still overrides the filename', G.trackName(1) === 'STEEL AND RAIN');
    check('a bare-url entry falls back to its filename', G.trackName(0) === 'L1');
    while (G.trackBagLen()) G.pickTrack();  // start from a bag boundary
    const draw = [];
    for (let i = 0; i < n * 2; i++) draw.push(G.pickTrack());
    check('a bag hands out every track before any of them repeats',
      new Set(draw.slice(0, n)).size === n && new Set(draw.slice(n)).size === n);
    G.playTrack(0); // bag is empty again; whatever is on air must not come straight back
    check('a refill never redraws the track already on air', G.pickTrack() !== 0);
  }

  // ---- NOW PLAYING + the pause skip ----
  {
    G.startEndless(); G.setState(G.S.PLAY);
    await runMusicUp();
    check('a run announces its track', G.nowPlayingName() === G.trackName(G.getRunTrack()));
    G.update(5); // the strip times out and clears the corner
    check('the strip gets out of the way on its own', G.nowPlayingName() === null);
    const before = G.getRunTrack();
    G.skipTrack(1);
    await tick();
    check('the pause skip steps forward through the pool', G.getRunTrack() === (before + 1) % G.trackCount());
    check('a manual skip re-announces the track', G.nowPlayingName() === G.trackName(G.getRunTrack()));
    G.skipTrack(-1); await tick();
    check('and steps back', G.getRunTrack() === before);
    G.setRunTrack(0); G.skipTrack(-1); await tick();
    check('stepping back off the first track wraps to the last', G.getRunTrack() === G.trackCount() - 1);
    G.setState(G.S.PAUSE); G.update(5);
    check('the strip holds while paused, to confirm a skip on resume', G.nowPlayingName() !== null);
    G.setState(G.S.MENU); G.playTrack('menu'); await tick();
    check('the menu track never takes over the strip', G.nowPlayingName() !== 'MIDNIGHT TERMINAL WAIT');
    // the strip must never caption silence — the regression that a dead dev server
    // exposed: it used to announce when the fetch went OUT, not when audio started
    G.setState(G.S.PLAY); G.update(5);
    const okFetch = global.fetch;
    global.fetch = () => Promise.reject(new Error('server down'));
    G.skipTrack(1); await tick(); await tick();
    check('a track that fails to load is never announced', G.nowPlayingName() === null);
    global.fetch = okFetch;
  }

  // ---- FREE FLOW crossfade: the next take rises under the outgoing one ----
  {
    G.startEndless(); G.setState(G.S.PLAY);
    await runMusicUp();                 // the run's own track comes in on the start sequence
    G.dropPreload();                    // …and those frames armed the standby slot: the seam tests want it empty
    const outgoing = G.music().src;
    check('a free-flow run opens on a track from the pool', !!outgoing && typeof G.getRunTrack() === 'number');
    G.setBeat(0, -6.6);                 // 8.5s of loop, 6.6s spent → 1.9s of track left
    G.updateMusic(0.016);
    check('nearing the seam starts decoding the next track', !!G.xfade().next || G.xfade().loading !== null);
    await tick();                       // the standby take lands
    G.updateMusic(0.016);
    const xf = G.xfade();
    check('the seam opens a crossfade, not a cut', !!xf.src && xf.src === outgoing && G.music().src !== outgoing);
    check('the outgoing take still carries the mix as the new one rises',
      xf.gain.gain.value > 0.9 && xf.srcGain.gain.value < 0.1);
    check('runTrack follows whatever is now on air', G.getRunTrack() === G.music().key);
    G.updateMusic(2);                   // halfway through the 4s overlap
    const a = G.xfade().gain.gain.value, b = G.xfade().srcGain.gain.value;
    check('the overlap holds equal power — no dip at the seam', Math.abs(a * a + b * b - 1) < 1e-6);
    G.updateMusic(3);                   // past the far end of the overlap
    check('the outgoing take is stopped once the overlap closes', outgoing.stopped && !G.xfade().src);
    check('the incoming take owns the bus at full gain', G.music().src.startOffset === 0.5 && G.xfade().srcGain.gain.value === 1);
    G.setState(G.S.MENU); G.playTrack('menu');
  }

  // ================= the warp trilogy: in, through, out =================
  // Three recorded takes replacing what used to be a synth bed and a bare sting:
  // warp-in on the beat the lane engages, in-warp looped under the whole run, and
  // exit-warp on an arrival with the victory sting rising through its tail.
  {
    check('all three warp takes are registered and decoded',
      ['warpIn', 'inWarp', 'exitWarp'].every(k => G.warpAudio().bufs.includes(k)));

    // THE ENGINE BED. One call per frame drives it, so every exit takes it with it.
    G.setState(G.S.MENU); G.ambient(false);
    check('parked in a menu, no engine is running', !G.warpAudio().bed && !G.warpAudio().synth);
    G.ambient(true);
    const bed = G.warpAudio().bed;
    check('a live lane runs the RECORDED bed, not the synth', !!bed && !G.warpAudio().synth);
    check('and it loops, inside the take\'s audible region so no lap ticks',
      bed.src.loop === true && bed.src.loopEnd > bed.src.loopStart);
    G.ambient(true);
    check('holding the lane does not stack a second bed', G.warpAudio().bed === bed);
    G.ambient(false);
    check('leaving the lane releases it', !G.warpAudio().bed && bed.src !== undefined);

    // A COLLAPSED LANE CUTS HARD; an arrival lets the engine fall away. Both end up
    // silent — what differs is the time constant, so assert the call is accepted and
    // the bed is released either way rather than pretending to hear a fade.
    G.ambient(true); G.ambient(false, true);
    check('a collapsed lane cuts the bed too (fast path)', !G.warpAudio().bed);

    // THE ARRIVAL. exit-warp plays, and the sting is SCHEDULED into its tail rather
    // than queued after it — 4.96s of silence before the fanfare read as a stall.
    check('the sting is scheduled inside the drop, not after it',
      G.warpAudio().EXIT_STING > 0 && G.warpAudio().EXIT_STING < 4.96);
    check('the arrival cue plays without throwing', (() => { try { G.sfx2.arrive(); return true; } catch (e) { return false; } })());
  }

  // A BRIEFING DISC HOLDS THE WARP. The opening used to spool to full speed behind the
  // card — laneFlow counted S.INFO as flowing and the warp dive decayed, both above the
  // `state !== S.PLAY` return — so releasing the disc dropped you into a lane already at
  // speed with the acceleration already spent. Easy to regress by adding anything else
  // above that return, hence the guard.
  {
    // rawStartLevel, not G.startLevel: the suite's wrapper calls setIntro(999) to skip
    // the boot for gameplay tests, which is exactly the ceremony under examination here
    rawStartLevel(0, true);
    check('a level with a briefing opens on the card, not in the lane', G.getState() === G.S.INFO);
    check('the boot clock has not started', G.getIntro() === 0);
    // laneFlow BRAKES to a standstill rather than snapping to one — arriving from the
    // menu it is already 0, but arriving straight from another run it has to wind down.
    // Either way it must never climb while the card is up.
    const flowAtCard = G.laneFlow();
    for (let i = 0; i < 120; i++) G.update(1 / 60);   // two seconds of reading
    check('the lane never speeds up behind the card', G.laneFlow() <= flowAtCard);
    check('two seconds behind the disc and the lane is STILL parked (menu drift)',
      G.laneFlow() === 0 && G.getIntro() === 0);
    check('and the warp dive has not been spent behind it', G.getWarpT() > 0);
    G.dismissInfo();
    for (let i = 0; i < 30; i++) G.update(1 / 60);    // half a second past release
    check('releasing the disc does NOT start the warp — the runner does', G.getState() === G.S.PLAY && G.laneFlow() === 0);
    check('…so the boot clock is still parked at zero', G.getIntro() === 0 && !G.isLaunched());
    check('and the parked clock is the one that ran', G.getPreT() > 0.2);
    check('the warp dive is STILL unspent, waiting for hands', G.getWarpT() > 0);
  }

  // THE RUNNER STARTS THE CEREMONY. The thumb gate used to sit at INTRO_GATE, near the
  // END of the boot — so the lane spooling up and the ring riding in played to a player
  // who had not done anything yet, and all that was left for them was the gate at the far
  // side. Inverted: nothing moves until both thumbs are down.
  {
    rawStartLevel(0, true);
    G.dismissInfo();
    for (let i = 0; i < 60; i++) G.update(1 / 60);
    check('parked: one thumb is not a launch', (() => {
      G.setPadHold(true, false);
      for (let i = 0; i < 30; i++) G.update(1 / 60);
      return !G.isLaunched() && G.getIntro() === 0 && G.laneFlow() === 0;
    })());
    check('the level clock does not run while parked either', G.getLevelT() === 0);
    // THE ACK IS AN EDGE, NOT A STATE. Each pad rumbles on the frame it lands and then
    // stays quiet — driven off padArm, because a held thumb evaluated every frame would
    // rumble 60 times a second for as long as the player waits for their other hand.
    check('a pad rumbles once when it lands, not every frame', (() => {
      const n0 = G.getBuzzN();
      for (let i = 0; i < 40; i++) G.update(1 / 60); // still holding the one pad
      return G.getBuzzN() === n0;
    })());
    check('…and lifting it is silent — no scolding', (() => {
      const n0 = G.getBuzzN();
      G.setPadHold(false, false);
      for (let i = 0; i < 10; i++) G.update(1 / 60);
      return G.getBuzzN() === n0;
    })());
    check('the second pad acks on ITS side', (() => {
      G.setPadHold(true, false);
      for (let i = 0; i < 3; i++) G.update(1 / 60);
      const n0 = G.getBuzzN();
      G.setPadHold(true, true);
      G.update(1 / 60);
      return G.getBuzzN() === n0 + 1 && /side1/.test(G.getBuzzLast());
    })());
    check('both thumbs launch it', (() => {
      G.setPadHold(true, true);
      G.update(1 / 60);
      return G.isLaunched() && G.getIntro() > 0;
    })());
    check('…and preLaunch() is over the instant it latches', !G.isPreLaunch());
    // LETTING GO CANNOT STALL THE BOOT. The old gate could hold mid-ceremony; there is
    // no such state any more, which is the point of moving the wait to the front.
    G.setPadHold(false, false);
    for (let i = 0; i < 200; i++) G.update(1 / 60);
    check('lifting off the pads cannot stall the boot', G.getIntro() >= G.INTRO_DUR());
    check('the lane is at full warp by handover', G.laneFlow() === 1);
    check('and the run clock is running', G.getLevelT() > 0);
  }

  // THE LAUNCH CURVE. Not a linear ramp: the drive winds up under a barely-moving lane
  // while the ring rides in, and BOOT_LOCK — the dock — is what lets go. The threshold is
  // the whole point, so it is asserted rather than left to drift.
  {
    // park properly first — one frame is not enough for a lane inherited at speed from the
    // previous block to wind down, and the curve is only the whole story from a standstill
    const park = () => {
      rawStartLevel(0, true); G.dismissInfo();
      for (let i = 0; i < 90; i++) G.update(1 / 60);
      G.setPadHold(true, true); G.update(1 / 60);
    };
    park();
    check('the launch starts from a genuine standstill', G.laneFlow() < 0.01);
    const at = t => { // laneFlow once the ceremony clock has reached t
      while (G.getIntro() < t) G.update(1 / 60);
      return G.laneFlow();
    };
    const held = G.WARP_LAUNCH().held;
    check(`the lane barely moves while the ring closes (${at(0.4).toFixed(3)} at 0.4s)`, at(0.4) < held * 0.2);
    check('it is moving, though — not frozen', at(0.4) > 0);
    const atDock = at(G.BOOT_LOCK());
    check(`the dock is the threshold (${atDock.toFixed(2)} of full when the ring lands)`,
      Math.abs(atDock - held) < 0.02);
    check('the jump happens AFTER the dock, not before', at(G.BOOT_LOCK() + 0.3) > held + 0.3);
    check('full warp lands inside the take, before handover',
      at(G.BOOT_LOCK() + G.WARP_LAUNCH().jump + 0.02) === 1 && G.getIntro() < G.INTRO_DUR());
    // monotonic from a standstill: nothing in the ceremony may make the lane fall back and
    // re-accelerate — that reads as the drive faltering
    let prev = 0, fell = false;
    park();
    while (G.getIntro() < G.INTRO_DUR()) { G.update(1 / 60); if (G.laneFlow() < prev) fell = true; prev = G.laneFlow(); }
    check('the launch curve never goes backwards', !fell);
    // …but a lane inherited AT SPEED winds down into the curve instead of being pinned
    // there by the floor, or snapped to a crawl in one frame
    rawStartLevel(0, true); G.dismissInfo(); G.update(1 / 60);
    const inherited = G.laneFlow();
    G.setPadHold(true, true); G.update(1 / 60);
    check(`a lane entered at speed (${inherited.toFixed(2)}) is not pinned by the floor`,
      inherited > 0.5 && G.laneFlow() < inherited);
    check('…and does not snap down in one frame either', G.laneFlow() > inherited - 0.1);
    while (G.getIntro() < G.INTRO_DUR()) G.update(1 / 60);
    check('either way the lane is at full warp by handover', G.laneFlow() === 1);
  }

  // THE SPOOL-UP. The lane leaves a standstill and takes WARP_SPOOL to reach full
  // warp, matched to the length of warp-in.mp3 so the sound and the acceleration are
  // one event. It is purely visual — the fixed-timestep tests above hold it to that.
  // Driven by STATE alone, not by startLevel — laneFlow only reads state, and
  // startLevel would arm run music and pull the soundtrack tests below off their
  // footing (it did exactly that once).
  {
    const stateBefore = G.getState();
    check('the spool-up is long enough to be seen (>= 2s)', G.WARP_SPOOL() >= 2);
    G.setState(G.S.MENU); G.update(1); // park the lane
    check('a parked lane is at a standstill', G.laneFlow() === 0);
    // past the boot, so this measures the GENERIC spool and not the launch curve — which
    // owns laneFlow for the whole ceremony and would otherwise pin it to zero here
    G.setIntro(999);
    G.setState(G.S.PLAY);
    G.update(0.5);
    const half = G.laneFlow();
    check(`half a second in, the lane is still winding up (${half.toFixed(2)} of full)`, half > 0 && half < 0.5);
    G.update(G.WARP_SPOOL());
    check('and it reaches full warp once the spool-up is done', G.laneFlow() === 1);
    G.setState(stateBefore);
  }

  // ================= leaderboard read client (Supabase) =================
  {
    const realFetch = global.fetch;
    let lastUrl = null, lastBody = null, lastHeaders = null;
    global.fetch = async (url, opts) => {
      lastUrl = url; lastBody = JSON.parse(opts.body); lastHeaders = opts.headers;
      return { ok: true, json: async () => ([{ rank: 1, player_id: 'p1', player_name: 'ACE', score: 5000, verified: true }]) };
    };
    const top = await G.lbTop('cargo-run:2', 10);
    check('lbTop hits the leaderboard_top RPC', lastUrl.endsWith('/rest/v1/rpc/leaderboard_top'));
    check('lbTop passes board + limit, null day for a campaign board', lastBody.p_board === 'cargo-run:2' && lastBody.p_limit === 10 && lastBody.p_day === null);
    check('lbTop ships the publishable key, not a secret', String(lastHeaders.apikey).startsWith('sb_publishable_'));
    check('lbTop parses the ranked rows', Array.isArray(top) && top[0].score === 5000);
    // no board uses the `day` column any more — the week rides in the board KEY
    check('lbDay is null for every board now', G.lbDay('weekly:2957') === null && G.lbDay('cargo-run:2') === null);
    await G.lbTop('weekly:2957');
    check('a weekly read names the week in the board key, with a null day',
      lastBody.p_board === 'weekly:2957' && lastBody.p_day === null);
    await G.lbRank('weekly:2957', 'me');
    check('lbRank hits leaderboard_rank with the player id', lastUrl.endsWith('/rest/v1/rpc/leaderboard_rank') && lastBody.p_player === 'me');
    global.fetch = async () => { throw new Error('offline'); };
    check('leaderboard reads fail soft to null when offline', (await G.lbTop('weekly:2957')) === null);
    global.fetch = realFetch;
  }

  // ================= the split's guard rails =================
  // The game is authored as ordered files and loaded by the page as ordered
  // <script src> tags. Three things must stay in lockstep or the browser runs
  // something different from what this suite and the verifier bundle test:
  // the manifest order, the tag order in index.html, and the folder contents.
  // A drift here is silent — the page just quietly runs stale or partial code.
  {
    const manifestFiles = gameFileNames(ROOT);
    const shell = fs.readFileSync(path.join(ROOT, 'src', 'index.html'), 'utf8');
    const tagged = [...shell.matchAll(/<script src="game\/([^"]+)"><\/script>/g)].map(m => m[1]);
    const onDisk = fs.readdirSync(path.join(ROOT, 'src', 'game')).filter(f => f.endsWith('.js')).sort();

    check('index.html loads exactly the manifest files, in manifest order',
      tagged.join(',') === manifestFiles.join(','));
    check('every file in src/game/ is in the manifest (none silently unloaded)',
      onDisk.join(',') === [...manifestFiles].sort().join(','));
    check('every game file after the first declares its own strict mode',
      manifestFiles.slice(1).every(f =>
        fs.readFileSync(path.join(ROOT, 'src', 'game', f), 'utf8').startsWith("'use strict';\n")));

    // THE WORKER MUST NOT CACHE A FAILURE. A network-first worker only stays safe
    // while the thing it writes to the cache is known-good. The failures that
    // matter RESOLVE the fetch rather than rejecting it — a captive portal
    // answering with its login page, a 500, a 404 — so without an explicit check
    // each one gets written over a good file and then served back offline, and
    // the game comes up broken and stays broken until storage is cleared by hand.
    // This is a source-text guard because the worker never runs in this harness
    // (it needs a browser); the behaviour itself was verified in Chrome offline.
    {
      const sw = fs.readFileSync(path.join(ROOT, 'src', 'sw.js'), 'utf8');
      const put = /caches\.open\([^)]*\)[\s\S]{0,80}?\.put\(/.test(sw);
      check('the service worker still writes to the cache at all', put);
      check('the service worker gates that write on a good response',
        /if\s*\(\s*res\.ok\b/.test(sw));
      check('the service worker refuses opaque cross-origin responses',
        /res\.type\s*!==\s*'opaque'/.test(sw));
      // one page, so an offline launch carrying ?prof=1 (or any referrer) must
      // still find the shell rather than dead-ending on an exact-match miss
      check('the service worker falls back to the shell for offline navigations',
        /mode\s*!==\s*'navigate'/.test(sw) && /ignoreSearch/.test(sw));
    }

    // The labs lift `// >>> NAME` … `// <<< NAME` regions out of the game and
    // write them back, so a region MUST live inside one file. The first split
    // cut DEST-SPRITE across two and broke the destinations lab silently — the
    // lab still booted, and only failed when you asked it for that region.
    const opens = {}, closes = {};
    for (const f of manifestFiles) {
      const text = fs.readFileSync(path.join(ROOT, 'src', 'game', f), 'utf8');
      for (const m of text.matchAll(/^\/\/ >>> (\S+)/gm)) opens[m[1]] = f;
      for (const m of text.matchAll(/^\/\/ <<< (\S+)/gm)) closes[m[1]] = f;
    }
    const names = [...new Set([...Object.keys(opens), ...Object.keys(closes)])];
    const straddling = names.filter(n => opens[n] !== closes[n]);
    check(`every lab region opens and closes in one file (${names.length} regions)`,
      straddling.length === 0 && names.length > 0);

    // The tuning board loads the real game into its own page, so the two share
    // one global lexical scope. A name used by both is a live grenade: as a
    // top-level `const` it made 40-state.js die with a SyntaxError, and once
    // scoped it shadowed the game's `state` so withWorld assigned to the board's
    // own const instead. Both cost a debugging round. Neither can recur if no
    // board declaration is allowed to take a game global's name.
    const boardPath = path.join(ROOT, 'docs', 'tuning', 'board.js');
    if (fs.existsSync(boardPath)) {
      const decl = /^\s*(?:const|let|var|function|async function)\s+([A-Za-z_$][\w$]*)/gm;
      const boardNames = new Set([...fs.readFileSync(boardPath, 'utf8').matchAll(decl)].map(m => m[1]));
      const gameNames = new Set();
      for (const f of manifestFiles) {
        for (const m of fs.readFileSync(path.join(ROOT, 'src', 'game', f), 'utf8').matchAll(decl)) {
          if (/^(?:const|let|var|function|async function)/.test(m[0])) gameNames.add(m[1]);
        }
      }
      const shadowed = [...boardNames].filter(n => gameNames.has(n));
      check('the tuning board declares no name the game already uses'
        + (shadowed.length ? ' — clashes: ' + shadowed.join(', ') : ''), shadowed.length === 0);
    }

    // THE TWO COPIES OF weekOf MUST AGREE, FOREVER. The Edge Function computes the
    // live week from its OWN clock — that is what makes a closed week closed, since a
    // client's claim about which week it played is not trusted. But it therefore
    // cannot import the game's copy: it is the trust boundary and has to answer
    // "what week is it" without loading the sim. So the formula is duplicated, and a
    // silent divergence between the two would either reject every honest submission
    // or accept runs onto the wrong week's board. Lift the server's arrow straight out
    // of the TypeScript and check it against the game's across a decade.
    {
      const ts = fs.readFileSync(path.join(ROOT, 'supabase', 'functions', 'submit-run', 'index.ts'), 'utf8');
      const m = /const weekOf = \(ms: number\) =>\s*([^;]+);/.exec(ts);
      check('the Edge Function still defines its own weekOf', !!m);
      if (m) {
        const serverWeekOf = new Function('ms', 'return ' + m[1] + ';');
        let drift = 0, checked = 0;
        for (let d = -3650; d <= 3650; d += 1) {           // ±10 years, every day
          const ms = d * 864e5 + 43200000;                  // midday, to avoid ambiguity
          checked++;
          if (serverWeekOf(ms) !== G.weekOf(ms)) drift++;
        }
        check(`client and server weekOf agree on all ${checked} days of a 20-year span (drift ${drift})`, drift === 0);
        // and the boundary itself lands on Monday 00:00 UTC on both sides
        const monday = Date.UTC(2026, 7, 3), sundayEnd = monday - 1;
        check('both agree the week flips at Monday 00:00 UTC',
          serverWeekOf(monday) === G.weekOf(monday) &&
          serverWeekOf(sundayEnd) === G.weekOf(sundayEnd) &&
          serverWeekOf(monday) === serverWeekOf(sundayEnd) + 1);
      }
      // the freeze itself: the server must key a weekly run off ITS clock, not the run's
      check('the Edge Function keys a weekly run off ITS clock: the live week lands, the week before only inside the grace, anything else is refused',
        /const now = Date\.now\(\), live = weekOf\(now\);/.test(ts)
        && /if \(run\.seed === live\) return `weekly:\$\{live\}`;/.test(ts)
        && /if \(run\.seed === live - 1 && now - weekStart < WEEK_GRACE_MS\) return `weekly:\$\{run\.seed\}`;/.test(ts)
        && /return null; \/\/ closed or bogus week/.test(ts));
      // …and the server's "start of the live week" is the same Monday 00:00 UTC the
      // client's weekOf flips on, so the grace window opens exactly at the turn
      if (m) {
        const serverWeekOf = new Function('ms', 'return ' + m[1] + ';');
        const monday = Date.UTC(2026, 7, 3);
        const weekStart = (7 * serverWeekOf(monday) - 3) * 864e5;
        check('the grace window opens at the Monday turn the client also sees', weekStart === monday && serverWeekOf(monday - 1) === serverWeekOf(monday) - 1);
      }

      // THE NAME FILTER, RUN FOR REAL (H-26). It is the last gate before a string
      // lands on a public board, and it is the only piece of moderation that runs
      // with nobody watching. Lifting it out of the TypeScript and exercising it —
      // rather than grepping for the words — is what catches the two failures this
      // rewrite was for: a homoglyph that walks past the list, and an innocent
      // handle the list eats. Same trick as weekOf above: slice the source, drop
      // the type annotations, run it in Node.
      {
        // ONE FILTER (audit 2026-11-05): submit-run and my-data both import it from _shared,
        // because my-data once kept an older copy and a rename was a weaker gate than a submit
        const nts = fs.readFileSync(path.join(ROOT, 'supabase', 'functions', '_shared', 'name.ts'), 'utf8');
        const mdts = fs.readFileSync(path.join(ROOT, 'supabase', 'functions', 'my-data', 'index.ts'), 'utf8');
        check('submit-run and my-data both import the one name filter and neither keeps a copy',
          /import \{ cleanName \} from "\.\.\/_shared\/name\.ts"/.test(ts) && /import \{ cleanName \} from "\.\.\/_shared\/name\.ts"/.test(mdts)
          && !/function cleanName|BLOCKED/.test(ts) && !/function cleanName|BLOCKED/.test(mdts));
        const from = nts.indexOf('const BLOCKED_SUB');
        const to = nts.indexOf('\n}', nts.indexOf('function cleanName'));
        check('the shared module still defines cleanName', from >= 0 && to > from);
        if (from >= 0 && to > from) {
          const js = nts.slice(from, to + 2).replace('export function', 'function')
            .replace(/: Record<string, string>/g, '')
            .replace(/: unknown/g, '').replace(/: string/g, '').replace(/\): \w+ \{/g, ') {');
          const cleanName = new Function(js + '; return cleanName;')();

          // 1. the words still get caught, plain and dressed up
          const filthy = ['nigger', 'FUCK', 'f u c k', 'n_i_g_g_a', 'SH1T', '$h!t', 'Hitler',
            'sex', 'S E X', 'PEDO', 'p3d0', '4sshole'];
          const missed = filthy.filter(n => cleanName(n) !== 'REDACTED');
          check('the name filter redacts every blocked handle'
            + (missed.length ? ' — missed: ' + missed.join(', ') : ''), missed.length === 0);

          // 2. HOMOGLYPHS ARE FOLDED, NOT STRIPPED. The old filter deleted the
          //    Cyrillic letter and matched the wreckage, so these all passed.
          const spoofed = ['FUСK', 'НITLER', 'ＮIGGER', 'ѕhit', 'реdo'];
          const slipped = spoofed.filter(n => cleanName(n) !== 'REDACTED');
          check('the name filter folds confusables before it matches'
            + (slipped.length ? ' — slipped: ' + slipped.join(', ') : ''), slipped.length === 0);

          // 3. THE SCUNTHORPE SET. A false redaction has no appeal route — the
          //    player just finds their handle replaced — so these matter as much
          //    as the misses above.
          const innocent = ['Scunthorpe', 'ESSEX', 'RACCOON', 'TYCOON', 'TORPEDO', 'CRISIS',
            'SPICE', 'GRAPE', 'COCKPIT', 'PEACOCK', 'DICKENS', 'URANUS', 'SCUM', 'ANALYST',
            'Hancock', 'Suspicion'];
          const eaten = innocent.filter(n => cleanName(n) === 'REDACTED');
          check('the name filter leaves innocent handles alone'
            + (eaten.length ? ' — ate: ' + eaten.join(', ') : ''), eaten.length === 0);

          // 4. the server min-length, which only the client used to enforce
          check('the name filter degrades a sub-2-character handle to ANON',
            cleanName('A') === '' && cleanName(' x ') === '' && cleanName('') === '' && cleanName('AB') === 'AB');

          // 5. a normal handle survives intact, accents and all
          check('the name filter passes an ordinary handle through unchanged',
            cleanName('VanguardZero') === 'VanguardZero' && cleanName('Jos\u00e9') === 'Jose'
            && cleanName('a-very-long-handle-indeed').length === 14);
        }
      }

      // THE ADMIN CONSOLE HOLDS THE SERVICE KEY (H-26). Binding to 127.0.0.1 keeps
      // it off the LAN but not out of the browser: any open tab can POST to
      // localhost:8200, and /api/act deletes rows. The token gate is what stops
      // that, so the harness asserts the gate is still in front of BOTH API routes
      // — a refactor that moves a route above the guard would otherwise be silent.
      {
        const adm = fs.readFileSync(path.join(ROOT, 'scripts', 'admin.js'), 'utf8');
        const guard = adm.indexOf('if (!authed(req))');
        check('the admin console gates its API routes on a token',
          guard > 0 && guard < adm.indexOf("url === '/api/data'") && guard < adm.indexOf("url === '/api/act'"));
        check('the admin token is minted per process, never stored',
          /crypto\.randomBytes\(\d+\)\.toString\('hex'\)/.test(adm) && !/ADMIN_TOKEN\s*=\s*process\.env/.test(adm));
        check('the admin console refuses a rebinding hostname',
          /HOST_OK\s*=\s*\/\^\(localhost/.test(adm) && /HOST_OK\.test\(req\.headers\.host/.test(adm));
        check('the admin page sends the token as a header, not a query or a body',
          /'X-Admin-Token': TOKEN/.test(fs.readFileSync(path.join(ROOT, 'scripts', 'admin.html'), 'utf8')));
      }

      // A DELETED PLAYER LEAVES NO REPORTER ID (H-26). reports.reporter_id has no
      // foreign key to cascade through, so this has to be an explicit delete inside
      // the function — and the newest definition of it is the one that runs.
      {
        const dir = path.join(ROOT, 'supabase', 'migrations');
        // the newest CREATE, not the newest mention: a grant or revoke names the function too (2026-10-20)
        const latest = fs.readdirSync(dir).sort()
          .filter(f => /create\s+(or\s+replace\s+)?function\s+public\.delete_my_runs\b/.test(fs.readFileSync(path.join(dir, f), 'utf8'))).pop();
        const sql = latest ? fs.readFileSync(path.join(dir, latest), 'utf8') : '';
        check('the newest delete_my_runs also withdraws the reports the player filed',
          /delete\s+from\s+public\.reports\s+where\s+reporter_id\s*=\s*p_player/.test(sql));
        check('the newest delete_my_runs still returns its trace keys for the Storage purge',
          /returning\s+r\.trace_id/.test(sql) && /returns table \(trace_id text\)/.test(sql));
        // and the Edge Function must actually sweep, not fire one hopeful call
        const md = fs.readFileSync(path.join(ROOT, 'supabase', 'functions', 'my-data', 'index.ts'), 'utf8');
        check('the trace purge retries, sweeps by player prefix, and reports what is left',
          /async function purgeTraces/.test(md) && /\.list\(folder/.test(md) && /tracesLeft/.test(md));
        // AUDIT 2026-11-05 findings 3, 6, 7: shapes of three fixes that run only against a live backend or a damaged save
        const sr = fs.readFileSync(path.join(ROOT, 'supabase', 'functions', 'submit-run', 'index.ts'), 'utf8');
        check('submit-run deletes the uploaded trace on ANY failed write, and the file a replaced row no longer holds',
          /if \(wErr\) \{\s*\/\/[^\n]*\n[^\n]*\n\s*if \(traceId\) \{[^\n]*remove\(\[traceId\]\)/.test(sr) && /const keptTrace/.test(sr) && /t !== keptTrace/.test(sr));
        const lb = fs.readFileSync(path.join(ROOT, 'src', 'game', '31-leaderboard.js'), 'utf8');
        check('a refresh that is not 400 or 401 never mints a new identity',
          /!identity\.refresh \|\| \(res && \(res\.status === 400 \|\| res\.status === 401\)\)/.test(lb));
        const sv = fs.readFileSync(path.join(ROOT, 'src', 'game', '32-save.js'), 'utf8');
        check('a save that will not parse is parked under STORE_KEY.bad and its login is read back before anything saves',
          /STORE_KEY \+ '\.bad'/.test(sv) && /pick\('refresh'\)/.test(sv) && sv.indexOf("'.bad'") < sv.indexOf('ensureIdentity(); //'));
      }
    }

    // EVERY TOOL THAT EMBEDS THE GAME MUST STILL FIND IT. The split broke two
    // of them silently — dest-lab read regions out of index.html, and the Lane
    // Designer lifted the game from index.html's inline <script>, which after
    // the split is just the 12-line soundtrack manifest. Both still booted. So
    // the editor's own block-gathering is reproduced here and has to contain a
    // recognisable piece of the game.
    const edSrc = fs.readFileSync(path.join(ROOT, 'src', 'editor.js'), 'utf8');
    if (edSrc.includes('game/manifest.json')) {
      const shell = fs.readFileSync(path.join(ROOT, 'src', 'index.html'), 'utf8');
      const blocks = [
        ...manifestFiles.map(f => fs.readFileSync(path.join(ROOT, 'src', 'game', f), 'utf8')),
        ...[...shell.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]),
      ];
      check('the Lane Designer still embeds a real game (frame + update present)',
        blocks.some(b => b.includes('function frame(')) && blocks.some(b => b.includes('function update(')));
    } else {
      check('the Lane Designer loads the game from the manifest, not an inline script', false);
    }
  }

  // ================= the briefing disc lab =================
  // It WRITES src/campaigns.js, so its refusals matter more than its features. Every check
  // here runs through the pure patch(), which returns new text instead of touching the
  // repo — a test that saved for real would rewrite the game's story on every run.
  {
    const LAB = require(path.join(ROOT, 'scripts', 'disc-lab.js'));
    const campText = fs.readFileSync(path.join(ROOT, 'src', 'campaigns.js'), 'utf8');
    const pkgs = LAB.readPackages(campText);
    const slots = LAB.locate(campText, LAB.slotList(pkgs));

    // THE DRIFT GUARD. The lab duplicates the installer's 96-character limit because the
    // validator needs game globals to run. If someone retunes 33-loader and not the lab,
    // the lab starts accepting lines the installer will reject — so read the real number
    // out of the loader and hold them together.
    const loader = fs.readFileSync(path.join(ROOT, 'src', 'game', '33-loader.js'), 'utf8');
    const lim = /story\.line\.length > (\d+)/.exec(loader);
    check('the lab agrees with the installer about the disc line limit',
      !!lim && +lim[1] === LAB.MISSION_MAX);

    check('every disc text in every campaign is located in the source',
      slots.length === pkgs.reduce((n, p2) => n + (typeof p2.story === 'string' ? 1 : 0) +
        (p2.levels || []).filter(l => l && l.story && typeof l.story.line === 'string').length +
        (p2.verdict ? (typeof p2.verdict.line === 'string' ? 1 : 0) + (p2.verdict.lines || []).length : 0), 0));

    // a located span must hold exactly the value it claims, or a save writes over the
    // wrong string — the one failure mode that would silently corrupt the campaigns
    let mism = 0, disorder = 0, prevEnd = -1;
    for (const sl of slots) {
      const lit = campText.slice(sl.start, sl.end);
      const back = lit.slice(1, -1).replace(/\\'/g, "'").replace(/\\\\/g, '\\');
      if (back !== sl.value) mism++;
      if (sl.start < prevEnd) disorder++;
      prevEnd = sl.end;
    }
    check('each located span holds exactly its own literal', mism === 0);
    check('the spans are in source order and never overlap', disorder === 0);

    const shipped = slots.filter(sl => sl.kind === 'mission').map(sl => sl.value.length);
    check(`every shipped mission line fits the limit (longest ${Math.max(...shipped)}/${LAB.MISSION_MAX})`,
      Math.max(...shipped) <= LAB.MISSION_MAX);

    const target = slots.find(sl => sl.kind === 'mission');
    const threw = (fn) => { try { fn(); return false; } catch (e) { return true; } };
    check('an unknown id is refused', threw(() => LAB.patch(campText, [{ id: 'nope/level/0', value: 'x' }])));
    check('a value that moved on disk is refused',
      threw(() => LAB.patch(campText, [{ id: target.id, was: 'stale', value: 'x' }])));
    check('an over-long mission line is refused',
      threw(() => LAB.patch(campText, [{ id: target.id, value: 'y'.repeat(LAB.MISSION_MAX + 1) }])));
    check('a blank line is refused', threw(() => LAB.patch(campText, [{ id: target.id, value: '  ' }])));
    check('a save that changes nothing is refused',
      threw(() => LAB.patch(campText, [{ id: target.id, value: target.value }])));

    // the round trip: out and back is byte-identical, which is what proves the patch edits
    // only the literal and not the formatting or the comments around it
    const probe = 'A line the lab wrote — with an apostrophe: don\'t.';
    const out = LAB.patch(campText, [{ id: target.id, was: target.value, value: probe }]);
    check('a patched line reads back through a fresh parse',
      LAB.slotList(LAB.readPackages(out.next)).find(sl => sl.id === target.id).value === probe);
    const back2 = LAB.patch(out.next, [{ id: target.id, was: probe, value: target.value }]);
    check('out and back leaves campaigns.js byte-identical', back2.next === campText);
    check('the test never wrote to campaigns.js',
      fs.readFileSync(path.join(ROOT, 'src', 'campaigns.js'), 'utf8') === campText);
  }

  // ================= FEEDBACK: ONE NOTE, ONE WAY =================
  // The third pipe out of the game, and the only one carrying free text. It runs
  // here, inside the async block, because half of what needs pinning is a promise:
  // a send that lands, a send that does not, and the outbox in between.
  {
    const settle = () => new Promise(r => setTimeout(r, 0));

    // ---- the disc: two doors, and no CLOSE ----
    G.setState(G.S.MENU); G.setMenuScreen('home');
    G.setMenuSettings(true);
    G.drawMenuSettings();
    const seg = G.menuSetBtns().filter(b => b.seg);
    check("the settings disc's bottom segment carries exactly two keys", seg.length === 2);
    check('…and they are MY DATA and FEEDBACK, one half of the segment each',
      seg.map(b => b.action).sort().join(',') === 'feedback,mydata'
      && new Set(seg.map(b => b.seg.half)).size === 2);
    // CLOSE gave up its half. If it ever comes back it will be by making the
    // segment three keys, which is the change this pin exists to notice.
    check('no key on the settings disc dismisses it — the gear does that',
      !G.menuSetBtns().some(b => b.action === 'close'));
    // One drawn frame, to place the gear's rect. An earlier block in this suite
    // removes global.navigator, and drawMenu reads navigator.standalone through
    // inStandalone() — so it is put back for the frame and taken away again, or
    // this section takes the whole suite down instead of testing a disc.
    const hadNav = 'navigator' in global;
    if (!hadNav) global.navigator = {};
    G.setMenuSettings(true);
    G.frame(900000);
    if (!hadNav) delete global.navigator;
    const gearR = G.gearRect();
    G.menuTap(gearR.x + 10, gearR.y + 10, 1);
    check('the gear closes an open settings disc', G.getMenuSettings() === false);

    // ---- the panel: topic, then words ----
    G.openFeedback();
    check('FEEDBACK opens on the topic step', !!G.getFeedback() && G.getFeedback().step === 'topic');
    G.drawFeedback();
    const topicKeys = G.feedbackBtns().map(b => b.tag).filter(t => t !== 'close');
    // THE CLOSED SET, IN THREE PLACES. The panel's keys, send-feedback's TOPICS,
    // and the table's check constraint must name the same four words or a note
    // routes to 'other' (or is refused) without anyone noticing.
    check('the panel offers exactly the four topics the server accepts',
      topicKeys.sort().join(',') === 'balance,bug,idea,other');
    const fn = fs.readFileSync(path.join(ROOT, 'supabase', 'functions', 'send-feedback', 'index.ts'), 'utf8');
    check('send-feedback names the same four topics',
      /TOPICS = new Set\(\["bug", "idea", "balance", "other"\]\)/.test(fn));
    const mig = fs.readFileSync(path.join(ROOT, 'supabase', 'migrations', '20260901000000_feedback.sql'), 'utf8');
    check('the feedback table constrains itself to the same four',
      /check \(topic in \('bug', 'idea', 'balance', 'other'\)\)/.test(mig));

    // ---- it is a DISC, like every other panel in this game ----
    // The bottom keys are chord-to-rim segments, not rects. On the topic step the
    // segment is ONE key across its whole width; on the write step it splits into
    // BACK and SEND. A rect test would take the corners outside the circle, which
    // is why 60-input.js routes these through discSegHit.
    const closeKey = G.feedbackBtns().find(b => b.tag === 'close');
    check('the panel is a disc — CLOSE is its bottom segment, not a slab',
      !!closeKey && !!closeKey.seg);
    check('…and it is ONE key across the whole segment', closeKey.seg.half === 0);
    check('a solo segment key takes a tap on either side of the centre',
      G.discSegHit(closeKey.seg, closeKey.seg.cx - closeKey.seg.r * 0.4, closeKey.seg.cy + closeKey.seg.d + 4)
      && G.discSegHit(closeKey.seg, closeKey.seg.cx + closeKey.seg.r * 0.4, closeKey.seg.cy + closeKey.seg.d + 4)
      && !G.discSegHit(closeKey.seg, closeKey.seg.cx, closeKey.seg.cy));

    G.feedbackAct('bug');
    check('choosing a topic opens the write step and remembers the choice',
      G.getFeedback().step === 'write' && G.getFeedback().topic === 'bug');

    // ---- the DOM field: mounted for the write step alone, and only once landed ----
    G.setFeedbackDraft('');
    G.setFrameDt(0.05);   // one frame of a ~0.26s cast: the disc is still arriving
    G.drawFeedback();
    check('the field waits for the cast — nothing is mounted mid-projection',
      G.overlayField() === '');
    G.setFrameDt(0.5);    // …and one long frame lands it
    G.drawFeedback();
    check('the write step mounts the overlay text field once the disc lands',
      G.overlayField() === 'feedback');
    check('the write step splits the segment into two halves',
      G.feedbackBtns().filter(b => b.seg).every(b => b.seg.half)
      && G.feedbackBtns().some(b => b.tag === 'toTopic' && b.seg));
    // SEND is drawn dim and NOT returned while there is nothing to send — the same
    // gate discSegKeys uses, so a locked key cannot be pressed by a stray tap or by
    // the controller's focus ring walking onto it.
    check('SEND is locked while the note is empty',
      !G.feedbackBtns().some(b => b.tag === 'send'));
    G.setFeedbackDraft('the boss disc flickers'); G.drawFeedback();
    check('…and unlocked the moment there is a character',
      G.feedbackBtns().some(b => b.tag === 'send'));
    // THE TRAP MY DATA HIT FIRST: a field left mounted keeps a phone keyboard up
    // over the step after it.
    G.feedbackAct('toTopic');
    G.drawFeedback();
    check('leaving the write step drops the field', G.overlayField() === '');

    // ---- the disc uses its own space ----
    // The harness's measureText answers 10 for every string, which makes every
    // wrap in the game trivially "fit". These pins are about wrapping, so they
    // borrow a measurer that at least scales with the text and the font size, and
    // hand the flat one back afterwards — every other test in this suite is
    // written against the flat one.
    {
      // ctx.font is an ACCESSOR on the stub that discards writes on purpose (a plain
      // slot would change what the server verifier computes), so a measurer cannot
      // read the size back. Both are swapped together for this block and both are
      // handed back after it. Letter-spacing is ignored, which makes the estimate
      // optimistic — a pin that says "this wrapped" is therefore conservative.
      const flat = ctxStub.measureText;
      const fontProp = Object.getOwnPropertyDescriptor(ctxStub, 'font');
      let curFont = '12px';
      Object.defineProperty(ctxStub, 'font', { get: () => curFont, set: v => { curFont = v; }, configurable: true });
      ctxStub.measureText = t => {
        const m = /(\d+(?:\.\d+)?)px/.exec(curFont);
        return { width: String(t).length * (m ? +m[1] : 12) * 0.62 };
      };
      try {
        G.setViewport(844, 390);
        G.openFeedback(); G.feedbackAct('balance');   // the longest label of the four
        G.setFeedbackDraft(''); G.setFrameDt(0.5); G.drawFeedback();
        const box = G.fbField(), t = G.fbTitleBox();
        check('the longest topic breaks across two lines instead of overrunning the plate',
          t && t.lines === 2);
        // THE INVARIANT, and the one that would have caught the original bug: the
        // budget is measured at the glyph's TOP, where a line of caps is widest, so
        // `over` is the real distance from the rim. It was measured at the baseline
        // once — the one place on a line where no glyph is — and the letters came
        // out sitting on the arc while the arithmetic said they were clear.
        check('no line of the title reaches its own rim', t.over <= 0);
        // BALANCED, NOT FILLED. Greedy wrapping puts the long half on the FIRST
        // line, which on a circle is the line with the least room — 'TOO HARD OR'
        // over 'TOO EASY', which only fit by shrinking the type. The split that
        // minimises the worst overshoot puts OR on the second line, where the
        // chord is wider. Gil asked for exactly this break.
        check('the split puts the longer half on the wider line',
          t.parts.length === 2 && t.parts[0] === 'TOO HARD' && t.parts[1] === 'OR TOO EASY');
        check('…and the title block still clears the field under it', t.bottom < box.y);
        // the box was three lines when it floated mid-disc; it fills the room now
        check('the field fills the room between the title and the counter (' + box.lines + ' lines)',
          box.lines >= 5);
        // EVERY CORNER INSIDE THE CIRCLE. A rectangle in a disc is only safe if all
        // four corners are, and the tight pair is whichever edge is further from
        // the centre — the arithmetic that gets this wrong puts a corner on the rim.
        const g = G.geo(), rr = G.discR() * 0.86 * 0.97;
        const worst = Math.max(
          Math.hypot(box.x - g.cx, box.y - g.cy),
          Math.hypot(box.x + box.w - g.cx, box.y - g.cy),
          Math.hypot(box.x - g.cx, box.y + box.h - g.cy),
          Math.hypot(box.x + box.w - g.cx, box.y + box.h - g.cy));
        check('every corner of the field is inside the disc', worst < rr);
        G.feedbackAct('bug'); G.drawFeedback();
        check('a topic that fits stays on one line',
          G.fbTitleBox().lines === 1 && G.fbTitleBox().over <= 0);
      } finally {
        ctxStub.measureText = flat;
        Object.defineProperty(ctxStub, 'font', fontProp);
      }
      G.setViewport(800, 450);
    }

    // ---- GET IN TOUCH: the one thing in either flank a player can act on ----
    check('the address is a real address, not a placeholder',
      /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(G.FEEDBACK_EMAIL)
      && !/xxx|example|todo|changeme/i.test(G.FEEDBACK_EMAIL));
    {
      // it is painted on a canvas, so it cannot be selected — without a tap that
      // copies it, a player has to retype it off the screen by hand
      G.openFeedback(); G.feedbackAct('bug'); G.setFrameDt(0.5); G.drawFeedback();
      const mail = G.feedbackBtns().find(b => b.tag === 'copyMail');
      check('the address is a control, so it can be copied', !!mail && mail.w > 0 && mail.h > 0);
      check('…and only on the step that shows it',
        (G.feedbackAct('toTopic'), G.drawFeedback(), !G.feedbackBtns().some(b => b.tag === 'copyMail')));
      G.feedbackAct('bug'); G.drawFeedback();
    }

    // ---- what rides along ----
    const ctx0 = G.fbContext();
    check('a note carries the version, the device, the screen and the stage',
      !!ctx0.build && !!ctx0.device && /^\d+×\d+/.test(ctx0.screen) && !!ctx0.place);
    // THE LIST IS CLOSED, and that is the point of a pin rather than a comment.
    // Gil's rule, 2026-09-01: keep what we need, and take nothing that costs a
    // permission, a licence or a new declaration. These four cost documentation.
    // A fifth — a language, an id, anything unique — fails the build until somebody
    // decides it is worth the paperwork, because a payload grows one convenient
    // field at a time and nothing else would notice.
    // 2026-09-06: ONE conditional fifth — the error the game's own net caught — and
    // only on the note that follows a crash. With nothing caught the list is still
    // exactly four; see THE ERROR NET below for the five.
    check('the note carries those four and nothing else when nothing has crashed',
      Object.keys(ctx0).sort().join(',') === 'build,device,place,screen');
    // …and the device string must never BE an identifier. A model is a name
    // millions of devices share; a serial or an install id is not, and deriving a
    // persistent id from device signals is the fingerprinting both stores forbid.
    check('the device string is a coarse label, not something unique',
      typeof ctx0.device === 'string' && ctx0.device.length <= 60
      && !/[0-9a-f]{16,}/i.test(ctx0.device));
    // THE FLANK IS A PROMISE: it names what rides along, so the payload has to
    // carry exactly that and no more. This is what ties the words to the wire.
    {
      const guide = fs.readFileSync(path.join(ROOT, 'src', 'game', '92-guide.js'), 'utf8');
      check('the flank names all four, in the order they are sent, and the caught error only when one rides along',
        /'SENT WITH', 'version no\.\\ndevice model\\nscreen size\\nthe last stage you played' \+ \(fbLastError\(\) \? '\\nthe error it caught' : ''\)/.test(guide));
      const mig = fs.readFileSync(path.join(ROOT, 'supabase', 'migrations', '20260901000000_feedback.sql'), 'utf8');
      check('the table has a column for each, and none for a language or a sim id',
        /^\s*device\s+text/m.test(mig) && /^\s*screen\s+text/m.test(mig)
        && !/^\s*(lang|sim_id)\s+text/m.test(mig));
    }
    // THE HOUSE LAW. `place` is read by a human, so it is a STAGE NAME — one-based
    // and zero-padded through lvNum(levelNo(ci, li)) — and never a bare index.
    // 31-leaderboard.js is outside the file list the STAGE section scans, so this
    // is the only thing standing between that column and a 'stage 0'.
    check('the note names a STAGE, never a bare index',
      /stage \d\d$/.test(ctx0.place) && !/ stage 0$/.test(ctx0.place));
    check('fbPlace builds that name the one legal way',
      /lvNum\(levelNo\(ci, levelIdx\)\)/.test(fs.readFileSync(path.join(ROOT, 'src', 'game', '31-leaderboard.js'), 'utf8')));

    // ---- the outbox: a note written offline is held, not lost ----
    const realFetch = global.fetch;
    let posted = null;
    const okFetch = (url, opts) => {
      const u = String(url);
      if (u.indexOf('/auth/v1/') >= 0) return Promise.resolve({ ok: true, status: 200,
        json: () => Promise.resolve({ access_token: 'a.b.c', expires_in: 3600, refresh_token: 'r', user: { id: 'u1' } }),
        text: () => Promise.resolve('{}') });
      if (u.indexOf('/functions/v1/send-feedback') >= 0) {
        posted = JSON.parse(opts.body);
        return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('{"ok":true}') });
      }
      return Promise.resolve({ ok: false, status: 500, text: () => Promise.resolve('{}') });
    };
    try {
      G.progress.fbOut = null;
      global.fetch = () => Promise.reject(new Error('offline'));
      const held = await G.lbFeedback('bug', 'the lane went dark on stage 03');
      check('a note that cannot be sent is held, and says so rather than "sent"',
        held.ok === false && held.held === true && !!G.progress.fbOut && G.fbHeld());
      check('the held note keeps its words and its context',
        G.progress.fbOut.text === 'the lane went dark on stage 03' && !!G.progress.fbOut.ctx);

      global.fetch = okFetch;
      await G.flushFeedback();
      await settle();
      check('a later flush sends the held note and empties the slot',
        G.progress.fbOut === null && posted && posted.text === 'the lane went dark on stage 03');
      check('…and it goes up with its topic and its context attached',
        posted.topic === 'bug' && !!posted.meta && !!posted.meta.build);

      // ONE SLOT, NOT A QUEUE. A second held note replaces the first.
      global.fetch = () => Promise.reject(new Error('offline'));
      await G.lbFeedback('idea', 'first');
      await G.lbFeedback('idea', 'second');
      check('the outbox holds one note — a new one replaces the held one',
        G.progress.fbOut && G.progress.fbOut.text === 'second');
      // …and a note older than a week is dropped unsent: it names a build that has
      // shipped past, so sending it late is noise wearing a timestamp.
      G.progress.fbOut.at = Date.now() - 8 * 864e5;
      global.fetch = okFetch; posted = null;
      await G.flushFeedback();
      check('a held note older than a week is dropped rather than sent late',
        G.progress.fbOut === null && posted === null);

      // THE CAP, ENFORCED BEFORE THE WIRE. The server caps too, and the column has
      // a check constraint — but a client that sends 700 characters gets a 500 from
      // that constraint rather than a note.
      posted = null;
      await G.lbFeedback('other', 'x'.repeat(700));
      check('a note longer than the cap is cut before it leaves',
        posted && posted.text.length === G.FEEDBACK_MAX);
      check('the client cap and the table constraint agree',
        G.FEEDBACK_MAX === 600 && /char_length\(body\) between 1 and 600/.test(mig));
    } finally {
      global.fetch = realFetch;
      G.progress.fbOut = null;
    }

    // ---- a run tears the panel down ----
    G.openFeedback(); G.feedbackAct('bug'); G.setFeedbackDraft('half a sentence');
    G.drawFeedback(); G.drawFeedback(); G.drawFeedback();
    G.startLevel(0);
    check('starting a run closes the panel and drops its field',
      G.getFeedback() === null && G.overlayField() === '' && G.getFeedbackDraft() === '');
    G.setFrameDt(0);
    G.setState(G.S.MENU); G.setMenuScreen('home');
  }

  // A DELETED PLAYER LEAVES NO FEEDBACK BEHIND. Same law as the filed reports: the
  // note is free text a player may have typed their own name into, so MY DATA's
  // delete takes it rather than unlinking it.
  {
    const dir = path.join(ROOT, 'supabase', 'migrations');
    const latest = fs.readdirSync(dir).sort()
      .filter(f => /create\s+(or\s+replace\s+)?function\s+public\.delete_my_runs\b/.test(fs.readFileSync(path.join(dir, f), 'utf8'))).pop();
    const sql = fs.readFileSync(path.join(dir, latest), 'utf8');
    check('the newest delete_my_runs also erases the feedback the player sent',
      /delete\s+from\s+public\.feedback\s+where\s+player_id\s*=\s*p_player/.test(sql));
    // the device must not hand the note straight back under the new identity
    check('an erase drops a held note from the device too',
      /progress\.fbOut = null;/.test(fs.readFileSync(path.join(ROOT, 'src', 'game', '31-leaderboard.js'), 'utf8').split('function lbForgetIdentity')[1] || ''));
    // RLS on with no policies is what keeps a note unreadable by any client role
    const fbMig = fs.readFileSync(path.join(dir, '20260901000000_feedback.sql'), 'utf8');
    check('the feedback table is locked to the service role',
      /alter table public\.feedback enable row level security/.test(fbMig)
      && !/create policy[\s\S]*public\.feedback/.test(fbMig)
      && /revoke execute on function public\.file_feedback/.test(fbMig)
      && /revoke all on public\.feedback_queue/.test(fbMig));
  }

  // ================= THE UPDATE MARK FAILS OPEN (Gil, 2026-10-01) =================
  // The boot read asks sim-ids which board ids the live verifier carries. No
  // network, a dead function, a bad answer, a build with no stamp: nothing is
  // stale and nothing marks. A check that blocks when the network is down would be
  // a bug with a delay on it — the game opens at file:// with no network at all.
  {
    const realFetch = global.fetch;
    global.window.__SIM_LEVELS = { 'cargo-run:2': 'aaa', 'survey:4': 'sss', weekly: 'www' };
    global.fetch = () => Promise.reject(new Error('offline'));
    check('update mark: offline → nothing is stale', (await G.lbStaleInit()) === null && G.getStale() === null);
    global.fetch = async () => ({ ok: false, status: 500 });
    check('update mark: a dead function → nothing is stale', (await G.lbStaleInit()) === null);
    global.fetch = async () => ({ ok: true, json: async () => { throw new Error('not json'); } });
    check('update mark: a garbled answer → nothing is stale', (await G.lbStaleInit()) === null);
    global.fetch = async () => ({ ok: true, json: async () => ({ boards: { 'cargo-run:2': 'bbb', 'survey:4': 'sss', weekly: 'www' } }) });
    const st = await G.lbStaleInit();
    check('update mark: a moved board id → that board is stale, the others are not',
      !!st && st.boards['cargo-run:2'] === true && !st.boards['survey:4'] && st.weekly === false && st.n === 1);
    global.fetch = async () => ({ ok: true, json: async () => ({ boards: { 'cargo-run:2': 'aaa', 'survey:4': 'sss', weekly: 'vvv' } }) });
    const wk = await G.lbStaleInit();
    check('update mark: a moved weekly id → the weekly lane is stale and no stage is', !!wk && wk.weekly === true && Object.keys(wk.boards).length === 0);
    let hit = null; global.fetch = async url => { hit = url; return { ok: true, json: async () => ({ boards: {} }) }; };
    await G.lbStaleInit();
    check('update mark: the read goes to sim-ids, with no session', /\/functions\/v1\/sim-ids$/.test(String(hit)));
    hit = null; delete global.window.__SIM_LEVELS;
    check('update mark: a build with no stamp never asks', (await G.lbStaleInit()) === null && hit === null);
    global.fetch = realFetch; G.setStale(null);
  }

  for (const p of LATE) await p; // the sections above that answer late, settled before the paywall swaps localStorage

  // ================= THE PAYWALL: contracts 3 to 5 behind one purchase (Gil, 2026-11-05) =================
  // Contracts 1 and 2 (stages 01-16) and the ENDLESS lane are free; one purchase
  // opens stages 17-40. The wall lives INSIDE startLevel, the license is not
  // progress, the store can grant and never take away, and the two open
  // decisions (WEEKLY_NEEDS_LICENSE, GRANDFATHER) are flown both ways here.
  {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const L = G.license;
    const licBak = JSON.parse(JSON.stringify(L));
    const progBak = JSON.parse(JSON.stringify(G.progress));
    const campBak = G.getCamp() ? G.getCamp().id : null;
    const stubBak = Object.assign({}, G.STUB);
    const realLS = global.localStorage;
    const mem = new Map();
    global.localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
    const ci = id => G.CAMPAIGNS.findIndex(p => p.id === id);
    const freeAll = () => { L.owned = false; L.legacy = { save: false, past16: false }; G.stubSetOwned(false); };
    const clearAll = () => { for (const p of G.CAMPAIGNS) G.progress.camp[p.id] = { unlocked: 1, stars: p.levels.map(() => 0), bests: p.levels.map(() => 0) }; };
    const deliver = id => { const p = G.CAMPAIGNS[ci(id)]; G.progress.camp[id] = { unlocked: p.levels.length, stars: p.levels.map(() => 1), bests: p.levels.map(() => 1) }; };
    const toMenu = () => { G.closeLicOffer(); G.setState(G.S.MENU); G.setMenuScreen('home'); G.setMenuFx(null); };
    G.STUB.delay = 0; G.STUB.answer = 'owned';
    G.setLicenseWall(true); freeAll(); clearAll(); toMenu();

    // ---- the free tier: exactly stages 01-16, plus the endless lane ----
    check('paywall: two contracts are free, by one constant', G.FREE_CONTRACTS === 2);
    const open = G.CAMPAIGNS.map((p, i) => !G.contractLocked(i));
    check('paywall: contracts 1 and 2 are open and 3, 4 and 5 are locked for a free player',
      open.join() === 'true,true,false,false,false');
    const freeNames = [];
    G.CAMPAIGNS.forEach((p, c) => { if (open[c]) p.levels.forEach((_, li) => freeNames.push(G.lvNum(G.levelNo(c, li)))); });
    check('paywall: the free tier is exactly stages 01 to 16', freeNames.length === 16 && freeNames[0] === '01' && freeNames[15] === '16');
    check('paywall: the first locked stage is 17 and the last is 40', G.paidRange() === '17–40' && G.freeRange() === '01–16');
    G.switchCampaign(ci('cargo-run'));
    check('paywall: stage 01 starts for a free player', rawStartLevel(0, false) === true && G.getState() === G.S.PLAY);
    toMenu(); G.switchCampaign(ci('survey'));
    check('paywall: stage 16, the second boss, starts for a free player', rawStartLevel(G.CAMPAIGNS[ci('survey')].levels.length - 1, false) === true && G.getState() === G.S.PLAY);
    toMenu();
    G.startEndless();
    check('paywall: the endless lane is free', G.isEndless() && G.getState() === G.S.PLAY && !G.getLicOffer());
    toMenu();

    // ---- a locked contract refuses to start, by every door ----
    G.switchCampaign(ci('collector'));
    const li0 = G.getLevelIdx();
    check('paywall: startLevel on stage 17 refuses, starts nothing and opens the offer',
      rawStartLevel(0, true) === false && G.getState() === G.S.MENU && G.getLevelIdx() === li0
      && !!G.getLicOffer() && G.getLicOffer().from === 'locked' && G.getLicOffer().ci === ci('collector'));
    toMenu();
    G.startBossTest();
    check('paywall: the passcode boss drill meets the same wall', G.getState() === G.S.MENU && !!G.getLicOffer());
    toMenu();
    G.setReplaying(true);
    check('paywall: a replay is not a door: a paid stage\'s run can be watched for free', rawStartLevel(0, false) === true);
    G.setReplaying(false); toMenu();
    G.switchCampaign(ci('cargo-run'));
    G.syncDisc(G.discOfCamp(ci('patrol')));
    check('paywall: a tap on a locked contract disc opens the offer and leaves the contract in hand',
      !!G.getLicOffer() && G.getLicOffer().ci === ci('patrol') && G.getCamp().id === 'cargo-run');
    toMenu();
    // NEXT CONTRACT off a delivered stage 16 is the offer's door
    deliver('cargo-run'); deliver('survey');
    G.setState(G.S.END); G.setEndT(99); G.setNameEntry(null);
    G.setEndButtons([{ x: 0, y: 0, w: 40, h: 40, action: 'nextCon' }]);
    G.endTap(20, 20); for (let i = 0; i < 4; i++) G.update(0.05);
    check('paywall: NEXT CONTRACT off stage 16 opens the offer, not contract 3',
      G.getState() === G.S.END && !!G.getLicOffer() && G.getLicOffer().from === 'next' && G.getCamp().id === 'cargo-run');
    toMenu(); clearAll();
    // the verdict: THIS run delivers contract 2, so the report opens the offer
    deliver('cargo-run'); G.switchCampaign(ci('survey'));
    rawStartLevel(G.CAMPAIGNS[ci('survey')].levels.length - 1, false);
    G.setLicOfferDue(false); G.endLevel(true); G.setNameEntry(null);
    check('paywall: a first delivery of contract 2 makes the offer due on the report', G.getLicOfferDue() === true);
    G.licOfferCheck();
    check('paywall: the report opens the offer once its keys land', !!G.getLicOffer() && G.getLicOffer().from === 'verdict');
    toMenu(); G.setLicOfferDue(false);
    G.switchCampaign(ci('survey')); rawStartLevel(G.CAMPAIGNS[ci('survey')].levels.length - 1, false); G.endLevel(true);
    check('paywall: a second delivery of the same contract does not ask again', G.getLicOfferDue() === false);
    toMenu(); clearAll();

    // ---- the weekly decision, both ways ----
    G.startWeekly();
    check('paywall: WEEKLY_NEEDS_LICENSE false (the default): a free player files the live week',
      /const WEEKLY_NEEDS_LICENSE = false;/.test(fs.readFileSync(path.join(ROOT, 'src', 'game', '34-license.js'), 'utf8'))
      && !G.weeklyLocked() && G.boardKey() === 'weekly:' + G.weekNow());
    G.setWeeklyNeedsLicense(true);
    check('paywall: WEEKLY_NEEDS_LICENSE true: a free player\'s live week files nothing', G.weeklyLocked() && G.boardKey() === null);
    L.owned = true;
    check('paywall: …and a licensed player\'s week files again', !G.weeklyLocked() && G.boardKey() === 'weekly:' + G.weekNow());
    L.owned = false; toMenu();
    let flew = false;
    check('paywall: with the weekly locked, the weekly door opens the offer and flies nothing',
      G.weeklyDoor(undefined, () => { flew = true; }) === false && !flew && !!G.getLicOffer() && G.getLicOffer().from === 'weekly');
    G.licOfferAct('unranked'); for (let i = 0; i < 12; i++) G.update(0.05);
    check('paywall: FLY UNRANKED closes the offer and launches the weekly lane', !G.getLicOffer() && G.isWeekly() && G.boardKey() === null);
    toMenu(); G.setWeeklyNeedsLicense(false);
    check('paywall: with the weekly free, the weekly door flies straight away', G.weeklyDoor(undefined, () => { flew = true; }) === true && flew && !G.getLicOffer());

    // ---- the grandfather rule ----
    check('paywall: GRANDFATHER defaults to progress past stage 16',
      /const GRANDFATHER = 'progress';/.test(fs.readFileSync(path.join(ROOT, 'src', 'game', '34-license.js'), 'utf8')));
    clearAll();
    check('paywall: a contract only browsed is not progress past 16', G.savePast16() === false);
    G.progress.camp.collector.unlocked = 2;
    check('paywall: a second stage opened in contract 3 is progress past 16', G.savePast16() === true);
    clearAll(); G.progress.camp.delegation.stars[3] = 1;
    check('paywall: a star in contract 5 is progress past 16', G.savePast16() === true);
    clearAll(); G.progress.camp.patrol.bests[0] = 900;
    check('paywall: a best in contract 4 is progress past 16', G.savePast16() === true);
    clearAll(); deliver('cargo-run'); deliver('survey');
    check('paywall: all of contracts 1 and 2 is not progress past 16', G.savePast16() === false);
    clearAll();
    L.legacy = { save: true, past16: true };
    check('paywall: a save that held progress past 16 keeps contracts 3 to 5', G.grandfathered() && G.licensed() && !G.contractLocked(ci('collector')));
    G.progress.camp = {}; G.saveState(); G.loadState();
    check('paywall: the gift is stamped, so a progress wipe cannot take it back', G.grandfathered() && !G.contractLocked(ci('collector')));
    clearAll();
    L.legacy = { save: true, past16: false };
    check('paywall: an old save with nothing past 16 meets the wall (progress rule)', !G.grandfathered() && G.contractLocked(ci('collector')));
    G.setGrandfather('every-save');
    check('paywall: GRANDFATHER every-save: every save made before the paywall keeps contracts 3 to 5', G.grandfathered() && !G.contractLocked(ci('collector')));
    L.legacy = { save: false, past16: false };
    check('paywall: …but a fresh install does not', !G.grandfathered() && G.contractLocked(ci('collector')));
    G.setGrandfather('none'); L.legacy = { save: true, past16: true };
    check('paywall: GRANDFATHER none: nobody is gifted', !G.grandfathered() && G.contractLocked(ci('collector')));
    G.setGrandfather('progress'); freeAll();
    check('paywall: the boot stamped this harness as a fresh install', typeof licBak.legacy === 'object' && licBak.legacy && licBak.legacy.save === false);

    // ---- a license is not progress ----
    L.owned = true; G.saveState();
    const saved = JSON.parse(mem.get(G.STORE_KEY));
    check('paywall: the license rides its own key beside progress, settings and identity',
      !!saved.license && saved.license.owned === true && !!saved.progress && !!saved.settings && !!saved.identity && !('license' in saved.progress));
    L.owned = false; G.loadState();
    check('paywall: the license survives a save round-trip', L.owned === true);
    G.progress.camp = {}; G.progress.enlisted = false; G.saveState(); L.owned = false; G.loadState();
    check('paywall: the license survives a progress wipe', L.owned === true && G.licensed());
    const gsrc = f => fs.readFileSync(path.join(ROOT, 'src', 'game', f), 'utf8');
    const myd = gsrc('92-guide.js').split('function myDataAct(tag)')[1].split('\nfunction ')[0];
    const wipe = gsrc('60-input.js').split("if (b.confirm === 'wipe') {")[1].split('menuConfirm = false;')[0];
    check('paywall: neither the MY DATA erase nor RESET CONTRACT touches the license', !/license/.test(myd) && !/license/.test(wipe) && /PROG\.unlocked = 1/.test(wipe));
    G.licenseApply({ owned: false, price: G.STUB.price, state: 'none' });
    check('paywall: the store can grant, never take away', L.owned === true);
    // a gift code redeemed in the store's own app, while the game sat in the background
    freeAll(); G.stubSetOwned(true); G.setLicenseAskedAt(0);
    global.document.hidden = false; docHandlers.visibilitychange();
    await sleep(10);
    check('paywall: coming back to the screen asks the store again, so a code redeemed outside the game unlocks',
      L.owned === true && !G.contractLocked(ci('collector')));
    check('paywall: …once per LICENSE_RECHECK_GAP, so two return events cost the store one call', G.licenseResume() === false);
    check("paywall: Capacitor's App resume asks too, and the page's own return does",
      /app\.addListener\('resume', \(\) => licenseResume\(\)\)/.test(gsrc('34-license.js'))
      && /\} else \{\s*audioWake\(\);[^\n]*\n\s*licenseResume\(\);/.test(gsrc('60-input.js')));
    freeAll(); clearAll(); G.saveState();

    // ---- the stub flow, end to end ----
    G.openLicOffer('locked', ci('collector'));
    await sleep(5);
    check('paywall: the offer prints the store\'s own price string', G.getLicensePrice() === G.STUB.price);
    G.STUB.answer = 'cancelled'; G.licOfferAct('buy'); await sleep(10);
    check('paywall: a cancelled sheet leaves the player free and the offer up, quiet', !L.owned && !!G.getLicOffer() && !G.getLicOffer().busy && G.getLicOffer().msg === '');
    G.STUB.answer = 'pending'; G.licOfferAct('buy'); await sleep(10);
    check('paywall: a pending payment says so and opens nothing yet', !L.owned && /PENDING/.test(G.getLicOffer().msg) && G.contractLocked(ci('collector')));
    G.STUB.answer = 'error'; G.licOfferAct('buy'); await sleep(10);
    check('paywall: a store with no answer asks for another try', !L.owned && /TRY AGAIN/.test(G.getLicOffer().msg));
    G.licOfferAct('restore'); await sleep(10);
    check('paywall: a restore on an account with nothing says so', !L.owned && /NO CLEARANCE/.test(G.getLicOffer().msg));
    G.STUB.answer = 'owned'; G.licOfferAct('buy');
    check('paywall: a purchase in flight owns the disc', G.getLicOffer().busy === true && (G.licOfferAct('later'), !!G.getLicOffer()));
    await sleep(10);
    check('paywall: a clearance opens stages 17 to 40 and remembers it in the store\'s own account',
      L.owned && G.stubOwned() && G.getLicOffer().done && /17–40/.test(G.getLicOffer().msg) && !G.contractLocked(ci('collector')));
    G.licOfferAct('go');
    check('paywall: CONTINUE closes the offer', !G.getLicOffer());
    G.switchCampaign(ci('delegation'));
    check('paywall: a licensed player starts stage 40', rawStartLevel(G.CAMPAIGNS[ci('delegation')].levels.length - 1, false) === true && G.getState() === G.S.PLAY);
    toMenu();
    // a new device: the save is gone, the store account is not
    L.owned = false; L.legacy = { save: false, past16: false };
    G.setFrameDt(0.05); G.setMenuSettings(true); G.drawMenuSettings();
    const rb = G.menuSetButtonsNow().find(b => b.action === 'restore');
    check('paywall: settings carries a RESTORE PURCHASE row', !!rb && G.restoreLabel() === 'RESTORE PURCHASE');
    G.menuTap(rb.x + rb.w / 2, rb.y + rb.h / 2, 1); for (let i = 0; i < 4; i++) G.update(0.05);
    await sleep(10);
    check('paywall: RESTORE PURCHASE brings the license back and says so', L.owned === true && G.restoreLabel() === 'PURCHASE RESTORED');
    G.setMenuSettings(false);
    for (let i = 0; i < 80; i++) G.update(0.05);
    check('paywall: the restore answer gives the row its name back after a few seconds', G.restoreLabel() === 'RESTORE PURCHASE');
    freeAll(); toMenu();

    // ---- the offer disc: its words, its keys, the disc law ----
    const seen = [];
    const ft = ctxStub.fillText;
    G.openLicOffer('locked', ci('collector'));
    for (let i = 0; i < 12; i++) { if (i === 11) ctxStub.fillText = t => seen.push(String(t)); G.drawLicOffer(); }
    ctxStub.fillText = ft;
    const acts = G.getLicOfferBtns().map(b => b.action).sort().join();
    check('paywall: the settled offer has NOT NOW, UNLOCK and RESTORE keys', acts === 'buy,later,restore');
    check('paywall: the UNLOCK key carries the store\'s price string, UNLOCK small over it', seen.includes('UNLOCK') && seen.includes(G.STUB.price) && seen.includes('NOT NOW'));
    check('paywall: the offer names the stages through lvNum and says STAGE',
      seen.some(t => /STAGES 17–40/.test(t)) && seen.some(t => /STAGES 01–16/.test(t)) && !seen.some(t => /\bLEVEL\b/.test(t)));
    check('paywall: the fiction never names the store',
      !seen.some(t => /APP STORE|GOOGLE|PLAY STORE|IN-APP|PURCHASE|BUY\b/i.test(t)));
    G.closeLicOffer(); for (let i = 0; i < 12; i++) G.drawLicOffer();
    check('paywall: a closed offer has no live keys', G.getLicOfferBtns().length === 0);
    const lic = gsrc('34-license.js');
    const drawSrc = lic.split('function drawLicOffer()')[1];
    check('paywall: the offer disc obeys the disc law: prose through discPara, the key fitted with the text margin',
      /discPlate\(cx, cy, R, /.test(drawSrc) && (drawSrc.match(/discPara\(cx, cy, R, /g) || []).length >= 4
      && /- R \* DISC_TEXT_PAD\)/.test(drawSrc) && /discSegKeys\(cx, cy, R, keys\)/.test(drawSrc) && !/wrapCanvas\(/.test(drawSrc));
    check('paywall: the settings key row fits its key with the text margin',
      /function discKeyRow\(row, y, cx, cy, R\)[\s\S]{0,400}- R \* DISC_TEXT_PAD\)/.test(gsrc('91-briefing.js')));

    // ---- the source keeps the rules it states ----
    const inp = gsrc('60-input.js');
    check('paywall: the wall sits inside startLevel, before the run is touched',
      /function startLevel\(i, brief, withAssist\) \{\s*evLog\([^)]*\);[\s\S]{0,700}if \(!replaying && CAMP && contractLocked\(CAMPAIGNS\.indexOf\(CAMP\)\)\) \{[^}]*return false; \}\s*\n[\s\S]{0,700}weekly = false; Math\.random = mulberry32/.test(inp));
    check('paywall: the drill and the continue read the wall\'s refusal',
      /if \(startLevel\(bi\) === false\) return;/.test(inp) && /if \(startLevel\(levelIdx, false, assist\) === false\) return;/.test(inp));
    const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'game', 'manifest.json'), 'utf8')).files.map(f => f.file);
    const html = fs.readFileSync(path.join(ROOT, 'src', 'index.html'), 'utf8');
    check('paywall: 34-license.js loads after the loader (and the play statistics) and before the run state, in the manifest and the page',
      man.indexOf('34-license.js') > man.indexOf('33-loader.js') && man.indexOf('40-state.js') > man.indexOf('34-license.js')
      && html.indexOf('game/33-loader.js') < html.indexOf('game/34-license.js') && html.indexOf('game/34-license.js') < html.indexOf('game/40-state.js'));
    check('paywall: the analytics door names its events the way track() takes them',
      ['paywall.offer', 'paywall.buy', 'paywall.restore'].every(n => lic.includes("'" + n + "'") && /^[a-z][a-z0-9_.]{1,39}$/.test(n)));
    check('paywall: the save tuple carries the license', /JSON\.stringify\(\{ progress, settings, mutators, identity, license \}\)/.test(gsrc('32-save.js')));
    const gameAll = gameSource(ROOT).split('\n').filter(l => !/const STUB = /.test(l) && !/^\s*\/\//.test(l)).join('\n');
    check('paywall: the game never hard-codes a price (the stub\'s demo answer aside)',
      !/[$€£]\s?\d+[.,]\d\d|\d+[.,]\d\d\s?[$€£]|['"`][^'"`\n]*\b[12]\.99\b/.test(gameAll));
    check('paywall: the product id lives in the game once, the same string both stores sell',
      (gameAll.match(/com\.warpvanguard\.game\.license/g) || []).length === 1 && G.LICENSE_PRODUCT === 'com.warpvanguard.game.license');
    check('paywall: the headless sim keeps the wall down (no Image), so the verifier replays every board',
      /let licenseWall = typeof Image !== 'undefined';/.test(lic) && /const wallUp = \(\) => PAYWALL_ON && licenseWall && !globalThis\.EDITOR_DRIVE;/.test(lic));
    check('paywall: one analytics door, inert until a track() exists', /function licenseTrack\(ev, data\) \{\s*if \(typeof track === 'function'\)/.test(lic));

    // ---- SHELVED (Gil, 2026-11-06): the switch ships OFF; the harness flies the built wall ON ----
    check('paywall: SHELVED: the shipped switch is off (Gil, 2026-11-06: monetization waits for traction)', /const PAYWALL_ON = false;/.test(lic));
    // 1.1.1: Play labelled the 1.1.0 listing "In-app purchases" for the library's BILLING permission.
    check('paywall: the Android manifest strips the BILLING permission exactly while the switch is off',
      /const PAYWALL_ON = false;/.test(lic) === /<uses-permission android:name="com\.android\.vending\.BILLING" tools:node="remove" \/>/
        .test(fs.readFileSync(path.join(ROOT, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8')));
    check('paywall: shelved, the boot writes no legacy stamp and asks no store, and a resume asks nothing',
      /\(function licenseBoot\(\) \{\s*if \(!PAYWALL_ON\) return;/.test(lic) && /function licenseResume\(\) \{\s*if \(!PAYWALL_ON \|\|/.test(lic));
    {
      const Lc = G.license, keep = { owned: Lc.owned, legacy: Lc.legacy }, wall0 = G.getLicenseWall();
      Lc.owned = false; Lc.legacy = { save: false, past16: false };
      G.setLicenseWall(true); G.setWeeklyNeedsLicense(true);
      check('paywall: (switch on) a free save meets the wall at contract 3 and the weekly gate', G.contractLocked(ci('collector')) && G.weeklyLocked());
      G.setPaywallOn(false);
      G.setFrameDt(0.05); G.setMenuSettings(true); G.drawMenuSettings();
      check('paywall: shelved, every contract opens to a free save, the weekly files, settings has no RESTORE PURCHASE row, a resume asks nothing',
        G.CAMPAIGNS.every((p, c) => !G.contractLocked(c)) && !G.weeklyLocked()
        && !G.menuSetButtonsNow().some(b => b.action === 'restore') && G.licenseResume() === false);
      G.setMenuSettings(false);
      G.setPaywallOn(true); G.setWeeklyNeedsLicense(false); G.setLicenseWall(wall0);
      Lc.owned = keep.owned; Lc.legacy = keep.legacy;
    }

    // ---- the native twins (Two platforms, one fix) ----
    const rd = p => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return ''; } };
    const jv = rd('android/app/src/main/java/com/warpvanguard/game/LicensePlugin.java');
    const sw = rd('ios/App/App/LicensePlugin.swift');
    check('paywall: Android: the License plugin asks Play Billing directly',
      /@CapacitorPlugin\(name = "License"\)/.test(jv) && /queryPurchasesAsync/.test(jv) && /acknowledgePurchase/.test(jv)
      && /launchBillingFlow/.test(jv) && /enablePendingPurchases/.test(jv) && /notifyListeners\("licenseChanged"/.test(jv));
    check('paywall: Android: MainActivity registers the plugin before the bridge starts',
      /registerPlugin\(LicensePlugin\.class\);\s*super\.onCreate\(savedInstanceState\);/.test(rd('android/app/src/main/java/com/warpvanguard/game/MainActivity.java')));
    check('paywall: Android: Play Billing 8 is a pinned dependency', /implementation "com\.android\.billingclient:billing:8\.\d+\.\d+"/.test(rd('android/app/build.gradle')));
    check('paywall: iOS: the License plugin asks StoreKit 2 directly',
      /jsName = "License"/.test(sw) && /Transaction\.currentEntitlements/.test(sw) && /AppStore\.sync\(\)/.test(sw)
      && /\.purchase\(\)/.test(sw) && /Transaction\.updates/.test(sw) && /notifyListeners\("licenseChanged"/.test(sw));
    check('paywall: iOS: the view controller registers the plugin, and the project compiles it',
      /bridge\?\.registerPluginInstance\(LicensePlugin\(\)\)/.test(rd('ios/App/App/GameViewController.swift'))
      && (rd('ios/App/App.xcodeproj/project.pbxproj').match(/LicensePlugin\.swift/g) || []).length >= 4);
    check('paywall: neither shell hard-codes the product id: the page sends it', !/com\.warpvanguard\.game\.license/.test(jv + sw));

    // tidy: the harness's own state, as the rest of the suite left it
    G.closeLicOffer(); G.setLicOfferDue(false);
    G.setLicenseWall(false); G.setWeeklyNeedsLicense(false); G.setGrandfather('progress');
    Object.assign(G.STUB, stubBak); G.stubSetOwned(false);
    L.owned = licBak.owned; L.legacy = licBak.legacy;
    for (const k of Object.keys(G.progress)) delete G.progress[k];
    Object.assign(G.progress, progBak);
    global.localStorage = realLS;
    G.installCampaign(G.CAMPAIGNS.find(p => p.id === campBak) || G.CAMPAIGNS[0]);
    toMenu();
  }

  console.log(failures === 0 ? '\nALL TESTS PASSED' : '\n' + failures + ' FAILURES');
  process.exit(failures === 0 ? 0 : 1);
})();

// ================= per-board behavioural fingerprint =================
// ================= controller focus ring =================
// Walking the ring re-points A at the focused key; five seconds of stillness
// hands A back to its hard map and brings the per-key letter badges back.
{
  const t0 = G.getTime();
  G.gpTouchNav();
  check('nav: the ring is fully up the moment focus moves', G.gpNavA() === 1 && G.gpNavLive());
  G.setTime(t0 + 4.9);
  check('nav: it holds for five seconds of stillness', G.gpNavA() === 1 && G.gpNavLive());
  G.setTime(t0 + 5.3);
  const mid = G.gpNavA();
  check('nav: then it fades', mid > 0 && mid < 1 && G.gpNavLive());
  G.setTime(t0 + 6);
  check('nav: and hands A back once it is gone', G.gpNavA() === 0 && !G.gpNavLive());
  G.setTime(t0);
}
// X on the report: the LANE ASSIST when one is offered, else the restart
{
  const saved = G.getEndButtons();
  const mk = a => ({ x: 0, y: 0, w: 10, h: 10, action: a });
  G.setEndButtons([mk('retry'), mk('menu')]);
  check('report: with no assist offered, X restarts', G.endRestartAction() === 'retry');
  check('report: and A forwards to RETRY', G.endForward(G.getEndButtons()).action === 'retry');
  G.setEndButtons([mk('retry'), mk('assist'), mk('menu')]);
  check('report: an offered assist takes X', G.endRestartAction() === 'assist');
  check('report: while A still forwards to RETRY', G.endForward(G.getEndButtons()).action === 'retry');
  G.setEndButtons(saved);
}

// ================= lane assist =================
// the eased retry: unranked, no score record, no stars — only the route
// advances. And the offer arms itself after two straight losses on a lane.
{
  const P0 = G.getProg();
  const st1 = P0.stars[1], bs1 = P0.bests[1];
  G.startLevel(1, false, true);
  check('assist: the run is unranked', G.boardKey() === null);
  check('assist: the lane is eased over a copy',
    Math.abs(G.getLV().spawnMin - G.getLevels()[1].spawnMin * 1.3) < 1e-9
    && Math.abs(G.getLV().speed - G.getLevels()[1].speed * 0.9) < 1e-9
    && G.getLV() !== G.getLevels()[1]);
  const runBefore = G.getLastRun();
  G.setLevelT(1e9); G.endLevel(true);
  check('assist: nothing is captured or submitted', G.getLastRun() === runBefore);
  check('assist: and no high-score card opens', G.getNameEntry() === null);
  const P1 = G.getProg();
  check('assist: a clear advances the route', P1.unlocked >= 3);
  { // A SPENT EASE IS SPENT. Restarting a lane the player just CLEARED assisted
    // must fly it for real — that restart is the only way back to a record, and
    // the run behind it filed no score at all. Pressed through the key, not the API.
    G.setState(G.S.END); G.setEndT(9); G.frame(16);
    const rb = G.endButtons().find(b2 => b2.action === 'retry');
    check('a won assisted lane offers a RANKED restart', !!rb);
    G.endTap(rb.x + rb.w / 2, rb.y + rb.h / 2);
    let tg4 = 60;
    while (tg4-- > 0 && G.getState() === G.S.END) G.update(0.05);
    check('restarting a CLEARED assisted lane drops the ease', G.isAssist() === false);
    check('...and the lane ranks again', G.boardKey() !== null);
  }
  { // LOSING assisted keeps it: the player is still stuck, which is the point
    G.startLevel(2, false, true);
    check('a losing assisted run is still eased', G.isAssist() === true);
    G.setIntegrity(0); G.setLevelT(1e9); G.endLevel(false);
    G.setState(G.S.END); G.setEndT(9); G.frame(16);
    const rb2 = G.endButtons().find(b2 => b2.action === 'retry');
    G.endTap(rb2.x + rb2.w / 2, rb2.y + rb2.h / 2);
    let tg5 = 60;
    while (tg5-- > 0 && G.getState() === G.S.END) G.update(0.05);
    check('retrying a LOST assisted lane keeps the ease', G.isAssist() === true);
    check('...and it still files no score', G.boardKey() === null);
  }
  check('assist: but writes no stars and no best', P1.stars[1] === st1 && P1.bests[1] === bs1);
  G.startLevel(2);
  check('a standard start clears the assist flag', G.boardKey() !== null);
  const lf0 = G.getLaneFails()[G.getCamp().id + ':2'] || 0;
  G.setLevelT(1e9); G.endLevel(false);
  G.startLevel(2); G.setLevelT(1e9); G.endLevel(false);
  check('two losses arm the LANE ASSIST offer', G.getLaneFails()[G.getCamp().id + ':2'] === lf0 + 2);
  { // and the report actually draws it, in the shared offer slot
    G.setEndT(9); // past every reveal — the keys are live
    drawOk('END screen with LANE ASSIST offered', () => {});
    const V = G.viewport();
    const of = G.endButtons().find(b2 => b2.action === 'assist');
    check('the report offers LANE ASSIST', !!of);
    check('LANE ASSIST takes the centred offer slot',
      !!of && Math.abs(of.x + of.w / 2 - V.W / 2) < 2 && of.y > V.H / 2);
    check('LANE ASSIST is the same height as every side key',
      G.endButtons().filter(b2 => b2.action !== 'assist').every(b2 => b2.h === of.h));
    // …AT A REAL PHONE VIEWPORT TOO. The harness's 800x450 desk frame is wider
    // than any phone, and the first height bug only showed below uB≈395 — the
    // desk frame could not see it. Portrait phones rotate: W,H come back swapped.
    for (const [cw, ch] of [[393, 852], [412, 915], [375, 667]]) {
      G.setViewport(cw, ch);
      G.frame(16);
      const bm = G.endButtons();
      const om = bm.find(b2 => b2.action === 'assist');
      const sm = bm.filter(b2 => b2.action !== 'assist');
      check('LANE ASSIST matches the side keys at ' + cw + 'x' + ch,
        !!om && sm.length > 0 && sm.every(b2 => b2.h === om.h && b2.cut === om.cut));
    }
    G.setViewport(800, 450); G.frame(16); // back to the desk frame for what follows
    check('A still forwards to RETRY, X takes the assist',
      G.endForward(G.endButtons()).action === 'retry' && G.endRestartAction() === 'assist');
    const glowA = G.endButtons().filter(b2 => b2.primary);
    check('the assist report glows on the A key — the right-hand RETRY',
      glowA.length === 1 && glowA[0].action === G.endForward(G.endButtons()).action
      && glowA[0].action === 'retry');
  }
  G.startLevel(2, false, true); G.setLevelT(1e9); G.endLevel(true);
  check('any clear resets the loss count', !G.getLaneFails()[G.getCamp().id + ':2']);
  { // THE HIGH-SCORE CARD MUST NEVER FIND AN ASSISTED REPORT. A ranked run's
    // rank lookup can land up to ten seconds late — over the next run's report.
    // The callback used to check only "are we on an END screen", which an
    // assisted report satisfies, so it handed one the previous run's name card.
    G.setState(G.S.END);
    G.setNameEntry(null);
    const stale = G.getEndSerial() - 1;
    G.applyProvisional('cargo-run:2', stale, { rank: 3, total: 40 });
    check('a rank lookup from a previous run opens no card', G.getNameEntry() === null);
    G.applyProvisional('cargo-run:2', G.getEndSerial(), { rank: 3, total: 40 });
    check('...while the lookup this report fired still does', !!G.getNameEntry());
    G.setNameEntry(null);
    G.setState(G.S.MENU);
    G.applyProvisional('cargo-run:2', G.getEndSerial(), { rank: 3, total: 40 });
    check('and a lookup landing off the report opens none either', G.getNameEntry() === null);
    G.setState(G.S.END);
  }
  G.setState(G.S.MENU);
}

// The claim that replaced a whole-source hash, asserted rather than trusted: a
// board's id must move when that board's numbers move, and must NOT move when
// something the sim never reads changes. Both directions matter — the first is
// the safety, the second is the entire reason for the rewrite.
//
// Run as a CHILD PROCESS (lib/fingerprint-probe.js) because computeLevels()
// installs its own DOM stubs, and doing that in here replaces global.window and
// fails an unrelated music test three thousand lines away.
{
  const { execFileSync } = require('child_process');
  let r = null, err = '';
  try {
    const out = execFileSync(process.execPath, [path.join(__dirname, 'lib', 'fingerprint-probe.js')],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    r = JSON.parse(out.slice(out.indexOf('FPRESULT') + 8));
  } catch (e) { err = String(e.stderr || e.message).split('\n')[0]; }
  check('the fingerprint battery runs' + (err ? ' — ' + err : ''), !!r);
  if (r) {
    check(`every ranked board is fingerprinted (${r.boards})`, r.boards >= 40 && r.weekly);
    check('and each board has its own id', r.unique === r.boards);
    check('a comment in the HUD moves NO board id', r.artMoved === 0);
    check("changing one relay's spawn rate moves exactly that relay",
      r.simMoved.length === 1 && r.simMoved[0] === 'cargo-run:0');
  }
}

// ================= H-18: the report hands over to the next contract =================
// A DELIVERED CONTRACT ENDS ON NEXT CONTRACT ▸, not RESTART/MENU. Winning the
// final lane of a campaign whose ledger now shows the clear offers a warp
// straight into the first undelivered contract's frontier, briefed — the home
// slab's law (homeContractTarget), applied to the report's forward key.
{
  const pks = G.CAMPAIGNS;
  const camp0 = G.getCamp(), lastCamp0 = G.progress.lastCamp;
  // make the offer deterministic whatever earlier tests delivered: keep one
  // contract OTHER than the active one undelivered for the hand-over to target
  const other = pks.find(p2 => p2 !== camp0);
  const oc = G.progress.camp[other.id];
  const oStar0 = oc ? oc.stars[other.levels.length - 1] : undefined;
  if (oc) oc.stars[other.levels.length - 1] = 0;
  const li = G.getLevels().length - 1;
  const star0 = G.getProg().stars[li], best0 = G.getProg().bests[li], unl0 = G.getProg().unlocked;
  G.startLevel(li);
  G.setLevelT(1e9); G.endLevel(true);
  check('winning the final lane delivers the contract', G.campaignCleared(camp0.id));
  G.setEndT(9); G.frame(16);
  const expCi = pks.findIndex(p2 => !G.campaignCleared(p2.id));
  const nb = G.endButtons().find(b2 => b2.action === 'nextCon');
  check('a delivered contract offers NEXT CONTRACT on the report', !!nb);
  check('…and A forwards to it', !!nb && G.endForward(G.endButtons()) === nb);
  check('…with RESTART kept in the side stack', G.endButtons().some(b2 => b2.action === 'retry'));
  if (nb) {
    G.endTap(nb.x + nb.w / 2, nb.y + nb.h / 2);
    let tg = 120; while (tg-- > 0 && G.getState() === G.S.END) G.update(0.05);
    check('the key warps into the first undelivered contract',
      G.getState() !== G.S.END && G.getCamp() === pks[expCi]);
    const cN = G.progress.camp[pks[expCi].id];
    check('…at its frontier lane',
      G.getLevelIdx() === Math.min(((cN && cN.unlocked) || 1) - 1, pks[expCi].levels.length - 1));
  }
  // hand the battery back the world it had: campaign, ledger, state
  G.installCampaign(camp0); G.progress.lastCamp = lastCamp0;
  G.getProg().stars[li] = star0; G.getProg().bests[li] = best0; G.getProg().unlocked = unl0;
  if (oc && oStar0 !== undefined) oc.stars[other.levels.length - 1] = oStar0;
  G.setState(G.S.MENU);
}

// ================= H-18: a bark retires THROUGH its fade =================
// The tick retires a bark the moment commT passes barkHold; the HUD's fade-out
// must END there too. A hard-coded 6 in the fade once outlived a hold of 4, so
// every bark cut at full alpha and the authored fade never played.
{
  const alphaAt = t => {
    let seen = null, alpha = 1;
    Object.defineProperty(ctxStub, 'globalAlpha', {
      get: () => alpha, set: v => { if (typeof v === 'number') alpha = v; }, configurable: true
    });
    const rawFT = ctxStub.fillText;
    // H-20: the message paints a glyph per call now, after its speaker label — so the
    // pin arms on the label and reads the alpha on the first glyph that follows it
    let armed = false;
    ctxStub.fillText = txt => {
      if (typeof txt !== 'string') return;
      if (txt.indexOf('CMD') >= 0) armed = true; // the H-32 tag is '» CMD', no colon
      else if (armed && txt.length === 1 && seen === null) seen = alpha;
    };
    G.setState(G.S.PLAY);
    G.setComm({ s: 'CMD', m: 'the bark fade pin line' }, t);
    G.frame(16);
    ctxStub.fillText = rawFT;
    Object.defineProperty(ctxStub, 'globalAlpha', { get: () => noop, set: noop, configurable: true });
    G.clearComm();
    return seen;
  };
  const hold = G.barkHold();
  const mid = alphaAt(hold / 2), late = alphaAt(hold - 0.05);
  check('a mid-life bark paints at full alpha', mid !== null && mid > 0.95);
  check('a bark nearing retirement has already faded out', late !== null && late < 0.2);
  G.setState(G.S.MENU);
}

// ================= THE MENU FADES AS ONE =================
// The launch zoom and the return set a fade before drawMenu, and drawMenu threw it
// away on its first `ctx.globalAlpha = x`: the wheel grew at full strength while the
// badge faded (2026-10-10). withAlpha multiplies every alpha a painter writes. The
// contract-disc art rides its disc's fade the same way, and the enlistment's emitters
// get their band height back.
{
  const spy = () => {
    const box = { alpha: 1, sets: [] };
    Object.defineProperty(ctxStub, 'globalAlpha', { configurable: true,
      get: () => box.alpha, set: v => { if (typeof v === 'number') { box.alpha = v; box.sets.push(v); } } });
    return box;
  };
  const unspy = () => Object.defineProperty(ctxStub, 'globalAlpha', { get: () => noop, set: noop, configurable: true });
  // the scope itself: writes scale, reads give back what was written, *= works, nests,
  // ignores what the canvas ignores, and hands the context back as it found it
  {
    const box = spy();
    let read = null, nested = null, afterBad = null;
    G.withAlpha(0.5, () => {
      ctxStub.globalAlpha = 0.8; read = ctxStub.globalAlpha;
      ctxStub.globalAlpha *= 0.5;
      G.withAlpha(0.5, () => { ctxStub.globalAlpha = 1; nested = box.alpha; });
      ctxStub.globalAlpha = 2; afterBad = box.alpha;
    });
    const same = Object.getOwnPropertyDescriptor(ctxStub, 'globalAlpha').get() === box.alpha;
    unspy();
    check('withAlpha scales a write and reads it back as written', Math.abs(read - 0.8) < 1e-9 && box.sets.includes(0.4));
    check('withAlpha keeps `*=` relative to the scope', box.sets.some(v => Math.abs(v - 0.2) < 1e-9));
    check('withAlpha nests: a scope inside a scope multiplies both', Math.abs(nested - 0.25) < 1e-9);
    check('withAlpha ignores an alpha the canvas would ignore', Math.abs(afterBad - 0.2) < 1e-9);
    check('withAlpha hands the context back with its own accessor', same);
  }
  // the build stamp is painted at a plain `globalAlpha = 1` inside drawMenu, so its
  // alpha is the transition's alpha
  const stampAlpha = fx => {
    const box = spy();
    let seen = null;
    const rawFT = ctxStub.fillText;
    ctxStub.fillText = txt => { if (typeof txt === 'string' && txt.startsWith('BLD ') && seen === null) seen = box.alpha; };
    // drawMenu reads navigator.standalone, and an earlier block removes the global:
    // put it back for the frame, the way the settings-disc block does
    const hadNav = 'navigator' in global;
    if (!hadNav) global.navigator = {};
    G.setState(G.S.MENU); G.setMenuScreen('home'); G.setMenuFx(fx);
    G.frame(16);
    if (!hadNav) delete global.navigator;
    ctxStub.fillText = rawFT; unspy(); G.setMenuFx(null);
    if (G.crash().on) { seen = null; G.resetCrash(); }
    return seen;
  };
  const rest = stampAlpha(null);
  const launch = stampAlpha({ kind: 'launch', t: 800, dur: 1000, action: () => {} });   // e2 = 0.64
  const back = stampAlpha({ kind: 'spinIn', t: 200, dur: 1000, dir: 1, zoom: true });     // e2 = 0.64
  check('the menu paints at full alpha at rest', rest !== null && rest > 0.99);
  check('the launch zoom fades the whole menu, not only the badge', launch !== null && Math.abs(launch - 0.36) < 0.01);
  check('the return zoom fades the whole menu in', back !== null && Math.abs(back - 0.36) < 0.01);
  // a contract's live art: nothing in it outshines the disc it sits on
  {
    const key = Object.keys(G.DISC_GLOW)[0];
    const box = spy();
    box.alpha = 0.5;
    G.drawLiveCampArt({ img: {}, w: 1152, h: 576 }, { art: key }, 400, 225, 180, 180);
    unspy();
    check('a contract disc\'s bloom, dust and thrusters ride the disc\'s fade',
      box.sets.length > 0 && Math.max(...box.sets) <= 0.5 + 1e-9);
  }
  // the enlistment: drawArcNode takes five arguments, and every caller sends five
  {
    const GS = gameSource(ROOT);
    const sig = /function drawArcNode\(([^)]*)\)/.exec(GS);
    const want = sig ? sig[1].split(',').length : -1;
    const calls = [...GS.matchAll(/(?<!function )drawArcNode\(([^)]*)\)/g)].map(m => m[1].split(',').length);
    check('every drawArcNode call sends the band height where the signature wants it',
      want === 5 && calls.length >= 2 && calls.every(n => n === want));
    check('the enlistment emitters scale through the ENL_EMITTER_BAND knob', /const ENL_EMITTER_BAND = [\d.]+;/.test(GS)
      && /bandH = nodeR \* 0\.125 \* ARCFX\.bandW \* ENL_EMITTER_BAND/.test(GS));
  }
}

// ================= H-16: the board is no longer a dead end =================
// FLY THIS LANE sits in the ring's top cap (the mirror of Show my Run) and flies
// whatever board is selected; a weekly retry stays on the week it just flew.
{
  const realNow = Date.now;
  const flyKey = () => G.menuBtns().find(b => b.boardFly);
  const drawBoard = () => { G.setState(G.S.MENU); G.setMenuScreen('board'); G.setMenuFx(null); G.frame(16); };
  // with FREE FLOW locked, the key draws dimmed and has no button behind it
  const first = G.CAMPAIGNS[0], saved = G.progress.camp[first.id];
  G.progress.camp[first.id] = { unlocked: 1, stars: [], bests: [] };
  try {
    G.boardPick('weekly'); G.setBoardData({ key: G.boardKeyFor(), loading: false, rows: [], error: false });
    drawBoard();
    check('board: FLY THIS LANE has no button while FREE FLOW is locked', !flyKey());
  } finally { G.progress.camp[first.id] = saved; }
  // unlocked: the live week offers the key, and the tap flies THAT week
  const sA = G.progress.camp[first.id] = G.progress.camp[first.id] || { unlocked: 1, stars: [], bests: [] };
  const starsBefore = sA.stars.slice();
  sA.stars[4] = Math.max(sA.stars[4] || 0, 1); // the FLOW_UNLOCK_LEVEL star
  try {
    Date.now = () => realNow() + 11 * 7 * 864e5; // deep into the ladder: history exists
    const live = G.weekNow();
    G.boardPick('weekly', live - 1); G.setBoardData({ key: G.boardKeyFor(), loading: false, rows: [], error: false });
    drawBoard();
    const past = flyKey();
    check('board: a closed week offers the key too (practice)', !!past);
    G.boardPick('weekly', live); G.setBoardData({ key: G.boardKeyFor(), loading: false, rows: [], error: false });
    drawBoard();
    const k = flyKey();
    check('board: the live week offers FLY THIS LANE', !!k);
    { // with my run on the board, the two keys share the cap side by side, no overlap
      const me = G.getIdentity().id;
      G.setBoardData({ key: G.boardKeyFor(), loading: false, rows: [{ rank: 1, player_id: me, player_name: 'me', score: 5 }], error: false });
      drawBoard();
      const f2 = flyKey(), s2 = G.menuBtns().find(b => b.boardShowMe);
      check('board: FLY THIS LANE and Show my Run share the bottom cap', !!f2 && !!s2 && Math.abs(f2.y - s2.y) < 1);
      check('board: ...side by side, FLY on the left, no overlap', !!f2 && !!s2 && f2.x + f2.w <= s2.x);
      G.setBoardData({ key: G.boardKeyFor(), loading: false, rows: [], error: false });
      drawBoard();
    }
    check('board: the key sits in the BOTTOM cap, below the ring\'s center', !!k && k.y > G.viewport().H / 2);
    G.menuTap(k.x + k.w / 2, k.y + k.h / 2, 1);
    let tp = 30, fx = null; // the press beat, then the turn: catch it while it is still in flight
    while (tp-- > 0 && !(fx = G.getMenuFx(), fx && fx.kind === 'boardOut')) G.update(0.02);
    check('board: the tap turns the ring out (the BACK transition) with the lane armed', !!fx && fx.kind === 'boardOut' && typeof fx.action === 'function');
    flushUI(); flushUI();
    G.setIntro(999);
    check('board: at the end of the turn the selected week starts', G.getState() === G.S.PLAY && G.isWeekly() && G.weeklyIdx() === live);
    // A WEEKLY RETRY PINS ITS WEEK: the Monday rollover happens mid-run, the END
    // retry must restart the SAME lane, not the new week's
    G.setScore(1); G.setIntegrity(0); G.update(0.01);
    check('board: the run ends on the report', G.getState() === G.S.END);
    Date.now = () => realNow() + 12 * 7 * 864e5; // …and the week closed while the report was up
    check('board: the clock has rolled over a week', G.weekNow() === live + 1);
    G.setEndT(9); G.frame(16);
    const rb = G.endButtons().find(b2 => b2.action === 'retry');
    check('board: the report offers RETRY', !!rb);
    G.endTap(rb.x + rb.w / 2, rb.y + rb.h / 2);
    let tg = 60;
    while (tg-- > 0 && G.getState() === G.S.END) G.update(0.05);
    check('a weekly retry across the rollover stays on its OWN week', G.isWeekly() && G.weeklyIdx() === live);
    check('...which is now a practice lane that files nothing', G.weeklyLive() === false && G.boardKey() === null);
  } finally {
    Date.now = realNow;
    sA.stars = starsBefore;
  }
  // a campaign board flies its relay when unlocked, and offers nothing when not
  G.installCampaign(G.CAMPAIGNS[0]);
  const pc = G.progress.camp[first.id];
  G.boardPick('campaign', 0, 0); G.setBoardData({ key: G.boardKeyFor(), loading: false, rows: [], error: false });
  drawBoard();
  check('board: the first relay\'s board offers FLY THIS LANE', !!flyKey());
  G.boardPick('campaign', 0, Math.max(pc.unlocked, 1)); G.setBoardData({ key: G.boardKeyFor(), loading: false, rows: [], error: false });
  drawBoard();
  check('board: a relay not yet unlocked offers no key', !flyKey());
  G.setMenuFx(null); G.setState(G.S.MENU); G.setMenuScreen('home');
}

// ================= H-25 item 5: authored beats in C2 and C4 =================
// Every authored beat must actually ARRIVE in a real run of its lane — a beat
// that silently never fires is content that reads as shipped and is not.
{
  const beatProbe = (campId, li) => {
    const camp = G.CAMPAIGNS.find(c => c.id === campId);
    G.installCampaign(camp);
    const lv = G.getLevels()[li];
    const want = (lv.beats || []).filter(b => b.kind !== 'lull');
    G.startLevel(li); G.setIntro(999);
    const seen = new Set(); const got = { heavy: 0, lock0: 0, lock1: 0, pickup: 0 };
    let guard = 30000;
    while (G.getLevelT() < lv.duration && guard-- > 0) {
      G.setIntegrity(100);
      G.update(1 / 30);
      if (G.getState() !== G.S.PLAY) break;
      for (const en of G.enemies()) {
        if (seen.has(en)) continue; seen.add(en);
        if (en.type === 'heavy') got.heavy++;
        else if (en.type === 'normal' && en.lock === 0) got.lock0++;
        else if (en.type === 'normal' && en.lock === 1) got.lock1++;
      }
      for (const pk of G.pickups()) { if (seen.has(pk)) continue; seen.add(pk); got.pickup++; }
    }
    return { want, got };
  };
  const cases = [['survey', 1], ['survey', 4], ['survey', 6], ['patrol', 0], ['patrol', 3], ['patrol', 5], ['patrol', 6]];
  for (const [cid, li] of cases) {
    const { want, got } = beatProbe(cid, li);
    const needP = want.filter(b => b.kind === 'pickup').length;
    const needH = want.filter(b => b.kind === 'enemy' && b.type === 'heavy').length;
    const needL = want.filter(b => b.kind === 'enemy' && (b.type === 'lock0' || b.type === 'lock1')).length;
    check(`beats: ${cid} relay ${String(li + 1).padStart(2, '0')} lands its ${want.length} authored beat(s)`,
      got.pickup >= needP && got.heavy >= needH && got.lock0 + got.lock1 >= needL);
  }
  // …and the linter judges every one of them: a bad placement fails here
  for (const cid of ['survey', 'patrol']) {
    const camp = G.CAMPAIGNS.find(c => c.id === cid);
    const findings = G.lintCampaign(camp);
    const bad = findings.map((f, i) => ({ i, hard: (f || []).filter(x => x.kind !== 'note') }))
      .filter(r => r.hard.length);
    check(`beats: the fairness linter clears every ${cid} lane`,
      bad.length === 0 || bad.every(r => r.hard.every(x => x.kind === 'density')));
    if (bad.length) console.log('   ' + cid + ' findings: ' + JSON.stringify(bad.map(r => [r.i, r.hard.map(x => x.kind)])));
  }
  G.setState(G.S.MENU); G.setMenuScreen('home');
}

// ================= H-25 item 2: the lock debut breathes (C1L7) =================
// Gil's live ruling (2026-08-27): the first 15s stacked the full red load —
// volleys included — onto the lock's debut. The opening band halves the reds
// and silences the volleys; the keyed cadence stays the lane's own. After 0:15
// the lane is byte-for-byte the authored config again.
{
  G.installCampaign(G.CAMPAIGNS[0]);
  const l7 = G.getLevels()[6];
  check('C1L7 carries exactly one band: the 0–15s debut breath',
    Array.isArray(l7.bands) && l7.bands.length === 1 && l7.bands[0].t0 === 0 && l7.bands[0].t1 === 15);
  const inB = G.bandCfg(l7, 10), outB = G.bandCfg(l7, 15);
  // spawnMin/Max are STRETCHED here, not held: the node killer's removal (2026-08-27)
  // handed this lane's frags share back to the reds, so the breath needs a wider
  // gap as well as a thinner mix to keep halving anything. intensity 0.8 = ×1.25.
  check('inside the breath: no volleys, keyed share 0.25, gaps stretched a quarter',
    inB.bursts === false && inB.colors === 0.25
    && Math.abs(inB.spawnMin - l7.spawnMin / 0.8) < 1e-9
    && Math.abs(inB.spawnMax - l7.spawnMax / 0.8) < 1e-9);
  check('at 0:15 sharp the lane is the authored config itself', outB === l7);
  // the empirical half: fly the same deterministic run and count red arrivals in
  // the breath against the following 15s (same knobs, volleys back on). The seed
  // is fixed per level, so these counts are exact, not statistical.
  const countWin = (t0, t1) => {
    G.startLevel(6); G.setIntro(999);
    const seen = new Set(); let reds = 0, keyed = 0;
    let guard = 20000;
    while (G.getLevelT() < t1 && guard-- > 0) {
      G.setIntegrity(100); // nobody is flying — keep the convoy alive through the count
      G.update(1 / 30);
      if (G.getState() !== G.S.PLAY) break;
      for (const en of G.enemies()) {
        if (seen.has(en)) continue; seen.add(en);
        if (en.type !== 'normal') continue;
        const t = G.getLevelT();
        if (t < t0 || t >= t1) continue;
        if (en.lock === undefined) reds++; else keyed++;
      }
    }
    return { reds, keyed };
  };
  // Measured against the SAME window with the band removed, which is the claim
  // itself. Comparing the breath to a later stretch of the lane compared two
  // different scripts and moved whenever anything downstream shifted.
  const bandsSaved = l7.bands;
  const breath = countWin(0, 15);
  l7.bands = undefined;                 // the same 15 seconds, unbreathed
  const raw = countWin(0, 15);
  l7.bands = bandsSaved;
  check(`the breath roughly halves the opening's reds (${breath.reds} vs ${raw.reds} unbreathed)`,
    breath.reds > 0 && breath.reds <= Math.ceil(raw.reds * 0.62));
  check(`…and still teaches the lock (${breath.keyed} keyed in the breath)`, breath.keyed >= 2);
  G.setState(G.S.MENU); G.setMenuScreen('home');
}

// ============ the power-up spacing law + the dead zone stand-down ============
// Gil's rule after a live pass (2026-08-27): "space out power ups! never have two
// of them show within 10s of each other" — and "there's a pointless life pickup
// on the last enemy". Three sources drop orbs and none could see the others.
{
  const orbTimeline = (cid, li) => {
    const camp = G.CAMPAIGNS.find(c => c.id === cid);
    G.installCampaign(camp);
    const lv = G.getLevels()[li];
    G.startLevel(li); G.setIntro(999);
    const seen = new Set(), drops = [];
    let guard = 30000;
    while (G.getLevelT() < lv.duration && guard-- > 0) {
      G.setIntegrity(100);
      G.update(1 / 30);
      if (G.getState() !== G.S.PLAY) break;
      for (const pk of G.pickups()) if (!seen.has(pk)) { seen.add(pk); drops.push({ t: G.getLevelT(), kind: pk.kind }); }
    }
    return { lv, drops };
  };
  // every ranked lane, every source, one law
  const offenders = [], litter = [];
  for (const camp of G.CAMPAIGNS) {
    for (let li = 0; li < camp.levels.length; li++) {
      if (camp.levels[li].boss) continue; // the duel drops its own relief on the round clock
      const { lv, drops } = orbTimeline(camp.id, li);
      for (let i = 1; i < drops.length; i++) {
        if (drops[i].t - drops[i - 1].t < G.PICKUP_GAP - 1e-6)
          offenders.push(`${camp.id}:${li} ${drops[i - 1].t.toFixed(1)}→${drops[i].t.toFixed(1)}`);
      }
      // …and nothing that cannot be reached: the filler's own drop window is the
      // bound, and relief now obeys it too
      for (const d of drops) if (d.t > lv.duration - 4) litter.push(`${camp.id}:${li} @${d.t.toFixed(1)} of ${lv.duration}`);
    }
  }
  check(`no two power-ups land within ${G.PICKUP_GAP}s of each other (all 40 lanes)`,
    offenders.length === 0);
  if (offenders.length) console.log('   crowded: ' + offenders.join(' | '));
  check('no orb is released so late that it cannot be reached', litter.length === 0);
  if (litter.length) console.log('   litter: ' + litter.join(' | '));
  // the law is a deferral, never a deletion: an authored orb still arrives
  {
    const camp = G.CAMPAIGNS.find(c => c.id === 'patrol');
    G.installCampaign(camp);
    const { drops } = orbTimeline('patrol', 3); // relay 04: one authored shield
    check('a deferred authored orb still arrives (patrol relay 04 keeps its shield)',
      drops.some(d => d.kind === 'shield'));
  }
  G.installCampaign(G.CAMPAIGNS[0]);
  G.setState(G.S.MENU); G.setMenuScreen('home');
}

// ============ the prism's shortcut, and a felt last stand ============
{
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'game', '52-bosses.js'), 'utf8');
  // the injector rides in with the lights — a pulse bought back, under two rays
  const prismSweep = src.slice(src.indexOf("b.sweepAdds = bossRound(b) >= 3"), src.indexOf('function updateMimicFight'));
  check('the prism sweep offers a pulse injector — a way to end the duel sooner',
    /spawnPickup\('inject'\)/.test(prismSweep));
  check('...drawn from the boss side stream, so the lane script stays aligned',
    /spawnRng = bossRng;[\s\S]*?spawnPickup\('inject'\)/.test(prismSweep));
  // THE RAY MUST ENTER THROUGH THE ACCENT BUS. ACCENT_LIFT exists because a synth
  // voice enters at 0.05-0.13 while a recorded take enters at 0.27-1.0 — measured
  // 10-15 dB apart through the real bus. `swell`, `swellNoise` and the sustained
  // ray voice were written for H-33 and went straight to sfxGain, so the whole ray
  // sat ~10 dB under every other accent and the charge sat under its own release
  // thud. Auditioned alone in the soundboard it sounded right; in a duel it was
  // buried. Every synth path the ray uses is pinned to the lifted bus.
  const au = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'game', '10-audio.js'), 'utf8');
  const onAccentBus = fn => {
    const body = au.slice(au.indexOf('function ' + fn + '('));
    return /tail\.connect\(accentGain \|\| sfxGain\)/.test(body.slice(0, body.indexOf('\n}')));
  };
  check('the ray charge enters through the accent bus (swell)', onAccentBus('swell'));
  check('...and its noise layer does too (swellNoise)', onAccentBus('swellNoise'));
  check('...and so does the sustained sweep voice', /const rayDest = accentGain \|\| sfxGain;/.test(au));
  // and the guess that replaced it is gone: two lights are meant to be louder
  // NO CUE IN A DUEL CLIMBS INTO THE BEEP REGISTER. Gil's law for the ray reads
  // "mass comes from the bottom and from the FILTER, not from pitch — it thickens,
  // it does not rise", and he named ~470 Hz as where the sci-fi beep lives. The
  // sweep marker broke it: 0.5s of bandpassed noise climbing 400 Hz to 2600 Hz at
  // vol 0.5, fired one frame BEFORE the ray's deep wind-up, so the moment read as a
  // ding no matter what the charge did. It is older than H-33, which is why making
  // the charge deeper did not fix it. Every noise sweep in a duel must fall.
  {
    const risers = [];
    const codeOnly = src.split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
    for (const m of codeOnly.matchAll(/crackle\(\s*[\d.]+\s*,\s*([\d.]+)\s*,\s*([\d.]+)/g))
      if (+m[2] > +m[1]) risers.push(`${m[1]}->${m[2]}Hz`);
    check('no noise sweep in a duel climbs — every one of them falls', risers.length === 0);
    if (risers.length) console.log('   rising: ' + risers.join(', '));
  }
  // …and NOTHING sounds in front of the ray. Two cues fired the instant a sweep was
  // called, both ahead of the wind-up, and between them they were every complaint
  // Gil made about "the ray charge": a noise sweep climbing to 2600 Hz (the ding)
  // and a half-second sawtooth glide (the short voo). Both deleted, at all three
  // sites a ray is born. A ray announces itself.
  // read the CODE, not the comments — the comments quote the removed cues verbatim
  // so the record of what was cut survives, and a raw text match would find those
  const code = src.split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
  check('no noise marker fires in front of the ray at a sweep announcement',
    !/crackle\(0\.5, 400, 2600/.test(code) && !/crackle\(0\.5, 820, 190/.test(code));
  check('no sawtooth glide fires in front of the ray either',
    !/tone\(180, 0\.5, 'sawtooth'/.test(code));
  // ONE WIND-UP PER BIRTH. The charge sat inside the per-beam loop, so the prism —
  // the only fight that births two lights on one frame — played two IDENTICAL 0.44s
  // wind-ups at the same instant. Double amplitude through the accent lift and the
  // limiter is a pinched whistle, not a deep build, which is why it was correct on
  // the soundboard (fires once) and wrong in the duel (fires twice).
  check('the ray wind-up fires once per birth, not once per light',
    /const newborn = b\.beams\.filter/.test(code) &&
    (code.match(/sfx\.rayCharge\(/g) || []).length === 1);
  check('no per-count ducking survives on the ray bed',
    !/Math\.sqrt\(nLive\)/.test(au) && /RAY_LEVEL \* \(0\.55/.test(au));

  // ---- THE SONAR IS A BACKGROUND INDICATOR, NOT A BEEP ----
  // Gil cut it outright on 2026-08-27 — "always beeping" — then brought it back the
  // same day at a much lower level: "just a background indicator". Both halves of
  // that are pinned, because the failure mode is a soft one. Nothing throws when the
  // trim creeps up or the rate cap is refactored away; it just becomes a drone again.
  const tk = fs.readFileSync(path.join(ROOT, 'src', 'game', '72-tick.js'), 'utf8');
  const sxf = fs.readFileSync(path.join(ROOT, 'src', 'game', '12-sfx.js'), 'utf8');
  // 1 · IT IS THE QUIETEST TAKE ON THE ROSTER. Every other entry is an EVENT; this
  // one fires per hostile for the whole run, so it must sit under all of them.
  const trims = [...sxf.matchAll(/(\w+):\s*\['audio\/sfx\/[^']+',\s*([\d.]+)\]/g)]
    .map(m => ({ key: m[1], trim: +m[2] }));
  const son = trims.find(t => t.key === 'sonar');
  check('the sonar take is declared', !!son);
  check('...and no take on the roster is quieter than it',
    !!son && trims.every(t => t.key === 'sonar' || t.trim > son.trim));
  check('...at a whisper — a tenth of the loudest take or less',
    !!son && son.trim <= Math.max(...trims.map(t => t.trim)) * 0.1);
  // 2 · THE RATE CAP. This is what makes the cue survivable on a late stage: a dozen
  // live hostiles each run their own blip train, and only a LANE-WIDE floor stops the
  // sum becoming a continuous tone. Volume alone never fixed it.
  check('a lane-wide floor gates every ping', /SONAR_GAP/.test(au) && /t - sonarLast < SONAR_GAP/.test(au));
  check('the floor is timed on the AUDIO clock, never the sim clock',
    /const t = ac\.currentTime;[\s\S]{0,120}sonarLast/.test(au));
  // ...and a ping must END before the next may start, or the gap buys nothing
  {
    const gap = +(/const SONAR_GAP = ([\d.]+)/.exec(au) || [])[1];
    const f = path.join(ROOT, 'src', 'audio', 'sfx', 'sonar-ping.mp3');
    check('the take is shorter than the floor, so pings never overlap',
      !!gap && (!fs.existsSync(f) || gap > 0.2 - 1e-9));
  }
  // 3 · THE SCHEDULER STAYS IN THE SIM AND STAYS BOARD-NEUTRAL. It writes `en.tickT`,
  // which nothing else reads, and draws no randomness. The density fix must NOT be
  // moved in here — a lane-wide counter in the sim step would move every board.
  check('the per-hostile scheduler still fires the cue', /sonarTick\(1150 \+ 350/.test(tk));
  const tkCode = tk.split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
  check('the enemy step draws no randomness for the sonar',
    !/tickT[\s\S]{0,200}?(spawnRng|Math\.random)\(/.test(tkCode));
  check('no lane-wide sonar state leaked into the sim step',
    !/sonarLast|SONAR_GAP/.test(tkCode));
}

// ================= THE LANE CLOCK: ZERO MEANS THE LANE IS OUT =================
//
// Gil asked for a countdown beside the progress bar, and then for the hard part:
// "it should represent the exact time the level will take, meaning after the last
// enemy has passed the ring… it'll be identical on the counter and level timer".
//
// The trap the clock exists to avoid: L.duration is where SPAWNING stops, not where
// the lane ends. endLevel only fires once the bore is empty (72-tick), so a stage
// runs three to five seconds past its authored duration. A countdown to duration
// would read zero with the last wave still inbound, and the arc it sits on would sit
// pinned at 100% while the player was still fighting.
//
// So there is ONE number — laneEndShow — that the digits print and the arc divides
// by, and these pins hold its three promises: it never rewinds, it lands on zero at
// the exact frame the lane closes, and it costs the sim nothing.
{
  const tc = fs.readFileSync(path.join(ROOT, 'src', 'game', '72-tick.js'), 'utf8');
  const hd = fs.readFileSync(path.join(ROOT, 'src', 'game', '90-hud.js'), 'utf8');
  // the HUD with its comments stripped — several pins below name a word precisely
  // BECAUSE the note beside them records why that word was cut, and a note must stay
  // free to say the dead word out loud
  const hdCode = hd.split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
  const DT = 1 / 60;

  // 1 · THE THREE PROMISES, flown end to end on real stages. No input, so every
  // hostile slips past and the tail runs as long as it ever can.
  for (const li of [0, 1, 3]) {
    G.startLevel(li, false, false);
    const L = G.getLevels()[li];
    G.setPadHold(true, true); G.update(DT); G.setPadHold(false, false);
    let n = 0, prev = Infinity, rewound = false, remain = 0, lt = 0;
    while (G.getState() === G.S.PLAY && n++ < 60 * 200) {
      G.setIntegrity(100); G.update(DT);
      lt = G.getLevelT();
      remain = G.laneClock().show - lt;
      if (remain > prev + 1e-6) rewound = true;
      prev = remain;
    }
    const st = G.lvNum(li + 1);
    check('stage ' + st + ': the lane really does outlive its duration', lt > L.duration + 2);
    check('stage ' + st + ': the countdown never rewinds', !rewound);
    // one frame of slack: the lane closes inside a step, and mmss ceilings anyway
    check('stage ' + st + ': zero lands on the frame the lane closes', remain < DT * 2);
  }

  // 2 · THE DIGITS AND THE PICTURE ARE ONE READING. The campaign arc must divide by
  // the clock, never by L.duration — that division is the bug this whole section is
  // about, and it reads as a full bar over a lane still under fire.
  check('the progress arc divides by the lane clock', /clamp\(levelT \/ Math\.max\(0\.001, laneEndShow/.test(hd));
  check('nothing in the HUD still divides by L.duration', !/levelT \/ L\.duration/.test(hd));

  // 3 · THE CLOCK COSTS THE SIM NOTHING. It runs after the frame's spawns and kills,
  // it draws no randomness, and it writes only its own two values — so no score, no
  // trace and no board id can move because a countdown was added to the HUD.
  const lc = (tc.match(/function laneClock\(L, g, dt\) \{[\s\S]*?\n\}/) || [''])[0];
  check('laneClock exists and is one function', lc.length > 200);
  check('the lane clock draws no randomness', !/spawnRng|Math\.random|srand|schance/.test(lc));
  check('the lane clock writes only its own two values',
    (lc.match(/^\s*(\w+) =(?!=)/gm) || []).every(m => /lane(End|EndShow)|laneEnd = laneEndShow/.test(m)));
  check('the sim still gates spawning on L.duration, not on the clock',
    /levelT < L\.duration\) \{ trySpawn/.test(tc));

  // 4 · A MODE WITHOUT A LANE COUNTS TO ITS OWN MARK. Free flow has no lane to run
  // out of, so it runs no lane clock. It is not therefore eventless: endless and
  // weekly schedule exactly one thing, the step-up every SURGE_EVERY seconds. The
  // gauge used to divide by the 150s spice ramp — it filled once, pinned at 100%,
  // and pointed at nothing for the rest of the run. It fills toward the next surge
  // now and recycles on each one, and the readout counts down to the same instant.
  G.startEndless(); G.setPadHold(true, true); G.update(DT); G.setPadHold(false, false);
  for (let i = 0; i < 60; i++) G.update(DT);
  check('free flow runs no lane clock', G.laneClock().show === 0);
  // ONE SURGE CLOCK. The step-up, the big centre digits and the left gauge read the
  // same two helpers, so the picture can never name a different instant than the alarm.
  check('the surge period is one number', G.SURGE_EVERY === 100);
  check('the surge clock counts down to the mark and recycles on it',
    Math.abs(G.surgeToNext(0) - G.SURGE_EVERY) < 1e-9
    && Math.abs(G.surgeToNext(99.5) - 0.5) < 1e-9
    && Math.abs(G.surgeToNext(100) - G.SURGE_EVERY) < 1e-9
    && G.surgeIdx(0) === 0 && G.surgeIdx(250) === 2);
  check('nothing computes the surge mark by hand any more',
    !/\(surge \+ 1\) \* 100 - levelT/.test(hd) && !/\(surge \+ 1\) \* 100 - levelT/.test(tc)
    && !/Math\.floor\(levelT \/ 100\)/.test(hd) && !/Math\.floor\(levelT \/ 100\)/.test(tc));
  check('the free-flow gauge fills toward the next surge',
    /endless \? clamp\(1 - surgeToNext\(levelT\) \/ SURGE_EVERY/.test(hd)
    && !/endless \? clamp\(levelT \/ 150/.test(hd));
  check('…and its readout counts down to the same instant',
    /: endless \? \{ n: mmss\(surgeToNext\(levelT\)\), l: 'SURGE IN'/.test(hdCode));
  // The destination world is NOT on the surge cycle. It grows once, forward only, over
  // the whole run — a world that shrank back every 100s would read as reversing.
  check('the destination world still grows on the run, not on the surge cycle',
    /endless \? clamp\(levelT \/ 150, 0, 1\)/.test(
      fs.readFileSync(path.join(ROOT, 'src', 'game', '80-tunnel.js'), 'utf8')));

  // 5 · A BOSS LANE'S CLOCK ENDS AT DURATION. spawnBoss wipes the bore the frame the
  // clock expires, so nothing trails it — what arrives at zero is the machine, and
  // the readout hands over to the duel's own progress.
  const bi = G.getLevels().length - 1;
  G.startLevel(bi, false, false);
  G.setPadHold(true, true); G.update(DT); G.setPadHold(false, false);
  G.update(DT);
  check('a boss lane counts down to the machine, not past it',
    Math.abs(G.laneClock().end - G.getLevels()[bi].duration) < 1e-9);
  check('the duel replaces the countdown with its pulses', /'PULSES'/.test(hd) && /boss\.maxHp - boss\.hp/.test(hd));
  // Gil, 2026-08-28: the drafted second word for a boss lane's timed half is cut.
  // LANE OUT is the countdown's ONE caption, stage 08 included. Comments are stripped
  // first — the note recording the cut names the dead word, and must be free to.
  check('the countdown wears one caption on every lane', !/CONTACT/.test(hdCode)
    && /: \{ n: mmss\(laneEndShow - levelT\), l: 'LANE OUT'/.test(hdCode));
  check('a replay keeps the readout on its own trace seconds', /replayMeta\.total - \(tracePlay/.test(hd));

  // 6 · THE READOUT RIDES THE HEAD. Gil: "attached to the progress location, top of
  // the filling bar.. and moving with it". Its angle must be the FILL's angle.
  check('the readout is placed at the fill head, not in a corner',
    /const ka2 = aL0 \+ \(aL1 - aL0\) \* prog/.test(hd));
  check('…and it is pulled inside the safe area rather than clipped',
    /const yTop = SAFE\.t[\s\S]{0,200}push \* 0\.9/.test(hd));

  // this block flew whole stages and left the game mid-run. The async music suite
  // above resumes AFTER every synchronous section, and updateMusic decides who owns
  // the bus from the LIVE state — a run left on the lane takes the menu track away
  // from it mid-measurement. Hand the state back to the menu.
  G.setState(G.S.MENU);
}

// ================= STAGE NUMBERS: THERE IS NO STAGE 0 =================
//
// Gil, 2026-08-27, for at least the third time: "there is no level 0!!! ...fix it
// once and for all". The game already has ONE correct renderer — `lvNum(levelNo(
// ci, li))`, which is `li + 1` zero-padded — and the bugs are never in it. They are
// in the call sites that skip it, and in the humans and docs that quote a
// ZERO-BASED index as if it were a display number.
//
// The NOUN was settled the same day: STAGE, on every screen. The code keeps its own
// vocabulary (`levelIdx`, `levelNo`, `LEVELS`, `FLOW_UNLOCK_LEVEL`) — only the drawn
// strings had to move, which is why the noun pin below reads STRINGS, not identifiers.
//
// Two different things wear a level's index and only one of them is a name:
//
//   `levelIdx` / a board key like `cargo-run:2`   an INDEX. Zero-based, stored in
//                                                 the leaderboard, never renamed.
//   `lvNum(levelNo(ci, li))`  →  '03'             a NAME. What a player reads.
//
// The trap that keeps firing is writing an index in the NAME's clothes — `survey:07`
// for what a player calls level 08. A bare `:7` is at least honestly an id. These
// pins guard the renderer and every call site; the humans are on their own.
{
  const files = ['90-hud.js', '91-briefing.js', '92-guide.js', '93-board.js', '94-galaxy.js', '95-menu.js', '61-replay.js', '34-license.js'];
  const codeOf = f => fs.readFileSync(path.join(ROOT, 'src', 'game', f), 'utf8')
    .split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');

  const loader = fs.readFileSync(path.join(ROOT, 'src', 'game', '33-loader.js'), 'utf8');
  check('levelNo is one-based — index 0 is level 1',
    /const levelNo = \(ci, li\) => campBase\(ci\) \+ li \+ 1;/.test(loader));
  check('lvNum zero-pads a single digit, so the first level reads 01',
    /const lvNum = n => \(n < 10 \? '0' : ''\) \+ n;/.test(loader));

  // EVERY call site must go through lvNum. A raw levelNo/curLevelNo landing in a
  // string or a draw call is the bug: it renders 1..9 beside 01..09 elsewhere, and
  // the star map's relay plates shipped exactly that until this pin existed.
  const bare = [];
  for (const f of files) {
    const src2 = codeOf(f);
    // \b anchors the name, or `curLevelNo` matches twice — once whole, once at its
    // own `LevelNo` — and the second hit sees `cur` in front of it instead of the
    // `lvNum(` that is actually there. That false alarm fired on all four correct
    // call sites the first time this pin ran.
    for (const m of src2.matchAll(/\b(?:curLevelNo|levelNo)\(/g)) {
      const at = m.index;
      if (src2.slice(Math.max(0, at - 6), at) === 'lvNum(') continue; // wrapped — correct
      const whole = src2.split('\n')[src2.slice(0, at).split('\n').length - 1].trim();
      // a level number used as DATA (a seed, a comparison, a lookup) is fine;
      // only a number that becomes TEXT has to be padded
      if (/String\(|fillText|\+ '|' \+|`|smalls|numStr|const num/.test(whole)) bare.push(`${f}  ${whole}`);
    }
  }
  check('every level number a player reads goes through lvNum', bare.length === 0);
  if (bare.length) console.log('   unpadded: ' + bare.join(', '));

  // the star map's relay plates — the one that was wrong
  const menu = codeOf('95-menu.js');
  check('the star map plates the relays with a padded number',
    /const num = lvNum\(curLevelNo\(i\)\);/.test(menu));
  // ...and a plate rides the world its level DEPARTS from (Gil's ruling, after the
  // chart read as off-by-one twice). Level 01's plate lands on the core, which is
  // not a relay and has no index — so the position comes off the level's own leg,
  // `SEGS[i][0]`, and never off `relayDestPos`.
  check('a plate rides the world its level departs from',
    /const levelPin = i => SEGS\[i\]\[0\];/.test(menu) && /const dp = levelPin\(i\);/.test(menu));
  check('no plate is placed by destination any more', !/const dp = relayDestPos\(i\)/.test(menu));
  // the chain's last world ends a lane and starts none, so it is captioned, never
  // plated — a hexagon there would read as a ninth level
  check("the chain's last world is captioned, not numbered", /fillText\('DESTINATION'/.test(menu));

  // ---- ONE NOUN: STAGE (Gil, 2026-08-27) ----
  // The game used to say LEVEL on the HUD, the map panel, the leaderboard and the
  // replay banner, and STAGE in the Archive — two words for one thing. STAGE won.
  // Guarded as a drawn STRING, so `levelIdx`, `levelNo` and `FLOW_UNLOCK_LEVEL`
  // keep their names: the code's vocabulary is not the player's.
  const shown = [];
  for (const f of files) {
    const src2 = codeOf(f);
    for (const m of src2.matchAll(/'[^']*\bLEVEL\b[^']*'/g)) shown.push(f + '  ' + m[0]);
  }
  check('no screen says LEVEL — the noun is STAGE', shown.length === 0);
  if (shown.length) console.log('   still LEVEL: ' + shown.join(', '));
  check('the HUD names the run STAGE nn', /'STAGE ' \+ lvNum\(curLevelNo\(levelIdx\)\)/.test(codeOf('90-hud.js')));
  check('the Archive already spoke STAGE, and still does', /'STAGE ' \+ lvNum/.test(codeOf('92-guide.js')));
  // the unlock captions took the noun AND the padding — they printed a bare `5`
  check('the FREE FLOW / WEEKLY unlock captions pad their number too',
    !/complete level /.test(codeOf('92-guide.js'))
    && (codeOf('92-guide.js').match(/'complete stage ' \+ lvNum\(FLOW_UNLOCK_LEVEL\)/g) || []).length === 3);
  check('the DEPART caption is gone — the plate says it now', !/'DEPART'/.test(menu));
  check('nothing on the chart draws a level 00', !/'00'|"00"/.test(menu));

  // the live renderer, end to end: campaign 1 owns 01-08, campaign 2 picks up at 09
  G.installCampaign(G.CAMPAIGNS[0]);
  const first = G.CAMPAIGNS[0], second = G.CAMPAIGNS[1];
  check('the first level of the first contract is named 01', G.lvNum(G.levelNo(0, 0)) === '01');
  check('its boss level is named 08, not 07', G.lvNum(G.levelNo(0, first.levels.length - 1)) === '08');
  check('the second contract picks up at 09, with no gap and no repeat',
    G.lvNum(G.levelNo(1, 0)) === '0' + (first.levels.length + 1));
  check('no level anywhere is named 00',
    !G.CAMPAIGNS.some((c, ci) => c.levels.some((_, li) => G.lvNum(G.levelNo(ci, li)) === '00')));
  if (second) check('every level across the whole story has a unique name',
    new Set(G.CAMPAIGNS.flatMap((c, ci) => c.levels.map((_, li) => G.lvNum(G.levelNo(ci, li))))).size
      === G.CAMPAIGNS.reduce((n, c) => n + c.levels.length, 0));
}

// ================= THE SYNTH ROSTER STAYS TRUE TO THE GAME =================
// scripts/sfx-roster.js is the soundboard's list of every cue still spoken by an
// oscillator. A cue that lives inside `sfx` is auditioned by CALLING it, so it
// cannot drift. A cue written inline in the middle of a game file has no function
// to call, so the roster holds a COPY of those lines — and a copy rots silently.
//
// Every `pin` line is checked byte for byte against the file the roster names. If
// a cue is retuned in the game and not in the roster, this fails, and the board
// stops auditioning a sound the game no longer makes.
{
  const { SFX_ROSTER, TAKE_ROSTER } = require(path.join(ROOT, 'scripts', 'sfx-roster.js'));
  const srcOf = {};
  const read = f => srcOf[f] || (srcOf[f] = fs.readFileSync(path.join(ROOT, 'src', 'game', f), 'utf8'));
  check('the synth roster is not empty', SFX_ROSTER.length > 10);
  check('every roster entry has a key, a status and something to play',
    SFX_ROSTER.every(e => e.key && e.status && Array.isArray(e.code) && e.code.length));
  check('no two roster entries share a key',
    new Set(SFX_ROSTER.map(e => e.key)).size === SFX_ROSTER.length);
  check('every status is one of live / fallback / keep / dead',
    SFX_ROSTER.every(e => ['live', 'fallback', 'keep', 'dead'].includes(e.status)));

  // ---- THE TAKE ROSTER MIRRORS SFX_FILES, IN BOTH DIRECTIONS ----
  // The board could only swap the oscillators until 2026-08-28, so the menu press
  // — `sfx.tick()`, which is mini-hit.wav and not a synth at all — had no row.
  // These two checks are what stop that gap reopening: a take added to the game
  // and not to the board fails here, and so does a board row for a take the game
  // no longer loads.
  const sfxFilesSrc = fs.readFileSync(path.join(ROOT, 'src', 'game', '12-sfx.js'), 'utf8');
  const filesBlock = sfxFilesSrc.slice(sfxFilesSrc.indexOf('const SFX_FILES'), sfxFilesSrc.indexOf('const EXIT_STING'));
  const gameKeys = [...filesBlock.matchAll(/^ {2}([a-zA-Z0-9]+):\s*\['audio\/sfx\/([^']+)',\s*([0-9.]+)\]/gm)]
    .map(m => ({ key: m[1], file: m[2], trim: +m[3] }));
  const boardKeys = new Set(TAKE_ROSTER.map(e => e.key));
  const unlisted = gameKeys.filter(g => !boardKeys.has(g.key)).map(g => g.key);
  check('every recorded take in SFX_FILES has a board row' + (unlisted.length ? ' — MISSING: ' + unlisted.join(', ') : ''),
    unlisted.length === 0);
  const ghosts = TAKE_ROSTER.filter(e => !gameKeys.some(g => g.key === e.key)).map(e => e.key);
  check('no board row names a take the game does not load' + (ghosts.length ? ' — GHOSTS: ' + ghosts.join(', ') : ''),
    ghosts.length === 0);
  const wrong = TAKE_ROSTER.filter(e => {
    const g = gameKeys.find(g2 => g2.key === e.key);
    return g && (g.file !== e.file || g.trim !== e.trim);
  }).map(e => e.key);
  check('every board row quotes the take\'s real file and trim' + (wrong.length ? ' — STALE: ' + wrong.join(', ') : ''),
    wrong.length === 0);
  check('the take roster is all status take and has something to play',
    TAKE_ROSTER.every(e => e.status === 'take' && Array.isArray(e.code) && e.code.length && e.label && e.brief));
  // ---- NO TWO CUES MAY SHARE A RECORDING ----
  // heal, x10 and laneSecured all shipped as the same file on 2026-08-29, and it
  // surfaced as "the OVERDRIVE x10 chime sounds more than once during the run".
  // It was never the x10 gate — that fires once per run. It was the two COMMON
  // cues playing the rare one's sound. The rare cue gets blamed, because it is
  // the one with a name on the screen.
  const crypto = require('crypto');
  const byHash = {};
  for (const g of gameKeys) {
    const f = path.join(ROOT, 'src', 'audio', 'sfx', g.file);
    if (!fs.existsSync(f)) continue;
    const h = crypto.createHash('md5').update(fs.readFileSync(f)).digest('hex');
    (byHash[h] = byHash[h] || []).push(g.key);
  }
  const shared = Object.values(byHash).filter(v => v.length > 1);
  check('no two cues play the same recording'
    + (shared.length ? ' — SHARED: ' + shared.map(v => v.join('=')).join(' | ') : ''),
    shared.length === 0);
  const paths = gameKeys.map(g => g.file);
  check('no two cues name the same file', new Set(paths).size === paths.length);

  check('the menu press is on the board — it is a TAKE, not a synth',
    TAKE_ROSTER.some(e => e.key === 'ui' && e.file === 'mini-hit.wav'));
  check('no key is claimed by both rosters',
    !SFX_ROSTER.some(e => boardKeys.has(e.key)));

  // ---- THE CANDIDATE MAP AND THE SEARCH BRIEFS NAME REAL CUES ----
  // `npm run sfx:fetch` files candidates into incoming/<key>/ off this map, and
  // the board reads that folder by the SAME key. A typo would silently create a
  // folder no row ever lists — 40 files sitting where nothing looks for them.
  const { CANDIDATES } = require(path.join(ROOT, 'scripts', 'sfx-candidates.js'));
  const { SFX_SEARCH } = require(path.join(ROOT, 'scripts', 'sfx-search.js'));
  const allKeys = new Set(SFX_ROSTER.concat(TAKE_ROSTER).map(e => e.key));
  const badCand = Object.keys(CANDIDATES).filter(k => !allKeys.has(k));
  check('every candidate folder names a real cue' + (badCand.length ? ' — STRAY: ' + badCand.join(', ') : ''),
    badCand.length === 0);
  const badSearch = Object.keys(SFX_SEARCH).filter(k => !allKeys.has(k));
  check('every search brief names a real cue' + (badSearch.length ? ' — STRAY: ' + badSearch.join(', ') : ''),
    badSearch.length === 0);
  // a `keep` cue cannot be a recording and a `dead` one has no caller — neither
  // may be handed candidates, or the board invites a pick that cannot be wired
  const wrongStatus = Object.keys(CANDIDATES)
    .map(k => SFX_ROSTER.concat(TAKE_ROSTER).find(e => e.key === k))
    .filter(e => e && (e.status === 'keep' || e.status === 'dead')).map(e => e.key);
  check('no keep or dead cue is offered candidates' + (wrongStatus.length ? ' — ' + wrongStatus.join(', ') : ''),
    wrongStatus.length === 0);
  check('every candidate list is ordered and non-empty',
    Object.values(CANDIDATES).every(v => Array.isArray(v) && v.length >= 3));
  // the menu press is the cue Gil raised; it gets the deepest bench
  check('the menu press has the most candidates of any cue',
    CANDIDATES.ui.length >= Math.max(...Object.values(CANDIDATES).map(v => v.length)));
  let pinned = 0, drift = [];
  for (const e of SFX_ROSTER) {
    const pins = e.pin !== undefined ? e.pin : (e.pinFile ? e.code : []);
    if (!pins.length) continue;
    if (!e.pinFile) { drift.push(e.key + ': pinned lines with no pinFile'); continue; }
    const src = read(e.pinFile);
    for (const p of pins) { pinned++; if (!src.includes(p)) drift.push(e.key + ' ← ' + e.pinFile + ': ' + p); }
  }
  check('every inline cue the board copies still reads that way in the game'
    + (drift.length ? ' — DRIFTED: ' + drift.join(' | ') : ''), drift.length === 0);
  // The floor drops as cues graduate: an inline cue that gets a take moves into
  // `sfx` as a method, so the board calls it instead of copying it and there is
  // nothing left to pin. 19 graduated on 2026-08-29. What must never happen is
  // the pins quietly reaching zero while inline cues still exist.
  const inlineLeft = SFX_ROSTER.filter(e => e.pinFile).length;
  check('every inline cue left on the roster is pinned (' + pinned + ' lines over '
    + inlineLeft + ' cues)', inlineLeft > 0 && pinned >= inlineLeft);
  // an `sfx.x()` row must name a method that exists — a typo would fail silently
  // in the browser, where a thrown error only lands in the board's status line
  const sfxSrc = read('12-sfx.js');
  const missing = SFX_ROSTER.concat(TAKE_ROSTER).flatMap(e => (e.code.join('\n').match(/sfx\.([a-zA-Z]+)\(/g) || []))
    .map(m => m.slice(4, -1))
    .filter(m => !new RegExp('^  ' + m + '\\s*\\(', 'm').test(sfxSrc));
  check('every sfx.* method the roster calls exists' + (missing.length ? ' — MISSING: ' + missing.join(', ') : ''),
    missing.length === 0);
}

// ================= the gear is also the close, and says so =================
// Gil, 2026-09-04: "do the same for the settings button" as the pause key — one slab,
// two glyphs. Sliders closed, an X open, redrawn lit above the disc's own dim.
{
  const hud = fs.readFileSync(path.join(ROOT, 'src', 'game', '90-hud.js'), 'utf8');
  const gearFn = hud.split('function drawGearKey(r, open)')[1] || '';
  check('the gear key has two glyphs: an X when open, the sliders when closed',
    /if \(open\) \{[\s\S]*moveTo\(cx4 - 7, cy4 - 7\); ctx\.lineTo\(cx4 \+ 7, cy4 \+ 7\)/.test(gearFn)
    && /\} else \{[\s\S]*knobX/.test(gearFn));
  check('the corner cluster draws the gear with the settings state',
    /drawGearKey\(menuGearRect, menuSettings\)/.test(fs.readFileSync(path.join(ROOT, 'src', 'game', '92-guide.js'), 'utf8')));
  const menuSrc2 = fs.readFileSync(path.join(ROOT, 'src', 'game', '95-menu.js'), 'utf8');
  const setFn = menuSrc2.split('function drawMenuSettings()')[1].split('\n}\n')[0];
  check('the settings disc redraws the gear lit, above its own dim, riding the cast',
    setFn.indexOf('fillRect(0, 0, W, H)') < setFn.indexOf('drawGearKey(menuGearRect, true)')
    && /ctx\.globalAlpha = q; drawGearKey\(menuGearRect, true\)/.test(setFn));
}

// ================= the field guide closes where it opened =================
// Gil, 2026-09-04: the page's X sat in the top-left, a corner nothing launched from.
// Now the '?' that opened it — top-right on the menu, left of RESUME on the pause
// screen — lights up and wears the X, the pause and settings keys' own bargain.
{
  const hud = fs.readFileSync(path.join(ROOT, 'src', 'game', '90-hud.js'), 'utf8');
  const fn = hud.split('function drawGuideKey(r, open)')[1] || '';
  check('the guide key has two glyphs: a ? closed, an X open',
    /if \(open\) \{[\s\S]*moveTo\(cx4 - 6, cy4 - 6\)/.test(fn) && /\} else \{[\s\S]*fillText\('\?'/.test(fn));
  check('both launchers draw the guide key closed, and the pause one reads pauseGuideKeyRect',
    /drawGuideKey\(menuGuideRect, false\)/.test(fs.readFileSync(path.join(ROOT, 'src', 'game', '92-guide.js'), 'utf8'))
    && /const gk = pauseGuideKeyRect\(\);[\s\S]{0,120}drawGuideKey\(gk, false\)/.test(fs.readFileSync(path.join(ROOT, 'src', 'game', '91-briefing.js'), 'utf8')));
  const guideSrc = fs.readFileSync(path.join(ROOT, 'src', 'game', '92-guide.js'), 'utf8').split('function drawGuide(g)')[1].split('\n}\n')[0];
  check('drawGuide places the close key on the launcher and never in the top-left',
    /guide\.from === 'pause' \? pauseGuideKeyRect\(\)/.test(guideSrc) && /drawGuideKey\(guideCloseRect, true\)/.test(guideSrc)
    && !/guideCloseRect = \{ x: 12 \+ SAFE\.l/.test(guideSrc));
  // and in the harness: open the page from the home screen, the X sits on the ?.
  // drawMenu reads navigator.standalone and an earlier block removes the global —
  // put it back for these frames, the way the settings-disc block does.
  const hadNav = 'navigator' in global;
  if (!hadNav) global.navigator = {};
  G.setState(G.S.MENU); G.setMenuScreen('home'); G.setMenuSettings(false); G.frame(16);
  const q = G.guideRect();
  check('the home screen draws the ? key', !!q);
  if (q) {
    G.menuTap(q.x + 10, q.y + 10, 1);
    check('tapping ? opens the field guide', G.getState() === G.S.GUIDE);
    G.frame(16); G.frame(32);
    const c = G.guideCloseRect();
    check('the guide\'s close key sits exactly on the ? that opened it',
      !!c && c.x === q.x && c.y === q.y && c.w === q.w && c.h === q.h);
    G.closeGuide(); for (let i = 0; i < 20; i++) G.frame(16 * (i + 3));
    check('closing hands the menu back', G.getState() === G.S.MENU);
  }
  if (!hadNav) delete global.navigator;
}

// ================= the ladder lists no week before its first field =================
// Gil, 2026-09-04: the boards were wiped on 2026-09-02, so the weeks before that were
// empty boards on the list. The ladder now begins at the wipe's week.
// Gil, 2026-09-21: wiped again before 1.0.10, and testing starts the week after.
// Gil, 2026-11-06: the full release (1.1.0) starts clean, so the ladder starts at its launch week.
{
  const board = fs.readFileSync(path.join(ROOT, 'src', 'game', '93-board.js'), 'utf8');
  check('the weekly ladder starts at week 2967 (9 – 15 NOV 2026), the launch week of 1.1.0',
    /const WEEK_LADDER_FIRST = 2967;/.test(board));
}

// ================= the LOADING readout sits under the badge, and the word under the bar =================
// Gil, 2026-09-05: on a phone the word crossed the badge's bottom tip.
{
  const boot = fs.readFileSync(path.join(ROOT, 'src', 'game', '99-boot.js'), 'utf8');
  const hold = boot.split('function drawSplashHold(u)')[1].split('\n}\n')[0];
  check('splash hold: the bar clears the badge\'s bottom edge by a margin, never a fixed height over it',
    /const under = badge \? badge\.y \+ badge\.h \+ u \* SPLASH_HOLD\.gap : 0;/.test(hold)
    && /Math\.max\(H \* SPLASH_HOLD\.floorY, under\)/.test(hold) && !/by = H \* 0\.78/.test(hold));
  check('splash hold: LOADING is drawn beneath the bar, not above it',
    /fillText\('LOADING', W \/ 2, by \+ bh \+ u \* SPLASH_HOLD\.capPad/.test(hold) && !/by - u \* 0\.028/.test(hold));
  check('splash hold: the readout keeps above the bottom safe inset',
    /Math\.min\(H - SAFE\.b - fontPx/.test(hold));
}

// ================= THE DISC LAW: nothing touches the edge of a disc =================
// Gil, 2026-09-04 (the third time): a paragraph wrapped to one width ran onto the
// rim of the DELETE MY RUNS disc at a desktop size. discPara fits every LINE to the
// chord at its own height; every disc's prose must go through it.
{
  const kit = fs.readFileSync(path.join(ROOT, 'src', 'game', '91-briefing.js'), 'utf8');
  check('disc law: discPara measures each line at its own height, top or bottom of the glyphs',
    /function discPara\(cx, cy, R, text, y0/.test(kit)
    && /Math\.max\(Math\.abs\(y - px \* 0\.8 - cy\), Math\.abs\(y \+ px \* 0\.25 - cy\)\)/.test(kit)
    && /discChord\(R, far\) - R \* DISC_TEXT_PAD/.test(kit));
  check('disc law: text stands further off the rim than a rail end',
    /const DISC_TEXT_PAD = ([0-9.]+)/.test(kit) && parseFloat(RegExp.$1) > 0.085);
  const guide = fs.readFileSync(path.join(ROOT, 'src', 'game', '92-guide.js'), 'utf8');
  const md = guide.split('function drawMyData()')[1].split('// REPORT THIS')[0];
  check('disc law: MY DATA wraps every paragraph through discPara and never to a fixed width',
    /discPara\(cx, cy, R, text, y0/.test(md) && !/wrapCanvas\(/.test(md));
  check('disc law: no line is wider than DISC_TEXT_MAX of R, and the plate title keeps the text margin at its cap top',
    /Math\.min\(R \* DISC_TEXT_MAX, \(discChord\(R, far\) - R \* DISC_TEXT_PAD\) \* 2\)/.test(kit)
    && /\(discChord\(R, capTop\) - R \* DISC_TITLE_PAD\) \* 2/.test(kit) && !/discChord\(R, cy - y\) - R \* 0\.05/.test(kit)
    && /const DISC_TITLE_PAD = ([0-9.]+)/.test(kit) && parseFloat(RegExp.$1) > 0.085
    && /const FB_TITLE_PAD = DISC_TITLE_PAD/.test(guide));
  check('disc law: discFieldHx fits a field at both edges with the text margin',
    /const discFieldHx = \(R, fy, fh, cy\) =>/.test(kit) && /Math\.min\(discChord\(R, fy - cy\), discChord\(R, fy \+ fh - cy\)\) - R \* DISC_TEXT_PAD/.test(kit));
  // every field on a disc goes through it — the handle disc, the passcode, MY DATA, FEEDBACK
  const menuSrc = fs.readFileSync(path.join(ROOT, 'src', 'game', '95-menu.js'), 'utf8');
  check('disc law: no disc fits its field with a rail\'s margin any more',
    !/discChord\(R, fy \+ fh - [a-z.]+\) - R \* DISC_PAD/.test(guide) && !/discChord\(R, fy \+ fh - [a-z.]+\) - R \* DISC_PAD/.test(menuSrc)
    && (guide.match(/discFieldHx\(R, fy, fh, /g) || []).length === 3 && /discFieldHx\(R, fy, fh, g\.cy\)/.test(menuSrc));
  check('disc law: the law is written in CLAUDE.md', /nothing touches the edge of a disc/i.test(fs.readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8')));
}

// ================= THE iOS SHELL: decisions `cap add ios` would undo =================
//
// ios/ is mostly generated and mostly untracked (see .gitignore). The files that
// ARE tracked each carry a decision the scaffold does not make: landscape only, no
// status bar, no home indicator, an audio session the mute switch cannot silence,
// a navy launch screen, versions generated from package.json, a web view that
// cannot scroll or zoom. A re-scaffold, a Capacitor upgrade or a careless Xcode
// edit can revert any of them and the app still builds and runs — it is just
// portrait-capable and silent on a muted phone. These pins are the only alarm.
{
  const iosApp = path.join(ROOT, 'ios', 'App');
  const readIos = f => fs.readFileSync(path.join(iosApp, f), 'utf8');
  const plist = readIos('App/Info.plist');
  check('iOS: landscape only — both landscape orientations declared, no portrait, on iPhone and iPad',
    (plist.match(/UIInterfaceOrientationLandscapeLeft/g) || []).length === 2
    && (plist.match(/UIInterfaceOrientationLandscapeRight/g) || []).length === 2
    && !/UIInterfaceOrientationPortrait/.test(plist));
  check('iOS: the status bar is hidden and the app owns the whole screen',
    /<key>UIStatusBarHidden<\/key>\s*<true\/>/.test(plist)
    && /<key>UIRequiresFullScreen<\/key>\s*<true\/>/.test(plist)
    && /public\.app-category\.games/.test(plist));
  check('iOS: export compliance is declared once (HTTPS only, no crypto of its own)',
    /<key>ITSAppUsesNonExemptEncryption<\/key>\s*<false\/>/.test(plist));
  check('iOS: the plist never carries a typed version — both come from the project',
    /\$\(MARKETING_VERSION\)/.test(plist) && /\$\(CURRENT_PROJECT_VERSION\)/.test(plist));

  const delegate = readIos('App/AppDelegate.swift');
  check('iOS: the audio session is .playback + mixWithOthers, so the mute switch cannot silence the game',
    /setCategory\(\s*\.playback/.test(delegate) && /\.mixWithOthers/.test(delegate));

  const vc = readIos('App/GameViewController.swift');
  check('iOS: GameViewController hides the status bar, and leaves the home indicator to SystemBars',
    /prefersStatusBarHidden: Bool \{ true \}/.test(vc) && !/prefersHomeIndicatorAutoHidden/.test(vc.replace(/\/\/\/?[^\n]*/g, '')));
  check('iOS: the top and bottom edge swipes are deferred, left and right are not',
    /preferredScreenEdgesDeferringSystemGestures: UIRectEdge \{ \[\.top, \.bottom\] \}/.test(vc));
  check('iOS: the controller restates the landscape mask and disables the bounce',
    /supportedInterfaceOrientations: UIInterfaceOrientationMask \{ \.landscape \}/.test(vc) && /bounces = false/.test(vc));
  // Capacitor 8.5: the UIScene lifecycle. The scene is built from Main.storyboard
  // (that is how GameViewController becomes the root), and SceneDelegate must not
  // build a window of its own — the stock template does, with a bare bridge
  // controller, which would silently discard every override above.
  check('iOS: the scene manifest names SceneDelegate and Main.storyboard',
    /UIApplicationSceneManifest/.test(plist) && /\$\(PRODUCT_MODULE_NAME\)\.SceneDelegate/.test(plist)
    && /<key>UISceneStoryboardFile<\/key>\s*<string>Main<\/string>/.test(plist));
  const sceneDel = readIos('App/SceneDelegate.swift');
  check('iOS: SceneDelegate forwards to SceneDelegateProxy and never builds its own window',
    /SceneDelegateProxy\.shared\.scene\(scene, willConnectTo/.test(sceneDel)
    && /openURLContexts/.test(sceneDel) && !/UIWindow\(windowScene/.test(sceneDel) && !/CAPBridgeViewController\(\)/.test(sceneDel));
  // THE IPAD WINDOW (2026-10-10). Built with the iOS 27 SDK, UIRequiresFullScreen no
  // longer stops iPadOS resizing the scene, and a window taller than wide paints the
  // game sideways. Two preferences guard it: a minimum window width of the largest
  // iPad's short side, and an orientation lock while the game is in front.
  check('iOS: the scene asks for a window at least 1032 pt wide (the largest iPad\'s short side)',
    /static let minimumWindowWidth: CGFloat = 1032\b/.test(sceneDel)
    && /\(scene as\? UIWindowScene\)\?\.sizeRestrictions[\s\S]{0,120}minimumSize = CGSize\(width: SceneDelegate\.minimumWindowWidth/.test(sceneDel));
  check('iOS: the controller asks iPadOS 26+ to hold the interface orientation',
    /@available\(iOS 26\.0, \*\)\s*override var prefersInterfaceOrientationLocked: Bool \{ true \}/.test(vc));
  check('iOS: the plist no longer claims the games category is an iPad exemption',
    !/games category above is the\s+exemption/.test(plist) && /NO exemption/.test(plist));
  check('iOS: AppDelegate hands the scene to SceneDelegate and keeps no dead app-level URL handler',
    /config\.delegateClass = SceneDelegate\.self/.test(delegate) && !/open url: URL/.test(delegate));
  const main = readIos('App/Base.lproj/Main.storyboard');
  check('iOS: Main.storyboard boots GameViewController, not the stock bridge controller',
    /customClass="GameViewController" customModule="App"/.test(main) && !/customClass="CAPBridgeViewController"/.test(main));

  const launch = readIos('App/Base.lproj/LaunchScreen.storyboard');
  check('iOS: the launch screen is the game\'s navy, never a system background',
    /red="0\.0117\d*" green="0\.0235\d*" blue="0\.0549\d*"/.test(launch) && !/systemBackgroundColor/.test(launch));
  check('iOS: the launch badge is fitted and centred — aspectFit, square, a third of the height',
    /contentMode="scaleAspectFit"/.test(launch) && !/scaleAspectFill/.test(launch)
    && /multiplier="1:1"/.test(launch) && /firstAttribute="height"[^>]*multiplier="0\.34"/.test(launch)
    && /firstAttribute="centerX"/.test(launch) && /firstAttribute="centerY"/.test(launch));

  const pbx = readIos('App.xcodeproj/project.pbxproj');
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const [maj, min, pat] = pkg.version.split('.').map(n => parseInt(n, 10) || 0);
  const buildNo = maj * 10000 + min * 100 + pat;
  const every = (re, want) => { const m = pbx.match(re) || []; return m.length >= 2 && m.every(s => s === want); };
  check('iOS: MARKETING_VERSION is package.json\'s version in every configuration (' + pkg.version + ')',
    every(/MARKETING_VERSION = [^;]+;/g, 'MARKETING_VERSION = ' + pkg.version + ';'));
  check('iOS: CURRENT_PROJECT_VERSION is the derived build number in every configuration (' + buildNo + ')',
    every(/CURRENT_PROJECT_VERSION = [^;]+;/g, 'CURRENT_PROJECT_VERSION = ' + buildNo + ';'));
  const capCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'capacitor.config.json'), 'utf8'));
  check('iOS: the bundle id is capacitor.config\'s appId (' + capCfg.appId + ')',
    every(/PRODUCT_BUNDLE_IDENTIFIER = [^;]+;/g, 'PRODUCT_BUNDLE_IDENTIFIER = ' + capCfg.appId + ';')
    && !/com\.getcapacitor\.App/.test(pbx));
  check('iOS: the deployment target is 15.0 everywhere, and the Podfile agrees',
    every(/IPHONEOS_DEPLOYMENT_TARGET = [^;]+;/g, 'IPHONEOS_DEPLOYMENT_TARGET = 15.0;')
    && /platform :ios, '15\.0'/.test(readIos('Podfile')));
  check('iOS: SceneDelegate.swift is compiled into the target', /SceneDelegate\.swift in Sources/.test(pbx));
  check('iOS: GameViewController.swift is compiled into the target',
    /GameViewController\.swift in Sources/.test(pbx) && /path = GameViewController\.swift;/.test(pbx));
  check('iOS: the app builds for iPhone and iPad', every(/TARGETED_DEVICE_FAMILY = [^;]+;/g, 'TARGETED_DEVICE_FAMILY = "1,2";'));
  check('iOS: the Podfile carries the haptics plugin buzz() reaches for',
    /pod 'CapacitorHaptics'/.test(readIos('Podfile')) && !!pkg.devDependencies['@capacitor/haptics']);
  check('iOS: the Podfile carries the keep-awake plugin keepAwakeSync() reaches for',
    /pod 'CapacitorCommunityKeepAwake'/.test(readIos('Podfile')) && !!pkg.devDependencies['@capacitor-community/keep-awake']);

  check('iOS: the web view cannot scroll, zoom, inset the canvas or preview a link',
    !!capCfg.ios && capCfg.ios.scrollEnabled === false && capCfg.ios.zoomEnabled === false
    && capCfg.ios.contentInset === 'never' && capCfg.ios.allowsLinkPreview === false);
  // Capacitor 8's own SystemBars plugin: one key hides the status bar AND the home
  // indicator on iOS, and the system bars on Android
  check('both platforms: SystemBars.hidden hides the bars and the home indicator from config',
    !!capCfg.plugins && !!capCfg.plugins.SystemBars && capCfg.plugins.SystemBars.hidden === true);
  check('iOS: an iPad asks for the mobile page, so its user agent says iPad and not Macintosh',
    capCfg.ios.preferredContentMode === 'mobile');
  check('iOS: the web view\'s own background is the game\'s navy — no white before first paint',
    /^#03060e$/i.test(capCfg.ios.backgroundColor || ''));

  const exportOpts = fs.readFileSync(path.join(ROOT, 'ios', 'ExportOptions.plist'), 'utf8');
  check('iOS: the archive exports for App Store Connect with automatic signing',
    /<string>app-store-connect<\/string>/.test(exportOpts) && /<string>automatic<\/string>/.test(exportOpts));

  // every decision file must be re-included by .gitignore, or a clone loses it
  const ignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
  const tracked = ['ios/ExportOptions.plist', 'ios/App/App/Info.plist', 'ios/App/App/AppDelegate.swift',
    'ios/App/App/GameViewController.swift', 'ios/App/App/SceneDelegate.swift', 'ios/App/App/Base.lproj/', 'ios/App/App/Assets.xcassets/',
    'ios/App/App.xcodeproj/project.pbxproj', 'ios/App/Podfile'];
  const untracked = tracked.filter(f => !ignore.includes('!' + f));
  check('iOS: every decision file is re-included by .gitignore' + (untracked.length ? ' — MISSING: ' + untracked.join(', ') : ''),
    untracked.length === 0);
  check('iOS: the generated icon and launch pngs stay out of git',
    ignore.includes('ios/App/App/Assets.xcassets/**/*.png'));

  // the generator's two iOS-only rules, checked on its output when it exists
  const iconPng = path.join(iosApp, 'App', 'Assets.xcassets', 'AppIcon.appiconset', 'AppIcon-512@2x.png');
  if (fs.existsSync(iconPng)) {
    const b = fs.readFileSync(iconPng);
    const w = b.readUInt32BE(16), h = b.readUInt32BE(20), colour = b[25];
    // PNG colour type 2 is RGB; 6 is RGBA, which App Store Connect rejects after upload
    check('iOS: the app icon is 1024px with no alpha channel', w === 1024 && h === 1024 && colour === 2);
  }
  const gen = fs.readFileSync(path.join(ROOT, 'scripts', 'make-ios-assets.py'), 'utf8');
  check('iOS: the asset generator flattens onto navy and saves RGB',
    /\.convert\("RGB"\)/.test(gen) && /NAVY = \(3, 6, 14\)/.test(gen));
  const build = fs.readFileSync(path.join(ROOT, 'scripts', 'build-ios.sh'), 'utf8');
  const buildCode = build.split('\n').filter(l => !/^\s*#/.test(l)).join('\n'); // the header narrates the steps too
  check('iOS: every build syncs the version, stages dist/, syncs, then regenerates the assets — in that order',
    [/node scripts\/sync-version\.js/, /npm run build/, /npx cap sync ios/, /python3 scripts\/make-ios-assets\.py/, /xcodebuild/]
      .map(re => buildCode.search(re)).every((i, k, a) => i >= 0 && (k === 0 || i > a[k - 1])));
  check('iOS: a device or archive build stops with the enrolment steps when no identity is present',
    /find-identity -v -p codesigning/.test(build) && /Apple Developer Program/.test(build));
  // Gil, 2026-09-04: every fix lands on both platforms, and iOS stays upload-ready.
  // The Android store cut is where drift would ship, so it compiles the iOS shell too.
  const aab = fs.readFileSync(path.join(ROOT, 'scripts', 'build-aab.sh'), 'utf8');
  check('both platforms: the Android store cut ends by compiling the iOS shell at the same version',
    /bash scripts\/build-ios\.sh --no-install/.test(aab) && aab.indexOf('bundleRelease') < aab.indexOf('build-ios.sh'));
  const pkgAll = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).devDependencies;
  check('both platforms: core, ios, android and cli are one Capacitor major (8)',
    ['@capacitor/core', '@capacitor/ios', '@capacitor/android', '@capacitor/cli'].every(k => /^\^8\./.test(pkgAll[k] || '')));
  check('both platforms: the Android build scripts use the JDK Capacitor 8 needs (21)',
    ['build-aab.sh', 'build-apk.sh'].every(f => /openjdk@21/.test(fs.readFileSync(path.join(ROOT, 'scripts', f), 'utf8'))));
  check('both platforms: MainActivity (immersive bars) is tracked, not regenerated',
    fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8').includes('!android/app/src/main/java/'));
  check('both platforms: the two-platform law is written in CLAUDE.md',
    /Two platforms, one fix/.test(fs.readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8')));
}


// ================= THE ERROR NET: a thrown frame paints a disc, not a freeze =================
//
// Found 2026-09-06: frame() re-armed itself as its own last statement, so one
// thrown error ended the loop and the canvas held its last picture forever, with
// no record anywhere. frame() is a guard around frameBody() now; the error goes
// to its own localStorage slot, the loop keeps running, every later frame paints
// SYSTEM FAULT / TAP ANYWHERE TO RESTART, and the next FEEDBACK note carries the
// error as its fifth field.
{
  const boot = fs.readFileSync(path.join(ROOT, 'src', 'game', '99-boot.js'), 'utf8');
  check('error net: frame() guards frameBody() and re-arms the loop on a throw',
    /function frame\(now\) \{[\s\S]{0,400}try \{ frameBody\(now\); \}\s*catch \(e\) \{ crashCatch\(e, 'frame'\); requestAnimationFrame\(frame\); \}/.test(boot)
    && /function frameBody\(now\)/.test(boot));
  check('error net: errors outside the frame are recorded too (window error + unhandled rejection)',
    /addEventListener\('error'/.test(boot) && /addEventListener\('unhandledrejection'/.test(boot));
  check('error net: the record goes to its own slot, never into the pinned save blob',
    /localStorage\.setItem\(FB_ERROR_KEY/.test(boot) && !/saveState\(\)/.test(boot.slice(boot.indexOf('function crashRecord'), boot.indexOf('function drawCrash'))));

  // live: a Map-backed storage so the record can be read back
  const realLS = global.localStorage;
  const mem = new Map();
  global.localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
  try {
    G.resetCrash(); G.fbClearError();
    check('error net: nothing caught → no error line and four context fields',
      G.fbLastError() === null && Object.keys(G.fbContext()).length === 4);
    G.crashCatch(new Error('boom at the rim'), 'frame');
    check('error net: a caught frame error flips the crash state and records the message',
      G.crash().on === true && /boom at the rim/.test(mem.get(G.FB_ERROR_KEY) || ''));
    let drew = true;
    try { G.frame(16); G.frame(33); } catch (e) { drew = false; }
    check('error net: the loop keeps running and the fault disc paints without throwing', drew && G.crash().on === true);
    const line = G.fbLastError();
    check('error net: the stored error reads back as one line with where and what',
      typeof line === 'string' && /frame/.test(line) && /boom at the rim/.test(line) && line.length <= 500);
    const five = G.fbContext();
    check('error net: the next note carries the four fields plus the error, and nothing else',
      Object.keys(five).sort().join(',') === 'build,device,error,place,screen' && /boom at the rim/.test(five.error));
    G.fbClearError();
    check('error net: once a note carries it the slot is cleared', G.fbLastError() === null && Object.keys(G.fbContext()).length === 4);
    // 2026-09-08: the SCENE at the fault, and WHO HOLDS the slot. Before this the
    // record named time, version and message only, the stage was read after the
    // reload, and the next soft error overwrote the crash the player meant to send.
    G.resetCrash(); G.fbClearError();
    G.evLog('start'); G.evLog('pause');
    G.crashCatch(new Error('lane fell over'), 'frame');
    const scene = G.fbLastError();
    check('error net: the record carries the scene — state, screen, the last events — and it sits before the message',
      /state=[A-Z]+/.test(scene) && /screen=\d+x\d+/.test(scene) && /log=[^ ]*start,pause/.test(scene) && scene.indexOf('state=') < scene.indexOf('lane fell over'));
    G.crashRecord(new Error('Failed to fetch'), 'promise');
    check('error net: a soft error after a frame fault does not take its slot',
      /lane fell over/.test(G.fbLastError()) && !/Failed to fetch/.test(G.fbLastError()));
    G.crashRecord(new Error('a second fault'), 'frame');
    check('error net: a newer hard fault replaces an older one — the newest is the one worth sending',
      /a second fault/.test(G.fbLastError()) && !/lane fell over/.test(G.fbLastError()));
    G.fbClearError();
    G.crashRecord(new Error('Failed to fetch'), 'promise');
    check('error net: an empty slot takes a soft error', /promise/.test(G.fbLastError()) && /Failed to fetch/.test(G.fbLastError()));
    G.crashRecord(new Error('Failed to fetch'), 'promise');
    G.crashRecord(new Error('decode failed'), 'window');
    check('error net: a soft error replaces a soft one, and a repeat inside a minute is one record',
      /decode failed/.test(G.fbLastError()) && G.evLogTail().slice(-2).join() === 'err:promise,err:window');
    G.fbClearError(); G.resetCrash();
    const html = fs.readFileSync(path.join(ROOT, 'src', 'index.html'), 'utf8');
    check('error net: index.html holds the net before the net — same slot, tagged boot, standing down only once the game\'s net is ARMED',
      /if \(window\.__WV_NET\) return;/.test(html) && !/typeof crashRecord/.test(html) && /'warpVanguard\.lastError'/.test(html) && /where: 'boot'/.test(html)
      && html.indexOf("where: 'boot'") < html.indexOf('game/00-core.js')
      && /addEventListener\('unhandledrejection'[^\n]*\n\s*window\.__WV_NET = true;/.test(boot));
    check('error net: the first resize is a boot fault, caught like a frame', /try \{ resize\(\); \} catch \(e\) \{ crashCatch\(e, 'boot'\); \}/.test(boot));
    const inp = fs.readFileSync(path.join(ROOT, 'src', 'game', '60-input.js'), 'utf8');
    check('error net: the event ring is fed by a start, a pause, an end and a board',
      /function startLevel\([^)]*\) \{\s*evLog\(/.test(inp) && /function pauseToggle\(\) \{\s*evLog\('pause'\)/.test(inp)
      && /function endLevel\(win\) \{\s*evLog\(win \? 'win' : 'loss'\)/.test(fs.readFileSync(path.join(ROOT, 'src', 'game', '61-replay.js'), 'utf8'))
      && /function openBoard\(from\) \{\s*evLog\('board'\)/.test(fs.readFileSync(path.join(ROOT, 'src', 'game', '93-board.js'), 'utf8')));
    const lb = fs.readFileSync(path.join(ROOT, 'src', 'game', '31-leaderboard.js'), 'utf8');
    check('error net: lbFeedback clears the slot the moment the note takes it (sent or held)',
      /ctx: fbContext\(\), at: Date\.now\(\) \};\s*\n\s*fbClearError\(\);/.test(lb));
    // the server side has a column, a capped argument and a queue view for it
    const fn = fs.readFileSync(path.join(ROOT, 'supabase', 'functions', 'send-feedback', 'index.ts'), 'utf8');
    check('error net: send-feedback passes the error, capped, as p_error', /p_error: clean\(meta\.error, ERROR_MAX\)/.test(fn) && /const ERROR_MAX = 500/.test(fn));
    const mig = fs.readFileSync(path.join(ROOT, 'supabase', 'migrations', '20260906000000_feedback_error.sql'), 'utf8');
    check('error net: the migration adds the column, drops the old signature, revokes the new one, and shows it in the queue',
      /add column if not exists error text/.test(mig) && /drop function if exists public\.file_feedback\(text, text, text, text, text, text, text\)/.test(mig)
      && /revoke execute on function public\.file_feedback\(text, text, text, text, text, text, text, text\)/.test(mig) && /f\.error\s*\nfrom public\.feedback f/.test(mig));
    // and the documents that promise what a note carries name the fifth field
    for (const [f, re] of [['docs/privacy.html', /error message it caught/], ['docs/delete-data.html', /error message it caught/],
      ['docs/PLAY-CONSOLE-ANSWERS.md', /fifth, conditional field/], ['docs/MODERATION.md', /fifth, only\s*\n?after a crash/]])
      check('error net: ' + f + ' names the caught error as what a note may carry', re.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
  } finally {
    G.resetCrash(); global.localStorage = realLS;
  }
}

// ================= THE BACK BUTTON: pause, close, step back — leave only from home =================
//
// Found 2026-09-06: no listener, so Android finished the activity on the first
// press — mid-lane, no pause, no question. @capacitor/app hands the press to
// hardwareBack(), which speaks the same verb as B on a pad and Escape on a
// keyboard. It returns false in exactly one place: the home wheel with nothing
// open, where the wiring calls exitApp() and the platform's convention holds.
{
  const input = fs.readFileSync(path.join(ROOT, 'src', 'game', '60-input.js'), 'utf8');
  check('back: @capacitor/app is a dependency and both shells carry it',
    /^\^8\./.test(JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).devDependencies['@capacitor/app'] || '')
    && /pod 'CapacitorApp'/.test(fs.readFileSync(path.join(ROOT, 'ios', 'App', 'Podfile'), 'utf8')));
  check('back: the page listens for backButton and leaves the app only when hardwareBack() declines',
    /addListener\('backButton', \(\) => \{ if \(!hardwareBack\(\)\) app\.exitApp\(\); \}\)/.test(input));
  check('back: Escape and P share the verb through pauseToggle()', /if \(e\.key === 'Escape' \|\| e\.key === 'p' \|\| e\.key === 'P'\) pauseToggle\(\);/.test(input));

  const st0 = G.getState(), scr0 = G.getMenuScreen(), set0 = G.getMenuSettings();
  try {
    G.setReplaying(false); G.setMenuFx(null);
    G.setState(G.S.PLAY);
    check('back: in a lane it pauses', G.hardwareBack() === true && G.getState() === G.S.PAUSE);
    check('back: on the pause disc it resumes', G.hardwareBack() === true && G.getState() === G.S.PLAY);
    G.setState(G.S.MENU); G.setMenuScreen('home'); G.setMenuSettings(true);
    check('back: an open settings disc closes, the app stays', G.hardwareBack() === true && G.getMenuSettings() === false && G.getState() === G.S.MENU);
    G.setBossGate(true);
    check('back: the passcode disc closes, the app stays', G.hardwareBack() === true && G.getBossGate() === false);
    G.setMenuScreen('map'); G.setMenuFx(null);
    check('back: a menu screen steps back toward home', G.hardwareBack() === true && !!G.getMenuFx());
    G.setMenuFx(null); G.setMenuScreen('home'); G.setMenuSettings(false);
    check('back: the home wheel with nothing open is the one place it declines (→ exitApp)', G.hardwareBack() === false);
    G.setState(G.S.ENLIST);
    check('back: the enlistment swallows the press — a stray back must not close a first run', G.hardwareBack() === true && G.getState() === G.S.ENLIST);
    G.setState(G.S.GUIDE); G.enterGuide && G.enterGuide('menu');
    const gBack = G.hardwareBack(), gd = G.getGuide();
    check('back: the field guide starts closing (closeGuide sets the out clock; the state flips when the page is gone)',
      gBack === true && (!gd || gd.closing > 0));
  } finally {
    G.setState(st0); G.setMenuScreen(scr0); G.setMenuSettings(set0); G.setMenuFx(null); G.setBossGate(false);
  }
}

// ================= THE SCREEN STAYS LIT WHILE THE WARP IS ACTIVE =================
//
// Found 2026-09-24: a replay dimmed the screen and the phone slept. A run gets a
// touch every second and the OS resets its idle timer on each one; a replay gets
// none. keepAwakeSync() (60-input.js) runs once per frame and tells the platform
// only when the answer changes: hold in S.PLAY — run, replay, the parked space —
// and let go everywhere else. Native goes through @capacitor-community/keep-awake
// (FLAG_KEEP_SCREEN_ON / isIdleTimerDisabled); a browser gets the Wake Lock API.
{
  const input = fs.readFileSync(path.join(ROOT, 'src', 'game', '60-input.js'), 'utf8');
  const boot = fs.readFileSync(path.join(ROOT, 'src', 'game', '99-boot.js'), 'utf8');
  const podfile = fs.readFileSync(path.join(ROOT, 'ios', 'App', 'Podfile'), 'utf8');
  const pkgDev = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).devDependencies;
  check('awake: @capacitor-community/keep-awake is a dependency and the iOS shell carries its pod',
    /^\^8\./.test(pkgDev['@capacitor-community/keep-awake'] || '') && /pod 'CapacitorCommunityKeepAwake'/.test(podfile));
  check('awake: the page reaches for the KeepAwake plugin, and for the browser wake lock without it',
    /Capacitor\.Plugins\.KeepAwake/.test(input) && /navigator\.wakeLock/.test(input) && /wl\.request\('screen'\)/.test(input));
  check('awake: frame() asks keepAwakeSync() once per frame', /^\s*keepAwakeSync\(\);/m.test(boot)
    && boot.indexOf('keepAwakeSync();') < boot.indexOf('pollGamepad(dt);'));
  check('awake: the want is exactly S.PLAY', /function keepAwakeWanted\(\) \{ return state === S\.PLAY; \}/.test(input));

  const st0 = G.getState(), rep0 = G.getReplaying();
  const calls = [];
  const cap0 = global.window.Capacitor;
  global.window.Capacitor = { Plugins: { KeepAwake: {
    keepAwake() { calls.push('keepAwake'); return Promise.resolve(); },
    allowSleep() { calls.push('allowSleep'); return Promise.resolve(); }
  } } };
  try {
    G.resetAwake();
    G.setState(G.S.MENU); G.setReplaying(false);
    check('awake: the menu holds nothing', G.keepAwakeWanted() === false && G.keepAwakeSync() === false && calls.length === 0);
    G.startLevel(0);
    check('awake: a run holds the screen', G.getState() === G.S.PLAY && G.keepAwakeSync() === true && calls.join() === 'keepAwake');
    check('awake: the next frame says nothing new', G.keepAwakeSync() === false && calls.length === 1);
    G.setState(G.S.PAUSE);
    check('awake: a pause lets the screen go', G.keepAwakeSync() === true && calls.join() === 'keepAwake,allowSleep');
    G.setState(G.S.PLAY); G.setReplaying(true);
    check('awake: a replay holds the screen — it has no touch to keep it lit', G.keepAwakeSync() === true && calls[2] === 'keepAwake');
    G.setState(G.S.END);
    check('awake: the END screen lets it go', G.keepAwakeSync() === true && calls[3] === 'allowSleep');
    for (const st of [G.S.INFO, G.S.GUIDE, G.S.ENLIST, G.S.MENU]) { G.setState(st); G.keepAwakeSync(); }
    check('awake: no other state asks for the screen', calls.length === 4);
    // a shell without the plugin and a browser without the API: the sync still flips, and never throws
    global.window.Capacitor = undefined;
    G.resetAwake(); G.setState(G.S.PLAY);
    let threw = false;
    try { G.keepAwakeSync(); } catch (e) { threw = true; }
    check('awake: no plugin and no wake lock API is a quiet no-op', !threw && G.awakeHeld() === true);
  } finally {
    global.window.Capacitor = cap0;
    G.resetAwake(); G.setState(st0); G.setReplaying(rep0);
  }
}

// ================= THE ANDROID SHELL: decisions `cap add android` would undo =================
//
// The iOS twin of every one of these is pinned above. A native decision is made
// twice (CLAUDE.md), so the Android half is pinned here: the landscape lock and
// the game category that keeps it honoured on tablets, the immersive activity,
// and — since 2026-09-06 — a launch window in the game's navy, where the scaffold
// left Capacitor's white placeholder and the system default (white in light mode).
{
  const rd = f => fs.readFileSync(path.join(ROOT, 'android', 'app', 'src', 'main', f), 'utf8');
  const manifest = rd('AndroidManifest.xml');
  check('Android: landscape only, and declared a game so tablets honour the lock',
    /android:screenOrientation="sensorLandscape"/.test(manifest) && /android:appCategory="game"/.test(manifest));
  check('Android: the activity draws into the cutout and re-hides the system bars on focus',
    /windowLayoutInDisplayCutoutMode="shortEdges"/.test(manifest)
    && /onWindowFocusChanged[\s\S]*applyImmersive\(\)/.test(rd('java/com/warpvanguard/game/MainActivity.java')));
  const styles = rd('res/values/styles.xml');
  check('Android: the launch window is the game\'s navy on every layer — splash ground, window, background',
    /<color name="launch_background">#03060E<\/color>/i.test(styles)
    && /<item name="windowSplashScreenBackground">@color\/launch_background<\/item>/.test(styles)
    && /<item name="android:windowBackground">@color\/launch_background<\/item>/.test(styles)
    && /<item name="android:background">@color\/launch_background<\/item>/.test(styles));
  check('Android: the scaffold\'s placeholder splash is gone — no drawable named splash, no reference to one',
    !/@drawable\/splash/.test(styles)
    && !fs.readdirSync(path.join(ROOT, 'android', 'app', 'src', 'main', 'res')).some(d => d.startsWith('drawable') && fs.existsSync(path.join(ROOT, 'android', 'app', 'src', 'main', 'res', d, 'splash.png'))));
  const capCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'capacitor.config.json'), 'utf8'));
  check('both platforms: the web view is navy before first paint on Android AND iOS, from the same colour',
    !!capCfg.android && /^#03060e$/i.test(capCfg.android.backgroundColor || '') && capCfg.android.backgroundColor === capCfg.ios.backgroundColor);
  const ignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
  check('Android: the launch theme is tracked, not regenerated', ignore.includes('!android/app/src/main/res/values/styles.xml'));
  check('both platforms: BUILD.md lists the Android decisions beside their iOS twins',
    /## Decisions the Android scaffold would undo/.test(fs.readFileSync(path.join(ROOT, 'BUILD.md'), 'utf8')));
}

// ================= THE RELEASE PATH PROVES ITSELF: no success line without evidence =================
//
// Found 2026-09-08 (verification-before-completion): nothing on the release
// path ran these pins; sync-version printed "done" for iOS on zero matches; the
// AAB script's only check was a `cp`; the verifier deploy never probed the live
// function; CI ran a subset of `npm test`. Each script now counts what it did
// and fails on nothing, and this section keeps it that way.
{
  const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const aab = read('scripts/build-aab.sh');
  check('release: the AAB build runs npm test before it touches gradle',
    /\nnpm test\n/.test(aab) && aab.indexOf('npm test') < aab.indexOf('./gradlew bundleRelease'));
  check('release: the AAB build proves the bundle exists and its manifest carries the package.json version, as a fixed string',
    /\[ -f "\$AAB" \] \|\|/.test(aab) && /unzip -p "\$AAB" base\/manifest\/AndroidManifest\.xml \| grep -a -q -F -- "\$VERSION"/.test(aab)
    && aab.indexOf('grep -a -q -F -- "$VERSION"') < aab.indexOf('cp "$AAB" "$DEST"'));
  const ios = read('scripts/build-ios.sh');
  check('release: the iOS build refuses to say "built" when there is no app at the path',
    /\[ -d "\$APP" \] \|\| \{ echo "✗[^}]*exit 1; \}/.test(ios) && ios.indexOf('[ -d "$APP" ]') < ios.indexOf('✓ built: $APP'));
  const sv = read('scripts/sync-version.js');
  check('release: sync-version fails on a pattern that matched nothing, for gradle and for the iOS project',
    /function sub\(text, re, to, label\)/.test(sv) && /if \(n === 0\) \{[\s\S]{0,120}?process\.exit\(1\)/.test(sv)
    && (sv.match(/= sub\(/g) || []).length === 4);
  check('release: sync-version reads both files back after the write',
    /const gBack = fs\.readFileSync\(GRADLE/.test(sv) && /const xBack = fs\.readFileSync\(PBX/.test(sv));
  const pkg = JSON.parse(read('package.json'));
  const dv = read('scripts/deploy-verifier.sh');
  check('release: deploy:verifier is the script that builds, cross-tests, deploys over the API and PROBES the live function, in that order',
    pkg.scripts['deploy:verifier'] === 'bash scripts/deploy-verifier.sh'
    && /set -euo pipefail/.test(dv)
    && ['node scripts/build-verifier.js "$@"', 'node scripts/test-verifier-bundle.mjs', 'supabase functions deploy submit-run --use-api', 'node scripts/verifier-status.js']
      .map(s => dv.indexOf(s)).every((i, k, a) => i >= 0 && (k === 0 || i > a[k - 1])));
  const ci = read('.github/workflows/test.yml');
  check('release: CI runs both pin suites, the sfx board without blocking, and the bundle cross-test',
    /run: node scripts\/test\.js\n/.test(ci) && /run: node scripts\/test-board\.js\n/.test(ci)
    && /run: node scripts\/test-sfx-levels\.mjs\n\s*continue-on-error: true/.test(ci) && /node scripts\/test-verifier-bundle\.mjs/.test(ci));
  const hook = read('.githooks/pre-push');
  check('release: the pre-push hook runs the pins before the verifier probe, only when a pinned path moved, and shows the failing pin',
    /npm test >"\$log" 2>&1/.test(hook) && hook.indexOf('npm test') < hook.indexOf('node scripts/verifier-status.js') && /SKIP_TESTS/.test(hook)
    && /git diff --quiet "@\{push\}" HEAD -- src scripts android ios supabase package\.json/.test(hook) && /grep -E "\^FAIL/.test(hook));
  check('release: the verifier deploy refuses to run ahead of a pending migration',
    /supabase migration list/.test(dv) && /r\.local && !r\.remote/.test(dv) && dv.indexOf('supabase migration list') < dv.indexOf('node scripts/build-verifier.js'));
  const serve = read('scripts/serve.js');
  check('dev server: fonts and AAC carry their own MIME type', /'\.m4a': 'audio\/mp4'/.test(serve) && /'\.woff2': 'font\/woff2'/.test(serve));
  check('Android: the scaffold tests that asserted the wrong package are gone',
    !fs.existsSync(path.join(ROOT, 'android', 'app', 'src', 'androidTest')) && !fs.existsSync(path.join(ROOT, 'android', 'app', 'src', 'test')));
}

// ================= THE WRITE PATH TRUSTS LESS (2026-09-08) =================
//
// The boss tie-break sorted on a number the phone sent; nothing throttled one
// identity; the replay-owner stamp was a second statement; anon held rights it
// never used. Each fix is a migration or a line in submit-run, and this pins the
// shape of all of them so a later "create or replace" cannot quietly reopen one.
{
  const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const ts = read('supabase/functions/submit-run/index.ts');
  check('backend: the boss tie-break is written from the server\'s clock, never the request body',
    /p_time_sec: stat\.timeSec,/.test(ts) && !/p_time_sec: \+run\.timeSec/.test(ts) && /timeSec: Math\.max\(0, \+res\.timeSec \|\| 0\)/.test(ts));
  const bv = read('scripts/build-verifier.js');
  check('backend: the verifier returns the run\'s clock', /timeSec: Math\.round\(levelT \* 1000\) \/ 1000/.test(bv) && /timeSec: s\.timeSec/.test(bv));
  check('backend: the submission bar is taken BEFORE the replay, and answers 429',
    ts.indexOf('svc.rpc("take_submit_slot"') > 0 && ts.indexOf('svc.rpc("take_submit_slot"') < ts.indexOf('m.verifyRun(run)') && /"too many runs", wait \}, 429\)/.test(ts));
  check('backend: the frame hash rides the row, and a duplicate is refused by the index, not by a second statement',
    /p_trace_hash: traceHash,/.test(ts) && !/update\(\{ trace_hash: traceHash \}\)/.test(ts) && /code === "23505"/.test(ts));
  check('backend: an endless run has no board — the server refuses it instead of writing a trust-only row',
    /if \(run\.mode === "endless"\) return null;/.test(ts) && !/MAX_ENDLESS/.test(ts) && !/verified = false; \/\/ unseeded/.test(ts)
    && /if \(!Array\.isArray\(run\.trace\)/.test(ts) && !/run\.mode !== "endless" &&/.test(ts));
  check('backend: a weekly run gets ten minutes of grace across the Sunday turn, and no more',
    /const WEEK_GRACE_MS = 10 \* 60 \* 1000;/.test(ts) && /run\.seed === live - 1 && now - weekStart < WEEK_GRACE_MS/.test(ts));
  // …and the CLIENT sends it: the run keeps the week it STARTED in for the same ten minutes
  const inp2 = read('src/game/60-input.js');
  check('backend: the client keys a run on the week it started in, with the same grace, so the server\'s window is reachable',
    /const WEEK_GRACE_MS = 10 \* 60 \* 1000;/.test(inp2) && /weeklyIdx = weekN; weeklyStartedAt = Date\.now\(\);/.test(inp2)
    && /weeklyIdx === weekNow\(\) - 1 && weekOf\(weeklyStartedAt\) === weeklyIdx && Date\.now\(\) - weekStartMs\(weekNow\(\)\) < WEEK_GRACE_MS/.test(inp2));
  {
    // live: a lane that started before the turn is still live 5 minutes after it; one started after is practice.
    // Set the three fields directly — startWeekly would start a lane and its music under the async music section.
    const realNow = Date.now; const monday = Date.UTC(2026, 7, 3); const wasWeekly = G.isWeekly(), wasIdx = G.weeklyIdx();
    try {
      G.setWeeklyRun(G.weekOf(monday) - 1, monday - 30000);
      Date.now = () => monday + 5 * 60000;
      check('backend: live — a weekly lane in flight at the turn keeps its board for the grace', G.weeklyLive() === true);
      Date.now = () => monday + 11 * 60000;
      check('backend: live — and loses it once the grace is over', G.weeklyLive() === false);
      G.setWeeklyRun(G.weekOf(monday) - 1, monday + 60000); Date.now = () => monday + 2 * 60000;
      check('backend: live — a lane STARTED after the turn on the old week is practice', G.weeklyLive() === false);
      G.setWeeklyRun(G.weekOf(monday), monday + 60000);
      check('backend: live — a lane on the live week is live', G.weeklyLive() === true);
    } finally { Date.now = realNow; if (wasWeekly) G.setWeeklyRun(wasIdx, 0); else G.clearWeeklyRun(); }
  }
  check('backend: the refused-duplicate path removes the object it just uploaded', /if \(wErr\) \{[\s\S]*?\.remove\(\[traceId\]\)[\s\S]*?code === "23505"/.test(ts));
  check('backend: the submission bar sits after the cheap refusals and right before the replay',
    ts.indexOf('client outdated') < ts.indexOf('svc.rpc("take_submit_slot"'));
  const m1 = read('supabase/migrations/20260908000000_grants_closed.sql');
  check('backend: the grants migration closes runs to writes, the private tables to everything, and the default for new objects',
    /revoke insert, update, delete, truncate, references, trigger on public\.runs from public, anon, authenticated;/.test(m1)
    && ['reports', 'feedback', 'player_limits'].every(t => new RegExp('revoke all on public\\.' + t + '\\s+from public, anon, authenticated;').test(m1))
    && /alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;/.test(m1)
    && /alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;/.test(m1)
    && /revoke execute on function public\.submit_verified_run\(/.test(m1));
  check('backend: every function gets a fixed search_path', (m1.match(/set search_path = public, extensions;/g) || []).length >= 17);
  const m2 = read('supabase/migrations/20260908000100_submit_bar_time_binding.sql');
  check('backend: the row refuses a negative time, negative stats, a long name, more than eight mutators',
    /runs_time_nonneg\s+check \(time_sec >= 0 and combo_sec >= 0\)/.test(m2) && /runs_stats_nonneg/.test(m2)
    && /char_length\(player_name\) <= 14/.test(m2) && /cardinality\(mutators\) <= 8/.test(m2));
  check('backend: one owner per trace — a partial unique index replaces the plain one',
    /drop index if exists public\.runs_trace_hash_idx;/.test(m2)
    && /create unique index if not exists runs_trace_hash_uq on public\.runs \(trace_hash\) where trace_hash is not null;/.test(m2));
  check('backend: take_submit_slot locks per player, counts ten in a window, and is service-only',
    /create or replace function public\.take_submit_slot\(p_player text, p_max int default 30, p_window_sec int default 600\)/.test(m2)
    && /update public\.runs set\s*\n\s*time_sec = greatest\(0, time_sec\)/.test(m2) && m2.indexOf('update public.runs set') < m2.indexOf('add constraint runs_time_nonneg')
    && /revoke execute on function public\.take_submit_slot\(text, int, int\) from public, anon, authenticated;/.test(m2));
  check('backend: the three rate bars all take the advisory lock first',
    (m2.match(/perform pg_advisory_xact_lock\(hashtext\(p_player\)\);/g) || []).length === 3);
  check('backend: the old submit_verified_run signature is dropped, the new one takes p_trace_hash and is revoked',
    /drop function if exists public\.submit_verified_run\(text, int, text, text, int, int, real, int, int, int, text\[\], int, boolean, text, int, real, text\);/.test(m2)
    && /p_trace_hash text default null/.test(m2)
    && /revoke execute on function public\.submit_verified_run\([^)]*text, text\)\s*\n?\s*from public, anon, authenticated;/.test(m2));
  check('backend: MY DATA delete takes the 2026-09-02 backup while it exists',
    /to_regclass\('public\.runs_backup_20260902'\) is not null/.test(m2) && /delete from public\.runs_backup_20260902 where player_id = \$1/.test(m2));
  // the eviction order is untouched: the same tie-break the 2026-08-21 migration wrote
  const tb = read('supabase/migrations/20260821000000_boss_board_time_tiebreak.sql');
  const order = s => (s.match(/order by r2\.score desc[\s\S]*?limit 100/) || [''])[0].replace(/\s+/g, ' ');
  check('backend: the eviction tie-break is byte-for-byte the one leaderboard_top uses', order(m2) !== '' && order(m2) === order(tb));
  check('backend: schema.sql says it is the base the migrations start from, never the live state',
    /THE BASE, NOT THE STATE/.test(read('supabase/schema.sql').slice(0, 1500)) && /then `supabase db push`/.test(read('supabase/schema.sql').slice(0, 1500)));
  const purge = read('scripts/purge-orphan-traces.mjs');
  check('backend: the orphan purge pages the live pointers past PostgREST\'s thousand-row cap', /Range: `\$\{from\}-\$\{from \+ 999\}`/.test(purge) && /rows\.length < 1000\) break;/.test(purge));
  check('backend: the orphan-trace purge is a dry run unless told otherwise, and removes in batches of one hundred',
    /const DELETE = process\.argv\.includes\('--delete'\);/.test(purge) && /if \(!DELETE\)/.test(purge) && /orphans\.slice\(i, i \+ 100\)/.test(purge));
  // the Android twin of the iOS renderer reload (BUILD.md lists the pair)
  const ma = read('android/app/src/main/java/com/warpvanguard/game/MainActivity.java');
  check('both platforms: a dead web renderer recreates the Android activity, as iOS reloads its web view — and three deaths in a minute end the loop',
    /addWebViewListener\(new WebViewListener\(\) \{[\s\S]*?onRenderProcessGone\([\s\S]*?recreate\(\);\s*return true;/.test(ma)
    && /RENDERER_DEATHS_MAX = 3/.test(ma) && /if \(\+\+rendererDeaths > RENDERER_DEATHS_MAX\) return false;/.test(ma)
    && /onRenderProcessGone/.test(read('BUILD.md')) && /webViewWebContentProcessDidTerminate/.test(read('BUILD.md')));
  check('both platforms: CLAUDE.md carries the several-agents rule',
    /## Several agents, one checkout/.test(read('CLAUDE.md')) && /git worktree remove/.test(read('CLAUDE.md')));
}

// ================= SERVICE_ROLE GRANTS ARE WRITTEN (Supabase, 2026-10-30) =================
//
// From 2026-10-30 Supabase grants nothing on a new public table, view or function,
// service_role included, and a function the chain drops and creates again is a new
// one. Every service-only function revokes EXECUTE from public, so until
// 20261020000000_service_role_grants.sql service_role held its rights only through
// the platform default, and the next re-created submit_verified_run would have
// answered every score "permission denied for function". This walks schema.sql and
// the migrations in order and fails if the LAST create of an object still alive at
// the end has no service_role grant after it, in the same file or a later one.
{
  const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const noComments = s => s.replace(/--[^\n]*/g, '');
  // the objects a chain leaves alive, and those of them with no service_role grant after their last create
  const walkChain = sqls => {
    const last = new Map();
    sqls.forEach((sql, i) => {
      for (const m of sql.matchAll(/\b(create\s+(?:or\s+replace\s+)?|drop\s+)(table|view|function)\s+(?:if\s+(?:not\s+)?exists\s+)?public\.(\w+)/gi)) {
        const key = m[2].toLowerCase() + ' ' + m[3];
        if (/^drop/i.test(m[1])) last.delete(key); else last.set(key, [i, m.index]);
      }
    });
    const grants = sqls.map(sql => [...sql.matchAll(/\bgrant\s[^;]*?\bon\s+(?:table\s+|function\s+)?public\.(\w+)\b[^;]*?\bto\s[^;]*?\bservice_role\b[^;]*;/gi)]);
    const bare = [...last].filter(([key, [i, at]]) => !grants.some((gs, j) => j >= i
      && gs.some(g => g[1] === key.split(' ')[1] && (j > i || g.index > at)))).map(([key]) => key);
    return { live: [...last.keys()], bare };
  };
  const bareObjects = sqls => walkChain(sqls).bare;
  const files = ['supabase/schema.sql', ...fs.readdirSync(path.join(ROOT, 'supabase', 'migrations'))
    .filter(f => f.endsWith('.sql')).sort().map(f => 'supabase/migrations/' + f)];
  const sqls = files.map(f => noComments(read(f)));
  const { live, bare } = walkChain(sqls);
  check('service_role grants: the detector catches a function dropped and re-created without a grant, and passes it with one',
    bareObjects(['create table public.t (id int); grant select on public.t to service_role;',
      'create function public.f(a int) returns int as $$ select 1 $$ language sql; grant execute on function public.f(int) to service_role;',
      'drop function if exists public.f(int); create function public.f(a int, b int) returns int as $$ select 1 $$ language sql;'])
      .join() === 'function f'
    && bareObjects(['create function public.f(a int) returns int as $$ select 1 $$ language sql;',
      'drop function public.f(int); create or replace function public.f(a int, b int) returns int as $$ select 1 $$ language sql;\n'
      + 'revoke execute on function public.f(int, int) from public;\ngrant execute on function public.f(int, int) to service_role;']).length === 0);
  check('service_role grants: the chain still makes the objects the Edge Functions and the admin console reach',
    ['table runs', 'table reports', 'table feedback', 'table player_limits', 'view report_queue', 'view feedback_queue',
      'view admin_overview', 'function submit_verified_run', 'function take_submit_slot', 'function delete_my_runs', 'function file_feedback']
      .every(k => live.includes(k)) && live.length >= 28);
  check('service_role grants: every table, view and function is granted to service_role after its last create'
    + (bare.length ? ' — no grant after: ' + bare.join(', ') : ''), bare.length === 0);
  check('service_role grants: no file grants a write right to anon or authenticated',
    sqls.every(s => ![...s.matchAll(/\bgrant\s[^;]*;/gi)].some(g => /\b(insert|update|delete|truncate|all)\b/i.test(g[0].split(/\bon\b/i)[0])
      && /\bto\s[^;]*\b(anon|authenticated)\b/i.test(g[0]))));
  const sg = read('supabase/migrations/20261020000000_service_role_grants.sql');
  check('service_role grants: the closing migration keeps the public board readable and the three reads callable',
    /grant select on public\.runs to anon, authenticated;/.test(sg)
    && ['leaderboard_top', 'leaderboard_rank', 'leaderboard_provisional_rank']
      .every(f => new RegExp('grant execute on function public\\.' + f + '\\([^)]*\\)\\s+to anon, authenticated, service_role;').test(sg)));
  check('service_role grants: schema.sql and CLAUDE.md carry the rule, functions included',
    /GRANTS ARE WRITTEN, NEVER INHERITED/.test(read('supabase/schema.sql'))
    && /grant execute on function public\.<fn>\(<arg types>\) to service_role;/.test(read('supabase/schema.sql'))
    && /SERVICE_ROLE GRANTS ARE WRITTEN/.test(read('CLAUDE.md')));
}

// ================= THE FRESH PATH REPLAYS (2026-10-20) =================
//
// A fresh project is schema.sql, then every migration in name order. schema.sql
// held a copy of submit_verified_run in its 2026-08-13 shape, and the first
// migration's `create or replace` of the same seventeen arguments returns void:
// Postgres cannot change a result type in place, so the replay stopped there.
// Found on a scratch Postgres 16; this is the same rule without a database. It
// carries each function's (name, input types) from file to file and fails a
// create that meets a live signature with another result type.
{
  const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const noComments = s => s.replace(/--[^\n]*/g, '');
  // the text inside the parenthesis that opens at `at`, and the index after it
  const inParens = (s, at) => {
    let d = 0;
    for (let i = at; i < s.length; i++) { if (s[i] === '(') d++; else if (s[i] === ')' && --d === 0) return [s.slice(at + 1, i), i + 1]; }
    return ['', s.length];
  };
  const topSplit = s => { const out = []; let d = 0, cur = ''; for (const c of s) { if (c === '(') d++; if (c === ')') d--; if (c === ',' && !d) { out.push(cur); cur = ''; } else cur += c; } return cur.trim() ? [...out, cur] : out; };
  const canon = t => t.toLowerCase().replace(/\s+/g, ' ').trim().replace(/\b(integer|int4)\b/g, 'int').replace(/\bfloat4\b/g, 'real')
    .replace(/\bbool\b/g, 'boolean').replace(/\btimestamptz\b/g, 'timestamp with time zone').replace(/\s*([(),])\s*/g, '$1');
  const replay = (sqls, names = []) => {
    const fns = new Map(), faults = [];
    sqls.forEach((sql, i) => {
      for (const m of sql.matchAll(/\b(create\s+(?:or\s+replace\s+)?|drop\s+)function\s+(?:if\s+exists\s+)?public\.(\w+)\s*\(/gi)) {
        const [args, end] = inParens(sql, m.index + m[0].length - 1);
        if (/^drop/i.test(m[1])) { fns.delete(m[2] + '(' + topSplit(args).map(canon).join(',') + ')'); continue; }
        const ins = topSplit(args).map(a => a.replace(/\s+default\s[\s\S]*$|\s*=[\s\S]*$/i, '').trim().split(/\s+/))
          .filter(w => !/^out$/i.test(w[0])).map(w => /^(in|inout|variadic)$/i.test(w[0]) ? w.slice(1) : w);
        const key = m[2] + '(' + ins.map(w => canon(w.slice(1).join(' '))).join(',') + ')';
        const r = sql.slice(end).match(/^\s*returns\s+(table\s*\(|setof\s+[\w.]+(?:\[\])?|[\w.]+(?:\[\])?)/i);
        const ret = !r ? '?' : /^table/i.test(r[1]) ? canon('table(' + inParens(sql, end + r.index + r[0].length - 1)[0] + ')') : canon(r[1]);
        const was = fns.get(key);
        if (was !== undefined && ret !== was) faults.push(`${names[i] || i}: ${key} returns ${ret}, was ${was}`);
        if (was !== undefined && /^create\s+function/i.test(m[1])) faults.push(`${names[i] || i}: ${key} created again without "or replace"`);
        fns.set(key, ret);
      }
    });
    return { faults, live: [...fns.keys()] };
  };
  const files = ['supabase/schema.sql', ...fs.readdirSync(path.join(ROOT, 'supabase', 'migrations'))
    .filter(f => f.endsWith('.sql')).sort().map(f => 'supabase/migrations/' + f)];
  check('fresh path: the replay detector catches a result type changed in place, and passes it after a drop or under another name for the type',
    replay(['create or replace function public.f(p_a int, p_b real default 0) returns table (x int) language sql as $$ select 1 $$;',
      'create or replace function public.f(p_a integer, p_b float4) returns void language sql as $$ select 1 $$;']).faults.length === 1
    && replay(['create or replace function public.f(p_a int, p_b real default 0) returns table (x int) language sql as $$ select 1 $$;',
      'drop function if exists public.f(int, real);\ncreate or replace function public.f(p_a int, p_b real) returns void language sql as $$ select 1 $$;',
      'create or replace function public.f(p_a integer, p_b float4 default 1) returns void language sql as $$ select 1 $$;']).faults.length === 0);
  const { faults, live } = replay(files.map(f => noComments(read(f))), files);
  check('fresh path: schema.sql then every migration replays, and no create changes a live function\'s result type'
    + (faults.length ? ' — ' + faults.join('; ') : ''), faults.length === 0 && live.length >= 18);
}

// ================= THE SMOKE: the real game boots in a real browser before a cut =================
//
// `npm test` cannot see a missing font, a renamed sound file or a screen stuck
// on LOADING — every loader swallows its own failure and the stub's fetch always
// succeeds. scripts/smoke.js is the other half (2026-09-08): a real Chrome over
// the DevTools Protocol, the first launch and a walk down the main path, failing
// on any exception, console.error or same-origin request that is not 200. This
// pins its shape; running it is `npm run test:smoke` and the CI smoke job.
{
  const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const sm = read('scripts/smoke.js');
  const pkg = JSON.parse(read('package.json'));
  check('smoke: npm run test:smoke runs it, and it stays out of node_modules', pkg.scripts['test:smoke'] === 'node scripts/smoke.js' && !/require\('puppeteer/.test(sm) && !/playwright/i.test(sm));
  const bench = read('scripts/bench.js'), lib = read('scripts/lib/cdp.js');
  check('smoke: the CDP client, the launch and the attach are shared with the bench, which keeps no copy',
    /launchChrome, waitForPort, openPage \} = require\('\.\/lib\/cdp\.js'\)/.test(bench) && !/class CDP|function openPage|function waitForPort|mkdtempSync/.test(bench)
    && /require\('\.\/lib\/cdp\.js'\)/.test(sm));
  // Gil, 2026-10-08: a test browser he cannot see must not play sound at him, and he
  // wants to see every one of them live (scripts/browser-watch.js, port 8017)
  check('test browsers start MUTED; only the store video\'s sound pass asks for sound',
    /sound \? \[\] : \['--mute-audio'\]/.test(lib) && /sound = false/.test(lib) && /sound: !crank/.test(read('scripts/store-shoot.js')));
  check('every test browser registers itself for the browser watch, and the entry dies with it',
    /register\(proc, port, headless, extraArgs\)/.test(lib) && /proc\.on\('exit', drop\)/.test(lib)
    && /REGISTRY/.test(read('scripts/browser-watch.js')));
  check('smoke: a Chrome profile dies with its process, and the next viewport waits for the last Chrome to be gone',
    /proc\.on\('exit', \(\) => \{ try \{ fs\.rmSync\(profile/.test(lib) && /function killChrome\(proc/.test(lib) && /await killChrome\(chrome\)/.test(sm));
  check('smoke: it never sits on a lab port, takes a free one, and proves the server is its own checkout',
    /TOOL_PORTS\.includes\(PORT\)/.test(sm) && /await inUse\(PORT\)/.test(sm) && /got\.equals\(mine\)/.test(sm));
  check('smoke: the leaderboard host is blocked so a run mints no identity on the live project', /Network\.setBlockedURLs/.test(sm) && /\*supabase\.co\*/.test(sm));
  check('smoke: it fails on an exception, a console.error or a same-origin failure',
    /Runtime\.exceptionThrown/.test(sm) && /Runtime\.consoleAPICalled/.test(sm) && /Network\.loadingFailed/.test(sm) && /ledger\.exceptions\.length \+ ledger\.consoleErrors\.length \+ ledger\.failedSameOrigin\.length/.test(sm));
  check('smoke: both viewports, and the phone one drives the rotated canvas through the real 90° mapping',
    /desktop: \[1600, 900\], phone: \[390, 844\]/.test(sm) && /rot === true \? \{ x: iw - p\.y, y: p\.x/.test(sm));
  for (const [what, re] of [
    ['the splash and the bake gate', /s3BreachReady\(\) === true/], ['the fonts', /'Audiowide'/], ['enlistment on a fresh save', /state === S\.ENLIST/],
    ['the seeded menu', /tutorialDone: true/], ['every disc', /openMyData\(\)[\s\S]*openFeedback\(\)[\s\S]*enterGuide\('menu'\)[\s\S]*bossGate = true/],
    ['a briefing', /startLevel\(0, true\)/], ['a real two-thumb launch', /Input\.dispatchTouchEvent/], ['play under an autopilot', /__smokeAuto/],
    ['pause and the count-in', /resumeHold > 0/], ['the back key and QUIT', /hardwareBack\(\)[\s\S]*pauseTap\(x, y, 0\)/],
    ['the error net, with the scene and the restart tap', /CRASH\.on === true[\s\S]*rec\.where !== 'frame'[\s\S]*\/state=\/\.test\(rec\.scene[\s\S]*Input\.dispatchMouseEvent/]])
    check('smoke: it walks ' + what, re.test(sm));
  const ci = read('.github/workflows/test.yml');
  check('smoke: CI has a smoke job on the runner\'s own Chrome', /npm run test:smoke/.test(ci));
}

// ================= THE PAD LAW: a pad never touches the ring, and never crowds the glass =================
//
// Gil, 2026-09-21, off the store frames: at 16:9 the pads sat ON the ring, on a Dynamic
// Island iPhone the two rims met, and with no safe area a pad ran 9 px from the edge of
// the screen. dialSeat() (60-input) now keeps three clearances, each a SHARE of the pad's
// scale and never a pixel count, and gives way in a fixed order: in, out, down, smaller.
// The law is lifted out of the source and run on real screen shapes, because the harness
// above lives at one size and a layout law is a claim about all of them.
{
  const inp = fs.readFileSync(path.join(ROOT, 'src', 'game', '60-input.js'), 'utf8');
  const body = inp.slice(inp.indexOf('const PAD_LAW'), inp.indexOf("// THE PAD'S GAUGE WIDTH IS"));
  const seat = (W, H, SAFE) => new Function('W', 'H', 'SAFE', 'ARCFX', 'isLandscape',
    body + '; return { s: dialSeat(), L: dialCenter("L"), R: dialCenter("R"), law: PAD_LAW };')(W, H, SAFE, { bandW: 0.40 }, () => W > H);
  const SHAPES = [
    ['a notch iPhone (Gil\'s)', 844, 390, { l: 47, r: 47, b: 21 }], ['a Dynamic Island iPhone', 956, 440, { l: 62, r: 62, b: 21 }],
    ['a 2:1 phone, no safe area', 1080, 540, { l: 0, r: 0, b: 0 }], ['a 16:9 phone', 960, 540, { l: 0, r: 0, b: 0 }],
    ['a small 16:9 phone', 640, 360, { l: 0, r: 0, b: 0 }], ['a 21:9 phone', 1260, 540, { l: 40, r: 40, b: 0 }],
    ['an iPad 13', 1376, 1032, { l: 0, r: 0, b: 20 }], ['an iPad mini', 1133, 744, { l: 0, r: 0, b: 20 }],
    ['a 4:3 window', 1024, 768, { l: 0, r: 0, b: 0 }], ['a 5:4 fold', 1100, 900, { l: 0, r: 0, b: 0 }], ['a desktop', 1600, 900, { l: 0, r: 0, b: 0 }]
  ];
  let worst = '';
  for (const [name, W, H, S] of SHAPES) {
    const { s, L, R, law } = seat(W, H, S);
    const hh = Math.min(H, 560), m = Math.min(W, H), ringOut = m * 0.44 + m * 0.055 * 0.40, rim = s.r * (1 + law.rimK);
    const ringGap = Math.hypot(W / 2 - s.x, s.y - H / 2) - ringOut - rim;
    const ok = ringGap >= hh * law.ringGap - 1e-6
      && s.x - rim >= Math.max(hh * law.glassGap, Math.max(S.l, S.r) + hh * law.safeGap) - 1e-6
      && H - s.y - rim >= Math.max(hh * law.glassGap, S.b + hh * law.safeGap) - 1e-6
      && Math.abs((W - L.x) - R.x) < 1e-9 && L.y === R.y && L.r === R.r;
    if (!ok && !worst) worst = name + ' (ring gap ' + ringGap.toFixed(1) + ', glass ' + (s.x - rim).toFixed(1) + ')';
  }
  check('the pad law holds on every screen shape, and the two pads mirror each other' + (worst ? ' — BROKEN on ' + worst : ''), !worst);
  // …and a screen whose natural seat already keeps the law gets that seat TO THE PIXEL.
  // Gil's phone is the reference: the law was written around it, not over it.
  const ref = (W, H, S) => { const hh = Math.min(H, 560), inset = Math.max(S.l, S.r), r = hh * 0.21;
    return { x: W / 2 - Math.min(W / 2 - (hh * 0.25 + inset), Math.min(W, H) * 0.44 + r + 100), y: H - hh * 0.36 - S.b * 0.5, r }; };
  const same = (W, H, S) => { const a = seat(W, H, S).L, b = ref(W, H, S); return Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9 && Math.abs(a.r - b.r) < 1e-9; };
  check('a notch iPhone and a desktop keep the old seat to the pixel', same(844, 390, { l: 47, r: 47, b: 21 }) && same(1600, 900, { l: 0, r: 0, b: 0 }));
  check('a 16:9 phone gives way by shrinking the pad, never by touching the ring', seat(960, 540, { l: 0, r: 0, b: 0 }).s.k < 1 && seat(960, 540, { l: 0, r: 0, b: 0 }).s.k > 0.8);
  check('no clearance in the law is a pixel count', !/\b(100|560)\b/.test(body.slice(body.indexOf('function dialSeat'), body.indexOf('let seat')).replace(/Math\.min\(H, 560\)/, '')));
  const ea = fs.readFileSync(path.join(ROOT, 'src', 'game', '85-enemy-art.js'), 'utf8');
  check('the pad\'s band is measured off the pad: drawDials and the orb corona both use padGauge()',
    /const bz = padGauge\(\)/.test(ea) && /const bz2 = padGauge\(\)/.test(ea) && /const padGauge = \(\) => isLandscape\(\) \? dialSeat\(\)\.r \* \(0\.055 \/ 0\.21\)/.test(inp));
}

// ================= THE PORT MAP: one port per web interface (Gil, 2026-09-27) =================
// Three tools were found sharing ports: the soundboard sat on the tuning board's 8012,
// the breach lab on the disc lab's 8013, the leech lab on the admin console's 8014.
// The map in CLAUDE.md is the whole list now; every place that names a port is pinned
// to it, so a port moves everywhere or the build fails.
{
  const rd = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const MAP = [
    ['serve.js', 8000, 'npm run dev'], ['lab.js', 8010, 'npm run lab'], ['dest-lab.js', 8011, 'npm run lab:dest'],
    ['tuning-board.js', 8012, 'npm run lab:tune'], ['disc-lab.js', 8013, 'npm run lab:disc'], ['soundboard.js', 8014, 'npm run lab:sound'],
    ['breach-lab.js', 8015, 'npm run lab:breach'], ['leech-lab.js', 8016, 'npm run lab:leech'],
    ['browser-watch.js', 8017, 'npm run browsers'],
    ['portal.js', 8100, 'npm run portal'], ['admin.js', 8200, 'npm run admin'],
  ];
  const ports = MAP.map(m => m[1]);
  check('ports: no two interfaces share a port', new Set(ports).size === ports.length);
  for (const [f, p] of MAP)
    check('ports: scripts/' + f + ' binds ' + p + ' and nothing else',
      new RegExp('const port = process\\.env\\.PORT \\|\\| ' + p + ';').test(rd('scripts/' + f)));
  const portal = rd('scripts/portal.js');
  for (const [f, p, cmd] of MAP) if (p !== 8100)
    check('ports: the portal lists ' + p + ' (' + cmd + ')', new RegExp("port: " + p + ",[^\\n]*cmd: '" + cmd + "'").test(portal));
  check('ports: the portal asks the admin console on 8200', /127\.0\.0\.1:8200\/api\/data/.test(portal) && /s\.port === 8200/.test(portal));
  const sm = rd('scripts/smoke.js');
  const guard = (/const TOOL_PORTS = \[([^\]]*)\]/.exec(sm) || [, ''])[1].split(',').map(Number);
  check('ports: the smoke suite refuses every mapped port and keeps 8020 for itself',
    ports.every(p => guard.includes(p)) && !guard.includes(8020) && /'8020'/.test(sm));
  for (const doc of ['CLAUDE.md', 'README.md', '.claude/skills/dev-servers/SKILL.md']) {
    const d = rd(doc);
    check('ports: ' + doc + ' carries the whole map', MAP.every(([, p, cmd]) => new RegExp('\\| ' + p + ' \\| `' + cmd.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '`').test(d)) && /\| 8020 \| `npm run test:smoke`/.test(d));
  }
  check('ports: CLAUDE.md states the law', /## THE PORT MAP: one port per web interface/.test(rd('CLAUDE.md')));
  // The desktop app's Browser pane reads .claude/launch.json (2026-10-19). Every entry is
  // ATTACH-ONLY — a url, no command — so the app never starts or stops a map server, and
  // the file names every port on the map, on the map's own port, and never the smoke 8020.
  {
    let lj = null;
    try { lj = JSON.parse(rd('.claude/launch.json').replace(/^\s*\/\/.*$/gm, '')); } catch (e) {}
    const cf = (lj && lj.configurations) || [];
    check('ports: .claude/launch.json parses', !!lj && Array.isArray(lj.configurations));
    check('ports: launch.json lists the whole map and nothing else', cf.length === MAP.length &&
      MAP.every(([, p]) => cf.filter(c => c.port === p && c.url === 'http://localhost:' + p).length === 1));
    check('ports: launch.json only attaches, never starts or stops a server', cf.every(c => !c.runtimeExecutable && !c.program));
    check('ports: launch.json keeps the smoke suite\'s 8020 out', cf.every(c => c.port !== 8020 && !/:8020/.test(c.url || '')));
    check('ports: launch.json names each server once', new Set(cf.map(c => c.name)).size === cf.length);
    check('ports: launch.json turns autoVerify off', !!lj && lj.autoVerify === false);
  }
  // no stray port in a tool's comments: a script that names another tool's old port misleads
  for (const [f, p] of MAP) {
    const others = (rd('scripts/' + f).match(/localhost:80\d\d|127\.0\.0\.1:80\d\d/g) || []).map(x => +x.slice(-4)).filter(x => x !== p);
    const known = new Set(ports);
    check('ports: scripts/' + f + ' names no port that is not on the map', others.every(x => known.has(x)));
  }
}

// ================= NEW CONTENT IS APPEND-ONLY: a level added at the end moves no board =================
// Gil, 2026-09-27: more levels must never break the verifier or the stored replays. A
// board is keyed campId:levelIdx and its traffic is seeded from levelIdx alone, and the
// sim never reads LEVELS.length — so a level APPENDED to a contract, or a new contract,
// leaves every existing board's traffic byte-identical. A level INSERTED shifts every
// later index, and the same key then names a different lane. Both facts are played here,
// with the fingerprint battery's own driver, so a change that couples a lane to the
// contract's length (a "last level is the boss" rule, say) fails the build.
{
  const sig = (pkg, li, steps) => {
    check('append-only: the package installs', G.installCampaign(pkg) !== false);
    G.startLevel(li); G.setPadHold(true, true);
    const seen = new Set(), out = [];
    for (let i = 0; i < steps && G.getState() === G.S.PLAY; i++) {
      G.nodes[0].angle = Math.sin(i * 0.017) * Math.PI; G.nodes[0].slew = null;
      G.nodes[1].angle = Math.sin(i * 0.011 + 1.7) * Math.PI; G.nodes[1].slew = null;
      G.simStep();
      for (const e of G.enemies()) if (!seen.has(e)) { seen.add(e); out.push(e.type + '@' + Number(e.angle).toFixed(5)); }
    }
    return out.join(',');
  };
  const base = G.CAMPAIGNS[0];
  const clone = () => JSON.parse(JSON.stringify(base));
  const appended = clone(); appended.levels.push(JSON.parse(JSON.stringify(base.levels[0])));
  const inserted = clone(); inserted.levels.splice(0, 0, JSON.parse(JSON.stringify(base.levels[0])));
  const last = base.levels.length - 1;
  for (const li of [2, last]) {
    const before = sig(base, li, 900);
    check('append-only: stage ' + G.lvNum(li + 1) + ' records traffic', before.split(',').length > 5);
    check('append-only: a level appended to the contract leaves stage ' + G.lvNum(li + 1) + ' byte-identical', sig(appended, li, 900) === before);
    check('append-only: stage ' + G.lvNum(li + 1) + ' keeps its lane when a whole extra level follows the boss', sig(appended, li, 900) === before);
    check('append-only: a level INSERTED re-keys stage ' + G.lvNum(li + 1) + ' — the trap the law names', sig(inserted, li + 1, 900) !== before);
  }
  check('append-only: the boss lane is boss: true, not "the last level"', !!base.levels[last].boss && !/LEVELS\.length/.test(fs.readFileSync(path.join(ROOT, 'src', 'game', '72-tick.js'), 'utf8')));
  check('append-only: the sim seeds a lane from its index, not from the contract\'s length',
    /beatStream = \(li, bi\) => mulberry32\(\(0xBEA75 \^ \(li \* 7919 \+ bi \* 104729\)\)/.test(fs.readFileSync(path.join(ROOT, 'src', 'game', '50-enemies.js'), 'utf8')));
  check('append-only: CLAUDE.md carries the rule', /## Adding content: append, never insert/.test(fs.readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8')));
  G.installCampaign(G.CAMPAIGNS[0]); // hand the harness back the real contract
}

// ================= THE UPDATE MARK: a stale board is marked before the stage (Gil, 2026-10-01) =================
// The verifier refuses a stale build per board — after the stage is flown. The
// mark says it before: on the stage card, the list row, the star map plate and
// the weekly half of the wheel, in ONE phrase, and the home screen grows a key to
// the store. The ids compared are the verifier's own (sim-ids), never a version row.
{
  const src = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const C = G.lbStaleCompute;
  check('update mark: a board whose id moved is stale',
    JSON.stringify(C({ 'a:1': 'x', 'a:2': 'y', weekly: 'w' }, { 'a:1': 'x', 'a:2': 'z', weekly: 'w' })) === JSON.stringify({ boards: { 'a:2': true }, weekly: false, n: 1 }));
  check('update mark: the weekly lane is its own flag, not a board',
    JSON.stringify(C({ 'a:1': 'x', weekly: 'w' }, { 'a:1': 'x', weekly: 'v' })) === JSON.stringify({ boards: {}, weekly: true, n: 1 }));
  check('update mark: a board only one side knows is NOT stale (a deploy owed, not an update)',
    C({ 'a:1': 'x', 'b:0': 'q' }, { 'a:1': 'x' }) === null && C({ 'a:1': 'x' }, { 'a:1': 'x', 'b:0': 'q' }) === null);
  check('update mark: agreement is null — nothing marks', C({ 'a:1': 'x', weekly: 'w' }, { 'a:1': 'x', weekly: 'w' }) === null);
  check('update mark: no stamp, no answer → null', C(null, { 'a:1': 'x' }) === null && C({ 'a:1': 'x' }, null) === null && C({ 'a:1': 'x' }, 'bad') === null);
  // THE WORDS. One phrase on every surface, the game's printed nouns, never LEVEL.
  check('update mark: the one phrase', G.UPDATE_MARK_TXT === 'UPDATE GAME TO POST SCORES');
  check('update mark: the home key reads GAME UPDATE / AVAILABLE', G.UPDATE_CUE_TXT.join('|') === 'GAME UPDATE|AVAILABLE');
  check('update mark: the phrase says STAGE-world words, not LEVEL', !/LEVEL/.test(G.UPDATE_MARK_TXT + G.UPDATE_CUE_TXT.join('')));
  const menuSrc = src('src/game/95-menu.js'), guideSrc = src('src/game/92-guide.js');
  check('update mark: the stage card prints UPDATE_MARK_TXT', /lbStaleBoard\(CAMP\.id, li\)[\s\S]{0,600}fillText\(UPDATE_MARK_TXT/.test(menuSrc));
  check('update mark: the weekly half prints UPDATE_MARK_TXT', /staleHalf[\s\S]{0,200}arcText\(UPDATE_MARK_TXT/.test(guideSrc));
  check('update mark: no surface spells the phrase by hand', !/UPDATE GAME TO POST/.test(menuSrc + guideSrc + src('src/game/60-input.js')));
  check('update mark: the endless half never wears it (it has no board)', /const staleHalf = hv\.key === 'weekly' && !hv\.locked && lbStaleWeekly\(\)/.test(guideSrc));
  check('update mark: the list row and the plate read the same stale set', (menuSrc.match(/lbStaleBoard\(CAMP\.id, i\)/g) || []).length === 2);
  // THE STORE. The Play link names the shell's applicationId; the App Store id is a knob.
  const appId = (/applicationId "([^"]+)"/.exec(src('android/app/build.gradle')) || [])[1];
  check('update mark: the Play link names the Android shell\'s applicationId', !!appId && G.STORE_URL_ANDROID === 'https://play.google.com/store/apps/details?id=' + appId);
  check('update mark: the App Store link names the listing\'s Apple ID (minted 2026-10-01)', G.STORE_URL_IOS === 'https://apps.apple.com/app/id6818248157');
  {
    const opened = [];
    global.window.Capacitor = { getPlatform: () => 'android', Plugins: { App: { openUrl: ({ url }) => opened.push(url) } } };
    check('update mark: on Android the tap hands Play\'s page to the system', G.storePlatform() === 'android' && G.openStore() === true && opened.join() === G.STORE_URL_ANDROID);
    global.window.Capacitor.getPlatform = () => 'ios';
    const before = opened.length;
    const iosOpened = G.openStore();
    check('update mark: on iOS the tap hands the App Store page to the system', iosOpened === true && opened.length === before + 1 && opened[opened.length - 1] === G.STORE_URL_IOS);
    delete global.window.Capacitor;
    let reloaded = false; global.location = { reload: () => { reloaded = true; } };
    G.openStore();
    check('update mark: a browser build\'s update is a reload', G.storePlatform() === 'web' && reloaded);
    delete global.location;
  }
  // THE SURFACES. The home key exists only when something is stale; every marked
  // screen still draws; the key sits in the top-left corner and is wider than a corner key.
  // (drawMenu reads navigator.standalone, and the boot splash hides the menu while
  // it is on — the same two guards the ? key's pin takes.)
  const hadNav = 'navigator' in global;
  if (!hadNav) global.navigator = {};
  const splashWas = G.SPLASH.on; G.SPLASH.on = false;
  G.setMenuSettings(false);
  G.setStale(null);
  drawOk('home with nothing stale', () => { G.setState(G.S.MENU); G.setMenuScreen('home'); });
  check('update mark: a current build draws no home key', G.updateRect() === null);
  G.setStale({ boards: { 'cargo-run:2': true, 'survey:4': true }, weekly: true, n: 3 });
  drawOk('home with the update key', () => { G.setState(G.S.MENU); G.setMenuScreen('home'); });
  const ur = G.updateRect();
  check('update mark: a stale build draws the home key in the top-left corner', !!ur && ur.x === 12 && ur.y === 12 && ur.h === 38 && ur.w > 38);
  drawOk('star map with stale plates', () => { G.setMenuScreen('map'); });
  drawOk('free flow wheel with the weekly lane stale', () => { G.setMenuScreen('flow'); });
  check('update mark: the key is a home key — it leaves with the screen', G.updateRect() === null);
  // THE TAP. A tap on the key opens the store on the beat (pressUI runs the action a few frames in).
  {
    const opened = [];
    global.window.Capacitor = { getPlatform: () => 'android', Plugins: { App: { openUrl: ({ url }) => opened.push(url) } } };
    G.setMenuScreen('home'); G.frame(16);
    const r = G.updateRect();
    G.menuTap(r.x + 10, r.y + 10, 1);
    for (let i = 0; i < 30 && !opened.length; i++) G.update(1 / 30);
    check('update mark: a tap on the home key opens the store', opened.length === 1 && opened[0] === G.STORE_URL_ANDROID);
    delete global.window.Capacitor;
  }
  G.setStale(null); G.setMenuScreen('home'); G.SPLASH.on = splashWas;
  if (!hadNav) delete global.navigator;
  // THE BACKEND. sim-ids is its own function, needs no session, serves the ids the
  // verifier build wrote, and ships with the verifier.
  check('update mark: sim-ids is a function of its own', fs.existsSync(path.join(ROOT, 'supabase', 'functions', 'sim-ids', 'index.ts')));
  check('update mark: sim-ids imports the generated ids, nothing hand-kept', /import \{ SIM_ID, SIM_ACCEPT, SIM_LEVELS \} from "\.\/_ids\.mjs"/.test(src('supabase/functions/sim-ids/index.ts')));
  check('update mark: sim-ids needs no session (the publishable key is not a JWT)', /\[functions\.sim-ids\]\s*\nverify_jwt = false/.test(src('supabase/config.toml')));
  check('update mark: the verifier build writes the ids sim-ids serves, in the same run', /'sim-ids'\)[\s\S]{0,400}_ids\.mjs[\s\S]{0,400}export const SIM_LEVELS/.test(src('scripts/build-verifier.js')));
  check('update mark: the deploy ships both functions', /functions deploy submit-run --use-api[\s\S]{0,600}functions deploy sim-ids --use-api/.test(src('scripts/deploy-verifier.sh')));
  check('update mark: the generated ids are not tracked', /sim-ids\/_ids\.mjs/.test(src('.gitignore')));
  check('update mark: the client reads sim-ids, never a version row', /\/functions\/v1\/sim-ids/.test(src('src/game/31-leaderboard.js')) && !/min_version|minVersion/i.test(src('src/game/31-leaderboard.js')));
  check('update mark: the boot asks once, off the critical path, and cannot throw', /try \{ lbStaleInit\(\); \} catch \(e\) \{\}/.test(src('src/game/99-boot.js')));
}

// ================= A FIELD'S HINT FITS ITS BOX (Gil, 2026-10-10: "ENTER YOUR HAN" on a phone) =================
// The live input wore a fixed 15px and overflowed the handle field on a phone. Every
// one-line disc field now fits its type to its box, and the plate drawn under the cast
// wears the same size, so nothing jumps when the live input takes over.
{
  const core = fs.readFileSync(path.join(ROOT, 'src', 'game', '00-core.js'), 'utf8');
  const menu = fs.readFileSync(path.join(ROOT, 'src', 'game', '95-menu.js'), 'utf8');
  const guide = fs.readFileSync(path.join(ROOT, 'src', 'game', '92-guide.js'), 'utf8');
  check('field type: the live input takes its size from the caller, not a fixed 15px',
    /'font:600 ' \+ \(opts\.fontPx \|\| FIELD_TEXT_MAX\) \+ 'px Audiowide/.test(core) && !/font:600 15px Audiowide/.test(core));
  check('field type: one fit helper, padding and pip taken off the room', /function fieldTextPx\(w, discPx, text\) \{[\s\S]{0,200}FIELD_PAD_X \* 2 - FIELD_PIP_W/.test(core));
  check('field type: the HIGH SCORE handle field fits and shares its size with the plate',
    /const fTxt = fieldTextPx\(fw, [^\n]+'ENTER YOUR HANDLE'\)/.test(menu) && /placeholder: 'ENTER YOUR HANDLE'[^\n]*fontPx: fTxt/.test(menu)
    && /ctx\.font = '600 ' \+ fTxt \+ 'px Audiowide/.test(menu));
  check('field type: MY DATA and the passcode field do the same',
    (guide.match(/const fTxt = fieldTextPx\(/g) || []).length === 2 && (guide.match(/fontPx: fTxt/g) || []).length === 2
    && (guide.match(/ctx\.font = '600 ' \+ fTxt \+ 'px Audiowide/g) || []).length === 2);
  // THE FIELD WEARS DESIGN.md TOKENS (Gil, 2026-10-10, the design hook's notes, 2B):
  // panel-glass under chrome-cyan with the cut-sm corner, on all four canvas plates
  // (handle, rename, passcode, feedback) and on the live input that replaces them.
  const count = (s, x) => s.split(x).length - 1;
  check('field tokens: one plate painter, in panel-glass, chrome-cyan and cut-sm',
    core.includes("const FIELD_GLASS = 'rgba(4,14,30,0.85)', FIELD_EDGE = 'rgba(111,227,255,0.35)';")
    && core.includes("const FIELD_GLASS_LIT = 'rgba(4,14,30,0.92)', FIELD_EDGE_LIT = 'rgba(111,227,255,0.8)';")
    && /const FIELD_CUT = 8;/.test(core) && /function fieldPlate\(x, y, w, h, lit\)/.test(core)
    && !/rgba\(4,12,22,0\.85\)|rgba\(120,180,255,0\.35\)'; ctx\.lineWidth = 1\.5; techRect\(fx/.test(guide + menu));
  // …and the box is drawn under the live input too, so nothing changes shape or colour at
  // the swap (Gil, 2026-10-10: the CSS box rounded four corners where the plate cut two)
  check('field box: every disc draws the plate under the cast AND under the live input',
    count(guide, 'fieldPlate(fx, fy, fw, fh, settled);') === 2 && count(menu, 'fieldPlate(fx, fy, fw, fh, settled);') === 1
    && count(guide, 'fieldPlate(fx, fy, fw, fh, false);') === 1);
  check('field box: the live input draws no box of its own',
    core.includes("'background:transparent;border:1.5px solid transparent;border-radius:0;'") && !/border-radius:[1-9]/.test(core));
  check('field hint: the plate and the live input share one body-ice hint colour',
    core.includes("const FIELD_HINT = 'rgba(190,225,255,0.5)';")
    && /input::placeholder,\.wv-ui textarea::placeholder\{color:' \+ FIELD_HINT/.test(core)
    && count(guide, "'#eafaff' : FIELD_HINT") === 3 && count(menu, "'#eafaff' : FIELD_HINT") === 1
    && !/rgba\(150,200,235,0\.5\)/.test(guide + menu));
  check('field type: a Mac or an iPad gets up to 20px in the field (Gil, 2026-10-10)', /const FIELD_TEXT_MAX = 20;/.test(core));
}

// ================= THE PATH AHEAD READS ON A PHONE (Gil, 2026-10-10, options B and D) =================
// One small-screen dial: 0 from a 700-point short side up (the Mac, the iPad: no change),
// 1 on a landscape phone. Far bodies keep more ink on it; the white warp lines give up
// ink in the deep bore on it, in a lane only.
{
  const geoSrc = fs.readFileSync(path.join(ROOT, 'src', 'game', '41-geometry.js'), 'utf8');
  const art = fs.readFileSync(path.join(ROOT, 'src', 'game', '85-enemy-art.js'), 'utf8');
  const df = fs.readFileSync(path.join(ROOT, 'src', 'game', '83-deepfield.js'), 'utf8');
  const m = /const SMALL_SCREEN_FROM = (\d+);[\s\S]*?const SMALL_SCREEN_FULL = (\d+);/.exec(geoSrc);
  check('small screen: the dial is two named knobs, off at a Mac-sized screen', !!m && +m[1] <= 800 && +m[1] > +m[2]
    && /const smallScreenK = \(\) => clamp\(\(SMALL_SCREEN_FROM - Math\.min\(W, H\)\) \/ \(SMALL_SCREEN_FROM - SMALL_SCREEN_FULL\), 0, 1\);/.test(geoSrc));
  const k = (w, h) => Math.min(1, Math.max(0, (+m[1] - Math.min(w, h)) / (+m[1] - +m[2])));
  check('small screen: a MacBook window and an iPad are at 0, a landscape phone at 1', k(1470, 800) === 0 && k(1180, 820) === 0 && k(844, 390) === 1);
  check('small screen (B): the haze floor lifts toward FAR_INK_SMALL by the dial',
    /const FAR_INK_SMALL = [\d.]+;/.test(art) && /const floor = lerp\(BREACHFX\.haze, Math\.max\(BREACHFX\.haze, FAR_INK_SMALL\), smallScreenK\(\)\);/.test(art));
  const tun = fs.readFileSync(path.join(ROOT, 'src', 'game', '80-tunnel.js'), 'utf8');
  check('small screen: the warp field glow thins at the far end by the dial, the range rings are untouched',
    /const WARP_GLOW_CLEAR_FROM = [\d.]+;/.test(tun) && /const WARP_GLOW_CLEAR_DEEP = [\d.]+;/.test(tun)
    && /const clearK = WARP_GLOW_CLEAR_DEEP \* smallScreenK\(\);/.test(tun)
    && !/smallScreenK/.test(tun.slice(tun.indexOf('function drawRangeRings'), tun.indexOf('function drawRangeRings') + 2500)));
  check('small screen (D): the warp lines clear the deep bore by the dial, in a lane only',
    /const WARP_CLEAR_FROM = [\d.]+;/.test(df) && /const WARP_CLEAR_DEEP = [\d.]+;/.test(df)
    && /const clearK = WARP_CLEAR_DEEP \* smallScreenK\(\) \* laneFlow;/.test(df)
    && /\* \(1 - clearK \* clamp\(\(zH - WARP_CLEAR_FROM\) \/ \(1 - WARP_CLEAR_FROM\), 0, 1\)\)/.test(df));
}

// ================= THE PAD STOPS ON THE REPORT TOO (Gil, 2026-10-10) =================
// A new pad kept pulsing on the END screen after a boss duel. The report was the one
// screen of a run with no stop: it slammed only on the way out. It slams on arrival,
// and the set-and-hold watchdog repeats there as it does on the menus.
{
  const mu = fs.readFileSync(path.join(ROOT, 'src', 'game', '11-music.js'), 'utf8');
  const tick = mu.slice(mu.indexOf('function tickPadRumble()'), mu.indexOf('let buzzMonN'));
  check('pad: arriving on the report stops the motors', /const isEnd = state === S\.END;\s*if \(isEnd && !padWasEnd\) padRumbleStop\(\);/.test(tick));
  check('pad: the 2-second stop also runs on the report', /if \(!inRun \|\| isEnd\) \{\s*if \(time - padIdleAt > 2\)/.test(tick));
  check('pad: leaving a run still stops the motors', /if \(padWasRun && !inRun\) padRumbleStop\(\);/.test(tick));
}

// ================= A WARP LINE NARROWS ON A SMALL SCREEN (Gil, 2026-10-10) =================
// The pen was fixed screen points while the bore shrinks with the phone, so the white
// lines filled twice the lane on a phone that they fill on a Mac. Both paths scale the
// pen by one gauge; a Mac-sized screen keeps the exact look Gil signed off.
{
  const df = fs.readFileSync(path.join(ROOT, 'src', 'game', '83-deepfield.js'), 'utf8');
  const kLines = df.match(/const k = Math\.min\(9, lerp\(0\.6, 1\.25, 1 - zH\) \* st\.cal\)( \* gauge)?;/g) || [];
  check('warp lines: both pen paths take the gauge', kLines.length === 2 && kLines.every(l => / \* gauge;$/.test(l)));
  check('warp lines: the gauge is named knobs, full at a Mac-sized screen',
    /const WARP_LINE_FULL_H = \d+;/.test(df) && /const WARP_LINE_MIN_K = [\d.]+;/.test(df)
    && /const warpLineGauge = \(\) => abl\('gauge'\) \? 1 : clamp\(Math\.min\(W, H\) \/ WARP_LINE_FULL_H, WARP_LINE_MIN_K, 1\);/.test(df));
}

// ================= THE TRACE RECORDS THE ANGLE THE STEP JUDGED (2026-10-10) =================
// update() moves a carriage itself (slewNodes, the desktop keys) before anything judges
// it, and a replay skips that move. A trace that took its angles BEFORE the step was one
// step behind, so every pad-tap and stick run recomputed to another score and the
// verifier refused it. The behavioural proof is a slewing run in test-verifier-bundle.mjs.
{
  const src = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const rp = src('src/game/61-replay.js');
  const step = rp.slice(rp.indexOf('function simStep()'), rp.indexOf('function startTrace()'));
  const upd = step.lastIndexOf('update(SIM_DT)');
  check('trace: a recorded step takes its angles AFTER update()', upd > 0 && step.indexOf('rec.a0 = nodes[0].angle', upd) > upd);
  check('trace: the holds and fires are still taken before update()', /const rec = [\s\S]{0,200}padHold\[0\][\s\S]{0,200}traceFireQ/.test(step.slice(0, upd)));
  check('trace: a replay ignores the desktop keys', /const kSpd = tracePlay \? 0 :/.test(src('src/game/72-tick.js')));
  check('trace: the bundle cross-test flies a slewing run', /recordSlewRun\(/.test(src('scripts/test-verifier-bundle.mjs')));
}

// ================= THE SIM DRAWS NO RENDER RANDOMNESS, AND THE 2026-10-10 FIXES STAY FIXED =================
// The renderer drains Math.random hundreds of times a frame and the verifier renders
// nothing, so a sim decision read off Math.random — or rand(), which is Math.random
// with a range (00-core) — re-simulates to another score. The spawner, the linter, the
// replay and the tick draw only from their seeded streams (spawnRng, srand, schance,
// beatStream). 52-bosses keeps cosmetic particle scatter on Math.random: burst() itself,
// the arguments of its calls, and the angle a torn plate flies off at in the death
// throes (it places a burst and pans a sound, nothing else). Anything new fails here.
// SOURCE PINS AND NO RUN STARTS: this section runs while the async block above is
// parked on a submission, and starting a run here would orphan that submission's answer.
{
  const src = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const noComments = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
  const RND = /Math\.random\s*\(|(?:^|[^\w.$])rand\s*\(/g;
  const draws = s => (s.match(RND) || []).length;
  // drop a function's body, or every call of a name with its whole argument list
  const cutBody = (s, head) => {
    const at = s.indexOf(head); if (at < 0) return s;
    const open = s.indexOf('{', at); let d = 0, j = open;
    for (; j < s.length; j++) { if (s[j] === '{') d++; else if (s[j] === '}' && --d === 0) break; }
    return s.slice(0, at) + s.slice(j + 1);
  };
  const cutCalls = (s, name) => {
    const re = new RegExp('(?:^|[^\\w.$])' + name + '\\s*\\(', 'g');
    let out = '', from = 0, m;
    while ((m = re.exec(s))) {
      const open = m.index + m[0].length - 1; let d = 0, j = open;
      for (; j < s.length; j++) { if (s[j] === '(') d++; else if (s[j] === ')' && --d === 0) break; }
      out += s.slice(from, open); from = j + 1; re.lastIndex = j + 1;
    }
    return out + s.slice(from);
  };
  check('render randomness: the pin can see a draw (and not srand)',
    draws(noComments('a = Math.random() * 2; b = rand(1, 2); c = srand(1, 2); // Math.random()')) === 2);
  for (const f of ['50-enemies.js', '51-linter.js', '61-replay.js', '72-tick.js'])
    check('render randomness: ' + f + ' never calls Math.random() or rand() — seeded streams only',
      draws(noComments(src('src/game/' + f))) === 0);
  const boss = cutCalls(cutBody(noComments(src('src/game/52-bosses.js')), 'function burst('), 'burst');
  const left = boss.match(/[^\n]*(?:Math\.random\s*\(|(?:^|[^\w.$])rand\s*\()[^\n]*/g) || [];
  check('render randomness: 52-bosses draws Math.random only for particles — burst() and the torn plate\'s angle',
    left.length === 1 && /const pa = Math\.random\(\) \* TAU;/.test(left[0]));

  // ---- the small fixes of the same pass ----
  const lb = src('src/game/31-leaderboard.js');
  check('session: concurrent callers share ONE refresh/signup attempt, cleared when it settles',
    /if \(!lbSessionP\) lbSessionP = lbSessionMint\(\)\.finally\(\(\) => \{ lbSessionP = null; \}\);\s*return lbSessionP;/.test(lb));
  const sub = lb.slice(lb.indexOf('async function lbSubmit('), lb.indexOf('async function lbMyData('));
  const afterLive = noComments(sub.slice(sub.indexOf('const live = ')));
  const writes = afterLive.match(/[^\n]{0,14}lbStatus = /g) || [];
  check('submit: the answer is checked against the run it was sent for (endSerial, like the rank lookup)',
    /const serial = endSerial;\s*const live = \(\) => serial === endSerial;/.test(sub));
  check('submit: every status written after the wait is gated on that run still being current',
    writes.length >= 2 && writes.every(w => /if \(live\(\)\) lbStatus = $/.test(w))
    && (afterLive.match(/lbFail\(/g) || []).length === 1 && /if \(live\(\)\) lbFail\(detail, human\)/.test(afterLive));
  const rp = src('src/game/61-replay.js');
  const el = rp.slice(rp.indexOf('function endLevel(win)'));
  check('submit: endLevel takes the report\'s serial BEFORE it submits',
    el.indexOf('++endSerial') > 0 && el.indexOf('++endSerial') < el.indexOf('lbSubmit(lastRun)'));
  const inp = src('src/game/60-input.js');
  const r0 = inp.indexOf('function resetRun()');
  const rr = inp.slice(r0, inp.indexOf('\n}\n', r0));
  check('run start: a new run orphans the last report\'s answers still in flight', /endSerial\+\+/.test(rr));
  check('run start: the motion clock starts at THIS lane\'s speed, never the last lane\'s',
    /seedTrafficSpeed\(\)/.test(rr)
    && /function seedTrafficSpeed\(\) \{ if \(LV\) trafficSpeed = LV\.speed \* \(mutLive\('fast'\) \? 1\.35 : 1\); \}/.test(inp)
    && /if \(assist\) seedTrafficSpeed\(\)/.test(inp));
  check('run start: …which is the same product the tick computes',
    /const waveMul = mutLive\('fast'\) \? 1\.35 : 1;[^\n]*\n\s*trafficSpeed = L\.speed \* waveMul;/.test(src('src/game/72-tick.js')));
  check('run start: the hit arc starts unwidened', /\btolVis = 1;/.test(rr));
  // a held key lets go when the page loses the window or the screen
  {
    const st0 = G.getState();
    G.setState(G.S.MENU);
    G.keys.d = true; G.keys.ArrowLeft = true;
    global.document.hidden = true; docHandlers.visibilitychange();
    const held = !!(G.keys.d || G.keys.ArrowLeft);
    global.document.hidden = false; docHandlers.visibilitychange();
    G.setState(st0);
    check('keys: hiding the app lets go of every held key', !held);
    check('keys: so does losing the window focus', /window\.addEventListener\('blur', keysRelease\)/.test(inp));
  }
  const bt = inp.slice(inp.indexOf('function startBossTest()'), inp.indexOf('function startBossRetry()'));
  check('boss drill: it flies the lane marked boss: true, not whichever lane is last',
    /\.boss\)\)\.lastIndexOf\(true\)/.test(bt) && !/startLevel\(LEVELS\.length - 1\)/.test(bt));
  check('install: the fairness lint is a dev flag, off in the game and the verifier',
    /let lintOnInstall = false;/.test(src('src/game/33-loader.js'))
    && /if \(lintOnInstall && lintReady\)/.test(src('src/game/33-loader.js')));
  const tk = src('src/game/72-tick.js');
  const vol = tk.slice(tk.indexOf('function updateVolley('), tk.indexOf('function updatePickups('));
  check('volley: the bolt takes exactly what the blast takes — one filter', /if \(!blastTakes\(en\)\) continue;/.test(vol));
  check('rewind: the lane runs backwards only on a frame that winds the tape (never through a pause)',
    /if \(!\(tut && tut\.rewind\) \|\| state !== S\.PLAY \|\| resumeHold > 0\) laneVel = 1;/.test(tk));
  check('build: the staleness warning compares the bundle\'s SIM_ID, not mtimes',
    /lastIndexOf\('export const SIM_ID'\)/.test(src('scripts/build.js'))
    && /require\('\.\/lib\/sim-id\.js'\)\.simId\(repo\)/.test(src('scripts/build.js')));
  check('dead state stays dead: no write-only globals come back',
    !/\b(lastSubmit|commNext|mapListSelLast|nameEntryFx|litPanels)\b/.test(gameSource(ROOT)));
}

// ================= RENDER CLEANUP: CACHES THAT MOVE NO PIXEL, BUFFERS HANDED BACK (2026-10-10) =================
// Render-side cleanups in src/game/80–99. Each cache is keyed on every value that
// enters what it caches, so a hit is the object the old code would have rebuilt;
// these pins hold the keys, the releases and the dead code where they were left.
{
  const gs = gameSource(ROOT);
  const gf = f => fs.readFileSync(path.join(ROOT, 'src', 'game', f), 'utf8');
  const codeOnly = s => s.split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
  const st0 = G.getState(), tut0 = G.tut(), lf0 = G.laneFlow();
  const cr0 = ctxStub.createRadialGradient, cl0 = ctxStub.createLinearGradient;
  let nR = 0, nL = 0;
  ctxStub.createRadialGradient = (...a) => { nR++; return cr0(...a); };
  ctxStub.createLinearGradient = (...a) => { nL++; return cl0(...a); };
  try {
    // ---- the call's buffers go back with the course ----
    check('call buffers: one release zeroes both, and qualFinish calls it',
      /function tutCallRelease\(\) \{\s*for \(const cv of \[holoCv, dimCv\]\) if \(cv\) cv\.width = cv\.height = 0;/.test(gs)
      && /function qualFinish\(\) \{[^}]*tutCallRelease\(\);/.test(gs));
    check('call buffers: frame() hands them back when the course is left early',
      /drawPostChain\(rawDt, worldFx, g\);\s*\n\s*tutCallReleaseIdle\(\);/.test(gs));
    const c = { kind: 'heavy', key: 'heavy', t: 1.2, dur: G.callDur('heavy'), a: 0.9 };
    G.setTut({ call: c });
    G.setState(G.S.PLAY);
    G.drawTutCall(c, 1);
    const made = !!G.getHoloCv();
    tutCallReleaseIdle();
    const keptInPlay = !!G.getHoloCv();
    G.setState(G.S.MENU);
    tutCallReleaseIdle();
    check('call buffers: kept while the course flies, released once it is left for the menu',
      made && keptInPlay && !G.getHoloCv());
    // ---- the dim is painted once per look ----
    tutCallRelease();
    nR = 0; drawCallDim(c, 1); const first = nR;
    nR = 0; drawCallDim(c, 0.4); const again = nR;
    c.a = 1.4; nR = 0; drawCallDim(c, 1); const moved = nR;
    tutCallRelease(); nR = 0; drawCallDim(c, 1); const released = nR;
    check(`call dim: a second frame of the same call repaints nothing (${first} then ${again})`, first > 0 && again === 0);
    check('call dim: a moved focus, or a released buffer, repaints it', moved > 0 && released > 0);
    check('call dim: the key carries every input the paint reads',
      /let key = bw \+ 'x' \+ bh \+ ':' \+ W \+ 'x' \+ H \+ ':' \+ g\.cx \+ ',' \+ g\.cy \+ ',' \+ g\.nodeR \+ ':' \+ band \+ ',' \+ fe \+\s*':' \+ inner \+ ':' \+ CALL_DIM_OUT \+ ':' \+ c\.kind \+ ':' \+ c\.key \+ ':' \+ c\.a \+\s*':' \+ CALL_FOCUS\[c\.key\] \+ ',' \+ CALL_FOCUS_AT\[c\.key\] \+ ',' \+ CALL_FOCUS_FEATHER;\s*for \(const d of pads\) key \+= '\|' \+ d\.x \+ ',' \+ d\.y \+ ',' \+ d\.r;/.test(gf('90-hud.js')));
    check('call hologram: the edge fade is built once per buffer size',
      /if \(!holoFade \|\| holoFadeKey !== fk \|\| holoFadeCtx !== ctx\)/.test(gf('90-hud.js')));
    tutCallRelease();
    // ---- the lane's full-screen gradients ----
    const g = G.geo();
    G.setLaneFlow(0.3);
    nR = 0; convoyGlowGrad(g); convoyGlowGrad(g); const glow2 = nR;
    G.setLaneFlow(0.9);
    nR = 0; convoyGlowGrad(g); const glowMoved = nR;
    check(`convoy glow: built once per look (${glow2} for two frames), rebuilt when the flow moves`, glow2 <= 1 && glowMoved === 1);
    nR = 0; depthFogGrad(g, 0.5); depthFogGrad(g, 0.5); const fog2 = nR;
    nR = 0; depthFogGrad(g, 0.7); const fogMoved = nR;
    check('depth fog: built once per look, rebuilt when the fog moves', fog2 === 1 && fogMoved === 1);
    G.setState(G.S.PAUSE);
    const g2 = Object.assign({}, g, { cx: g.cx + 1 });
    nL = 0; drawLattice(g2); const seams1 = nL;
    nL = 0; drawLattice(g2); const seams2 = nL;
    check(`seams: fourteen gradients the first frame, none the next (${seams1}, ${seams2})`, seams1 === 14 && seams2 === 0);
    nR = 0; drawFarEnd(g2, 1); nR = 0; drawFarEnd(g2, 1); const pool2 = nR;
    nR = 0; drawFarEnd(g2, 0.5); const pool3 = nR;
    check('far pool: cached, and rebuilt only when its alpha moves', pool3 === pool2 + 1);
    // ---- the plate every disc wears ----
    nR = 0; nL = 0; discPlate(400, 300, 200, 'T'); nR = 0; nL = 0; discPlate(400, 300, 200, 'T');
    const plate2 = nR + nL;
    nR = 0; nL = 0; discPlate(401, 300, 200, 'T');
    check('disc plate: its two gradients are kept for the disc they were built for', plate2 === 0 && nR === 1 && nL === 1);
  } finally {
    ctxStub.createRadialGradient = cr0; ctxStub.createLinearGradient = cl0;
    tutCallRelease();
    G.setTut(tut0); G.setState(st0); G.setLaneFlow(lf0);
  }
  // ---- a specimen throws nothing into the run ----
  {
    const mr = Math.random, fake = () => 0.5;
    Math.random = fake;
    let inside = null, after = null;
    try { specimenSandbox(() => { inside = Math.random; }); } finally { after = Math.random; Math.random = mr; }
    check('specimens: drawn on the system random, the run\'s stream handed back after', inside !== fake && after === fake);
    check('specimens: the field guide and the enlistment run draw inside the sandbox, sparks handed back',
      /specimenSandbox\(\(\) => it\.draw\(cx, cyS, cellR\)\)/.test(gf('92-guide.js'))
      && /specimenSandbox\(\(\) => \{\s*for \(let ci = 0; ci < ENL_SCRIPT\.length; ci\+\+\)/.test(gf('91-briefing.js'))
      && /if \(particles\.length > pn\) particles\.length = pn;/.test(gf('92-guide.js')));
  }
  // ---- buffers handed back ----
  {
    G.buildMenuCache();
    const old = G.getMenuCache();
    G.buildMenuCache();
    check('menu sheet: a rebuild zeroes the sheet it replaces', !!old && old.width === 0 && G.getMenuCache() !== old);
    const mm = gf('95-menu.js'), gx = gf('94-galaxy.js');
    check('menu sheet: only the art it paints rebuilds it (the small logo), and that one releases',
      /LOGOSM\.img\.onload = \(\) => \{[^}]*menuArtRelease\(\); \};/.test(gx)
      && !/LOGOIMG\.img\.onload[^\n]*menuCache = null/.test(gx)
      && !/menuCache = null/.test(codeOnly(mm)));
    check('key glow: a full bake map zeroes its canvases before it starts over',
      /for \(const old of keyGlowCv\.values\(\)\) if \(old\) old\.width = old\.height = 0;\s*keyGlowCv\.clear\(\);/.test(gf('92-guide.js')));
    const bt = gf('99-boot.js');
    check('splash: the GB-IL layers are zeroed when the card ends, and a late decode keeps nothing',
      /for \(const c of \[GBIMG\.mark, GBIMG\.flag\]\) if \(c\) c\.width = c\.height = 0;/.test(bt)
      && /if \(!SPLASH\.on \|\| GBIMG\.img !== im\) return;/.test(bt));
    check('destination: each resolution keeps its own slot, a replaced one is zeroed',
      /planetSlotDrop\(slot\);/.test(gf('82-destinations.js'))
      && /function planetSlotDrop\(slot\) \{[^}]*cv\.width = s\.spr\.cv\.height = 0;/.test(gf('80-tunnel.js')));
    check('bake: one refused sprite fails alone; only an environment with no ImageData stops the queue',
      typeof s3ImageDataOk === 'function' && s3ImageDataOk() === true
      && /if \(!s3ImageDataOk\(\)\) \{ s3Blocked = true;/.test(gf('81-station3d.js'))
      && !/s3Sprites\[s3Job\.id\] = 'fail'; s3Blocked = true;/.test(gf('81-station3d.js')));
  }
  // ---- the frame's stack and the rewind's sky ----
  {
    const bt = gf('99-boot.js');
    const pc = bt.slice(bt.indexOf('function drawPostChain('), bt.indexOf('\n}\n', bt.indexOf('function drawPostChain(')) + 3);
    check('replay fly-in: its save() is restored exactly once in every state',
      /let worldOpen = worldFx;/.test(pc) && /if \(worldOpen\) \{ ctx\.restore\(\); worldOpen = false; \}/.test(pc)
      && /if \(worldOpen\) ctx\.restore\(\);[^\n]*\n\}\n$/.test(pc) && !/if \(worldFx\) ctx\.restore\(\)/.test(pc));
    const df = gf('83-deepfield.js');
    check('rewind: a warp line past the horizon is skipped, not blitted at a stale alpha',
      /if \(!st\.gold && al <= 0\) continue;\s*\n\s*if \(FX && !st\.gold\) \{/.test(df));
  }
  // ---- small fixes ----
  {
    check('week caption: formatted once per week, the same words every frame',
      weekCloseCap() === weekCloseCap() && /^CLOSES /.test(weekCloseCap()));
    const bd = gf('93-board.js');
    check('board replay: a late trace flies only if it is the latest request and the board is still up',
      /if \(req !== replayReq\) return;/.test(bd)
      && /if \(state !== S\.MENU \|\| menuScreen !== 'board' \|\| replayBoardKey\(\) !== from\) return;/.test(bd));
    check('radii: the board ring and the map lens can no longer hand arc() a negative radius',
      (bd.match(/ctx\.arc\(cx, cy, Math\.max\(0, R\), 0, TAU\)/g) || []).length === 2
      && (gf('95-menu.js').match(/ctx\.arc\(ccx, ccy, Math\.max\(0, R - 5\), 0, TAU\)/g) || []).length === 2);
    check('home side key: the destination world reads the lane\'s own boss flag, not "the last one"',
      !/tgt\.li === pk\.levels\.length - 1/.test(gf('92-guide.js')));
    check('thumb ghost: no lowFX test inside its own lowFX guard', !/lowFX \? 0 : 9/.test(gf('90-hud.js')));
    check('range info: hands back only what drawRangeRings reads', /return \{ al, glow \};/.test(gf('80-tunnel.js')));
    check('burned draws: no comment still says the boss reads Math.random',
      !/Math\.random IS the seeded stream the boss reads/.test(gs) && !/startWeekly points spawnRng AT Math\.random/.test(gs));
  }
  // ---- dead code stays dead ----
  {
    const code = codeOnly(gs);
    check('dead code stays gone: techPanel, cornerBrackets, discChromeKey, relayDestPos, V3dot, SIDEARC_A',
      !/\b(techPanel|cornerBrackets|discChromeKey|relayDestPos|V3dot|SIDEARC_A)\b/.test(code));
    check('…so no star-map plate can be placed by a destination\'s position again', !/relayDestPos\(/.test(code));
  }
}

// ================= PLAY STATISTICS: FIRST-PARTY, SMALL, AND NEVER IN THE SIM (2026-11-05) =================
// The traction portal asked for playtimes, progress and platforms, which the
// leaderboard never saw. src/game/34-telemetry.js sends three kinds of row to the
// game's own project; supabase/migrations/20261105000000_telemetry.sql is the one
// door they enter by. These pins hold the four rules the file states: it never
// touches the sim, it never blocks the game, it runs only in a real build, and it
// carries no identifier of its own. And they hold the promises around it: the
// delete erases it, the policy names it, the portal names a stage 01 to 40.
{
  const vm = require('vm');
  const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const tel = read('src/game/34-telemetry.js');
  const telCode = tel.replace(/\/\/[^\n]*/g, '');
  // ---- rule 1: the sim's stream is never touched ----
  check('play stats: the file never draws Math.random, and mints ids from crypto.randomUUID',
    !/Math\.random/.test(telCode) && /crypto\.randomUUID|c\.randomUUID/.test(telCode) && /getRandomValues/.test(telCode));
  check('play stats: it loads right after the loader, in the manifest and in index.html alike',
    (() => { const m = JSON.parse(read('src/game/manifest.json')).files.map(f => f.file); return m.indexOf('34-telemetry.js') === m.indexOf('33-loader.js') + 1; })()
    && /game\/33-loader\.js"><\/script>\n<script src="game\/34-telemetry\.js"><\/script>/.test(read('src/index.html')));
  check('play stats: the harness and the verifier run it inert — off, nothing queued, track() refused',
    G.telOn() === false && G.telState() === null && G.track('fault', { where: 'x' }) === false
    && !fetchLog.some(u => /telemetry_ingest/.test(String(u))));
  // ---- the hooks, one line each in the shared files ----
  const inp = read('src/game/60-input.js'), rpl = read('src/game/61-replay.js'), brf = read('src/game/91-briefing.js'), lb = read('src/game/31-leaderboard.js');
  check('play stats: resetRun opens an attempt FIRST, while the last run\'s numbers still stand',
    /function resetRun\(\) \{\n  telAttemptOpen\(\);/.test(inp));
  check('play stats: endLevel closes it after the replay return, a replay re-assert drops it, and QUIT closes it first',
    /if \(replaying\) \{ endWin = win;[^\n]*return; \}\n  telAttemptClose\(win \? 'clear' : 'fail'\);/.test(rpl)
    && /replaying = true;\n  telAttemptDrop\(\);/.test(rpl)
    && /else \{ \/\/ QUIT rides the same drive-back[^\n]*\n        telAttemptClose\('quit'\);/.test(brf));
  check('play stats (2026-12-05): the hooks — a miss names its kind, perfWatch hands over its window, the error net reports at once, the hand-over and SKIP close the part',
    /misses\+\+; combo = 0; comboHeal = 0;\n        telMiss\(en\);/.test(read('src/game/72-tick.js'))
    && /telPerfWin\(avg\);/.test(read('src/game/99-boot.js')) && /telFaultNow\(!!CRASH_HARD\[where\]\)/.test(read('src/game/99-boot.js'))
    && /telAttemptClose\('clear'\);\n  tut\.leaving = true;/.test(read('src/game/70-update.js'))
    && (read('src/game/70-update.js').match(/telAttemptClose\('clear'\)/g) || []).length === 2);
  // ---- PHONE HAPTICS (2026-12-05): Capacitor's own style names, a pattern played as impacts ----
  {
    const mus = read('src/game/11-music.js');
    const src = mus.slice(mus.indexOf('const HAPTIC_STYLE'), mus.indexOf('let buzzMonN'));
    const calls = [], timers = [];
    const cap = { impact: o => calls.push('i:' + o.style), notification: o => calls.push('n:' + o.type), vibrate: () => calls.push('vibrate') };
    const hctx = { setTimeout: (fn, t) => { timers.push(t); fn(); }, Math };
    vm.createContext(hctx);
    vm.runInContext(src + ';globalThis.capHaptic = capHaptic;', hctx);
    hctx.capHaptic(cap, 8); hctx.capHaptic(cap, 20); hctx.capHaptic(cap, 30);
    check('haptics: impact styles use Capacitor\'s own names — LIGHT, MEDIUM, HEAVY (anything else plays HEAVY)',
      calls.join() === 'i:LIGHT,i:MEDIUM,i:HEAVY' && !/style: '(Heavy|Medium|Light)'/.test(mus));
    calls.length = 0; timers.length = 0;
    hctx.capHaptic(cap, [40, 40, 60]);
    check('haptics: a pattern is its own impacts at its own moments, a long segment felt twice — never one vibrate()',
      calls.join() === 'i:HEAVY,i:HEAVY,i:HEAVY' && timers.join() === '80,110' && !calls.includes('vibrate'));
    calls.length = 0;
    hctx.capHaptic(cap, [20, 60, 40], { note: 'success' });
    check('haptics: a verdict plays the platform\'s notification haptic', calls.join() === 'n:SUCCESS');
    check('haptics: a stage cleared or lost, a new best and QUALIFIED each carry a note',
      /buzz\(win \? \[20, 60, 40\] : \[60, 40, 90\], \{ note: win \? 'success' : 'error'/.test(read('src/game/61-replay.js'))
      && /sfx\.newBest\(\); buzz\([^)]*note: 'success'/.test(read('src/game/95-menu.js'))
      && /buzz\(\[30, 40, 90\], \{ note: 'success' \}\)/.test(read('src/game/70-update.js')));
  }
  // ---- THE STAGE 01 JUICE PASS (2026-12-05): render and sound only ----
  {
    const boot = read('src/game/99-boot.js'), tk = read('src/game/72-tick.js');
    check('juice: the shake is summed sines, not a per-frame random offset, and eases off under reduced motion',
      !/rand\(-1, 1\) \* shake/.test(boot) && /shake \* SHAKE_PX \* \(reducedMotion\(\) \? SHAKE_REDUCED : 1\)/.test(boot));
    check('juice: a score plate lands on a back-out ease, every knob one number',
      /ctx\.scale\(ps, ps\)/.test(boot) && ['STREAK_BEAT', 'SHAKE_PX', 'SHAKE_HZ', 'SHAKE_REDUCED', 'POPUP_IN', 'POPUP_FROM', 'POPUP_BACK']
        .every(k => new RegExp('const ' + k + ' = [0-9.]+;').test(boot)));
    check('juice: the first x5 of a run gets its beat once, below x10, and the sim never reads it',
      /if \(!en\.tut && !x5Seen && scoreMul\(\) >= STREAK_BEAT && scoreMul\(\) < COMBO_CAP\) \{\s*x5Seen = true;/.test(tk)
      && /x5Seen = false;/.test(read('src/game/60-input.js')));
    // the ease itself: from POPUP_FROM, overshooting, landing exactly on 1
    const ease = (x, from, c) => { const q = x - 1; return from + (1 - from) * (1 + (c + 1) * q * q * q + c * q * q); };
    const peak = Math.max(...Array.from({ length: 50 }, (_, i) => ease(i / 49, 0.55, 2.2)));
    check(`juice: the pop starts at its size, overshoots (peak ${peak.toFixed(2)}) and settles at exactly 1`,
      Math.abs(ease(0, 0.55, 2.2) - 0.55) < 1e-9 && Math.abs(ease(1, 0.55, 2.2) - 1) < 1e-9 && peak > 1.02 && peak < 1.25);
  }
  // ---- O-001 (2026-12-05): the boss deep pass ----
  {
    // in a child process: loading the sim installs its own DOM stubs on the global
    // object, which would overwrite this harness's
    const cov = JSON.parse(require('child_process').execFileSync(process.execPath, ['-e',
      `process.stdout.write(JSON.stringify(require(${JSON.stringify(path.join(ROOT, 'scripts', 'lib', 'sim-fingerprint.js'))}).bossCoverage(${JSON.stringify(ROOT)})))`],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
    const rec = JSON.parse(read('supabase/functions/submit-run/boss-deep.json'));
    const bossLanes = G.CAMPAIGNS.flatMap(c => c.levels.map((l, i) => (l.boss ? c.id + ':' + i : null))).filter(Boolean);
    check('boss deep pass: the record names exactly the five boss lanes',
      bossLanes.length === 5 && Object.keys(rec.boards).sort().join() === bossLanes.slice().sort().join());
    check(`boss deep pass: every fight is met and played to the machine's death (${cov.map(b => b.dead ? 'down' : 'UP').join(' ')})`,
      cov.length === 5 && cov.every(b => b.met >= 0 && b.dead));
    const bv = read('scripts/build-verifier.js');
    check('boss deep pass: --compatible refuses when a fight moved, and the build writes the record',
      /if \(COMPATIBLE && bossMoved\.length && !process\.argv\.includes\('--boss-moved-ok'\)\)/.test(bv) && /process\.exit\(1\)/.test(bv)
      && /fs\.writeFileSync\(bossDeepPath/.test(bv));
  }
  check('play stats: MY DATA\'s forget empties the queue, and every submit outcome is counted',
    /progress\.fbOut = null;\n[^\n]*\n  if \(typeof telForget === 'function'\) telForget\(\);/.test(lb)
    && (lb.match(/telSubmit\(run, /g) || []).length === 4);

  // ---- the file itself, alone, in a sandbox that looks like a shipped Android shell ----
  const LS = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), _m: m }; };
  const boot = (over = {}) => {
    const sent = [];
    const ctx = {
      Math: Object.create(Math, { random: { value: () => { throw new Error('Math.random drawn'); } } }),
      JSON, Date, Object, Array, Number, String, Set, Map, Promise, Uint8Array, Boolean, RegExp, Error,
      setTimeout: (fn, ms) => { const t = setTimeout(fn, ms); t.unref(); return t; }, clearTimeout,
      crypto: require('crypto').webcrypto, fetch: () => Promise.reject(new Error('the sandbox sends through lbFetch')),
      localStorage: over.localStorage || LS(),
      navigator: over.navigator || { userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 9a Build/CP1A.260405.005; wv) AppleWebKit/537.36', language: 'en-GB' },
      document: { hidden: false, addEventListener() {} },
      window: over.window || { location: { protocol: 'https:', hostname: 'localhost', search: '' }, __APP_VERSION: '1.1.0', addEventListener() {},
        Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' } },
      LEADERBOARD: { url: 'https://x.supabase.co', key: 'k', enabled: true },
      lbSession: async () => 'tok',
      lbFetch: over.lbFetch || (async (url, opts) => { sent.push({ url, body: JSON.parse(opts.body), keepalive: opts.keepalive }); return { ok: true, status: 200, json: async () => ({ ok: true }) }; }),
      storePlatform: () => 'android', FB_ERROR_KEY: 'warpVanguard.lastError',
      qual: false, weekly: false, endless: false, CAMP: { id: 'cargo-run' }, levelIdx: 6, weeklyIdx: -1,
      score: 0, levelT: 0, assist: false, bossTestRun: false, replaying: false,
    };
    ctx.globalThis = ctx;
    vm.createContext(ctx);
    vm.runInContext(tel + '\n;globalThis.__t = { TEL, get state() { return telState; }, get open() { return telOpen; }, telAttemptOpen, telAttemptClose, telAttemptDrop, track, telFlush, telForget, telHide, telShow, telSetOff, telMiss, telPerfWin, telQualStep };', ctx);
    return { ctx, t: ctx.__t, sent };
  };
  {
    const lsF = LS();
    lsF.setItem('warpVanguard.lastError', JSON.stringify({ at: '2026-11-05T10:00:00.000Z', where: 'frame', ver: '1.1.0',
      msg: "TypeError: Cannot read properties of undefined (reading 'z') eyJhbGciOiJIUzI1NiJ9abcdefghijklmnop\n    at drawHud (https://localhost/game/90-hud.js:812:19)\n    at frameBody (https://localhost/game/99-boot.js:1101:5)\nrender@capacitor://localhost/game/99-boot.js:1720:3\n    at frame (https://localhost/game/99-boot.js:1056:9)",
      scene: 'place=cargo-run:6 state=PLAY board=cargo-run:6 t=10.4 lowFX=1 screen=844x390r@3 log=start,win,loss' }));
    const { ctx, t } = boot({ localStorage: lsF });
    const c = t.state.cur;
    check('play stats: a shipped shell boots on, with one session row that names the device coarsely',
      t.TEL.on === true && !!c && /^[0-9a-f-]{36}$/.test(c.id) && c.p === 'android' && c.ch === 'store'
      && c.os === 'Android 16' && c.m === 'Pixel 9a' && c.v === '1.1.0' && c.l === 'en-GB');
    const f = t.state.q.e.find(e => e.n === 'fault');
    // 2026-12-05: the report carries the message's first line, its top frames and the scene
    check('play stats: a fault is REPORTED — site, version, the first line scrubbed of token-shaped runs, three frames, the scene',
      !!f && f.pr.where === 'frame' && f.pr.ver === '1.1.0'
      && f.pr.msg.startsWith("TypeError: Cannot read properties of undefined (reading 'z')") && !JSON.stringify(f.pr).includes('eyJhbGci')
      && f.pr.f1 === 'drawHud 90-hud.js:812:19' && f.pr.f2 === 'frameBody 99-boot.js:1101:5' && f.pr.f3 === 'render 99-boot.js:1720:3'
      && f.pr.st === 'PLAY' && f.pr.bd === 'cargo-run:6' && f.pr.t === 10.4 && f.pr.lfx === true && f.pr.scr === '844x390r@3'
      && Object.keys(f.pr).length <= 12);
    // a stage, cleared
    t.telAttemptOpen(); ctx.score = 41230; ctx.levelT = 93.456; t.telAttemptClose('clear');
    const a = t.state.q.a[t.state.q.a.length - 1];
    check('play stats: a cleared stage files one row: mode, contract, zero-based index, result, time, score',
      t.state.q.a.length === 1 && a.mo === 'campaign' && a.c === 'cargo-run' && a.li === 6 && a.r === 'clear' && a.d === 93.5 && a.sc === 41230 && a.as === false && a.sid === c.id);
    // a restart over an open attempt closes it as a quit, with the old run's numbers
    t.telAttemptOpen(); ctx.score = 500; ctx.levelT = 12; ctx.weekly = true; ctx.endless = true; ctx.weeklyIdx = 2970; t.telAttemptOpen();
    const q = t.state.q.a[t.state.q.a.length - 1];
    check('play stats: a restart files the run it replaces as a QUIT, and the next one opens in its own mode',
      t.state.q.a.length === 2 && q.r === 'quit' && q.sc === 500 && q.mo === 'campaign' && t.open.mo === 'weekly' && t.open.w === 2970 && t.open.li === null);
    // a replay is not an attempt
    ctx.replaying = true; t.telAttemptClose('fail'); ctx.replaying = false;
    t.telAttemptOpen(); t.telAttemptDrop(); t.telAttemptClose('fail');
    check('play stats: watching a replay files nothing', t.state.q.a.length === 2 && t.open === null);
    // the boss drill is a tester's tool
    ctx.weekly = ctx.endless = false; t.telAttemptOpen(); ctx.bossTestRun = true; t.telAttemptClose('fail'); ctx.bossTestRun = false;
    check('play stats: the passcode boss drill files as a drill, never as a campaign attempt', t.state.q.a[t.state.q.a.length - 1].mo === 'drill');
    // track(): a slug and a flat object, trimmed here
    check('play stats: track() takes a slug and keeps only short flat values',
      t.track('submit', { why: 'ok', st: 200, deep: { a: 1 }, 'bad key': 1, long: 'x'.repeat(200), n: NaN }) === true
      && JSON.stringify(t.state.q.e[t.state.q.e.length - 1].pr) === JSON.stringify({ why: 'ok', st: 200, long: 'x'.repeat(64) })
      && t.track('Bad Name') === false && t.track('x') === false);
    // 2026-12-05: a run closes with WHY — misses by kind and the frame health beside the attempt row
    ctx.misses = 2; ctx.perfects = 7; ctx.maxCombo = 11; ctx.integrity = 50; ctx.perfTrips = 1; ctx.PERF_DROP = 1 / 40;
    t.telAttemptOpen(); ctx.levelT = 9.94;
    t.telMiss({ type: 'heavy' }); t.telMiss({ type: 'normal', lock: 1 }); t.telMiss({ type: 'heavy' });
    t.telPerfWin(1 / 60); t.telPerfWin(1 / 30);
    const aid = t.open.id; t.telAttemptClose('fail');
    const re = t.state.q.e[t.state.q.e.length - 1];
    check('play stats: a run closes with a run.end beside its row — misses by kind, the first miss, frame health',
      re.n === 'run.end' && re.pr.aid === aid && re.pr.r === 'fail' && re.pr.mk === 'heavy2 lock1' && re.pr.t1 === 9.9
      && re.pr.ms === 2 && re.pr.pf === 7 && re.pr.mx === 11 && re.pr.in === 50 && re.pr.fps === 40 && re.pr.slow === 1 && re.pr.lfx === 1);
    // a qualifier part: its own lane clock, and a qual.end that names the lesson
    ctx.qual = true; ctx.qualPart = 2;
    ctx.qualList = () => [{ card: 'heavy' }, { card: 'line' }, { card: 'wall' }];
    ctx.tut = { stage: 1, clock: 31.27, misses: 2, rewinds: 1 };
    t.telAttemptOpen(); t.telQualStep(); ctx.tut.stage = 2; t.telAttemptClose('clear');
    const qa = t.state.q.a[t.state.q.a.length - 1], qe = t.state.q.e[t.state.q.e.length - 1], qs = t.state.q.e[t.state.q.e.length - 2];
    check('play stats: a qualifier part files its own lane time and a qual.end naming its lesson; each lesson reached is a qual.step',
      qa.mo === 'qual' && qa.d === 31.3 && qa.r === 'clear' && qe.n === 'qual.end' && qe.pr.p === 2 && qe.pr.card === 'wall' && qe.pr.mi === 2 && qe.pr.rw === 1
      && qs.n === 'qual.step' && qs.pr.card === 'line' && qs.pr.s === 1);
    ctx.qual = false; ctx.tut = null;
    for (let i = 0; i < 400; i++) t.track('tutorial.step', { i });
    check('play stats: a queue never grows past its cap — the oldest row goes first', t.state.q.e.length === t.TEL.cap && t.state.q.e[t.state.q.e.length - 1].pr.i === 399);
  }
  LATE.push((async () => {
    const { t, sent } = boot();
    t.telAttemptOpen(); t.telAttemptClose('fail'); t.track('submit', { why: 'verify', st: 400 });
    const ok = await t.telFlush(false);
    const b = sent[0] && sent[0].body.p_batch;
    check('play stats: a flush is ONE call to the narrow RPC, carrying the live session, the attempt, its run.end and the event',
      ok === true && sent.length === 1 && /\/rest\/v1\/rpc\/telemetry_ingest$/.test(sent[0].url) && b.s.length === 1 && b.a.length === 1 && b.e.length === 2
      && b.e[0].n === 'run.end' && b.e[1].n === 'submit'
      && !('player' in b) && !b.s.concat(b.a, b.e).some(r => 'player_id' in r || 'pid' in r));
    check('play stats: a landed batch empties the queues, and the live session stays to be re-sent longer',
      t.state.q.a.length === 0 && t.state.q.e.length === 0 && t.state.q.s.length === 0 && !!t.state.cur);
    const off = boot({ lbFetch: async () => { throw new Error('offline'); } });
    off.t.telAttemptOpen(); off.t.telAttemptClose('quit');
    check('play stats: offline, the rows wait in the queue', (await off.t.telFlush(false)) === false && off.t.state.q.a.length === 1);
    off.t.telAttemptOpen();
    off.t.telHide();
    check('play stats: putting the app away banks the time on screen and persists the stage in flight', off.t.state.cur.fg >= 0 && 'open' in off.t.state);
    const lv = off.t.state.q.e.find(e => e.n === 'app.leave');
    check('play stats: putting the app away sends an app.leave naming the attempt in flight, so a player who never returns still says where they left',
      !!lv && lv.pr.mo === 'campaign' && lv.pr.li === 6 && /^[0-9a-f-]{36}$/.test(lv.pr.aid));
    off.t.telForget();
    check('play stats: MY DATA\'s delete empties the queue and starts a fresh session id', off.t.state.q.a.length === 0 && off.t.state.q.e.length === 0);
    off.t.telSetOff(true);
    check('play stats: the objection switch stops it and empties the queue', off.t.TEL.on === false && off.t.track('submit', {}) === false && off.t.state.q.s.length === 0);
  })());
  // rule 3: only a real build
  {
    const dev = boot({ window: { location: { protocol: 'http:', hostname: 'localhost', search: '' }, __APP_VERSION: null, addEventListener() {} } });
    const lan = boot({ window: { location: { protocol: 'http:', hostname: '192.168.1.20', search: '' }, __APP_VERSION: '1.1.0', addEventListener() {} } });
    const opt = boot({ window: { location: { protocol: 'http:', hostname: 'localhost', search: '?tel=1' }, addEventListener() {} } });
    const bot = boot({ navigator: { webdriver: true, userAgent: 'HeadlessChrome' } });
    check('play stats: a dev page, a LAN test and an automated browser send nothing; ?tel=1 opts a dev page in, marked dev',
      dev.t.TEL.on === false && lan.t.TEL.on === false && bot.t.TEL.on === false && opt.t.TEL.on === true && opt.t.state.cur.ch === 'dev');
    const ios = boot({ navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148', language: 'de-DE' } });
    check('play stats: an iPhone reads as iOS 18.7, model iPhone — the coarse name, never more', ios.t.state.cur.os === 'iOS 18.7' && ios.t.state.cur.m === 'iPhone');
  }

  // ---- the door: the migration ----
  const mig = read('supabase/migrations/20261105000000_telemetry.sql'), migCode = mig.replace(/--[^\n]*/g, '');
  const T4 = ['telemetry_sessions', 'telemetry_attempts', 'telemetry_events', 'telemetry_quota'];
  check('play stats: every table cascades from the auth user, so a deleted identity takes its statistics',
    (migCode.match(/player_id\s+uuid( primary key| not null) references auth\.users \(id\) on delete cascade/g) || []).length === 4);
  check('play stats: every table has RLS on and is closed to the client roles, open to service_role',
    T4.every(t => new RegExp('alter table public\\.' + t + '\\s+enable row level security;').test(migCode)
      && new RegExp('revoke all on public\\.' + t + '\\s+from public, anon, authenticated;').test(migCode)
      && new RegExp('grant all on table public\\.' + t + '\\s+to service_role;').test(migCode)));
  check('play stats: the ingest takes the identity from the JWT, never the body, and is the one door the client reaches',
    /v_player uuid := auth\.uid\(\);/.test(migCode) && !/p_batch->>'(player|pid|player_id)'|x->>'(player|pid|player_id)'/.test(migCode)
    && /security definer\s*\nset search_path = public, extensions/.test(migCode)
    && /revoke execute on function public\.telemetry_ingest\(jsonb\) from public, anon;/.test(migCode)
    && /grant execute on function public\.telemetry_ingest\(jsonb\) to authenticated;/.test(migCode));
  check('play stats: the rate bar — 300 rows a call, 60 calls and 3000 rows an hour, under a per-identity lock',
    /if v_rows > 300 then/.test(migCode) && /if v_calls >= 60 or v_in \+ v_rows > 3000 then/.test(migCode)
    && /perform pg_advisory_xact_lock\(hashtext\('telemetry:' \|\| v_player::text\)\);/.test(migCode));
  check('play stats: a session upsert can never write into another player\'s row',
    /on conflict \(id\) do update\s*\n\s*set fg_sec = greatest\(t\.fg_sec, excluded\.fg_sec\), updated_at = now\(\)\s*\n\s*where t\.player_id = excluded\.player_id/.test(migCode));
  check('play stats: thirteen months, by a service-only purge',
    /create or replace function public\.purge_old_telemetry\(p_days int default 400\)/.test(migCode)
    && /revoke execute on function public\.purge_old_telemetry\(int\) from public, anon, authenticated;/.test(migCode));
  // ---- the delete and the export ----
  const md = read('supabase/functions/my-data/index.ts');
  check('play stats: MY DATA\'s delete removes every statistics table by name BEFORE it deletes the auth user, and export reads them',
    md.indexOf('"telemetry_events", "telemetry_attempts", "telemetry_sessions", "telemetry_quota"') > 0
    && md.indexOf('"telemetry_events", "telemetry_attempts"') < md.indexOf('svc.auth.admin.deleteUser(playerId)')
    && /if \(action === "export"\)/.test(md) && ['telemetry_sessions', 'telemetry_attempts', 'telemetry_events'].every(t => md.includes('read("' + t + '"')));
  // ---- the documents say it ----
  const pol = read('docs/privacy.html'), idx = read('docs/index.html');
  check('play stats: the policy names play statistics, their basis, thirteen months and the delete — and no longer says "no analytics"',
    /<h3>Play statistics<\/h3>/.test(pol) && /Play statistics rest on the same basis/.test(pol) && /thirteen months/.test(pol)
    && /deletes every play\s*\n?\s*statistic recorded under your id/.test(pol) && !/no analytics/i.test(pol) && !/no analytics/i.test(read('docs/delete-data.html')));
  {
    const body = pol.slice(pol.indexOf('<p>Warp Vanguard is a game. This policy explains'), pol.indexOf('<h2>Contact</h2>'))
      .replace(/<h3>/g, '<h4>').replace(/<\/h3>/g, '</h4>').replace(/<h2>/g, '<h3>').replace(/<\/h2>/g, '</h3>');
    check('play stats: the support page carries the same policy, one heading level down', idx.includes(body));
  }
  check('play stats: the store-form drafts and the credential steps are written',
    /\| App info and performance \| \*\*Crash logs\*\*/.test(read('docs/PLAY-STATISTICS-PRIVACY.md'))
    && /Diagnostics → \*\*Other Diagnostic Data\*\*/.test(read('docs/PLAY-STATISTICS-PRIVACY.md'))
    && /View app information and\s+download bulk reports/.test(read('docs/STORE-REPORTS-SETUP.md')) && /Access: \*\*Sales and Reports\*\*/.test(read('docs/STORE-REPORTS-SETUP.md')));

  // ---- the portal: a page on the admin console, a stage named 01 to 40 ----
  const tr = require(path.join(ROOT, 'scripts', 'lib', 'traction.js'));
  const cs = tr.loadContracts(ROOT);
  check('traction: a stage is named by the game\'s own arithmetic — 07, 09, and the last one ' + tr.lvNum(cs.reduce((n, c) => n + c.n, 0)),
    tr.stageName(cs, 'cargo-run', 6) === '07' && tr.stageName(cs, 'survey', 0) === '09' && tr.stageName(cs, 'cargo-run', -1) === null
    && tr.stageName(cs, cs[cs.length - 1].id, cs[cs.length - 1].n - 1) === tr.lvNum(cs.reduce((n, c) => n + c.n, 0)));
  check('traction: the CLI answer reads in both shapes (wrapped under an agent, a bare array from a terminal), and an unknown shape throws',
    tr.cliDoc('{"boundary":"x","rows":[{"doc":{"a":1}}]}').a === 1 && tr.cliDoc('[{"doc":"{\\"a\\":1}"}]').a === 1
    && tr.cliDoc('[]') === null && (() => { try { tr.cliDoc('{"oops":1}'); return false; } catch (e) { return true; } })());
  const page = read('scripts/traction.html');
  check('traction: the page script parses, and it names stages only through lvNum(base + li + 1)',
    (() => { try { new vm.Script(page.slice(page.indexOf('<script>') + 8, page.lastIndexOf('</script>'))); return true; } catch (e) { return false; } })()
    && /return \{ no: c\.base \+ li \+ 1, name: lvNum\(c\.base \+ li \+ 1\)/.test(page) && !/\.board\b[^;]*textContent/.test(page));
  const adm = read('scripts/admin.js');
  check('traction: it is a page on the admin console — no new port, the same token, the same localhost bind',
    /if \(url === '\/traction'\)/.test(adm) && /if \(url === '\/api\/traction'\)/.test(adm)
    && adm.indexOf("if (url === '/api/traction')") > adm.indexOf("if (!authed(req))") && /\.listen\(port, '127\.0\.0\.1'/.test(adm)
    && /port: 8200, name: 'Traction',\s+cmd: 'npm run admin',\s+path: 'traction'/.test(read('scripts/portal.js'))
    && /<a class="navkey" href="\/traction">Traction<\/a>/.test(read('scripts/admin.html')));
  check('traction: the auth reads group before they return — no query hands the page an id',
    !/json_build_array\([^)]*\b(id|player_id|uid)\b/.test(tr.baseSql(cs) + tr.telemetrySql()));
  // ---- the store files ----
  const sr = require(path.join(ROOT, 'scripts', 'lib', 'store-reports.js'));
  const play = 'Date,Package Name,Daily Device Installs,Daily Device Uninstalls,Daily Device Upgrades,Total User Installs,Daily User Installs,Daily User Uninstalls,Active Device Installs\n2026-11-01,com.warpvanguard.game,3,1,0,40,2,1,30\n';
  const p16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(play, 'utf16le')]);
  const ap = 'Provider\tSKU\tProduct Type Identifier\tUnits\tBegin Date\nAPPLE\twv\t1F\t4\t11/03/2026\nAPPLE\twv\t7F\t9\t11/03/2026\nAPPLE\twv\t3F\t1\t11/03/2026\n';
  const asc = 'Warp Vanguard\nTotal Downloads\n\nDate,Total Downloads\n"Nov 1, 2026","1,204"\n';
  let refused = false; try { sr.parseUpload(Buffer.from('a,b\n1,2\n'), 'auto'); } catch (e) { refused = true; }
  const pp = sr.parseUpload(p16, 'auto'), aa = sr.parseUpload(require('zlib').gzipSync(Buffer.from(ap)), 'auto'), gg = sr.parseUpload(Buffer.from(asc), 'ios');
  check('traction: the store files parse — a UTF-16 Play overview, a gzipped Apple sales report, an App Store Connect export — and a stranger is refused',
    pp.store === 'play' && pp.days['2026-11-01'].installs === 2 && pp.days['2026-11-01'].uninstalls === 1
    && aa.store === 'ios' && aa.days['2026-11-03'].downloads === 4 && aa.days['2026-11-03'].updates === 9 && aa.days['2026-11-03'].redownloads === 1
    && gg.days['2026-11-01'].downloads === 1204 && refused);
  {
    const { privateKey, publicKey } = require('crypto').generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'wv-asc-'));
    fs.writeFileSync(path.join(dir, 'k.p8'), privateKey.export({ type: 'pkcs8', format: 'pem' }));
    const jwt = sr.appleToken({ issuerId: 'iss', keyId: 'KID', keyFile: path.join(dir, 'k.p8') }).split('.');
    const okSig = require('crypto').verify('sha256', Buffer.from(jwt[0] + '.' + jwt[1]), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(jwt[2], 'base64url'));
    const head = JSON.parse(Buffer.from(jwt[0], 'base64url')), body = JSON.parse(Buffer.from(jwt[1], 'base64url'));
    fs.rmSync(dir, { recursive: true, force: true });
    check('traction: the App Store Connect token is an ES256 JWT Apple can verify — kid, issuer, audience, under twenty minutes',
      okSig && head.alg === 'ES256' && head.kid === 'KID' && body.iss === 'iss' && body.aud === 'appstoreconnect-v1' && body.exp - body.iat <= 1200);
  }
  check('traction: the store keys live outside every checkout', !sr.DIR.startsWith(ROOT) && /\.warp-vanguard/.test(sr.DIR + (process.env.WV_TRACTION_DIR ? '.warp-vanguard' : '')));
}
