# Fantastic Fretboard

Guitar fretboard mastery: a website for learning every note on the neck.

**Live site:** https://rapidclock.github.io/fantastic-fretboard/

## Pages

- **Guitar Fretboard**: a six-string neck in standard tuning, open strings to fret 12. Press a note to hear it. It shows the natural notes, with switches for sharps and flats.
- **Interval Map** 🔒: every note from the open strings to fret 12 in the color of its interval to a root, in any key or without one, with a switch for each interval. Pressing two notes plays them and names the interval between them.
- **Chord Lookup** 🔒: a chord chart with 47 kinds of chord on every root and over nearly any bass note, with their formulas and moveable and open shapes. Inversions shows how each note of a chord can be the lowest: all of them on the neck, on the same strings, and a small drawing for each set of strings. A bass from outside the chord goes below them. Brackets name the interval from the root, or from any other note of the chord, to each of the others, and play it. The reverse lookup names the notes someone puts on the neck, likeliest name first.
- **Fretboard Trainer** 🔒: teaches the notes on all 72 spots (six strings, frets 0 to 11), or 66 shapes that show where each interval lies from its root, higher and lower. A few at a time, and each one comes back on later days, after longer and longer breaks. **Learn** leads through what is new and what comes back today. **Practice** asks what you have learned so far, or only what you pick on the neck. Notes and intervals are kept apart, each with its own progress.
- **Ear Training** 🔒: five exercises, each with its own progress: intervals, 12 types of chord, progressions of two to four chords, mostly from real songs, 12 scales, and Play by ear, which plays a reference note and up to six more to find on the neck, on the screen or on a real guitar through the microphone. Learn brings a few new sounds a day and brings them back on later days. Practice asks only about what someone has learned and picks.
- **Strobe Tuner** 🔒: hears any note through the microphone and shows how sharp or flat it is, with a strobe, a pointer and a number. It also knows 11 guitar tunings, and A can be anything from 415 to 466 Hz.
- **Jam Mode** 🔒: drums, bass and guitar play any chords round and round, in any key and in 4/4, 3/4, 6/8 or 12/8, from rock and blues to waltz and bossa nova. The neck shows the notes of each chord or how to hold it, and where they go next. Any progression of the site can be played, or chords that someone types or puts together: each can be dragged to another place, or by its ends to last from one beat to many bars. On a rest only the drums go on. What someone saves is in the list under Custom.
- **Metronome** 🔒: 10 to 500 beats a minute in time signatures of up to 16 beats, with subdivisions, swing, 12 drum grooves, 7 clave and bell patterns, polyrhythms, silent bars and a timer in minutes or bars. Speed up climbs from one tempo to another, stays there, and shows beforehand after how many bars and how long. The tempo is set on a round dial, by tapping or by typing. The bar is drawn as a piece of neck, and every step on it can be changed. The clicks are placed on the sound card's own clock.
- **Intervals** 🔒: all of them from any root, up to two octaves, with both of their names and why, how consonant they are, a tune to know each one by, their shapes on every pair of strings, their inversion and their compound form. It also names the interval between any two notes.
- **Circle of Fifths** 🔒: twelve major and twelve minor keys around a circle that turns by fifths or fourths. Pointing at a key shows its seven notes and their numbers around the rim, its major, minor, dominant and diminished chords in place, its signature, and its relative and parallel key.
- **Harmonizer** 🔒: a tool for writing songs. Put in the chords you know, or press the notes of your tune on the neck, and it shows where the song can go: home, onward, toward tension or to a surprise. Each chord says in a few words what it does there, by music theory alone. All 47 kinds of chord are there on any root and over any bass note, and every chord has its voicings and inversions, with the one that is nearest to the chord before. Jam opens the chords in Jam Mode.
- **Scales** 🔒: 42 of them in groups that fold: the major scale, melodic minor, harmonic minor, harmonic major and Hungarian minor, each with all its modes, then pentatonics and blues, and three symmetrical scales. Each comes as a pattern on both sides of its root or in any key, with its formula and the chords that belong to it. Brackets below the formula name the step from each note to the next, and play it.
- **Arpeggios** 🔒: ten kinds, as patterns in the same way, from a root on the low E, A or D string.
- **Chord Chart** 🔒: moveable shapes for 25 kinds of chord, side by side by the string of the root, with their formulas.
- **Chord Progressions** 🔒: 106 progressions in Roman numerals or in any key, each with songs that use it and the part of the song, chord shapes that lie close together, sound, progressions that songs pair with it, and similar ones to try instead. Typing chords, such as Am F C G, finds the progression and its key. Jam opens it in Jam Mode. The voice leading of each one shows, on three or four strings, which notes stay from chord to chord and where the others move.

