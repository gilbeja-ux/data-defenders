---
name: "Warp Vanguard"
description: A lit bore in dead space — everything is emitted light, machined metal, or void.
colors:
  signal-blue: "#50aaff"
  arc-white: "#ffffff"
  chrome-cyan: "#6fe3ff"
  breach-red: "#ff3c5a"
  armor-violet: "#d465ff"
  payload-gold: "#ffd24a"
  secure-green: "#7ee262"
  ember-amber: "#ff9a3c"
  bore-void: "#020510"
  hull-black: "#03060e"
  panel-glass: "#040e1e"
  readout-ice: "#cfeeff"
  body-ice: "#bee1ff"
  strike-ice: "#bfeaff"
  key-disabled: "rgba(14, 28, 46, 0.9)"
  secure-green-lift: "#95ec7c"
typography:
  display:
    fontFamily: "Audiowide, Segoe UI, system-ui, sans-serif"
    fontSize: "clamp(22px, 3.6vmin, 44px)"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "2px"
  headline:
    fontFamily: "Audiowide, Segoe UI, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "2px"
  title:
    fontFamily: "Audiowide, Segoe UI, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "3px"
  body:
    fontFamily: "Audiowide, Segoe UI, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "normal"
  label:
    fontFamily: "Audiowide, Segoe UI, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "3px"
  caption:
    fontFamily: "Audiowide, Segoe UI, system-ui, sans-serif"
    fontSize: "9px"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "normal"
  readout:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "10px"
    fontWeight: 400
    lineHeight: 1.3
    letterSpacing: "0.5px"
  web-display:
    fontFamily: "Audiowide, Segoe UI, system-ui, sans-serif"
    fontSize: "clamp(28px, 4.6vw, 46px)"
    fontWeight: 400
    lineHeight: 1.1
    letterSpacing: "1px"
  web-question:
    fontFamily: "Audiowide, Segoe UI, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "0.5px"
  web-tag:
    fontFamily: "Audiowide, Segoe UI, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "3px"
  web-body:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "normal"
rounded:
  cut-sm: "8px"
  cut-md: "12px"
  cut-lg: "16px"
spacing:
  hairline: "4px"
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "20px"
  xl: "34px"
components:
  panel-console:
    backgroundColor: "{colors.panel-glass}"
    textColor: "{colors.readout-ice}"
    typography: "{typography.title}"
    rounded: "{rounded.cut-lg}"
    padding: "20px"
  button-key:
    backgroundColor: "#142c48"
    textColor: "#dff2ff"
    typography: "{typography.label}"
    rounded: "{rounded.cut-sm}"
    height: "38px"
  button-key-pressed:
    backgroundColor: "#1d3d61"
    textColor: "{colors.readout-ice}"
  button-key-disabled:
    backgroundColor: "{colors.key-disabled}"
    textColor: "rgba(223, 242, 255, 0.38)"
  button-key-primary:
    backgroundColor: "{colors.secure-green}"
    textColor: "{colors.hull-black}"
    typography: "{typography.label}"
    rounded: "{rounded.cut-sm}"
    height: "38px"
  button-key-primary-hover:
    backgroundColor: "{colors.secure-green-lift}"
    textColor: "{colors.hull-black}"
  button-destructive:
    backgroundColor: "#781a1a"
    textColor: "#ffd9d9"
    typography: "{typography.label}"
    rounded: "{rounded.cut-sm}"
    height: "38px"
  briefing-disc:
    backgroundColor: "#060b18"
    textColor: "{colors.body-ice}"
    typography: "{typography.body}"
    padding: "34px"
  disc-kicker:
    textColor: "{colors.payload-gold}"
    typography: "{typography.title}"
  mode-sector-primary:
    backgroundColor: "{colors.secure-green}"
    textColor: "{colors.bore-void}"
    typography: "{typography.label}"
  mode-sector-locked:
    textColor: "#6f8ba8"
    typography: "{typography.label}"
---

# Design System: Warp Vanguard

## Overview

**Creative North Star: "The Lit Bore"**

