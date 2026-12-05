'use strict';
// PARKED AWAITING THE RUNNER: per-pad ack, and the standby metronome.
//
// Each pad acks on the frame it lands — a fifth apart, low then high, so two pads are an
// ascending pair that resolves into the warp take rather than the same blip twice. The
// rumble goes to that hand's side only, which is the cheapest way to say WHICH pad
// registered on a device with no cursor. Driven off an edge (`padArm`) and not off
// padHold, or a held thumb would rumble sixty times a second while the other hand moves.
//
// The standby pip stands down as soon as any hand arrives. Once one pad is down the game
// is not idling, it is waiting for one specific thing, and a metronome over that reads as
// "still nothing happening".
//
// A FUNCTION because two screens are the parked wait now: the plain parked lane
// (S.PLAY, below the resume hold) and the pre-run mission disc (S.INFO, near the
// top of update) — one behavior, one place to keep it.
function padParkAck(dt) {
  for (let i = 0; i < 2; i++) {
    if (padHold[i] === padArm[i]) continue;
    padArm[i] = padHold[i];
    if (!padHold[i]) continue;            // lifting is silent — no scolding
    const other = padHold[i ? 0 : 1];
    sfx.padPress(other, i);
    buzz(other ? [30, 25, 55] : 30, { side: i, strong: other ? 0.8 : 0.5, weak: 0.6 });
  }
  if (padHold[0] || padHold[1]) gatePip = 1.1;
  else {
    gatePip -= dt;
    if (gatePip <= 0) { gatePip = 1.1; tone(960, 0.03, 'sine', 0.03); }
  }
}
function update(dt) {
  if (state === S.INFO && infoOutAt && time - infoOutAt >= 0.18) {
    const wasVerdict = infoCard === 'verdict';
    infoOutAt = 0;
    state = S.PLAY;
    if (wasVerdict) endLevel(true); // the case closes
    else { time += dt; return; } // resume frame: only un-pause — gameplay advances from the
    // NEXT step, so this (unrecorded, INFO-started) frame doesn't silently advance the sim and
    // desync a run's PLAY-only trace from the verifier's briefing-free replay
  }
  time += dt;
  updateMusic(dt);
  tickPadRumble(); // the controller's hold channel rides the charge

  // A BRIEFING DISC HOLDS THE WARP.
  //
  // The boot ceremony was already safe behind a card: the `state !== S.PLAY` return
  // further down is ahead of the intro block, so the ring lock-on and the power ramp
  // cannot run during S.INFO. But these two lines sit ABOVE that return and did run —
  // laneFlow spooled all the way to full warp, because S.INFO counted as flowing, and
  // the warp dive burned off. So by the time the disc was released the lane was
  // already at speed and the acceleration had happened behind the card.
  //
  // Held here instead, so releasing the disc is the moment the warp begins — sound and
  // picture together, out of the same slow drift the menu sits in, arriving on the same
  // beat the ring locks onto the lane.
  //
  // Scoped to the PRE-RUN card (`introT < INTRO_DUR`). A mid-run briefing — a first
  // wall, a boss arrival — is already in the lane at speed, and braking to a
  // standstill and re-spooling 2.4s each time one appeared would be far worse than
  // letting it fly.
  const discHold = state === S.INFO && introT < INTRO_DUR;
  // …AND THE RUNNER HOLDS THE LAUNCH.
  //
  // Once the disc is released the lane STAYS parked until both thumbs are on the pads.
  // See the intro block below for why the gate moved to the front; what matters here is
  // that the two holds are the same hold, so everything the disc parks — the lane, the
  // dive, the take — is also parked by the wait for hands, and releasing the disc into
  // an empty cockpit changes nothing on screen.
  const laneHold = discHold || preLaunch();

  // THE MISSION DISC IS THE PRE-WARP SCREEN. A briefed deploy used to be two
  // screens: read the disc, tap it away, and only THEN meet the parked lane and
  // its wait for hands — a click-through whose whole yield was the WARP LANE
  // READY plate. Merged: under a PRE-RUN disc the pads are already live
  // (60-input and the gamepad's stick gate feed them exactly as they feed the
  // parked lane), preT runs so the thumb ghosts demonstrate on the real pads,
  // and BOTH THUMBS DOWN is what releases the disc. The disc's out-animation
  // hands straight into the boot: state flips to S.PLAY at the top of update,
  // the still-held thumbs latch the ceremony, and the warp is the consequence
  // of the player's own grip — same beat as an unbriefed launch.
  //
  // Scoped by preLaunch(), which is true under a disc ONLY before a run is
  // armed: mid-run cards (a first wall, a boss arrival) and the closure verdict
  // keep their tap-to-dismiss, and the second pad's ack doubles as the
  // release's sound, so nothing extra fires here.
  if (discHold && preLaunch()) {
    preT += dt;
    padParkAck(dt);
    if (!infoOutAt && padHold[0] && padHold[1] && padsLanded()) infoOutAt = time; // H-07: the pads must have arrived (line read) before a grip launches
  }

  // THE DIVE WAITS FOR THE DOCK. warpT is the level's entry shove — 0.9s of 5x bore
  // scroll, stretched smears and a lifted field. Released at launch it burned off during
  // the quietest part of the spool, where the lane is barely moving and there is nothing
  // for it to shove; by the time the ring actually docked it was spent. Held through the
  // pre-dock window instead, so the violence and the threshold are the same moment.
  if (!laneHold && !(introLatch && introT < BOOT_LOCK)) warpT = Math.max(0, warpT - dt);
  const warp2 = warpT / 0.9;
  // laneFlow: SPOOL UP from a dead stop on launch; brake down slow — EXCEPT on an
  // arrival, which is the opposite of a glide.
  //
  // The spool-up used to take 0.5s, which is not a spool-up: the lane was simply at
  // speed by the time you looked at it, and the standstill it started from was never
  // on screen long enough to be a standstill. WARP_SPOOL stretches it to the length
  // of the warp-in take that now plays over it, so the whole acceleration is
  // something you watch — the streaks draw out of their own stars, the wall bands
  // pick up, the bore opens — rather than a state the game is already in.
  //
  // It stays PURELY VISUAL. Nothing in scoring, spawning or hit resolution reads
  // laneFlow (only the painters do), so lengthening it cannot change a run's
  // outcome — the fixed-timestep tests hold it to that.
  //
  // This one number is the drop-out of warp. drawStreaks scales every smear by
  // laneFlow, so braking it collapses all 300 warp lines back into the points
  // that were making them. Over 2.6s that read as the lane politely winding
  // down; over WARP_COLLAPSE.brake it reads as the stars stopping, which is the
  // thing itself. A loss still winds down slowly — nothing has arrived.
  // laneHold parks the lane before a run has been launched: until the card is released
  // AND the runner's hands are on the pads, the ship is drifting in open space exactly
  // as it does on the menu, and the warp is still ahead of you rather than behind.
  const flowTgt = laneHold ? 0
    : (state === S.PLAY || state === S.PAUSE || state === S.INFO) ? 1 : 0;
  // ~0.45s to clear once the menu takes over; instant back to 1 on the way in,
  // because a run must never fade UP over the player
  const runTgt = state === S.MENU ? 0 : 1;
  runVis = runTgt > runVis ? 1 : Math.max(0, runVis - dt / 0.45);
  if (runVis <= 0 && enemies.length + ghosts.length + pickups.length + particles.length) {
    enemies.length = ghosts.length = pickups.length = particles.length = 0;
    popups.length = 0; rimFX.length = 0; latches.length = 0; killStreaks.length = 0; x10FxT = 0;
  }
  // THE LAUNCH CURVE.
  //
  // A linear spool is constant acceleration — honest, and completely undramatic: the
  // lane just gets faster at a fixed rate for 2.4s and arrives nowhere in particular.
  // What a jump needs is a THRESHOLD, and there is already an event on this clock worth
  // crossing: BOOT_LOCK, the moment the ring finishes riding in and DOCKS onto the lane.
  //
  // So the drive winds up under a lane that has barely started moving (`held`, eased in
  // — the picture deliberately lagging the take, which sits at 1% for its first tenth
  // and climbs from there; engines spool before a ship moves), and the dock is what lets
  // go. From there the lane takes the ship and full warp lands inside the take's
  // plateau. The ring locking on and the jump are ONE beat instead of two events that
  // happen to be scheduled near each other — and the shove is the level's own warp dive
  // (`warpT`, held until launch above), so it is the existing kick landing on the
  // existing dock rather than a new effect bolted on.
  //
  // The curve is a FLOOR, not an assignment, and a lane already faster than it brakes
  // down into it at the normal rate. Both halves matter. Launching from the parked
  // standstill — the only path the ceremony is designed around — the floor is the whole
  // story and the lane is monotonic, so a mid-ceremony pause or briefing cannot make it
  // fall back and re-accelerate. But a level can also be entered with the lane still at
  // speed (straight into the next one, or a retry caught before the collapse finished),
  // and there a floor alone would PIN it at whatever it inherited: assigning the curve
  // outright would snap full warp down to a crawl in one frame, so it winds down instead
  // and the curve picks it up when they meet.
  const WL = WARP_LAUNCH;
  if (introLatch && introT < INTRO_DUR) {
    const u = introT / BOOT_LOCK;
    const c = introT < BOOT_LOCK
      ? WL.held * Math.pow(u, WL.ease)
      : WL.held + (1 - WL.held) * (1 - Math.pow(1 - Math.min(1, (introT - BOOT_LOCK) / WL.jump), 3));
    laneFlow = laneFlow < c ? c : Math.max(c, laneFlow - dt / 0.45);
  }
  else if (laneFlow < flowTgt) laneFlow = Math.min(flowTgt, laneFlow + dt / WARP_SPOOL);
  else if (laneFlow > flowTgt)
    laneFlow = Math.max(flowTgt, laneFlow - dt / (state === S.END ? (endWin ? WARP_COLLAPSE.brake : 1.0) : 0.45));
  // the wall streams at EXACTLY the traffic speed — leaks stay glued to it
  // forward, except while the course's tape winds back — and only on a frame that
  // actually winds it. qualRewindTick (below) writes laneVel each tick it slides, but
  // a pause returns before it (the `state !== S.PLAY` return) and so does the resume
  // count; both used to leave laneVel frozen at its last value — about -9 early in
  // the slide — and the bore, the river and the deep field ran backwards through the
  // whole pause (2026-10-10). Not winding this frame: the lane is not moving back.
  if (!(tut && tut.rewind) || state !== S.PLAY || resumeHold > 0) laneVel = 1;
  const flowMul = laneFlow * laneVel;
  tunnelScroll = (tunnelScroll + dt * (state === S.PLAY ? trafficSpeed * 10 : 0.5) * (1 + warp2 * 4) * flowMul) % 10;
  wallDist += dt * (state === S.PLAY ? trafficSpeed : 0.05) * (1 + warp2 * 4) * flowMul;
  shake = Math.max(0, shake - dt * 3);
  redFlash = Math.max(0, redFlash - dt * 2);

  // particles & popups & bolts always animate
  for (const p of particles) { p.x += p.vx * dt * 60; p.y += p.vy * dt * 60; p.vx *= 0.96; p.vy *= 0.96; p.life -= p.decay * dt; }
  particles = particles.filter(p => p.life > 0);
  for (const gh of ghosts) gh.t += dt;
  ghosts = ghosts.filter(gh => gh.t < DECOMP.glitchT);
  for (const rp of ripples) rp.t += dt;
  ripples = ripples.filter(rp => rp.t < DECOMP.rippleT);
  for (const p of popups) { p.y -= 30 * dt; p.life -= dt * 0.9; }
  popups = popups.filter(p => p.life > 0);
  shieldFlashT = Math.max(0, shieldFlashT - dt);
  shieldUpT = Math.max(0, shieldUpT - dt);
  for (const st of killStreaks) st.t += dt;
  killStreaks = killStreaks.filter(st => st.t < 0.15); // must match DUR in the draw pass
  for (const b of bolts) b.life -= dt;
  bolts = bolts.filter(b => b.life > 0);

  if (state !== S.PLAY) {
    endT += dt;
    if (state === S.END && endDropT >= 0 && endDropT < 8) endDropT += dt;
    return;
  }

  if (endless) LV = endlessCfg(levelT); // difficulty tracks survival time
  const L = LV;

  // resume hold: brief 3-2-1 after unpausing so nobody dies blind
  if (resumeHold > 0) {
    resumeHold -= dt;
    const d2 = Math.max(1, Math.ceil(resumeHold / 0.3));
    if (d2 !== resumeDigit) { resumeDigit = d2; sfx.count(); }
    if (resumeHold > 0) return;
  }
  // THE RUNNER STARTS THE CEREMONY.
  //
  // The thumb gate used to sit at INTRO_GATE, near the END of the boot: the ceremony
  // started itself the instant the disc cleared, and the player was asked for their hands
  // only after the one part worth watching — the lane spooling up out of a standstill,
  // the ring riding in and docking — had already played to someone who had not done
  // anything yet. All that was left for them was the paperwork at the far side of it.
  //
  // Inverted. The clock does not start until both thumbs are down, so the warp-in is the
  // consequence of the player's own hands, and the wait before it is a real held moment
  // instead of dead air behind a card. It also deletes a whole state: there is no longer
  // a ceremony that can stall halfway.
  //
  // `introT` is HELD at 0 rather than run negative, so every consumer keeps its existing
  // timing — the boot is DEFERRED, not re-timed. preLaunch() is what distinguishes a held
  // 0 from frame 0 of a running boot; preT is the parked clock the pre-launch card fades
  // and pulses on.
  //
  // (no disc guard needed here: the `state !== S.PLAY` return above already makes this
  // block unreachable while a card is up — verified, not assumed)
  // The parked ack (see padParkAck above) sits AHEAD of the latch deliberately.
  // Downstream of it — keyed off the parked stage — the SECOND pad never acked at
  // all: the frame it lands is the frame that launches, so the parked stage was
  // already gone, and the one press that matters most was the only silent one.
  if (!introLatch) padParkAck(dt);
  if (!introLatch && introT <= 0 && padHold[0] && padHold[1]) introLatch = true;
  const introPrev = introT;
  if (introLatch) introT += dt;  // launched: the boot now runs clean through to handover
  else preT += dt;               // parked: drifting, waiting on both thumbs
  const inIntro = introT < INTRO_DUR;
  // stage -1 is PARKED, and matches introStage's reset value so it fires nothing
  const stageNow = !introLatch ? -1
    : introT >= INTRO_DUR ? 4 : introT >= INTRO_GATE ? 3 : introT >= BOOT_LOCK ? 1 : 0;
  introStageChange(dt, introPrev, inIntro, stageNow);
  // effect timers run on real time; hit-stop scales the game clock
  fx.wide = Math.max(0, fx.wide - dt);
  fx.auto = Math.max(0, fx.auto - dt);
  fx.chain = Math.max(0, fx.chain - dt);
  tolVis += ((fx.wide > 0 ? 1.36 : 1) - tolVis) * Math.min(1, dt * 6);
  updateBarks(dt);
  if (commCur) { commT += dt; if (commT > barkHold) commCur = null; }
  let sdt = dt;
  if (hitStop > 0) { hitStop = Math.max(0, hitStop - dt); sdt *= 0.12; }
  // the REWIND scrub (70-update, qualRewind): the world holds while the tape winds the
  // bodies back, on real time, so the hold cannot hold itself up
  if (tut && tut.rewind) { sdt = 0; qualRewindTick(dt); }
  if (boss && boss.dying !== undefined) sdt *= 0.25; // the kill plays in slow motion
  if (!tut && !inIntro) levelT += sdt;

  // keyboard control (desktop testing) — controls always run at full speed.
  // A key drives its carriage by hand and so SUPERSEDES any pending bearing, or
  // the slew would haul the node back the moment the key pushed it out.
  // A replay owns every angle (see slewNodes), so a key held while one plays is ignored.
  const kSpd = tracePlay ? 0 : 4.5 * dt;
  if (!tracePlay && (keys['a'] || keys['A'] || keys['d'] || keys['D'])) nodes[0].slew = null;
  if (keys['a'] || keys['A']) nodes[0].angle -= kSpd;
  if (keys['d'] || keys['D']) nodes[0].angle += kSpd;
  if (!boss) {
    if (keys['ArrowLeft'] || keys['ArrowRight']) nodes[1].slew = null;
    if (keys['ArrowLeft'])  nodes[1].angle -= kSpd;
    if (keys['ArrowRight']) nodes[1].angle += kSpd;
  }
  // every scheme that named a bearing (a thumb landing on a pad, a deflected
  // stick) runs one step closer to it. AHEAD of updateLatches on purpose: the
  // ground a carriage covers this tick is ground the dead zones get to test.
  // Full-speed dt like the keys above — a control is not slowed by hitStop.
  slewNodes(dt);

  if (!inIntro) {
    if (tut) updateTutorial(sdt);
    else if (levelT < L.duration) { trySpawn(sdt); runBeats(); } // stop spawning once the run distance is covered
  }
  if (burstQ) {
    burstQ.t -= sdt;
    if (burstQ.t <= 0) { spawnEnemy(); burstQ.left--; burstQ.t = 0.35; if (!burstQ.left) burstQ = null; }
  }
  if (patternQ.length) { // choreographed volleys ride the real-time beat grid
    for (const q of patternQ) q.t -= dt;
    while (patternQ.length && patternQ[0].t <= 0) spawnEnemy(patternQ.shift().angle);
  }
  // NOTHING LAUNCHES THAT CANNOT LAND. A pickup needs a full transit to reach the
  // ring, and the filler's clock ran right up to the final second — so a drop
  // released at the end was still out in the bore when the lane was already
  // cleared, and it hung there in the mission report as litter. The window now
  // shuts a whole transit (plus a beat to actually go and take it) before the
  // run's distance runs out. Endless has no end to run out of; authored pickup
  // beats keep their own timing, which is the designer's call.
  const dropWindow = endless || levelT < L.duration - travelTime() - 2;
  if (!inIntro && dropWindow) pickupT -= sdt;
  // …and the spacing law: a filler drop that would crowd a beat or a relief orb
  // re-arms for the remainder of the gap instead of landing on top of it. The
  // srand() draw is spent either way, so the seeded stream is identical whether
  // the guard fires or not (the same law the ride-fits guards follow).
  if (!tut && dropWindow && pickupT <= 0) {
    const wait = srand(20, 32);
    if (!pickAllowed()) pickupT = PICKUP_GAP - (levelT - lastPickT);
    else { pickupT = wait; if (!mutLive('noPickups')) spawnPickup(); }
  }
  // golden bonus streams ride in on their own clock, once the campaign has
  // taught them (level 5+) — free flow gets them throughout. None spawn near
  // a level's end: a ribbon must have time to be ridden AND spent
  if (!inIntro && !tut && !boss && (endless || levelIdx >= 4)) {
    ribbonT -= sdt;
    if (ribbonT <= 0) {
      // the ribbon also RESPECTS the ledger: it won't enter a window where a
      // dual-node arrival is already booked — it waits for a clean stretch
      if ((endless || levelT < L.duration - 14) && spawnAllowed('strip')) {
        ribbonT = srand(26, 40);
        spawnStrip();
      } else ribbonT = 2.5; // busy lane — try again shortly
    }
  }

  const g = geo();

  const waveMul = mutLive('fast') ? 1.35 : 1; // constant clock — surges live in endless L.speed
  trafficSpeed = L.speed * waveMul; // tunnel bands, hoops, river and glyphs all ride this (resetRun seeds the same product)
  const TOL = ARCFX.span * tolVis; // the arc IS the window — same span the node renders
  // a rebooting node (node-killer hit) covers nothing until it's back online
  const covers = (n, a) => !(n.deadT > 0) && Math.abs(angDiff(n.angle, a)) < TOL;
  const ringXY = a => ({ x: g.cx + Math.cos(a) * g.nodeR, y: g.cy + Math.sin(a) * g.nodeR });
  const railR = g.nodeR - Math.min(W, H) * 0.055 * 0.86;
  const nodeXY = n => ({ x: g.cx + Math.cos(n.angle) * railR, y: g.cy + Math.sin(n.angle) * railR });
  const nearest = a => Math.abs(angDiff(nodes[0].angle, a)) < Math.abs(angDiff(nodes[1].angle, a)) ? nodes[0] : nodes[1];

  // node-killer reboot: a fried optic counts down, then pops back online
  for (const n of nodes) if (n.deadT > 0) {
    const prevDead = n.deadT;
    n.deadT = Math.max(0, n.deadT - dt);
    // the reboot take whirs while the optic spins back up, timed so its
    // ENDING lands on the node popping back online
    const rs = sampleTrim.restart;
    const rebootAt = rs ? Math.min(2, rs.end - rs.start) : 0;
    if (sampleBufs.restart && prevDead >= rebootAt && n.deadT < rebootAt)
      playSample('restart', 1, Math.cos(n.angle) * 0.6);
    if (n.deadT === 0) {
      n.formAt = introT; // replay the materialize pop — the lens re-forms
      const p2 = nodeXY(n);
      burst(p2.x, p2.y, n === nodes[0] ? NODE_HEX[0] : NODE_HEX[1], 20, 4);
      popup(p2.x, p2.y - 22, 'EMITTER ONLINE', '#8fe0ff');
      if (!sampleBufs.restart) sfx.heal(); // synth stand-in when samples are absent
      buzz(15);
    }
  }

  if (!(tut && tut.rewind)) updateLatches(dt, inIntro, ringXY, nodeXY); // a clamp winding back neither burns nor bites
  // UNITE-VOLLEY: docking both nodes together sacrifices ALL other coverage
  // for half a second — the charge — then a focused bolt fires straight into
  // the bore. In the duel the bolt homes on the core instead.
  volley.cd = Math.max(0, volley.cd - dt);
  const bothAlive = !(nodes[0].deadT > 0) && !(nodes[1].deadT > 0);
  // hysteresis: docking engages inside 0.26 rad, but once charging, only a
  // DECISIVE split (0.45) releases — thumb jitter on glass can't fire it
  const dockGap = Math.abs(angDiff(nodes[0].angle, nodes[1].angle));
  const docked = state === S.PLAY && !inIntro && bothAlive
    && !(boss && (boss.introT < BOSS_CER || boss.dying !== undefined))
    && dockGap < (volley.charge > 0 ? 0.45 : 0.26);
  updateVolley(dt, docked, g);

  // The frame context every enemy reads. stripProg travels back OUT: whichever
  // enemy a node is riding sets it, and the trace drone below is driven by it.
  const C = { L, sdt, g, waveMul, TOL, covers, ringXY, nearest, docked, stripProg: -1 };
  // while the course's tape winds back (qualRewind) the bodies slide from where they were
  // missed — at or past the ring — so nothing may be judged until they are back out
  const rewinding = !!(tut && tut.rewind);
  if (!rewinding) for (const en of enemies) updateEnemy(en, C);
  stripSound(C.stripProg >= 0 && !rewinding, C.stripProg); // the trace drone lives and dies here

  // free-run surges: every SURGE_EVERY seconds the stream steps up (capped) — and it
  // never arrives unannounced: "SPEEDING UP IN 4..3..2..1", then the surge
  if (endless && !boss) {
    const surge = surgeIdx(levelT);
    const toNext = surgeToNext(levelT);
    // no cap on the announcement: surges past 6 press density instead of speed
    // (see endlessCfg's DEEP SURGES note) and they announce like every other
    if (toNext <= 4.2) {
      const cnt = Math.ceil(toNext);
      if (cnt !== surgeCount) { surgeCount = cnt; sfx.count(); } // HUD draws the big digits
    }
    if (surge !== surgeLevel) {
      surgeLevel = surge; surgeCount = -1;
      if (surge > 0) {
        popup(W / 2, H * 0.26, surge > 6 ? 'DEEP SURGE' : 'LANE SURGE' + (surge === 6 ? ' — MAX' : ''), '#ff9a3c');
        surgeWaveZ = SPAWN_Z; // the surge rides in from the deep
        sfx.speedUp();
        buzz(20, { strong: 0, weak: 0 }); // WORLD telegraph — phone only. The lane
        // announcing itself through the pad read as a random rumble.
        // SURGE RELIEF: a stability patch rides in behind every step-up — it
        // spawns at the horizon as the surge lands, so it arrives a breath
        // into the harder water. Time-fixed (the 100s marks), so weekly's
        // seeded script stays a pure function of the week.
        if (!mutLive('noPickups') && pickAllowed()) spawnPickup('health');
      }
    }
  }
  // BAND RELIEF (campaign): an authored hot stretch (intensity >= 1.7) ends,
  // and a stability patch rides in behind it — relief lands where the lane
  // just hurt, on the clock, never on a roll. The angle draws from a side
  // stream (like beats do) so the level's main seeded script stays untouched,
  // and the fired ledger lives outside LV — package data is never mutated.
  if (!endless && !tut && !qual && !boss && LV && LV.bands) {
    for (let bi = 0; bi < LV.bands.length; bi++) {
      const bd2 = LV.bands[bi];
      if ((bd2.intensity || 1) < 1.7 || reliefFired[bi]) continue;
      if (levelT < bd2.t1 + 1.0) continue;
      // RELIEF MUST BE ABLE TO MATTER. The drop had no end-of-lane guard, so a
      // hot band ending near the finish sent a patch that arrived after the run
      // was effectively over — measured as litter at 69.0s of a 70s lane, and on
      // three others. It now obeys the same dropWindow the filler does; a band
      // that ends too late simply sends nothing, because there is nothing left
      // for the patch to help with. (Gil, 2026-08-27: "a pointless life pickup
      // on the last enemy".)
      if (!dropWindow) { reliefFired[bi] = true; continue; }
      // …and the spacing law: hold the ledger entry open and try again next
      // frame rather than crowding an orb the player is still flying toward.
      // But relief EXPIRES. Its whole claim is that it lands where the lane just
      // hurt; one that waited out a crowded stretch and arrived 20s downstream
      // is no longer relief, it is a stray orb in calm water. If the gap never
      // opens within PICKUP_GAP of the band's own end, the patch is not sent.
      if (!pickAllowed()) { if (levelT > bd2.t1 + 1.0 + PICKUP_GAP) reliefFired[bi] = true; continue; }
      reliefFired[bi] = true;
      if (!mutLive('noPickups')) {
        const keep = spawnRng;
        spawnRng = mulberry32((0x4EA1F ^ (levelIdx * 7919 + bi * 104729)) >>> 0);
        spawnPickup('health');
        spawnRng = keep;
      }
    }
  }
  // the surge wavefront races from the horizon to the rim
  if (surgeWaveZ > 0) {
    surgeWaveZ -= dt * (SPAWN_Z - g.hitZ) / 0.9;
    if (surgeWaveZ <= g.hitZ) {
      surgeWaveZ = -1;
      shake = Math.min(shake + 0.45, 1); // it slams past the ring
    }
  }

  // pulse waves sweep down the tunnel, molecularizing every trap they pass
  for (const wv of pulseWaves) {
    wv.z += dt * 1.6;
    for (const en of enemies) {
      // never purge the golden bonus ribbon — the wave that the ribbon itself
      // charged shouldn't eat the next one
      if (en.dead || en.resolved || en.type === 'strip') continue;
      if (en.z <= wv.z) {
        en.dead = true;
        if (en.partner) en.partner.dead = true;
        const rg2 = ring(Math.max(en.z, 0.02), g);
        const px2 = rg2.x + Math.cos(en.angle) * rg2.r, py2 = rg2.y + Math.sin(en.angle) * rg2.r;
        // the body decompiles; a spray in the wave's own color signs the sweep
        decompile(en.angle, en.z, en);
        burst(px2, py2, `rgb(${wv.col})`, 12, 4);
        rimFX.push({ a: en.angle, t: 0.4, col: wv.col });
        spawnKillStreak(en.angle, en.z);
        wv.kills++;
        score += Math.round(60 * mutMul()); // flat bounty — no combo, no zap credit
      }
    }
    // THE DUEL'S ONLY WOUND. The wavefront reaches the machine's depth and is
    // judged — bossPulseHit owns the verdict (the mimic fizzles a wrong colour;
    // everyone else takes the hit). hitBoss keeps one wave from being judged twice.
    if (boss && !wv.hitBoss && boss.introT >= BOSS_CER && boss.dying === undefined && wv.z >= boss.z) {
      wv.hitBoss = true;
      bossPulseHit(wv);
    }
    if (wv.z > SPAWN_Z && wv.kills) popup(W / 2, H * 0.4, 'PULSE PURGE ×' + wv.kills, '#8fe0ff');
  }
  pulseWaves = pulseWaves.filter(wv => wv.z <= SPAWN_Z);
  enemies = enemies.filter(e => !e.dead && (e.type === 'strip' || e.z > 0.03)); // strip heads outlive z=0 while the tail crosses
  for (const fx2 of rimFX) fx2.t -= dt;
  rimFX = rimFX.filter(fx2 => fx2.t > 0);
  x10FxT = Math.max(0, x10FxT - dt);
  for (const n of nodes) {
    n.recoil = Math.max(0, (n.recoil || 0) - dt * 4);
    n.dip = Math.max(0, (n.dip || 0) - dt / ARCFX.refill); // spent arc energy refills
  }

  if (!(tut && tut.rewind)) updatePickups(dt, sdt, L, g, covers, ringXY); // a relay winding back is not caught

  // the leech duel
  if (boss) {
    updateBossFight(dt, g);
    if (!boss || state !== S.PLAY) return; // victory mid-update
  }

  laneClock(L, g, dt);

  if (integrity <= 0) { endLevel(false); return; }
  if (!tut && !endless && levelT >= L.duration) {
    if (L.boss) { if (!boss) spawnBoss(); }
    else if (enemies.length === 0) endLevel(true);
  }
}
// ONE STEP OF THE LANE CLOCK — the number the HUD countdown prints and the number
// the progress arc divides by, which is why there is only one of it. See laneEnd
// in 40-state for the two regimes and why the follower exists.
//
// It runs AFTER the frame's spawns, kills and the enemies filter, so `enemies`,
// `burstQ` and `patternQ` already hold this frame's truth. It writes nothing the
// sim reads, so a run's score, its trace and its board id are untouched.
function laneClock(L, g, dt) {
  if (tut || endless) { laneEnd = laneEndShow = 0; return; } // neither mode has an end to count to
  // the bound: a release at the last legal instant, its burst queue behind it, and
  // the slowest body then covering the whole bore. Constant for the level — bandCfg
  // never retunes speed or duration. ARMOUR is the slow body (0.82×), so a lane that
  // can never produce one gets the tighter, still honest bound; that alone halves the
  // handover step on the early stages. A ribbon is slower still, but it stops
  // spawning a full 14s before duration and can never be the last thing flying.
  const armour = L.heavies > 0 || (L.bands || []).some(b => b.mix && b.mix.heavies > 0);
  const bound = L.duration + BURST_DRAIN + (SPAWN_Z - LANE_EXIT_Z) / (L.speed * (armour ? 0.82 : 1));
  if (L.boss) laneEnd = L.duration;      // spawnBoss WIPES the bore at duration — nothing trails the clock
  else if (levelT < L.duration) laneEnd = bound;
  else {
    // spawning is over: walk what is left and take the last one out
    let end = levelT;
    const run = (SPAWN_Z - LANE_EXIT_Z) / trafficSpeed; // a still-queued release's own trip
    if (burstQ) end = Math.max(end, levelT + burstQ.t + 0.35 * (burstQ.left - 1) + run);
    for (const q of patternQ) end = Math.max(end, levelT + q.t + run);
    for (const e of enemies) {
      const spd = trafficSpeed * (e.speedMul || 1);
      if (spd <= 0) continue;
      // a ribbon dies when its TAIL clears the ring; every other body when it
      // passes the exit plane
      const d = e.type === 'strip' ? e.z + e.len - g.hitZ : e.z - LANE_EXIT_Z;
      if (d > 0) end = Math.max(end, levelT + d / spd);
    }
    laneEnd = Math.min(laneEnd || bound, end); // only ever DOWN — a countdown may not rewind
  }
  const want = Math.max(0, laneEnd - levelT);
  const shown = Math.max(0, laneEndShow - levelT);
  // THE LAST SECOND IS NEVER SMOOTHED. A follower still closing on the truth when the
  // lane shuts would print 0:01 over LANE SECURED — the exact lie the clock exists to
  // stop. Inside a second the correction is smaller than the readout's own rounding,
  // so the snap cannot be seen; outside it, the ease absorbs the handover step.
  laneEndShow = want < 1 ? laneEnd
    : levelT + (laneEndShow ? shown + (want - shown) * Math.min(1, dt * 1.5) : want);
}
// The boot sequence's stage transitions: ring lock-on, nodes powering up, the
// systems check signing off. Fires only on the frame a stage actually changes.
function introStageChange(dt, introPrev, inIntro, stageNow) {
  if (stageNow !== introStage && introT < INTRO_DUR + 1) {
    introStage = stageNow;
    if (stageNow === 0) { // LOCKING ON LANE: approach rumble + rangefinder pips closing in
      // THE WARP ENGAGES HERE, and this stage now fires on the frame the runner's second
      // thumb lands (see the gate in update()) — so the take, the ring's lock-on and the
      // acceleration out of the menu's slow drift all begin at the player's own touch.
      // warp-in is 2.44s; the launch curve reaches full warp at 2.25s, inside the take's
      // plateau, and the boot hands over control at 2.9s.
      playSample('warpIn');
      // the startup take runs from the top of the boot, pre-cut to length
      bootSample = playSample('startup');
      if (!bootSample) {
        tone(36, BOOT_LOCK, 'sine', 0.10, 58);
        crackle(BOOT_LOCK, 70, 300, 0.8, 0.22);
        for (let k = 0; k < 7; k++) {
          const dly = BOOT_LOCK * (1 - Math.pow(1 - (k + 1) / 7.6, 1.9));
          tone(1240, 0.016, 'square', 0.03 + k * 0.004, null, null, dly);
        }
      }
    } else if (stageNow === 1) { // the DOCK — the startup take's own thump owns this beat
      // the nodes' amber reboot ramp starts HERE — so does their whir
      bootNodeSample = playSample('restart');
      if (!bootSample) {
        tone(90, 0.25, 'sine', 0.24, 40);
        tone(1850, 0.02, 'square', 0.07);
        crackle(0.3, 1100, 240, 1.4, 0.5);
        crackle(0.7, 160, 1100, 2, 0.28, 0.15); // everything charging at once through the ramp
      }
      buzz(35);
    } else if (stageNow === 4) { // GODSPEED: squelch open, terse double ack, engage
      sfx.bootGodspeed();
      buzz([20, 30, 50]);
      // the handover line. Not 'godspeed, runner.' any more: the deploy barks 1.5s later
      // already speak to the runner, so Command's own line names the RELEASE — the thing
      // that just happened on this frame — and keeps godspeed for the send-off.
      commCur = { s: 'CMD', m: 'Vanguard released, Godspeed.' }; commT = 0;
    }
  }
  // nodes and consoles finish their power ramp together — both lenses re-form
  // node-killer style, and the checks sign off with one flat double click
  if (introPrev < BOOT_ON && introT >= BOOT_ON && introPrev < INTRO_DUR) {
    const gI = geo(), railRI = gI.nodeR - Math.min(W, H) * 0.055 * 0.86;
    for (let i = 0; i < 2; i++) {
      burst(gI.cx + Math.cos(nodes[i].angle) * railRI, gI.cy + Math.sin(nodes[i].angle) * railRI,
        NODE_HEX[i], 16, 4);
      nodes[i].formAt = introT; // replay the materialize pop
      nodes[i].formedFx = true;
    }
    if (!bootNodeSample) { // sign-off clicks — only when no whir is carrying the ramp
      tone(1500, 0.014, 'square', 0.05);
      tone(215, 0.07, 'square', 0.05); tone(260, 0.07, 'square', 0.04);
      tone(1250, 0.02, 'square', 0.06, null, null, 0.09);
      tone(1250, 0.02, 'square', 0.06, null, null, 0.18);
    }
    buzz(15);
  }

}
// Rim walls: telegraph (dashed arc arms) -> bite -> 3s burn-off. A node sliding
// into a live clamp fries, node-killer style — route around it.
function updateLatches(dt, inIntro, ringXY, nodeXY) {
  // rim walls: telegraph (dashed arc arms) -> bite -> 3s burn-off. A node
  // sliding into the live clamp fries, node-killer style — route around it
  if (!inIntro) for (const lt of latches) lt.t += dt;
  latches = latches.filter(lt => lt.t < lt.tele + lt.dur);
  for (const lt of latches) {
    if (!lt.bit && lt.t >= lt.tele) { // the wall bites into the rail
      lt.bit = true;
      if (lt.tele > 0) {
        const hp2 = ringXY(lt.a);
        burst(hp2.x, hp2.y, '#ff9a3c', 18, 4);
        popup(hp2.x, hp2.y - 20, 'RAIL LATCHED', '#ffb478');
        sfx.railLatched(Math.cos(lt.a) * 0.6);
        buzz(25, { strong: 0, weak: 0 }); // WORLD telegraph — phone only
      }
    }
    const lt2 = lt.t - lt.tele;
    if (lt2 < lt.arm) continue; // a beat of grace before it can hurt
    const half = lt.span0 * (1 - lt2 / lt.dur);
    for (let i = 0; i < 2; i++) {
      if (nodes[i].deadT > 0) continue;
      if (Math.abs(angDiff(nodes[i].angle, lt.a)) < half) { // crossed the clamp
        nodes[i].deadT = 2;
        fryDrain(i); // the fry tax: a dead zone bleeds the orb you were building
        const p2 = nodeXY(nodes[i]);
        burst(p2.x, p2.y, '#ff9a3c', 22, 4);
        popup(p2.x, p2.y - 24, 'EMITTER FRIED', '#ffb478');
        sfx.fry(Math.cos(nodes[i].angle) * 0.6);
        redFlash = Math.max(redFlash, 0.5);
        shake = Math.min(shake + 0.5, 1);
        buzz([40, 30, 60], { side: i, strong: 1, weak: 0.7 }); // THAT trigger burns
      }
    }
  }

}
// ---------- THE VOLLEY'S BLAST ----------
// The unite-volley costs both thumbs for half a second and then 1.25s of
// recharge, and for all that it used to delete exactly one red. In a busy lane
// that is a losing trade, which is why the shot was the one mechanic nobody
// spent. It now DETONATES on whatever it hits.
//
// The reach is bounded on BOTH axes, unlike a purge wave: this is a burst around
// the impact, not a sweep of the bore. A blast bounded in depth alone would be a
// full ring at that depth, which is far too much for an ordinary kill.
//
// THE REGION IS AN ELLIPSE, not a box. A box would reach its full depth even at
// the far edge of its angle, which is a corner no blast has — a detonation falls
// off in every direction at once. The two constants are its semi-axes, so a
// neighbour straight ahead still gets the full depth reach and one off to the
// side has to be nearer to be taken.
//
// What the blast takes is exactly what the BOLT takes: single plain reds and
// heavy armor. Barrier pairs and phase-locked taps stay keyed work for the nodes
// themselves — that law predates this and an area weapon that broke it would
// hollow out every lock lane.
//
// It pays like any volley kill (volleyKill), so the pulse economy stays
// interception's alone, and the blast never chains: only the bolt's own direct
// hit detonates.
// THE SIZE, MEASURED (2026-08-28). 0.20 / 0.90 was a blast in name only. Across
// 4062 traffic snapshots taken from every non-boss lane, live neighbours sit a
// MEDIAN 0.61 apart in depth and 1.66 rad apart in angle, so an ellipse with a
// 0.20 semi-axis in depth reached past nobody: it paid 0.03 extra kills on a
// well-aimed shot and the bolt's own 0.30 rad corridor did all the work. A
// weapon that parks both thumbs for half a second and then sits out 1.25s has
// to pay more than one red, or nobody spends it — and nobody did.
//
// 0.70 / 2.00 is the settled size. It pays about 1.0 extra kills on a well-aimed
// shot, takes three or more bodies on 38% of them, and tops out near 8 on a
// crowded lane. The bench keeps climbing above that, but the DRAWN region is the
// limit, not the arithmetic: at 1.00 / 2.40 the ellipse swallows the whole bore
// and reads as a screen wipe, which is the objection that rules out a full ring
// above.
const VOLLEY_BLAST_Z = 0.70;  // semi-axis along the bore
const VOLLEY_BLAST_A = 2.00;  // semi-axis around the ring, radians
const volleyFX = [];          // draw-only, see drawVolleyBlasts
// Whether the blast — or the bolt itself (updateVolley) — may take this one.
// One law, two callers, one definition.
const blastTakes = en => !(en.dead || en.resolved || en.failed)
  && en.type !== 'strip' && en.type !== 'line' && !en.partner && en.lock === undefined;