Pages with 🔒 are in a limited release: people sign in with Google, the owner approves the accounts, and progress and preferences are saved online.

## Work on it

Needs Node 24 (24.12 or later), or 26 and later.

```sh
npm install
npm run dev        # http://localhost:4321/fantastic-fretboard/
```

| Command | What it does |
| --- | --- |
| `npm run check` | Type check |
| `npm test` | Unit tests: notes, intervals, chords, scales, every shape in every key, the reverse lookup, neck geometry, string motion, trainer rules, interval shapes, what Ear Training teaches and when, the metronome's clock, patterns and foretold lengths, what each band of Jam Mode plays and when, how its chords move and are kept, sound, pitch detection, the tuner's accuracy |
| `npm run build` | Build the site into `dist/` |
| `npm run test:e2e` | Browser tests, with accessibility checks and attempts to get around the database rules. They run against a pretend Firebase on your own computer, so they need Java 21 or later (first time: `npx playwright install chromium`) |

## Publishing

`.github/workflows/site.yml` tests every pull request. The browser tests are split over six machines that run at the same time, and each test runs on exactly one of them. When a test fails, its part keeps a `playwright-report` for a week. A push to `main` is tested the same way and then, only if every part passed, published to GitHub Pages. An older version is never published over a newer one: `scripts/newer-online.mjs` compares the id of the run with the one in `run.txt` on the site. When GitHub fails to put a version online, the run tries twice more by itself. This needs one setting: **Settings > Pages > Source: GitHub Actions**.

Someone may be on the site while a new version goes online. So every page carries its own styles, and `scripts/keep-old-files.mjs` keeps the files of earlier versions online for a week after they were replaced, for pages that are still open. `_astro/files.json` lists them.

Every page starts with a Content-Security-Policy, which `scripts/policy.mjs` writes into it after the build. The browser then runs only the site's own scripts and Google's sign-in, and they can fetch only from the site, Google's sign-in and Firebase. Something new from another address has to be let in there first. `npm run dev` runs without it, the browser tests with it.

## Accounts