The world is an unlit warp lane, and light is the only material in it. Nothing here is a painted surface — every visible thing is either emitting, catching a single key light, or falling away into void. This is not a stylistic preference; it is the hard-won result of four rejected attempts at painted surfaces (checkerboard carpets, rungs, painted decals, filled hazard planes). Painted fills read as mud at every value in this palette. Luminous bars over a faint additive haze read as real. **Never paint a surface in this world. Draw the light it throws.**

The register is cold, luminous, and machined. Chrome is glass and light over dark metal: translucent navy fills, luminous header bands, corner brackets that hold a panel rather than decorate it. Everything is built rather than styled — a hairline speculars-on-machined-edges discipline that came directly from photographic reference (lens barrels, plasma discharge tubes, Marx generators) after two rounds of work were rejected as "too cartoony." What made cartoons: flat fills, colored rim-outline strokes, uniform lighting all the way around a circle, and saturated glow arcs. What fixed it: one world key light everything obeys, matte near-black metal with contrast only at machined edges, and no outlines anywhere.

Density is extreme in the center and empty at the edges. The player's whole field of attention is a bore roughly 88% of the screen's short side, and text, threats, instruments, and story all have to live inside that circle. There is no page, no scroll, no chrome rail — a single canvas, one ring, and the dark beyond it. Everything the system does is in service of a player reading depth, angle, and threat type in under a second.

**Key Characteristics:**
- One key light (`LIGHT_A = -TAU * 0.31`) that every metal surface in the game obeys
- No outlines, ever — form comes from value breaks at machined edges
- Color is the rule set, not decoration: hue tells the player which node can kill what
- Radial-first geometry; the bore's circle governs layout, type width, and motion
- Emitted light over painted fill, in every case, on every surface
- Film grain and vignette as the finishing pass, never as a texture layer underneath

## Colors

A void-dark field carrying six saturated signal colors, each of which means something mechanical. Saturation is high because these are lights, not pigments; the darkness around them is what makes them legible.

### Primary

- **Signal Blue** (`#50aaff`): Emitter ⊕, and every interface element that refers to it — dial pad gauge, pulse orb, lock sigils, emitter glyphs. It is this exact blue — not the lighter chrome cyan — because it must match the ⊕ phase-locked interdictor the player is asked to pair it with. That match is a gameplay rule, so the value is load-bearing and not available for aesthetic tuning.
- **Arc White** (`#ffffff`): Player node 02. The two nodes are deliberately a hue and an absence of hue rather than two hues, so they stay distinguishable in peripheral vision at speed.

### Secondary

- **Chrome Cyan** (`#6fe3ff`): The interface's own light — panel strokes, header bands, corner brackets, briefing-disc rims, callout type. Distinct from Signal Blue: cyan is the *console talking to you*, blue is *your equipment in the world*. Never use Chrome Cyan on anything the player can control or must match.
- **Breach Red** (`#ff3c5a`): Unphased interdictors, alarms and hazard bars. The most common threat color and therefore the baseline the player reads everything else against. (It also dressed the warden, a boss retired with the old fights; the five bosses are Warp Leeches now: leech, siphon, prism, mimic, blockade.)

### Tertiary

- **Armor Violet** (`#d465ff`): Heavies and boss cores — the "both nodes required" class. Violet appears only where the answer is dual-node coordination.
- **Payload Gold** (`#ffd24a`): Reward, and only reward. See The Gold Rule.
- **Secure Green** (`#7ee262`): Secured runs, cleared lanes on the star map, wins, and the CONTRACTS slice of the mode wheel. Green never appears on a live threat.
- **Ember Amber** (`#ff9a3c`): Damage and recovery — the fry/reboot language. A fried emitter's seam sputters amber, its progress ring burns amber, and boss grapple clamps arrive molten. Amber means *this is broken and coming back*.

### Neutral

