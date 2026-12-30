/*
 * Chord progressions and songs that use them.
 *
 * Every song is checked against published analyses. The sources for each one
 * are in the project's notes; the two that ask for credit are named on the page.
 *
 * Chords are Roman numerals counted from the major scale, one entry per bar:
 * capitals are major, small letters minor, ♭ and ♯ move the root.
 */

export type Genre = 'rock' | 'pop' | 'metal' | 'blues' | 'alternative' | 'country' | 'songwriter' | 'soul';
export type Part =
  | 'whole' | 'loop' | 'intro' | 'riff' | 'verse' | 'pre-chorus' | 'chorus' | 'bridge' | 'solo' | 'ending';

export const GENRES: Record<Genre, string> = {
  rock: 'Rock',
  pop: 'Pop',
  metal: 'Metal',
  blues: 'Blues',
  alternative: 'Alternative',
  country: 'Country',
  songwriter: 'Singer-songwriter',
  soul: 'Soul',
};

export const PARTS: Record<Part, string> = {
  whole: 'Whole song',
  loop: 'Main loop',
  intro: 'Intro',
  riff: 'Main riff',
  verse: 'Verse',
  'pre-chorus': 'Pre-chorus',
  chorus: 'Chorus',
  bridge: 'Bridge',
  solo: 'Solo',
  ending: 'Ending',
};

export interface Song {
  title: string;
  artist: string;
  genres: Genre[];
}

/** One song's use of a progression: the song, where it is heard, and a note when it varies. */
export interface Use {
  song: string;
  parts: Part[];
  note?: string;
  /** The other section of this song has the relative key as its home. */
  relative?: true;
  /** This part is in another key than the rest of the song, so it isn't paired with the other parts. */
  ownKey?: true;
}

export interface Progression {
  id: string;
  mode: 'major' | 'minor';
  blues?: true;
  name?: string;
  bars: string[];
  uses: Use[];
}

const song = (title: string, artist: string, ...genres: Genre[]): Song => ({ title, artist, genres });