The locked pages use [Firebase](https://firebase.google.com) on its free Spark plan, project `fantastic-fretboard`. Keep it on Spark: without a card attached, going over a daily limit pauses saving until the next day instead of costing money.

Setting up a new project takes these steps, once, in the [Firebase console](https://console.firebase.google.com):

1. **Authentication > Sign-in method:** enable Google, and nothing else.
2. **Authentication > Settings > Authorized domains:** add the domain the site is served from.
3. **Firestore:** create the database in production mode, then publish [`firestore.rules`](firestore.rules).
4. **Project settings > Your apps:** add a web app, copy its settings into `src/lib/account/firebase.ts` and its `authDomain` into `scripts/policy.mjs`.

Day to day:

- **What is stored:** `approved/{email}` is the list of people who may use the locked pages. `progress/{account id}` holds each person's progress in the Fretboard Trainer and in Ear Training, in the format of the backup file. `preferences/{account id}` holds their choices on the other pages, such as a preferred shape for each kind of chord, and what they saved in the Metronome and in Jam Mode.
- **Who can read it:** [`firestore.rules`](firestore.rules) decides, on Google's side. Changing that file here does nothing by itself. Paste it into the [Rules page](https://console.firebase.google.com/project/fantastic-fretboard/firestore/rules) and press **Publish**.
- **To approve someone:** in the [`approved` collection](https://console.firebase.google.com/project/fantastic-fretboard/firestore/data), add a document whose ID is their Google account's email address, all in small letters. Delete it to shut them out. The addresses belong only there, never in this repository.
- **To keep strangers out altogether:** [Authentication > Settings > User actions](https://console.firebase.google.com/project/fantastic-fretboard/authentication/settings) has a box for creating accounts. While it is off, only people who have signed in before can sign in, so nobody else can use up the day's free reads. Turn it on while someone new signs in for the first time.
- **The settings in `src/lib/account/firebase.ts`** are [meant to be public](https://firebase.google.com/docs/projects/api-keys). They name the project and give no access.
- **If you change what is stored,** change the [privacy page](src/pages/privacy.astro) too.

To try the signed-in pages without the real Firebase, run `npm run emulators` and `npm run dev:pretend` side by side.

## Where things are

| Path | Holds |
| --- | --- |
| `src/pages/tools/` | One page for each tool |
| `src/pages/settings.astro` | Someone's account and deleting it, approved or not |
| `src/data/pages.ts` | Every page by section, and which ones are locked. The menus, the lists, the footer, the sitemap and the padlocks read it |
| `src/layouts/LockedPage.astro` | The frame of a locked page: the sign-in in front, the page itself hidden until someone approved is in |
| `src/lib/harmony/` | `notes.ts` spells notes from a root and a degree, `chords.ts` and `scales.ts` hold the formulas, `shapes.ts` the chord shapes, `identify.ts` names notes, `patterns.ts` lays scales and arpeggios on the neck, `favorites.ts` and `links.ts` keep and link to them |
| `src/lib/harmony/intervals.ts`, `src/styles/intervals.css` | Works out and names intervals, and gives each its color. The color goes by half steps, so ♯5 looks like ♭6. Only the tritone goes by its name. `src/styles/brackets.css` draws the brackets between notes on Chord Lookup and Scales |
| `src/lib/intervals/` | The Interval Map (`map.ts`, `measure.ts`) and the Intervals page (`page.ts`, with `figures.ts` for its drawings, `cards.ts` for the levels of consonance and `two.ts` for any two notes). `facts.ts` holds the tunes, examples and levels, `hear.ts` finds strings for notes and plays them, `about.ts` is the card about a bracket |
| `src/lib/patterns/` | The Scales, Arpeggios and Chord Chart pages. `view.ts` shows and plays a pattern on the neck, `groups.ts` folds the list of scales, `steps.ts` puts brackets between the notes of a scale, `heading.ts` keeps its name in its place |
| `src/lib/chord-card.ts`, `chord-box.ts` | A chord with arrows through its shapes, and the box it is drawn in |
| `src/lib/chord-lookup/` | The Chord Lookup page. `chart.ts` runs the chord chart and the inversions, which `inversions.ts` works out, `inversions-view.ts` lists and `rungs.ts` marks on the neck. `brackets.ts` names the intervals between the notes of a chord, and `places.ts` gives each note one place per shape, so that all intervals from it start at the same pitch |
| `src/lib/harmony/keys.ts`, `palette.ts`, `why.ts` | A key and its relatives, every chord that it offers, and the reason each one fits, worked out from the notes |
| `src/lib/harmony/suggest.ts`, `songs.ts`, `guess-key.ts` | What goes with some chords and what can replace one, how many songs use a chord, and the likely keys of some chords |
| `src/lib/circle/` | The Circle of Fifths. It shows a chord with `src/components/ChordPanel.astro` and `src/lib/chord-panel.ts` |
| `src/lib/harmonizer/` | The Harmonizer page: `homes.ts` finds where home could be, `names.ts` how the song writes each chord, `options.ts` where it can go and why, `patterns.ts` which well-known progression that would complete, and `ways.ts` the shapes. `address.ts` has the chords in an address, which Jam Mode reads too |
| `src/data/song-chords.ts` | The kinds of chord in each of 915 songs, made by `scripts/build-song-chords.py` |
| `src/data/progression-decades.ts` | The decades in which a progression was unusually common, made by `scripts/build-progression-decades.py` |
| `src/data/progressions.ts` | Every progression and song on the Chord Progressions page. The links between progressions are worked out from it |
| `src/lib/progressions/` | The Chord Progressions page: `roman.ts` reads numerals, `related.ts` finds and links progressions, `voicings.ts` picks shapes that lie close together, `player.ts` plays the loop |
| `src/lib/voice-leading/` | The voice leading of a progression, in `src/components/VoiceLeading.astro`: `paths.ts` finds the way through the chords with the least movement, `picture.ts` and `hand.ts` draw it above the neck and on it, `loudness.ts` brings out the notes that move, `tile.ts` draws the way in from the Chord Progressions page |
| `src/lib/theory.ts` | Tuning, note names, frequencies |
| `src/lib/neck.ts`, `neck-view.ts`, `neck-pair.ts` | Draws the neck, wide or tall, left- or right-handed, runs it on a page, and joins two notes on it |
| `src/lib/strings/` | The moving strings on the home page: `motion.ts` works out how a plucked string moves, `scene.ts` draws it (WebGL 2), `mount.ts` runs it |
| `src/lib/audio.ts` | Plays the recordings, or a generated string when they can't load |
| `src/lib/trainer/` | The trainer: `engine.ts` holds the learning rules, `course.ts` says what a course has to offer, `notes.ts` and `intervals.ts` are the two there are, `app.ts` runs the page for both, `door.ts` opens it with someone's progress, `keep.ts` and `sync.ts` the saving, for Ear Training too, `backup.ts` the backup file. `shapes.ts` holds the interval shapes with their names and hints, and `planks.ts` draws the map of them |
| `src/lib/ear/` | Ear Training: `items.ts` lists the sounds with their names and hints, `saved.ts` says what is saved of them, `memory.ts` decides what comes next, `app.ts` runs the page, `intervals.ts`, `chords.ts`, `progressions.ts`, `scales.ts` and `by-ear.ts` are the exercises, `microphone.ts` listens to a guitar, `list.ts` draws the list of all sounds |
| `src/lib/tuner/` | The Strobe Tuner: `guess.ts` finds the note, `meter.ts` measures its pitch from the phase of its partials, `strobe.ts` draws, `notes.ts` holds the tunings, `microphone.ts` and `capture.worklet.js` bring in the sound, `page.ts` runs the page |
| `src/lib/jam/` | Jam Mode. `jam.ts` holds chords as steps of a key, beat by beat, `lengths.ts` and `move.ts` what happens when one gets longer or goes elsewhere, `session.ts` the jam on the page, `text.ts`, `saved.ts` and `settings.ts` how it is kept. `styles.ts` lists the bands, and `drums.ts`, `bass.ts` and `guitar.ts` say what they play. `clock.ts` decides when, `sampler.ts` plays it inside the sound's own thread, and `band.ts` is the page's side of that. `page.ts` runs the page, with a file for each part of it, such as `chart.ts` for the boxes, `grip.ts` and `carrier.ts` for dragging and `stage.ts` for the neck |
| `src/audio/band/` | The recordings of the band, made by `scripts/build-band.py`. `src/pages/audio/band/` puts those of an instrument into one file |
| `src/lib/worklet-player.ts` | What the metronome and Jam Mode share: it starts a worklet, keeps its sound going and knows what can be heard at this moment |
| `src/lib/metronome/` | The metronome: `sequencer.ts` decides which sample each click starts on, `worklet.ts` plays them inside the sound's own thread, `meter.ts` and `pattern.ts` hold time signatures, figures, grooves and what can be saved, `sounds.ts` the sounds, `bar-view.ts` draws and runs the bar, `dial.ts` the tempo dial, `climb.ts` Speed up with its timeline, `notes.ts` writes the figures, `page.ts` runs the page |
| `src/lib/account/` | `firebase.ts` Google sign-in and the database, `gate.ts` the door to every locked page, `menu.ts` logging in and out in the top bar, `settings.ts` the settings page, `leaving.ts` what logging out and deleting do, `note.ts` what the top bar is drawn from before Firebase is there, `preferences.ts` choices that follow the account |
| `firestore.rules` | Who may read and write what |
| `src/styles/global.css` | Colors for both themes, type scale, shared styles |
| `public/icon.svg` | The site's icon. After changing it, change the 16-pixel drawing in `scripts/build-icons.mjs` to match, run that script, and give the icon files new names, or browsers may keep showing the old ones |
| `scripts/` | Rebuild the guitar clips, the counts of chords and decades, the woodblock and claves, the band of Jam Mode, the lettering, the ♯ ♭ ♮ 𝄪 font, the icons and the social card. `policy.mjs`, `keep-old-files.mjs` and `newer-online.mjs` belong to publishing (see above) |

To add a page, add an entry in `src/data/pages.ts` and the page itself in `src/pages/tools/`, or in `src/pages/theory/` for the Theory section. For a locked one, set `locked: true`, use `LockedPage` instead of `Base`, and have the page's script call `openGate()`. The build stops if a page uses `LockedPage` without being marked as locked.

## Credits

- Guitar: [University of Iowa Electronic Music Studios](https://theremin.music.uiowa.edu/MISguitar.html), a Raimundo 118 played by Brian Penkrot. The studio lets anyone use the recordings [for any project, without restrictions](https://theremin.music.uiowa.edu/MIS.html). `scripts/build-samples.py` lists every change made to them, including the one clip (A string, fret 12) that is a neighboring note raised by two semitones.
- Woodblock and claves in the metronome: the same studio, played by Andrew Thierauf. `scripts/build-clicks.py` lists what was done to them. Its other sounds are made by `src/lib/metronome/sounds.ts`.
- The band of Jam Mode: the drums are [Virtuosity Drums](https://versilian-studios.com/virtuosity-drums/) by Versilian Studios and Karoryfer Lecolds, played by Austin McMahon, and the electric [bass](https://freepats.zenvoid.org/ElectricGuitar/clean-electric-bass.html) and [guitar](https://freepats.zenvoid.org/ElectricGuitar/clean-electric-guitar.html) are from FreePats, all three CC0. The double bass is from the University of Iowa, too, played by Mike White. `scripts/build-band.py` lists every change made to them. Jazz, bossa nova and waltz have the site's own guitar.
- The metronome's tempo names are the ones on a [Wittner metronome](https://wittner-gmbh.de/mobil/wittner-metronome-maelzel-instruction-manual.html). Its claves and bell were checked against Wikipedia's [Clave](https://en.wikipedia.org/wiki/Clave_(rhythm)) and [Bell pattern](https://en.wikipedia.org/wiki/Bell_pattern).
- Which chords Jam Mode suggests first, and the key it guesses: counted in 915 songs, all moved to the same home note, from the [Rolling Stone corpus](https://rockcorpus.midside.com) by Trevor de Clercq and David Temperley ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)) and the [McGill Billboard](https://ddmal.ca/research/The_McGill_Billboard_Project_(Chord_Analysis_Dataset)/) annotations by John Ashley Burgoyne, Jonathan Wild and Ichiro Fujinaga (CC0). `src/data/song-chords.ts` keeps only which kinds of chord each song has, without titles.
- The rules behind the Harmonizer were checked against [Open Music Theory](https://viva.pressbooks.pub/openmusictheory). The clef, sharps and flats on the staff, and the notes in the metronome, are from [Bravura](https://github.com/steinbergmedia/bravura) by Steinberg, under the SIL Open Font License 1.1.
- Intervals: names, sizes and inversions were checked against [Open Music Theory](https://viva.pressbooks.pub/openmusictheory/chapter/intervals/) and Wikipedia's [Interval](https://en.wikipedia.org/wiki/Interval_(music)). The levels of consonance follow Vincent Persichetti's *Twentieth-Century Harmony* (1961), except that the 4th depends on the bass, which is the older rule of counterpoint. The tunes come from published lists of interval songs, each in at least two of them, except Sweet Caroline, which was checked against a printed score.
- Songs on the Chord Progressions page: checked against the [Rolling Stone corpus](https://rockcorpus.midside.com) by Trevor de Clercq and David Temperley ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), the [McGill Billboard](https://ddmal.ca/research/The_McGill_Billboard_Project_(Chord_Analysis_Dataset)/) annotations (CC0), and published studies and articles for songs that neither has. Only the progression and the part of the song are given.
- Decades on the same page: counted by `scripts/build-progression-decades.py` in McGill Billboard and, for 1990 to 2016, taken from Mark Richards' study of [the Axis progressions](https://mtosmt.org/issues/mto.17.23.3/mto.17.23.3.richards.html). The script explains the rule.
- Type: [Anybody](https://github.com/Etcetera-Type-Co/Anybody) and [Mona Sans](https://github.com/github/mona-sans), both under the SIL Open Font License 1.1.
- The research behind the trainer is cited on [its page](https://rapidclock.github.io/fantastic-fretboard/tools/fretboard-trainer/).