- **Bore Void** (`#020510`): The deep navy-black behind the tunnel wall circuitry. The true base of the world.
- **Hull Black** (`#03060e`): Document and shell background, and the native theme color. A half-step lighter than Bore Void so the canvas reads as a lit object sitting on a darker frame.
- **Panel Glass** (`#040e1e` at 92% opacity): Console panel fill. Always translucent — the lane must remain faintly visible through interface chrome.
- **Readout Ice** (`#cfeeff`): Panel titles and stamped callouts.
- **Body Ice** (`#bee1ff` at 88%): Reading copy on discs and cards.
- **Strike Ice** (`#bfeaff`): Impact light — the flash a landed hit throws off. Score popups, the kill burst, ignition sparks, and the emitter's own discharge. In a world where everything is emitted light, the moment a strike connects is its own event and gets its own ink; it is not text colour that happens to be used on effects.

  It sits within a hair of Body Ice (`#bee1ff`) and that is not an accident to be tidied away: the two are the same ink doing different jobs, one reading copy and one impact. Collapsing them would be defensible as a palette cleanup, but it would move five shipped gameplay-feedback sites, so it should be a deliberate change and not a drive-by. Whichever way that goes, both names must keep pointing at whatever the answer is.

### Named Rules

**The Gold Rule.** Payload Gold appears only where the player *gains* something: the bonus ribbon, pulse charge, score, the leaderboard, contract value. Never on a hazard, never as decoration, never as a warm accent for contrast. This rule was paid for — the rim-wall hazard bars shipped in amber, read as inviting and bonus-like, and were recolored to Breach Red the same day. If gold is on screen, the player should be able to move toward it.

**The Match Rule.** Signal Blue and Arc White are reserved for the player's two nodes and the enemies keyed to them. No interface element, no marketing surface, and no effect may use a node color on something that is not a node or its matching lock. Ambiguity here is a gameplay bug, not a visual preference.

**Null Graphite is retired.** It was the node killer's colour (`#2b3242`), and the killer was deleted on 2026-08-27: the volley bolt detonates now, and the dead zone is the game's one avoid object. Its token and its Calm Bait Rule went with it.

## Typography

**Display / UI Font:** Audiowide (bundled woff2, OFL) with `Segoe UI, system-ui, sans-serif` fallback
**Readout Font:** `ui-monospace, SFMono-Regular, Menlo, monospace`
**Studio Tag Font:** Rajdhani Regular (bundled latin-subset woff2, `src/fonts/rajdhani-400.woff2`, OFL, © Indian Type Foundry), with Audiowide as its fallback. It sets one line only: the studio tag that types itself out under the mark on the boot splash (`99-boot.js`, sized by `SPLPRINT.tagPx`). It is the studio's voice, not the game's, so it appears nowhere else. Added 2026-09-05.

**Character:** One voice for everything a human says, one voice for everything a machine reports. Audiowide is wide, geometric, and unmistakably a display face — it carries the whole product because there is no long-form reading anywhere in it. Monospace is texture and telemetry only: binary rain, hex codes, `DOCK CONFIRMED / ALL SYSTEMS — ONLINE` status lines. Monospace is never used for a sentence the player must comprehend.

Audiowide ships at weight 400 only; the heavier weights below are canvas-synthesized emboldening. They are consistent across the product and are treated as real steps in the scale.

### Hierarchy

- **Display** (800, `clamp(22px, 3.6vmin, 44px)`, 2px tracking): Brand wordmark, stage titles, boss title stamps. Always shrink-to-fit rather than wrap where the bore is narrow.
- **Headline** (800, 22px, 2px tracking): Briefing disc titles, victory report headings.
- **Title** (700, 13px, 3px tracking, uppercase): Console panel header bands. The widest tracking in the system — these read as engraved labels on hardware.
- **Body** (500, 15px, ~1.2 line-height): Briefing lines and card copy. Set on 3px extra leading (`fontSize + 3`), which is tight by web standards and correct here: the copy is two-to-four short lines inside a circle, and generous leading pushes it against the rim.
- **Label** (700, 12px, 3px tracking): Actions, `TAP TO CONTINUE`, mode names, stamped callouts.
- **Caption** (500, 9px): Sub-captions under mode keys, pad states like `OFFLINE`.
- **Readout** (monospace, 10px): Live telemetry — boot status lines, hex garnish.

