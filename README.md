# Fantastic Fretboard

Guitar fretboard mastery: a website for learning every note on the neck.

**Live site:** https://rapidclock.github.io/fantastic-fretboard/

## Tools

- **Guitar Fretboard**: a six-string neck in standard tuning, open strings to fret 12. Press a note to hear it. It shows the natural notes, with switches for sharps and flats.
- **Fretboard Trainer**: teaches all 72 spots (six strings, frets 0 to 11) a few at a time and brings each one back on later days until it is locked in. Progress stays in the learner's browser, with a backup file for moving it.

## Work on it

Needs Node 22.23.4 or later.

```sh
npm install
npm run dev        # http://localhost:4321/fantastic-fretboard/
```

| Command | What it does |
| --- | --- |
| `npm run check` | Type check |
| `npm test` | Unit tests: notes, neck geometry, trainer rules, sound, pitch detection |
| `npm run build` | Build the site into `dist/` |
| `npm run test:e2e` | Browser tests on the built site, with accessibility checks (first time: `npx playwright install chromium`) |

## Publishing

`.github/workflows/site.yml` tests every pull request. A push to `main` is tested and then published to GitHub Pages. This needs one setting: **Settings > Pages > Source: GitHub Actions**.

## Where things are

| Path | Holds |
| --- | --- |
| `src/pages/tools/` | One page for each tool |
| `src/data/tools.ts` | The list behind the Tools section and the menus |
| `src/lib/theory.ts` | Tuning, note names, frequencies |
| `src/lib/neck.ts` | Draws the neck, wide or tall, left- or right-handed |
| `src/lib/audio.ts` | Plays the recordings, or a generated string when they can't load |
| `src/lib/trainer/` | The trainer: `engine.ts` holds the learning rules, `app.ts` the page |
| `src/styles/global.css` | Colors for both themes, type scale, shared styles |
| `scripts/` | Rebuild the guitar clips, the lettering, the ♯ ♭ ♮ font and the social card |

To add a tool, add its page in `src/pages/tools/` and an entry in `src/data/tools.ts`.

## Credits

- Guitar: [University of Iowa Electronic Music Studios](https://theremin.music.uiowa.edu/MISguitar.html), a Raimundo 118 played by Brian Penkrot. The studio lets anyone use the recordings [for any project, without restrictions](https://theremin.music.uiowa.edu/MIS.html). `scripts/build-samples.py` lists every change made to them, including the one clip (A string, fret 12) that is a neighboring note raised by two semitones.
- Type: [Anybody](https://github.com/Etcetera-Type-Co/Anybody) and [Mona Sans](https://github.com/github/mona-sans), both under the SIL Open Font License 1.1.
- The research behind the trainer is cited on [its page](https://rapidclock.github.io/fantastic-fretboard/tools/fretboard-trainer/).
