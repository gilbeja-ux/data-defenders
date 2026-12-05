'use strict';
// ---- briefing disc art: one keyframe per mission (docs/DISC-ART-SPEC.md) ----
// Lazy-decoded on first draw, so boot never waits on 40 images. A level with no art — or
// one whose image hasn't decoded yet — gets the GLAM SHOT of its destination instead
// (drawDiscWorld), so art can land one disc at a time and a disc without art is still a
// picture of somewhere rather than a placeholder.
//
// A BOUNDED cache, and the bound is the point. Keyframes ship at 1280x864
// (docs/DISC-ART-SPEC.md), which is 4.4MB of RGBA once decoded — the browser holds that
// for as long as the Image is reachable, whatever the 140KB file weighs. Decoding all 40
// is ~177MB, which is not a slow frame, it is a dead tab on the phones this targets.
//
// A Map because insertion order IS the LRU order: a hit re-inserts to move itself to the
// end, and eviction always takes keys().next(). Evicting nulls the handlers before
// clearing src, since clearing it can itself fire onerror and would otherwise mark a
// perfectly good entry as missing on its way out.
const DISC_LRU_MAX = 4; // the disc on screen, plus room for the Designer to page around
const DISCIMG = new Map(); // url -> entry, least-recently-used first
function discArtImg(L) {
  const src = L && L.art;
  if (!src || typeof Image === 'undefined') return null;
  const url = /^data:image\//.test(src) ? src : 'art/disc/' + src;
  let e2 = DISCIMG.get(url);
  if (e2) { DISCIMG.delete(url); DISCIMG.set(url, e2); } // touch: move to most-recent
  else {
    e2 = { img: new Image(), w: 0, h: 0, err: false };
    // READY MEANS DECODED, not loaded. A loaded image is decoded on the frame that first
    // draws it, on the main thread: the enlistment's first disc paid that for its
    // 1280x760 keyframe as a dropped frame (2026-10-10). decode() does it off the frame;
    // a browser without it, or a decode that fails, falls back to the old answer.
    const ready = () => { e2.w = e2.img.naturalWidth || 1; e2.h = e2.img.naturalHeight || 1; };
    e2.img.onload = () => {
      if (typeof e2.img.decode === 'function') e2.img.decode().then(ready, ready);
      else ready();
    };
    e2.img.onerror = () => { e2.err = true; }; // not on disk — the glam shot stands,
    e2.img.src = url;                          // and the Designer reports the miss
    DISCIMG.set(url, e2);
    while (DISCIMG.size > DISC_LRU_MAX) {
      const k = DISCIMG.keys().next().value, ov = DISCIMG.get(k);
      DISCIMG.delete(k);
      if (ov && ov.img) { ov.img.onload = ov.img.onerror = null; ov.img.src = ''; }
    }
  }
  return e2.w ? e2 : null;
}
// ---- the contract disc's strip: the CLIENT, not the route ----
// A campaign's `art` replaces the star-chart crop in the carousel disc's top strip — the
// people who hired you, at 3:1. It is deliberately NOT map.image: that field also drives
// the full map screen, where route pins are drawn over it, and pins on a picture of a
// freight yard are nonsense. So a package can carry both, meaning different things.
//
// One entry per campaign and at most five packages, so this is bounded by construction and
// needs no LRU — unlike the forty mission keyframes above. (Its load no longer drops
// menuCache, 2026-10-10: every surface that shows this art — the carousel strip, the home
// wheel's side key — draws it live, and paintMenuStatic never reads it, so the rebuild
// repainted an identical sheet.)
const CAMPART = {}; // decoded per campaign id
function campArtImg(pk) {
  if (!pk || !pk.art || typeof Image === 'undefined') return null;
  let e2 = CAMPART[pk.id];
  if (!e2) {
    e2 = CAMPART[pk.id] = { img: new Image(), w: 0, h: 0 };
    const ready = () => { e2.w = e2.img.naturalWidth || 1; e2.h = e2.img.naturalHeight || 1; };
    e2.img.onload = () => { // ready means decoded, as discArtImg above
      if (typeof e2.img.decode === 'function') e2.img.decode().then(ready, ready);
      else ready();
    };
    e2.img.src = /^data:image\//.test(pk.art) ? pk.art : 'art/camp/' + pk.art;
  }
  return e2.w ? e2 : null; // null until decoded — the chart crop stands in
}
// The CLAIM TO FAME key's backdrop (H-15): one baked shot of a live run, shipped as an
// asset because the menu must not pay for a second simulated scene every frame. One
// file, loaded once — and missing is a legal state (the arc key draws its own deep
// space until the shot decodes, or forever on a build that never shipped one).
const CLAIMART = { img: null, w: 0, h: 0 };
function claimArtImg() {
  if (typeof Image === 'undefined') return null;
  if (!CLAIMART.img) {
    CLAIMART.img = new Image();
    CLAIMART.img.onload = () => { CLAIMART.w = CLAIMART.img.naturalWidth || 1; CLAIMART.h = CLAIMART.img.naturalHeight || 1; };
    CLAIMART.img.src = 'art/menu/claim-fame.webp';
  }
  return CLAIMART.w ? CLAIMART : null;
}
// ---- image maps: a package may bring its OWN world (map.image + mapPos pins) ----
const MAPIMG = {}; // decoded per campaign id
function campMapImg(pk) {
  if (!pk || !pk.map || !pk.map.image || typeof Image === 'undefined') return null;
  let e2 = MAPIMG[pk.id];
  if (!e2) {
    e2 = MAPIMG[pk.id] = { img: new Image(), w: 0, h: 0 };
    e2.img.onload = () => { e2.w = e2.img.naturalWidth || 1; e2.h = e2.img.naturalHeight || 1; }; // drawn live — no menuCache drop (2026-10-10, see CAMPART)
    // a bundled name needs its folder — fed to src raw it would resolve at the site root.
    // Bounded by construction at one per campaign, so no LRU: five strips, not forty.
    e2.img.src = /^data:image\//.test(pk.map.image) ? pk.map.image : 'art/map/' + pk.map.image;
  }
  return e2.w ? e2 : null; // null until decoded — callers fall back to the city
}
function imgPin(i) { // a level's pin in image-world pixels (graceful when unset)
  const im = MAPIMG[CAMP.id];
  const n = LEVELS.length, li = Math.min(i, n - 1);
  const l = LEVELS[li];
  const p2 = l && l.mapPos ? l.mapPos : { x: 0.15 + 0.7 * (li / Math.max(1, n - 1)), y: 0.5 };
  return { x: p2.x * im.w, y: p2.y * im.h };
}
function imgSegs() { // runs arrive AT each relay from the previous pin — seg k is level k's own leg
  const segs = [];
  for (let k = 0; k < LEVELS.length; k++) {
    const b = imgPin(k);
    // the first relay has no charted approach on an image map: a degenerate
    // stub, which the departure-ring pass skips (same guard as before)
    segs.push(k > 0 ? [imgPin(k - 1), b] : [{ x: b.x - 1, y: b.y - 1 }, b]);
  }
  return segs;
}
function mapHex(x, y, r) {
  ctx.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = k / 6 * TAU - Math.PI / 2;
    k ? ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
}
function drawMenuMap() {
  const { ccx, ccy } = menuGeom();
  const R = mapR();
  const IM = campMapImg(CAMP); // image-mode: the package brought its own world
  if (!IM && !cityBase) buildCity();
  const WW = IM ? IM.w : CITY_W, WH = IM ? IM.h : CITY_H;
  const SEGS = IM ? imgSegs() : citySegs();
  const RPT = i => IM ? imgPin(i) : relayW(i);
  const frontier = Math.min(PROG.unlocked - 1, LEVELS.length - 1);
  // camera: frame the ENTIRE selected run — center on its bounding box and
  // zoom out until it fits inside the lens
  // THE APPROACH. The camera no longer frames the whole run — it closes on the
  // DESTINATION, because that is the thing being chosen and it is now the size of
  // any other world on the chart rather than a marker standing in for one.
  //
  // Zoom is set so the destination's own system fills a good part of the lens,
  // which is what makes a planet on an orbit legible at all.
  const seg = SEGS[mapSel];
  const dsel = IM ? null : relayDest(mapSel);
  // RIDE THE LANE. Framing the whole run would push the zoom back out until the
  // destinations were specks again — the exact problem we just fixed — so instead
  // the camera flies the lane at close range, end to end and back, dwelling a
  // moment at each destination. You see where the convoy forms up, the corridor
  // it takes, and where it delivers, without giving up the scale that makes a
  // planet on an orbit legible.
  if (mapRideSel !== mapSel) { mapRideSel = mapSel; mapRideT = 0; }
  mapRideT += (frameDt || 0.016) * 0.17;            // ~6s each way
  const ping = mapRideT % 2, raw = ping < 1 ? ping : 2 - ping;
  const held = clamp((raw - 0.14) / 0.72, 0, 1);    // dwell at both ends
  const ride = held * held * (3 - 2 * held);        // ease in and out of the run
  mapRideK = ride;                                 // the relay list reads this to scroll its name
  const focus = IM ? seg[seg.length - 1] : polyAt(seg, ride);
  // zoom so the destination's own system fills a good part of the lens
  let sysR = 40;
  if (dsel) for (const pl of dsel.sys.planets) sysR = Math.max(sysR, pl.o * 1.35);
  const zt = clamp((R - 40) / sysR, 0.34, 6);
  const tx2 = clamp(focus.x, 0, WW);
  const ty2 = clamp(focus.y, 0, WH);
  if (mapCamSnap) { mapCamX = tx2; mapCamY = ty2; mapZoom = zt; mapCamSnap = false; }
  // Time-based easing, ~1000ms to settle, so the approach reads the same on any
  // refresh rate. The old per-frame 0.08 lerp was both faster and frame-rate
  // dependent — it arrived in about a third of a second on a 60Hz screen and
  // twice as fast on a 120Hz one.
  {
    // ~1000ms to settle on a NEW selection; once riding, the target moves with
    // the camera so this reads as a smooth tracking shot rather than a lag
    const k = 1 - Math.pow(0.02, Math.min(0.05, frameDt || 0.016) / 1.0);
    mapCamX += (tx2 - mapCamX) * k;
    mapCamY += (ty2 - mapCamY) * k;
    mapZoom += (zt - mapZoom) * k;
  }
  const wx = p2 => ccx + (p2.x - mapCamX) * mapZoom; // world -> screen (zoomed)
  const wy = p2 => ccy + (p2.y - mapCamY) * mapZoom;

  // ---- inside the lens ----
  // the map CIRCLES into view while the wheel circles out (and reverses):
  // forward arrives rotating clockwise; back departs counterclockwise
  let mapRot = 0, mapAl = 1, discRimAl = 0;
  if (menuFx && menuFx.kind === 'panelsIn') {
    const q = clamp(menuFx.t / 0.42, 0, 1);
    mapRot = -(menuFx.dir || 1) * 0.9 * Math.pow(1 - q, 2);
    mapAl = q;
    if (menuFx.fromDisc) { mapRot = 0; discRimAl = 1 - q; } // disc-born: pure crossfade, no spin
  } else if (menuFx && menuFx.kind === 'panelsOut') {
    const q = clamp(menuFx.t / menuFx.dur, 0, 1);
    mapAl = 1 - q;
    // heading back to the carousel: pure zoom-out crossfade (no spin) so it
    // mirrors the disc-born zoom-in; only the home-bound exit still spins
    if (CAMPAIGNS.length > 1) { mapRot = 0; discRimAl = q; } // disc rim rises to meet the shrink-out
    else mapRot = (menuFx.dir || -1) * 0.9 * q * q;
  }
  ctx.save();
  ctx.beginPath(); ctx.arc(ccx, ccy, Math.max(0, R - 5), 0, TAU); ctx.clip(); // R - 5 < 0 on a tiny screen made arc() throw (2026-10-10)
  if (mapRot !== 0 || mapAl < 1) {
    ctx.translate(ccx, ccy); ctx.rotate(mapRot); ctx.translate(-ccx, -ccy);
    ctx.globalAlpha = mapAl;
  }
  // LAYER 1: the world sheet — a package image, or the procedural city
  {
    const bx0 = ccx - mapCamX * mapZoom, by0 = ccy - mapCamY * mapZoom;
    const bw0 = WW * mapZoom, bh0 = WH * mapZoom;
    if (IM) {
      ctx.fillStyle = '#04070f';
      ctx.fillRect(ccx - R, ccy - R, R * 2, R * 2);
      ctx.drawImage(IM.img, bx0, by0, bw0, bh0);
      // readability veil — the route and relays stay the loudest layer
      ctx.fillStyle = 'rgba(4,10,22,0.28)';
      ctx.fillRect(ccx - R, ccy - R, R * 2, R * 2);
    } else {
      ctx.fillStyle = '#02060f'; // the sheet is bigger than the lens can ever reach
      ctx.fillRect(ccx - R, ccy - R, R * 2, R * 2);
      ctx.drawImage(cityBase, bx0, by0, bw0, bh0);
    }
  }
  // LAYER 2: each level's cable run, leading AWAY from its relay —
  // secured lines flow green with live data, unsecured wait as dashed blue.
  // The runs are BURIED: they draw under the towers and ghost up through them.
  // The one you are looking at is then repeated over the skyline (LAYER 4), so
  // a dense downtown can never swallow the line you are about to defend.
  ctx.lineCap = 'round';
  // the chevron train, shared by secured and available lanes: same motion, the
  // colour is the only thing that says which. Traffic is traffic.
  const chevrons = (pts2, col, ar) => {
    let Ltot = 0;
    for (let i = 1; i < pts2.length; i++) Ltot += Math.hypot(pts2[i].x - pts2[i - 1].x, pts2[i].y - pts2[i - 1].y);
    if (Ltot < 1) return;
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.5;
    const step = 38, ph2 = (time * 30) % step;
    for (let d = ph2 + 6; d < Ltot - 4; d += step) {
      const p0 = polyAt(pts2, d / Ltot), p1 = polyAt(pts2, Math.min(1, (d + 4) / Ltot));
      const ang = Math.atan2(wy(p1) - wy(p0), wx(p1) - wx(p0)); // screen-space heading
      const cxs = wx(p0), cys = wy(p0);
      ctx.beginPath();
      ctx.moveTo(cxs - Math.cos(ang - 0.55) * ar, cys - Math.sin(ang - 0.55) * ar);
      ctx.lineTo(cxs, cys);
      ctx.lineTo(cxs - Math.cos(ang + 0.55) * ar, cys - Math.sin(ang + 0.55) * ar);
      ctx.stroke();
    }
  };
  // ---- the marker sizes, shared by the lanes and the relay markers below ----
  const nr = Math.min(W, H) * 0.03;
  const MAP_NUM_MIN = 9;   // the smallest plate number and caption, px
  const dR = Math.max(3.5, nr * 0.30);   // the destination reticle radius
  // THE HIGHLIGHT CIRCLE — big enough that the body it rings stays readable
  // inside it. At 1.7×dR it sat right on the planet's limb and the selection
  // read as a lid on the thing being selected.
  const selR = dR * 2.7;
  // A lane STOPS where a highlight circle would begin — at BOTH ends, the far
  // end wearing a phantom circle of the same size — so no line ever touches a
  // destination body. Trimmed in world units off the live zoom, and the
  // chevron trains ride the trimmed line, so no traffic drives over a planet.
  const trimPoly = (pts2, dw) => {
    let tot = 0;
    for (let i = 1; i < pts2.length; i++) tot += Math.hypot(pts2[i].x - pts2[i - 1].x, pts2[i].y - pts2[i - 1].y);
    if (tot <= dw * 2.2) return null;    // the whole leg is inside the circles
    const t0 = dw / tot, t1 = 1 - dw / tot;
    const out = [polyAt(pts2, t0)];
    let acc = 0;
    for (let i = 1; i < pts2.length - 1; i++) {
      acc += Math.hypot(pts2[i].x - pts2[i - 1].x, pts2[i].y - pts2[i - 1].y);
      const q = acc / tot;
      if (q > t0 && q < t1) out.push(pts2[i]);
    }
    out.push(polyAt(pts2, t1));
    return out;
  };
  // ONE LANE ON THE CHART. Every run used to draw — green ghosts for the
  // secured legs, dashed cyan for the available, near-nothing for the locked —
  // and the web of lines read as clutter over the systems. Only the leg in
  // FOCUS draws now: the chart shows the route you are choosing, and the
  // numbered plates carry "where else there is". drawRun keeps its k so both
  // call sites (the buried pass and the over-the-skyline pass) stay one code.
  const drawRun = k => {
    const done = PROG.stars[k] > 0;
    const pts2 = trimPoly(SEGS[k], (selR + 3) / mapZoom);
    if (!pts2) return;                   // zoomed out past the leg itself
    const trace = () => {
      ctx.beginPath();
      pts2.forEach((p2, pi) => pi ? ctx.lineTo(wx(p2), wy(p2)) : ctx.moveTo(wx(p2), wy(p2)));
      ctx.stroke();
    };
    // the run glows under everything above it
    ctx.strokeStyle = done ? 'rgba(150,255,140,0.26)' : 'rgba(140,210,255,0.26)';
    ctx.lineWidth = 10; ctx.setLineDash([]);
    trace();
    if (done) { // secured: solid green, chevrons marching toward the delivery
      ctx.strokeStyle = 'rgba(126,226,98,0.85)'; ctx.lineWidth = 3;
      trace();
      chevrons(pts2, 'rgba(215,255,185,0.9)', 4.5);
    } else { // unsecured: dashed blue, breathing
      const br = 0.5 + 0.5 * Math.sin(time * 2.2); // slow breath
      ctx.strokeStyle = `rgba(120,195,255,${(0.14 + br * 0.2).toFixed(2)})`;
      ctx.lineWidth = 9 + br * 4; // soft halo swells and fades under the dashes
      trace();
      ctx.strokeStyle = `rgba(150,215,255,${(0.6 + br * 0.4).toFixed(2)})`;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 7]); ctx.lineDashOffset = 0;
      trace();
      ctx.setLineDash([]);
      // the same marching chevrons the secured lanes get, in cyan
      chevrons(pts2, 'rgba(198,240,255,0.9)', 4.5);
    }
  };
  drawRun(mapSel);
  // LAYER 3: the blueprint wireframe above — transparent, so the buried
  // cables stay readable through the whole city (procedural world only)
  if (!IM) {
    const bx0 = ccx - mapCamX * mapZoom, by0 = ccy - mapCamY * mapZoom;
    const bw0 = CITY_W * mapZoom, bh0 = CITY_H * mapZoom;
    drawGalaxyOverlay({ ox: ccx - mapCamX * mapZoom, oy: ccy - mapCamY * mapZoom, z: mapZoom }, ccx, ccy, R);
    drawSystemsLive(wx, wy, mapZoom, ccx, ccy, R);
    // LAYER 4: the selected run again, over the skyline — the line in focus
    drawRun(mapSel);
  }
  // A PLATE MARKS WHERE ITS LEVEL DEPARTS (Gil, 2026-08-27, picking the rule
  // himself after the chart read as off-by-one twice).
  //
  //   plate 01  ->  the core, where level 01's convoy forms up
  //   plate 02  ->  DRAOS MINOR I, which level 01 delivered to and level 02 leaves
  //   ...
  //   plate 08  ->  VEGA DEEP, the boss run's departure
  //   the last world  ->  the contract's DELIVERY. It ends a lane, it never starts
  //                       one, so it carries no number.
  //
  // The chart therefore reads as a numbered chain of hops: pick 01 and you see 01
  // under the camera immediately, and the lane runs from 01 to 02. The old rule
  // plated the DESTINATION, which is what the level list still names it by — Gil's
  // ruling is that the map's job is "which lane is this", and the list's job is
  // "where does it go". Those two are allowed to differ.
  //
  // The departure ring and the DEPART caption are both GONE from here: the near end
  // now wears the level's own plate and its own selection circle, so this block
  // marks the FAR end — where the chosen lane delivers.
  {
    const sg = SEGS[mapSel], dep = sg[0], fin = sg[sg.length - 1];
    if (Math.hypot(fin.x - dep.x, fin.y - dep.y) > 4) {
      ctx.strokeStyle = 'rgba(240,252,255,0.9)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(wx(fin), wy(fin), selR, 0, TAU); ctx.stroke();
    }
  }
  // (The terminus marker is GONE. It drew a bordered box — green once delivered
  // — at relayW(LEVELS.length), which for every campaign but the last IS the next
  // campaign's first system. So a green CITY_TERMS badge sat directly on top of a
  // star. The run already ends at its final destination, and that destination has
  // its own marker and its own name.)
  // relay markers: the DESTINATION itself, with its numbered plate riding above
  // it. The plate keeps its original panel background — a number burned over a
  // lit world was hard to read AND hid the thing it was labelling — so the body
  // sits clear below and a short leader points down at it. (nr / dR / selR are
  // hoisted above drawRun — the lanes trim against the same circle.)
  // WHERE LEVEL i's PLATE RIDES: the world it DEPARTS from. `SEGS[i]` is level i's
  // own leg and `[0]` is its near end, which is the previous level's delivered
  // world — or, for level 01, the core the convoy forms up at. Reading it off the
  // leg rather than off `relayDestPos(i - 1)` is what makes level 01 work at all:
  // the core is not a relay and has no index to look up.
  const levelPin = i => SEGS[i][0];
  // An image-map package has no charted origin, so its first leg is a degenerate
  // stub and level 01's plate would land on top of relay 01's. Skip it there; a
  // package that wants the plate should author an origin pin.
  const pinReal = i => { const sg = SEGS[i];
    return Math.hypot(sg[sg.length - 1].x - sg[0].x, sg[sg.length - 1].y - sg[0].y) > 4; };
  for (let i = 0; i < LEVELS.length; i++) {
    if (!pinReal(i)) continue;
    // Cull on the PLATE's own world — the system centre can sit well outside the
    // lens while the planet it holds is dead centre of it.
    { const dp0 = levelPin(i);
      if (Math.hypot(wx(dp0) - ccx, wy(dp0) - ccy) > R + nr * 8) continue; }
    const locked = i + 1 > PROG.unlocked;
    const cleared = PROG.stars[i] > 0;
    const isFrontier = i === frontier && !cleared;
    const isBoss = !!LEVELS[i].boss;
    // 40% smaller than the first cut: at full size the bodies crowded each other
    // and left no room for the systems and lanes around them
    // ---- the body under the plate ----
    // It is NOT drawn here. The body is a planet on an orbit (or the star) inside
    // the system that drawSystemsLive already paints, at the same scale as every
    // other world on the chart — a world is a place in a system, not a
    // system-sized object sitting where a system should be. All this pass adds is
    // a plate saying WHICH lane leaves from it, and the camera closes in far
    // enough to read it.
    const dp = levelPin(i);
    const mx2 = wx(dp), my2 = wy(dp);
    // (the reticle is GONE — four broken arcs hugging every body read as a
    // target lock on the whole chart. The circle, the plate and its leader
    // carry the marking now, and the body stands unadorned.)
    if (isFrontier || i === mapSel) {
      // at selR — held clear of the body, the lane ends where this begins
      ctx.strokeStyle = i === mapSel ? 'rgba(240,252,255,0.9)'
        : `rgba(255,210,74,${(0.7 + Math.sin(time * 4) * 0.3).toFixed(2)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(mx2, my2, selR, 0, TAU); ctx.stroke();
    }
    // ---- the numbered plate, riding above ----
    // ...above the HIGHLIGHT CIRCLE, whether this relay wears one or not, so
    // every plate sits at the same height and none of them lids its circle.
    // THE SELECTED PLATE OWNS THE COLUMN: everything else dims to less than
    // half, so the eye finds the level being chosen without reading a number.
    const selP = i === mapSel;
    // A FLOOR, NOT A CAP (Gil, 2026-10-10): on a phone the plate came out 8px across and
    // its number 5px, too small to read. The plate grows to hold a MAP_NUM_MIN number.
    const r = Math.max(nr * 0.72, MAP_NUM_MIN / 0.6);
    const py3 = my2 - selR - r - 6;
    ctx.save();
    ctx.globalAlpha = selP ? 1 : 0.42;
    mapHex(mx2, py3, r);
    ctx.fillStyle = locked ? 'rgba(10,18,34,0.85)' : cleared ? 'rgba(16,50,72,0.92)' : 'rgba(12,30,55,0.92)';
    ctx.fill();
    if (isFrontier) ctx.strokeStyle = `rgba(255,210,74,${(0.7 + Math.sin(time * 4) * 0.3).toFixed(2)})`;
    else if (selP) ctx.strokeStyle = 'rgba(240,252,255,0.95)'; // the circle's own white
    else ctx.strokeStyle = locked ? 'rgba(120,180,255,0.25)' : isBoss ? 'rgba(212,101,255,0.85)' : 'rgba(111,227,255,0.85)';
    ctx.lineWidth = isFrontier || selP ? 2 : 1.5;
    mapHex(mx2, py3, r); ctx.stroke();
    // the update mark: a dashed ring outside the plate, the number untouched (Gil, 2026-10-01)
    if (!locked && lbStaleBoard(CAMP.id, i)) {
      ctx.save(); ctx.strokeStyle = UPDATE_MARK_COL; ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]);
      mapHex(mx2, py3, r + 4); ctx.stroke(); ctx.restore();
    }
    ctx.strokeStyle = locked ? 'rgba(120,180,255,0.20)' : 'rgba(111,227,255,0.45)';
    ctx.lineWidth = 1;
    // the leader stops at the circle's rim — real or phantom, nothing crosses it
    ctx.beginPath(); ctx.moveTo(mx2, py3 + r); ctx.lineTo(mx2, my2 - selR * 1.02); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = locked ? 'rgba(200,225,255,0.35)' : '#f2faff';
    // ZERO-PADDED, LIKE EVERY OTHER SURFACE (Gil, 2026-08-27). The plates read
    // 1..8 while the relay list beside them, the level panel, the HUD, the board
    // and the Archive all read 01..08 — one screen speaking two dialects about
    // the same eight lanes. `lvNum` is the ONE renderer for a level number and
    // this was the one call site that skipped it. There is no level 0, and the
    // padding is what makes 01 read as a name rather than a count.
    const num = lvNum(curLevelNo(i));
    ctx.font = '800 ' + Math.max(MAP_NUM_MIN, Math.round(r * (num.length > 1 ? 0.6 : 0.75))) + 'px Audiowide, system-ui';
    ctx.fillText(locked ? '·' : num, mx2, py3 + 1);
    ctx.textBaseline = 'alphabetic';
    // the shield rating crowns the plate — it used to sit under the body, where
    // it crowded the world and the lane both
    if (cleared) for (let k = 0; k < 3; k++) star5(mx2 - 14 + k * 14, py3 - r - 9, 5.5, k < PROG.stars[i]);
    ctx.restore(); // the selected-plate spotlight ends with the plate column
    ctx.textAlign = 'left';
    // the hit box spans shields, plate AND body, so any of them can be tapped.
    // A SEALED relay is not a destination you can look at — selection stops at
    // the frontier.
    menuButtons.push({ x: mx2 - 22, y: py3 - r - 18, w: 44, h: (my2 + dR + 12) - (py3 - r - 18), node: i, locked });
  }
  // ---- THE CONTRACT'S DELIVERY ----
  // The chain's last world ENDS a lane and never starts one, so no plate rides it.
  // Left bare it would be the mirror of the bug this rule fixed — one unmarked
  // world standing among eight plated ones — so it is named for what it is. A
  // caption, never a hexagon: a hexagon here would read as a ninth stage.
  {
    const last = LEVELS.length - 1;
    const fin = SEGS[last][SEGS[last].length - 1];
    const fx = wx(fin), fy = wy(fin);
    if (Math.hypot(fx - ccx, fy - ccy) <= R + nr * 8) {
      ctx.save();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = PROG.stars[last] > 0 ? 'rgba(150,235,130,0.85)' : 'rgba(190,225,255,0.62)';
      const dpx = Math.max(MAP_NUM_MIN, Math.round(nr * 0.38));
      ctx.font = '700 ' + dpx + 'px Audiowide, system-ui';
      ctx.fillText('DESTINATION', fx, fy + selR + Math.max(nr * 0.42, dpx * 0.7));
      ctx.restore();
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }
  }
  // lens optics: an inner vignette. The rotating radar needle is GONE — it swept
  // a bright wedge across everything twice a minute and there is nothing on this
  // chart it was reporting.
  const vg = ctx.createRadialGradient(ccx, ccy, R * 0.55, ccx, ccy, R);
  vg.addColorStop(0, 'rgba(2,6,14,0)');
  vg.addColorStop(1, 'rgba(2,6,14,0.55)');
  ctx.fillStyle = vg;
  ctx.beginPath(); ctx.arc(ccx, ccy, R, 0, TAU); ctx.fill();
  ctx.restore();
  // lens rim
  ctx.strokeStyle = 'rgba(111,227,255,0.35)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(ccx, ccy, Math.max(0, R - 5), 0, TAU); ctx.stroke(); // clamped like the clip above
  if (discRimAl > 0) { // the campaign disc's rim, mid-crossfade with the lens
    ctx.save();
    ctx.globalAlpha = discRimAl;
    ctx.strokeStyle = 'rgba(140,230,255,0.95)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(ccx, ccy, R, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(60,110,180,0.35)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(ccx, ccy, R * 1.05, 0, TAU); ctx.stroke();
    ctx.restore();
  }

  drawMapList(ccx, ccy, R, frontier);
  ctx.save();
  ctx.translate(menuCardOff(), 0); // the dossier flows in from the right
  drawMapCard(mapSel, frontier, ccx, ccy, R);
  ctx.restore();

  // RESET CAMPAIGN — a lone dim ↺ key beside the last relay row. PRESS AND
  // HOLD (touch, or the pad's SELECT) to fill the ring; completing the fill
  // opens the confirm modal. The ring reacting the instant you press teaches
  // the hold by itself — and a stray tap does nothing at all.
  if (mapLastRowH) {
    const rby = mapLastRowY, rbh = mapLastRowH;
    const dyC = (rby + rbh / 2) - ccy;
    const lensR = ccx + Math.sqrt(Math.max(0, (R + 14) * (R + 14) - dyC * dyC)); // rim x at this row
    const ir = Math.max(10, Math.round(rbh * 0.42));
    const icx = lensR + 10 + ir, icy = rby + rbh / 2;
    const hq = clamp(Math.max(resetHold ? resetHold.t : 0, padSelHold) / RESET_HOLD, 0, 1);
    ctx.strokeStyle = `rgba(220,140,140,${(0.28 + hq * 0.5).toFixed(2)})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(icx, icy, ir, 0, TAU); ctx.stroke();
    if (hq > 0) { // the commitment ring fills from 12 o'clock — release aborts
      ctx.strokeStyle = 'rgba(255,110,110,0.9)';
      ctx.lineWidth = 2.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(icx, icy, ir + 3.5, -Math.PI / 2, -Math.PI / 2 + hq * TAU); ctx.stroke();
    }
    ctx.fillStyle = `rgba(230,160,160,${(0.5 + hq * 0.5).toFixed(2)})`;
    ctx.font = '600 ' + Math.round(ir * 1.25) + 'px system-ui';
    // ↺ isn't centered inside its em-box, so 'middle'/'center' leaves it high
    // and left. Center the actual GLYPH INK via its bounding box (adapts to
    // whatever font renders per platform); fall back to box-centering headless.
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    const gm = ctx.measureText('↺');
    const aL = gm.actualBoundingBoxLeft, aR = gm.actualBoundingBoxRight;
    const aA = gm.actualBoundingBoxAscent, aD = gm.actualBoundingBoxDescent;
    if ([aL, aR, aA, aD].every(v => typeof v === 'number')) {
      ctx.fillText('↺', icx - (aR - aL) / 2, icy + (aA - aD) / 2);
    } else {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('↺', icx, icy);
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }
    resetIconRect = { x: icx - ir - 10, y: icy - ir - 10, w: (ir + 10) * 2, h: (ir + 10) * 2 };
    if (gpSeen) drawPadHint(icx, icy + ir + 16, 'SEL');
  } else resetIconRect = null;

  // hidden tester gesture: hold the FINAL relay for HOLD_BOSS seconds to open
  // the passcode disc for the CORE duel — a charging ring gives quiet feedback
  if (menuHold) {
    const p = clamp(menuHold.t / HOLD_BOSS, 0, 1);
    ctx.save();
    ctx.strokeStyle = 'rgba(212,101,255,0.9)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(menuHold.x, menuHold.y, 26, -Math.PI / 2, -Math.PI / 2 + p * TAU);
    ctx.stroke();
    ctx.restore();
  }
}
// left column: the relay list — the selector that drives the lens
function drawMapList(ccx, ccy, R, frontier) {
  ctx.textAlign = 'left';
  const lx2 = 10 + SAFE.l * 0.6;
  const rows = LEVELS.length;
  const topY = 68 + SAFE.t, botY = H - 16; // list starts under brand + title + rule
  const gap2 = 6;
  const rh = clamp((botY - topY - (rows - 1) * gap2) / rows, 20, 34); // ALL rows fit — no scroll
  let ly2 = topY + Math.max(0, (botY - topY - (rows * (rh + gap2) - gap2)) / 2);
  // ONE width for every key; right edges land on the lens circle, so the
  // column stacks as an arc of identical keys hugging the rim
  const lw2 = Math.max(140, (ccx - (R + 14)) - lx2 - 8);
  for (let i = 0; i < rows; i++) {
    const dyC = (ly2 + rh / 2) - ccy;
    const lensL = Math.abs(dyC) < R + 14 ? ccx - Math.sqrt(Math.max(0, (R + 14) * (R + 14) - dyC * dyC)) : ccx - R * 0.2;
    const rx = lensL - 8 - lw2; // right-aligned to the rim
    const locked = i + 1 > PROG.unlocked;
    const sel = i === mapSel;
    ctx.save();
    ctx.translate(menuRowOff(i, rows), 0); // staggered fly-in from the left
    techRect(rx, ly2, lw2, rh, 6);
    ctx.fillStyle = sel ? 'rgba(30,120,190,0.4)' : locked ? 'rgba(90,160,255,0.04)' : 'rgba(10,36,64,0.5)';
    ctx.fill();
    ctx.strokeStyle = sel ? 'rgba(150,238,255,0.95)'
      : i === frontier && !locked ? 'rgba(255,210,74,0.6)'
      : locked ? 'rgba(120,180,255,0.15)' : 'rgba(95,200,255,0.4)';
    ctx.lineWidth = sel ? 1.5 : 1;
    techRect(rx, ly2, lw2, rh, 6); ctx.stroke();
    // title only — the dossier owns stars and stats
    ctx.fillStyle = locked ? 'rgba(220,240,255,0.3)' : '#f2faff';
    const nm = lvNum(curLevelNo(i)) + '  ' + levelTitle(i);
    // Driven by the camera's position along the lane, not by a clock of its own.
    // The dwell at each destination comes free: the ride already holds there.
    // the update mark's dot sits where a sealed row's padlock does, and the title
    // yields the same room to it (Gil, 2026-10-01)
    const stale = !locked && lbStaleBoard(CAMP.id, i);
    const padR = locked ? 34 : stale ? 28 : 18;
    ctx.font = '700 11px Audiowide, system-ui';
    ctx.textBaseline = 'middle';
    drawMarquee('relay' + i, nm, rx + 10, ly2 + rh / 2 + 1, lw2 - padR - 4, sel ? mapRideK : null);
    ctx.textBaseline = 'alphabetic';
    if (locked) padlock(rx + lw2 - 14, ly2 + rh / 2, 5);
    else if (stale) { ctx.fillStyle = UPDATE_MARK_COL; ctx.beginPath(); ctx.arc(rx + lw2 - 11, ly2 + rh / 2, 3, 0, TAU); ctx.fill(); }
    ctx.restore();
    menuButtons.push({ x: rx, y: ly2, w: lw2, h: rh, node: i, locked });
    if (i === rows - 1) { mapLastRowY = ly2; mapLastRowH = rh; } // the reset key aligns to this
    ly2 += rh + gap2;
  }
}
function drawMapCard(li, frontier, ccx, ccy, R) {
  ctx.textAlign = 'left';
  const L2 = LEVELS[li];
  const locked = li + 1 > PROG.unlocked;
  const px2 = ccx + R + 12;
  const pw = Math.max(120, W - SAFE.r - 14 - px2);
  const ph = Math.min(H - 100, 236);
  const py2 = ccy - ph / 2;
  techRect(px2, py2, pw, ph, 10);
  ctx.fillStyle = 'rgba(5,14,30,0.82)'; ctx.fill();
  ctx.strokeStyle = locked ? 'rgba(120,180,255,0.25)' : 'rgba(111,227,255,0.45)'; ctx.lineWidth = 1.5;
  techRect(px2, py2, pw, ph, 10); ctx.stroke();
  ctx.fillStyle = locked ? 'rgba(220,240,255,0.5)' : 'rgba(140,200,255,0.6)';
  ctx.font = '700 9px Audiowide, system-ui';
  ctx.fillText('STAGE ' + lvNum(curLevelNo(li)), px2 + 14, py2 + 20);
  // THE UPDATE MARK (Gil, 2026-10-01): one tag on the STAGE row, right-aligned, in
  // the failed-post orange. DEPLOY stays live — the stage still plays; only the
  // score post is lost, and the tag says exactly that. The row is shared with the
  // STAGE label, so the tag shrinks until both fit (a 16:9 phone gives this card
  // 200px) rather than overprinting it.
  if (!locked && lbStaleBoard(CAMP.id, li)) {
    const room = pw - 28 - ctx.measureText('STAGE ' + lvNum(curLevelNo(li))).width - 10;
    let px = 9; ctx.font = '700 ' + px + 'px Audiowide, system-ui';
    while (px > 6 && ctx.measureText(UPDATE_MARK_TXT).width > room) { px--; ctx.font = '700 ' + px + 'px Audiowide, system-ui'; }
    ctx.save(); ctx.textAlign = 'right'; ctx.fillStyle = UPDATE_MARK_COL;
    ctx.fillText(UPDATE_MARK_TXT, px2 + pw - 14, py2 + 20);
    ctx.restore(); ctx.textAlign = 'left';
  }
  if (locked) {
    ctx.fillStyle = 'rgba(220,240,255,0.55)'; ctx.font = '700 12px Audiowide, system-ui';
    ctx.fillText('SEALED', px2 + 14, py2 + 44);
    ctx.fillStyle = 'rgba(160,200,240,0.45)'; ctx.font = '500 9px Audiowide, system-ui';
    ctx.fillText('secure the previous', px2 + 14, py2 + 64);
    ctx.fillText('relay to unseal', px2 + 14, py2 + 78);
    padlock(px2 + pw / 2, py2 + ph - 40, 9);
    return;
  }
  // The dossier names the same route the list does, so it overruns the same way —
  // and it rides the same lens position, so card and row read as one label.
  ctx.fillStyle = '#f2faff'; ctx.font = '700 12px Audiowide, system-ui';
  drawMarquee('card', levelTitle(li), px2 + 14, py2 + 40, pw - 28, mapRideK);
  for (let k = 0; k < 3; k++) star5(px2 + 22 + k * 20, py2 + 56, 7, k < PROG.stars[li]);
  // fixed rows top-down, deploy pinned to the bottom — nothing overlaps
  ctx.fillStyle = 'rgba(160,215,255,0.8)'; ctx.font = '600 9px Audiowide, system-ui';
  ctx.fillText((L2.boss ? 'LEECH DUEL · ' : '') + 'RUN ' + L2.duration + 's · TRAFFIC ' + Math.round(L2.speed * 100), px2 + 14, py2 + 78);
  if ((PROG.bests[li] || 0) > 0) {
    ctx.fillStyle = 'rgba(255,210,74,0.85)';
    ctx.fillText('BEST ' + PROG.bests[li].toLocaleString(), px2 + 14, py2 + 92);
  }
  // no 'boss' entry: the glyph set has no boss art (it fell through to the red
  // normal tap, reading as a duplicate) and the stats line already says LEECH DUEL
  const kinds = ['normal'];
  if (L2.heavies) kinds.push('heavy');
  if (L2.lines) kinds.push('line');
  if (L2.colors) kinds.push('lock');
  if (L2.walls) kinds.push('wall');
  // no cordon row: the cover readout said nothing a player acts on, and the bar
  // it drew was the only thing between BEST and the traffic legend
  const dw = pw - 24, dh = 34;
  const dx2 = px2 + 12, dy2 = py2 + ph - dh - 12;
  // THE LEGEND IS LAID OUT FROM THE ART'S REAL REACH, not from r. A glyph draws
  // far outside the radius it is asked for: the heavy's orbit ring climbs 3.75r
  // and the linked pair spans 4.6r to a side. The old cells were 26px wide for
  // art 47px wide, and the caption sat one r above centre, which put it inside
  // the taps. These numbers are measured off the drawn glyphs at r = 8.
  const G_HALF = { normal: 3.0, heavy: 3.5, line: 4.6, lock: 3.0, wall: 1.75 };
  const G_UP = { normal: 3.0, heavy: 3.75, line: 2.25, lock: 3.0, wall: 1.15 };
  const G_DN = { normal: 1.0, heavy: 1.65, line: 1.0, lock: 1.65, wall: 0.1 };
  const gEx = (t, k) => t[k] !== undefined ? t[k] : t.normal;
  const G_GAP = 7;
  // the glyphs SHRINK to hold one line before they wrap: a wrapped legend costs
  // a whole row of height in a panel that has none to give
  const span = kinds.reduce((a, k) => a + gEx(G_HALF, k) * 2, 0);
  let GLYPH_R = clamp((pw - 28 - G_GAP * kinds.length) / span, 4.5, 8);
  // a wrapped row is CENTRED. Left-aligned, the overflow glyph sat alone in a
  // half-empty row and read as a mistake rather than as a second line.
  const upU = Math.max(...kinds.map(k => gEx(G_UP, k)));
  const dnU = Math.max(...kinds.map(k => gEx(G_DN, k)));
  const layout = r => {
    let gx = 0, row = 0;
    const rowW = [0];
    const slots = kinds.map(k => {
      const w = gEx(G_HALF, k) * 2 * r + G_GAP;
      if (gx > 0 && gx + w - G_GAP > pw - 28) { row++; gx = 0; rowW.push(0); }
      const sl = { k, dx: gx + w / 2, row };
      gx += w;
      rowW[row] = gx - G_GAP;
      return sl;
    });
    // one row keeps the caption's left edge; only a wrapped legend centres.
    slots.forEach(sl => { sl.x = px2 + 14 + (row ? (pw - 28 - rowW[sl.row]) / 2 : 0) + sl.dx; });
    return { slots, rows: row };
  };
  // second pass: a wrapped legend can be TALLER than the room between BEST and
  // the deploy key, so the height gets the same shrink the width just got. The
  // row count can only fall as r falls, so the re-layout is always still legal.
  const rowsW = layout(GLYPH_R).rows;
  const roomH = dy2 - 12 - (py2 + 104);
  GLYPH_R = clamp((roomH - rowsW * 4 - 17) / ((rowsW + 1) * (upU + dnU)), 3.5, GLYPH_R);
  const { slots, rows: gRow } = layout(GLYPH_R);
  const gUp = upU * GLYPH_R, gDn = dnU * GLYPH_R;
  const gStep = gUp + gDn + 4;
  const gy = dy2 - 12 - gDn - gRow * gStep;
  ctx.fillStyle = 'rgba(140,200,255,0.55)'; ctx.font = '500 8px Audiowide, system-ui';
  ctx.fillText('EXPECTED TRAFFIC', px2 + 14, gy - gUp - 9);
  slots.forEach(s => drawInfoGlyph(s.k, s.x, gy + s.row * gStep, GLYPH_R));
  levelKey(dx2, dy2, dw, dh, '▶', 'DEPLOY', -1, false, li === frontier);
  menuButtons.push({ x: dx2, y: dy2, w: dw, h: dh, deploy: li, locked: false });
}