### The web ramp (2026-10-01)
The GitHub Pages documents (`docs/index.html`, the policy and the tester guide) are the
one place the brand is read as a page rather than inside a circle, so they carry a
second, documented ramp beside the canvas one: **web-display** (`clamp(28px, 4.6vw,
46px)`, the page headline), **web-question** (14px Audiowide, a question head or a
small title), **web-tag** (11px Audiowide at 3px tracking, a speaker tag or a column
head) and **web-body** (16px system face at 1.6, reading copy — Audiowide is a display
face and the policy is two thousand words). Labels, titles and readouts on a page use
the canvas roles unchanged. A page also has states the canvas never shows: a key can be
**disabled** (the fill drops to `rgba(14,28,46,0.9)`, the type to 38%) and a **primary**
key is Secure Green on Hull Black, lifting to `#95ec7c` under a pointer. Both are
recorded as components above. Settled with Gil, 2026-10-01.

### Named Rules

**The Chord Rule.** All in-bore text is clamped to the ring's clear chord at its own vertical position (`ringChord(y)`), then shrunk to fit (`fitPx`). Text never overlaps the ring band, and never wraps to a width the circle can't hold. Copy is authored short so the clamp rarely has to fight it — briefing lines are two lines of roughly forty characters. On a disc the same rule is the disc law in CLAUDE.md: `discPara` wraps every line to the disc's chord at that line's own height (`discChord`) minus `DISC_TEXT_PAD`, and nothing touches the rim.

**The Type Cap Rule.** Text sized to the screen stops growing at a 650px-tall screen. On an iPad or a desktop the keys, rows and boxes beside it had already stopped growing, so screen-sized type came out bigger than the keys it sat next to. The leaderboard got the cap first (`BOARD_TYPE_CAP = 650` in `93-board.js`, Gil, 2026-10-09); the END report, CHOOSE A CONTRACT and the field guide title followed (`SCREEN_TYPE_CAP = 650` in `92-guide.js`, Gil, 2026-10-10). Below the cap nothing changes, so a phone reads as it did. Text sized to the ring or to a disc is exempt, because the ring keeps growing. The other way round, star-map plate numbers and the `DESTINATION` caption have a 9px floor (`MAP_NUM_MIN` in `95-menu.js`, 2026-10-10), and a plate grows to hold a number that size.

**The Last Pass Rule.** Overlay text draws as the final pass of the frame. Audiowide is wide and earlier layers used to cover it. Nothing renders on top of copy the player must read.

**The Never-Animate-Size Rule.** Text emphasis animates through `ctx.scale` at steady alpha, never by animating font pixel size. Rounding font px per frame reads as chopping, and combining it with an alpha flicker reads as broken. A breathing hint scales; it does not resize.

**The Curved Label Rule.** Text laid on an arc (`arcText`) stays upright on both halves of the circle, and animated callers lock the flip decision to the element's *resting* angle so a spin can't toggle orientation mid-flight.

## Layout

There is no page. There is one full-bleed canvas and one circle, and every measurement in the system derives from the short side of the viewport.

**The canonical geometry:**
- Node ring radius: `0.44 × min(W, H)` — the ring nearly touches top and bottom
- Far ring: `2.5 × nodeR`, which pins the ring's depth to `hitZ = 0.25` **exactly, on every aspect ratio**
- Dial pad radius: `0.21 × min(H, 560)` at full size, seated low beside the ring by `dialSeat()` under the pad law, safe-area aware; the law may move a pad and, last of all, shrink it (down to 35%)
- Dial pad gauge width: `padGauge()`, the pad's own radius × `0.055 / 0.21` — so `0.055 × min(H, 560)` at full size, and it shrinks with the pad. It used to be `0.055 × min(W, H)`, the ring's measure, which kept growing on an iPad after the pad had stopped (Gil, 2026-09-21)
- Progress and integrity arcs: `nodeR + 0.125 × min(W, H)`, so they never touch the rim
- Disc (briefing, pause, settings): `discR()` = `min(0.47 × H, 0.30 × W) × 0.92`, the same size as the map lens, so a deploy keeps one disc size from selection through briefing; a mini disc (the passcode, the name entry) takes `0.86 × discR()`; copy wraps under the disc law (see The Chord Rule)
- Mode wheel: sectors span `0.38 → 0.92 × R`, brand mark in the hub

