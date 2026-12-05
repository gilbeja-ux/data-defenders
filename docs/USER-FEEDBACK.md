# User feedback log

One entry per piece of player feedback. New entries go under OPEN.
When an item ships: move it to DONE, add a one-line solution, and add the
app version that carries the fix (package.json `version` at merge time).

Status values: OPEN (raw feedback) → DECIDED (design settled) →
BUILT (on master, awaiting a release) → DONE (shipped, version noted).

---

## BUILT — awaiting release (1.0.12)

### F-017 · The course is too complex and unintuitive
- **Date:** 2026-10-08 · **Source:** several testers, iOS and Android, 1.0.11 · **Status:** BUILT (2026-10-08 to 2026-10-10, on master; ships in 1.0.12)
- **Feedback:** the tutorial is "too complex" and "unintuitive".
- **Measured before:** nine stages, thirteen reps, ten disc stops, ten new nouns; 68.7 s of
  game time for a perfect bot (`scripts/course-fly.js`), several minutes for a person, and
  mandatory at every boot until finished.
- **Decision (Gil):** four ideas off the onboarding research page: CALL AND RESPONSE, THE
  HANGAR, LICENCE TRIALS and REWIND, plus one rule of his own: a home menu key opens only
  when BOTH emitters dock on it ("this will save us mistakes and teach the dock").
- **First round, tested by Gil on the branch the same day:** the rewind snapped instead of
  running back, the first run should not be split into chapters, and the hangar menu did not
  work and fit the fewest situations. The hangar was removed; the home wheel taps as before.
