# Fantastic Fretboard

Guitar fretboard mastery: a website for learning every note on the neck.

**Live site:** https://rapidclock.github.io/fantastic-fretboard/

## Tools

- **Guitar Fretboard**: a six-string neck in standard tuning, open strings to fret 12. Press a note to hear it. It shows the natural notes, with switches for sharps and flats.
- **Fretboard Trainer**: teaches all 72 spots (six strings, frets 0 to 11) a few at a time and brings each one back on later days until it is locked in. It is in a limited release: people sign in with Google, the owner approves the accounts, and progress is saved online.

## Work on it

Needs Node 22.23.4 or later.

```sh
npm install
npm run dev        # http://localhost:4321/fantastic-fretboard/
```

| Command | What it does |
| --- | --- |
| `npm run check` | Type check |
| `npm test` | Unit tests: notes, neck geometry, string motion, trainer rules, sound, pitch detection |
| `npm run build` | Build the site into `dist/` |
| `npm run test:e2e` | Browser tests, with accessibility checks and attempts to get around the database rules. They run against a pretend Firebase on your own computer, so they need Java 21 or later (first time: `npx playwright install chromium`) |

## Publishing

`.github/workflows/site.yml` tests every pull request. A push to `main` is tested and then published to GitHub Pages. This needs one setting: **Settings > Pages > Source: GitHub Actions**.

## Accounts

The trainer uses [Firebase](https://firebase.google.com) on its free Spark plan, project `fantastic-fretboard`. Keep it on Spark: without a card attached, going over a daily limit pauses saving until the next day instead of costing money.

Setting up a new project takes these steps, once, in the [Firebase console](https://console.firebase.google.com):

1. **Authentication > Sign-in method:** enable Google, and nothing else.
2. **Authentication > Settings > Authorized domains:** add the domain the site is served from.
3. **Firestore:** create the database in production mode, then publish [`firestore.rules`](firestore.rules).
4. **Project settings > Your apps:** add a web app and copy its settings into `src/lib/account/firebase.ts`.

Day to day:

- **What is stored:** `approved/{email}` is the list of people who may use the trainer. `progress/{account id}` holds each person's progress, in the format of the backup file.
- **Who can read it:** [`firestore.rules`](firestore.rules) decides, on Google's side. Changing that file here does nothing by itself. Paste it into the [Rules page](https://console.firebase.google.com/project/fantastic-fretboard/firestore/rules) and press **Publish**.
- **To approve someone:** in the [`approved` collection](https://console.firebase.google.com/project/fantastic-fretboard/firestore/data), add a document whose ID is their Google account's email address, all in small letters. Delete it to shut them out. The addresses belong only there, never in this repository.
- **The settings in `src/lib/account/firebase.ts`** are [meant to be public](https://firebase.google.com/docs/projects/api-keys). They name the project and give no access.
- **If you change what is stored,** change the [privacy page](src/pages/privacy.astro) too.

To try the signed-in pages without the real Firebase, run `npm run emulators` and `npm run dev:pretend` side by side.

## Where things are

| Path | Holds |
| --- | --- |
| `src/pages/tools/` | One page for each tool |
| `src/data/tools.ts` | The list behind the Tools page and the menus |
| `src/lib/theory.ts` | Tuning, note names, frequencies |
| `src/lib/neck.ts` | Draws the neck, wide or tall, left- or right-handed |
| `src/lib/strings/` | The moving strings on the home page: `motion.ts` works out how a plucked string moves, `scene.ts` draws it (WebGL 2), `mount.ts` runs it |
| `src/lib/audio.ts` | Plays the recordings, or a generated string when they can't load |
| `src/lib/trainer/` | The trainer: `engine.ts` holds the learning rules, `app.ts` the page, `gate.ts` the sign-in, `sync.ts` the saving |
| `src/lib/account/` | Google sign-in and the database |
| `firestore.rules` | Who may read and write what |
| `src/styles/global.css` | Colors for both themes, type scale, shared styles |
| `public/icon.svg` | The site's icon. After changing it, change the 16-pixel drawing in `scripts/build-icons.mjs` to match, run that script, and give the icon files new names, or browsers may keep showing the old ones |
| `scripts/` | Rebuild the guitar clips, the lettering, the ♯ ♭ ♮ font, the icons and the social card |

To add a tool, add its page in `src/pages/tools/` and an entry in `src/data/tools.ts`.

## Credits

- Guitar: [University of Iowa Electronic Music Studios](https://theremin.music.uiowa.edu/MISguitar.html), a Raimundo 118 played by Brian Penkrot. The studio lets anyone use the recordings [for any project, without restrictions](https://theremin.music.uiowa.edu/MIS.html). `scripts/build-samples.py` lists every change made to them, including the one clip (A string, fret 12) that is a neighboring note raised by two semitones.
- Type: [Anybody](https://github.com/Etcetera-Type-Co/Anybody) and [Mona Sans](https://github.com/github/mona-sans), both under the SIL Open Font License 1.1.
- The research behind the trainer is cited on [its page](https://rapidclock.github.io/fantastic-fretboard/tools/fretboard-trainer/).