The `2.5×` pin is the most important number in the file. It exists so that the reaction window — the time a threat takes to travel from spawn to the ring — is identical on every device. A previous formula derived the far ring from the screen diagonal and drifted the hit depth between 0.12 and 0.25 across aspect ratios, which would have made leaderboard scores incomparable between phones. Layout here is a fairness constraint before it is an aesthetic one.

**Density:** center-heavy and edge-empty. The bore holds threats, text, and story; the corners hold the two dial pads and nothing else. Panel chrome appears only in menus and overlays, never during play — in-run information lives on the objects themselves.

**Responsive behavior:** the composition is radial and scales continuously with `min(W, H)`; there are no breakpoints. Safe-area insets are read from `env(safe-area-inset-*)` and mapped into game space. The game is **landscape-locked** — the manifest declares `"orientation": "landscape"` and the client calls `screen.orientation.lock('landscape')` on entering fullscreen. The ring is sized off the short side (height), so the extra landscape width becomes tunnel and void on either side of the bore, and the two dial pads sit in the bottom corners at a natural thumb reach.

### Named Rules

**The No-HUD Rule.** Depth and priority never get a HUD element. Range rings, per-enemy countdown tags, flow-line chains, and priority numbers were all built and all reverted as clutter. Urgency lives on the enemy body — an urgency ramp over the final ~1.5 seconds driving LED panic-blink, glow, ripple, and sparks — plus stereo sonar ticks panned to each hostile's angle. If new information needs to reach the player mid-run, it goes on the object or into the sound field, not onto a panel.

## Elevation & Depth

**There are no box shadows and no elevation scale.** Depth is optical, not layered. Four mechanisms carry it, in this order of importance:

1. **One world key light.** `LIGHT_A = -TAU * 0.31`. Every metal surface — the monolith ring, bus-bars, enemy plates, machined optics — takes its glints, falloff, and contact shading from this single direction. Uniform lighting around a circle is the single fastest way to make this world look like a cartoon.
2. **Perspective projection.** Radius falls off as `1 / (1 + 6z)` up to the ring, with a quadratic term past it so the far end genuinely converges to a point instead of resting at a third of the ring's size.
3. **Emissive spill.** Lit elements light their neighbors. Charge glows in the *gaps* between dark decks rather than on their faces.
4. **Contact darkness.** Levitation and seating read as a tight dark shadow line, never as a glow gap.

The finishing pass is a cached radial vignette (transparent at `0.42 × min(W,H)`, `rgba(0,0,0,0.38)` at `0.72 × max(W,H)`) followed by film grain. Both are performance-gated behind the `lowFX` watchdog.

### Glow Vocabulary

Glow is this system's only "shadow," and it is always additive light, never a drop shadow:

- **Panel bloom** (`shadowColor: rgba(95,215,255,0.55)`, `shadowBlur: 16`): Console panels only; disabled under `lowFX`.
- **Signal halo** (radial gradient from the source color at ~0.8 alpha to fully transparent): Nodes, pickups, pulse waves.
- **Halation** (a long specular streak across a plasma body plus a soft bloom): Reserved for the highest-energy moments — arc discharge, pulse fire.

### Named Rules

**The Draw-Light Rule.** Never fill a surface to describe it. Describe it with the light it emits or catches. This is the most expensive lesson in the project: painted hazard carpets were rejected four times before the answer turned out to be a colonnade of luminous bars over an additive haze, with the tunnel still visible through it.

**The No-Outline Rule.** No element is ever given a colored rim stroke to define it. Contrast belongs on machined edges — hairline speculars, knurl bands, engraved index ticks.

**The Glow-Plus-Texture Rule.** When something must read as *energized*, add glow and texture, not line-drawn effects. Two styles of drawn electricity (random zigzags, harmonic ribbons) were both rejected; the shipped shield is a full-band glow plus film-grain scintillation composited at two speeds and scales, so the charge appears to boil inside the metal.

## Shapes

**Corners are cut, not rounded.** The signature chrome silhouette (`techRect`) clips the top-left and bottom-right corners at 45°, leaving the other two square. The asymmetry is the point — it reads as a machined plate with a keyed orientation rather than a soft UI card. Three cut sizes are in use: 8px on keys, 12px on dialogs, 16px on panels.