- **Solution:**
  - **One course, no chapters** (`QUAL`, 70-update): every lesson in one lane at the old
    curriculum's rep counts, each one called before it is asked for. No trial names and no
    medal stamps inside it; it ends on QUALIFIED and the report offers FIRST CONTRACT.
  - **Call and response:** no drill disc stops the lane. Each lesson's diorama (the DEMO table
    the discs ran) plays as a ghost on the live ring, turned onto the bearing the real traffic
    then takes. Once per kind per run.
  - **Rewind:** a miss winds the lane back up to 2 s to a moment the missed thing was still
    inbound. The bodies SLIDE back from where they were missed to their place on the tape
    (an ease-out over the first `REWIND_SLIDE` of the 0.85 s hold) under a tape-scrub, then a
    ghost carriage marks the slot. Nothing is judged while the tape winds. The carriages are
    not wound back. The purge column is never rewound.
  - **The whole lane runs back** on a rewind (Gil's second round): the bore, its hoops, the
    warp lines, the gas and the deep field move by a signed lane speed (`laneVel`).
  - **A call reads as "not you"** (third round): the pupil's emitters fall to 20%, everything
    outside the ring and the lesson's focus wedge dims, and the lesson's traffic is drawn as
    a simulation (its own colours at 55% opacity, with a short glitch burst about once a
    second: torn bands and a colour fringe; a cyan hologram wash hid the enemy colours and
    was cut in round four) while the instructor's carriages
    stay plain. The licence trials screen was removed in the same round; the training disc
    replays the course, as on master.
  - **Later rounds (Gil, 2026-10-08 to 2026-10-10, all on master):**
    - The bottom lines are Gil's own wording (round five): HIT WITH ANY EMITTER, BLUE / WHITE
      EMITTER ONLY, COLLECT THE POWER-UP, RIDE THE GOLDEN STRIP, TAP THE GLOWING PAD — TO
      FIRE PULSE, and the rest.
    - Progress reads `LESSON n/8` on the left bar (round six; `courseLessons()`, 90-hud). The
      step dots that first rode the ring's top arc are gone, and so is the WATCH prefix on a
      call's line. The instructor's docked emitters meet.
    - On the pulse lesson, a ghost thumb taps every charged pad once the hold has gone
      `PULSE_TAP_DELAY` (1.6 s) with no tap, the white one staggered behind the blue. Once a
      controller has been detected, the pad also shows its trigger (LT blue, RT white),
      pressing on the ghost's beat; the thumb hides only while the controller is driving
      (`gpDriving`), so a touch player with a pad attached sees both.
    - The call's dim fades at every edge instead of cutting (2026-10-09, "the ends are too
      harsh and steal the focus"), and ends on the ring itself rather than overshooting it
      (`CALL_DIM_FEATHER`, `CALL_FOCUS_FEATHER`, `CALL_RING_BAND`).
    - The barrier net's two arrows each lead one emitter to its own end, and a call's glow no
      longer ends in a straight cut.
    - One tap or click skips the boot splash, on every machine.
    - The first written tutorial plan of 2026-10-08 is parked as rejected in
      `docs/parked/TUTORIAL-PLAN.md`; this called course is what shipped instead.
- **Measured after:** the course in 99.4 s of game time for the bot, 0 disc stops, 0 retries.
  That is longer than the old 68.7 s, because each of the ten lessons now has a call of 2.4
  to 5.2 s; the old figure did not count a person reading ten discs. 0 of 41 ranked boards
  moved (per-board fingerprint against master), so the verifier deploy can be `--compatible`.
- **Knobs:** `CALLS_ON`, `CALL_MOVE_DUR`, `CALL_NODE_ALPHA`, `CALL_GHOST_NODES`,
  `CALL_HOLO_ALPHA`, `CALL_DIM_OUT`, `CALL_DIM_IN`, `CALL_FOCUS`, `CALL_DIM_FEATHER`,
  `CALL_FOCUS_FEATHER`, `PULSE_TAP_DELAY`, `HOLO_FLICKER`, `GLITCH_EVERY`,
  `GLITCH_LEN`, `GLITCH_SLICES`, `GLITCH_SHIFT`, `GLITCH_SPLIT`, `REWIND_ON`, `REWIND_BACK`, `REWIND_DUR`, `REWIND_SLIDE`,
  `REWIND_GHOST`.

### F-016 · The tutorial's arrows did not show on a first run
- **Date:** 2026-10-08 · **Source:** one tester, 1.0.11 · **Status:** not reproduced; addressed by F-017, ships in 1.0.12
- **Checked:** the real game in headless Chrome, fresh save, both first-run paths: the guide
  arcs draw every frame of the align drill. The tutorial's drawing files did not change
  between 1.0.10 and 1.0.11. Also found: the smoke suite's two-thumb step called
  `dialCenter(0)`/`dialCenter(1)`, which both return the RIGHT pad, so it passed on its
  fallback; fixed to `'L'`/`'R'`.
- **Reading:** the cue was one thin arc on the ring while the eyes were on the pads. The
  SLIDE call now drags a ghost thumb on the pad with a ghost carriage on the ring before the
  first rep is asked for.

---

## OPEN

### O-001 · The sim fingerprint is blind to every boss fight — CLOSED 2026-12-05
- **Closed:** the boss deep pass (`scripts/lib/sim-fingerprint.js`, `computeBossDeep`) plays
  each fight to the machine's death — 40 s natural, then an orb every 5 s, both keys at the
  last stand — and `build:verifier -- --compatible` refuses when one moved, naming the stage.
  Proved on a copy with `RAY_CHARGE_RELEASE` +0.2 s: public ids 0 of 41 moved, boss deep 3 of
  5 moved. The public ids are untouched, so no installed build sees UPDATE GAME. H-44.
- **Found:** 2026-08-27, while checking F-013's blast radius.
- The battery plays each lane for `duration * 60 + 240` steps. On the five lanes that carry
  a boss (the eighth stage of each contract) the machine surfaces at about step 3000 against a
  3240-step budget, so the fight
  is 240 steps of an encounter that runs 3000. `BEAM_BURST` moved 0.30s → 1.05s, which
  re-scores two of those lanes outright, and `simDigest` still reported 0 of 41 boards
  moved. Every "nothing moved" answer about boss code is currently worthless.
- The fix is a bigger step budget on boss lanes, or a boss-aware signature. Neither is in
  F-013's scope. Until then, treat `--compatible` as unavailable for any boss change.

---

## DONE

### F-001 · Learning curve too steep on lane 2
- **Date:** 2026-08-19 · **Source:** multiple players · **Status:** DONE, shipped in 1.0.3 (built 2026-08-19)
- **Feedback:** the difficulty jump from lane 1 to lane 2 (THE CARGO RUN) loses new players.
- **Decision (Gil):** lane 2 introduces doubles ONLY; heavies (purples) move later; add a
  first-contact dock cue on the campaign's first heavy.
- **Solution:** cargo-run re-staged to one new threat per lane — 2: doubles, 3: heavies,
  4: bursts+killers (the killer was deleted 2026-08-27), 5: barriers, 6: dead zones, 7: phase locks + max traffic. Slot traffic
  ramps unchanged. The lane that introduces heavies shows the qualification dock guides on
  the run's first heavy while the lane is unsecured (draw-only). Moves cargo-run board sim ids.

### F-002 · Player request: difficulty levels per lane
- **Date:** 2026-08-19 · **Source:** one player suggestion · **Status:** DONE, shipped in 1.0.3 (built 2026-08-19)
- **Feedback:** let players pick a difficulty per lane.
- **Decision (Gil):** no tier system. LANE ASSIST on retry instead: no scoring at all,
  unranked, no shields (stars) on the end; progress unlocks.
- **Solution:** after 2 straight losses on a campaign lane the END screen offers
  LANE ASSIST — spawn gaps ×1.3, speed ×0.9 over a copy of the authored table.
  boardKey → null, no score shown or recorded, no stars, no bests; route unlock advances.
  Loss counter is session-only. Retry keeps the mode; the duel continue keeps it too.
  Presented in a shared amber OFFER SLOT at centre-bottom (see F-004) — the same slot
  RETRY DUEL uses. Gamepad: X takes the assist, A stays plain RETRY.
  Note: an assist-only clear never marks the campaign cleared (stars gate flow unlock and
  campaign-cleared checks) — intentional, revisit if players report it.

### F-003 · The volley is useless and costs points
- **Date:** 2026-08-19 · **Source:** player feedback · **Status:** DONE, shipped in 1.0.3 (built 2026-08-19)
- **Feedback:** no enemy requires the volley, and it pays a flat bounty with no combo
  credit — so it deducts potential points.
- **Decision (Gil):** C2 + C3 — pay it into the combo economy AND add a depth bonus, so
  power players max score with it and defensive players pre-clear with it. No new enemy.
- **Solution:** a volley kill now advances the combo and takes the ×combo multiplier, plus
  a depth bonus (up to +140 base at the horizon). Still no perfect ×2 and no pulse feed;
  cooldown and the frag-replication punishment unchanged. Guide tip updated. Moves all
  campaign/weekly board sim ids.

### F-004 · The costed offers were hard to find
- **Date:** 2026-08-19 · **Source:** Gil, reviewing the assist build · **Status:** DONE, shipped in 1.0.3 (built 2026-08-19)
- **Feedback:** LANE ASSIST was buried in the left stack, its price line ran into the next
  key, and RETRY DUEL wore navigation's colour like every other button.
- **Solution:** one shared amber OFFER SLOT at centre-bottom of the report, anchored upward
  off the numbers block so it never lands on the telemetry. It holds RETRY DUEL when a duel
  is lost, else LANE ASSIST; the duel wins the slot when both apply. The price prints under
  it. Sides keep plain navigation: RETRY right (labelled FULL RETRY beside a duel offer),
  MENU left. `button()` gained a `tone` argument; amber means "a costed way forward".

### F-005 · The controller focus ring did not drive A
- **Date:** 2026-08-19 · **Source:** Gil · **Status:** DONE, shipped in 1.0.3 (built 2026-08-19)
- **Feedback:** walking the focus ring onto a key and pressing A fired the report's
  hard-mapped FORWARD instead of the key under the ring.
- **Solution:** while the ring is up, A presses the focused key everywhere. The per-key
  letter badges fade out for exactly that long, because the two readings of A cannot both
  be advertised. Five seconds of stillness fades the ring out over 0.6s and hands A back to
  its own verb with the badges. The wheel glow and mutator highlight follow the same clock.

### F-006 · The high-score card opened on a LANE ASSIST report
- **Date:** 2026-08-19 · **Source:** Gil, testing the assist · **Status:** DONE, shipped in 1.0.3 (built 2026-08-19)
- **Feedback:** finished a LANE ASSIST run and got the leaderboard name-entry popup, on a
  run that files no score.
- **Cause:** the provisional-rank lookup fired at endLevel and its callback asked only
  "are we on an END screen?". That is true of the NEXT run's report too, so a ranked run's
  lookup — which can land up to 10s late — opened the card over the assisted report that
  followed it. The assist guards themselves were correct; the race was not covered.
- **Solution:** every endLevel takes the next `endSerial`; the callback (now the named
  `applyProvisional`) does nothing unless it still holds that serial AND the player is
  still on the report. Regression tests cover the stale lookup, the live one, and a
  lookup landing off the report.

### F-007 · A restart after an assisted clear stayed assisted
- **Date:** 2026-08-19 · **Source:** Gil · **Status:** DONE, shipped in 1.0.3 (built 2026-08-19)
- **Feedback:** after clearing a lane on LANE ASSIST, RESTART flew it eased again. A player
  who has just cleared it wants to fly it for real and set a record.
- **Solution:** the ease sticks until the lane is CLEARED, then it is spent. A retry off a
  won assisted lane starts normal and ranks; a retry off a LOST one stays eased, because
  the player is still stuck and that is the point. The key reads RETRY RANKED after an
  assisted clear, since the run behind it showed no score anywhere and 'RESTART' alone
  would not say that this one counts.

### F-008 · The mission disc was a redundant click-through
- **Date:** 2026-08-20 · **Source:** Gil · **Status:** DONE, shipped in 1.0.4 (built 2026-08-21)
- **Feedback:** a briefed deploy was two screens — read the disc, tap it away, and only
  then meet the pads and the wait for hands. Merge the disc into the pre-warp screen; the
  only thing lost is the WARP LANE READY plate, and the thumb ghosts make it intuitive.
- **Solution:** the pre-run disc IS the pre-warp screen. The pads are live under it, the
  ghosts demonstrate on the real pads, and BOTH THUMBS DOWN releases the disc straight
  into the boot. The disc's hint reads TAKE THE CONTROLS; its full-screen dim is gone so
  the pads read as yours. Mid-run cards and the verdict keep TAP TO CONTINUE. A gamepad's
  sticks grip through the disc the same way; A still dismisses to the plain parked screen,
  which unbriefed starts (retries, endless, weekly) keep unchanged.
- **Correction (2026-08-21, Gil, with reference shots):** the merged screen first drew the
  pads as live in-warp consoles — `booting` in drawDials asked for S.PLAY, so S.INFO fell
  through to the powered gauge. The disc screen now shows the same dormant consoles the
  parked lane shows (dark ring, OFFLINE, the PLACE THUMB dot). And the lane-progress /
  stability arcs no longer hang over the pre-warp screen at all: preLaunch() now outranks
  the state check in their alpha, and they arrive on the power-up ramp with a small eased
  diagonal slide — in from their upper outboard corners — instead of fading in place.
  The score readout (and its COMBO / MODIFIERS / LANE ASSIST tags) rides the same ramp
  and the right arc's diagonal: a zero lit over a parked ship was the same lie the full
  integrity bar was. The PAUSE key stays: it is chrome, not console hardware.

### F-009 · The pre-run disc undersold its screen
- **Date:** 2026-08-20 · **Source:** Gil · **Status:** DONE, shipped in 1.0.4 (built 2026-08-21)
- **Feedback:** the disc was visibly smaller than the map lens the player just left, and
  was not using the space.
- **Solution:** story-layout discs (missions + the closure verdict) now share the map
  lens's exact formula — min(H·0.47, W·0.30)·0.92 — so a deploy keeps one disc size from
  selection through briefing. Field briefings keep the tighter plate, sized to sit inside
  the live ring they interrupt.

### F-010 · The parked sky flew too fast
- **Date:** 2026-08-20 · **Source:** Gil · **Status:** DONE, shipped in 1.0.4 (built 2026-08-21)
- **Feedback:** on the pre-level screen the stars rush, but the ship has not launched —
  they should move at menu speed until the warp engages.
- **Cause:** warpT (the entry dive) is HELD at full while parked so the shove lands on the
  dock — but drawWarpSky read it raw, so the parked blanket ran at 3.6× the menu crawl
  with warp-stretched smears. Five painters had already learned this lesson via laneDive();
  the sky was the sixth.
- **Solution:** drawWarpSky reads laneDive() (the held dive scaled by laneFlow). Parked and
  briefed screens now crawl at exactly the menu's station-keeping pace, and the dive still
  lands with the dock.

### F-011 · The menu starfield "reset itself" ~5s after load
- **Date:** 2026-08-20 · **Source:** Gil · **Status:** DONE, shipped in 1.0.4 (built 2026-08-21)
- **Feedback:** about five seconds after the app loads, the menu's starfield pops — it
  resets and flies on as a different sky.
- **Cause:** the perf watchdog's grace ends at time 5 and its first 2s window closes ~7s in
  — right when a warming device can still look slow. A trip called initWarpSky and
  initDeepField outright: every star the eye was tracking vanished and a re-dealt field
  appeared. The reset WAS the shed (and a later restore popped the same way).
- **Solution:** two halves. The watchdog no longer samples until the deep-field warm queue
  (one world-skin bake per frame) has drained, so warm-up cost cannot trip it. And a tier
  change no longer re-deals the visible sky at all: the warp blanket and the deep field
  retarget in place — the tail of the population fades out over 1.2s before it is cut, and
  restored stars fade up from nothing (retargetWarpSky / retargetDeepField). The lane-only
  layers (streaks, medium, traffic) still rebuild outright; they are invisible on menus.

### F-012 · In-run barks are cramped, small, and glued to the speaker title
- **Date:** 2026-08-25 · **Source:** Gil · **Status:** DONE, shipped in 1.0.4 (built 2026-08-25)
- **Feedback:** the barks during a run miss a space after the speaker title, and the line
  reads cramped and small — a better, easier-to-read design is wanted.
- **Cause:** chip + message shared ONE chord high in the bore. The fitter shrank the whole
  line to 8-10px to fit, and the chip's border ended 5px past the label while the message
  started at 6px — one pixel of air, so the title read glued to the text.
- **Solution (H-32):** a broadcast subtitle. The speaker chip (`» CMD`, letterspaced, real
  padding) stands centered on its own line; the message takes the whole chord beneath it at
  13px, word-wrapped to two rows (three only at the 10px floor). The per-glyph H-20 fade is
  kept, its stagger running through the wrap. Draw-only — board ids unchanged.

### F-013 · Three sourced takes; the sonar cut, then restored as weather
- **Date:** 2026-08-27 · **Source:** Gil · **Status:** DONE, shipped in 1.0.5 (built 2026-08-27)
- **Feedback:** three downloaded sfx, mapped by Gil. The sonar beep "needs to be cut so it
  doesn't overload the soundstage". The sci-fi charge-up is the boss ray's wind-up, and
  "the ray should start when this ends". The space explosion is the mini explosion before
  the boss's main blast, "multiplied instead of the current synthes... with different
  pitches so it sounds different, like explosions of different parts".
- **Cause:** not a defect. `rayCharge` and `bossPlate` were DECLARED paths waiting on takes
  (H-33); the sonar had no declared path at all and was a bare 0.05s sine.
- **Solution:** three cut takes in `src/audio/sfx/`, all fail-soft over the synth voices,
  which stay as the fallback.
  - `sonar-ping.mp3` (0.20s, trim **0.05**) — **cut, then restored at a whisper, same day.**
    Gil flew the first build and cut the cue outright: "especially on the later stages, it
    just becomes an annoyance. always beeping." Then: "maybe we can reinstate the sonar
    pulses but lower the volume a lot so it's just a background indicator."
    **The volume was only half of it.** The complaint was a LATE STAGE, where a dozen live
    hostiles each run their own blip train — a continuous tone at any level. So the restore
    is two changes, not one:
      - trim 0.16 → **0.05** (true peak −29.3 dBFS): the quietest take on the roster by
        ~9 dB, and about 4 dB under the bare sine it replaced. Every other take is an
        EVENT; this one is weather.
      - **`SONAR_GAP = 0.26`**, a LANE-WIDE floor between any two pings, timed on the
        audio clock. The take is re-cut to 0.20s — shorter than the gap — so a ping always
        ends before the next may start and the cue can never overlap into a drone.
    Measured on a real stage 07 run, 20s with the pads held: the scheduler asked for **157
    pings (7.8/s)**, **53 sounded (2.6/s)**, smallest observed gap **0.267s**. Hard ceiling
    3.8/s however dense the lane gets.
    The per-hostile scheduler in `72-tick.js` is byte-identical to before the cue was cut,
    which is what makes both the removal and the restore provably board-neutral (0 of 41,
    checked both ways). The density fix lives on the audio side and touches no sim state.
  - `ray-charge.mp3` (1.225s, trim 0.7) — and **`BEAM_BURST` is now the take's length**.
    `RAY_CHARGE_RELEASE` (1.05s) is where the take peaks and lets go; the rotation starts
    there, so the wind-up and the launch are one event. The sustained bed's crossfade
    (`RAY_BED_FADE`) was moved to end on that release too.
  - `boss-plate.mp3` (1.22s, trim 0.6) — one file played six times down the `dyingN`
    ladder, pitched 1.20 → 0.85. The source's 4s reverb is cut at 0.85s, or six of them
    under the death take is a wash.
- **THIS IS A FIGHT CHANGE, NOT ONLY A SOUND ONE.** The telegraph before a light may turn
  or fry went 0.30s → 1.05s. Every sweep round is 0.75s longer per light and reads easier.
- **THE RANKED FINGERPRINT DID NOT SEE IT.** The battery reported 0 of 41 boards moved, and
  that is wrong here: on the boss lanes of THE SURVEY and THE COLLECTOR (stages 16 and 24, the eighth of each,
  board keys `survey:7` and `collector:7` — a board key holds a zero-based INDEX, never a
  stage's name) the boss surfaces at step 3000 and
  the first ray at step 3206, against a 3240-step budget — the ray never finishes its birth
  inside the battery. Driven to 6000 steps the same lanes score 1342→1322 and 1235→935.
  Deploy the verifier STRICT. See OPEN below.

### F-014 · The streamlined course does not teach players
- **Date:** 2026-08-28 · **Source:** Gil, from player reports · **Status:** DONE, shipped in 1.0.5 (built 2026-08-28); SUPERSEDED by F-017 in 1.0.12, which
  replaced the ten drill discs with calls on the live ring
- **Feedback:** "we need to reinstate the tutorial explanation discs, the current
  streamlined run doesn't work for players." A disc per lesson, and the disc must show
  what to do **in animation**: emitter movement, interception, the three special
  interdictors (purple, blue/white, linked), the volley, the power-up, the stream charge
  and the pulse.
- **Cause:** 6572c74 deleted the stage banners for a good reason — they stacked text over
  the bore center, where the traffic arrives from. Nothing replaced the lesson; the riding
  labels are a reminder, not an explanation. The disc renderer, the card table and
  `showCard` all survived, unused by the course.
- **Decision (Gil):** discs in the **qualification run only** — no campaign lane stops.
  The volley gets a disc and a rep, but **on the armor stage**, not a stage of its own.
  The dead zone gets a tenth disc. Each disc is a **full-size live diorama**, with the
  words confined to the bottom quarter and the action kept clear of them.
- **Solution:** ten field-briefing discs, one per drill kind, fired from the curriculum by
  `qualDisc`/`qualNext` (70-update) and shown once per course via `tut.seen`. The disc's
  upper three quarters run `drawDiscDemo` (91-briefing): a head-on diorama of the ring —
  the rail, the two emitter carriages, traffic climbing out of the bore — looping the
  correct move. `DISC_PLATE` fixes the words at the bottom quarter and the diorama's own
  radius keeps the action off them. A field briefing is now the same size as a story disc.
  - The volley rep is an armored tap with a plain red either side, all on one lane, all
    inside `VOLLEY_BLAST_A`/`_Z`, slowed to `speedMul 0.55` so there is room to dock and
    hold. Pinned in `scripts/test.js`.
  - `TUT_LESSON`/`TUT_ACCENT` gained a volley line; its pad ghosts mark the ARMOR's
    bearing, which is the only bearing the bolt should take.
  - The demonstrations are draw-only and read the clock alone. They consume no RNG, so no
    seeded board can move; the qualification is unranked in any case (`boardKey` → null).
- **Two review fixes (Gil, same day):**
  - A hostile in the diorama is a **TRIANGLE**, and it wears its **base toward the ring**
    — the broad edge out where the player is, the apex tapering back down the bore. The
    first attempt pointed the apex outward and read as an arrow flying AWAY; Gil caught it
    on sight. The gold relay keeps the round body, so "coming at me" and "go and get it"
    never share a silhouette.
  - The ribbon lesson was a fixed squiggle with a dot walking down it: a picture of a
    stream, not a ride. It is the sim's model now — the ribbon has a LENGTH in z, its
    head closes on the ring, and from then on the ring plane walks along the ribbon. The
    crossing angle wanders, the emitter holds it, and the gold ring on that carriage only
    fills while the ribbon is actually running through the ring.
- **Three more review fixes (Gil, same day):**
  - **The purge wave ran backwards.** `firePulse` pushes a wave at `hitZ` and its depth
    grows to the horizon, so `drawPulseWave` draws a front whose radius CLOSES toward the
    middle — it is leaving. The demo expanded outward from the centre, which is the
    picture of something arriving. Reversed, wake rings and all.
  - **A loop dissolves, it does not cut.** `DEMO_FADE_IN`/`DEMO_FADE_OUT` run an envelope
    over the whole lesson, so it fades out over the tail of its loop and back in over the
    head. The BORE does not fade — it is the room, not the lesson, and a room that blinks
    on every repeat is worse than the cut it replaced. Every loop length was retuned so no
    payoff is still landing while the envelope closes.
  - **The ribbon was a caricature.** `spawnStrip` rolls len 0.5–0.85, amp 0.22–0.5,
    frq 2.2–4.2. The demo ran amp 0.80 over 2.2 of length — a hairpin no lane ever spawns.
    It uses real rolls off that table now (0.85 / 0.30 / 3.0), and `shape()` is
    `stripAngle` verbatim.
- **Bench:** the ten discs, live, at the Drill Disc Bench artifact.

### F-015 · No way to know how long a stage still has to run
- **Status:** DONE, shipped in 1.0.5 (built 2026-08-28)
- **Asked:** 2026-08-28. Gil: "add a nice countdown timer next to the lane progress bar,
  that will countdown the seconds to lane out.. so players can know how long they have to
  survive to finish."
- **The trap, and Gil's ruling on it.** `L.duration` is where the lane stops RELEASING
  traffic, not where it ends. `endLevel(true)` fires only once the bore is empty, so a
  stage runs three to five seconds past its authored duration. A countdown to `duration`
  would read `0:00` with the last wave still inbound. Gil settled it: "it should represent
  the exact time the level will take, meaning after the last enemy has passed the ring…
  it'll be identical on the counter and level timer."
- **THE LANE CLOCK.** `laneEnd` (40-state, stepped by `laneClock` in 72-tick) is the sim
  time the lane will actually close. It has two regimes:
  - spawning open → an honest UPPER BOUND: a release at the last legal instant, its burst
    queue behind it, and the slowest body then flying the whole bore.
  - spawning closed → the EXACT answer, walked off the live bodies plus `burstQ`/`patternQ`.
  It only ever moves DOWN, so a countdown can never rewind. `laneEndShow` is the display
  follower that absorbs the handover step; it eases in the REMAINING domain, which is what
  makes it land on zero at the exact frame the lane closes however hard the tail is
  cleared. The last second is never smoothed.
- **ONE NUMBER, TWO READINGS.** The progress arc divides by `laneEndShow` now, not by
  `L.duration` — the old bar sat pinned at 100% while the player was still under fire.
  The digits and the picture cannot disagree because they are the same value.
- **The readout rides the head.** Gil: "attached to the progress location, top of the
  filling bar.. and moving with it". It sits outboard of the fill's leading edge and
  travels with it. Where the screen edge would clip it, it trades height for width and
  slides further outboard rather than dropping onto the bar.
- **What it says, one thing at a time:**
  | Case | Reads |
  | --- | --- |
  | a lane | `LANE OUT` + seconds to the lane closing |
  | a boss lane, before the duel | `LANE OUT` + seconds to the machine |
  | the duel | `PULSES` + landed / needed (Gil's ask: "1/6 pulses etc") |
  | a replay | `REMAINING` + the trace's own seconds, on the scrub knob |
  | free flow, the drill course | nothing — neither has an end to count to |
- **THE SIM DID NOT MOVE.** The clock reads sim state and writes only its own two values.
  It draws no randomness, spawning still gates on `L.duration`, and every stage's measured
  end time is byte-identical before and after. No board id moves; no replay is invalidated.
- **Pinned by** `npm test`, section **THE LANE CLOCK: ZERO MEANS THE LANE IS OUT** —
  the three promises flown end to end on stages 01, 02 and 04, plus the arc's divisor, the
  boss and replay handovers, and the placement.
- **Settled — ONE CAPTION.** A second word for a boss lane's timed half (`CONTACT`) was
  drafted and cut by Gil the same day: `LANE OUT` stands on stage 08 too. The five machines
  carry five names, so no second word covers them all, and a caption a player meets once
  per contract buys less than a countdown that means one thing everywhere. What arrives at
  zero is said by the arrival itself, and the readout hands over to `PULSES` on the next
  frame. `npm test` fails if `CONTACT` comes back.
