'use strict';
// ---------- holographic HUD kit ----------
// chamfered slab — corners cut on the top-left / bottom-right diagonal
function techRect(x, y, w, h, cut) {
  ctx.beginPath();
  ctx.moveTo(x + cut, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - cut);
  ctx.lineTo(x + w - cut, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + cut);
  ctx.closePath();
}
// cluster of small + marks — HUD garnish
function plusCluster(x, y, col) {
  ctx.strokeStyle = col; ctx.lineWidth = 1.5;
  const s = 3.5, gap = 12;
  for (let i = 0; i < 8; i++) {
    if (i === 3 || i === 6) continue; // ragged edge, like the mock
    const cx2 = x + (i % 4) * gap, cy2 = y + ((i / 4) | 0) * gap;
    ctx.beginPath();
    ctx.moveTo(cx2 - s, cy2); ctx.lineTo(cx2 + s, cy2);
    ctx.moveTo(cx2, cy2 - s); ctx.lineTo(cx2, cy2 + s);
    ctx.stroke();
  }
}
// (2026-10-10: techPanel, the glass console box with a header band, and the
// cornerBrackets it wore went — nothing had drawn either since every panel
// became a disc the ring casts; 91-briefing.js holds the disc kit.)

// THE PAUSE KEY, AND THE RESUME KEY: one key, two glyphs. Paused, the same slab
// in the same corner carries a play triangle, and that is where RESUME lives now
// — the disc no longer spends a third of its bottom segment on it. drawPause
// redraws this above its own dim, so the key stays lit while the field goes dark.
function drawPauseKey(r, paused) {
  techRect(r.x, r.y, r.w, r.h, 8);
  ctx.fillStyle = paused ? 'rgba(16,52,86,0.86)' : 'rgba(6,20,40,0.6)'; ctx.fill();
  ctx.strokeStyle = paused ? 'rgba(150,238,255,0.95)' : 'rgba(120,220,255,0.55)';
  ctx.lineWidth = paused ? 1.8 : 1.5;
  techRect(r.x, r.y, r.w, r.h, 8); ctx.stroke();
  ctx.fillStyle = 'rgba(220,245,255,0.92)';
  if (paused) {
    const cx4 = r.x + r.w / 2, cy4 = r.y + r.h / 2;
    ctx.beginPath();
    ctx.moveTo(cx4 - 5.5, cy4 - 8.5); ctx.lineTo(cx4 - 5.5, cy4 + 8.5); ctx.lineTo(cx4 + 8.5, cy4);
    ctx.closePath(); ctx.fill();
  } else {
    ctx.fillRect(r.x + 12, r.y + 11, 5, 16);
    ctx.fillRect(r.x + 21, r.y + 11, 5, 16);
  }
}

// THE SETTINGS KEY, AND THE CLOSE KEY: one key, two glyphs — the pause key's own
// bargain (Gil, 2026-09-04). Closed, the corner slab carries the three sliders;
// open, the same slab lights up and carries an X, because the control that opened
// the disc is the one that puts it away and it should say so. drawMenuSettings
// redraws this above its own dim, so the key stays lit while the field goes dark.
function drawGearKey(r, open) {
  techRect(r.x, r.y, r.w, r.h, 8);
  ctx.fillStyle = open ? 'rgba(16,52,86,0.86)' : 'rgba(6,20,40,0.6)'; ctx.fill();
  ctx.strokeStyle = open ? 'rgba(150,238,255,0.95)' : 'rgba(120,220,255,0.55)';
  ctx.lineWidth = open ? 1.8 : 1.5;
  techRect(r.x, r.y, r.w, r.h, 8); ctx.stroke();
  if (open) {
    const cx4 = r.x + r.w / 2, cy4 = r.y + r.h / 2;
    ctx.strokeStyle = 'rgba(220,245,255,0.92)'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx4 - 7, cy4 - 7); ctx.lineTo(cx4 + 7, cy4 + 7);
    ctx.moveTo(cx4 + 7, cy4 - 7); ctx.lineTo(cx4 - 7, cy4 + 7);
    ctx.stroke();
  } else {
    ctx.strokeStyle = 'rgba(200,240,255,0.9)'; ctx.lineWidth = 1.5;
    const knobX = [r.x + 24, r.x + 13, r.x + 27];
    for (let i = 0; i < 3; i++) {
      const gy = r.y + 11 + i * 8;
      ctx.beginPath(); ctx.moveTo(r.x + 8, gy); ctx.lineTo(r.x + 30, gy); ctx.stroke();
      ctx.fillStyle = '#dff6ff';
      ctx.fillRect(knobX[i] - 2.5, gy - 3.5, 5, 7);
    }
  }
}

// THE FIELD GUIDE KEY, AND ITS CLOSE: the third key to make the bargain (Gil,
// 2026-09-04). Closed it is the '?' badge in the corner cluster — the menu's
// top-right, or left of RESUME on the pause screen; open, the SAME slab, in the
// same spot, lights up and carries an X. drawGuide places the close key on
// whichever of the two launched it, so the page is put away where it was opened.
function drawGuideKey(r, open) {
  techRect(r.x, r.y, r.w, r.h, 8);
  ctx.fillStyle = open ? 'rgba(16,52,86,0.86)' : 'rgba(6,20,40,0.6)'; ctx.fill();
  ctx.strokeStyle = open ? 'rgba(150,238,255,0.95)' : 'rgba(120,220,255,0.55)';
  ctx.lineWidth = open ? 1.8 : 1.5;
  techRect(r.x, r.y, r.w, r.h, 8); ctx.stroke();
  const cx4 = r.x + r.w / 2, cy4 = r.y + r.h / 2;
  if (open) {
    ctx.strokeStyle = 'rgba(220,245,255,0.92)'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx4 - 6, cy4 - 6); ctx.lineTo(cx4 + 6, cy4 + 6);
    ctx.moveTo(cx4 + 6, cy4 - 6); ctx.lineTo(cx4 - 6, cy4 + 6);
    ctx.stroke();
  } else {
    const pa = ctx.textAlign, pb = ctx.textBaseline;
    ctx.fillStyle = 'rgba(200,240,255,0.9)';
    ctx.font = '700 17px Audiowide, system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('?', cx4 + 1, cy4 + 1);
    ctx.textAlign = pa; ctx.textBaseline = pb;
  }
}
// where the pause screen's FIELD GUIDE badge sits: left of the RESUME slab.
// One formula, read by drawPause to draw it and by drawGuide to close on it.
function pauseGuideKeyRect() {
  const rk = pauseBtnRect || { x: W - 12 - SAFE.r - 38, y: 12 + SAFE.t, w: 38, h: 38 };
  return { x: rk.x - 8 - rk.w, y: rk.y, w: rk.w, h: rk.h, action: 'guide', cut: 8 };
}
// THE COURSE'S SKIP KEY (2026-11-05). A part that plays between a stage tap and the
// stage has a way past it: the pause key's own slab, left of PAUSE, in the spot the
// pause screen gives its '?' — so it is drawn only while the lane runs, never under
// the pause disc. qualSkipShown (70-update) says when; qualSkip what it does.
const QUAL_SKIP_LABEL = 'SKIP ▸';
const QUAL_SKIP_PX = 12;    // the label's size; the slab grows around it
let qualSkipRect = null;
function drawQualSkipKey() {
  qualSkipRect = null;
  if (state !== S.PLAY || replaying || !pauseBtnRect || !qualSkipShown()) return;
  ctx.save();
  ctx.font = '700 ' + QUAL_SKIP_PX + 'px Audiowide, system-ui';
  try { ctx.letterSpacing = '2px'; } catch (e) {}
  const w = Math.ceil(ctx.measureText(QUAL_SKIP_LABEL).width) + 24, h = pauseBtnRect.h;
  const r = { x: pauseBtnRect.x - 8 - w, y: pauseBtnRect.y, w, h, cut: 8 };
  qualSkipRect = r;
  techRect(r.x, r.y, w, h, 8);
  ctx.fillStyle = 'rgba(6,20,40,0.6)'; ctx.fill();
  ctx.strokeStyle = 'rgba(120,220,255,0.55)'; ctx.lineWidth = 1.5;
  techRect(r.x, r.y, w, h, 8); ctx.stroke();
  ctx.fillStyle = 'rgba(220,245,255,0.92)';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(QUAL_SKIP_LABEL, r.x + w / 2 + 1, r.y + h / 2 + 1);
  try { ctx.letterSpacing = '0px'; } catch (e) {}
  ctx.restore();
}

// level intro: title card + 3-2-1 countdown in the center while the ring forms
// — drawn as the frame's last pass so no rim/HUD layer can obscure the text
// the strip itself: tucked under the PAUSE key in the status corner, clear of
// the bore and of the intro card's centre column. Three bars keep time off the
// detected beat grid, so it reads as the soundtrack rather than another callout.
function drawNowPlaying() {
  if (npT >= NP_DUR || !npName || replaying) return;
  const a = Math.min(1, npT / 0.35) * clamp((NP_DUR - npT) / 0.9, 0, 1);
  if (a <= 0.01) return;
  const x = 12 + SAFE.l, y = 12 + SAFE.t + 46;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.font = '700 10px Audiowide, system-ui';
  try { ctx.letterSpacing = '1px'; } catch (e) {}
  const nw = Math.min(ctx.measureText(npName).width, W * 0.42);
  const h = 22, w = nw + 34;
  techRect(x, y, w, h, 6);
  ctx.fillStyle = 'rgba(6,20,40,0.55)'; ctx.fill();
  ctx.strokeStyle = 'rgba(120,220,255,0.35)'; ctx.lineWidth = 1;
  techRect(x, y, w, h, 6); ctx.stroke();
  // level meter — dead still when the music is off, so the strip never lies
  const on = settings.music && settings.musicVol > 0;
  const beat = beatPeriod > 0 ? time / beatPeriod : time * 2.2;
  for (let i = 0; i < 3; i++) {
    const lvl = on ? 0.35 + 0.65 * Math.abs(Math.sin((beat + i * 0.27) * Math.PI)) : 0.18;
    const bh = 10 * lvl;
    ctx.fillStyle = 'rgba(111,227,255,' + (on ? 0.9 : 0.35) + ')';
    ctx.fillRect(x + 9 + i * 4, y + h / 2 + 5 - bh, 2.5, bh);
  }
  ctx.fillStyle = 'rgba(224,246,255,0.92)';
  ctx.textAlign = 'left';
  ctx.fillText(npName, x + 25, y + h / 2 + 4, nw);
  try { ctx.letterSpacing = '0px'; } catch (e) {}
  ctx.restore();
}
// THE LAUNCH TOOLTIP: the one instruction, sat directly under the AWAITING RUNNER stamp so
// the status and the ask read as a single block. `yTop` is its upper edge — it centres
// itself half its own height below that, so the caller never has to know the font size.
//
// A NOTE ON THE COORDINATES, because I got this wrong once and it cost a round trip. This
// is a LANDSCAPE game: on a portrait-shaped viewport `resize()` sets ROT and paints the
// whole frame through a 90° transform, because the player turns the device. So game space
// IS screen space from the player's point of view, and no orientation branch belongs here.
// What LOOKS like the right-hand edge in a portrait screenshot is the top of the picture —
// rotate the image before judging any of this.
//
// (Corollary: isLandscape() is `W > H` on the game space and is therefore true in both
// device orientations. It is not the question anyone asking about orientation means.)
//
// It also carries the one-pad-down case. Two pads that each say READY on their own give no
// hint the game is waiting for them TOGETHER — the remaining way to be stuck here without
// knowing why.
function drawLaunchTip(a0, yTop) {
  const held = (padHold[0] ? 1 : 0) + (padHold[1] ? 1 : 0);
  // a controller has its own grip and no pad dots to aim at, so it gets told the grip
  // A controller no longer needs a pose taught — a stick moves its emitter and arms its
  // own pad — so the copy stops describing a grip and just says the lane is waiting.
  const lines = held === 1 ? ['ONE MORE', gpSeen ? 'BOTH STICKS' : 'BOTH PADS TOGETHER']
    : ['WARP LANE READY', 'TAKE THE CONTROLS TO START'];
  // TWO LINES, sized to the gap BETWEEN THE PAD DOTS — measured off the pads, not guessed
  // off a fraction of the frame. Sat under the stamp, the plate is at exactly the height
  // the dots live at, and one wide line ran its ends straight through both of them: the
  // instruction covering the target it points to. Narrow enough to pass between them, the
  // text can be half again as big as it was when it spanned the frame.
  const dL = dialCenter('L'), dR = dialCenter('R'), CLR = 52; // CLR ≈ the dot's halo
  const maxW = Math.max(120, (dR.x - dR.r - CLR) - (dL.x + dL.r + CLR));
  const px = Math.min(fitPx(lines[0], '800', Math.min(W * 0.034, 24), maxW, 11),
    fitPx(lines[1], '800', Math.min(W * 0.034, 24), maxW, 11));
  const breath = 0.82 + 0.18 * Math.sin(time * 3.2); // same clock as the pad dots
  const col = held === 1 ? '126,226,98' : '255,210,74';
  ctx.save();
  ctx.globalAlpha = a0;
  ctx.textAlign = 'center';
  ctx.font = '800 ' + px + 'px Audiowide, system-ui';
  try { ctx.letterSpacing = '3px'; } catch (e) {}
  const wid = Math.max(ctx.measureText(lines[0]).width, ctx.measureText(lines[1]).width);
  const gap = px * 1.5, halfW = wid / 2 + px * 0.7, halfH = gap * 0.5 + px * 0.66;
  const ax = W / 2, ay = yTop + halfH;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(ax - halfW, ay - halfH, halfW * 2, halfH * 2, 9);
  else ctx.rect(ax - halfW, ay - halfH, halfW * 2, halfH * 2);
  ctx.fillStyle = 'rgba(4,10,20,0.66)'; ctx.fill();
  ctx.strokeStyle = `rgba(${col},${(0.32 + breath * 0.3).toFixed(2)})`;
  ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = `rgba(${col},${(0.74 + breath * 0.26).toFixed(2)})`;
  ctx.shadowColor = `rgb(${col})`; ctx.shadowBlur = lowFX ? 0 : 12;
  ctx.fillText(lines[0], ax, ay - gap * 0.5 + px * 0.36);
  ctx.fillText(lines[1], ax, ay + gap * 0.5 + px * 0.36);
  ctx.shadowBlur = 0;
  try { ctx.letterSpacing = '0px'; } catch (e) {}
  ctx.textAlign = 'left';
  ctx.restore();
}
// ---------- thumb ghosts ----------
// THE WORDS WERE NOT ENOUGH. The parked gate has always said BOTH PADS TOGETHER
// and new players still sat on it: naming the pads does not tell a hand what to
// do. So it is demonstrated instead — two thumbs slide in from the edges, settle
// on the dots and press, on a loop, until the real ones arrive.
//
// A PATH SAMPLER, NOT A POSITION. Keyframes in, place-on-the-pad out. Teaching a
// sweep later is another keyframe list, not another system — which is the whole
// reason it is built this way rather than as two hard-coded tweens.
//
// Coordinates are game space. This is a landscape game painted through a 90°
// transform (see the note on drawLaunchTip), so there is no orientation branch
// here and there must never be one: dialCenter() already answers in the space
// the player sees.
const GHOST_CYCLE = 2.9;    // one enter → press → fade loop, seconds
const GHOST_STAGGER = 0.30; // the right thumb trails, so it reads as two hands not a mirror
// EXPERTS NEVER SEE IT. Someone who knows the grip has both thumbs down inside a
// second; the demonstration only surfaces for someone who is actually stuck.
const GHOST_DELAY = 1.4;
const GHOST_COL = '198,216,240'; // deliberately off the signal palette — a hand is not a game object