export const SONGS: Record<string, Song> = {
  'aces-high': song('Aces High', 'Iron Maiden', 'metal'),
  'air-that-i-breathe': song('The Air That I Breathe', 'The Hollies', 'rock', 'pop'),
  'alices-restaurant': song('Alice’s Restaurant Massacree', 'Arlo Guthrie', 'songwriter'),
  'all-small-things': song('All the Small Things', 'Blink-182', 'alternative', 'rock'),
  'already-gone': song('Already Gone', 'Eagles', 'rock'),
  'amazed': song('Amazed', 'Lonestar', 'country'),
  'american-kids': song('American Kids', 'Kenny Chesney', 'country'),
  'anti-hero': song('Anti-Hero', 'Taylor Swift', 'pop'),
  'apologize': song('Apologize', 'OneRepublic', 'pop'),
  'are-you-sure-hank': song('Are You Sure Hank Done It This Way', 'Waylon Jennings', 'country'),
  'baby-can-i-hold-you': song('Baby Can I Hold You', 'Tracy Chapman', 'songwriter'),
  'baby-what-you-want': song('Baby What You Want Me to Do', 'Jimmy Reed', 'blues'),
  'back-in-black': song('Back in Black', 'AC/DC', 'rock', 'metal'),
  'bad-moon-rising': song('Bad Moon Rising', 'Creedence Clearwater Revival', 'rock'),
  'basket-case': song('Basket Case', 'Green Day', 'rock'),
  'be-my-baby': song('Be My Baby', 'The Ronettes', 'pop'),
  'beat-it': song('Beat It', 'Michael Jackson', 'pop', 'rock'),
  'beautiful-tragedy': song('Beautiful Tragedy', 'In This Moment', 'metal'),
  'before-he-cheats': song('Before He Cheats', 'Carrie Underwood', 'country'),
  'blitzkrieg-bop': song('Blitzkrieg Bop', 'Ramones', 'rock'),
  'born-to-be-wild': song('Born to Be Wild', 'Steppenwolf', 'rock'),
  'born-to-run': song('Born to Run', 'Bruce Springsteen', 'rock'),
  'boulevard': song('Boulevard of Broken Dreams', 'Green Day', 'rock'),
  'breaking-the-law': song('Breaking the Law', 'Judas Priest', 'metal'),
  'breakeven': song('Breakeven', 'The Script', 'pop', 'rock'),
  'brown-eyed-girl': song('Brown Eyed Girl', 'Van Morrison', 'rock', 'pop'),
  'come-as-you-are': song('Come as You Are', 'Nirvana', 'alternative'),
  'counting-stars': song('Counting Stars', 'OneRepublic', 'pop', 'rock'),
  'crash-my-party': song('Crash My Party', 'Luke Bryan', 'country'),
  'creep': song('Creep', 'Radiohead', 'alternative'),
  'cruel-summer': song('Cruel Summer', 'Taylor Swift', 'pop'),
  'cruise': song('Cruise', 'Florida Georgia Line', 'country'),
  'dancing-with-a-stranger': song('Dancing with a Stranger', 'Sam Smith and Normani', 'pop'),
  'day-in-the-life': song('A Day in the Life', 'The Beatles', 'rock'),
  'demons': song('Demons', 'Imagine Dragons', 'pop', 'rock'),
  'dont-forget-me': song('Don’t Forget Me', 'Red Hot Chili Peppers', 'alternative'),
  'dont-treat-me-bad': song('Don’t Treat Me Bad', 'FireHouse', 'metal', 'rock'),
  'dyer-maker': song('D’yer Mak’er', 'Led Zeppelin', 'rock'),
  'eight-days-a-week': song('Eight Days a Week', 'The Beatles', 'rock', 'pop'),
  'every-breath': song('Every Breath You Take', 'The Police', 'rock', 'pop'),
  'everyday-people': song('Everyday People', 'Sly and the Family Stone', 'soul', 'rock'),
  'evil-ways': song('Evil Ways', 'Santana', 'rock'),
  'fast-car': song('Fast Car', 'Tracy Chapman', 'songwriter'),
  'fire-and-ice': song('Fire and Ice', 'Pat Benatar', 'rock'),
  'flight-of-icarus': song('Flight of Icarus', 'Iron Maiden', 'metal'),
  'forget-you': song('Forget You', 'CeeLo Green', 'soul', 'pop'),
  'fortunate-son': song('Fortunate Son', 'Creedence Clearwater Revival', 'rock'),
  'free-fallin': song('Free Fallin’', 'Tom Petty', 'rock', 'songwriter'),
  'girl-crush': song('Girl Crush', 'Little Big Town', 'country'),
  'go-your-own-way': song('Go Your Own Way', 'Fleetwood Mac', 'rock'),
  'good': song('Good', 'Better Than Ezra', 'alternative'),
  'grapevine': song('I Heard It Through the Grapevine', 'Marvin Gaye', 'soul'),
  'happy-together': song('Happy Together', 'The Turtles', 'pop', 'rock'),
  'hate-me': song('Hate Me!', 'Children of Bodom', 'metal'),
  'hazy-shade': song('A Hazy Shade of Winter', 'Simon & Garfunkel', 'rock'),
  'heartbreak-hotel': song('Heartbreak Hotel', 'Elvis Presley', 'blues', 'rock'),
  'hello': song('Hello', 'Adele', 'pop', 'songwriter'),
  'help': song('Help!', 'The Beatles', 'rock', 'pop'),
  'here-i-go-again': song('Here I Go Again', 'Whitesnake', 'rock'),
  'hey-baby': song('Hey! Baby', 'Bruce Channel', 'pop'),
  'hey-joe': song('Hey Joe', 'The Jimi Hendrix Experience', 'rock', 'blues'),
  'hey-jude': song('Hey Jude', 'The Beatles', 'rock', 'pop'),
  'hey-stoopid': song('Hey Stoopid', 'Alice Cooper', 'metal'),
  'higher-ground': song('Higher Ground', 'Stevie Wonder', 'soul'),
  'highway-star': song('Highway Star', 'Deep Purple', 'rock', 'metal'),
  'holiday': song('Holiday', 'Green Day', 'rock'),
  'hotel-california': song('Hotel California', 'Eagles', 'rock'),
  'hound-dog': song('Hound Dog', 'Elvis Presley', 'blues', 'rock'),
  'how-blue': song('How Blue Can You Get', 'B.B. King', 'blues'),
  'hungry-heart': song('Hungry Heart', 'Bruce Springsteen', 'rock'),
  'i-remember-you': song('I Remember You', 'Skid Row', 'metal'),
  'if-i-die-young': song('If I Die Young', 'The Band Perry', 'country'),
  'im-yours': song('I’m Yours', 'Jason Mraz', 'pop', 'songwriter'),
  'imagine': song('Imagine', 'John Lennon', 'songwriter', 'rock'),
  'in-my-life': song('In My Life', 'The Beatles', 'rock', 'pop'),
  'island-in-the-sun': song('Island in the Sun', 'Weezer', 'alternative'),
  'johnny-b-goode': song('Johnny B. Goode', 'Chuck Berry', 'rock'),
  'just-like-heaven': song('Just Like Heaven', 'The Cure', 'alternative'),
  'just-the-way-you-are': song('Just the Way You Are', 'Billy Joel', 'pop', 'songwriter'),
  'key-to-the-highway': song('Key to the Highway', 'Big Bill Broonzy', 'blues'),
  'kokomo': song('Kokomo', 'The Beach Boys', 'pop'),
  'last-kiss': song('Last Kiss', 'J. Frank Wilson and the Cavaliers', 'pop'),
  'lay-down-sally': song('Lay Down Sally', 'Eric Clapton', 'rock'),
  'layla': song('Layla', 'Derek and the Dominos', 'rock', 'blues'),
  'let-her-go': song('Let Her Go', 'Passenger', 'songwriter'),
  'lets-get-it-on': song('Let’s Get It On', 'Marvin Gaye', 'soul'),
  'lets-work-together': song('Let’s Work Together', 'Canned Heat', 'blues', 'rock'),
  'like-a-rolling-stone': song('Like a Rolling Stone', 'Bob Dylan', 'songwriter', 'rock'),
  'lips-of-an-angel': song('Lips of an Angel', 'Hinder', 'rock', 'alternative'),
  'london-calling': song('London Calling', 'The Clash', 'rock'),
  'lose-yourself': song('Lose Yourself', 'Eminem'),
  'maggie-may': song('Maggie May', 'Rod Stewart', 'rock'),
  'midnight-hour': song('In the Midnight Hour', 'Wilson Pickett', 'soul'),
  'miss-you': song('Miss You', 'The Rolling Stones', 'rock'),
  'my-girl': song('My Girl', 'The Temptations', 'soul', 'pop'),
  'my-kinda-lover': song('My Kinda Lover', 'Billy Squier', 'rock'),
  'never-knew-love': song('Never Knew Love Like This Before', 'Stephanie Mills', 'soul', 'pop'),
  'never-say-never': song('Never Say Never', 'The Fray', 'alternative'),
  'night-chicago-died': song('The Night Chicago Died', 'Paper Lace', 'pop'),
  'night-moves': song('Night Moves', 'Bob Seger', 'rock'),
  'on-the-road-again': song('On the Road Again', 'Canned Heat', 'blues', 'rock'),
  'one-of-us': song('One of Us', 'Joan Osborne', 'pop', 'alternative'),
  'otherside': song('Otherside', 'Red Hot Chili Peppers', 'alternative'),
  'photograph': song('Photograph', 'Ed Sheeran', 'songwriter', 'pop'),
  'please-forgive-me': song('Please Forgive Me', 'Bryan Adams', 'rock'),
  'purple-haze': song('Purple Haze', 'The Jimi Hendrix Experience', 'rock'),
  'purple-rain': song('Purple Rain', 'Prince and the Revolution', 'rock', 'soul'),
  'queen-of-hearts': song('Queen of Hearts', 'Juice Newton', 'country'),
  'radioactive': song('Radioactive', 'Imagine Dragons', 'alternative', 'rock'),
  'redemption-song': song('Redemption Song', 'Bob Marley and the Wailers', 'songwriter'),
  'reincarnate': song('Reincarnate', 'Motionless in White', 'metal'),
  'remember-tomorrow': song('Remember Tomorrow', 'Iron Maiden', 'metal'),
  'rising-sun': song('The House of the Rising Sun', 'The Animals', 'rock', 'blues'),
  'rock-around-the-clock': song('Rock Around the Clock', 'Bill Haley and His Comets', 'rock'),
  'rock-lobster': song('Rock Lobster', 'The B-52’s', 'rock'),
  'rock-n-roll-fantasy': song('Rock ’n’ Roll Fantasy', 'Bad Company', 'rock'),
  'rock-n-roll-rebel': song('Rock ’n’ Roll Rebel', 'Ozzy Osbourne', 'metal'),
  'rockin-free-world': song('Rockin’ in the Free World', 'Neil Young', 'rock'),
  'rocky-mountain-high': song('Rocky Mountain High', 'John Denver', 'country', 'songwriter'),
  'runaway': song('Runaway', 'Del Shannon', 'rock'),
  'running-free': song('Running Free', 'Iron Maiden', 'metal'),
  'running-up-that-hill': song('Running Up That Hill', 'Kate Bush', 'pop'),
  'runaround-sue': song('Runaround Sue', 'Dion', 'pop', 'rock'),
  'sail-on-sailor': song('Sail On, Sailor', 'The Beach Boys', 'rock'),
  'save-tonight': song('Save Tonight', 'Eagle-Eye Cherry', 'alternative'),
  'self-esteem': song('Self Esteem', 'The Offspring', 'alternative', 'rock'),
  'september-ends': song('Wake Me Up When September Ends', 'Green Day', 'rock'),
  'she-looks-so-perfect': song('She Looks So Perfect', '5 Seconds of Summer', 'pop'),
  'smells-like': song('Smells Like Teen Spirit', 'Nirvana', 'alternative'),
  'snow': song('Snow (Hey Oh)', 'Red Hot Chili Peppers', 'rock'),
  'so-what': song('So What', 'P!nk', 'pop', 'rock'),
  'somebody-i-used-to-know': song('Somebody That I Used to Know', 'Gotye featuring Kimbra', 'alternative', 'pop'),
  'someone-like-you': song('Someone Like You', 'Adele', 'pop', 'songwriter'),
  'something-just-like-this': song('Something Just Like This', 'The Chainsmokers and Coldplay', 'pop'),
  'southern-cross': song('Southern Cross', 'Crosby, Stills & Nash', 'rock'),
  'springsteen': song('Springsteen', 'Eric Church', 'country'),
  'stairway': song('Stairway to Heaven', 'Led Zeppelin', 'rock'),
  'stand-by-me': song('Stand by Me', 'Ben E. King', 'soul'),
  'sultans': song('Sultans of Swing', 'Dire Straits', 'rock'),
  'sunday-morning': song('Sunday Morning', 'Maroon 5', 'alternative', 'pop'),
  'surrender': song('Surrender', 'Cheap Trick', 'rock'),
  'sweet-child': song('Sweet Child O’ Mine', 'Guns N’ Roses', 'rock'),
  'sympathy': song('Sympathy for the Devil', 'The Rolling Stones', 'rock'),
  'take-your-time': song('Take Your Time', 'Sam Hunt', 'country'),
  'teach-your-children': song('Teach Your Children', 'Crosby, Stills, Nash & Young', 'country', 'rock'),
  'tears-in-heaven': song('Tears in Heaven', 'Eric Clapton', 'songwriter', 'rock'),
  'the-joker': song('The Joker', 'Steve Miller Band', 'rock'),
  'the-weight': song('The Weight', 'The Band', 'rock'),
  'there-she-goes': song('There She Goes', 'The La’s', 'alternative'),
  'thrill-is-gone': song('The Thrill Is Gone', 'B.B. King', 'blues'),
  'tim-mcgraw': song('Tim McGraw', 'Taylor Swift', 'country'),
  'total-eclipse': song('Total Eclipse of the Heart', 'Bonnie Tyler', 'pop', 'rock'),
  'tuff-enuff': song('Tuff Enuff', 'The Fabulous Thunderbirds', 'blues', 'rock'),
  'umbrella': song('Umbrella', 'Rihanna featuring Jay-Z', 'pop'),
  'unskinny-bop': song('Unskinny Bop', 'Poison', 'metal', 'rock'),
  'venus': song('Venus', 'Bananarama', 'pop'),
  'wagon-wheel': song('Wagon Wheel', 'Darius Rucker', 'country'),
  'walk-right-in': song('Walk Right In', 'Dr. Hook'),
  'wannabe': song('Wannabe', 'Spice Girls', 'pop'),
  'watchtower': song('All Along the Watchtower', 'The Jimi Hendrix Experience', 'rock'),
  'we-are-never-ever': song('We Are Never Ever Getting Back Together', 'Taylor Swift', 'pop'),
  'whats-love': song('What’s Love Got to Do with It', 'Tina Turner', 'pop'),
  'when-will-i-be-loved': song('When Will I Be Loved', 'Linda Ronstadt', 'country', 'rock'),
  'while-my-guitar': song('While My Guitar Gently Weeps', 'The Beatles', 'rock', 'blues'),
  'whiter-shade': song('A Whiter Shade of Pale', 'Procol Harum', 'rock'),
  'with-or-without-you': song('With or Without You', 'U2', 'rock'),
  'you-belong-with-me': song('You Belong with Me', 'Taylor Swift', 'country', 'pop'),
  'you-can-call-me-al': song('You Can Call Me Al', 'Paul Simon', 'pop'),
  'you-make-me-feel': song('You Make Me Feel Like Dancing', 'Leo Sayer', 'pop'),
  'you-send-me': song('You Send Me', 'Sam Cooke', 'soul'),
  'youll-think-of-me': song('You’ll Think of Me', 'Keith Urban', 'country'),
  'youve-got-another': song('You’ve Got Another Thing Comin’', 'Judas Priest', 'metal'),
  'zombie': song('Zombie', 'The Cranberries', 'alternative'),
};

