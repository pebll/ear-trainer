# Nachklang

Hear a note, an interval or a short phrase, find it on your guitar or piano, and the app checks you through the microphone. Local, offline, no account. The full spec is in `PLAN.md`.

## Start

```bash
./nachklang
```

Builds if needed, serves on **http://localhost:5180** (always this port: progress is stored per address) and opens the browser. Needs Node 20+.

For development: `npm run dev` (also port 5180). Tests: `npm test`.

## Keys

| Where | Keys |
|---|---|
| Neck | `←` `→` or `1`–`9` pick a fret · `Enter` play set · `G` gig · `C` capo · `E` ear |
| Practice | `Space` (or `R`) replay · `Enter` I'm ready (phrases) or next round · `A` show answer · `Esc` back |
| Set finished | `Enter` next fret · `R` again · `Esc` neck |

## The microphone test (milestone 0)

Open **http://localhost:5180/debug**, start the mic, then:

1. Play 20 double hits between C3 and B3. The page counts recognised pairs; you want at least 18.
2. Hold a note for a few seconds: it must appear once.
3. If something fails, press *Record 10 s as WAV*, repeat the failing case, and keep the file. Put it in `tests/fixtures/` and add a case to `tests/detector.test.ts`. Then tune `OPTIONS` in `src/audio/detector.ts`.

## What was checked here

- `npm test`: 62 unit tests: every rule in section 1, the generator (range, no repeats, phrase rules), XP/stars/ranks/mastery/rust/weeks/badges, recalculating from rounds, store round trip (restart, export → import gives identical data), and the detector on sampled guitar and piano through a simulated laptop mic.
- `tests/e2e/run.cjs`: the built app in Chromium, with sampled guitar notes fed in as the microphone. Plays a set on fret 1 by keyboard only, intervals on fret 4, a phrase on fret 11 (count message, one verdict per note), a gig on fret 3 (pearl inlay), reloads to check persistence and takes screenshots at 1280 and 1920 px. Run it with the preview server up: `npm run build && npm run preview`, then `node tests/e2e/run.cjs` (needs Playwright).

## Not checked yet (needs you)

- **A real microphone in a real room** with your instrument (milestone 0, `/debug`).
- **Firefox.** Only Chromium was automated.
- Interval sets on a real piano and guitar (milestone 3).
- Offline: in the browser, load the app once, then switch the network off and reload.

## Layout

```
src/core/     pure logic, unit-tested: music, frets, generate, confirm, judge, round, progress
src/audio/    detector (appendix, unchanged), mic (AudioWorklet, 512-sample blocks), player, engine
src/store/    Dexie: rounds and settings, export/import
src/ui/       Neck, Practice, SetDone, Ear, Setup, Capo, Debug, StringCanvas
public/       samples (piano, guitar; E2–E5), mic worklet, icons
```

Only rounds are saved; XP, stars, ranks, mastery, rust, weeks and badges are calculated from them.

## Credits

Piano and acoustic guitar samples: [tonejs-instruments](https://github.com/nbrosowsky/tonejs-instruments) by Nicholaus Brosowsky, CC-BY 3.0. Typeface: Bricolage Grotesque, SIL OFL.