// { at, x, y, down, a } — `down` 0..1 is contact, `a` is opacity
//
// IT LANDS ON THE DOT, NOT THE MIDDLE. padDotXY is the same point drawPadPrompt
// breathes at, taken from there rather than recomputed. The pad centre belongs
// to the PULSE tap; a thumb demonstrated into the middle of the dial teaches the
// wrong gesture, and teaches it at the exact moment the player is copying.
function ghostKeysPlace(side) {
  const d = dialCenter(side);
  const g = padDotXY(d, side === 'L' ? 0 : 1);
  const from = side === 'L' ? -d.r * 2.4 : W + d.r * 2.4;
  const rise = d.r * 1.15; // arrives from below, the way a thumb actually comes up
  return [
    { at: 0.00, x: from, y: g.y + rise, down: 0, a: 0 },
    { at: 0.12, x: from, y: g.y + rise, down: 0, a: 1 },
    { at: 0.54, x: g.x,  y: g.y,        down: 0, a: 1 },
    { at: 0.66, x: g.x,  y: g.y,        down: 1, a: 1 },
    { at: 0.88, x: g.x,  y: g.y,        down: 1, a: 1 },
    { at: 1.00, x: g.x,  y: g.y,        down: 1, a: 0 }
  ];
}
function ghostSample(keys, u) {
  let i = 0;
  while (i < keys.length - 2 && u > keys[i + 1].at) i++;
  const a = keys[i], b = keys[i + 1];
  const span = Math.max(1e-4, b.at - a.at);
  const p = clamp((u - a.at) / span, 0, 1);
  const e = p * p * (3 - 2 * p); // smoothstep — a hand does not move linearly
  return {
    x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e,
    down: a.down + (b.down - a.down) * e,
    a: a.a + (b.a - a.a) * e
  };
}
// One thumb, outline only. An outline can sit directly on the dot it is pointing
// at without hiding it, which a filled hand cannot.
function drawThumbGhost(x, y, side, down, alpha, rad) {
  ctx.save();
  ctx.translate(x, y);
  // local +X trails back toward the hand: down-left for the left thumb, down-right
  // for the right. The tip (local -X) therefore points up onto the pad.
  ctx.rotate(side === 'L' ? Math.PI * 0.75 : Math.PI * 0.25);
  const press = 1 - down * 0.12; // the pad flattens very slightly under contact
  ctx.scale(press, press);
  // PARALLEL SIDES, and they stay that way. A thumb is a rounded-ended SHAFT
  // whose width barely changes from tip to knuckle; the tip is a semicircle of
  // the same width as the shaft and nothing narrows. Everything that tapered
  // read as a cone, and a waisted version — anatomically the more correct one,
  // since a real thumb does pinch at its joint — read as a mushroom. Both were
  // tried, both were worse. Do not reintroduce either.
  // The far end is squared and then hidden by the gradients below, so the shape
  // runs off toward a hand out of frame rather than stopping in mid-air.
  const R = rad, HW = R * 0.58, END = R * 2.6;
  ctx.beginPath();
  ctx.arc(0, 0, HW, Math.PI * 0.5, Math.PI * 1.5);            // the tip: a half-round of shaft width
  ctx.quadraticCurveTo(R * 0.9, -HW * 1.02, END, -HW * 1.10); // barely swells toward the hand
  ctx.lineTo(END, HW * 1.10);
  ctx.quadraticCurveTo(R * 0.9, HW * 1.02, 0, HW);
  ctx.closePath();
  const fade = (a) => {
    const g = ctx.createLinearGradient(-R * 0.56, 0, END, 0);
    g.addColorStop(0, `rgba(${GHOST_COL},${a})`);
    g.addColorStop(0.50, `rgba(${GHOST_COL},${a * 0.92})`);
    g.addColorStop(1, `rgba(${GHOST_COL},0)`);
    return g;
  };
  ctx.fillStyle = fade((0.26 + down * 0.14) * alpha);
  ctx.fill();
  // VOLUME. An even fill inside an outline reads as a paper cut-out however good
  // the silhouette is — the thing that makes it a finger is light falling ACROSS
  // it. One gradient perpendicular to the thumb's axis, clipped to the shape:
  // lit along the back, shadowed on the palm side where the form turns away.
  ctx.save();
  ctx.clip();
  const vg = ctx.createLinearGradient(0, -HW * 1.10, 0, HW * 1.10);
  vg.addColorStop(0, `rgba(255,255,255,${(0.20 * alpha).toFixed(3)})`);
  vg.addColorStop(0.42, `rgba(${GHOST_COL},${(0.05 * alpha).toFixed(3)})`);
  vg.addColorStop(1, `rgba(18,30,52,${(0.30 * alpha).toFixed(3)})`);
  ctx.fillStyle = vg;
  ctx.fillRect(-R * 1.2, -R * 1.4, END + R * 2.6, R * 3);
  ctx.restore();
  ctx.strokeStyle = fade((0.85 + down * 0.15) * alpha);
  ctx.lineWidth = 3;
  if (!lowFX) { ctx.shadowColor = `rgba(${GHOST_COL},0.5)`; ctx.shadowBlur = 9; } // (2026-10-10: the inner lowFX test could never be true here)
  ctx.stroke();
  ctx.shadowBlur = 0;
  // THE NAIL: a broad plate at the tip, covering most of the digit's width and
  // running well back from the end. A small inset one reads as a bead.
  //
  // THE HEART SHAPE IT USED TO HAVE WAS A TANGENT BUG, not a styling choice. Two
  // quadratics met head-on at the distal midpoint with opposing tangents, which
  // puts a CUSP exactly at the tip — a notch, and the eye reads a notch at the
  // top of a rounded plate as a heart. Cubics with matched tangents fix it:
  // vertical at the two x-extremes, horizontal at the two y-extremes, so every
  // join is smooth by construction and the free edge is one clean curve.
  //
  // No lunula. The half-moon at the base is real anatomy and it read as a stray
  // ring floating inside the plate — detail that survives a photograph does not
  // necessarily survive a 40px translucent overlay.
  const nW = HW * 0.70, nTip = -HW * 0.70, nBase = R * 0.56;
  const nMid = nTip + (nBase - nTip) * 0.42;  // widest point sits forward, as a nail's does
  ctx.beginPath();
  ctx.moveTo(nTip, 0);
  ctx.bezierCurveTo(nTip, -nW * 0.62, nMid - R * 0.16, -nW, nMid, -nW);
  ctx.bezierCurveTo(nBase - R * 0.16, -nW, nBase, -nW * 0.46, nBase, 0);
  ctx.bezierCurveTo(nBase, nW * 0.46, nBase - R * 0.16, nW, nMid, nW);
  ctx.bezierCurveTo(nMid - R * 0.16, nW, nTip, nW * 0.62, nTip, 0);
  ctx.closePath();
  ctx.fillStyle = `rgba(255,255,255,${(0.17 * alpha).toFixed(3)})`;
  ctx.fill();
  ctx.strokeStyle = `rgba(${GHOST_COL},${(0.95 * alpha).toFixed(3)})`;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  // the interphalangeal crease — where the thumb's one joint folds
  ctx.beginPath();
  ctx.moveTo(R * 1.28, -HW * 0.92);
  ctx.quadraticCurveTo(R * 1.46, 0, R * 1.28, HW * 0.92);
  ctx.strokeStyle = `rgba(${GHOST_COL},${(0.30 * alpha).toFixed(3)})`;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
  // contact bloom — the moment of the press, drawn unrotated so it stays a circle
  if (down > 0.01) {
    ctx.save();
    ctx.globalAlpha = alpha * (1 - down) * 0.9 + alpha * 0.25;
    ctx.strokeStyle = `rgba(${GHOST_COL},0.9)`;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, rad * (0.34 + down * 0.42), 0, TAU); ctx.stroke();
    ctx.restore();
  }
}
function drawThumbGhosts(a0) {
  // a controller has no pads to place a thumb on, and a stick arms its own side
  if (typeof gpDriving !== 'undefined' && gpDriving) return;
  if (typeof preT === 'undefined' || preT < GHOST_DELAY) return;
  const t = preT - GHOST_DELAY;
  for (let i = 0; i < 2; i++) {
    if (padHold[i]) continue;               // that thumb has arrived — its ghost has nothing left to say
    const side = i === 0 ? 'L' : 'R';
    const d = dialCenter(side);
    const u = ((t - i * GHOST_STAGGER) / GHOST_CYCLE) % 1;
    if (u < 0) continue;                    // the trailing thumb waits out its stagger
    const s = ghostSample(ghostKeysPlace(side), u);
    drawThumbGhost(s.x, s.y, side, s.down, s.a * a0, d.r * 0.86);
  }
}
// ---------- the drill ghost: a thumb that DRAGS ----------
// The launch gate demonstrates ARRIVING; this demonstrates the verb the whole
// game is played with. A thumb fades in on the pad where the carriage actually
// is, runs the rim the short way round to the mark, settles on it, and fades —
// on a loop, beside the arrow already drawn out on the ring.
//
// IT IS NOT AN ANALOGY. pointerAngle is atan2 about the pad centre and a landing
// touch names that bearing outright (60-input), so a thumb's angle on the rim IS
// its emitter's angle on the ring, one to one. The demonstration and the required
// motion are the same motion, at the same scale.
//
// It replaces the comet that used to lap this rim. Two things sweeping one circle
// is noise, and a lap that never stops says "turn" where a thumb that stops on
// the mark says "turn THIS far" — which is the part nobody was getting.
const DRAG_GHOST_DELAY = 1.1;  // grace before anyone is shown anything
const DRAG_GHOST_CYCLE = 2.4;  // fade in → sweep → settle on the mark → fade out
// The sweep, in the sampler's own currency: `x` carries PROGRESS ALONG THE ARC
// (0 = where the carriage is, 1 = the mark) rather than a screen coordinate, and
// y goes unused. One dimension, same keyframe machinery — which is exactly what
// the note over ghostKeysPlace promised the next lesson would cost.
//
// `down` is 1 throughout: a drag never leaves the glass. Only the launch gate's
// ghost has an approach to animate.
const GHOST_KEYS_DRAG = [
  { at: 0.00, x: 0, y: 0, down: 1, a: 0 },
  { at: 0.12, x: 0, y: 0, down: 1, a: 1 },
  { at: 0.62, x: 1, y: 0, down: 1, a: 1 },
  { at: 0.86, x: 1, y: 0, down: 1, a: 1 }, // holds on the mark — the destination has to read
  { at: 1.00, x: 1, y: 0, down: 1, a: 0 }
];
let dragGhost = [null, null];   // per node: { a, t0, from, gap, lap }
// Returns { u, from } while a demonstration is running, or null — which is the
// answer most of the time, and deliberately so.
function dragGhostState(i, target) {
  const gap = Math.abs(angDiff(target, nodes[i].angle));
  let s = dragGhost[i];
  if (!s || Math.abs(angDiff(s.a, target)) > 1e-3) {   // a new mark is a new lesson
    // the trailing pad is staggered, so two demonstrations read as two hands
    // rather than one mirrored animation
    dragGhost[i] = { a: target, t0: time + DRAG_GHOST_DELAY + i * GHOST_STAGGER, from: nodes[i].angle, gap, lap: -1 };
    return null;
  }
  // THEY ARE DOING IT. Any real progress toward the mark retires the ghost and
  // re-arms the grace, so this only ever surfaces for someone actually stuck —
  // the same rule the launch gate's GHOST_DELAY follows. Moving the WRONG way
  // does not reset it: that is precisely who the demonstration is for.
  if (gap < s.gap - 0.02) {
    s.gap = gap; s.t0 = time + DRAG_GHOST_DELAY; s.lap = -1;
    return null;
  }
  s.gap = Math.min(s.gap, gap);
  if (time < s.t0) return null;
  const lap = Math.floor((time - s.t0) / DRAG_GHOST_CYCLE);
  // RE-READ THE START ON EVERY LOOP, never per frame. Per frame, a partial drag
  // reshapes the path under the thumb and the ghost looks like it is fighting the
  // hand; latched forever, it goes on demonstrating a journey already half made.
  // Once a loop is the honest middle: each pass starts from wherever they left it.
  if (lap !== s.lap) { s.lap = lap; s.from = nodes[i].angle; }
  return { u: ((time - s.t0) % DRAG_GHOST_CYCLE) / DRAG_GHOST_CYCLE, from: s.from };
}
function drawTutDragGhost(i, target) {
  if (typeof gpDriving !== 'undefined' && gpDriving) return; // a stick is not a thumb
  const st = dragGhostState(i, target);
  if (!st) return;
  const side = i === 0 ? 'L' : 'R';
  const d = dialCenter(side);
  const s = ghostSample(GHOST_KEYS_DRAG, st.u);
  const sweep = angDiff(target, st.from);   // the short way round — the same call the ring's arrow makes,
  const a = st.from + sweep * s.x;          // so the pad and the ring can never point opposite ways
  ctx.save();
  // the wake: the ground already covered, so the gesture leaves a LINE and not
  // just a moving object — the part the comet did well, kept
  ctx.lineCap = 'round';
  ctx.strokeStyle = `rgba(${NODE_COLS[i]},${(0.38 * s.a).toFixed(2)})`;
  ctx.lineWidth = d.r * 0.05;
  ctx.beginPath(); ctx.arc(d.x, d.y, d.r, st.from, a, sweep < 0); ctx.stroke();
  ctx.restore();
  // Rides the rim at the pad's own radius, and does NOT rotate with the bearing:
  // the hand is off-frame and a thumb pivots from a knuckle — one that spun to
  // face its heading would read as a compass needle. Smaller than the gate's
  // ghost (0.86), because this pad is already carrying the drill's mark, its
  // bearing dot and its lock tick.
  drawThumbGhost(d.x + Math.cos(a) * d.r, d.y + Math.sin(a) * d.r, side, s.down, s.a * 0.9, d.r * 0.55);
}
// WARP CALIBRATING: the lock-on, drawn around the destination itself.
//
// The first WARP_CAL seconds after launch, before there is any corridor. A ring closes
// clockwise from twelve o'clock with a live percentage, so the thing the player is waiting
// on is the thing they are looking at — and when it completes, the lane resolves out of it.
// Held at 100% for WARP_CAL_HOLD while it fades, so the completion is legible instead of
// vanishing on the frame it lands.
//
// Drawn in the HUD pass rather than in the tunnel, so it sits over the bore the moment the
// bore appears (overlay text on top — the house rule).
function drawWarpCal() {
  if (!introLatch || introT >= WARP_CAL + WARP_CAL_HOLD) return;
  const g = geo(), far = ring(SPAWN_Z, g);
  const p = clamp(introT / WARP_CAL, 0, 1);
  const a0 = introT <= WARP_CAL ? 1 : 1 - (introT - WARP_CAL) / WARP_CAL_HOLD;
  const R = Math.max(26, Math.min(W, H) * 0.085);
  const done = p >= 1;
  const col = done ? '126,226,98' : '143,224,255';
  ctx.save();
  ctx.globalAlpha = a0;
  ctx.lineCap = 'butt';
  // the track, then the sweep over it
  ctx.strokeStyle = 'rgba(120,170,215,0.20)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(far.x, far.y, R, 0, TAU); ctx.stroke();
  const a1 = -Math.PI / 2, a2 = a1 + p * TAU;
  ctx.strokeStyle = `rgba(${col},0.95)`;
  ctx.lineWidth = 3.5;
  ctx.shadowColor = `rgb(${col})`; ctx.shadowBlur = lowFX ? 0 : 10;
  ctx.beginPath(); ctx.arc(far.x, far.y, R, a1, a2); ctx.stroke();
  ctx.shadowBlur = 0;
  // the leading head, so the sweep has a direction the eye can catch
  if (!done) {
    ctx.fillStyle = '#eafaff';
    ctx.beginPath(); ctx.arc(far.x + Math.cos(a2) * R, far.y + Math.sin(a2) * R, 3.2, 0, TAU); ctx.fill();
  }
  // four tick marks on the quarters — a gauge, not a spinner
  ctx.strokeStyle = `rgba(${col},0.5)`;
  ctx.lineWidth = 1.5;
  for (let k = 0; k < 4; k++) {
    const ta = a1 + k * Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(far.x + Math.cos(ta) * (R + 4), far.y + Math.sin(ta) * (R + 4));
    ctx.lineTo(far.x + Math.cos(ta) * (R + 8), far.y + Math.sin(ta) * (R + 8));
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = `rgba(${col},0.95)`;
  ctx.font = '700 11px Audiowide, system-ui';
  try { ctx.letterSpacing = '2px'; } catch (e) {}
  ctx.fillText(done ? 'LANE ACQUIRED' : 'WARP CALIBRATING', far.x, far.y - R - 16);
  try { ctx.letterSpacing = '0px'; } catch (e) {}
  ctx.font = '700 15px ui-monospace, Menlo, monospace';
  ctx.fillText(Math.round(p * 100) + '%', far.x, far.y + R + 24);
  ctx.textAlign = 'left';
  ctx.restore();
}
function drawIntroCard() {
  // A MISSION DISC OWNS ITS SCREEN. The disc and this card are one merged
  // pre-warp screen now (72-tick): the disc carries the identity and the ask,
  // the pads and ghosts carry the demonstration — the level title, the
  // AWAITING RUNNER stamp and the WARP LANE READY plate would all be saying it
  // again underneath. They return the moment the disc is gone: an unbriefed
  // start never shows a disc, and a lifted grip after the disc's release still
  // lands on the plain parked screen, plate and all.
  if (state === S.INFO) return;
  const L = LV || LEVELS[levelIdx];
  // PARKED: the boot has not started. introT is pinned at 0, so the card's own clock is
  // preT — it fades in off the disc release and then simply holds, with no out-fade,
  // because there is no schedule left to run. The route is what the player reads while
  // they decide to launch, so it stays up rather than flashing past.
  const parked = preLaunch();
  if (parked || introT < INTRO_DUR + 0.5) {
    const t = introT;
    ctx.textAlign = 'center';
    if (parked || t < INTRO_DUR) {
      // ONE fade-in clock across both halves. preT counts the parked wait and stops when
      // the boot starts; t counts the boot. Summed, they are monotonic — so the title does
      // not pop back to zero and re-fade on the frame the runner launches, which is what
      // reading `t` alone did.
      const inA = clamp((preT + t) / 0.5, 0, 1);
      const outA = parked ? 1 : clamp((INTRO_DUR - t) / 0.45, 0, 1);
      const scale = 0.85 + 0.15 * (1 - Math.pow(1 - inA, 3));
      ctx.save();
      ctx.translate(W / 2, H * 0.30);
      ctx.scale(scale, scale);
      ctx.globalAlpha = Math.min(inA, outA);
      try { ctx.letterSpacing = '6px'; } catch (e) {}
      const titleMaxW = ringChord(H * 0.30) / scale;
      ctx.fillStyle = 'rgba(200,235,255,0.85)'; ctx.font = '600 13px Audiowide, system-ui';
      ctx.fillText(endless ? 'SURVIVE' : qual ? 'TRAINING \u00b7 PART ' + qualPart : 'STAGE ' + lvNum(curLevelNo(levelIdx)), 0, -34);
      // the level IS its route: where the convoy forms up, and where it delivers
      const lname = curRouteName();
      const tpx = fitPx(lname, '800', Math.min(W * 0.055, 32), titleMaxW, 15);
      ctx.fillStyle = '#eafaff'; ctx.font = '800 ' + tpx + 'px Audiowide, system-ui';
      ctx.shadowColor = '#5fd7ff'; ctx.shadowBlur = lowFX ? 0 : 24;
      ctx.fillText(lname, 0, 0);
      ctx.shadowBlur = 0;
      try { ctx.letterSpacing = '0px'; } catch (e) {}
      // (the level's `hint` used to print here — "NEW THREAT: …" in pink under the route.
      //  Cut: on a parked frame whose whole job is one instruction it was a second thing
      //  demanding to be read, and it is the only place hint was ever shown, so nothing
      //  else needs it. The threat now teaches itself in the lane.)
      ctx.restore();
      // parked, the block drops a little: at 0.52 the stamp's cap height ran through the
      // destination, and the destination is the one thing this frame is built to present
      const ly = H * (parked ? 0.585 : 0.52);
      // CALIBRATION OWNS ITS OWN WINDOW, fade included. The readout the player is waiting on
      // is the ring around the destination, so the stage callout stands down rather than
      // stamping LOCKING ON LANE across it — and that has to cover WARP_CAL_HOLD too, or the
      // stamp lands on the ring's own LANE ACQUIRED and 100% while they are still on screen.
      if (introLatch && t < WARP_CAL + WARP_CAL_HOLD) { ctx.textAlign = 'left'; return; }
      // boot stage callouts, stamped like an ops console — no bounce, no chatter.
      // Stage 2 is PARKED (amber, breathing); 0→1→3 are the boot the hands set off. Stage 3
      // no longer gates anything — with the wait moved to the front it is the last beat
      // before control transfers.
      const stI = parked ? 2 : t >= INTRO_GATE ? 3 : t >= BOOT_LOCK ? 1 : 0;
      const stStart = [0, BOOT_LOCK, 0, INTRO_GATE][stI];
      const ct = t - stStart;
      const labels = ['LOCKING ON LANE', 'ACTIVATING EMITTERS', 'AWAITING RUNNER', 'CLEARED FOR RUN'];
      ctx.save();
      ctx.globalAlpha = parked ? (0.8 + Math.sin(time * 2.5) * 0.15) * inA : Math.min(1, ct / 0.06);
      const lcol = parked ? '#ffd24a' : '#8fe0ff';
      ctx.fillStyle = ct < 0.07 ? '#ffffff' : lcol; // one-flash stamp, then steady
      try { ctx.letterSpacing = '5px'; } catch (e) {}
      const bpx = fitPx(labels[stI], '700', Math.min(W * 0.032, 19), ringChord(H * 0.52, 90), 11);
      ctx.font = '700 ' + bpx + 'px Audiowide, system-ui';
      ctx.shadowColor = lcol; ctx.shadowBlur = lowFX ? 0 : 10;
      try { ctx.letterSpacing = '5px'; } catch (e) {}
      ctx.fillText(labels[stI], W / 2, ly + 8);
      const lw2 = ctx.measureText(labels[stI]).width;
      try { ctx.letterSpacing = '0px'; } catch (e) {}
      ctx.shadowBlur = 0;
      // targeting brackets framing the callout
      const bx = lw2 / 2 + 18, by = 15, arm = 7;
      ctx.strokeStyle = parked ? 'rgba(255,210,74,0.6)' : 'rgba(143,224,255,0.55)';
      ctx.lineWidth = 1.5;
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        ctx.beginPath();
        ctx.moveTo(W / 2 + sx * bx - sx * arm, ly + sy * by);
        ctx.lineTo(W / 2 + sx * bx, ly + sy * by);
        ctx.lineTo(W / 2 + sx * bx, ly + sy * by - sy * arm);
        ctx.stroke();
      }
      ctx.restore();
      // monospace status readout under the callout — data garnish, ops style
      let sub = '', subT = stStart;
      if (stI === 0) {
        // distance left to the dock, same motion law — but rebased onto the window this
        // readout is actually ON SCREEN for. Measured from t=0 it opened at 4.2M and had
        // nothing left to count, because calibration owns everything before 1.04s.
        const r0 = WARP_CAL + WARP_CAL_HOLD;
        const rp = clamp((t - r0) / Math.max(0.01, BOOT_LOCK - r0), 0, 1);
        const rngM = (1 - rp * rp * (3 - 2 * rp)) * 26;
        sub = 'RANGE ' + rngM.toFixed(1).padStart(5, '0') + ' M';
        subT = t; // live readout — never flash-stamps
      } else if (stI === 1) {
        if (t >= BOOT_ON) { sub = 'ALL SYSTEMS — ONLINE'; subT = BOOT_ON; }
        else if (t >= BOOT_LOCK + 0.3) { sub = 'CHARGING EMITTERS + CONSOLES'; subT = BOOT_LOCK + 0.3; }
        else sub = 'DOCK CONFIRMED';
      } else if (stI === 3) {
        // carried across the boundary rather than re-stamped: the systems came online at
        // BOOT_ON and nothing has changed since, so the readout should not blink
        sub = 'ALL SYSTEMS — ONLINE'; subT = BOOT_ON;
      }
      if (sub) {
        const sct = t - subT;
        ctx.globalAlpha = Math.min(1, sct / 0.05 + 0.4);
        ctx.fillStyle = sct < 0.07 ? 'rgba(235,250,255,0.95)' : 'rgba(150,200,235,0.75)';
        ctx.font = '600 12px ui-monospace, Menlo, monospace';
        ctx.fillText(sub + (Math.sin(time * 6) > 0 ? ' ▎' : '  '), W / 2, ly + 32);
      }
      // the ask sits under the AWAITING RUNNER stamp: 15 clears the callout's brackets,
      // 16 is the breathing room, and drawLaunchTip drops its own half-height below that
      if (parked) drawLaunchTip(inA, ly + 31);
    } else { // CONTROLS ACTIVE — the lane goes live (Lane Command says godspeed)
      const gt = (t - INTRO_DUR) / 0.6;
      ctx.save();
      ctx.translate(W / 2, H * 0.52);
      ctx.globalAlpha = 1 - gt * gt;
      ctx.fillStyle = gt < 0.1 ? '#ffffff' : '#7ee262';
      ctx.font = '800 ' + Math.min(W * 0.055, 34) + 'px Audiowide, system-ui';
      ctx.shadowColor = '#7ee262'; ctx.shadowBlur = lowFX ? 0 : 22;
      try { ctx.letterSpacing = (4 + gt * 6).toFixed(1) + 'px'; } catch (e) {}
      ctx.fillText('CONTROLS ACTIVE', 0, 14);
      try { ctx.letterSpacing = '0px'; } catch (e) {}
      ctx.shadowBlur = 0;
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }
}

// ---------- tutorial focus layer ----------
// THE ROLLING SHINE: the ready ring on a full pad. Nothing moves and nothing changes
// size; a bright head travels through a still shape instead. It replaced a bob-and-zoom
// pair that read as a cartoon (Gil, 2026-08-29). It rode the pulse lesson's hold until
// that lesson went (2026-11-05); it rides every full pad now (THE CHARGED SIDE, below).
const SHINE_TAIL = 12;   // segments the ring's head trails
const SHINE_SPAN = 1.4;  // radians the tail covers
// One descriptor of the live drill feeds both the pad ghosts and the lesson line, so
// the two aids cannot drift apart. Everything here is render-side; the only state is
// which lesson is showing, and that resets when a fresh tutorial starts (the tut
// object changes).
const TUT_LESSON = {
  move:   'SLIDE THE DIALS \u2014 RIDE THE RING',
  normal: 'HIT WITH ANY EMITTER',
  pair:   'TWO AT ONCE \u2014 ONE EACH',
  wall:   'DEAD ZONE \u2014 GO AROUND!',
  heavy:  'DOCK BOTH EMITTERS TOGETHER',
  line:   'COVER BOTH ENDS \u2014 ONE EACH',
  lock0:  'BLUE EMITTER ONLY',
  lock1:  'WHITE EMITTER ONLY',
  pickup: 'COLLECT THE POWER-UP',
  strip:  'RIDE THE GOLDEN STRIP'
};
const TUT_ACCENT = {
  move: '143,224,255', normal: '255,96,120', pair: '255,96,120', wall: '255,154,60',
  heavy: '143,224,255', line: '111,227,255', lock0: '95,150,255', lock1: '235,244,255',
  pickup: '255,210,74', strip: '255,210,74'
};
// THE BARRIER NET'S PLAN: which end each emitter takes. The emitter nearest EITHER end
// takes that end, and the other emitter takes the other one (Gil, 2026-10-09: "show each
// emitter its closest enemy on the arrow, and then show the other emitter the linked
// enemy"). It is fixed when the net is first seen and held until it resolves, so the
// arrows cannot swap ends while the thumbs move. The plan lives here, render-side, keyed
// by the net's lead end: nothing is written onto the sim's enemies.
const NET_ARROW_SPLIT = 0.035; // white's arrow rides this much inside blue's, × min(W, H)
const netPlans = new WeakMap();
function netAssign(en) {
  const lead = en.lineLead || !en.partner ? en : en.partner;
  const other = lead.partner;
  if (!other) return null;
  let p = netPlans.get(lead);
  if (!p) {
    const d = (i, x) => Math.abs(angDiff(nodes[i].angle, x.angle));
    let best = null;
    for (const [i, x] of [[0, lead], [0, other], [1, lead], [1, other]])
      if (!best || d(i, x) < d(best[0], best[1])) best = [i, x];
    const rest = best[1] === lead ? other : lead;
    p = best[0] === 0 ? [best[1], rest] : [rest, best[1]]; // [node 0's end, node 1's end]
    netPlans.set(lead, p);
  }
  return [p[0].angle, p[1].angle];
}
// THE PAIR'S SPLIT (2026-12-05): [node 0's red, node 1's red], whichever way costs the
// thumbs less travel. Render-side only, read fresh each frame; null once one is down.
function pairAssign(ten) {
  const m = ten && ten.mate && !ten.mate.dead && !ten.mate.resolved ? ten.mate : null;
  if (!m) return null;
  const d = (i, e) => Math.abs(angDiff(nodes[i].angle, e.angle));
  return d(0, ten) + d(1, m) <= d(0, m) + d(1, ten) ? [ten.angle, m.angle] : [m.angle, ten.angle];
}
let tutFocusRef = null;           // which tut object the lesson state belongs to
let tutLessonKind = null, tutLessonT0 = 0; // for the line's fade-in on change
let tutDescNow = null;            // this frame's descriptor, for drawDials to read
function tutFocusDesc(st, ten) {
  // a fresh tutorial is a fresh pupil: the lesson line and any half-run
  // demonstration both belong to the drill that started them
  if (tutFocusRef !== tut) { tutFocusRef = tut; tutLessonKind = null; dragGhost = [null, null]; }
  // what is being taught RIGHT NOW — the enemy knows best (queue drills like the
  // killer ride inside the 'normal' stage), then the stage's own card
  let kind = ten ? ten.tut : null;
  if (!kind && st.card === 'move' && tut.aim && tut.aim.targets) kind = 'move';
  if (!kind && tut.spawned === 'wall' && latches.length) kind = 'wall';
  if (!kind) return null;
  const ghosts = [];  // { i, a, col } — slots to mirror on the dials
  if (kind === 'move') {
    for (const t of tut.aim.targets) ghosts.push({ i: t.node, a: t.a, col: NODE_COLS[t.node] });
  } else if (ten) {
    if (kind === 'normal') {
      const i = nodes[0] === (Math.abs(angDiff(nodes[0].angle, ten.angle)) <
        Math.abs(angDiff(nodes[1].angle, ten.angle)) ? nodes[0] : nodes[1]) ? 0 : 1;
      ghosts.push({ i, a: ten.angle, col: NODE_COLS[i] });
    } else if (kind === 'pair') {
      // one red per emitter, by the cheaper of the two ways to split them (pairAssign);
      // once one is taken, the other is any emitter's, like a lone red
      const p = pairAssign(ten);
      if (p) ghosts.push({ i: 0, a: p[0], col: NODE_COLS[0] }, { i: 1, a: p[1], col: NODE_COLS[1] });
      else {
        const i = Math.abs(angDiff(nodes[0].angle, ten.angle)) < Math.abs(angDiff(nodes[1].angle, ten.angle)) ? 0 : 1;
        ghosts.push({ i, a: ten.angle, col: NODE_COLS[i] });
      }
    } else if (kind === 'heavy') {
      ghosts.push({ i: 0, a: ten.angle, col: NODE_COLS[0] }, { i: 1, a: ten.angle, col: NODE_COLS[1] });
    } else if (kind === 'line' && ten.partner) {
      // each pad takes the end the NET PLAN gives its emitter — the same plan, and the
      // same colours, the ring's arrows and parking spots use (netAssign)
      const plan = netAssign(ten);
      if (plan) ghosts.push({ i: 0, a: plan[0], col: NODE_COLS[0] }, { i: 1, a: plan[1], col: NODE_COLS[1] });
    } else if (kind === 'lock0' || kind === 'lock1') {
      const i = ten.lock;
      if (i === 0 || i === 1) ghosts.push({ i, a: ten.angle, col: NODE_COLS[i] });
    } else if (kind === 'pickup') {
      const i = Math.abs(angDiff(nodes[0].angle, ten.angle)) <
                Math.abs(angDiff(nodes[1].angle, ten.angle)) ? 0 : 1;
      ghosts.push({ i, a: ten.angle, col: '255,210,74' });
    } else if (kind === 'strip') {
      const kX = clamp(geo().hitZ - ten.z, 0, ten.len);
      const aS = stripAngle(ten, kX);
      const i = Math.abs(angDiff(nodes[0].angle, aS)) <
                Math.abs(angDiff(nodes[1].angle, aS)) ? 0 : 1;
      ghosts.push({ i, a: aS, col: '255,210,74' });
    }
    // the dead zone ghosts nothing — its drill is DODGE, and a ghost says "go here"
  }
  return { kind, ghosts };
}
// The ghost: the drill's slot ON THE DIAL, at the same bearing and in the same
// colour as its ring slot. Lands (solid + lock tick) when the node is inside the
// SAME tolerance the ring uses, so the two views can never disagree about "close".
function drawTutPadGhosts(desc) {
  for (const gh of desc.ghosts) {
    const d = dialCenter(gh.i === 0 ? 'L' : 'R');
    const TOLm = ARCFX.span * tolVis;
    const span = Math.max(0.22, TOLm);
    const on = nodes[gh.i].deadT <= 0 && Math.abs(angDiff(nodes[gh.i].angle, gh.a)) < TOLm;
    const puls = on ? 1 : 0.55 + 0.45 * Math.sin(time * 5);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(' + gh.col + ',' + (0.20 * puls).toFixed(2) + ')';
    ctx.lineWidth = d.r * 0.30;
    ctx.beginPath(); ctx.arc(d.x, d.y, d.r, gh.a - span, gh.a + span); ctx.stroke();
    ctx.strokeStyle = 'rgba(' + gh.col + ',' + ((on ? 0.95 : 0.7) * puls).toFixed(2) + ')';
    ctx.lineWidth = d.r * 0.10;
    ctx.beginPath(); ctx.arc(d.x, d.y, d.r, gh.a - span, gh.a + span); ctx.stroke();
    // the exact bearing, as a dot just outside the track — the "put it HERE"
    const mx = d.x + Math.cos(gh.a) * d.r * 1.22, my = d.y + Math.sin(gh.a) * d.r * 1.22;
    ctx.fillStyle = 'rgba(' + gh.col + ',' + (0.9 * puls).toFixed(2) + ')';
    ctx.beginPath(); ctx.arc(mx, my, d.r * 0.055 * (on ? 1.4 : 1), 0, TAU); ctx.fill();
    if (on) { // landed: a lock tick winds around the knob, same read as the ring's
      ctx.strokeStyle = 'rgba(' + gh.col + ',0.9)';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(d.x + Math.cos(gh.a) * d.r, d.y + Math.sin(gh.a) * d.r,
        d.r * 0.16, -Math.PI / 2, -Math.PI / 2 + TAU * 0.999); ctx.stroke();
    }
    ctx.restore();
  }
}
function drawTutLessonLine(desc, prefix) {
  const msg0 = TUT_LESSON[desc.kind];
  if (!msg0) return;
  const msg = prefix ? prefix + ' · ' + msg0 : msg0;
  if (tutLessonKind !== msg) { tutLessonKind = msg; tutLessonT0 = time; } // a new line fades in, WATCH → instruction included
  const a = Math.min(1, (time - tutLessonT0) / 0.35);
  const u = Math.min(W, H);
  const col = TUT_ACCENT[desc.kind] || '143,224,255';
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = '700 ' + Math.round(u * 0.030) + 'px Audiowide, system-ui';
  const y = H - Math.max(SAFE.b, 8) - u * 0.022;
  ctx.fillStyle = 'rgba(4,8,18,' + (0.55 * a).toFixed(2) + ')';
  const w2 = ctx.measureText(msg).width;
  roundRect(W / 2 - w2 / 2 - u * 0.018, y - u * 0.036, w2 + u * 0.036, u * 0.048, 6); ctx.fill();
  ctx.fillStyle = 'rgba(' + col + ',' + (0.95 * a).toFixed(2) + ')';
  ctx.fillText(msg, W / 2, y);
  ctx.restore();
  ctx.textAlign = 'left';
}
// M:SS for the lane clock. Ceiling, not floor: a lane with 0.4s left still has to
// be flown, and a readout that says 0 while traffic is inbound is the exact lie
// this whole clock exists to stop. Zero appears only when the lane is truly out.
function mmss(sec) {
  const t = Math.max(0, Math.ceil(sec));
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
}
function drawHUD(g) {
  const L = LV || LEVELS[levelIdx];
  const pad = 14;
  drawPulseSide(); // a full pad lights its side of the screen, under every gauge (THE CHARGED SIDE)

  // left curved bar: LEVEL PROGRESS (green, hugs the node ring like the mock)
  // radius is clamped so the arc tips + stroke casing always stay on screen —
  // on wide phones the unclamped radius pushed the tips past the top edge
  const bw2 = Math.max(9, Math.min(W, H) * 0.024);
  // tips ride lower (0.34π → 0.28π) so the arcs can sit farther out without
  // clipping the screen edge — clear breathing room between bar and ring
  const ELEV = Math.PI * 0.28;
  const barR = Math.min(g.nodeR + Math.min(W, H) * 0.125, (H / 2 - bw2 - 8) / Math.sin(ELEV));
  const aL0 = Math.PI * 1.06, aL1 = Math.PI + ELEV; // lower-left → upper-left
  // THE GAUGES ARE CONSOLE HARDWARE. They come up on the SAME ramp as the pads, so the
  // whole assembly — ring, arcs, consoles, gauges — powers on as one machine. Parked,
  // there is nothing to hang them on, and a full integrity bar lit over an empty cockpit
  // was by some distance the loudest thing in a frame meant to be stars and a planet.
  //
  // preLaunch FIRST: it is true in S.PLAY, S.PAUSE and S.INFO alike, and the pre-run
  // mission disc is the pre-warp screen now — the arcs must not hang over it any more
  // than over the plain parked lane. The old order asked "which state" before asking
  // "is a run armed", so S.INFO fell into the everything-else 1 and the disc screen
  // wore a lit progress bar over a lane that had not moved. Mid-run cards still read
  // 1 through the state line, exactly as before.
  const gaugeA = preLaunch() ? 0
    : (state !== S.PLAY && state !== S.PAUSE) ? 1
    : introT < INTRO_DUR ? clamp((introT - BOOT_LOCK) / (BOOT_ON - BOOT_LOCK), 0, 1) : 1;
  // THE GAUGES ARRIVE, THEY DO NOT APPEAR. The power ramp used to be alpha alone —
  // hardware fading in place reads as a screen element, not as a thing being raised.
  // Each arc rides a small diagonal slide during the same ramp: in from its own upper
  // outboard corner, settling down onto the ring as the alpha lands. Eased out, so
  // the movement is over before the eye can measure it; zero everywhere but the boot
  // (gaugeA is 0 or 1 there), so replays, cards and the report are byte-identical.
  const gIn = 1 - Math.pow(1 - gaugeA, 3);
  const gs = Math.min(W, H) * 0.035 * (1 - gIn);
  ctx.save();
  ctx.globalAlpha = gaugeA;
  ctx.lineCap = 'round';
  ctx.save();
  ctx.translate(-gs, -gs * 0.7); // the left arc's diagonal: in from the upper left
  ctx.strokeStyle = 'rgba(240,250,255,0.85)'; ctx.lineWidth = bw2 + 5;
  ctx.beginPath(); ctx.arc(g.cx, g.cy, barR, aL0, aL1); ctx.stroke();
  ctx.strokeStyle = '#050a12'; ctx.lineWidth = bw2 + 2;
  ctx.beginPath(); ctx.arc(g.cx, g.cy, barR, aL0, aL1); ctx.stroke();
  // left arc: level progress · the next surge in free flow · CORE health during the
  // duel — or, while watching a replay, the run's position (it doubles as the scrub bar)
  // the campaign fill divides by the LANE CLOCK, never by L.duration — duration is
  // where spawning stops, and a bar that filled there sat pinned at 100% while the
  // last wave was still inbound. laneEndShow is the same number the countdown below
  // prints, so the picture and the digits are one reading.
  //
  // FREE FLOW HAS NO END, SO THE GAUGE COUNTS TO THE NEXT SURGE. It used to divide by
  // the 150s spice ramp: it filled once, pinned at 100%, and from 2.5 minutes on it
  // pointed at nothing for the rest of the run. Endless and weekly both have exactly
  // one scheduled event — the step-up every SURGE_EVERY seconds — so the bar tracks
  // THAT and recycles on each one. Same shape as a lane: the fill runs to the mark,
  // the digits count down to it. Draw only; the sim reads none of this.
  const prog = replaying ? clamp(tracePlay ? tracePlay.i / Math.max(1, replayMeta.total) : 1, 0, 1)
    : boss ? clamp(boss.hp / boss.maxHp, 0, 1)
    : endless ? clamp(1 - surgeToNext(levelT) / SURGE_EVERY, 0, 1)
    : tut ? courseProg() // the qualification course: lessons done over lessons
    : clamp(levelT / Math.max(0.001, laneEndShow || L.duration), 0, 1);
  if (prog > 0.005) {
    const aEnd = aL0 + (aL1 - aL0) * prog;
    ctx.strokeStyle = boss ? '#d465ff' : endless ? '#ff9a3c' : '#7ee262';
    ctx.lineWidth = bw2 - 4;
    ctx.beginPath(); ctx.arc(g.cx, g.cy, barR, aL0, aEnd); ctx.stroke();
    if (!boss) { // directional filler: chevrons march toward the tip — forward
      const hw2 = (bw2 - 4) / 2;
      ctx.save();
      ctx.beginPath();
      ctx.arc(g.cx, g.cy, barR + hw2, aL0, aEnd);
      ctx.arc(g.cx, g.cy, barR - hw2, aEnd, aL0, true);
      ctx.closePath(); ctx.clip();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      const da = 0.05, cw3 = 0.024;               // spacing + chevron depth (rad)
      for (let a2 = aL0 + (time * 0.22) % da; a2 < aEnd + cw3; a2 += da) {
        ctx.beginPath();                          // apex leads, arms trail behind
        ctx.moveTo(g.cx + Math.cos(a2 - cw3) * (barR + hw2 * 0.7), g.cy + Math.sin(a2 - cw3) * (barR + hw2 * 0.7));
        ctx.lineTo(g.cx + Math.cos(a2) * barR, g.cy + Math.sin(a2) * barR);
        ctx.lineTo(g.cx + Math.cos(a2 - cw3) * (barR - hw2 * 0.7), g.cy + Math.sin(a2 - cw3) * (barR - hw2 * 0.7));
        ctx.stroke();
      }
      ctx.restore();
      // glowing head at the fill's leading edge, breathing
      const hx3 = g.cx + Math.cos(aEnd) * barR, hy3 = g.cy + Math.sin(aEnd) * barR;
      const hcol = endless ? '255,154,60' : '126,226,98';
      const hp2 = 0.5 + 0.25 * Math.sin(time * 5);
      const hg3 = ctx.createRadialGradient(hx3, hy3, 0, hx3, hy3, bw2 * 1.15);
      hg3.addColorStop(0, `rgba(255,255,255,${hp2.toFixed(2)})`);
      hg3.addColorStop(0.45, `rgba(${hcol},${(hp2 * 0.7).toFixed(2)})`);
      hg3.addColorStop(1, `rgba(${hcol},0)`);
      ctx.fillStyle = hg3;
      ctx.beginPath(); ctx.arc(hx3, hy3, bw2 * 1.15, 0, TAU); ctx.fill();
    }
  }

  // replay: this arc IS the scrub bar — expose its geometry + draw a grab knob
  if (replaying) {
    replayArc = { cx: g.cx, cy: g.cy, r: barR, a0: aL0, a1: aL1, bw: bw2 };
    const ka = aL0 + (aL1 - aL0) * prog, kx = g.cx + Math.cos(ka) * barR, ky = g.cy + Math.sin(ka) * barR;
    const kr = replayScrub ? 12 : 9;
    ctx.fillStyle = '#eaf6ff'; ctx.beginPath(); ctx.arc(kx, ky, kr, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(140,220,255,0.95)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(kx, ky, kr, 0, TAU); ctx.stroke();
  }

  // THE READOUT RIDES THE HEAD. A driver reads a gauge and its needle in one look,
  // so the number travels with the fill instead of parking in a corner — and it
  // divides by the same laneEndShow the fill does, so the two can never disagree.
  //
  // Three things stand here, one at a time:
  //   the duel   → PULSES landed over needed, the only progress a duel has
  //   a replay   → the trace's own seconds, riding the scrub knob like a scrubber
  //   a lane     → seconds until the lane is out, zero on LANE SECURED
  //   free flow  → seconds until the next surge, the one event the run schedules
  // SURGE IN covers both halves of the ramp. Up to surge 6 the step-up is speed; past
  // it the step-up presses density instead. Both are announced as a SURGE, so one
  // caption names the mark and the big centre digits say which kind is landing.
  //
  // ONE WORD, EVERY LANE. A boss lane's timed half runs out into the leech rather than
  // into open space, and CONTACT was drafted for exactly that case. Gil cut it on
  // 2026-08-28: LANE OUT stands on stage 08 too. The five machines carry five names, so
  // no second word covers them all, and a word the player meets once per contract buys
  // less than a countdown that means the same thing everywhere. What arrives at zero is
  // said by the arrival itself — the ceremony, the bark, and the readout's own handover
  // to PULSES on the very next frame.
  const clk = replaying
      ? { n: mmss((replayMeta.total - (tracePlay ? tracePlay.i : replayMeta.total)) * SIM_DT), l: 'REMAINING', c: '#eaf6ff' }
    : boss ? { n: (boss.maxHp - boss.hp) + '/' + boss.maxHp, l: 'PULSES', c: '#e8b5ff' }
    : endless ? { n: mmss(surgeToNext(levelT)), l: 'SURGE IN', c: '#ffc27a' }
    : tut ? { n: Math.min(tut.stage + 1, courseLessons()) + '/' + courseLessons(), l: 'LESSON', c: '#bff5a8' }
    : !laneEndShow ? null
    : { n: mmss(laneEndShow - levelT), l: 'LANE OUT', c: '#bff5a8' };
  if (clk) {
    const ka2 = aL0 + (aL1 - aL0) * prog, off = bw2 * 0.9 + 26;
    const bx = g.cx + Math.cos(ka2) * (barR + off), by = g.cy + Math.sin(ka2) * (barR + off);
    // A CLIPPED READOUT TRADES HEIGHT FOR WIDTH. The arc's upper tip rides close to
    // the screen edge on a short viewport, and a plain vertical clamp there drops the
    // block straight back onto the fill it is meant to label. So whatever the top
    // edge takes off the Y, the block gives itself back in X — it slides further
    // outboard instead of onto the bar, and stays legible at every fill.
    const yTop = SAFE.t + 26, push = Math.max(0, yTop - by);
    const tx = clamp(bx - push * 0.9, SAFE.l + 36, W - SAFE.r - 36);
    const ty = clamp(by, yTop, H - SAFE.b - 18);
    ctx.textAlign = 'center';
    ctx.font = '700 17px Audiowide, system-ui';
    ctx.fillStyle = 'rgba(5,10,18,0.6)';
    ctx.fillText(clk.n, tx + 1, ty + 1); // a hair of shadow — the lane behind it is bright
    ctx.fillStyle = clk.c;
    ctx.fillText(clk.n, tx, ty);
    // the caption sits ABOVE the number, on the far side from the arc — under it, it
    // lay across the fill at both ends of the sweep
    ctx.font = '600 8px Audiowide, system-ui';
    ctx.fillStyle = 'rgba(5,10,18,0.6)';
    ctx.fillText(clk.l, tx + 1, ty - 13);
    ctx.fillStyle = 'rgba(255,255,255,0.62)';
    ctx.fillText(clk.l, tx, ty - 14);
    ctx.textAlign = 'left';
  }
  ctx.restore(); // end of the left arc's slide

  // right curved bar: 4 life blocks — or a continuous hitpoint bar during the
  // duel. Wears the SAME casing + capsule ends as the progress bar across the
  // bore (same length, same edge radius); only the seams inside stay flat.
  const aR0 = -Math.PI * 0.06, aR1 = -ELEV; // mirrored: lower-right → upper-right
  ctx.save();
  ctx.translate(gs, -gs * 0.7); // the right arc mirrors the slide: in from the upper right
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(240,250,255,0.85)'; ctx.lineWidth = bw2 + 5;
  ctx.beginPath(); ctx.arc(g.cx, g.cy, barR, aR1, aR0); ctx.stroke();
  ctx.strokeStyle = '#050a12'; ctx.lineWidth = bw2 + 2;
  ctx.beginPath(); ctx.arc(g.cx, g.cy, barR, aR1, aR0); ctx.stroke();
  if (boss) {
    const hpF = clamp(integrity / 100, 0, 1);
    if (hpF > 0.005) {
      ctx.strokeStyle = hpF > 0.5 ? '#7ee262' : hpF > 0.25 ? '#ffb340' : '#ff4a5e';
      ctx.lineWidth = bw2 - 4;
      ctx.beginPath(); ctx.arc(g.cx, g.cy, barR, aR0 - (aR0 - aR1) * hpF, aR0); ctx.stroke();
    }
  } else {
    const MAXM = 4, blocksLeft = Math.max(0, Math.ceil(integrity / 25));
    const span = (aR0 - aR1) / MAXM, gap2 = span * 0.07; // thin seams keep them reading as one bar
    const blockCol = i => i < blocksLeft ? '#8fc7ff' : '#0c1626'; // opaque, so caps overlap invisibly
    ctx.lineCap = 'butt';
    ctx.lineWidth = bw2 - 4;
    for (let i = 0; i < MAXM; i++) {
      const s0 = aR0 - (i + 1) * span + (i === MAXM - 1 ? 0 : gap2 / 2);
      const s1 = aR0 - i * span - (i === 0 ? 0 : gap2 / 2);
      ctx.strokeStyle = blockCol(i);
      ctx.beginPath(); ctx.arc(g.cx, g.cy, barR, s0, s1); ctx.stroke();
    }
    // capsule tips: only the whole bar's two ends are rounded, seams stay flat
    ctx.lineCap = 'round';
    for (const [ea, i] of [[aR0, 0], [aR1, MAXM - 1]]) {
      ctx.strokeStyle = blockCol(i);
      ctx.beginPath(); ctx.arc(g.cx, g.cy, barR, ea - 0.0004, ea + 0.0004); ctx.stroke();
    }
  }
  ctx.restore(); // end of the right arc's slide
  ctx.restore(); // end of the gauge assembly's power-up alpha
  ctx.lineCap = 'round';

  // score (right) — suppressed while watching a replay; drawReplayChrome owns the
  // right side there (live score + the run's stat panel).
  // CONSOLE HARDWARE TOO (F-008 correction): a zero lit over a parked ship is the
  // same lie the full integrity bar was. The readout rides the gauges' own power
  // ramp and diagonal — hidden on the whole pre-warp screen, in from the upper
  // right with the stability arc when the warp starts. The PAUSE key below stays
  // out of this block on purpose: it is chrome, not hardware, and the parked
  // screen still needs it.
  //
  // …and the readout now starts BELOW that key. PAUSE moved into this corner on
  // 2026-08-30, and H*0.12 alone put the number straight through it on a short
  // landscape window. The floor is the key's own bottom edge plus a gap, so the
  // column only moves on the viewports where it had to.
  ctx.save();
  ctx.globalAlpha = gaugeA;
  ctx.translate(gs, -gs * 0.7);
  const sy = Math.max(H * 0.12, 12 + SAFE.t + 38 + 16);
  if (!replaying && assist) {
    // the assisted lane flies without a score — the tag stands where the
    // number would, so nobody hunts the HUD for missing points
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(140,210,255,0.85)'; ctx.font = '700 13px Audiowide, system-ui';
    ctx.fillText('LANE ASSIST', W - pad - SAFE.r, sy + 8);
    ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.font = '600 9px Audiowide, system-ui';
    ctx.fillText('NO SCORE', W - pad - SAFE.r, sy + 22);
    ctx.textAlign = 'left';
  } else if (!replaying) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd24a'; ctx.font = '700 20px Audiowide, system-ui';
    ctx.fillText(score.toLocaleString(), W - pad - SAFE.r, sy + 8);
    ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.font = '600 10px Audiowide, system-ui';
    ctx.fillText('SCORE', W - pad - SAFE.r, sy + 24);
    if (combo >= 3) {
      ctx.fillStyle = '#ffd24a'; ctx.font = '700 14px Audiowide, system-ui';
      ctx.fillText('COMBO x' + scoreMul(), W - pad - SAFE.r, sy + 48);
    }
    const mm = mutMul();
    if (mm > 1) {
      ctx.fillStyle = 'rgba(255,210,74,0.85)'; ctx.font = '700 11px Audiowide, system-ui';
      ctx.fillText('MODIFIERS ×' + (Math.round(mm * 100) / 100), W - pad - SAFE.r, sy + 66);
    }
    ctx.textAlign = 'left';
  }
  ctx.restore(); // end of the score readout's power-up ramp

  // while watching a replay the whole HUD-corner is replay chrome (EXIT top-right,
  // transport left, scrub bottom); otherwise the normal PAUSE button.
  // IT LIVES TOP-RIGHT. Gil's call 2026-08-30: BACK owns the top-left corner on
  // every screen in the game, so PAUSE owns the top-right one. See discBackRect
  // just below, 93-board.js and 92-guide.js — all four moved together.
  if (replaying) {
    pauseBtnRect = null;
    drawReplayChrome();
  } else {
    pauseBtnRect = { x: W - 12 - SAFE.r - 38, y: 12 + SAFE.t, w: 38, h: 38 };
    drawPauseKey(pauseBtnRect, state === S.PAUSE);
  }
  drawQualSkipKey();

  // H-07: BACK off the pre-warp disc — a left-arrow, TOP-LEFT, bound to B. Only on
  // the briefed pre-warp screen; every other S.INFO card is dismissed, not exited.
  // Top-left is the game's one back corner as of 2026-08-30; PAUSE took the right.
  discBackRect = null;
  if (state === S.INFO && preLaunch()) {
    const bw = 38, bh2 = 38;
    discBackRect = { x: 12 + SAFE.l, y: 12 + SAFE.t, w: bw, h: bh2 };
    techRect(discBackRect.x, discBackRect.y, bw, bh2, 8);
    ctx.fillStyle = 'rgba(6,20,40,0.6)'; ctx.fill();
    ctx.strokeStyle = 'rgba(120,220,255,0.55)'; ctx.lineWidth = 1.5;
    techRect(discBackRect.x, discBackRect.y, bw, bh2, 8); ctx.stroke();
    const cx3 = discBackRect.x + bw / 2, cy3 = discBackRect.y + bh2 / 2;
    ctx.strokeStyle = 'rgba(220,245,255,0.92)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx3 + 7, cy3); ctx.lineTo(cx3 - 7, cy3);                                  // shaft
    ctx.moveTo(cx3 - 2, cy3 - 6); ctx.lineTo(cx3 - 8, cy3); ctx.lineTo(cx3 - 2, cy3 + 6); // head
    ctx.stroke();
    ctx.lineCap = 'butt';
  }

  // resume countdown after unpausing
  if (resumeHold > 0) {
    const d2 = Math.max(1, Math.ceil(resumeHold / 0.3));
    ctx.textAlign = 'center';
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = '#ffd24a';
    ctx.font = '800 ' + Math.min(W * 0.08, 46) + 'px Audiowide, system-ui';
    ctx.shadowColor = '#ffd24a'; ctx.shadowBlur = lowFX ? 0 : 20;
    ctx.fillText(d2, W / 2, H * 0.45);
    ctx.shadowBlur = 0; ctx.globalAlpha = 1; ctx.textAlign = 'left';
  }

  // active power-up chips (top center) — each chip sizes to its own label;
  // an armed shield rides the row too (cyan, no timer: it waits, not ticks)
  const chips = Object.keys(fx).filter(k => fx[k] > 0)
    .map(k => ({ label: PICKUPS[k].label, frac: clamp(fx[k] / PICKUPS[k].dur, 0, 1) }));
  if (shieldCharge > 0) chips.unshift({ label: 'SHIELD ARMED', cyan: true });
  if (chips.length) {
    ctx.font = '700 10px Audiowide, system-ui';
    const cws = chips.map(c => Math.ceil(ctx.measureText(c.label).width) + 18);
    let x0 = W / 2 - (cws.reduce((a, b) => a + b, 0) + (chips.length - 1) * 8) / 2;
    chips.forEach((c, i) => {
      const cw = cws[i], chh = 20;
      const y0 = 14 + SAFE.t;
      techRect(x0, y0, cw, chh, 6);
      ctx.fillStyle = c.cyan ? 'rgba(8,38,58,0.65)' : 'rgba(60,40,5,0.65)'; ctx.fill();
      ctx.strokeStyle = c.cyan ? 'rgba(143,224,255,0.8)' : 'rgba(255,210,74,0.8)'; ctx.lineWidth = 1;
      techRect(x0, y0, cw, chh, 6); ctx.stroke();
      ctx.fillStyle = c.cyan ? '#d9f2ff' : '#ffe9b0'; ctx.textAlign = 'left';
      ctx.fillText(c.label, x0 + 9, y0 + 14);
      if (c.frac !== undefined) {
        ctx.fillStyle = 'rgba(255,210,74,0.9)';
        ctx.fillRect(x0, y0 + chh + 3, cw * c.frac, 2);
      }
      x0 += cw + 8;
    });
  }

  // intercepted transmission ticker — voices on the line you're guarding.
  // H-32: a BROADCAST SUBTITLE — the speaker tag stands on its own line and the
  // message takes the whole chord beneath it, wrapped on word gaps. The old form
  // packed chip + message into ONE chord: the fitter shrank everything to 8-10px
  // and the chip's border sat 1px off the first glyph, so every bark read
  // cramped and glued to its title. Stacked, the message holds 13px.
  if (commCur && state === S.PLAY) {
    const SPK = SPKCOL; // speaker colors come with the campaign package
    const label = '\u00bb ' + commCur.s;
    // the fade-out must END at barkHold, where the tick retires the line — a
    // hard-coded 6 here once outlived a hold of 4, so every bark cut at full
    // alpha and the authored fade never played
    const fade = commT < 0.2 ? commT / 0.2 : clamp((barkHold - commT) / 0.8, 0, 1);
    ctx.save();
    ctx.globalAlpha = Math.min(1, fade);
    ctx.textAlign = 'left';
    const spkCol = SPK[commCur.s] || '160,215,255';
    // No portrait tile: only two of seven speakers ever had their own face, so the
    // rest wore haulage's suit and the tile said less than the name chip does.
    const tagY = Math.max(14 + SAFE.t + 32, H * 0.15); // tag baseline, inside the bore
    ctx.font = '700 9px Audiowide, system-ui';
    try { ctx.letterSpacing = '2px'; } catch (e) {}
    const lw2 = ctx.measureText(label).width;
    ctx.fillStyle = `rgba(${spkCol},0.16)`;
    roundRect(W / 2 - lw2 / 2 - 9, tagY - 12, lw2 + 18, 17, 5); ctx.fill();
    ctx.strokeStyle = `rgba(${spkCol},0.55)`; ctx.lineWidth = 1;
    roundRect(W / 2 - lw2 / 2 - 9, tagY - 12, lw2 + 18, 17, 5); ctx.stroke();
    ctx.fillStyle = `rgba(${spkCol},0.95)`;
    ctx.fillText(label, W / 2 - lw2 / 2, tagY + 1);
    try { ctx.letterSpacing = '0px'; } catch (e) {}
    // the message: word-wrapped to the chord at each row's own y. 13px unless a
    // long line forces smaller; two rows normally, three only at the 10px floor.
    // (letterSpacing is reset above, so charXs's font-keyed cache stays honest)
    const LH = 16, y1 = tagY + 18;
    const wrapRows = (max) => {
      const rows = []; let line = '';
      for (const w2 of commCur.m.split(' ')) {
        const cand = line ? line + ' ' + w2 : w2;
        if (ctx.measureText(cand).width <= ringChord(y1 + rows.length * LH, 26)) { line = cand; continue; }
        if (line) rows.push(line);
        line = w2;
        if (rows.length >= max) return null; // this size needs too many rows
      }
      if (line) rows.push(line);
      return rows.length > max ? null : rows;
    };
    let rows = null;
    for (let mfz = 13; !rows && mfz >= 10; mfz--) {
      ctx.font = '500 ' + mfz + 'px Audiowide, system-ui';
      rows = wrapRows(mfz > 10 ? 2 : 3);
    }
    if (!rows) rows = [commCur.m]; // pathological unbreakable line: draw it anyway
    // the glyphs arrive on the briefing's own fade (H-20), the one voice all
    // resolving text shares. No lead: a bark is live comms. The stagger index
    // runs on through the wrap, so a wrapped line still reads as one breath.
    let j0 = 0, lastA = -1;
    for (let r2 = 0; r2 < rows.length; r2++) {
      const row = rows[r2], yr = y1 + r2 * LH;
      const xs = charXs(row, ctx.font);
      const rx0 = W / 2 - xs[row.length] / 2;
      for (let j = 0; j < row.length; j++) {
        const a = clamp((commT - (j0 + j) * LINE_STAGGER) / LINE_FADE, 0, 1);
        if (a < 0.005 || row[j] === ' ') continue;
        const q = Math.round(a * 20) / 20;
        if (q !== lastA) { ctx.fillStyle = 'rgba(200,235,255,' + (0.92 * q).toFixed(3) + ')'; lastA = q; }
        ctx.fillText(row[j], rx0 + xs[j], yr);
      }
      j0 += row.length + 1; // the swallowed break space keeps the cadence
    }
    ctx.restore();
  }

  // surge countdown: the header holds, the digits slam in beneath it
  if (endless && !boss && state === S.PLAY) {
    const surge = surgeIdx(levelT);
    const toNext = surgeToNext(levelT);
    if (toNext <= 4.2 && toNext > 0) {
      const cnt = Math.ceil(toNext);
      const ct = 1 - (toNext - Math.floor(toNext)); // 0..1 through the current second
      const pop = 1.6 - 0.6 * Math.min(ct / 0.25, 1);
      const al = ct < 0.12 ? ct / 0.12 : 1;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,154,60,0.92)';
      try { ctx.letterSpacing = '4px'; } catch (e) {}
      // surges past 6 press density, not speed — the header says which is coming
      const hdr = surge >= 6 ? 'PRESSURE RISING' : 'SPEEDING UP';
      ctx.font = '700 ' + fitPx(hdr, '700', 14, ringChord(H * 0.24, 60), 10) + 'px Audiowide, system-ui';
      ctx.fillText(hdr, W / 2, H * 0.24);
      try { ctx.letterSpacing = '0px'; } catch (e) {}
      ctx.translate(W / 2, H * 0.36);
      ctx.scale(pop, pop);
      ctx.globalAlpha = al;
      ctx.fillStyle = '#ffd24a';
      ctx.font = '800 42px Audiowide, system-ui';
      ctx.shadowColor = '#ff9a3c'; ctx.shadowBlur = lowFX ? 0 : 20;
      ctx.fillText(cnt, 0, 14);
      ctx.shadowBlur = 0;
      ctx.restore();
      ctx.textAlign = 'left';
    }
  }

  // qualification guides — the arrows do ALL the teaching, no captions
  // (held until the boot ceremony hands over the controls)
  // FIRST CONTACT WITH ARMOR, outside the drill. The campaign lane that
  // INTRODUCES heavies re-teaches the dock exactly where it first bites: the
  // run's FIRST heavy wears the qualification's own guides — both arrows, the
  // split dock spot, the words — until it resolves, and only while the lane
  // is still unsecured (stars 0). Draw-only: the sim never reads any of it.
  if (!tut && !endless && !qual && levelIdx >= 0 && introT >= INTRO_DUR
      && PROG && PROG.stars && PROG.stars[levelIdx] === 0
      && levelIdx === LEVELS.findIndex(l => (l.heavies || 0) > 0)) {
    if (heavyCue === null) {
      const hv = enemies.find(e => e.type === 'heavy' && !e.dead && !e.resolved && !e.failed);
      if (hv) heavyCue = hv;
    } else if (heavyCue !== 'done' && (heavyCue.dead || heavyCue.resolved || heavyCue.failed)) heavyCue = 'done';
    if (heavyCue && heavyCue !== 'done') {
      drawGuideArc(nodes[0], heavyCue.angle); drawGuideArc(nodes[1], heavyCue.angle);
      drawDockSpot(heavyCue.angle);
      drawRideLabel('USE BOTH EMITTERS', heavyCue, '#8fe0ff');
    }
  }
  tutDescNow = null; // stale ghosts must not survive the drill that made them
  if (tut && tut.stage >= 0 && introT >= INTRO_DUR) {
    const st = tutStage();
    if (st.card === 'done') drawQualCeremony(tut.t);
    // (No stage banner. Each drill used to announce itself in a stack of text
    // across the CENTER of the bore — the one place the traffic comes from. The
    // labels that ride the traps say the same thing where the eye already is.)
    const nn = a => Math.abs(angDiff(nodes[0].angle, a)) < Math.abs(angDiff(nodes[1].angle, a)) ? nodes[0] : nodes[1];
    const ten = enemies.find(e => e.tut && !e.dead && !e.resolved);

    // ---------- THE FOCUS LAYER ----------
    // Two aids that share one description of the live drill, so they can never
    // disagree about what is being taught (a spotlight dim lived here briefly —
    // Gil cut it on review):
    //   · PAD GHOSTS — the target slot drawn ON THE DIAL at the same bearing, in the
    //     same colour as its ring slot. Every other aid lives on the ring; nothing
    //     ever taught that the pad IS the ring in miniature, and that mapping is the
    //     entire control scheme.
    //   · a LESSON LINE — one imperative above the bottom edge naming the live drill.
    //     The disc gets dismissed and then memory has to carry the lesson; this
    //     carries it instead. Bottom band, never the centre: the centre is where the
    //     traffic arrives from, which is why the stage banners died.
    // All render-only. No sim state, no Math.random, nothing pushed into sim arrays.
    const desc = tutFocusDesc(st, ten);
    // during a CALL the line, the ghost and the dim are drawn LAST, over the pads, by
    // drawTutCallLayer (drawDials calls it) — the dim has to cover the dials too
    if (!tut.call && desc) drawTutLessonLine(desc);
    // the pad ghosts are NOT drawn here: drawDials() runs after drawHUD and lays the
    // dial chrome over anything painted now. The desc is stashed and drawDials calls
    // drawTutPadGhosts itself, last, so the ghost sits on top of the finished dial.
    tutDescNow = desc;
    drawRewindFx(desc);

    if (st.card === 'move' && tut.aim.targets) {
      // ALIGN drill: each lit target is a spot on the ring to bring its node
      // onto. The tolerance window glows, a dashed dock marker + a guide arrow
      // from the node point the way, and a ring fills as the node holds on it.
      const A = tut.aim, uT = Math.min(W, H), gT = geo(), TOLm = ARCFX.span * tolVis;
      const holdFrac = clamp(A.hold / AIM_HOLD, 0, 1);
      for (const t of A.targets) {
        const colD = t.node === 0 ? '95,150,255' : '235,244,255';
        const col = `rgba(${colD},0.95)`;
        const cov = nodes[t.node].deadT <= 0 && Math.abs(angDiff(nodes[t.node].angle, t.a)) < TOLm;
        const puls = 0.6 + 0.4 * Math.sin(time * 5);
        const px = gT.cx + Math.cos(t.a) * gT.nodeR, py = gT.cy + Math.sin(t.a) * gT.nodeR;
        // the slot: a bright glowing window on the ring band, additive so it
        // reads over the dark metal — a soft halo under a hot core arc
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';
        ctx.strokeStyle = `rgba(${colD},${(0.22 * puls).toFixed(2)})`;
        ctx.lineWidth = uT * 0.05;
        ctx.beginPath(); ctx.arc(gT.cx, gT.cy, gT.nodeR, t.a - TOLm, t.a + TOLm); ctx.stroke();
        ctx.strokeStyle = `rgba(${colD},${(0.8 * puls).toFixed(2)})`;
        ctx.lineWidth = uT * 0.018;
        ctx.beginPath(); ctx.arc(gT.cx, gT.cy, gT.nodeR, t.a - TOLm, t.a + TOLm); ctx.stroke();
        // end caps + an inward chevron marking the slot center
        ctx.fillStyle = col;
        for (const e of [-1, 1]) {
          const ca = t.a + e * TOLm;
          ctx.beginPath(); ctx.arc(gT.cx + Math.cos(ca) * gT.nodeR, gT.cy + Math.sin(ca) * gT.nodeR, uT * 0.008, 0, TAU); ctx.fill();
        }
        const mR = gT.nodeR + uT * 0.045 * (1 + 0.12 * Math.sin(time * 5));
        const mx = gT.cx + Math.cos(t.a) * mR, my = gT.cy + Math.sin(t.a) * mR;
        ctx.translate(mx, my); ctx.rotate(t.a);   // chevron points inward, toward the bore
        ctx.beginPath(); ctx.moveTo(-uT * 0.014, -uT * 0.012); ctx.lineTo(0, 0); ctx.lineTo(-uT * 0.014, uT * 0.012);
        ctx.lineWidth = uT * 0.006; ctx.strokeStyle = col; ctx.stroke();
        ctx.restore();
        drawGuideArc(nodes[t.node], t.a, col);     // arrow from the node (hides on arrival)
        // hold-to-lock progress: a ring winding up while the node sits on target
        if (cov && holdFrac > 0) {
          ctx.strokeStyle = col; ctx.lineWidth = 4; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.arc(px, py, uT * 0.045, -Math.PI / 2, -Math.PI / 2 + holdFrac * TAU); ctx.stroke();
        }
      }
    }
    if (ten) {
      if (ten.type === 'heavy') { // both arrows converge on a half-blue/half-white dock spot
        drawGuideArc(nodes[0], ten.angle); drawGuideArc(nodes[1], ten.angle);
        drawDockSpot(ten.angle);
        drawRideLabel('USE BOTH EMITTERS', ten, '#8fe0ff'); // the armor drill, in words
      }
      else if (ten.type === 'line') {
        // ONE END PER EMITTER, BY A PLAN THAT HOLDS (netAssign): the emitter nearest
        // either end takes it, the other takes the other. Each arrow and each parking
        // spot wears its emitter's colour, and white's arrow rides an inner radius, so
        // the two leads never lie on top of each other (Gil, 2026-10-09: "the lines
        // currently most of the time overlap and confuse users").
        const plan = netAssign(ten);
        if (plan) {
          drawGuideArc(nodes[0], plan[0]);
          drawGuideArc(nodes[1], plan[1], undefined, -Math.min(W, H) * NET_ARROW_SPLIT);
          const g2 = geo();
          const d = angDiff(plan[1], plan[0]);
          ctx.save(); // the net's own span, neutral: it belongs to neither emitter
          ctx.strokeStyle = 'rgba(140,220,255,0.6)'; ctx.lineWidth = 2.5;
          ctx.setLineDash([7, 6]); ctx.lineDashOffset = -time * 24;
          ctx.beginPath(); ctx.arc(g2.cx, g2.cy, g2.nodeR, plan[0], plan[0] + d, d < 0); ctx.stroke();
          ctx.restore();
          drawParkSpot(plan[0], 'rgba(' + NODE_COLS[0] + ',0.9)');
          drawParkSpot(plan[1], 'rgba(' + NODE_COLS[1] + ',0.9)');
        }
      }
      else if (ten.tut === 'pair' && pairAssign(ten)) { // one arrow per emitter, to its own red
        const pp = pairAssign(ten);
        drawGuideArc(nodes[0], pp[0]); drawGuideArc(nodes[1], pp[1]);
        drawRideLabel('ONE EACH', ten, '#ffb0c0');
      }
      else if (ten.lock !== undefined) drawGuideArc(nodes[ten.lock], ten.angle);
      else drawGuideArc(nn(ten.angle), ten.angle);
      if (st.card === 'normal' && ten.type === 'normal' && ten.lock === undefined) {
        // the tooltip tracks the trap's ANGLE from the moment it spawns, held
        // at a minimum radius so a deep (near-center) trap's label still reads
        // against the bore instead of collapsing onto the axis
        drawRideLabel('INTERCEPT', ten, '#ffb0c0');
      }
      if (ten.type === 'strip') {
        // the ribbon MEANDERS, so its base angle is not where it meets the rail
        // — the label rides the live crossing point, the spot you must hold
        const gS2 = geo();
        const kX = clamp(gS2.hitZ - ten.z, 0, ten.len);
        drawRideLabel('RIDE TO CHARGE UP',
          { angle: stripAngle(ten, kX), z: Math.max(ten.z, gS2.hitZ) }, '#ffd24a');
      }
      if (ten.type === 'strip' && ten.tracing) {
        // the ribbon FEEDS the orb: ride progress winds a gold meter around
        // the destined pad — cause and effect on the same screen, and the
        // meter closing is the exact moment PULSE CHARGED pops
        const gS = geo();
        const ni = ten.traceNode || 0;
        const dS = dialCenter(ni === 0 ? 'L' : 'R');
        const fr = clamp((gS.hitZ - ten.z) / ten.len, 0, 1);
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(255,210,74,' + (0.6 + Math.sin(time * 8) * 0.25).toFixed(2) + ')';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(dS.x, dS.y, dS.r + 12, -Math.PI / 2, -Math.PI / 2 + fr * TAU); ctx.stroke();
      }
    }
    const tp = pickups.find(p => p.tut && !p.done);
    if (tp) drawGuideArc(nn(tp.angle), tp.angle);
    for (const lt of latches) { // the practice clamp warns from its landing arc
      const gL = geo();
      const rrL = gL.nodeR - Math.min(W, H) * 0.11;
      drawTutText('DANGER! AVOID!', gL.cx + Math.cos(lt.a) * rrL, gL.cy + Math.sin(lt.a) * rrL,
        '#ffb066', Math.round(Math.min(W, H) * 0.028));
    }
    if (st.card === 'move') { // emphasize the dials — a ghost thumb shows the drag itself
      const A = tut.aim, TOLm = ARCFX.span * tolVis;
      for (let i = 0; i < 2; i++) {
        const d = dialCenter(i === 0 ? 'L' : 'R');
        const pr = d.r + 6 + Math.sin(time * 5) * 3;
        ctx.strokeStyle = `rgba(${NODE_COLS[i]},0.8)`;
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(d.x, d.y, pr, 0, TAU); ctx.stroke();
        // a ghost thumb runs THIS rim to the mark and stops on it, retiring the
        // moment the real one starts closing the gap (drawTutDragGhost decides)
        const tgt = A.targets && A.targets.find(t => t.node === i);
        // (not during the CALL, which draws its own ghost thumb on the same rim)
        if (!tut.call && tgt && Math.abs(angDiff(nodes[i].angle, tgt.a)) > TOLm) drawTutDragGhost(i, tgt.a);
      }
    }
  }
}