type Where = Part | Part[];

/** use('song', 'verse') or use('song', ['verse', 'chorus'], 'a short note'). */
function use(id: string, where: Where, note?: string, extra: Partial<Use> = {}): Use {
  return { song: id, parts: Array.isArray(where) ? where : [where], ...(note ? { note } : {}), ...extra };
}

/*
 * Bars are separated by |. Two chords in one bar share it. A slash gives the
 * scale degree in the bass: V/7 is the V chord over the seventh degree.
 */
function progression(
  id: string, mode: 'major' | 'minor', bars: string, uses: Use[], extra: { name?: string; blues?: true } = {},
): Progression {
  return { id, mode, bars: bars.split('|').map((bar) => bar.trim()), uses, ...extra };
}

export const PROGRESSIONS: Progression[] = [
  progression('I-V-vi-IV', 'major', 'I | V | vi | IV', [
    use('with-or-without-you', 'whole'),
    use('someone-like-you', 'chorus'),
    use('im-yours', ['verse', 'chorus']),
    use('cruise', ['verse', 'chorus']),
    use('wagon-wheel', ['verse', 'chorus'], 'every other line goes I, V, IV'),
    use('i-remember-you', 'chorus'),
    use('good', 'whole'),
    use('springsteen', 'chorus'),
    use('amazed', ['verse', 'chorus']),
    use('photograph', 'chorus'),
    use('demons', ['verse', 'chorus']),
  ]),
  progression('vi-IV-I-V', 'major', 'vi | IV | I | V', [
    use('one-of-us', ['verse', 'chorus']),
    use('save-tonight', 'whole'),
    use('self-esteem', 'verse'),
    use('snow', ['verse', 'chorus']),
    use('otherside', 'chorus'),
    use('apologize', ['verse', 'chorus']),
    use('youll-think-of-me', ['verse', 'chorus']),
    use('crash-my-party', 'verse'),
    use('holiday', ['verse', 'chorus']),
  ]),
  progression('IV-I-V-vi', 'major', 'IV | I | V | vi', [
    use('boulevard', 'chorus'),
    use('umbrella', 'chorus'),
    use('if-i-die-young', ['verse', 'chorus']),
    use('let-her-go', 'chorus'),
    use('we-are-never-ever', ['verse', 'chorus']),
    use('breakeven', ['intro', 'chorus']),
    use('anti-hero', 'loop'),
  ]),
  progression('V-vi-IV-I', 'major', 'V | vi | IV | I', [
    use('lips-of-an-angel', 'verse'),
    use('wannabe', 'chorus'),
    use('please-forgive-me', 'chorus'),
  ]),
  progression('I-vi-IV-V', 'major', 'I | vi | IV | V', [
    use('stand-by-me', ['verse', 'chorus']),
    use('last-kiss', ['verse', 'chorus']),
    use('be-my-baby', 'chorus'),
    use('every-breath', 'verse', 'the first line ends on vi'),
    use('dyer-maker', 'loop'),
    use('total-eclipse', 'chorus'),
    use('runaround-sue', 'chorus'),
    use('tim-mcgraw', 'loop'),
    use('born-to-run', 'ending'),
  ], { name: 'Fifties progression' }),
  progression('I-vi-ii-V', 'major', 'I | vi | ii | V', [
    use('you-send-me', 'verse'),
    use('hungry-heart', 'loop'),
    use('you-make-me-feel', ['verse', 'chorus']),
  ]),
  progression('I-vi-V-IV', 'major', 'I | vi | V | IV', [
    use('purple-rain', ['verse', 'ending']),
    use('surrender', 'chorus'),
  ]),
  progression('IV-I-vi-V', 'major', 'IV | I | vi | V', [
    use('fast-car', 'verse'),
  ]),
  progression('I-iii-vi-IV', 'major', 'I | iii | vi | IV', [
    use('someone-like-you', 'verse'),
    use('help', 'verse', 'each line then goes ♭VII, I'),
    use('take-your-time', 'chorus'),
    use('american-kids', 'chorus'),
    use('she-looks-so-perfect', ['verse', 'chorus']),
    use('so-what', 'chorus'),
    use('never-say-never', 'chorus'),
    use('cruel-summer', 'loop'),
    use('day-in-the-life', 'verse'),
  ]),
  progression('I-iii-IV-V', 'major', 'I | iii | IV | V', [
    use('lets-get-it-on', 'verse', 'some hear I with its third in the bass, not iii'),
    use('girl-crush', 'loop'),
  ]),
  progression('I-V-ii-IV', 'major', 'I | V | ii | IV', [
    use('you-belong-with-me', ['verse', 'chorus']),
    use('just-like-heaven', ['intro', 'verse']),
  ]),
  progression('I-ii-IV-V', 'major', 'I | ii | IV | V', [
    use('my-girl', 'pre-chorus'),
    use('dont-treat-me-bad', 'chorus'),
    use('baby-can-i-hold-you', 'ending'),
  ]),
  progression('I-IV-V', 'major', 'I | IV | V | V', [
    use('like-a-rolling-stone', 'chorus'),
    use('blitzkrieg-bop', 'verse'),
    use('when-will-i-be-loved', 'loop', 'two bars, IV and V share the second'),
    use('born-to-run', 'verse', 'two bars of I'),
    use('redemption-song', 'chorus', 'two bars, IV and V share the second'),
    use('lay-down-sally', 'chorus'),
    use('southern-cross', 'chorus', 'two bars, I and IV share the first', { ownKey: true }),
    use('all-small-things', 'loop'),
  ]),
  progression('IV-V-I', 'major', 'IV | V | I | I', [
    use('rocky-mountain-high', 'chorus'),
    use('queen-of-hearts', 'chorus', 'the end of each line'),
    use('imagine', 'chorus', 'III follows I'),
  ]),
  progression('I-IV-I-V', 'major', 'I | IV | I | V', [
    use('brown-eyed-girl', 'verse'),
    use('free-fallin', 'whole'),
    use('teach-your-children', 'verse'),
  ]),
  progression('I-IV-V-IV', 'major', 'I | IV | V | IV', [
    use('the-joker', 'verse'),
  ]),
  progression('I-IV', 'major', 'I | IV', [
    use('imagine', 'verse'),
    use('my-girl', 'verse'),
    use('everyday-people', 'whole'),
    use('midnight-hour', 'verse'),
    use('are-you-sure-hank', 'whole'),
    use('queen-of-hearts', 'verse', 'six bars of I, two of IV'),
    use('the-joker', 'chorus'),
  ]),
  progression('I-V-IV', 'major', 'I | V | IV | IV', [
    use('already-gone', ['verse', 'chorus']),
    use('there-she-goes', ['intro', 'chorus']),
    use('the-weight', 'chorus'),
    use('fortunate-son', 'chorus', 'back to I in the last bar'),
    use('rockin-free-world', 'chorus', undefined, { relative: true }),
    use('bad-moon-rising', 'verse', 'back to I for two bars'),
    use('here-i-go-again', 'intro'),
  ]),
  progression('I-V-IV-V', 'major', 'I | V | IV | V', [
    use('you-can-call-me-al', 'whole'),
    use('whats-love', 'chorus', undefined, { relative: true }),
  ]),
  progression('V-IV-I', 'major', 'V | IV | I | I', [
    use('maggie-may', 'verse'),
    use('go-your-own-way', 'verse', 'after an opening I'),
  ]),
  progression('vi-IV-V', 'major', 'vi | IV | V | V', [
    use('go-your-own-way', 'chorus'),
    use('redemption-song', 'bridge'),
    use('my-kinda-lover', 'chorus'),
  ]),
  progression('vi-V-IV-V', 'major', 'vi | V | IV | V', [
    use('night-moves', 'chorus'),
  ]),
  progression('IV-V-vi', 'major', 'IV | V | vi | vi', [
    use('something-just-like-this', 'loop'),
    use('dancing-with-a-stranger', 'whole', 'with a passing I before each repeat'),
  ]),
  progression('I-bVII-IV', 'major', 'I | bVII | IV | I', [
    use('sweet-child', 'verse'),
    use('back-in-black', 'verse'),
    use('hey-jude', 'ending'),
    use('sympathy', 'verse'),
    use('fortunate-son', 'verse'),
    use('southern-cross', 'verse'),
    use('unskinny-bop', 'verse'),
    use('night-moves', 'verse', 'I, ♭VII, IV, ♭VII'),
  ]),
  progression('bVI-bVII-I', 'major', 'bVI | bVII | I | I', [
    use('rock-n-roll-fantasy', 'verse', 'starts on I'),
    use('sail-on-sailor', ['chorus', 'ending']),
  ]),
  progression('I-bIII-IV', 'major', 'I | bIII | IV | I', [
    use('born-to-be-wild', 'verse'),
    use('purple-haze', 'verse', 'the home chord is a 7♯9'),
    use('on-the-road-again', 'verse', 'the home chord is a 7♯9'),
    use('tuff-enuff', 'chorus'),
    use('higher-ground', ['intro', 'verse'], 'the home chord is a 7♯9'),
  ]),
  progression('bVI-bIII-bVII-IV-I', 'major', 'bVI bIII | bVII IV | I | I', [
    use('hey-joe', 'verse'),
    use('day-in-the-life', 'bridge', undefined, { ownKey: true }),
  ]),
  progression('I-III-IV-iv', 'major', 'I | III | IV | iv', [
    use('creep', 'whole'),
    use('air-that-i-breathe', 'verse'),
  ]),
  progression('IV-iv-I', 'major', 'IV | iv | I | I', [
    use('in-my-life', 'verse', 'the end of each line'),
    use('september-ends', 'verse', 'the end of each line'),
    use('just-the-way-you-are', 'verse'),
    use('kokomo', 'verse'),
  ]),
  progression('I-II-IV-I', 'major', 'I | II | IV | I', [
    use('eight-days-a-week', ['verse', 'chorus']),
    use('forget-you', 'whole'),
  ]),
  progression('ii-V-I', 'major', 'ii | V | I | I', [
    use('sunday-morning', 'whole'),
    use('you-send-me', 'bridge'),
    use('night-chicago-died', 'verse'),
    use('maggie-may', 'verse', 'the end of the verse: ii and V three times, then I'),
  ]),
  progression('I-ii-V', 'major', 'I | I | ii | V', [
    use('be-my-baby', 'verse'),
    use('my-girl', 'chorus'),
  ]),
  progression('vi-ii-V-I', 'major', 'vi | ii | V | I', [
    use('island-in-the-sun', 'loop'),
  ]),
  progression('IV-V-iii-vi', 'major', 'IV | V | iii | vi', [
    use('never-knew-love', 'verse', 'after an opening I'),
    use('dont-treat-me-bad', 'verse', 'the end of the verse'),
  ], { name: 'Royal road' }),
  progression('I-V-vi-iii-IV-I-IV-V', 'major', 'I | V | vi | iii | IV | I | IV | V', [
    use('basket-case', 'verse', 'the last bars differ'),
  ], { name: 'Pachelbel’s canon' }),
  progression('descending-bass', 'major', 'I V/7 | vi I/5 | IV | V', [
    use('tears-in-heaven', 'verse'),
    use('whiter-shade', 'verse', 'iii in place of V, then on down to ii'),
  ], { name: 'Descending bass line' }),
  progression('I-VI7-II7-V7', 'major', 'I | VI7 | II7 | V7', [
    use('walk-right-in', 'verse'),
    use('alices-restaurant', 'whole'),
    use('hey-baby', 'chorus', 'ii in place of II7'),
  ], { name: 'Ragtime' }),

  progression('i-bVI-bIII-bVII', 'minor', 'i | bVI | bIII | bVII', [
    use('zombie', 'whole'),
    use('hey-stoopid', 'verse'),
    use('dont-forget-me', 'verse'),
    use('hate-me', 'riff', 'takes turns with i, ♭VII, ♭VI, ♭VII'),
  ]),
  progression('i-bVII-bVI-bVII', 'minor', 'i | bVII | bVI | bVII', [
    use('watchtower', 'whole'),
    use('somebody-i-used-to-know', 'chorus'),
    use('flight-of-icarus', 'chorus', 'with a passing v'),
    use('hate-me', 'riff', 'takes turns with i, ♭VI, ♭III, ♭VII'),
  ]),
  progression('i-bVI-bVII', 'minor', 'i | bVI | bVII | i', [
    use('aces-high', 'chorus'),
    use('breaking-the-law', 'riff'),
    use('hey-stoopid', 'chorus', undefined, { ownKey: true }),
    use('fire-and-ice', 'chorus'),
    use('layla', 'chorus'),
    use('running-up-that-hill', ['verse', 'chorus'], 'starts on ♭VI'),
    use('lose-yourself', 'chorus'),
  ]),
  progression('bVI-i-bVII', 'minor', 'bVI | i | bVII | bVII', [
    use('beautiful-tragedy', 'chorus'),
    use('reincarnate', 'chorus', 'two bars, i and ♭VII share the second'),
  ]),
  progression('i-bVII-bVI', 'minor', 'i | bVII | bVI | bVI', [
    use('rockin-free-world', 'verse'),
    use('stairway', 'ending'),
  ]),
  progression('i-bVII-bVI-V', 'minor', 'i | bVII | bVI | V', [
    use('sultans', 'verse'),
    use('happy-together', 'verse'),
    use('hazy-shade', 'intro'),
    use('runaway', 'verse'),
    use('before-he-cheats', 'loop'),
  ], { name: 'Andalusian cadence' }),
  progression('i-bVII', 'minor', 'i | bVII', [
    use('come-as-you-are', 'verse'),
    use('somebody-i-used-to-know', 'verse'),
    use('beat-it', 'chorus'),
    use('whats-love', 'verse'),
    use('aces-high', 'verse'),
  ]),
  progression('i-bIII-IV', 'minor', 'i | bIII | IV | i', [
    use('youve-got-another', 'chorus', 'power chords for ♭III and IV'),
  ]),
  progression('i-bIII-bVII-IV', 'minor', 'i | bIII | bVII | IV', [
    use('radioactive', 'loop'),
  ]),
  progression('i-bIII-bVII-bVI', 'minor', 'i | bIII | bVII | bVI', [
    use('counting-stars', 'loop'),
    use('hello', 'verse'),
  ]),
  progression('i-bIII-IV-bVI', 'minor', 'i | bIII | IV | bVI', [
    use('rising-sun', 'verse'),
    use('rock-n-roll-rebel', 'verse', 'power chords, ♭VII before the repeat'),
    use('running-free', 'ending', 'power chords, ♭VII before the repeat'),
    use('highway-star', 'chorus', 'power chords, starts on ♭III'),
  ]),
  progression('i-iv-bIII-bVI', 'minor', 'i | iv | bIII | bVI', [
    use('smells-like', 'whole', 'power chords'),
  ]),
  progression('i-iv', 'minor', 'i | iv', [
    use('miss-you', ['verse', 'chorus']),
  ]),
  progression('i-IV', 'minor', 'i | IV', [
    use('evil-ways', 'verse'),
    use('venus', 'verse'),
    use('grapevine', 'chorus'),
  ]),
  progression('i-iv-V', 'minor', 'i | iv | V | V', [
    use('rock-lobster', 'verse'),
  ]),
  progression('i-bII', 'minor', 'i | bII', [
    use('remember-tomorrow', 'verse'),
    use('london-calling', 'verse', 'takes turns with i, ♭III'),
  ]),
  progression('descending-bass-minor', 'minor', 'i V/7 | i/b7 IV/6 | bVI | bVII i', [
    use('stairway', 'intro'),
    use('while-my-guitar', 'verse', 'i in place of V'),
  ], { name: 'Descending bass line' }),
  progression('i-V-bVII-IV-bVI-bIII-iv-V', 'minor', 'i | V | bVII | IV | bVI | bIII | iv | V', [
    use('hotel-california', 'verse'),
  ]),

  progression('12-bar', 'major', 'I7 | I7 | I7 | I7 | IV7 | IV7 | I7 | I7 | V7 | IV7 | I7 | I7', [
    use('hound-dog', 'verse'),
    use('lets-work-together', 'whole'),
    use('baby-what-you-want', 'verse', 'stays on V in bar 10'),
    use('johnny-b-goode', 'whole', 'stays on V in bar 10'),
    use('rock-around-the-clock', 'verse', 'stays on V in bar 10'),
  ], { name: '12-bar blues', blues: true }),
  progression('12-bar-quick', 'major', 'I7 | IV7 | I7 | I7 | IV7 | IV7 | I7 | I7 | V7 | IV7 | I7 | I7', [
    use('how-blue', 'verse'),
  ], { name: '12-bar blues, quick change', blues: true }),
  progression('8-bar', 'major', 'I7 | V7 | IV7 | IV7 | I7 | V7 | I7 | V7', [
    use('key-to-the-highway', 'verse'),
  ], { name: '8-bar blues', blues: true }),
  progression('8-bar-one', 'major', 'I | I | I | I | IV7 | IV7 | V7 | I', [
    use('heartbreak-hotel', 'verse'),
  ], { name: '8-bar blues, four bars of I', blues: true }),
  progression('minor-blues', 'minor', 'i7 | i7 | i7 | i7 | iv7 | iv7 | i7 | i7 | bVImaj7 | V7 | i7 | i7', [
    use('thrill-is-gone', 'verse'),
  ], { name: '12-bar minor blues', blues: true }),
];