**Circles are structural, rectangles are informational.** Anything in the game world is radial: the ring, the nodes' arcs, the bore, the briefing discs, the mode wheel, the dial gauges. Anything reporting *about* the game is a cut-corner rectangle: panels, keys, dialogs, the route map's dossier. The player should never have to ask whether a thing is in the world or on the glass.

**Instruments share one gauge grammar.** Every readout in the game — dial pads, node coverage, progress, integrity — is built from the same three parts: a wide translucent track, two thin rails at its edges, and index ticks across it, with majors at the cardinals and minors between. Learn one instrument, read them all.

**Strokes are hairlines.** 1.5px for structural borders, 1px for inner hairlines, 1.2px for key borders. Nothing in the interface is drawn heavier than 2.5px except discharge itself.

### Named Rules

**The Keyed-Corner Rule.** Every cut-corner panel cuts the same two corners (top-left, bottom-right) in the same direction. A mirrored cut reads as a different manufacturer.

## Components

There is no DOM component library — the entire interface is canvas painters. These are the recurring, reusable ones.

### Console Panel

Cold, luminous, machined: glass over dark metal with a lit label band. The system's base container.

- **Shape:** Cut-corner plate, 16px cuts
- **Fill:** Panel Glass at 92% — the tunnel stays faintly visible through it
- **Border:** 1.5px Chrome Cyan at 65%, with a 16px cyan bloom (dropped under `lowFX`), plus a 1px inner hairline at 16% inset 4px
- **Header band:** 32px tall, left-to-right gradient from cyan at 35% to 2%, closed by a 1px rule at 50%
- **Title:** Readout Ice, Title role, inset 20px from the left, 21px from the top
- **Brackets:** Floating corner brackets 7px outside the plate, 14px arms, 1.5px Chrome Cyan at 55% — they do not touch the panel; they frame it like a target lock

### Keys (Buttons)

- **Shape:** Cut-corner, 8px cuts, 38px tall
- **Default:** Deep navy fill (`rgba(20,44,72,0.9)`), 1.2px Chrome Cyan border at 55%, `#dff2ff` label type
- **Destructive:** Oxide red fill (`rgba(120,26,26,0.92)`), 1.2px border `rgba(255,120,120,0.85)`, `#ffd9d9` label
- **Press:** Every key carries micro-feedback on press — a brief inset and brightening. There is no hover state; this is a touch product.
- **Focus (gamepad):** The focused key wears a ring in its own shape — wheel sectors glow as sectors, rectangles as rectangles.

### Briefing Disc

The signature component. Story and instruction arrive as a disc that flies up to the operator and back away — the product's one moment of theater.