// THE TRIGGER, drawn as a trigger: a key rounded on its top edge like the shoulder of a
// controller, its name on it, sunk and lit on a press. It sits on the pad's centre. A
// full pad wears it whenever a controller has been seen (THE CHARGED SIDE, below), so a
// pad player learns LT and RT the way a touch player learns the tap.
function drawPulseTrigger(i, d, down, alpha) {
  const label = i === 0 ? 'LT' : 'RT', col = NODE_COLS[i];
  const w = d.r * 0.62, h = d.r * 0.40, x = d.x - w / 2, y = d.y - h / 2 + down * h * 0.12;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + h * 0.45);
  ctx.quadraticCurveTo(x, y, x + w * 0.5, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + h * 0.45);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  ctx.fillStyle = 'rgba(' + col + ',' + (0.18 + 0.55 * down).toFixed(2) + ')';
  ctx.fill();
  ctx.strokeStyle = 'rgba(' + col + ',0.95)'; ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '800 ' + Math.round(h * 0.55) + 'px Audiowide, system-ui';
  ctx.fillStyle = down > 0.5 ? '#04101e' : '#f2faff';
  ctx.fillText(label, d.x, y + h * 0.58);
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  ctx.restore();
}
// ---------- THE CHARGED SIDE (Gil, 2026-11-05) ----------
// A FULL PAD TAKES OVER ITS WHOLE SIDE OF THE SCREEN, and that is the whole pulse lesson
// now. The course's pulse drill went the day the course was cut into parts: a pad fills
// from stage 01, six stages before a stage-07 lesson could explain it. So the charge
// explains itself, in three layers:
//
//   the side    the half of the screen whose pad is full is washed in that emitter's
//               colour, and the pad throws energy across it: a corona, light rays
//               turning slowly round the pad, a solar storm of looping filaments off its
//               rim, sparks running outward, and a bright head down the screen's edge
//   the call    TAP TO FIRE above the pad, a shine running through the letters
//               (LT / RT TO FIRE while a controller is the hand flying the game).
//               TEXT GOES ON TOP (Gil, 2026-11-05: the progress arc and the stability
//               bar were painting over it): the art rides under the gauges, at the
//               head of drawHUD, and the words — the call and the LT / RT badge — are
//               drawn by drawPulseCall, the lane's LAST pass in 99-boot.
//   the tap     ANY short tap on that side fires it (pulseSideTap, from 60-input's
//               pointerup), not only the core. A touch that steers is long or moves, so
//               it never fires; the core keeps its instant fire on touch-down.
//
// It shows only while a tap there WOULD fire: the input's own test (pulseFirable) — the
// pad full, the emitter not fried, no boss ceremony or death holding the verb — in a
// live lane, never under a replay or the pause disc. Draw-only: the sim reads none of it
// and nothing here draws randomness; every motion is a sine or a modulo of `time`. Each
// gradient is built once per screen and pad size and moved with the transform, because
// a gradient built every frame is what WebKit pays for outside rAF (2026-10-03). Under
// lowFX the storm and the sparks stay home and half the rays do. Gil tunes the look;
// these are the knobs.
const PULSE_SIDE_ON = true;     // false: the pad's own corona is the only sign of a charge
const PULSE_SIDE_W = 1.0;       // the wash's reach in from the screen edge, as a share of the screen's half
const PULSE_SIDE_A = 0.16;      // the wash's strength at the edge
const PULSE_SIDE_HEAD = 0.30;   // the head running down the edge (0 = none)
const PULSE_SIDE_SWEEP = 1.6;   // seconds per run of the head, its rest included
const PULSE_SIDE_REST = 0.3;    // share of each run the edge rests with no head: a sweep, not a shimmer
const PULSE_SIDE_IN = 0.35;     // seconds the side takes to come up when a pad fills
const PULSE_SIDE_OUT = 0.18;    // …and to go when the pad fires or fries
const PULSE_CORONA_R = 0.42;    // the corona round the pad, × min(W, H)
const PULSE_CORONA_A = 0.30;    // …and its strength
const PULSE_RAYS = 11;          // light rays round the pad
const PULSE_RAY_LEN = 0.95;     // their longest reach, × min(W, H)
const PULSE_RAY_W = 0.075;      // each ray's half-width at the pad, radians
const PULSE_RAY_SPIN = 0.22;    // the fan's turn, radians per second
const PULSE_RAY_A = 0.34;       // the rays' strength
const PULSE_STORM = 7;          // looping filaments off the pad's rim (a solar storm)
const PULSE_STORM_A = 0.55;     // …and their strength
const PULSE_SPARKS = 14;        // sparks running outward from the pad
const PULSE_SIDE_RING = true;   // the rolling ready ring round the core
const PULSE_CTA_TEXT = 'TAP TO FIRE';
const PULSE_CTA_PX = 0.042;     // the call's size, × min(W, H)
const PULSE_CTA_SWEEP = 1.7;    // seconds per pass of the shine through the letters
const PULSE_CTA_INK = '#eafaff';
const PULSE_SIDE_TAP = true;    // false: only the core fires, as before 2026-11-05
const PULSE_TAP_S = 0.25;       // a tap lifts within this many seconds…
const PULSE_TAP_MOVE = 0.035;   // …having moved less than this, × min(W, H); anything else steers
const pulseSide = [0, 0];       // each side's eased presence, 0..1 — render-side only
let pulseSideG = null, pulseSideKey = '', pulseSideCtx = null;
// would a tap on pad i fire it right now? The same test the pointer handler makes (60-input)
const pulseFirable = i => pulseCharge[i] >= PULSE_MAX && nodes[i].deadT <= 0
  && (!boss || (boss.introT >= BOSS_CER && boss.dying === undefined));
