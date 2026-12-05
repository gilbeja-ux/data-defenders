# itch.io — the free web build

**Built 2026-12-05** (Gil: "make the free itch build"). The game is already a web page, so
the itch build is `dist/` copied to `itch-build/` and checked against itch's HTML5 rules.
Nothing here changes the store builds.

```
npm run itch                                  # build, stage itch-build/, check it
ITCH_TARGET=<user>/warp-vanguard npm run itch -- --push   # …and upload (butler)
```

The first push needs three things only Gil can do: the page, butler, and a login.

## 1. Make the page (once, in the browser)

At **itch.io/game/new**:

| Field | Value |
|---|---|
| Title | `Warp Vanguard` |
| Project URL | `warp-vanguard` (so the target is `<user>/warp-vanguard`) |
| Short description | `Two thumbs. Two emitters. One ring. Hold the warp lane against all that comes.` |
| Classification | Games |
| Kind of project | **HTML** (a Downloadable page would offer the build as a zip) |
| Pricing | **No payments** — or *Donate*, if a tip jar is wanted. Nothing in the game is sold, and the paywall is off. |
| Genre | Rhythm |
| Tags | `rhythm`, `arcade`, `space`, `score-attack`, `leaderboard`, `touch`, `two-thumb`, `boss-battles`, `short`, `controller` |
| Visibility | **Draft** until the page is finished. A page enters *Most Recent* only on its first public publish, once. |

**Embed options** (they appear once the HTML upload exists):

| Setting | Value | Why |
|---|---|---|
| Embed in page, viewport | **1280 × 640** | the game's own 2:1 phone shape; the ring fills it |
| Mobile friendly | **on**, orientation **Landscape** | it is a two-thumb phone game first |
| Automatically start on page load | off | the splash score needs a click to be heard |
| Fullscreen button | **on** | |
| Enable scrollbars | off | |
| SharedArrayBuffer support | off | not used |

**AI disclosure:** answer it. If any art was generated (the enlistment keyframe, the mission
disc art), say which; traditional game AI (the bosses, the lane generator) needs no tag.

## 2. Install butler and log in (once)

Download butler from **itchio.itch.io/butler** (or let the itch app install it), put it on the
PATH, check with `butler version`, then `butler login` — it opens the browser to approve.

## 3. Push

```
ITCH_TARGET=<user>/warp-vanguard npm run itch -- --push
```

The channel is **`html5`**, forever: a rename uploads a second file. The user-version is
`package.json`'s, so an itch build always says which release it is. After the first push,
tick **This file will be played in the browser** on the upload (Edit game), then Save.

Later updates are the same command. butler sends only what changed.

## 4. What the web build does on its own

Checked 2026-12-05:

- **Leaderboards work.** The edge functions answer any origin (CORS `*`), and each browser
  gets its own anonymous Supabase identity, exactly as a phone does.
- **Scores verify.** A web score is replayed by the same verifier. The per-board ids match the
  deployed ones while the fingerprint says 0 boards moved.
- **Play statistics** come in as channel `web`, and `flow.boot` carries `host: itch`, so the
  traction page can tell itch players apart without a schema change.
- **Nothing is sold.** `PAYWALL_ON` is false and the web has no store adapter.
- **Updates land.** The service worker is network-first, so the next load after a push is the
  new build.
- **Offline**, it keeps playing from the service worker's cache once loaded.

## 5. The page text

Paste into the page's description (it is the Play description, with the platform lines
turned toward the browser and the stores):

```
You fly point ahead of a convoy, down a warp lane that is full of traps. Use your two emitters to clear the lane!

HOW IT PLAYS
Two thumbs, two dials, one lane. The left dial runs the blue emitter, the right runs the white. Interdictors arrive out of the dark at every bearing and every depth, and you have exactly as long as the lane is deep to put an emitter on each one.

It is rhythm-action on a ring. Read what is coming. Be there when it lands.

Colour is the rule:
RED — standard. Either emitter takes it.
BLUE / WHITE — phase-locked. Only the matching emitter lands.
PURPLE — armored. Both emitters, together.
LINKED — a barrier between two hulls. One emitter on each end.
GOLD — a pulse charger. Ride it, and it charges you.

WHAT'S IN IT
· Five contracts, forty stages, five bosses
· FREE FLOW — endless, stepping up the longer you last
· THE WEEKLY LANE — one seeded lane for everyone, Monday to Sunday
· A leaderboard on every stage. Every run on it was replayed and verified by the server.

WHAT THIS GAME WILL NOT DO
No ads. No consumables. No energy timers. Nothing you can buy will move your score.

CONTROLS
On a phone or tablet: two thumbs, one on each dial. Landscape.
On a computer: a gamepad, one stick per emitter. The keyboard works too: A / D turn the blue emitter, ← / → the white, P pauses.
Best on a phone — also on Google Play and the App Store, free.
```

Add the two store links under it (Play: `STORE_URL_ANDROID`, App Store: `STORE_URL_IOS` in
`src/game/31-leaderboard.js`).

## 6. The page art

In `docs/store/raw/review-2026-12-05/` (gitignored, like every store master), made from the
current build on 2026-12-05: `itch/itch-cover.png` (630 × 500, and a 2x copy) for *Cover
image*, and the Play stills in `play/` (2160 × 1080) for *Screenshots* — upload three to five.
`contact-sheet.jpg` shows the whole set at a glance.
