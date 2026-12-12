# Nachklang: build plan

*Working title ("Nachklang" = the sound that lingers). Rename freely.*

A local web app that plays a note, an interval or a short phrase. You find it on your real guitar or piano, and the app checks you through the microphone. No account, no cloud, works offline.

See `README.md` for how the plan was implemented and what still needs your instrument.

---

## 1. Rules of the game

| Situation | Rule |
|---|---|
| Searching | Play anything you like. Nothing is judged, and no note name or pitch is ever shown. |
| `✓` | Right note, right octave. |
| `X` | Wrong note. Counts as a mistake. |
| `~` | Right note, wrong octave. Not a mistake, but the round goes on until the octave is right. |
| Arrows | Mistakes 1–3 show only `X`. From mistake 4 on: `X ↑` (go higher) or `X ↓` (go lower). |
| Replay | As often as you like, no penalty. |
| Show answer | The button appears after 8 mistakes. The round then earns 0 XP. |

### Confirming an answer

| Round type | You hear | You confirm by |
|---|---|---|
| **Note** | One note, no reference | Playing the same note twice in a row, at most 2 s apart |
| **Interval** | Two notes. The name of the first is shown. | Playing the pair twice in a row: A B A B, at most 2 s between notes |
| **Phrase** | 3–8 equally long notes. The name of the first is shown. | Pressing Space, playing the phrase once, then pausing for 2 s |

Exact behaviour, so nothing is left to interpretation:

- "Same note" means the same MIDI number, so octave included. A long held note counts once.
- After a verdict, the note buffer is cleared. A third hit does not confirm again.
- Confirming the same wrong answer twice in a row shows the verdict again but does not count as another mistake.
- An interval or phrase attempt gives one verdict per note, e.g. `✓ ✓ X ~`. It costs at most one mistake, however many notes are wrong.
- An attempt with only `✓` and `~` costs no mistake.
- If a phrase attempt has the wrong number of notes, show "Heard 4 notes, expected 5. Try again." No verdicts, no mistake. It may be a detection error.
- After a mistake in a phrase, you play the whole phrase again.
- The interval name ("major third, up") appears only after the round is solved.
- The app ignores the mic while it plays sound, plus 250 ms.

---

## 2. Levels: the neck

The home screen is a guitar neck. **Each fret is a level**, and you work your way up to the 12th fret, the octave. Frets with an inlay dot also have a **gig** (section 3).

| Fret | Type | Content | Range |
|---|---|---|---|
| 1 | Note | All 12 notes | C3–B3 |
| 2 | Note | All 12 notes | C3–B4 |
| 3 • | Note | All 12 notes | E2–E5 |
| 4 | Interval | 2nds and 3rds, up | first note C3–B3 |
| 5 • | Interval | + 4ths and 5ths, up | first note C3–B3 |
| 6 | Interval | + tritone, 6ths, 7ths, octave, up | first note C3–B3 |
| 7 • | Interval | 2nds to 5ths, down | first note C3–B4 |
| 8 | Interval | All 12, down | first note C3–B4 |
| 9 • | Interval | All 12, up and down | E2–E5 |
| 10 | Phrase | 3–4 notes, one key | C3–B4 |
| 11 | Phrase | 5–6 notes, one key | C3–B4 |
| 12 •• | Phrase | 7–8 notes, one key | E2–E5 |
| Capo | Any | Free play: pick type, notes, intervals, range, length, "fully random" | your choice |

- **Nothing is locked.** Every fret is playable from day one. The app only highlights the suggested next fret.
- **Suggestion rule:** at least 8 of your last 10 rounds on a fret solved with at most 1 mistake.
- Every generated note must stay within E2–E5 (MIDI 40–76).

**Phrase generator:** pick a random major or natural minor key. Start on scale degree 1, 3 or 5. Then move by scale steps: 70 % one step, 20 % a third, 10 % a fourth or fifth. Turn around at the range limits. Never play the same note three times in a row. End on degree 1, 3 or 5. Tempo is 500 ms per note, with a "slow" toggle (800 ms).

**Adaptive choice:** notes and intervals you often miss come up more. Weight = `1 + 2 × (1 − mastery) + (rusty ? 1 : 0)`. Never the same question twice in a row.

---

## 3. Motivation

One principle: **reward listening, not guessing or grinding.** So there is no timer, no lives and no penalty for replaying. A clean first answer is what pays.

**Set.** You always play sets of 10 rounds, about 5 minutes. Quitting early keeps the XP from finished rounds.

**XP per round**

| Mistakes | XP |
|---|---|
| 0 ("clean") | 10 |
| 1 | 7 |
| 2–3 | 4 |
| 4 or more | 2 |
| Answer shown | 0 |

- Multiply by the fret: `1 + 0.1 × (fret − 1)`, so fret 12 pays 2.1×. Capo pays 1×.
- **Resonance:** each clean round in a row adds +1 XP, up to +5. The string on screen glows more with each one.
- Finishing a set gives +20. Round to whole numbers at the end.

**Stars per fret** (best set counts)

