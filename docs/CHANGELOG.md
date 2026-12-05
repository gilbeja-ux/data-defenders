# Changelog

One entry per released version, newest first. Each entry groups the changes by
what a player meets. The commit trail between two versions is
`git log <prev-tag>..<this-tag>`; this file is the readable digest of it.

---

## Next release — unreleased (built 2026-12-05)

From the first month's play statistics (21 players, 6–29 November). Not yet versioned:
`node scripts/sync-version.js --bump patch` names it when it ships.

### The first run
- **Part 1 teaches the pair.** Stage 02 sends paired traffic (a red on each side at
  once) and no part taught it. Part 1 now closes its reds on one called pair, one red
  per emitter. 5 players cleared stage 01 and 3 cleared stage 02.

### In every stage
- **Score plates land** on a short overshoot instead of appearing.
- **The camera shake is smooth.** Summed sines in place of a fresh random offset each
  frame, the same reach; a phone set to reduce motion gets 30% of it.
- **The first x5 of a run gets a beat** (STREAK x5, a smaller chime), because stage 01
  rarely reaches the x10 beat.
- **Phone haptics play as designed.** Every light tap was landing as the heaviest thump
  (the style names were not the plugin's), and every pattern was one long buzz. Taps
  are light again, a pattern is felt as its own beats, and a stage cleared, a stage
  lost, a new best and QUALIFIED use the phone's own success and error haptics.

### Behind the game
- **Play statistics say why.** A crash reports its message, its top stack frames and
  the screen it broke on, the moment it happens. A run's end reports what got past and
  how smoothly it ran. The course reports each lesson reached and closes a finished part
  as cleared (3 of the first month's 17 "quits" were finished parts). Putting the app
  away reports where the player was. The traction page shows all of it.
- **The boss fights have a fingerprint.** A second pass plays all five fights to the end,
  and a verifier deploy refuses `--compatible` when one plays differently (O-001).
- **A free web build for itch.io** (`npm run itch`, `docs/ITCH-PAGE.md`).

---

## 1.1.1 — 2026-11-06 (versionCode 10101)

Google Play only; the App Store keeps 1.1.0. The same game as 1.1.0. The Android
build no longer asks for the Play Billing permission, which made Google Play label
the free game *In-app purchases*. Everything is still free.

---

## 1.1.0 — 2026-11-06 (versionCode 10100)

The first full release, on Google Play production and the App Store. The course
splits into three short parts, a charged pulse explains itself, and every contract
stays free. Upload steps: `docs/RELEASE-1.1.0.md`.

### The first run
- **Training in three parts.** Part 1 (the controls, the basic enemy, the
  power-up) plays before stage 01. Part 2 (armor, the barrier net, the dead zone,
  the golden strip) plays the first time stage 03 starts. Part 3 (the phase
  locks) plays the first time stage 07 starts. Each part ends on its own
  QUALIFIED stamp, and TRAINING in SETTINGS replays any of them.
- **The volley lesson and the pulse lesson are gone.** Players find the volley
  on their own, and the pulse now shows itself (below).

### In every stage
- **A charged pulse takes its whole side of the screen.** The side washes in the
  emitter's colour, says TAP TO FIRE (LT / RT TO FIRE on a controller), and a tap
  anywhere on that side fires. A thumb that rests or slides never fires.

### Behind the game
- **Fairer boards.** The score check now refuses every move the live game
  refuses, so a forged run cannot rank.
- **Clean boards for the launch.** Every board is wiped on launch day (a backup
  table keeps the old runs), and the weekly ladder starts at the launch week,
  9–15 Nov, so the empty weeks since 28 Sep no longer show.
- **Play statistics.** First-party, no SDK: sessions, stage attempts, device and
  OS, kept 13 months. MY DATA deletes and exports them; `docs/privacy.html` says
  what is sent.
- **All contracts stay free.** The paywall is built and switched off until the
  game has traction (`docs/PAYWALL-CHECKLIST.md`).
- **The boss long-press is off** in a store build (Apple 2.5.19).

---

## 1.0.12 — 2026-10-14 (versionCode 10012)

The first-run build. Testers on 1.0.11, on iOS and Android, called the ten-disc
course too complex. The course is one lane now that shows each move before it
asks for it, and the screens built for a phone stop blowing their text up on a
tablet or a desktop.

### The first run
- **One continuous course, no stops.** Every lesson runs in one lane. No disc
  halts the warp; the course ends on QUALIFIED and the report offers the first
  contract.
- **Shown, then asked.** Before each lesson, the instructor's emitters fly the
  move as a ghost on the live ring, on the bearing the real traffic then takes.
  The enemies in the demonstration keep their own colours, faded, with a short
  glitch, so they read as a simulation. Then the same move is asked of you.
- **A miss rewinds instead of failing.** The whole lane, the bore, the warp
  lines and the traffic run back about two seconds to a moment the missed
  enemy was still inbound, and a ghost emitter marks the spot. Nothing is
  judged while the lane winds back.
- **The lesson has the screen.** During a demonstration your own emitters
  fade, and the screen dims softly outside the ring and outside the lesson's
  area. The dim fades at its edges and ends on the ring itself.
- **LESSON n/8** on the left bar says how far through the course you are.
- **New lesson lines**: HIT WITH ANY EMITTER, BLUE / WHITE EMITTER ONLY,
  COLLECT THE POWER-UP, RIDE THE GOLDEN STRIP, TAP THE GLOWING PAD — TO FIRE
  PULSE, and the rest.
- **The pulse lesson shows the tap.** When a pad is charged and nobody taps,
  a ghost thumb taps it, the white pad just after the blue. Once a controller
  has been seen, the pad also shows the trigger to pull, LT for blue and RT for
  white, pressing on the same beat; the thumb steps aside only while the
  controller is the hand flying the game.
- **The barrier net's two arrows** each lead one emitter to its own end.
- **The enlistment's emitters have their bus-bars again.** On its second disc
  they had been thin arcs since August; they are the emitters you fly now.
- **The first run is preloaded.** On a first launch the splash finishes every
  bake before the enlistment opens, and each disc is drawn once before you see
  it. The freeze when the course takes over is gone: 110 ms on a Mac, about
  0.4 s on a slow phone. That one splash runs about 1.7 s longer on a Mac.

### On every screen
- **One tap or click skips the boot splash**, on every device.
- **The leaderboard fits the ring.** Each box hugs the ring at its edge
  nearest the centre, so the date, the stats and the cards no longer sit on
  the ring on an iPad, and the board's text stops growing on screens taller
  than 650 pixels.
- **The same type cap** holds on the END report, on CHOOSE A CONTRACT and on
  the field guide's title: no more text filling its box on a desktop or a
  tablet.
- **The star map's stage numbers read on a phone.** Plate numbers and the
  DESTINATION caption never draw smaller than 9 pixels.
- **A text field's hint fits its box.** On a phone the HIGH SCORE disc read
  "ENTER YOUR HAN"; the handle, MY DATA's rename and the passcode field now fit
  their type to the box, and the text no longer jumps when the field goes live.
- **A text field is one box from start to finish.** It wears the game's own
  panel and chrome colours, keeps its cut corners when you start typing, shows
  its hint in the game's ice blue, and its type is larger on a Mac or an iPad.
- **The menu fades as one.** When you deploy, the whole wheel fades with the
  badge as the menu zooms away, and on the way back the screen fades in instead
  of cutting in at full strength. A contract disc's engine glows and dust fade
  with their disc.

### On a phone: the path ahead reads
A threat two seconds out is a third of its Mac size on a phone, and testers
lost it in the lane. On a small screen only (a Mac or an iPad is unchanged):
- **The white warp lines are narrower**, in step with the smaller bore.
- **Far threats keep three-quarter ink** instead of half.
- **The deep lane clears:** warp lines and the far end of the lane's glow give
  up light with depth, so the middle of the screen, where threats appear, is
  calmer. The range rings and the lines at the rim are untouched.
- Measured on an OPPO phone, stage 15: about 2 fps more and 3% less frame work.

### Controllers
- **The pad goes quiet on the report.** The motors are stopped the moment the
  report opens, and the stop repeats there as it does on the menus, so a pad
  no longer buzzes on after a busy fight.

### The leaderboard
- **A run steered with pad taps or a stick files its score.** The game
  recorded each step's emitter angles one step early, so the server's replay
  of such a run came out a few points off and refused it (a stage 05 run
  recorded 106807 and recomputed 106770). The angles are recorded after the
  step now, and the two agree.

### Play Console "What's new" (paste-ready, under 500 chars)

> A new first run: an instructor shows each move as a ghost on the live ring,
> then you fly it. A miss rewinds the lane instead of failing you. On phones the
> lane ahead is clearer: thinner warp lines and brighter distant threats. Text
> fits its box on every screen, one tap skips the boot splash, a controller no
> longer buzzes after a fight, and runs steered with pad taps or a stick now
> post their scores.

### Under the hood
- Scoring and the stage boards are unchanged by the course and the screens:
  0 of 41 boards moved at every step, and the course itself is unranked.
- The boss-duel shortcut's passcode disc stays up when the finger lifts; the
  release of the long-press used to land on the disc and close it.
- The verifier is deployed for sim `e25d563ae9fd` (2026-10-10, the text field),
  compatible with the ids before it: 0 of 41 boards moved.
- The design hook's copy of the design system (`.impeccable/design.json`) is
  refreshed from today's DESIGN.md. If anything under
  `src/game/` changes before the store build, deploy again and stamp the new id here.
- No migration. The database is the one 1.0.8 shipped with.
- The course's knobs are named in `docs/USER-FEEDBACK.md`, F-017.

---

## 1.0.11 — 2026-10-03 (versionCode 10011)

The performance build. The game holds the display's frame rate on an iPad and
on an Android phone, and the motion is smooth on every Apple device. The look
and the scoring did not change.

### On the phone and the tablet
- **The warp no longer stutters on an iPad or an iPhone.** Safari and the iOS
  shell round the frame clock to a whole millisecond. The game moves the world
  in fixed steps, and with that clock it took no step on one frame and two on
  the next, on about one frame in three. One frame of time is one step now.
- **Every screen holds the display's rate on an iPad Pro.** In WebKit at the
  iPad Pro's size the home screen ran at 35 frames a second, a lane at 36, the
  warp dive at 22 and the star map at 23. Each holds the display's rate now,
  with room to spare.
- **A lane on an Android phone runs at 57 to 60 frames a second.** It ran at
  45 to 48 on the test phone (OPPO CPH2581). The warp dive went from 33 to
  about 46.
- **A lane uses far less memory.** Each enemy body built two canvases per
  frame, about 300 MB of waste in eight seconds. It builds them once now.
- **The picture is the same.** One frozen frame drawn the old way and the new
  way differs by about one grey level on average, and by four at most on the
  home screen.

### Play Console "What's new" (paste-ready, under 500 chars)

> Smoother everywhere. The warp, the lanes and the star map now hold a steady
> frame rate on phones and tablets: a lane that ran at 45 frames a second on a
> mid-range phone now runs at 60. The game also uses far less memory in a
> lane. Nothing about the look or the scoring changed, and your scores and
> replays are untouched.

### Under the hood
- Three faults, found on 2026-10-02 and 2026-10-03. The fixed-step loop sat on
  a knife edge at 60 Hz (`SIM_SLOP`). The hull tint cache was keyed on a colour
  that changes every frame. And the game built hundreds of gradients per frame,
  which WebKit and Chrome both pay for after the frame's code has returned,
  where the profiler could not see it. Gradients, glows and the warp lines are
  baked images or cached tapers now.
- The profiler reads the wall clock and counts late paints. Its old "fps" was
  frames divided by work time. `scripts/bench.js` reports the paint cadence.
- `?abl=nosprite` on the dev server draws every old path, for an A/B on a
  device.
- The verifier carries sim `52df16180bb5` and accepts the two ids before it,
  because 0 of 41 boards moved. A 1.0.10 player is not told to update.
  Deployed 2026-10-03, before the build.
- No migration. The database is the one 1.0.8 shipped with.

---

## 1.0.10 — 2026-09-24 (versionCode 10010)

The first build cut during open testing. Free flow ranks in one place, the
pads keep clear of the ring on every screen shape, and the screen stays lit
through a replay.

### On the phone
- **The screen stays lit while the warp is active.** A replay has no touch to
  reset the phone's idle timer, so the screen dimmed and the phone slept
  mid-replay. A run, a replay and the parked pre-launch space now hold the
  screen; the menu, a pause, a disc and the END screen let it go. Both shells.
- **A pad never touches the ring and never crowds the glass.** Every clearance
  is a share of the pad's own scale. A pad that has no room gives way in, then
  out, then down, then smaller. The rule is pinned on eleven screen shapes.
- **An iPad draws the same console as a phone.** The pad's gauge width is capped
  with the pad, so a large screen no longer draws a thick gauge on a small pad.

### The leaderboard
- **The endless lane has no board.** It is procedural per player, so no server
  can replay it. It stays as practice against the player's own best.
- **The weekly lane leads the free flow wheel.** It sits on the top half, it is
  first in a controller's walk order, and it is the half the wheel suggests.
- **The server refuses an endless submission** with a 400. Every board that
  remains is a verified board.
- **The weekly ladder starts again at 28 SEP – 4 OCT 2026,** the week testing
  starts. The four empty weeks before it are off the list. The live week is
  always listed.

### Play Console "What's new" (paste-ready, under 500 chars)

> The screen stays lit through a run and a replay: the phone no longer dims or
> sleeps mid-warp. The pads keep clear of the ring on every screen, phone or
> tablet. The endless lane is practice against your own best; the weekly lane
> leads the free-flow wheel, and every board that remains is a verified board.
> The weekly ladder starts fresh on 28 SEP.

### Under the hood
- The verifier carries sim `10e94880375f` and accepts the ids before it,
  because 0 of 41 boards moved. A 1.0.9 player is not told to update.
  Deployed 2026-09-24, before the build.
- No migration. The database is the one 1.0.8 shipped with.

## 1.0.9 — 2026-09-13 (versionCode 10009)

The same game as 1.0.8 under a version code Play had not seen. Play held 10008
inside a superseded release and refused a second upload.

## 1.0.8 — 2026-09-13 (versionCode 10008)

The third open-testing build. The back button behaves, a crash paints a disc and
tells the developer where it happened, the leaderboard trusts the phone less,
and the real game is now booted in a browser before every cut.

### On the phone
- **The back button pauses instead of quitting.** In a lane it pauses; on a disc
  it closes the disc; on the home wheel it leaves the app. On iOS, which has no
  back button, the listener is inert.
- **A crash is a disc, not a freeze.** A thrown frame paints SYSTEM FAULT with
  TAP ANYWHERE TO RESTART. The error is kept on the device and rides the next
  FEEDBACK note, together with where the player was: the stage, the board, the
  lane clock, the screen, the memory, and the last ten things the game did. An
  error before the game loop starts is recorded too.
- **A dead web renderer no longer ends the app on Android.** When the system
  ends the web view for memory, the activity is recreated and the game boots
  again from its splash, as iOS already did. Three deaths in a minute end the
  loop instead of flickering forever.
- **The launch window is navy on both shells,** with no white flash before the
  first frame.

### The leaderboard
- **Boss boards order equal scores by the server's clock,** never the phone's.
  The verifier now returns the run time from its own replay.
- **A submission bar:** thirty submissions per player per ten minutes, taken
  before the replay. A loss files too, so a fast restart loop stays well under it.
- **A replay belongs to one player.** The frame hash is written with the row,
  and the database refuses a second owner. A duplicate answers 403.
- **A weekly lane in flight at the Sunday turn keeps its week** for ten minutes,
  on both the client and the server. A lane started after the turn is practice.
- **Anonymous players hold only the rights they use.** The write rights they
  never used are revoked on every table, and new tables start closed.
- **MY DATA delete also clears the pre-Play backup table,** and 294 replay files
  that outlived their rows were purged.

### Under the hood
- **`npm run test:smoke` boots the real game in Chrome** on a desktop and a phone
  viewport: splash, bake, fonts, enlistment, menu, every disc, a briefing, a
  two-thumb launch, ten seconds of play, pause, back key, and one deliberate
  fault. It fails on any exception, console error or missing file. It runs in
  CI too.
- **The release path proves itself.** `npm run aab` runs the pins first and
  checks the bundle's version. The pre-push hook runs the pins. The verifier
  deploy refuses to run ahead of a pending migration and probes the live
  function afterwards. Every script fails on a pattern that matched nothing.
- **Several agents, one checkout** is now a rule in CLAUDE.md.

---

## 1.0.7 — 2026-09-05 (versionCode 10007)

The second open-testing build. Both shells move to Capacitor 8.5.1, the studio
card is GB-IL, and the last console slab becomes a disc.

### Both shells, one version
- **Capacitor 8.5.1 on Android and iOS**, in one job: JDK 21, minSdk 24, AGP 8.13,
  Gradle 8.14.3, the UIScene lifecycle on iOS. The iOS project is rebuilt from
  scratch with every decision tracked and pinned — landscape only, no status bar,
  an audio session the mute switch cannot silence, a navy launch screen. It is one
  `npm run ios:archive` from the App Store once an Apple Developer ID exists.
- **A Play cut proves the iOS shell.** `npm run aab` ends by compiling the iOS app
  at the same version.

### The boot card
- **The studio is GB-IL.** The GB prints bottom-up in layers behind a rising mask,
  the IL flag fades up and slides into its dock, and the tag reads Interaction
  Labs in Rajdhani. Every look is a knob.
- **LOADING sits under the bar,** clear of the badge's bottom tip on a phone.

### Discs and the disc law
- **MY DATA is a disc.** The verbs stack as slabs, DELETE in red, CANCEL and SAVE
  on the bottom segment, SAVE locked until the handle is clean.
- **Nothing touches the rim.** Every line of disc text wraps to the chord at its
  own height, every field is fitted the same way, and a long title breaks onto two
  lines instead of shrinking. Checked at desktop width as well as on a phone.
- **The gear says close.** Open, it wears an X and sits lit above the disc's dim.

### Small fixes
- **The guide closes on the ? that opened it** — top-right on the menu, beside
  RESUME on the pause screen — instead of a corner nothing launched from.
- **The weekly ladder starts at its first real week,** not at the empty boards
  from before the 2026-09-02 wipe.

## 1.0.6 — 2026-09-04 (versionCode 10006)

The open-testing build. The replay viewer stops lying, and the boss shortcut
grows a lock instead of getting cut.

### The replay viewer tells the truth
- **A trace from another era is refused, not played wrong.** The sim moves
  between releases, and an old trace then plays against a world its runner
  never flew. The viewer now recomputes the run silently first; on a mismatch
  the board says REPLAY FROM AN OLDER VERSION instead of playing garbage.
- **The run's own song, held across every rewind.** A scrub back used to draw
  a fresh random track on every drag. The package now carries the take that
  scored the run, and the viewer pins it.
- **The run's own modifiers, not the watcher's.** A watcher with FAST toggled
  on was replaying a faster lane than the run flew. The viewer parks the
  watcher's toggles and applies the package's, exactly as the verifier does.
- **The boss moves the same way every time.** The leech's hover and its death
  convulsion rode the session clock, so a replay or a scrub moved the machine
  somewhere the run never put it. Both ride the run's own clock now.
- **A replay never parks on a briefing disc**, and it never burns the
  watcher's own first-encounter briefings.

### The boss duel shortcut is a tester tool now
- **The long-press on the final relay opens a passcode disc** — BOSS DUEL
  SHORTCUT — instead of dropping straight into the duel. The tester passcode
  launches the drill; a wrong entry shakes the disc and stays; a stray tap
  backs out. The drill still files no score anywhere, as it never did.

## 1.0.5 — 2026-09-01 (versionCode 10005)

67 commits since 1.0.4. The headline: the enemies stop being paintings and
become geometry, the five bosses stop being one machine at five sizes, the
volley becomes worth spending, and the course demonstrates every move instead of
naming it. A private feedback channel closes the version.

### The enemies are hardware now
- **Three hulls, one per role**, built through the same renderer, shadow map and
  materials as the stations and the gate. A tap carries one seat and one drill, a
  heavy carries twin drills, and an anchor carries no drill at all — a winch drum
  and two horns. The silhouette names the role from the horizon, before colour
  resolves.
- **One sun over the whole lane.** Six light directions bake per hull, and the
  view picks the one that lands correctly after the sprite's rotation. Colour is
  never baked: one hull serves red, blue, white and purple.
- **The ring is the reach, drawn.** A hoop subtends the same arc one emitter
  covers at every depth. Put an emitter inside it and the trap is yours.
- **Every screen that depicts an enemy draws the real body** — the bore, the
  field guide, the enlistment disc, the briefing and drill discs, the menu's
  traffic legend, and the de-rez, which now tears the body in the rotation it
  died in. The field guide gained a sixth specimen, the BARRIER.
- **Everyone meets the same body.** The hulls used to bake on two screens only,
  so a first session played the painted stand-in. They lead the boot queue now
  and the splash holds for them behind a LOADING bar. Stage 01 draws 242 hulls
  and no stand-ins.
- **A missed trap flies past** instead of swelling into a blob in your face. The
  bodies also lost a twentieth of their size, and the aim ring was paid the same
  amount back so it still tells the truth about the reach.

### The boss ladder
- **Five machines, five sets of hardware.** The ladder used to escalate scale and
  spin and nothing else, so it read as a zoom. Each leech now inherits typed rim
  mounts — a swarm cradle, an emitter mast, a second mast, a filter drum, an
  armour plate — plus its own machining rhythm, iris blade count and scorch
  level. The blockade draws its inherited mounts in scavenged brass and only its
  own plate in live steel.
- **The rim slots are the health bar.** A landed pulse shears one slot off, low
  slot first, so the blockade sheds salvage before armour. The machine gets less
  busy as the lane gets fuller.
- **The resting lamp breathes red into an ember**, not into pink and purple.
  Purple is the game's word for BOTH THUMBS, so a resting boss was announcing the
  finale every three seconds. The swing changes brightness only, never hue.
- **A boss holds the bore's centre.** Its footprint is a fairness number, so
  every new mark is carved into the rim band the sprite already covered.
- **The prism's sweep offers a way out.** It was dead time. An injector now rides
  in with the lights and buys back a whole pulse, fetched under two rays. The
  last stand tightens in steps anyone reaches.

### The volley, and what left with it
- **The volley detonates.** The bolt cost both thumbs, half a second of dock and
  1.25s of recharge, and deleted exactly one red — so nobody spent it. It now
  takes the neighbours of what it kills, inside an ellipse. It takes what the
  bolt takes: single plain reds and armor, never barrier pairs or phase locks. It
  never chains. The drawn region walks the ellipse's own boundary, so the screen
  cannot disagree with the rule.
- **The reach settled at 0.70 / 2.00**, measured over 4062 traffic snapshots.
  Traffic that arrives together is close in depth and scattered in angle, so the
  angle is the axis that turns the upgrade on.
- **The node killer is retired** — deleted, not disabled. Two fixes for it
  failed. The dead zone is the game's one avoid object now, and it is the better
  one, because it seizes an arc. Its ticks went back to real traffic: about 9%
  more threats across the 35 non-boss lanes, with four authored beats nudged to
  keep the lanes fair.
- **The blast reads as a shockwave** — a front that runs and leaves the wall
  clean, not an outline that sits. Four bench passes with Gil settled it.
- **The fused ray cannon's last residues are gone.** The current arrangement is
  unchanged: you hit a boss with pulses, and a boss sometimes fires a ray at your
  emitters.

### The course teaches again
- **Ten drill discs come back, and each one demonstrates.** The upper three
  quarters are a live diorama of the ring seen down the bore. A short loop plays
  the correct answer — slide, dock, hold, dodge, tap — and dissolves back into
  itself. The words take the bottom quarter and nothing above it.
- **The ten:** the emitters, the interdictor, the dead zone, the armor, the
  volley, the barrier, the phase locks, the power-up, the ribbon, the purge. The
  volley rides the armor stage, because docking both emitters is already that
  stage's answer.
- **Qualification only.** No campaign lane ever stops.
- **The enlistment answers a tap.** The first tap completes the line, the second
  moves on. A tap used to do nothing at all.
- **The field guide names its specimens.** A cell is four bands now: the name,
  the specimen, an emitter chip, the guidance. The chip is a second channel that
  colour was carrying alone.

### The lane clock
- **A countdown rides the progress bar.** A stage outlives its authored duration
  by three to five seconds, so the old arc sat pinned at 100% with the last wave
  still inbound. There is one number now, and the digits and the arc are the same
  value. The counter lands on zero on the frame the lane closes.
- **It says one thing at a time:** LANE OUT and seconds on a lane, pulses landed
  over pulses needed during a duel, REMAINING on a replay's scrub knob.
- **Free flow points at something again.** The endless and weekly arc used to
  divide by a 150s ramp and then point at nothing for the rest of a deep run. It
  fills toward the next step-up and counts down SURGE IN.

### Sound
- **27 cues became recordings**, and no two share a sound. Every one of the 73
  cues has a row, a candidate folder and a verdict — 48 takes, 9 oscillators kept
  on Gil's ear, 5 open. No synth voice was deleted; a failed decode still says
  what the game said before.
- **Three cuts are game constants, not taste.** The volley charge is 0.50s
  because that is the dock. The restart is 1.42s so its end lands on the emitter
  pop. The stage transition starts 0.30s in so its peak arrives on the picture
  cut.
- **A duplicate-recording bug is closed.** Heal, x10 and lane-secured all shipped
  as one file, which surfaced as "the OVERDRIVE x10 chime sounds more than once".
  The test now fails on any two cues sharing a recording.

### Every panel is a disc, and nothing is a broken signal
- **The glitch vocabulary is gone** — torn strips, chromatic fringe, static,
  scanlines, the CRT power-off. A panel opens as a wavefront that leaves the rim
  and closes on the centre. A killed body is reclaimed along the wall's own grid.
  A hit sheds a red warning wave off the ring.
- **PAUSED, SETTINGS and HIGH SCORE are all discs**, wearing the mission disc's
  plate. BACK owns the top-left corner on every screen.
- **A restart travels.** RETRY, RETRY ASSIST and the duel's CONTINUE now run the
  same warp as NEXT STAGE. The freeze-and-shred read as a crash, which was the
  one screen in the game that said something had gone wrong.
- **The boot splash warps the right way.** Both cards travel: the studio mark
  rushes the lens, the badge comes up the bore and parks on its rect. The splash
  paints no warp of its own — the real lane runs underneath and the curtain
  thins.

### Balance and fairness
- **Full health no longer wastes a patch.** A relief orb hands over the next
  thing that still has somewhere to go: the shield, then the pulse. Every orb is
  gold now and the glyph alone names the power.
- **No two power-ups arrive within ten seconds.** Three sources dropped them and
  none could see the others. A refused drop is deferred, never discarded.
- **Nine authored beats** punctuate the survey and the patrol.
- **The lock debut takes a breath.** Stage 07's first fifteen seconds halve the
  reds and hush the volleys.
- **The verification battery stopped dying at six seconds.** Its synthetic pilot
  never defended, so all 40 boards ended in 4 to 14 seconds of a 44 to 79 second
  lane, and "nothing moved" was worthless. All 40 boards play out now, and
  pickups are part of the signature.

### Performance
- **A lane held 191 MB of canvas over 214 surfaces.** Three of the largest were
  things nothing on screen used. The vignette alone was 19 MB to describe two
  colour stops. The lane is 135 MB now, and a refused canvas can no longer take
  the ring with it.

### Feedback — a private note to the developer
- **SYSTEM CONFIG → FEEDBACK.** The settings disc's bottom segment now carries
  **MY DATA · FEEDBACK**. Pick one of four subjects (a bug · an idea · too hard
  or too easy · something else), type up to 600 characters, send. Nothing is
  shown to another player and nothing comes back — the panel says so twice.
- **It is a disc**, wearing the same plate the pause disc and the high-score card
  wear, cast in by the ring. `discSegKeys` gained a one-key form for the CLOSE
  that runs the whole width of the segment.
- **The disc uses its space.** A topic too long for one line breaks across two,
  and the break is **balanced** rather than greedy — the long half goes on the
  lower line, where the circle is wider, so the type keeps its size. Titles sit
  below the crown, which is the narrowest line on a circle, and keep double a
  row's margin from the rim. The note field starts as high as the title allows
  and runs down to the last whole line that clears the segment — six lines on a
  phone, up from three.
- **GET IN TOUCH**, on the right flank, replaces *WE CANNOT REPLY*. It says no
  reply comes back down this channel, then gives a contact address — **tap it and
  it copies**, because an address painted on a canvas cannot be selected. The one
  warning about what you type — *do not include your name or anything private* —
  moved to the floor under the disc, centred, where the eye lands after the
  field.
- **CLOSE left the disc, and the gear took its job.** The settings panel is the
  pause disc wearing another door, and the pause disc's corner key both opens and
  closes it. Three ways out remain: the gear, a tap outside the disc, gamepad B.
- **A note written offline is held, not lost.** One slot, flushed on the next
  connection or when the panel is next opened, dropped unsent after a week.
- **What rides along — four things**, and the left flank names all four: the app
  version, the device model, the screen size, and the stage last played. No
  language, no identifier, no name, no email, no reply address. The model is a
  name like *Pixel 8* that millions of devices share, read once from the browser's
  Client Hints — not a device identifier, and never used to recognise anybody.
  None of it needs a permission, a licence or an entitlement; the Play Data Safety
  form gains one row and the privacy policy one paragraph.
- **MY DATA's delete now takes feedback too**, alongside the runs, the traces,
  the rate-limit ledger and the reports the player filed.
- The privacy policy, the deletion page and the Play Data Safety answers all name
  the new field. Feedback is the one **optional** row on that form.

### For the developer
- **A feedback queue in the admin console** (`npm run admin`), below the report
  queue. Two verbs: Handled, and Delete. The portal (`npm run portal`) shows a
  **new feedback** tile that goes red when the queue is not empty.
- `window.__APP_VERSION` is stamped into `dist/index.html` from `package.json`,
  beside the sim id. `index.html` is not part of the sim hash, so no board id
  moves.

### Play Console "What's new" (paste-ready, under 500 chars)

> Enemies are built, not painted: three real hulls under one sun, and a ring
> that shows exactly what your emitters reach. Five bosses now carry different
> hardware and shed it as you land pulses. The volley detonates — it takes the
> neighbours of whatever it kills. Ten drill discs demonstrate each move instead
> of describing it. A countdown beside the lane bar says how long you must
> survive. Most sounds are new recordings. And you can send feedback from
> SYSTEM CONFIG.

> **DEPLOYED 2026-09-01, before the build.** `supabase db push` applied
> `20260901000000_feedback.sql` and, with it, the `20260826000000` migration
> deferred since August (H-26). `send-feedback` and `my-data` are both live, and
> the verifier was rebuilt and redeployed for this build's sim id.
>
> **`DEV_KEYS` is still `true`** in `src/game/40-state.js`. That is correct for an
> internal-testing upload and wrong for a production release — see RELEASE-PLAN §1
> (H-05). Flip it and rebuild before promoting this bundle to production.

---

## 1.0.4 — 2026-08-25 (versionCode 10004)

26 commits since 1.0.3. The headline: the journey loop closes (home → contract
→ report → next contract), the boss boards finally grade honest runs, and the
whole game got a polish pass on light, sound, and text.

### Journey & menus
- **CONTINUE CONTRACT and CLAIM TO FAME** — two arc keys flank the home wheel.
  The left one deep-links to your frontier lane (or offers START CONTRACT /
  PERFECT THE LANE); the right one launches the live weekly and shows its close
  date. Gamepad: LB / RB on the home screen.
- **NEXT CONTRACT ▸** — a delivered contract's report now hands you straight to
  the next contract's frontier, briefed.
- **FLY THIS LANE** — the leaderboard ring gained a launch key: fly the board
  you are looking at. A closed week flies as practice; a weekly retry stays on
  the week it just flew instead of silently rolling to the new seed.
- **The pre-warp disc earns its screen** — the story line reveals first, then
  each thumb console sweeps in; a back arrow (gamepad B) returns to the chart.
  The campaign map's lanes were re-drawn so every leg arrives where it delivers.

### Balance & fairness
- **Boss duels grade honestly** — boss randomness moved to its own seeded
  stream, so the verifier reproduces every duel; stalling a boss for swarm
  points now decays to nothing; boss boards tiebreak equal scores by the
  faster run.
- **Contract 3 out-climbs contract 2** — all seven lanes re-sloped; the finale
  softened after a played pass.
- **Every kill pays its way** — a chain-overdrive kill advances the combo and
  takes the multiplier; a volley kill now counts in the style tiebreak.
- **No unfair board** — a power-up can never land inside a dead-zone carpet,
  and traffic that cannot finish its ride before a duel no longer spawns.
- **Deep surges keep pressing** — past surge 6 the endless/weekly lane raises
  density and mix, announced like every surge.
- **The finale tightens** — the prism's twin lights keep their speed gap at any
  round, and the blockade's last stand speeds its ray shift by shift under a
  purple lamp with a blue-and-white rim: both keys, fired as one.

### Sound
- **A ceiling over the sum** — a master limiter sits over every bus; the
  boss-down take was re-trimmed; a pinned test keeps every effect under full
  scale.
- **The verdict has a voice** — per-star chimes, a NEW BEST stamp, an unlock
  cue when a run opens a lane; accents lifted +10 dB so the x10 chime and
  PERFECT are audible beside the takes.
- **A phone call no longer mutes the run** — audio resumes from any parked
  state and the run pauses instead.

### Light & text
- **One sun over every arrival** — stations bake under the world key light and
  the hull stepped toward the void; the warp gate's dish got its well and six
  hoops.
- **The score is visible in the world** — kill effects scale with the combo, a
  PERFECT fires a white-hot rim filament, and the first x10 of a run sweeps
  gold around the band.
- **Barks read like broadcasts** — the speaker tag stands on its own line and
  the message holds 13px, wrapped, arriving a glyph at a time.

### Under the hood
- **Replay stealing is closed** — traces are private, served by short-lived
  signed URLs, and bound to their recorder; the verifier's error body no longer
  leaks an oracle. Old clients lose replay playback until they update — the
  accepted cost of the coordinated deploy.
- Two dead subsystems deleted whole (the fused ray-cannon duel, the unused
  crawlers/pressure-drone knobs); the menu's ghost scroll machinery removed;
  all 41 board ids proven unchanged by the cleanup.

### Play Console "What's new" (paste-ready, under 500 chars)

> Jump back in faster: CONTINUE CONTRACT and the weekly CLAIM TO FAME now sit
> on the home screen, and a delivered contract offers the next one. Boss duels
> are fairer — leaderboards verify every run, stalling pays nothing, and the
> finale tightens as you survive it. Plus combo-scaled effects, a mastered
> sound mix, one sun over every station, and easier-to-read comms.

---

## 1.0.3 — 2026-08-20

The baseline for this changelog. Earlier history lives in the git log.