// SYSTEM CONFIG IS THE PAUSE DISC. Same plate, same rows, same bottom segment —
// it is the same surface reached through the other door, so it has no business
// wearing a different shape. MY DATA and CLOSE take the segment's two halves.
function drawMenuSettings() {
  const q = popFxQ('set', menuSettings);
  pauseSlidersList = []; pauseTogglesList = []; menuSetButtons = [];
  ctx.fillStyle = 'rgba(3,6,14,' + (0.62 * Math.min(1, q * 2.2)).toFixed(2) + ')'; ctx.fillRect(0, 0, W, H);
  // the corner key, ABOVE the dim, wearing its X: the same slab that opened the
  // disc is the one that closes it, lit while the field behind it goes dark. It
  // rides q, so the erase fades the X back into the sliders drawn beneath.
  if (menuGearRect) { ctx.save(); ctx.globalAlpha = q; drawGearKey(menuGearRect, true); ctx.restore(); }
  const g = geo(), R = discR();
  // the dismiss region is a CIRCLE now — see the tap-outside test in 60-input.js
  menuSetPanel = { x: g.cx - R, y: g.cy - R, w: R * 2, h: R * 2, disc: { cx: g.cx, cy: g.cy, r: R } };
  popRender(q, g.cx - R, g.cy - R, R * 2, R * 2, () => {
    ctx.save();
    discPlate(g.cx, g.cy, R, 'SETTINGS'); // short enough to wear the same size PAUSED does
    // no TRACK row: nothing is playing a run's soundtrack out here. Its slot holds
    // TRAINING, the three parts of the course on demand (discQualRow, 2026-11-05), and
    // RESTORE PURCHASE follows it: Apple rejects an unlock with no restore, and settings is
    // where a player looks for one. Its answer rides the key's own label for a few seconds
    // (restoreLabel, 34-license.js). Five rows: discRows tightens the block to fit.
    // While the paywall is shelved (PAYWALL_ON) there is nothing to restore, and the row goes.
    const trn = discRows(g.cx, g.cy, R, [['SFX', 'sound', 'soundVol'], ['MUSIC', 'music', 'musicVol'], ['HAPTICS', 'haptics', null],
      ['TRAINING', null, null, discQualRow], ...(PAYWALL_ON ? [{ key: restoreLabel(), action: 'restore', sink: menuSetButtons }] : [])]);
    // TWO DOORS, AND NO CLOSE KEY. MY DATA is the second door to the rename/erase
    // panel (the board screen has the first); it lives here because a player who
    // wants their name off the boards looks for it in settings, and the board
    // route dead-ends for anyone holding no rows. FEEDBACK is the only door to the
    // note panel.
    //
    // CLOSE used to hold this half, and giving it up is deliberate. The segment
    // splits in TWO — discSegKeys draws exactly a left and a right half — so a
    // third key would have to make both narrow enough that MY DATA shrinks past
    // the 8px floor fitPx enforces on a small phone. And the disc did not need the
    // key: this panel IS the pause disc (same plate, same rows, same segment), the
    // pause disc's segment is RESTART · QUIT with no CLOSE, and its corner key both
    // opens and closes it. So the gear does the same now. Three ways out survive —
    // the gear, a tap outside the disc (the radius test in 60-input.js), and
    // gamepad B.
    for (const b of discSegKeys(g.cx, g.cy, R, [['MY DATA', 'mydata'], ['FEEDBACK', 'feedback']])) menuSetButtons.push(b);
    if (trn) for (const b of trn) menuSetButtons.push(b);
    ctx.restore();
  }, g.nodeR * 1.02);
  ctx.textAlign = 'left';
}