- ★ finished a set
- ★★ 8 of 10 rounds with at most 1 mistake
- ★★★ 9 of 10 rounds clean

**Gigs** (frets 3, 5, 7, 9, 12). 10 rounds without arrows or "show answer". After 3 mistakes the round is lost and the next one starts. Solve 8 of 10 to pass. The fret's inlay then lights up in mother-of-pearl for good. Gigs pay double XP.

**Ranks**

| # | Rank | Total XP |
|---|---|---|
| 1 | Bedroom player | 0 |
| 2 | Campfire | 80 |
| 3 | Busker | 250 |
| 4 | Open mic | 500 |
| 5 | Garage band | 900 |
| 6 | Local support | 1,500 |
| 7 | Club night | 2,400 |
| 8 | Touring | 3,700 |
| 9 | Festival slot | 5,500 |
| 10 | Headliner | 8,000 |
| 11 | Session legend | 11,500 |
| 12 | Golden ear | 16,000 |

A normal set pays roughly 80–150 XP on the lower frets and more higher up. Rank 2 comes after the first set or two, rank 12 after about 100 sets. Ranks 4, 7 and 10 unlock a new neck look.

**Ear map.** Each of the 12 notes and 24 intervals (12 up, 12 down) is a string you polish:

- Mastery = moving average per item: `m = 0.75 m + 0.25 s`, with s = 1 clean, 0.6 for 1 mistake, 0.3 for 2–3, otherwise 0. Starts at 0.
- Below 0.5: dull. 0.5–0.8: bright. From 0.8, with at least 5 attempts: gold.
- **Rust:** an item you haven't met for 14 days gets rust spots. One clean answer removes them. This is spaced repetition in disguise.
- Phrases don't count towards the map.

**Weekly rhythm instead of a daily streak.** The goal is sets on 4 different days per week. A missed day costs nothing. The app counts weeks in a row.

**Badges** (keep it at these eight): First clean set · Tritone tamer (tritone gold) · Full circle (all 12 notes gold) · Both ways (an interval gold up and down) · Long memory (clean 8-note phrase) · Bilingual (a set each on guitar and piano) · Rust remover (10 rusty items polished) · Twelfth fret (last gig passed)

---

## 4. Screens

### Neck (home)

```
 Open mic  ▓▓▓▓▓▓░░░░ 620 / 900 XP         This week ● ● ○ ○    Ear  Setup
┌────┬────┬────┬────┬────┬────┬────┬────┬────┬────┬────┬────┐
│ 1  │ 2  │ 3  │ 4  │ 5  │ 6  │ 7  │ 8  │ 9  │ 10 │ 11 │ 12 │
│    │    │ ◉  │    │ ○  │    │ ○  │    │ ○  │    │    │ ○○ │
│★★★ │★★  │★★  │★   │    │    │    │    │    │    │    │    │
└────┴────┴────┴────┴────┴────┴────┴────┴────┴────┴────┴────┘
 Fret 4: 2nds and 3rds, up                      [ Play set ]   [ Capo ]
```

- The suggested fret is selected on opening, so one click or Enter starts playing.
- Fret widths shrink up the neck like on a real guitar.

### Practice

```
 Fret 4                     ● ● ● ○ ○ ○ ○ ○ ○ ○                     Esc

                    Starts on  D3

   ════════════════════~~~~~~~~~~~~~~════════════════════

                      X        ✓ X        ✓ X ↑

 [ R  Replay ]                                    Space  I'm ready
```

- One large horizontal string is the whole stage. It swings when the app plays.
- While listening, it trembles with the **loudness** of the mic only. This shows the mic works and reveals nothing about the pitch.
- Verdicts appear large on the string, then move into the row of past attempts below.
- Solved: the string rings out, the note or interval name appears, next round after 1.5 s.
- "I'm ready" exists only for phrases. While it is armed, show "Play it now", then one dot per note heard.
- Status line, always visible: *Listen* / *Your turn* / *Checking*.

### Set finished

XP counting up, stars, Resonance record, what got polished, and **one** concrete observation ("You confuse fourths and fifths. 3 of 4 mistakes."). Buttons: *Again*, *Next fret*, *Neck*.

### Ear (the stats page)

Ear map on top. Below it: accuracy per week (line), accuracy per note and interval (bars), badges. Export and import as a JSON file.

### Setup (first start, later in the menu)

1. Allow the microphone and pick the input.
2. Stay quiet for 2 s, then play a few notes. A level bar shows whether it is loud enough.
3. Tuning check: play 5 notes. If the median is more than 15 cents off, offer "Adjust the app to my instrument". This matters for pianos that aren't at 440 Hz. It sets `a4` in the detector **and** detunes the app's sound.
4. Pick the sound (piano or guitar) and the instrument you play today.

### Keys

`Space` (or `R`) replay · `Enter` ready (phrases) or next · `A` show answer (once available) · `Esc` back

---

## 5. Look

**Idea:** the materials of a guitar, not a neon game. Calm while listening, rich when you succeed.