// a short, still tap anywhere on a full pad's side fires it. Called by 60-input's pointerup
// with the touch's own record (t0, x0, y0 from its pointerdown); a cancel never gets here.
function pulseSideTap(p, P) {
  if (!PULSE_SIDE_TAP || !p || p.t0 === undefined) return false;
  if (state !== S.PLAY || replaying || introT < INTRO_DUR) return false;
  const i = p.side === 'L' ? 0 : 1;
  if (!pulseFirable(i)) return false;
  if (time - p.t0 > PULSE_TAP_S) return false;
  if (Math.hypot(P.x - p.x0, P.y - p.y0) > Math.min(W, H) * PULSE_TAP_MOVE) return false;
  firePulse(i);
  return true;
}
function pulseSideGrads() {
  const u = Math.min(W, H), bw = Math.max(1, W / 2 * PULSE_SIDE_W), rh = Math.min(bw, H * 0.32);
  const cr = u * PULSE_CORONA_R, rl = u * PULSE_RAY_LEN;
  const key = W + 'x' + H + '/' + bw.toFixed(1) + '/' + cr.toFixed(1) + '/' + rl.toFixed(1);
  if (pulseSideG && pulseSideKey === key && pulseSideCtx === ctx) return pulseSideG;
  const mk = i => {
    const c = NODE_COLS[i];
    // the wash runs INWARD from x = 0; the right side is drawn through a mirror
    const edge = ctx.createLinearGradient(0, 0, bw, 0);
    edge.addColorStop(0, `rgba(${c},1)`); edge.addColorStop(0.35, `rgba(${c},0.42)`); edge.addColorStop(1, `rgba(${c},0)`);
    const head = ctx.createRadialGradient(0, 0, 0, 0, 0, rh);
    head.addColorStop(0, `rgba(${c},1)`); head.addColorStop(0.5, `rgba(${c},0.35)`); head.addColorStop(1, `rgba(${c},0)`);
    // the corona and the rays are centred on (0, 0) and translated onto the pad
    const corona = ctx.createRadialGradient(0, 0, 0, 0, 0, cr);
    corona.addColorStop(0, 'rgba(255,255,255,0.9)'); corona.addColorStop(0.18, `rgba(${c},0.75)`);
    corona.addColorStop(0.55, `rgba(${c},0.22)`); corona.addColorStop(1, `rgba(${c},0)`);
    const rays = ctx.createRadialGradient(0, 0, 0, 0, 0, rl);
    rays.addColorStop(0, 'rgba(255,255,255,0.95)'); rays.addColorStop(0.12, `rgba(${c},0.85)`);
    rays.addColorStop(0.5, `rgba(${c},0.28)`); rays.addColorStop(1, `rgba(${c},0)`);
    return { edge, head, corona, rays };
  };
  pulseSideG = { bw, rh, cr, rl, side: [mk(0), mk(1)], cta: {} };
  pulseSideKey = key; pulseSideCtx = ctx;
  return pulseSideG;
}
// the ready ring: a still circle just outside the core's reach, a bright head rolling round it
function drawPulseReadyRing(i, d, k) {
  const pr = d.r * 0.5 + 10;
  ctx.save();
  ctx.globalAlpha = k;
  ctx.lineCap = 'round';
  ctx.strokeStyle = `rgba(${NODE_COLS[i]},0.28)`;
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(d.x, d.y, pr, 0, TAU); ctx.stroke();
  for (let n = 0; n < SHINE_TAIL; n++) {          // the head, plus a tail falling off behind it
    const q = n / SHINE_TAIL;
    const a0 = time * 2.1 - SHINE_SPAN * q, a1 = a0 - SHINE_SPAN / SHINE_TAIL - 0.01;
    ctx.strokeStyle = `rgba(${NODE_COLS[i]},${(0.95 * Math.pow(1 - q, 2.2)).toFixed(3)})`;
    ctx.beginPath(); ctx.arc(d.x, d.y, pr, a1, a0); ctx.stroke();
  }
  ctx.restore();
}
// the side's energy, all of it thrown off the pad and kept on the pad's own half
function drawPulseStorm(i, d, k, G2) {
  const S2 = G2.side[i], c = NODE_COLS[i], seed = i * 1.7;
  ctx.save();
  ctx.beginPath(); ctx.rect(i === 0 ? 0 : W / 2, 0, W / 2, H); ctx.clip();
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(d.x, d.y);
  // the corona
  ctx.globalAlpha = k * PULSE_CORONA_A;
  ctx.fillStyle = S2.corona;
  ctx.fillRect(-G2.cr, -G2.cr, G2.cr * 2, G2.cr * 2);
  // the rays: one path of slim wedges, each breathing its own length, the fan turning
  const nR = lowFX ? Math.ceil(PULSE_RAYS / 2) : PULSE_RAYS, r0 = d.r * 0.55;
  ctx.beginPath();
  for (let j = 0; j < nR; j++) {
    const th = time * PULSE_RAY_SPIN + j / nR * TAU + 0.35 * Math.sin(time * 0.6 + j * 2.3 + seed);
    const hw = PULSE_RAY_W * (0.6 + 0.4 * Math.sin(time * 1.1 + j * 1.7));
    const len = G2.rl * (0.5 + 0.5 * (0.5 + 0.5 * Math.sin(time * 1.7 + j * 3.1 + seed)));
    ctx.moveTo(Math.cos(th - hw) * r0, Math.sin(th - hw) * r0);
    ctx.lineTo(Math.cos(th) * len, Math.sin(th) * len);
    ctx.lineTo(Math.cos(th + hw) * r0, Math.sin(th + hw) * r0);
    ctx.closePath();
  }
  ctx.globalAlpha = k * PULSE_RAY_A;
  ctx.fillStyle = S2.rays;
  ctx.fill();
  if (!lowFX) {
    // THE SOLAR STORM: filaments that leave the rim, loop out and fall back, each on its
    // own clock, so the pad reads as a star under pressure rather than a lamp
    ctx.beginPath();
    for (let f = 0; f < PULSE_STORM; f++) {
      const base = f / PULSE_STORM * TAU + time * 0.25 + 0.8 * Math.sin(time * 0.37 + f * 1.9 + seed);
      const spread = 0.30 + 0.18 * Math.sin(time * 0.9 + f);
      const h = d.r * (1.45 + 1.2 * (0.5 + 0.5 * Math.sin(time * 1.3 + f * 2.7 + seed)));
      const sway = 0.25 * Math.sin(time * 1.9 + f * 1.3);
      const rr = d.r * 0.92;
      ctx.moveTo(Math.cos(base - spread) * rr, Math.sin(base - spread) * rr);
      ctx.quadraticCurveTo(Math.cos(base + sway) * h, Math.sin(base + sway) * h,
        Math.cos(base + spread) * rr, Math.sin(base + spread) * rr);
    }
    ctx.lineCap = 'round';
    ctx.globalAlpha = k * PULSE_STORM_A;
    ctx.strokeStyle = `rgba(${c},0.9)`; ctx.lineWidth = Math.max(2, d.r * 0.07); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = Math.max(1, d.r * 0.025); ctx.stroke();
    // sparks running outward on golden-angle bearings, each fading as it leaves
    for (let n = 0; n < PULSE_SPARKS; n++) {
      const u = (time * 0.55 + n * 0.137 + seed) % 1;
      const th = n * 2.399963 + time * 0.2;
      const dist = d.r * 0.8 + u * G2.rl * 0.75;
      ctx.globalAlpha = k * (1 - u) * 0.85;
      ctx.fillStyle = n % 3 ? `rgb(${c})` : '#ffffff';
      ctx.beginPath(); ctx.arc(Math.cos(th) * dist, Math.sin(th) * dist, 1.2 + 2.2 * (1 - u), 0, TAU); ctx.fill();
    }
  }
  ctx.restore();
}
// TAP TO FIRE, with a shine running through it. The shine's gradient is built once per
// size and slid by a translate the text undoes, so no frame builds one.
function drawPulseCta(i, d, k, G2) {
  const u = Math.min(W, H), px = Math.round(u * PULSE_CTA_PX);
  const pad = typeof gpDriving !== 'undefined' && gpDriving;
  const txt = pad ? (i === 0 ? 'LT' : 'RT') + ' TO FIRE' : PULSE_CTA_TEXT;
  ctx.save();
  ctx.font = '700 ' + px + 'px Audiowide, system-ui';
  try { ctx.letterSpacing = '3px'; } catch (e) {}
  const wT = ctx.measureText(txt).width, halfT = wT / 2 + 10;
  const ck = txt + '/' + px + '/' + Math.round(wT);
  let gS = G2.cta[ck];
  if (!gS) {
    gS = ctx.createLinearGradient(-wT, 0, wT, 0);
    gS.addColorStop(0, PULSE_CTA_INK); gS.addColorStop(0.42, PULSE_CTA_INK);
    gS.addColorStop(0.5, '#ffffff'); gS.addColorStop(0.58, PULSE_CTA_INK); gS.addColorStop(1, PULSE_CTA_INK);
    G2.cta[ck] = gS;
  }
  ctx.globalAlpha = k;
  ctx.translate(clamp(d.x, halfT + SAFE.l, W - halfT - SAFE.r), d.y - d.r - u * 0.085);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(2,4,12,0.85)'; ctx.lineWidth = 4;
  ctx.strokeText(txt, 0, 0);
  // the shine runs -0.35 → 1.55 of the word; past its last letter the word rests in ink
  const q = (time / PULSE_CTA_SWEEP % 1) * 1.9 - 0.35, dx = -wT / 2 + q * wT;
  ctx.translate(dx, 0);
  ctx.fillStyle = gS;
  ctx.fillText(txt, -dx, 0);
  try { ctx.letterSpacing = '0px'; } catch (e) {}
  ctx.restore();
}
function drawPulseSide() {
  const step = clamp(typeof frameDt === 'number' ? frameDt : 0, 0, 0.05);
  const live = PULSE_SIDE_ON && state === S.PLAY && !replaying && introT >= INTRO_DUR;
  for (let i = 0; i < 2; i++) {
    const on = live && pulseFirable(i);
    pulseSide[i] = on ? Math.min(1, pulseSide[i] + step / PULSE_SIDE_IN)
      : Math.max(0, pulseSide[i] - step / PULSE_SIDE_OUT);
    const k = pulseSide[i];
    if (k <= 0.004) continue;
    const G2 = pulseSideGrads(), S2 = G2.side[i];
    const d = dialCenter(i === 0 ? 'L' : 'R');
    // the wash, and the head running down the edge to the pad
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (i === 1) { ctx.translate(W, 0); ctx.scale(-1, 1); } // the right edge, mirrored
    ctx.globalAlpha = k * PULSE_SIDE_A;
    ctx.fillStyle = S2.edge;
    ctx.fillRect(0, 0, G2.bw, H);
    const uu = (time / PULSE_SIDE_SWEEP) % 1, run = 1 - PULSE_SIDE_REST;
    if (PULSE_SIDE_HEAD > 0 && uu < run) {
      const e = smoothT(uu / run);
      ctx.globalAlpha = k * PULSE_SIDE_HEAD * (1 - 0.5 * e); // it softens as it lands on the pad
      ctx.translate(0, lerp(-G2.rh * 0.5, d.y, e));
      ctx.fillStyle = S2.head;
      ctx.fillRect(0, -G2.rh, G2.rh, G2.rh * 2);
    }
    ctx.restore();
    drawPulseStorm(i, d, k, G2);
    if (PULSE_SIDE_RING) drawPulseReadyRing(i, d, k);
  }
}
// THE WORDS, OVER EVERYTHING: the lane's last pass (99-boot), after the gauges, the pads,
// the intro card and the NOW PLAYING strip, so no layer of the frame can cover them. It
// reads the presence drawPulseSide eased this frame, so the two never disagree.
function drawPulseCall() {
  if (!PULSE_SIDE_ON) return;
  for (let i = 0; i < 2; i++) {
    const k = pulseSide[i];
    if (k <= 0.004) continue;
    const G2 = pulseSideGrads(), d = dialCenter(i === 0 ? 'L' : 'R');
    if (typeof gpSeen !== 'undefined' && gpSeen) drawPulseTrigger(i, d, 0, k);
    drawPulseCta(i, d, k, G2);
  }
}
// ---------- the course, on the HUD (2026-10-08) ----------
// THE COURSE'S PROGRESS RIDES THE LEFT BAR, the lane-progress gauge every stage uses
// (Gil: the step dots were "just confusing… implement them on the left bar as actual lane
// progress"). The fill is lessons done over lessons in the course; the controls lesson
// fills by its reps as well, and the fill eases rather than steps. The readout at the
// head says which lesson of how many (drawHUD's clk).
const courseLessons = () => qualList().length - 1;   // the PART's lessons; 'done' is the ceremony, not a lesson
let courseProgShow = 0, courseProgRef = null;  // the eased fill, and the pupil it belongs to
function courseProg() {
  if (courseProgRef !== tut) { courseProgRef = tut; courseProgShow = 0; }
  const n = courseLessons(), st = tutStage();
  let sub = 0;
  if (st && st.card === 'move' && tut.aim) sub = tut.aim.idx / tut.aim.reps.length;
  const tgt = st && st.card === 'done' ? 1 : clamp((tut.stage + sub) / n, 0, 1);
  courseProgShow += (tgt - courseProgShow) * 0.08;
  return courseProgShow;
}
// THE CALL (70-update, qualNext): the lesson's own diorama, played on the live ring by
// an instructor, turned onto the bearing the real traffic will take. The dioramas were
// built for a disc (91-briefing, DEMO): scaling them so the diorama's rail IS the ring
// puts the instructor's carriages and traffic exactly where the pupil's will be.
//
// IT MUST READ AS "NOT YOU" (Gil, 2026-10-08). Three things say so:
//   · the pupil's own emitters drop to CALL_NODE_ALPHA (tutCallNodeK, read by 99-boot);
//   · everything outside the ring and the lesson's focus is dimmed (drawCallDim);
//   · the traffic of the lesson is a SIMULATION — its own colours at reduced opacity,
//     torn now and then by a short glitch — while the instructor's carriages stay plain:
//     they already look unlike the pupil's. (A cyan hologram wash came first and was cut
//     the same day: "the hologram effect makes the enemy colors invisible" — the colour
//     IS the lesson's tell, red for intercept, purple for armor, blue for a phase lock.)
// All of it is drawn LAST, over the dials (drawTutCallLayer, from drawDials).
const CALL_NODE_ALPHA = 0.2;   // the pupil's emitters while the instructor flies
const CALL_GHOST_NODES = 0.85; // the instructor's carriages
const CALL_HOLO_ALPHA = 0.55;  // the simulated traffic's opacity: its own colours, plainly not solid
const CALL_DIM_OUT = 0.62;     // the dim outside the ring
const CALL_DIM_IN = 0.38;      // the dim inside the bore, outside the lesson's focus
// the undimmed band is the RING ITSELF: its half-width as drawn (0.055 × min(W, H) ×
// ARCFX.bandW), times this. Gil, 2026-10-09: the dim should "end on the actual ring, and
// not overshoot it" — it was 0.075 × min(W, H), more than three times the ring.
const CALL_RING_BAND = 1.0;
// the lit wedge around the call's bearing, half-width in radians
const CALL_FOCUS = { normal: 0.55, heavy: 0.6, line: 1.2, lock: 0.6, pickup: 0.6, strip: 0.8, wall: 0.8 };
const CALL_FOCUS_AT = { line: 0.75 }; // the wedge's centre, off the call bearing (a net straddles it)
const HOLO_FLICKER = 0.10;     // the opacity's flicker depth
const GLITCH_EVERY = 0.9;      // seconds: about one glitch burst per this, at a hashed moment
const GLITCH_LEN = 0.11;       // seconds a burst lasts
const GLITCH_SLICES = 6;       // horizontal bands a burst tears the traffic into
const GLITCH_SHIFT = 9;        // px a torn band slides sideways, at most
const GLITCH_SPLIT = 3;        // px of the colour fringe a burst throws, either side
// where each diorama stages its bearing, off DISC_BOT, so the turn lands it on the call's
const CALL_DEMO_OFF = { normal: 0.18, pair: 0.18, pickup: 0.30, line: -0.75, wall: 1.4 - Math.PI / 2 };
let holoCv = null;             // the simulation buffer: the ring's bounding square, released with the course
let holoFade = null, holoFadeKey = '', holoFadeCtx = null; // its edge fade, cached per size (drawTutCall)
const CALL_BUF_R = 1.3;        // the buffer's half-size, × nodeR: room past the ring for a wave's glow
const CALL_BUF_FADE = 1.08;    // …and where its content starts fading out, × nodeR, so no edge ever shows
// THE CALL'S BUFFERS GO BACK WITH THE COURSE (2026-10-10). holoCv and dimCv (below)
// are only ever drawn by a course call, so they are zeroed and let go the way
// menuArtRelease and enlistArtRelease hand theirs back — by qualFinish when the course
// is passed, and by tutCallReleaseIdle (frame(), 99-boot) when it is LEFT: a QUIT, a
// back press or a lost run lands in S.MENU or S.END, and a new stage clears `tut`.
// Both are rebuilt on the next call that needs them, and repainted before use.
function tutCallRelease() {
  for (const cv of [holoCv, dimCv]) if (cv) cv.width = cv.height = 0;
  holoCv = null; dimCv = null;
  dimKey = ''; holoFade = null; holoFadeKey = ''; holoFadeCtx = null; // their caches go with them
}
function tutCallReleaseIdle() {
  if ((holoCv || dimCv) && (!tut || state === S.MENU || state === S.END)) tutCallRelease();
}
// THE GLITCH: one short burst per GLITCH_EVERY, at a moment hashed off the clock
// (render-side, never Math.random), so the beat is irregular but never twice the same
const glitchHash = n => { const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };
function callGlitch(t) {
  const k = Math.floor(t / GLITCH_EVERY), local = t - k * GLITCH_EVERY;
  const start = glitchHash(k) * (GLITCH_EVERY - GLITCH_LEN);
  return { k, local, start, burst: local >= start && local < start + GLITCH_LEN };
}
function tutCallEnv() {
  const c = tut && tut.call;
  if (!c || state !== S.PLAY) return 0;
  return Math.min(clamp(c.t / CALL_FADE, 0, 1), clamp((c.dur - c.t) / CALL_FADE, 0, 1));
}
// the pupil's emitters' alpha: 1, falling to CALL_NODE_ALPHA while a call plays
const tutCallNodeK = () => 1 - (1 - CALL_NODE_ALPHA) * tutCallEnv();
function drawTutCallLayer() {
  const c = tut && tut.call;
  if (!c || state !== S.PLAY) return;
  const env = tutCallEnv();
  if (env <= 0) return;
  drawCallDim(c, env);
  drawTutCall(c, env);
  drawTutLessonLine({ kind: c.kind }); // over the dim, so the line still reads (no WATCH prefix: Gil, round six)
}
// THE DIM FADES, IT DOES NOT CUT (Gil, 2026-10-09: the overlay's "ends are too harsh and
// steal the focus"). It is painted as an alpha map into a small buffer — CALL_DIM_RES of
// the screen — and laid over the frame scaled up, so every edge is a gradient: the ring's
// two rims, the lesson's focus wedge and, on SLIDE, the pads it drags. A soft dim needs
// no detail, and a quarter-size buffer is a sixteenth of the pixels.
const CALL_DIM_RES = 0.25;     // the dim buffer's scale against the screen
const CALL_DIM_FEATHER = 0.025; // how far each rim fades over, × min(W, H): a short fade, starting at the ring's edge
const CALL_FOCUS_FEATHER = 0.35; // how far the focus wedge's sides fade over, radians
// THE MASK IS PAINTED ONCE PER LOOK, NOT ONCE PER FRAME (2026-10-10). Nothing in it
// moves while a call holds still — the env fade is applied at the composite, not in
// the paint — so it is repainted only when one of its inputs changes. dimKey is every
// number the paint reads, at full precision, so an unchanged key is an unchanged
// mask; the buffer just goes on being laid over the frame at the call's env.
let dimCv = null;
let dimKey = '';               // what dimCv holds; '' = nothing worth keeping
function drawCallDim(c, env) {
  const g = geo(), u = Math.min(W, H), band = u * 0.055 * ARCFX.bandW * CALL_RING_BAND, fe = u * CALL_DIM_FEATHER;
  const rOut = g.nodeR + band, rIn = g.nodeR - band;
  const bw = Math.max(2, Math.ceil(W * CALL_DIM_RES)), bh = Math.max(2, Math.ceil(H * CALL_DIM_RES));
  if (!dimCv) dimCv = document.createElement('canvas');
  if (dimCv.width !== bw || dimCv.height !== bh) { dimCv.width = bw; dimCv.height = bh; dimKey = ''; }
  const inner = CALL_DIM_IN;
  // SLIDE's pads, read once: the key needs them, and so does step 4 when it paints
  const pads = [];
  if (c.kind === 'move' && tut.aim && tut.aim.targets)
    for (const t of tut.aim.targets) pads.push(dialCenter(t.node === 0 ? 'L' : 'R'));
  let key = bw + 'x' + bh + ':' + W + 'x' + H + ':' + g.cx + ',' + g.cy + ',' + g.nodeR + ':' + band + ',' + fe +
    ':' + inner + ':' + CALL_DIM_OUT + ':' + c.kind + ':' + c.key + ':' + c.a +
    ':' + CALL_FOCUS[c.key] + ',' + CALL_FOCUS_AT[c.key] + ',' + CALL_FOCUS_FEATHER;
  for (const d of pads) key += '|' + d.x + ',' + d.y + ',' + d.r;
  const paint = () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, bw, bh);
    ctx.setTransform(bw / W, 0, 0, bh / H, 0, 0); // game coordinates from here on
    // 1. the outside dim, everywhere
    ctx.fillStyle = 'rgba(2,4,10,' + CALL_DIM_OUT + ')';
    ctx.fillRect(0, 0, W, H);
    // 2. the ring, lifted out as a radial profile: the bore keeps `inner`, the ring band
    //    is clear, and both rims ramp over `fe` instead of stopping
    ctx.globalCompositeOperation = 'destination-out';
    const Rm = rOut + fe, at = r => clamp(r / Rm, 0, 1);
    const keepIn = 1 - inner / CALL_DIM_OUT; // how much of the outside dim to lift inside
    const rg = ctx.createRadialGradient(g.cx, g.cy, 0, g.cx, g.cy, Rm);
    rg.addColorStop(0, 'rgba(0,0,0,' + keepIn.toFixed(3) + ')');
    rg.addColorStop(at(rIn - fe), 'rgba(0,0,0,' + keepIn.toFixed(3) + ')');
    rg.addColorStop(at(rIn), 'rgba(0,0,0,1)');
    rg.addColorStop(at(rOut), 'rgba(0,0,0,1)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);
    // 3. the lesson's focus wedge inside the bore, its sides feathered: thin sectors
    //    whose lift falls off with their distance from the wedge
    if (inner > 0 && c.kind !== 'move' && c.a !== undefined) {
      const half = CALL_FOCUS[c.key] || 0.6, mid = c.a + (CALL_FOCUS_AT[c.key] || 0);
      const steps = 8, sw = CALL_FOCUS_FEATHER / steps;
      const sector = (a0, a1, k) => {
        ctx.fillStyle = 'rgba(0,0,0,' + k.toFixed(3) + ')';
        ctx.beginPath(); ctx.moveTo(g.cx, g.cy); ctx.arc(g.cx, g.cy, rIn, a0, a1); ctx.closePath(); ctx.fill();
      };
      sector(mid - half, mid + half, 1);
      for (let s = 0; s < steps; s++) {
        const k = 1 - (s + 0.5) / steps; // each step lifts less of what remains
        sector(mid + half + s * sw, mid + half + (s + 1) * sw, k);
        sector(mid - half - (s + 1) * sw, mid - half - s * sw, k);
      }
    }
    // 4. SLIDE's pads, lifted with a soft round edge
    for (const d of pads) {
      const r = d.r * 1.45;
      const pg = ctx.createRadialGradient(d.x, d.y, 0, d.x, d.y, r + fe);
      pg.addColorStop(0, 'rgba(0,0,0,1)');
      pg.addColorStop(r / (r + fe), 'rgba(0,0,0,1)');
      pg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = pg;
      ctx.beginPath(); ctx.arc(d.x, d.y, r + fe, 0, TAU); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  };
  if (key !== dimKey) {
    if (!withCanvas(dimCv, paint)) { dimKey = ''; return; }
    dimKey = key;
  }
  ctx.save();
  ctx.globalAlpha = env;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(dimCv, 0, 0, W, H);
  ctx.restore();
}
function drawTutCall(c, env) {
  const g = geo();
  ctx.save();
  if (c.kind === 'move') {
    // SLIDE: a ghost thumb drags each lit pad round to the mark while the instructor's
    // carriage rides the ring with it — the pad and the ring moving as one
    const A = tut.aim;
    if (A && A.targets && c.from) {
      const u = clamp((c.t - 0.35) / Math.max(0.1, c.dur - 1.0), 0, 1), e = u * u * (3 - 2 * u);
      A.targets.forEach((t, k) => {
        const from = c.from[k], a = from + angDiff(t.a, from) * e;
        ctx.globalAlpha = CALL_GHOST_NODES * env;
        ctx.lineCap = 'round'; ctx.setLineDash([7, 6]);
        ctx.strokeStyle = 'rgba(' + NODE_COLS[t.node] + ',0.95)';
        ctx.lineWidth = Math.max(4, g.nodeR * 0.05);
        ctx.beginPath(); ctx.arc(g.cx, g.cy, g.nodeR, a - 0.16, a + 0.16); ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        const side = t.node === 0 ? 'L' : 'R', d = dialCenter(side);
        drawThumbGhost(d.x + Math.cos(a) * d.r, d.y + Math.sin(a) * d.r, side, 1, 0.95 * env, d.r * 0.55);
      });
    }
    ctx.restore();
    return;
  }
  if (!DEMO[c.key]) { ctx.restore(); return; }
  const rot = c.a !== undefined ? c.a - DISC_BOT - (CALL_DEMO_OFF[c.key] || 0) : 0;
  const Rs = g.nodeR / 0.72;                       // dRail(Rs) = 0.72 Rs = the ring
  const tt = Math.min(c.t, c.dur - 0.001);
  const sink = [];
  // 1. THE TRAFFIC, as a simulation: drawn into a buffer the size of the ring's square,
  //    the carriages caught by the sink instead of drawn, then composited at reduced
  //    opacity in its own colours — and now and then torn by a glitch burst
  const R = g.nodeR * CALL_BUF_R, x0 = g.cx - R, y0 = g.cy - R, S = Math.max(2, Math.ceil(2 * R * DPR));
  if (!holoCv) holoCv = document.createElement('canvas');
  if (holoCv.width !== S || holoCv.height !== S) { holoCv.width = S; holoCv.height = S; }
  const ok = withCanvas(holoCv, () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, S, S);
    ctx.setTransform(DPR, 0, 0, DPR, -x0 * DPR, -y0 * DPR);
    ctx.translate(g.cx, g.cy); ctx.rotate(rot);
    demoNodeSink = sink;
    try { DEMO[c.key](Rs, tt); } finally { demoNodeSink = null; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // NO HARD EDGE. The buffer is a square, and a demonstration that reaches past it —
    // the purge wave's glow did — was cut along the square's side: a straight line in
    // the dim between the ring and the pad (Gil, 2026-10-09). Everything fades out over
    // the last stretch before the edge instead, so the square can never show.
    // The fade reads nothing but the buffer's size, so it is built once per size on the
    // buffer's own context and reused (2026-10-10), not rebuilt every call frame.
    const fk = S + ':' + CALL_BUF_FADE + '/' + CALL_BUF_R;
    if (!holoFade || holoFadeKey !== fk || holoFadeCtx !== ctx) {
      holoFade = ctx.createRadialGradient(S / 2, S / 2, S / 2 * (CALL_BUF_FADE / CALL_BUF_R), S / 2, S / 2, S / 2);
      holoFade.addColorStop(0, 'rgba(0,0,0,1)');
      holoFade.addColorStop(1, 'rgba(0,0,0,0)');
      holoFadeKey = fk; holoFadeCtx = ctx;
    }
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = holoFade;
    ctx.fillRect(0, 0, S, S);
    ctx.globalCompositeOperation = 'source-over';
  });
  if (ok) {
    const flick = 1 - HOLO_FLICKER * (0.5 + 0.5 * Math.sin(time * 37) * Math.sin(time * 13.7));
    const a = CALL_HOLO_ALPHA * env * flick;
    const { k, local, start, burst } = callGlitch(time);
    if (!burst) {
      ctx.globalAlpha = a;
      ctx.drawImage(holoCv, x0, y0, 2 * R, 2 * R);
    } else {
      // torn: the square in horizontal bands, each slid sideways by its own amount, and a
      // faint colour fringe either side — the frame of a simulation dropping a line
      const hash = glitchHash, seed = k * 7 + Math.floor((local - start) / 0.04);
      const bandS = S / GLITCH_SLICES, bandG = 2 * R / GLITCH_SLICES;
      for (let i = 0; i < GLITCH_SLICES; i++) {
        const dx = (hash(seed + i * 3.1) - 0.5) * 2 * GLITCH_SHIFT;
        ctx.globalAlpha = a * (hash(seed + i * 5.7) < 0.15 ? 0.35 : 1); // now and then a band drops out
        ctx.drawImage(holoCv, 0, i * bandS, S, bandS, x0 + dx, y0 + i * bandG, 2 * R, bandG);
      }
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = a * 0.25;
      ctx.drawImage(holoCv, x0 - GLITCH_SPLIT, y0, 2 * R, 2 * R);
      ctx.drawImage(holoCv, x0 + GLITCH_SPLIT, y0, 2 * R, 2 * R);
      ctx.globalCompositeOperation = 'source-over';
    }
  }
  // 2. THE INSTRUCTOR'S CARRIAGES, plain, over the hologram
  ctx.translate(g.cx, g.cy); ctx.rotate(rot);
  ctx.globalAlpha = CALL_GHOST_NODES * env;
  for (const n of sink) demoNode(n[0], n[1], n[2], n[3]);
  ctx.restore();
}
// THE REWIND (70-update, qualRewind): a tape-scrub over the lane while the world holds,
// then a ghost carriage on every slot the drill wants filled until an emitter takes it.
// Draw-only, and the glitch bands are hashed off the clock, never Math.random.
function drawRewindFx(desc) {
  if (!tut) return;
  const since = time - tut.rewindAt;
  if (since > REWIND_DUR + REWIND_GHOST) return;
  const g = geo(), u = Math.min(W, H);
  ctx.save();
  if (tut.rewind) {
    const q = clamp(tut.rewind.t / tut.rewind.dur, 0, 1), fade = 1 - q * q;
    const seed = Math.floor(time * 24);
    for (let i = 0; i < 8; i++) {
      const h1 = (((seed + 1) * 9301 + i * 49297) % 233280) / 233280;
      const y = h1 * H, bh = 2 + ((i * 7 + seed) % 5) * 2, dx = (h1 - 0.5) * 36;
      ctx.fillStyle = 'rgba(143,224,255,' + (0.10 * fade).toFixed(3) + ')'; ctx.fillRect(dx, y, W, bh);
      ctx.fillStyle = 'rgba(255,95,208,' + (0.13 * fade).toFixed(3) + ')'; ctx.fillRect(-dx, y + bh, W, 1.5);
    }
    // two heads pointing back, and the word, over the bore's upper half
    const fs = Math.round(u * 0.05), y0 = g.cy - g.nodeR * 0.45;
    ctx.globalAlpha = fade;
    ctx.fillStyle = 'rgba(143,224,255,0.95)';
    ctx.font = '700 ' + fs + 'px Audiowide, system-ui';
    ctx.textAlign = 'left';
    const tw = ctx.measureText('REWIND').width, hw = fs * 0.55, gapX = fs * 0.35;
    const x0 = W / 2 - (hw * 2 + gapX + tw) / 2;
    for (let k = 0; k < 2; k++) {
      const hx = x0 + k * hw;
      ctx.beginPath(); ctx.moveTo(hx + hw, y0 - fs * 0.62); ctx.lineTo(hx, y0 - fs * 0.32); ctx.lineTo(hx + hw, y0 - fs * 0.02);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillText('REWIND', x0 + hw * 2 + gapX, y0);
    ctx.globalAlpha = 1;
  }
  if (desc && desc.ghosts.length) {
    const fadeG = clamp((REWIND_DUR + REWIND_GHOST - since) / 0.5, 0, 1) * (0.55 + 0.35 * Math.sin(time * 6));
    ctx.lineCap = 'round'; ctx.setLineDash([7, 6]);
    ctx.lineWidth = Math.max(4, g.nodeR * 0.05);
    for (const gh of desc.ghosts) {
      if (Math.abs(angDiff(nodes[gh.i].angle, gh.a)) < ARCFX.span * tolVis) continue; // already there
      ctx.strokeStyle = 'rgba(' + gh.col + ',' + fadeG.toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(g.cx, g.cy, g.nodeR, gh.a - 0.16, gh.a + 0.16); ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  ctx.restore();
  ctx.textAlign = 'left';
}