// keep exactly one DOM text field mounted for the current view; reposition it on
// resize, (re)create it only when the field it represents changes
let overlayField = '';
function mountField(kind, rect, opts) {
  if (overlayField === kind && overlayEl) {
    overlayEl.style.left = rect.x + 'px'; overlayEl.style.top = rect.y + 'px';
    overlayEl.style.width = rect.w + 'px'; overlayEl.style.height = rect.h + 'px';
    if (opts.fontPx) overlayEl.style.fontSize = opts.fontPx + 'px'; // a resize refits the type too
    return;
  }
  overlayField = kind; overlayInput(rect, opts);
}
// Dropping the field is the ONE path back out of a mounted keyboard — every
// dismiss site routes through here, and overlayInput()'s own hideOverlay() (the
// swap-one-field-for-another case) deliberately does not. So this is where the
// geometry freeze that resize() holds while a field is up gets lifted: re-run it
// now that window.innerHeight means the viewport again, and pick up any real
// rotation the player performed while the keyboard was covering the screen.
function clearField() { overlayField = ''; hideOverlay(); resize(); }

function drawEnd(g) {
  endButtons = [];
  const ph = (a, b2) => clamp((endT - a) / (b2 - a), 0, 1);
  // wins let the clear-sweep roll first; losses resolve fast
  const T = endWin
    // `best` is the NEW BEST badge. Tied to cnt1 — the badge is a verdict ON the number, so
    // it stamps the instant the count-up settles rather than drifting in later. endRevealAt
    // in 40-state must stay past best + its 0.42 pop, or a skip can outrun it again.
    ? { panel0: 0.95, panel1: 1.4, cnt0: 1.4, cnt1: 2.55, stars: 1.6, stats: 2.6, best: 2.62 }
    : { panel0: 0.05, panel1: 0.40, cnt0: 0.35, cnt1: 1.00, stars: 99,   stats: 1.0, best: 1.10 };
  const btnAt = endBtnAt();

  // the live (now cleared) scene keeps breathing beneath — dim it gently. Wins
  // stay lighter: the destination world is swelling in behind the data and the
  // whole point is to see it arrive.
  const dimK = endWin && !endless && !qual ? 0.18 : 0.5;
  ctx.fillStyle = 'rgba(3,6,14,' + (dimK * (endWin ? ph(0.75, 1.2) : ph(0, 0.45))).toFixed(2) + ')';
  ctx.fillRect(0, 0, W, H);
  if (endWin && endT < 0.35) { // victory flash seals the run
    ctx.fillStyle = 'rgba(126,226,98,' + (0.28 * (1 - endT / 0.35)).toFixed(2) + ')';
    ctx.fillRect(0, 0, W, H);
  }
  const pA = ph(T.panel0, T.panel1);
  if (pA <= 0.001) return;

  const R = g.nodeR * 0.94;
  const maxW = g.nodeR * 2 * 0.62;
  const endCol = endless ? '#ffb340' : endWin ? '#69e05c' : '#ff4a5e';
  const fit = (weight, px2, text) => {
    let fs = px2 + 1;
    do { fs--; ctx.font = weight + ' ' + fs + 'px Audiowide, system-ui'; }
    while (fs > 8 && ctx.measureText(text).width > maxW);
    return fs;
  };

  ctx.save();
  ctx.globalAlpha = pA;
  // No report disc. The destination world IS the backdrop — the data floats
  // straight on the scene, carried by a dark shadow instead of a panel.
  ctx.textAlign = 'center';
  // the scene shows through at 0.18, so the data leans harder on its own shadow
  ctx.shadowColor = 'rgba(2,5,12,0.95)'; ctx.shadowBlur = lowFX ? 0 : 9;
  // mode line
  // JUST THE PLACE. It read 'MISSION REPORT // XANYR 575 II' — and the banner two lines
  // below already says what happened, so the words before the slashes were a label on a
  // screen that needs none.
  const modeName = endless ? (weekly ? 'WEEKLY LANE' : 'ENDLESS LANE') : qual ? 'QUALIFICATION' : curRouteName();
  try { ctx.letterSpacing = '3px'; } catch (e) {}
  ctx.fillStyle = 'rgba(140,210,255,0.7)';
  fit('700', 11, modeName);
  ctx.fillText(modeName, g.cx, g.cy - R * 0.92);
  try { ctx.letterSpacing = '0px'; } catch (e) {}

  // banner slams in
  const tPop = 1 + 0.22 * (1 - ph(T.panel0, T.panel0 + 0.3));
  const banner = endless ? 'LANE COLLAPSED' : qual ? (endWin ? 'QUALIFIED' : 'TRAINING ABORTED') : endWin ? 'LANE CLEARED' : 'WARP LANE UNSTABLE';
  ctx.save();
  ctx.translate(g.cx, g.cy - R * 0.70);   // tight under the place name, not mid-frame
  ctx.scale(tPop, tPop);
  ctx.fillStyle = endCol;
  try { ctx.letterSpacing = '4px'; } catch (e) {}
  fit('800', 30, banner);
  ctx.shadowColor = endCol; ctx.shadowBlur = lowFX ? 0 : 22;
  ctx.fillText(banner, 0, 0);
  ctx.shadowBlur = 0;
  try { ctx.letterSpacing = '0px'; } catch (e) {}
  ctx.restore();

  // stars pop one by one, each with a chime — an ASSISTED clear pops NONE:
  // no shields on the end, exactly as the assist key said
  if (endWin && !qual && !endless && !assist) {
    // the stars belong to the VERDICT, so they ride up with the banner rather than
    // sitting in the middle of the frame the destination is arriving through
    drawStars(g.cx, g.cy - R * 0.44, endStars, Math.min(W, H) * 0.045, endT - T.stars);
    let popped = 0;
    for (let i = 0; i < endStars; i++) if (endT - T.stars > 0.4 + i * 0.35) popped++;
    if (popped > endFxStars) {
      endFxStars = popped; sfx.star(popped);
      // the LAST star resolves the grade (H-20): nothing extra on one, a fifth on
      // two, a flourish on three. A skip pops them all in one frame and still
      // lands here once, with the final count.
      if (popped >= endStars) sfx.starsFull(endStars);
    }
  }

  // ---- THE NUMBERS SIT ON THE BOTTOM EDGE ----
  // Anchored to the frame's bottom rather than to the ring's centre, because the middle of
  // this screen belongs to the destination world swelling in behind the data — that arrival
  // is the reward, and the report used to park the score straight over it.
  // Stack, top to bottom: rank · score · SCORE · NEW BEST · telemetry.
  const uB = Math.min(W, H);
  // clearance, not just an offset: the labels are the lowest text on the screen and at
  // 0.030 they grazed the frame edge on a short frame
  const botPad = Math.max(SAFE.b, 10) + uB * 0.058;
  const telLabelY = H - botPad;                 // the lowest text on the screen
  const vpx = Math.max(13, Math.round(uB * 0.030));
  const telValY = telLabelY - vpx * 0.92;
  // EVERY GAP IS IN UNITS OF THE TYPE IT SEPARATES, not a fraction of the frame. The score
  // was a hardcoded 28px while the gaps scaled with the viewport, so on a short frame the
  // number's descenders ran into its own title. Sizes first, then stack bottom-up from the
  // telemetry — that way the block stays legible at any height instead of at one.
  const spx = Math.max(22, Math.round(uB * 0.062));   // the score number
  const fpxB = Math.max(10, Math.round(uB * 0.023));  // the NEW BEST badge
  const lpxS = Math.max(9, Math.round(uB * 0.020));   // shared label size (telemetry + SCORE)
  const nbY = telValY - vpx * 0.80 - fpxB * 2.1;      // the badge, clear of the strip
  const scLabelY = nbY - fpxB * 1.9;
  const scoreY = scLabelY - lpxS * 1.25;              // the title tucks DIRECTLY under it
  const rankY = scoreY - spx * 0.95;                  // the standing, close above its number
  // THE TYPE STOPS AT SCREEN_TYPE_CAP, THE STACK DOES NOT (Gil, 2026-10-10). The sizes
  // above place the rows and stay on uB, so the stack stands where it did; the words
  // drawn in it use these, so on an iPad or a desktop they stop growing past the keys.
  const tB = Math.min(uB, SCREEN_TYPE_CAP);
  const vpxT = Math.max(13, Math.round(tB * 0.030));
  const spxT = Math.max(22, Math.round(tB * 0.062));
  const fpxT = Math.max(10, Math.round(tB * 0.023));
  const lpxT = Math.max(9, Math.round(tB * 0.020));

  // ---- TELEMETRY SIZING, COMPUTED UP FRONT ----
  // Done here rather than at the draw because the SCORE title borrows this label size:
  // Gil wants them identical, and two numbers that merely happen to match will drift.
  const integK = Math.round(integrity);
  const telCells = [
    { v: String(zaps), l: 'HITS', c: '150,215,255' },
    { v: String(perfects), l: 'PERFECT', c: perfects > 0 ? '255,210,74' : '120,150,185' },
    { v: String(misses), l: 'MISSED', c: misses > 0 ? '255,110,120' : '120,150,185' },
    { v: integK + '%', l: 'STABILITY',
      c: integK >= 100 ? '126,226,98' : integK >= 60 ? '150,215,255' : integK >= 25 ? '255,190,90' : '255,110,120' }
  ];
  // THE CELL IS SIZED TO THE LABEL, not the reverse. The old loop shrank the font toward a
  // floor of 8px and then drew whatever it had — so when STABILITY still did not fit at the
  // floor it simply overflowed into the divider, which is what Gil saw on mobile. Now the
  // widest label PICKS the cell width, at a size that leaves real air either side, and the
  // font only comes down if four such cells cannot fit the frame.
  let lpx = lpxT, cw3 = 0;
  const availW = Math.min(W * 0.90, g.nodeR * 2 * 1.5);
  for (; lpx > 7; lpx--) {
    ctx.font = '600 ' + lpx + 'px Audiowide, system-ui';
    try { ctx.letterSpacing = '1.2px'; } catch (e) {}
    const widest = Math.max(...telCells.map(c4 => ctx.measureText(c4.l).width));
    try { ctx.letterSpacing = '0px'; } catch (e) {}
    cw3 = Math.max(widest / 0.70, uB * 0.150);   // 30% of the cell stays clear of the rules
    if (cw3 * 4 <= availW) break;
    cw3 = availW / 4;
  }
  const x03 = g.cx - cw3 * 2;   // four cells need TWO widths of lead to centre

  // the score counts itself up
  const cntP = 1 - Math.pow(1 - ph(T.cnt0, T.cnt1), 3);
  const shown = Math.round(score * cntP);
  const counting = !assist && cntP > 0 && cntP < 1 && score > 0;
  if (counting && time - endTickT > 0.07) { endTickT = time; sfx.endCount(); }
  // THE STANDING, ON TOP OF THE READING. It used to trail the best line as a footnote;
  // it is the answer to "where does that put me", so it introduces the number.
  if (lbStatus && !qual) {
    ctx.fillStyle = /RANK|SUBMITTED/.test(lbStatus) ? 'rgba(120,255,170,0.92)' : 'rgba(255,150,90,0.95)';
    ctx.font = '600 ' + Math.max(10, Math.round(tB * 0.021)) + 'px Audiowide, system-ui';
    try { ctx.letterSpacing = '2px'; } catch (e) {}
    ctx.fillText('◈ ' + lbStatus, g.cx, rankY);
    try { ctx.letterSpacing = '0px'; } catch (e) {}
  }
  if (assist) {
    // an assisted run has NO score. The tag stands where the number would,
    // so nobody hunts the report for missing points.
    ctx.fillStyle = 'rgba(140,210,255,0.92)';
    ctx.font = '700 ' + Math.max(15, Math.round(spxT * 0.52)) + 'px Audiowide, system-ui';
    ctx.fillText('LANE ASSIST', g.cx, scoreY);
    ctx.fillStyle = 'rgba(160,215,255,0.7)';
    ctx.font = '600 ' + lpx + 'px Audiowide, system-ui';
    try { ctx.letterSpacing = '1.2px'; } catch (e) {}
    ctx.fillText('EASED LANE — NO SCORE, ROUTE ONLY', g.cx, scLabelY);
    try { ctx.letterSpacing = '0px'; } catch (e) {}
  } else {
  ctx.fillStyle = '#eaf4ff';
  ctx.font = '700 ' + (spxT + (counting ? 2 : 0)) + 'px Audiowide, system-ui';
  ctx.fillText(shown.toLocaleString(), g.cx, scoreY);
  // the same size and spacing as the telemetry labels below — one label voice on the screen
  ctx.fillStyle = 'rgba(160,215,255,0.7)';
  ctx.font = '600 ' + lpx + 'px Audiowide, system-ui';
  try { ctx.letterSpacing = '1.2px'; } catch (e) {}
  ctx.fillText('SCORE', g.cx, scLabelY);
  try { ctx.letterSpacing = '0px'; } catch (e) {}
  }

  // ---- NEW BEST: a tag, and only when it IS one ----
  // It used to print 'NEW BEST 93,110' under the telemetry — the same number already
  // filling the middle of the screen, said twice. The figure is redundant; the FACT is
  // not. So it is a tag under the score's own title, and it pops: overshoot into place,
  // then a slow breath on the plate so it keeps catching the eye without moving again.
  {
    const bestVal = endless ? (weekly ? (progress.weekly && progress.weekly.best) : progress.best) : PROG.bests[levelIdx];
    const isNewB = endless ? (score >= (bestVal || 0) && score > 0) : endNewBest;
    if (isNewB && (bestVal || 0) > 0 && !qual) {
      // held at zero while the takeover card is up, then popped once it clears. Math.max
      // keeps the hold monotonic, so it can never un-hold and fire mid-card.
      if (nameEntry) nbHold = Math.max(nbHold, endT - T.best);
      const k = ph(T.best + nbHold, T.best + nbHold + 0.42);
      if (k > 0.001 && !nbFx) { nbFx = true; sfx.newBest(); buzz([15, 50, 15, 50, 40], { note: 'success', strong: 0.5, weak: 0.7 }); } // the stamp is heard once (H-20), and felt
      if (k > 0.001) {
        // overshoot: 1.35 -> 1, easing out. A tag that merely fades in does not read as
        // an award; the scale is what makes it land.
        const os2 = 1 + 0.35 * Math.pow(1 - k, 2.4) - 0.06 * Math.sin(k * Math.PI);
        const br2 = 0.5 + 0.5 * Math.sin(time * 3.4);
        ctx.save();
        ctx.globalAlpha = pA * k;
        ctx.translate(g.cx, nbY);
        ctx.scale(os2, os2);
        const fpx = fpxT;   // the type's size; nbY was placed with fpxB
        ctx.font = '700 ' + fpx + 'px Audiowide, system-ui';
        try { ctx.letterSpacing = '2.5px'; } catch (e) {}
        const m2 = ctx.measureText('NEW BEST');
        const tw2 = m2.width;
        // CENTRED ON THE INK, NOT ON THE EM BOX. The plate was pinned to the baseline with
        // asymmetric padding — a guess, and it read high. Measure the glyphs' actual top and
        // bottom and put the plate around THAT, so the badge is centred by construction at
        // any font size. Falls back to a cap-height estimate where the metrics are absent
        // (the test harness's ctx stub is one).
        const asc = m2.actualBoundingBoxAscent, desc = m2.actualBoundingBoxDescent;
        const inkTop = (typeof asc === 'number' && asc > 0) ? -asc : -fpx * 0.72;
        const inkBot = (typeof desc === 'number') ? desc : fpx * 0.04;
        const inkMid = (inkTop + inkBot) / 2, inkH = inkBot - inkTop;
        const padX = fpx * 0.85, padY = fpx * 0.62;
        const bw3 = tw2 + padX * 2, bh3 = inkH + padY * 2;
        const bx3 = -bw3 / 2, by3 = inkMid - bh3 / 2;   // the plate straddles the ink's middle
        ctx.fillStyle = 'rgba(255,210,74,' + (0.10 + br2 * 0.06).toFixed(2) + ')';
        techRect(bx3, by3, bw3, bh3, fpx * 0.34); ctx.fill();
        ctx.strokeStyle = 'rgba(255,210,74,' + (0.55 + br2 * 0.40).toFixed(2) + ')';
        ctx.lineWidth = 1.5;
        techRect(bx3, by3, bw3, bh3, fpx * 0.34); ctx.stroke();
        ctx.fillStyle = '#ffd24a';
        ctx.shadowColor = 'rgba(255,210,74,0.9)'; ctx.shadowBlur = lowFX ? 0 : 10 * br2;
        ctx.fillText('NEW BEST', 0, 0);
        ctx.shadowBlur = 0;
        try { ctx.letterSpacing = '0px'; } catch (e) {}
        ctx.restore();
      }
    } else if ((bestVal || 0) > 0 && score > 0 && !qual) {
      // ---- THE MISS, MEASURED ----
      // The badge only ever spoke on the way up: fall short and the screen said
      // nothing about the line you were chasing, even though bestVal is sitting
      // right here and the whole mode is built on beating your own number. A run
      // that ends 900 short and never says so is a run that reads as merely over.
      //
      // Deliberately NOT an award: no plate, no glow, no overshoot — those belong
      // to NEW BEST and would cheapen it by association. Just the gap, quiet, in
      // the slot the badge would have taken, on the badge's own clock so it can
      // never appear from under the high-score takeover card.
      // A POSITIVE GAP OR NOTHING. Two ways this lands on zero-or-less and both
      // print nonsense: an exact TIE with the best ("0 SHORT"), and a CONTINUED
      // boss run, which is barred from the record book (see endLevel) and so can
      // out-score a best that never moved — that one would read "-500 SHORT".
      const shortBy = (bestVal || 0) - score;
      if (nameEntry) nbHold = Math.max(nbHold, endT - T.best);
      const k = shortBy > 0 ? ph(T.best + nbHold, T.best + nbHold + 0.42) : 0;
      if (k > 0.001) {
        ctx.save();
        ctx.globalAlpha = pA * k * 0.85;
        ctx.fillStyle = 'rgba(150,190,225,0.85)';
        ctx.font = '600 ' + Math.round(fpxT * 0.82) + 'px Audiowide, system-ui';
        try { ctx.letterSpacing = '2px'; } catch (e) {}
        ctx.fillText(shortBy.toLocaleString() + ' SHORT OF BEST', g.cx, nbY);
        try { ctx.letterSpacing = '0px'; } catch (e) {}
        ctx.restore();
      }
    }
  }

  // stats + best reveal after the count settles
  ctx.globalAlpha = pA * ph(T.stats, T.stats + 0.3);
  // ---- THE TELEMETRY STRIP ----
  // Four readings: value over label, hairline dividers, Audiowide like the rest. The colour
  // carries the meaning so the numbers read without their labels — hits neutral cyan,
  // PERFECTS payload gold because they are a thing gained, misses hazard ONLY when there
  // are misses (a zero reads as clean, not as an alarm), and the LANE's stability grades
  // itself green through cyan and amber to red. Geometry came from the sizing pass above.
  for (let i = 0; i < 4; i++) {
    const c3 = telCells[i], cxq = x03 + cw3 * (i + 0.5);
    ctx.fillStyle = 'rgba(' + c3.c + ',0.95)';
    ctx.font = '700 ' + vpxT + 'px Audiowide, system-ui';
    ctx.fillText(c3.v, cxq, telValY);
    ctx.fillStyle = 'rgba(' + c3.c + ',0.55)';
    ctx.font = '600 ' + lpx + 'px Audiowide, system-ui';
    try { ctx.letterSpacing = '1.2px'; } catch (e) {}
    ctx.fillText(c3.l, cxq, telLabelY);
    try { ctx.letterSpacing = '0px'; } catch (e) {}
    if (i < 3) {   // hairline divider, short — it separates without drawing a table
      const dx = x03 + cw3 * (i + 1);
      ctx.strokeStyle = 'rgba(140,200,255,0.20)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(dx, telValY - vpx * 0.78); ctx.lineTo(dx, telValY + vpx * 0.72);
      ctx.stroke();
    }
  }
  // buttons live OUTSIDE the ring, in the side margins. While the high-score card
  // is up they're GATED: drawn locked (the takeover scrim dims them) and NOT
  // registered as hit targets, so Continue waits until the player saves or skips.
  ctx.shadowBlur = 0; // the data's floating shadow stops here — keys shade themselves
  const bA = ph(btnAt, btnAt + 0.4);
  // the keys land once; when this run opened a new lane, the landing says so (H-20)
  if (bA > 0.001 && !endKeysFx) { endKeysFx = true; if (endUnlocked) sfx.unlock(); }
  if (bA >= 1) licOfferCheck(); // a delivery that ends at a locked contract: the offer opens once the keys have landed (34-license.js)
  if (bA > 0.001) {
    ctx.globalAlpha = pA * bA;
    const gated = !!nameEntry;
    const rise = 14 * (1 - bA);
    const margin = g.cx - g.nodeR;
    const bw = Math.min(Math.max(margin * 0.82, 120), 200), bh = 50;
    const lx = margin / 2, rx = W - margin / 2;
    // THE OFFER SLOT. A duel lost and a lane lost twice are the same kind of
    // choice: a costed way forward the game holds out only when the player is
    // stuck. Both used to live in the side stacks wearing navigation's cyan —
    // the continue as the primary key, the assist buried under it — and both
    // were easy to miss. They share one amber key at centre-bottom now, above
    // the standing line, with the price printed under it. The sides keep plain
    // navigation: RETRY on the right, MENU on the left.
    const duelable = !endWin && bossFailed && !endless && !qual;
    // QUALIFYING IS A LEVEL COMPLETED, not an errand finished. It used to offer
    // RESTART and MENU, which sends a player who has just been cleared for warp
    // back to a carousel to work out what to do with that. It now reads exactly
    // like clearing a relay: forward into the first contract, with restart and
    // menu behind it.
    // (part 1 only: parts 2 and 3 reach this report only as replays, 2026-11-05)
    const qualDone = endWin && qual && qualPart === 1;
    // A DELIVERED CONTRACT HANDS OVER TO THE NEXT CLIENT, right here on the
    // report — the same law as the home slab (homeContractTarget): the first
    // undelivered contract takes the key. campaignCleared is truthful by now
    // (stars save before S.END), and an ASSISTED boss clear files no star, so
    // the contract is not delivered and the offer correctly stays away.
    const nextCi = endWin && !endless && !qual && levelIdx + 1 >= LEVELS.length
      && CAMP && campaignCleared(CAMP.id)
      ? CAMPAIGNS.findIndex(p => !campaignCleared(p.id)) : -1;
    // LANE ASSIST joins the keys after two straight losses on a campaign
    // lane. If THIS run was already assisted there is no second key: plain
    // RETRY is the assist (the ease sticks until the lane is cleared).
    const assistOffer = !endWin && !endless && !qual && !assist && levelIdx >= 0
      && (laneFails[(CAMP ? CAMP.id : 'campaign') + ':' + levelIdx] || 0) >= 2;
    // ONE OFFER AT A TIME, and the duel wins the slot: it is the narrower
    // answer to the narrower failure (replay the fight, not the whole lane),
    // and a boss lane lost twice satisfies both tests at once.
    const offer = duelable
      ? { label: 'RETRY DUEL ▸', action: 'duel', price: "SCORE WON'T QUALIFY FOR THE BOARD" }
      : assistOffer
      ? { label: 'LANE ASSIST ▸', action: 'assist', price: 'EASED LANE · NO SCORE · ROUTE ONLY' }
      : null;
    const primary = qualDone
      ? { label: 'FIRST CONTRACT ▸', action: 'contract' }
      : endWin && !endless && !qual && levelIdx + 1 < LEVELS.length
      ? { label: 'NEXT STAGE ▸', action: 'next' }
      : nextCi >= 0
      ? { label: 'NEXT CONTRACT ▸', action: 'nextCon' }
      // beside a duel offer the plain retry says FULL, so the two are told apart
      // by their labels and not only by their colour
      // A RESTART OFF A WON ASSISTED LANE IS RANKED, and says so: the run behind
      // it showed no score anywhere, so 'RESTART' alone would not tell a player
      // that THIS one counts. Losing assisted still says ASSIST — it stays eased.
      : { label: endWin ? (assist ? 'RETRY RANKED' : 'RESTART') : duelable ? 'FULL RETRY' : assist ? 'RETRY ASSIST' : 'RETRY', action: 'retry' };
    const secondary = [];
    if (primary.action === 'next' || primary.action === 'contract' || primary.action === 'nextCon') secondary.push({ label: assist ? 'RETRY RANKED' : 'RESTART', action: 'retry' });
    secondary.push({ label: 'MENU', action: 'menu' });
    // THE GLOWING KEY IS THE A KEY — one rule, and the layout obeys it rather
    // than the other way round. A is hard-mapped to the way FORWARD (see
    // END_FORWARD in 71-gamepad), and a lost duel's continue outranks a level
    // restart there: after the offer slot moved the continue off the right-hand
    // side, the right-hand key went on glowing while carrying X, and A glowed
    // nowhere. So `primary` follows the forward action wherever it is drawn.
    // LANE ASSIST is NOT a forward action — plain RETRY is — so on that report
    // the right key keeps the glow and the amber offer answers to X.
    const offerIsFwd = !!offer && offer.action === 'duel';
    const bcut = Math.min(12, bh * 0.28); // the button()'s own chamfer — the focus ring matches it
    button(rx - bw / 2, g.cy - bh / 2 + rise, bw, bh, primary.label, !gated && !offerIsFwd, gated);
    if (!gated) endButtons.push({ x: rx - bw / 2, y: g.cy - bh / 2, w: bw, h: bh, action: primary.action, cut: bcut, primary: !offerIsFwd });
    let sy = g.cy - (secondary.length * bh + (secondary.length - 1) * 14) / 2;
    for (const b of secondary) {
      button(lx - bw / 2, sy + rise, bw, bh, b.label, false, gated);
      if (!gated) endButtons.push({ x: lx - bw / 2, y: sy, w: bw, h: bh, action: b.action, cut: bcut });
      sy += bh + 14;
    }
    // ---- THE OFFER, CENTRE-BOTTOM ----
    // Anchored UPWARD off rankY, the top of the numbers block, so it can never
    // land on the telemetry however short the frame gets. Horizontally it owns
    // the middle column, which the side stacks never enter — so the vertical
    // overlap with them is only apparent, and costs nothing.
    if (offer) {
      // THE SAME KEY, IN A DIFFERENT COLOUR. It takes `bh` and `bcut` from the
      // side stacks rather than sizing itself off the viewport — a second height
      // rule for one key is how it ended up visibly shorter than its neighbours.
      // Only the WIDTH is its own: the offer labels are the longest on the screen.
      const ofW = Math.min(Math.max(margin * 0.95, 158), 272);
      const ofH = bh;
      const ofCapPx = Math.max(9, Math.round(uB * 0.021));
      const ofCapT = Math.max(9, Math.round(tB * 0.021)); // the caption's type; ofCapPx places it
      const ofCapY = rankY - Math.max(18, Math.round(uB * 0.042));
      const ofY = ofCapY - ofCapPx * 1.6 - ofH;
      const ofCut = bcut;
      button(g.cx - ofW / 2, ofY + rise, ofW, ofH, offer.label, !gated && offerIsFwd, gated, 'amber');
      if (!gated) endButtons.push({ x: g.cx - ofW / 2, y: ofY, w: ofW, h: ofH, action: offer.action, cut: ofCut, primary: offerIsFwd });
      const pa2 = ctx.textAlign;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,200,110,0.8)';
      ctx.font = '600 ' + ofCapT + 'px Audiowide, system-ui';
      ctx.fillText(offer.price, g.cx, ofCapY + rise);
      ctx.textAlign = pa2;
    }
  }

  // 80s arcade name entry — the CRESCENDO TAKEOVER, on a MINI DISC. Once the
  // ceremony has played (bA), the run's board rank leads, the rest dims back
  // behind a scrim, and the handle disc owns the screen; Continue stays gated
  // (above) until save/skip. Free-typed, live-filtered here (UX) and re-moderated
  // server-side (enforcement).
  //
  // It was a console slab, which is the one language this game no longer speaks.
  // Same plate the pause and settings discs wear, at 0.86 of their radius, and
  // SAVE / SKIP are the circle's own bottom segment rather than two keys parked
  // on it. The ring casts it in and erases it the same way.
  nameEntryBtns = [];
  if (!nameEntry && overlayField === 'entry') clearField(); // card gone → drop the DOM field
  const nq = popFxQ('name', !!nameEntry && bA > 0.001);
  if (nq > 0.001) {
    // scrim pulls the ceremony + gated side keys back for focus. It leads the cast
    // — a projection cannot read against a lit end screen.
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(3,6,14,' + (0.70 * Math.min(1, nq * 2.2)).toFixed(3) + ')';
    ctx.fillRect(0, 0, W, H);
    const R = discR() * 0.86;                         // a MINI disc: the settings disc, smaller
    const settled = nq > 0.92;
    // the field's own chord, measured at its BOTTOM edge — the tight one
    // the segment runs HIGHER on this disc than on the settings ones: there are
    // three lines of content over it, not four rows, and the shared chord left a
    // bare band across the middle of the circle
    const NAME_SEG = 0.42;
    const fh = R * 0.26, fy = g.cy - R * 0.08;
    const fHx = discFieldHx(R, fy, fh, g.cy);   // the disc law: a field keeps the text margin off the rim
    const fx = g.cx - fHx, fw = fHx * 2;
    // the hint fits the field, and the plate and the live input share the size (00-core)
    const fTxt = fieldTextPx(fw, Math.max(11, Math.round(R * 0.108)), 'ENTER YOUR HANDLE');
    const st = nameStatus(nameEntryDraft);
    popRender(nq, g.cx - R, g.cy - R, R * 2, R * 2, () => {
      ctx.save();
      discPlate(g.cx, g.cy, R, 'HIGH SCORE');
      // hero: the board rank — the dopamine, so it leads (gold, with a slight pop)
      const rk = endProvisional && endProvisional.rank;
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.save();
      ctx.translate(g.cx, g.cy - R * 0.34); ctx.scale(0.82 + 0.18 * nq, 0.82 + 0.18 * nq);
      if (rk) {
        const big = '#' + rk, sub = '  / ' + LB_SHOW;
        const bp = Math.max(14, Math.round(R * 0.175)), sp2 = Math.max(9, Math.round(R * 0.090));
        ctx.font = '700 ' + bp + 'px Audiowide, system-ui'; const wB = ctx.measureText(big).width;
        ctx.font = '600 ' + sp2 + 'px Audiowide, system-ui'; const wS = ctx.measureText(sub).width;
        const x0 = -(wB + wS) / 2;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffe27a'; ctx.shadowColor = 'rgba(255,207,74,0.6)'; ctx.shadowBlur = lowFX ? 0 : 12;
        ctx.font = '700 ' + bp + 'px Audiowide, system-ui'; ctx.fillText(big, x0, 0);
        ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(150,200,235,0.75)';
        ctx.font = '600 ' + sp2 + 'px Audiowide, system-ui'; ctx.fillText(sub, x0 + wB, 0);
      } else {
        ctx.fillStyle = '#ffe27a';
        ctx.font = '700 ' + fitPx('YOU MADE THE BOARD', '700', Math.round(R * 0.115), R * 1.5, 9) + 'px Audiowide, system-ui';
        ctx.fillText('YOU MADE THE BOARD', 0, 0);
      }
      ctx.restore();
      ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(150,210,255,0.72)';
      try { ctx.letterSpacing = '2px'; } catch (e) {}
      ctx.font = '600 ' + Math.max(8, Math.round(R * 0.058)) + 'px Audiowide, system-ui';
      ctx.fillText('LOG YOUR RUNNER HANDLE', g.cx, g.cy - R * 0.15);
      try { ctx.letterSpacing = '0px'; } catch (e) {}
      // the handle field. During the cast it's a static plate; once settled the
      // live DOM input mounts in the same spot (seamless, native caret).
      fieldPlate(fx, fy, fw, fh, settled); // the box under the cast AND under the live input, lit once live (00-core)
      if (!settled) {
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        const has = !!nameEntryDraft;
        ctx.fillStyle = has ? '#eafaff' : FIELD_HINT;
        ctx.font = '600 ' + fTxt + 'px Audiowide, system-ui';
        try { ctx.letterSpacing = '1px'; } catch (e) {}
        ctx.fillText((has ? nameEntryDraft : 'ENTER YOUR HANDLE').toUpperCase(), fx + FIELD_PAD_X + 2, fy + fh / 2 + 1);
        try { ctx.letterSpacing = '0px'; } catch (e) {}
        ctx.textBaseline = 'alphabetic';
      }
      const pipC = st === 'ok' ? '#6effa8' : (st === 'bad' || st === 'short') ? '#ff7a7a' : 'rgba(120,180,255,0.3)';
      ctx.fillStyle = pipC; ctx.beginPath(); ctx.arc(fx + fw - 15, fy + fh / 2, 4, 0, TAU); ctx.fill();
      if (st === 'bad' || st === 'short') {
        ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,140,140,0.9)'; ctx.font = '10px monospace';
        ctx.fillText(st === 'bad' ? 'not allowed' : 'too short', g.cx, fy + fh + R * 0.11);
      }
      // SAVE (gated on a clean handle) + SKIP (always) — the disc's own bottom
      // segment. A locked key is drawn and never returned, so the gate IS its look.
      // the positive verb rides the RIGHT half — Gil's rule for every disc segment
      for (const b of discSegKeys(g.cx, g.cy, R, [
        ['SKIP', 'nameSkip', { locked: !settled }],
        ['SAVE', 'nameConfirm', { primary: st === 'ok', locked: st !== 'ok' || !settled }]
      ], NAME_SEG)) nameEntryBtns.push(b);
      ctx.restore();
    }, geo().nodeR * 1.02);
    // the DOM field mounts OUTSIDE popRender: it is not canvas, so it cannot be
    // clipped by the cast — it waits for the cast to land instead
    if (settled) mountField('entry', { x: fx, y: fy, w: fw, h: fh },
      { placeholder: 'ENTER YOUR HANDLE', value: nameEntryDraft, maxLength: NAME_MAX, fontPx: fTxt, onInput: onEntryInput, onEnter: () => confirmNameEntry() });
  }
  ctx.restore();
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
}