- **Shape:** Circle at `min(0.47 × H, 0.30 × W) × 0.92` (the map lens's size; it was `0.9 × nodeR` until the lens and the disc were made one size), radial fill from `rgba(6,11,24,0.93)` at center to fully transparent at the rim, so it dissolves into the bore rather than ending
- **Rim:** 1.5px ring at 97% radius in `rgba(120,200,255,0.3)`, overlaid with four 2.5px accent arcs at 75% that drift slowly around it
- **Content order:** kicker → glyph → title → body → `TAP TO CONTINUE`
- **Kicker:** Payload Gold at 80% for a contract's briefing, Chrome Cyan at 70% for field instruction — gold marks the story, cyan marks the lesson. (The `CASE FILE // LC-2209` form this once specified is not drawn; the disc leads with the client and tier.)
- **Body:** Body Ice at 88%, no wider than about two thirds of the disc (`maxW = R × 1.33`) and kept off the rim by the disc law, 3px extra leading
- **Story typing:** Briefing lines type themselves in at 46 characters per second with a block cursor and a teletype tick every other character
- **Motion:** Zoom in over 0.28s with an ease-out-back overshoot (`1.70158`), out over 0.18s; the field dims to `rgba(3,6,14,0.45)` unscaled beneath so the dim stays even while the disc flies
- **Prompt:** `TAP TO CONTINUE` pulses between 20% and 80% cyan at 4rad/s

### The Star Map (the lens on the galaxy)

A contract's map is a circular LENS over one galaxy chart (`94-galaxy.js`), sized so no contract ever sees all of it. The stage list rides the left column and the dossier the right; selecting a stage glides the lens along the route. The isometric city chart this section used to describe (skyline, harbor, avenues) was replaced by the galaxy on 2026-07-30 (`a0ab922`); the code still names a few things `CITY_*` from that era.

- **Bands:** THE INNER WORLDS sit at the centre inside five dashed cordon bands, LOW ORBIT → MONITORED SECTORS → DEEP SPACE → OUTLAW TERRITORY → NO MANS LAND. A band is a tier, and a contract flies the tiers its brief states: the cargo run starts in safe space and ends in tier 3, the delegation crosses all five. Each stage's world sits at a random bearing inside its span, so the run reads outward without becoming a parade
- **Lanes:** polar arcs, radius and bearing eased together, so every run curves the way an orbit does. Stars have no street corners. A cleared lane is solid Secure Green with chevrons marching toward the delivery
- **Plates:** a hexagon plate rides the world its stage DEPARTS from; the chain's last world carries the `DESTINATION` caption, never a hexagon (house law, 2026-08-27). The stage list still names a stage by its destination, on purpose
- **Bake:** only what has no edge (arms, bulge, dust) is baked, at quarter resolution; stars, systems, cordon dashes and type are drawn live and culled to the lens. 123 MB became 4 MB, and the edges got sharper
- **Scale:** the patrolled region spans about a fifth of the chart, the lens closes in on one hop, and a run shows roughly 7% of the galaxy. Vastness comes from that ratio, not from a bigger bitmap

The dossier no longer prints a cover readout or a cordon bar (removed 2026-08-30, `60ee0e9`: it said nothing a player acts on). The bands still carry the fiction of cover falling as the convoy works outward; the map says it, a number does not.

### Dial Pad

The player's only control, and the clearest expression of the gauge grammar. Every width below is a share of `bz = padGauge()` (`60-input.js`), the gauge width that is capped and shrunk with the pad itself (see Layout).

- **Backing:** Radar fill, `rgba(10,20,45,0.35)`
- **Track:** Full-circle stroke at `0.85 × bz` in the node's own color, 16% at rest and 30% while held
- **Rails:** Two 1.5px circles at `±0.42 × bz` from the track center, node color at 40%
- **Ticks:** Eight compass ticks — majors at the cardinals at 50%, minors between at 28%
- **Boot:** A dormant pad is a dark ring labeled `OFFLINE`; power sweeps around the circle on the same clock as the node reboot
- **Extended aim:** When the grip drifts off-pad, a dashed ghost wheel and spoke project to the fingertip — the larger wheel *is* the fine-aim leverage, made visible

### Mode Wheel

The home screen: the ring's whole interior cut into color-coded sectors with the brand mark in the hub. Nothing overlaps the ring.

- **Geometry:** Sectors from `0.38 R` to `0.92 R`; three sectors, LEADERBOARD at top, CONTRACTS and FREE FLOW at the bottom corners
- **Color:** Each sector carries its mode's color — Payload Gold (LEADERBOARD), Secure Green (CONTRACTS), Chrome Cyan (FREE FLOW)
- **Primary:** Whatever moves the player forward pulses; locked sectors dim to `rgba(160,200,240,0.35)`
- **Labels:** Curved along their own slice, upright on both halves, one shared size across all sectors, shrink-to-fit
- **Motion:** The wheel spins out clockwise and crossfades on screen change; back reverses it

### The Arc Node

The system's biggest unification: the player's node is not an object on the ring, it *is* a lit sector of the ring, bounded by two machined bus-bars. **Its angular span is literally the zap tolerance** (`ARCFX.span = 0.314`) — the visual and the mechanic are the same number. Seven live filaments, each with its own waveform frequency, crawl bar to bar; the energy breathes with threat and dips after a discharge; bolts leap from both bars onto the target inside the arc.

Its damage state is choreographed: when the emitter is fried (crossing a dead zone's live clamp, or a leech's beam) the arc **snaps shut** — bars slide together into a near-zero sliver with an amber ember sputtering in the seam — then regrows cold with a slight overshoot, and only reignites at full width, sputtering.

### Enemy Body (Nail Breach)

Interdictors are harpoons fired into the lane from *outside* — a machined plate seated flush on the lane wall with a graphite auger driving inward. Every one carries: a siphon beam, impact cracks, a soft grounding pool, a two-wave ripple train drawn in angle×radius wall space so it bows along the lane's hoops, a key-lit plate with bevel and vents, a type ring that telegraphs its class from spawn, and discrete drain packets flowing tip-to-plate — lane energy visibly bleeding away. That bleed is the interdiction: enough of it and the convoy drops out of transit.

The Void Packet, the node killer that floated in the bore in Null Graphite, was deleted on 2026-08-27 (`50-enemies.js`): the volley bolt detonates now, and the dead zone is the game's one avoid object.

### Named Rules

**The Aberration Exception.** A chromatic split is the one colored rim allowed on a body, and it is not an outline — it is a thin additive artifact of damage. The node killer's fringe was the first; it went with the killer. The one left is a wounded or dying leech's ghost rims (`85-enemy-art.js`): a red and a cyan 1.5px rim offset sideways, drawn only past half damage or as it dies. Anything wider or more opaque becomes the rejected cartoon outline.

**The Accumulating Phase Rule.** Effect phases only ever accumulate (`fxPh += dt * rate`). Never multiply raw time by an urgency- or state-dependent rate, and never seed an effect from a value that advances. Both mistakes cause visible phase jumps — they shipped once as a strobing "doubled lines" artifact near the ring.

**The Determinism Rule.** No visual effect may consume a draw from the seeded spawn RNG (`spawnRng()`). An extra draw shifts every spawn after it on the board and breaks replay equality. Derive effect seeds from static properties like spawn angle.

## Do's and Don'ts

### Do:

- **Do** obey the single key light (`LIGHT_A = -TAU * 0.31`) on every metal surface, so far sides fall off and only machined edges catch a speculars.
- **Do** draw light instead of painting fills — luminous bars over additive haze, with the world still visible through them.
- **Do** keep the cut-corner silhouette keyed the same way (top-left, bottom-right) at 8/12/16px.
- **Do** build every instrument from the same track-plus-rails-plus-ticks grammar.
- **Do** clamp in-bore text to the ring chord and shrink it to fit, and draw it as the frame's last pass.
- **Do** reserve Payload Gold for gains only (**The Gold Rule**).
- **Do** put new mid-run information on the object or in the sound field, never on a HUD panel (**The No-HUD Rule**).
- **Do** finish with vignette then film grain, both gated behind `lowFX`.
- **Do** animate emphasis through `ctx.scale` at steady alpha, never by animating font size.

### Don't:

- **Don't** add a colored rim outline to define a shape. This is the fastest route back to "too cartoony," which has been rejected twice. A damage artifact under **The Aberration Exception** is the sole exception — the first one, the retired node killer's fringe, was too wide and too strong at first and read exactly like the rejected outlines.
- **Don't** light a circular object uniformly all the way around.
- **Don't** use flat fills plus saturated glow arcs as a material.
- **Don't** put gold on a hazard. Amber hazard bars shipped, read as an invitation, and were recolored to Breach Red the same day.
- **Don't** use a node color (Signal Blue, Arc White) on anything that is not a node or its matching lock.
- **Don't** add drawn-line electricity to convey energy — use glow plus texture (both zigzag and harmonic-ribbon filaments were rejected).
- **Don't** add hit-stop or screen shake to routine kills. World flinch reads as bad; kill feedback is burst, rim flash, node recoil, and haptics.
- **Do** keep shake smooth: summed sines along a path the eye can follow, never a fresh random offset each frame (2026-12-05; SHAKE_PX, SHAKE_HZ, SHAKE_REDUCED in 99-boot). Score plates land on a short back-out ease (POPUP_IN, POPUP_FROM, POPUP_BACK).
- **Don't** use monospace for anything the player has to read as language.
- **Don't** introduce a melodic riser or pitch slide into the boot sequence — it reads as comical against the tactical register.
- **Don't** re-attempt the kill effect casually. Six iterations have been rejected; prototype options as screenshots or video and let the author pick.