| Token | Ebony (dark) | Maple (light) | Use |
|---|---|---|---|
| `--wood` | `#17191A` | `#F0DDB4` | Background |
| `--fret` | `#3A3F40` | `#CDB587` | Lines, frets |
| `--ink` | `#ECE9E1` | `#2A2118` | Text |
| `--string` | `#B9C0BF` | `#6E6A60` | The string |
| `--ring` | `#7FD1B9` | `#14614F` | `✓`, main button |
| `--off` | `#FF7A66` | `#B3321F` | `X` |
| `--octave` | `#F2C14E` | `#7D5600` | `~` |
| `--pearl` | gradient `#DFF3EE → #F5E1EE → #E4E9FB` | same | Inlays only, once earned |

- Follow the system theme by default. Check every text colour for at least 4.5:1 contrast.
- Typeface: **Bricolage Grotesque** (OFL), self-hosted via `@fontsource-variable/bricolage-grotesque`. Large and heavy for verdicts and note names, regular for everything else. Tabular figures for XP.
- Verdicts always differ by symbol, never by colour alone.
- Only the string has rich animation. With `prefers-reduced-motion`, replace swinging with a fade.
- No confetti. The reward is the string ringing out and the inlay lighting up.
- Sharps only (C♯, not D♭). Note names in English (B, not H), switchable to German in Setup.

---

## 6. Technology

| Part | Choice | Why |
|---|---|---|
| Build | Vite + TypeScript (strict) | Standard, fast |
| UI | React, plain CSS with variables | Coding agents know it best |
| String animation | Canvas 2D | Smooth, independent of React |
| Pitch | `pitchy` + `fft.js` + the detector in the appendix | Tested, see section 7 |
| Storage | IndexedDB via `dexie` | Local, large enough |
| Tests | `vitest` | Same setup as Vite |
| Sounds | [tonejs-instruments](https://github.com/nbrosowsky/tonejs-instruments), `piano` and `guitar-acoustic`, MP3 | CC-BY 3.0, so credit it in Setup. Every file in E2–E5 measured within 10 cents. About 14 MB in total. |

The guitar set has no D♯5 and E5 in our range. Pitch-shift D5 for those two.

### Round state machine

```
PLAYING -> LISTENING -> JUDGED -> LISTENING   (not solved)
              |            └----> SOLVED -> next round
              ├- R ------> PLAYING
              └- Space --> ARMED -> JUDGED    (phrases only)
```

Only `LISTENING` and `ARMED` accept note events. For phrases, `LISTENING` is free search and never confirms.

### Data

Save only facts and calculate everything else.

```ts
interface Round {
  id: string; setId: string; at: number;
  fret: number | 'capo'; gig: boolean;
  kind: 'note' | 'interval' | 'phrase';
  target: number[];
  attempts: { played: number[]; verdicts: ('ok' | 'x' | 'octave')[]; counted: boolean }[];
  replays: number; revealed: boolean; solved: boolean;
  instrument: 'guitar' | 'piano';
}
```

### Traps

1. Turn off voice processing in `getUserMedia` (`echoCancellation`, `noiseSuppression`, `autoGainControl` all `false`).
2. Don't set a sample rate on the `AudioContext`. Read `ctx.sampleRate` and pass it to the detector.
3. The AudioWorklet delivers blocks of 128. Collect four, then send 512 to the main thread.
4. Always use the same port: 5180 with `strictPort: true` for both `server` and `preview`.
5. Ask for persistent storage with `navigator.storage.persist()`, and remind the user to export every 4 weeks.
6. The mic needs `localhost` or HTTPS.
7. Audio starts only after a click.
8. Test in Firefox **and** Chromium.

---

## 7. Note detection

Ringing strings are the weak point. Show this tip once, before fret 4: "Let each note stop before you play the next one." On piano, that means releasing the key and not using the pedal. None of the simulated tests used a real microphone in a real room: that is milestone 0.

## 8. Defaults chosen without asking

1. Phrases show the name of the first note, like intervals do. Turn it off in Setup for hard mode.
2. The string shows mic loudness while you search. It reveals no pitch.
3. A set has 10 rounds.
4. The weekly goal is 4 days, with no daily streak.
5. Rhythm is never judged.
6. The interface is in English.

## 9. Milestones

- **M0** Does it hear me? `/debug` page, WAV recorder. Done when 20 double hits C3–B3 give ≥ 18 correct pairs and a held note appears once.
- **M1** Level 1 playable. Done when tests cover every note rule and 10 rounds work without the mouse.
- **M2** Saving, levels, setup. Done when progress survives a restart and export → import gives identical data.
- **M3** Intervals. Done when a set on fret 4 works on guitar and piano.
- **M4** Phrases + Capo. Done when a 5-note phrase gives one correct verdict per note, and a missed note gives the count message.
- **M5** Motivation. Done when recalculating from the rounds gives the same result.
- **M6** Design. Done when a set starts within 2 s of opening and the string moves smoothly.
- **M7** Daily use: PWA, offline, `nachklang` shell script. Done when it runs with the network off.

The detector in `src/audio/detector.ts` is the appendix version, unchanged.