// inside the ellipse: the two reaches are semi-axes, so this is 1 on the boundary
const blastReaches = (en, hit) => {
  const dz = (en.z - hit.z) / VOLLEY_BLAST_Z;
  const da = angDiff(en.angle, hit.angle) / VOLLEY_BLAST_A;
  return dz * dz + da * da <= 1;
};
// ONE KILL, ONE LEDGER. The bolt's own hit and the blast both come through here,
// so a blast kill can never drift from a bolt kill.
// A VOLLEY KILL IS A KILL. It advances the combo and takes the combo
// multiplier, and interdiction at RANGE pays a depth bonus on top —
// pre-clearing deep traffic is how a power player spends the dock, and
// how a defensive player buys room for the incoming interceptions.
// What it still never does: no perfect ×2 (a bore bolt has no aim
// grade) and no pulse feed — the pulse economy stays interception's
// alone. The real price is unchanged: both thumbs parked for the
// charge, then the 1.25s recharge gap.
// Returns true for armor, which is the one thing that stops the bolt.
function volleyKill(en, g, vx, vy) {
  en.dead = true;
  if (combo === 0) comboStartT = levelT;
  combo++;
  if (combo > maxCombo) { maxCombo = combo; maxComboStart = comboStartT; }
  if (comboStartT === maxComboStart) maxComboSec = levelT - maxComboStart;
  const depthQ = clamp((en.z - g.hitZ) / (SPAWN_Z - g.hitZ), 0, 1);
  const deep = Math.round(140 * depthQ);
  const vb = Math.round(((en.type === 'heavy' ? 250 : 60) + deep) * mutMul()) * scoreMul();
  score += vb; zaps++; // a volley kill is a kill in the style tiebreak too (H-25)
  decompile(en.angle, en.z, en);
  popup(vx, vy, (en.type === 'heavy' ? 'ARMOR DOWN +' : deep >= 40 ? 'DEEP +' : '+') + vb
    + (combo >= 3 ? '  x' + scoreMul() : ''), '#bfeaff');
  if (en.tut) popup(vx, vy - 30, 'NEUTRALIZED', '#7ee262'); // the label's verb, answered
  rimFX.push({ a: en.angle, t: 0.4, col: '140,225,255' });
  const volleyZapSampled = sfx.zap(1, Math.cos(en.angle) * 0.6);
  buzz(en.type === 'heavy' ? 25 : 12, en.type === 'heavy'
    ? { strong: 0.7, weak: 0.4 } : { strong: 0.18, weak: 0.45 });
  spawnKillStreak(en.angle, en.z);
  lastKillBeat(en);
  // the take layers under the kill; the synth accent still only fills a gap
  if (en.type === 'heavy' && !sfx.armorThump() && !volleyZapSampled) sfx.armorThumpSynth();
  return en.type === 'heavy';
}
// The detonation itself. `hit` is what the bolt struck and is already dead —
// this takes its NEIGHBOURS. Returns how many it took.
function volleyBlast(hit, g) {
  let n = 0;
  for (const en of enemies) {
    if (en === hit || !blastTakes(en) || !blastReaches(en, hit)) continue;
    const rgB = ring(Math.max(en.z, 0.02), g);
    volleyKill(en, g, rgB.x + Math.cos(en.angle) * rgB.r, rgB.y + Math.sin(en.angle) * rgB.r);
    n++;
  }
  const rgH = ring(Math.max(hit.z, 0.02), g);
  const hx = rgH.x + Math.cos(hit.angle) * rgH.r, hy = rgH.y + Math.sin(hit.angle) * rgH.r;
  burst(hx, hy, '#bfeaff', 20 + n * 8, 4.5);
  burst(hx, hy, '#ffffff', 10, 3);
  volleyFX.push({ z: hit.z, a: hit.angle, t0: time, kills: n });
  if (n) {
    popup(hx, hy - 52, 'BLAST \u00d7' + n, '#bfeaff');
    shake = Math.min(shake + 0.12 + n * 0.06, 1);
    sfx.volleyBlast();
    buzz(14 + n * 6, { strong: 0.25, weak: 0.5 });
  }
  return n;
}
// The UNITE-VOLLEY, once docking has been decided: charge, fire, and fly the
// bolt down the bore. Whether the nodes are docked is update()'s call — this
// is what happens afterwards.
function updateVolley(dt, docked, g) {
  if (docked && volley.cd <= 0) {
    if (volley.charge === 0) { sfx.volleyCharge(); buzz(8); } // capacitor whine
    volley.charge = Math.min(0.5, volley.charge + dt);
    // the shot goes where you're AIMING while docked
    volley.aimA = nodes[0].angle + angDiff(nodes[1].angle, nodes[0].angle) / 2;
    if (volley.charge >= 0.5) fireVolley(g); // half a second of full commitment, then it flies
  } else if (volley.charge > 0) {
    // the dock broke mid-charge: kill the whine on THIS frame, then say so. The
    // take is cut to the dock's own length, so a completed dock needs no stop —
    // this is the only path where the charge would outlive the thing it reports.
    sfx.volleyStop();
    sfx.volleyFizzle();
    volley.charge = 0;
  }
  for (const sh of volley.shots) {
    if (sh.dead) continue;
    // NO HOMING BOLT ANY MORE. The retired duels converted the volley into a
    // homing shot at the boss; the leech roster's only wound is the pulse, so
    // in a duel the volley stays exactly what it is on any other lane: a bore
    // bolt that deletes a red (below) but pays no pulse feed — an escape valve
    // that can never shortcut the charge economy.
    sh.z += dt * 2.4;
    if (sh.z > (sh.reach || SPAWN_Z)) { sh.dead = true; continue; } // spent at the horizon
    for (const en of enemies) {
      // the bolt only answers to SINGLE plain reds and heavy armor — barrier
      // pairs and color-locked taps are keyed work for the nodes themselves.
      // The same law as the blast's, so it is the blast's own filter (2026-10-10:
      // this was a hand-kept copy of blastTakes, term for term).
      if (!blastTakes(en)) continue;
      if (Math.abs(angDiff(en.angle, sh.a)) > 0.30 || Math.abs(en.z - sh.z) > 0.09) continue;
      const rgV = ring(Math.max(en.z, 0.02), g);
      const vx = rgV.x + Math.cos(en.angle) * rgV.r, vy = rgV.y + Math.sin(en.angle) * rgV.r;
      // the ledger lives in volleyKill, so the bolt and its blast can never pay
      // differently for the same enemy. The blast fires from the DIRECT hit only
      // and takes the neighbours, so it can never cascade.
      const wasArmor = volleyKill(en, g, vx, vy);
      volleyBlast(en, g);
      if (wasArmor) { // armor stops the bolt; reds it punches through
        sh.dead = true;
        break;
      }
    }
  }
  volley.shots = volley.shots.filter(sh => !sh.dead);
}
// Power-up orbs riding the stream. Catching one at the ring arms its effect.
function updatePickups(dt, sdt, L, g, covers, ringXY) {
  // power-up orbs ride the stream; catching one at the ring arms its effect
  for (const p of pickups) {
    p.z -= L.speed * 0.9 * sdt;
    p.spin += dt * 2;
    p.age = (p.age || 0) + sdt;
    if (!p.done && p.z <= g.hitZ) {
      p.done = true;
      if (p.tut && tut && !(covers(nodes[0], p.angle) || covers(nodes[1], p.angle))) {
        tut.retry = 'pickup'; tut.t = 0; // missed the practice relay — again
      }
      if (covers(nodes[0], p.angle) || covers(nodes[1], p.angle)) {
        p.dead = true;
        const { x, y } = ringXY(p.angle);
        // a patch caught at full stability pays out as the next useful thing —
        // see healYield() in 51-linter. Every other kind is itself.
        const kind = p.kind === 'health' ? healYield() : p.kind;
        if (kind === 'shield') {
          shieldCharge = 1;
          shieldUpT = 0.6; shieldUpA = p.angle; // the collar charges up FROM the catch
          sfx.pick(); sfx.shieldUp(); // shared pickup sparkle, then the collar charge
        } else if (kind === 'inject') { // both emitters snap to ready
          pulseCharge = [PULSE_MAX, PULSE_MAX];
          pulseFx[0].bank = pulseFx[1].bank = 1; // both pads swallow at once
          // the pickup sparkle every other relay gets, then both coils arming.
          // It played heal() alone before, which is the sound of being repaired.
          sfx.pick(); sfx.pulseArmed();
        } else if (kind === 'health') { // the patch: one stability block back
          const cap = mutLive('oneLife') ? 25 : 100;
          integrity = Math.min(cap, integrity + 25);
          sfx.pick(); sfx.heal(); // the sparkle, then the sound of being repaired
        } else {
          fx[kind] = PICKUPS[kind].dur;
          sfx.pick();
        }
        // every power-up orb is gold now, so its catch is gold too — the burst
        // answers the thing the player reached for. See drawPickup in
        // 85-enemy-art. The blue is the integrity gauge's alone.
        const pc2 = '#ffd24a';
        burst(x, y, pc2, 24, 4);
        popup(x, y, PICKUPS[kind].label, pc2);
        if (p.tut) popup(x, y - 30, 'PICKED UP', '#7ee262'); // the label's verb, answered
        buzz(15);
      }
    }
  }
  pickups = pickups.filter(p => !p.dead && p.z > 0.03);
}
// ONE ENEMY, ONE STEP. Lifted out of update(), where it was 273 of the 727
// lines and buried everything else. `C` is the frame context: the handful of
// values update() works out once and every enemy then reads (below). Nothing
// here is per-enemy state — that all lives on `en` and on the sim globals.
//
// `return` means "done with this enemy" — it is exactly what `continue` meant
// when this was a loop body, and the only edit made to the code that moved.
function updateEnemy(en, C) {
  const { L, sdt, g, waveMul, TOL, covers, ringXY, nearest, docked } = C;
  en.z -= L.speed * waveMul * (en.speedMul || 1) * sdt;
  en.spin += sdt * 4 * (en.spinMul || 1);
  en.age += sdt;

  // SONAR TICK: a whisper-quiet approach blip per hostile, panned to its angle,
  // accelerating as it closes — the wave is audible before it's urgent.
  //
  // THIS SCHEDULER IS UNCHANGED from before the cue was cut and restored, on
  // purpose: it is what makes an individual threat tighten as it comes in, and
  // leaving it byte-identical is what keeps the removal and the restore both
  // provably board-neutral. `en.tickT` is read nowhere else and no draw here is
  // random, so this block cannot move a board id (checked against the ranked
  // battery both ways: 0 of 41).
  //
  // WHAT CHANGED IS DOWNSTREAM. `sonarTick` now refuses any ping within SONAR_GAP
  // of the last one, lane-wide, on the audio clock — so a late stage running a
  // dozen hostiles gets ONE shared pulse instead of a dozen overlapping trains.
  // That, plus a trim about 10 dB down, is what turns this from a beep into
  // weather. Do not move the density fix in here: it belongs to the ear, not
  // the sim.
  if (!en.dead && !en.resolved && !en.failed && en.type !== 'strip' && en.z > g.hitZ && en.z < 1.9) {
    en.tickT = (en.tickT || 0) - sdt;
    if (en.tickT <= 0) {
      const tArr = (en.z - g.hitZ) / (trafficSpeed * (en.speedMul || 1));
      en.tickT = clamp(tArr * 0.38, 0.14, 1.25);
      sonarTick(1150 + 350 * clamp(1 - tArr / 1.5, 0, 1), Math.cos(en.angle) * 0.75);
    }
  }

  if (en.type === 'strip') {
    // data stream: keep a node ON the ring-crossing point from head to tail
    en.tracing = false;
    if (!en.dead && !en.failed && en.z <= g.hitZ && en.z + en.len >= g.hitZ) {
      const aReq = stripAngle(en, g.hitZ - en.z);
      const on0 = covers(nodes[0], aReq), on1 = covers(nodes[1], aReq);
      if (on0 || on1 || fx.auto > 0) {
        en.offT = 0;
        en.tracing = true;
        C.stripProg = clamp((g.hitZ - en.z) / en.len, 0, 1); // drives the trace drone
        en.traceNode = on0 ? 0 : on1 ? 1 : en.traceNode || 0;
        en.traceT = (en.traceT || 0) + sdt;
        if (en.traceT > 0.14) { // score ticks while riding the line
          en.traceT -= 0.14;
          score += Math.round(20 * mutMul());
          const hp = ringXY(aReq);
          burst(hp.x, hp.y, '#ffd24a', 2, 2.5);
        }
      } else if ((en.offT = (en.offT || 0) + sdt) < 0.18) {
        // forgiveness window: a brief slip (or the crossing's first frames)
        // doesn't break the escort — staying off it does
      } else if (en.tut) { // practice run: no penalty, run the drill again
        if (tut) { tut.retry = en.tut; tut.t = 0; }
        en.dead = true;
        const hp = ringXY(aReq);
        popup(hp.x, hp.y, 'RIDE IT ALL THE WAY — AGAIN', '#ff9a3c');
        sfx.miss();
      } else {
        // the bonus fizzles — a missed opportunity, never a wound
        en.failed = true;
        const hp = ringXY(aReq);
        burst(hp.x, hp.y, '#ffd24a', 8, 2.5);
        popup(hp.x, hp.y, 'PULSE MISSED', 'rgba(255,225,160,0.85)');
        tone(520, 0.14, 'sine', 0.05, 390);
      }
    }
    if (!en.dead && en.z + en.len < g.hitZ) { // tail cleared the ring
      en.dead = true;
      if (!en.failed) {
        const pts = Math.round(250 * mutMul());
        score += pts;
        const aEnd = stripAngle(en, en.len);
        const hp = ringXY(aEnd);
        burst(hp.x, hp.y, '#ffd24a', 26, 4);
        burst(hp.x, hp.y, '#ffffff', 14, 5);
        rimFX.push({ a: aEnd, t: 0.5, col: '255,210,74' });
        sfx.traced();
        // a full ride buys a full pulse for the node that rode it
        const ni = en.traceNode !== undefined ? en.traceNode
          : Math.abs(angDiff(nodes[0].angle, aEnd)) < Math.abs(angDiff(nodes[1].angle, aEnd)) ? 0 : 1;
        pulseCharge[ni] = PULSE_MAX; // the ride banks a full pulse — tutorial included
        pulseFx[ni].bank = 1;        // a whole pulse landing is the biggest swallow there is
        popup(hp.x, hp.y, 'PULSE CHARGED +' + pts, '#ffe9b0');
        // traced() above resolves the ride; this says what the ride BOUGHT, on the
        // pad that now owns it — the generic sparkle it played said neither
        sfx.pulseArmed(Math.cos(nodes[ni].angle) * 0.7);
        buzz(30, { side: ni, strong: 0.55, weak: 0.85 }); // the pad that now owns it
      }
    }
    // the ribbon lights up in the tracing node's color, fading in and out
    en.traceGlow = clamp((en.traceGlow || 0) + (en.tracing ? sdt * 5 : -sdt * 3), 0, 1);
    return; // ribbons never enter the zap/miss resolution below
  }

  if (!en.dead && !en.resolved && en.z <= g.hitZ) {
    let hit = false;
    const boltPairs = []; // [node, targetAngle] — where the lightning jumps from/to
    if (fx.auto > 0) {
      hit = true; // auto-zap: the ring clears anything crossing it
      if (en.partner) boltPairs.push([nodes[0], en.angle], [nodes[1], en.partner.angle]);
      else boltPairs.push([nearest(en.angle), en.angle]);
    } else if (en.type === 'heavy') {
      // heavy armor: a charged volley still cracks it early — and BOTH
      // arcs docked on its lane break it together at the rim. One node
      // alone still bounces off.
      hit = covers(nodes[0], en.angle) && covers(nodes[1], en.angle);
      if (hit) boltPairs.push([nodes[0], en.angle], [nodes[1], en.angle]);
    } else if (en.type === 'line') {
      // barrier: one node on each end, either assignment
      const p = en.partner;
      if (covers(nodes[0], en.angle) && covers(nodes[1], p.angle)) { hit = true; boltPairs.push([nodes[0], en.angle], [nodes[1], p.angle]); }
      else if (covers(nodes[1], en.angle) && covers(nodes[0], p.angle)) { hit = true; boltPairs.push([nodes[1], en.angle], [nodes[0], p.angle]); }
    } else if (en.lock !== undefined) {
      // color-locked: only the matching node can break it
      hit = covers(nodes[en.lock], en.angle);
      if (hit) boltPairs.push([nodes[en.lock], en.angle]);
    } else {
      const shooter = covers(nodes[0], en.angle) ? nodes[0] : covers(nodes[1], en.angle) ? nodes[1] : null;
      hit = !!shooter;
      if (shooter) boltPairs.push([shooter, en.angle]);
    }
    const { x: ex, y: ey } = ringXY(en.angle);
    if (hit) {
      en.dead = true;
      if (combo === 0) comboStartT = levelT;                       // a new streak begins
      combo++;
      if (combo > maxCombo) { maxCombo = combo; maxComboStart = comboStartT; } // this streak owns the record
      if (comboStartT === maxComboStart) maxComboSec = levelT - maxComboStart; // extend the record streak's span
      // precision grading: dead-center coverage doubles the take (never via auto-zap)
      let err = 0;
      for (const [n, a] of boltPairs) err = Math.max(err, Math.abs(angDiff(n.angle, a)));
      const perfect = fx.auto <= 0 && boltPairs.length > 0 && err < TOL * 0.35;
      if (perfect) perfects++;
      const base = en.type === 'heavy' ? 250 : en.type === 'line' ? 300 : en.lock !== undefined ? 150 : 100;
      let pts = Math.round(base * (perfect ? 2 : 1) * mutMul()) * scoreMul();
      // H-02 anti-stall: in a duel, a player who never fires a pulse can farm the
      // endless swarm forever. Each swarm kill without boss progress decays the
      // take toward a floor; a landed pulse (bossPulseHit) resets it. Normal
      // fights never reach the grace, so honest play is untouched. The verifier
      // recomputes this from the same sim state, so boss boards stay consistent.
      if (boss && !en.tut) { boss.stallKills = (boss.stallKills || 0) + 1; pts = Math.round(pts * bossStallMul(boss)); }
      score += pts; zaps++;
      // each shooter banks the zap into ITS orb (both, on a shared kill) —
      // choosing which node fires is choosing which pulse you charge.
      if (!en.tut) {
        const fed = new Set();
        for (const [n2] of boltPairs) fed.add(n2 === nodes[0] ? 0 : 1);
        // duel economy: boss swarms run fat — richer feed keeps a six-pulse
        // fight at minutes, not tens of them. BOSS_FEED is the tuning knob.
        const feed = Math.min(combo, 5) * (boss ? BOSS_FEED : 1);
        for (const fi of fed) {
          if (pulseCharge[fi] >= PULSE_MAX) continue;
          pulseCharge[fi] = Math.min(PULSE_MAX, pulseCharge[fi] + feed);
          pulseFx[fi].bank = 1; // the orb visibly swallows what just landed
          // panned to the pad that banked it, so a zap tells you WHICH orb it fed
          const pan = Math.cos(nodes[fi].angle) * 0.7;
          if (pulseCharge[fi] >= PULSE_MAX) {
            popup(W / 2, H * 0.35, (fi === 0 ? 'BLUE' : 'WHITE') + ' PULSE CHARGED — TAP ITS CORE', '#8fe0ff');
            sfx.pulseArmed(pan);
            buzz(15);
          } else sfx.pulseBank(pulseCharge[fi] / PULSE_MAX, pan); // filling: a tick that climbs
        }
      }
      // max-combo streaks knit the payload back together
      const cap = mutLive('oneLife') ? 25 : 100;
      if (combo >= 5 && integrity < cap) {
        comboHeal++;
        if (comboHeal >= 5) {
          comboHeal = 0;
          integrity = Math.min(cap, integrity + 25);
          popup(ex, ey - 26, 'STABILITY RESTORED', '#8fc7ff');
          rimFX.push({ a: en.angle, t: 0.6, col: '143,199,255' });
          sfx.heal();
          buzz(12);
        }
      }
      // the streak must be visible IN THE WORLD, not just the popup arithmetic:
      // kill effects grow with the score multiplier. Render-only — the sim
      // never reads kM, so no board id moves.
      const kM = 1 + 0.07 * (scoreMul() - 1); // x1 → 1.0, x10 → 1.63
      decompile(en.angle, g.hitZ, en, kM);
      if (en.partner) {
        en.partner.dead = true;
        decompile(en.partner.angle, g.hitZ, en.partner, kM);
      }
      for (const [n, a] of boltPairs) {
        const t0 = ringXY(a);
        // the discharge leaps from BOTH bus-bars onto the target between them
        if (n.tipA) spawnBolt(n.tipA.x, n.tipA.y, t0.x, t0.y);
        if (n.tipB) spawnBolt(n.tipB.x, n.tipB.y, t0.x, t0.y);
        n.recoil = 1; // the arc flares white...
        n.dip = 1;    // ...and its energy visibly drains, then recovers
        rimFX.push({ a, t: 0.45, col: '140,225,255', w: kM });
      }
      // a PERFECT answers in the world too — a white-gold ping on the rim
      // segment that fired, plus a hot spark at the impact
      if (perfect) {
        for (const [, pa] of boltPairs) rimFX.push({ a: pa, t: 0.5, col: '255,241,205', w: 1.8 });
        burst(ex, ey, '#fff1cd', 10, 3);
      }
      // THE FIRST x5 (2026-12-05, the stage 01 juice pass): half the x10's beat — a
      // call-out, the x10 chime a fourth lower and quieter, a light tap — so a first
      // lane that never reaches x10 still answers a streak. Render and sound only:
      // the sim never reads x5Seen, so no board id moves.
      if (!en.tut && !x5Seen && scoreMul() >= STREAK_BEAT && scoreMul() < COMBO_CAP) {
        x5Seen = true;
        popup(W / 2, H * 0.30, 'STREAK x' + STREAK_BEAT, '#ffe9a8');
        sfx.x5();
        buzz(18, { strong: 0.2, weak: 0.5 });
      }
      // the FIRST x10 of a run gets its own beat: a one-shot golden sweep
      // around the whole band (drawBandFX), a call-out and a chime
      if (!en.tut && !x10Seen && scoreMul() >= COMBO_CAP) {
        x10Seen = true; x10FxT = 1.1; x10FxA = en.angle;
        popup(W / 2, H * 0.30, 'OVERDRIVE x10', '#ffd24a');
        // 0.12s AFTER the zap it rides on, not inside it: the chime and the hit
        // take share the 1-2 kHz band, and on the same frame the take ate it
        sfx.x10();
        buzz(25);
      }
      // chain overdrive: the kill arcs to the nearest other hostile and
      // takes it too — locks and armor don't stop raw lightning
      if (!en.tut && fx.chain > 0) {
        let cBest = null, cd = 9;
        for (const c of enemies) {
          if (c === en || c === en.partner || c.dead || c.resolved || c.failed) continue;
          if (c.type === 'strip') continue; // never into ribbons
          const dA = Math.abs(angDiff(c.angle, en.angle));
          if (dA < cd) { cd = dA; cBest = c; }
        }
        if (cBest) {
          cBest.dead = true;
          if (cBest.partner) cBest.partner.dead = true;
          // A CHAIN KILL IS A KILL (the volley's law, F-003): it advances the
          // combo and takes the multiplier. The 0.5 haircut stays — the arc
          // aimed itself, so it pays half the base the whole way up.
          combo++;
          if (combo > maxCombo) { maxCombo = combo; maxComboStart = comboStartT; }
          if (comboStartT === maxComboStart) maxComboSec = levelT - maxComboStart;
          const rg2 = ring(Math.max(cBest.z, 0.02), g);
          const bx = g.cx + Math.cos(cBest.angle) * rg2.r, by = g.cy + Math.sin(cBest.angle) * rg2.r;
          spawnBolt(ex, ey, bx, by);
          decompile(cBest.angle, cBest.z, cBest, 0.8);
          const cb = cBest.type === 'heavy' ? 250 : cBest.type === 'line' ? 300 : cBest.lock !== undefined ? 150 : 100;
          const cpts = Math.round(cb * 0.5 * mutMul()) * scoreMul();
          score += cpts; zaps++;
          popup(bx, by, 'CHAIN +' + cpts + (combo >= 3 ? '  x' + scoreMul() : ''), '#d8b4ff');
          spawnKillStreak(cBest.angle, cBest.z);
          sfx.chain();
        }
      }
      if (en.type === 'line' && en.partner) { // the wall snaps
        const p3 = ringXY(en.partner.angle);
        for (let k2 = 1; k2 < 4; k2++) burst(lerp(ex, p3.x, k2 / 4), lerp(ey, p3.y, k2 / 4), '#ff8ba0', 6, 3);
      }
      // no hit-stop, no screen shake on routine kills — the streak, rim
      // flash and haptics carry it
      spawnKillStreak(en.angle, en.z, kM);
      lastKillBeat(en);
      popup(ex, ey, (perfect ? 'PERFECT +' : '+') + pts + (combo >= 3 ? '  x' + scoreMul() : ''), perfect ? '#ffe9b0' : '#bfeaff');
      if (en.tut) popup(ex, ey - 30, 'INTERCEPTED', '#7ee262'); // the label's verb, answered
      // no screen shake on a clean kill — the rim flash + haptics carry it;
      // the tunnel only twitches when something goes WRONG
      const zapSampled = sfx.zap(combo, Math.cos(en.angle) * 0.7);
      // synth-era accents — the recorded hit stands alone
      if (en.type === 'heavy' && !sfx.armorThump() && !zapSampled) sfx.armorThumpSynth(); // armor thump
      if (!zapSampled && en.lock !== undefined) tone(1568, 0.12, 'triangle', 0.09, 1976); // key chime
      { // the hand that zapped feels the kill — a clean red is a crack in the
        // light motor, armor collapsing is the heavy one. Solo zaps name their
        // trigger; a pair job (line, heavy) kicks both hands.
        const zside = boltPairs.length === 1 ? (boltPairs[0][0] === nodes[0] ? 0 : 1) : undefined;
        buzz(en.type === 'normal' ? 18 : 30, en.type === 'normal'
          ? { side: zside, strong: 0.30, weak: 0.55 }
          : { side: zside, strong: 0.85, weak: 0.45 });
      }
    } else {
      en.resolved = true; // slips past the ring and flies by the player
      if (en.partner) en.partner.resolved = true; // the pair fails as one
      if (en.tut) {
        if (tut) { tut.retry = en.tut; tut.t = 0; } // practice trap: no penalty, try again
      } else {
        misses++; combo = 0; comboHeal = 0;
        telMiss(en); // play statistics: which kind slipped past (34-telemetry.js) — reads en, writes nothing of the sim
        if (!shieldAbsorb(ex, ey, en.angle)) {
          integrity = Math.max(0, integrity - 25); // 4 mistakes = the lane goes unstable
          burst(ex, ey, '#ff4a5e', 20, 3);
          popup(ex, ey, 'STABILITY LOST', '#ff4a5e');
          redFlash = 1; shake = Math.min(shake + 0.6, 1);
          rimFX.push({ a: en.angle, t: 0.55, col: '255,74,94' });
          sfx.miss(Math.cos(en.angle) * 0.7);
          buzz([40, 40, 60], { strong: 1, weak: 0.3 }); // dread is the heavy motor alone
        }
      }
    }
  }
}
