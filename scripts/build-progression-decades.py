"""
Finds the decades in which a progression was unusually common, for the badges on
the Chord Progressions page. Writes src/data/progression-decades.ts.

  python3 scripts/build-progression-decades.py BILLBOARD INDEX

BILLBOARD is the unpacked "McGill-Billboard" folder of the McGill Billboard
annotations by Burgoyne, Wild and Fujinaga, "salami_chords" (CC0), and INDEX the
list of songs with their chart dates, both from
https://ddmal.ca/research/The_McGill_Billboard_Project_(Chord_Analysis_Dataset)/
They are a random sample of the US charts from August 1958 to 1991.

For later years there is one published count, of the progression I-V-vi-IV and
its turns, in every song of the Billboard Year-End Hot 100 from 1990 to 2016:
Mark Richards, "Tonal Ambiguity in Popular Music's Axis Progressions", Music
Theory Online 23.3 (2017), appendices 1 to 4:
https://mtosmt.org/issues/mto.17.23.3/mto.17.23.3.richards.html

A song of the first collection counts when a progression fills most of one of
its sections. Only the progression that fits a section best gets it.

The rule for a badge, on the share of a decade's songs that use the progression:
- the decade with the highest share gets it, if that is at least twice the
  average of the other decades and is not down to chance (see SURE);
- the decade before or after joins it, if it has at least half the highest share
  and at least twice the share of every other decade;
- a progression with fewer than FEWEST songs gets none;
- all of this has to come out the same with and without intros, solos and endings.
The first collection has only 21 songs from the 1950s, and is not used after 1989.
Those 21 can't give a badge by themselves, only join the 1960s, and only if they pass the test for chance.
"""
import collections, csv, glob, math, os, re, sys

FOLDER = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FEWEST = 8
SURE = 0.05  # false discoveries among all progressions tested (Benjamini and Hochberg)
MOST = 0.7  # how much of a section has to be the progression
SMALL = 1950

# Richards' appendices, each song and year once. The few with another chord in the loop are left out,
# except for iii in place of V, which is on the page as a progression of its own.
LATER_SONGS = {1990: 1015, 2000: 1000, 2010: 700}
LATER = {
    'vi-IV-I-V': {1990: 17, 2000: 46, 2010: 58},
    'IV-I-V-vi': {1990: 2, 2000: 14, 2010: 31},
    'I-V-vi-IV': {1990: 31, 2000: 67, 2010: 29},
    'V-vi-IV-I': {1990: 2, 2000: 5, 2010: 3},
    'I-iii-vi-IV': {2000: 8, 2010: 16},
    'vi-IV-I-iii': {1990: 1, 2010: 6},
}

# Richards counts Am F C G whether Am or C is heard as home, so these two are counted as one.
SAME = {'i-bVI-bIII-bVII': 'vi-IV-I-V'}

# The count starts at the end of the 1950s, so this one rests on a textbook. Its section on
# four-chord schemas says that I-vi-IV-V was common in ballads of the 1950s and early 1960s:
# https://viva.pressbooks.pub/openmusictheory/chapter/4-chord-schemas/
TEXTBOOK = {'I-vi-IV-V': 1950}

STEPS = {'I': 0, 'II': 2, 'III': 4, 'IV': 5, 'V': 7, 'VI': 9, 'VII': 11}
PITCH = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def pitch(name):
    return (PITCH[name[0]] + name.count('#') - name.count('b')) % 12


def changes(chords):
    """A held chord counts once."""
    return [chord for i, chord in enumerate(chords) if i == 0 or chord != chords[i - 1]]


def progressions():
    """The id and the loop of each progression on the page, as (half steps above home, minor)."""
    with open(os.path.join(FOLDER, 'src/data/progressions.ts')) as f:
        text = f.read()
    for name, bars in re.findall(r"^  progression\('([^']+)', '\w+', '([^']+)'", text, re.M):
        loop = []
        for symbol in bars.replace('|', ' ').split():
            sign, numeral = re.match(r'([b#]?)([IViv]+)', symbol).groups()
            root = STEPS[numeral.upper()] + {'': 0, 'b': -1, '#': 1}[sign]
            loop.append((root % 12, numeral.islower()))
        loop = changes(loop)
        yield name, loop[:-1] if len(loop) > 2 and loop[0] == loop[-1] else loop


def billboard(folder, index):
    """(decade, [(whether it is sung, its chords)]) for each song, the chords counted from the home note."""
    with open(index) as f:
        dates = {int(row['id']): row['chart_date'] for row in csv.DictReader(f)}
    seen = set()
    for path in sorted(glob.glob(os.path.join(folder, '*', 'salami_chords.txt'))):
        with open(path) as f:
            lines = f.read().splitlines()
        about = dict(line[2:].split(': ', 1) for line in lines if line.startswith('# ') and ': ' in line)
        if (about['title'], about['artist']) in seen:
            continue  # a song can be in the sample twice
        seen.add((about['title'], about['artist']))
        home, sections = None, []
        for line in lines:
            if line.startswith('# tonic:'):
                home = pitch(line.split(':')[1].strip())
            if '\t' not in line:
                continue
            text = line.split('\t', 1)[1]
            before = text.split('|')[0]
            if re.match(r"[A-Z]'*, ", before) or re.match(r'[a-z]', before):
                sections.append((not re.search(r'intro|outro|coda|fadeout|solo|interlude|instrumental|trans', before), []))
            bars = re.search(r'\|(.*)\|', text)
            if not bars or not sections:
                continue
            times = re.search(r'\|\s*x(\d+)', text)
            chords = []
            for root, kind in re.findall(r'(?<!\S)([A-G][#b]*):([^\s/]+)', bars[1]):
                minor = None if kind in ('1', '5') or kind.startswith('sus') else kind.startswith('min')
                chords.append(('odd' if kind.startswith(('dim', 'hdim', 'aug')) else (pitch(root) - home) % 12, minor))
            sections[-1][1].extend(chords * (int(times[1]) if times else 1))
        yield int(dates[int(path.split(os.sep)[-2])][:3] + '0'), [(sung, changes(chords)) for sung, chords in sections if chords]


def fits(chord, played):
    """A power chord or a suspended one fits both major and minor."""
    return chord[0] == played[0] and played[1] in (chord[1], None)


def share(loop, section):
    """How much of the section is this loop, played at least twice, or once if it is long."""
    i = times = 0
    while i <= len(section) - len(loop):
        if all(fits(chord, section[i + j]) for j, chord in enumerate(loop)):
            times += 1
            i += len(loop)
        else:
            i += 1
    enough = times >= 2 or (times == 1 and (len(loop) >= 5 or len(section) <= len(loop) + 1))
    return times * len(loop) / len(section) if enough else 0


def chance(some, of, others, among):
    """Fisher's exact test: how likely so many or more would be if the two groups were alike."""
    users, songs = some + others, of + among
    ways = sum(math.comb(users, k) * math.comb(songs - users, of - k) for k in range(some, min(users, of) + 1))
    return ways / math.comb(songs, of)


def badges(loops, collection, sung_only):
    songs, used = collections.Counter(), collections.defaultdict(collections.Counter)
    for decade, sections in collection:
        songs[decade] += 1
        hits = set()
        for section in [chords for sung, chords in sections if sung or not sung_only]:
            best = max((share(loop, section), len(loop)) for loop in loops.values())
            if best[0] >= MOST:
                hits |= {name for name, loop in loops.items() if (share(loop, section), len(loop)) == best}
        for name in {SAME.get(name, name) for name in hits}:
            used[name][decade] += 1

    tested = []
    for name in loops.keys() - SAME.keys():
        count, total = dict(used[name]), {decade: n for decade, n in songs.items() if decade < 1990}
        if name in LATER:
            count, total = {**count, **LATER[name]}, {**total, **LATER_SONGS}
        count = {decade: count.get(decade, 0) for decade in sorted(total)}
        if sum(count.values()) < FEWEST:
            continue
        part = {decade: count[decade] / total[decade] for decade in count}

        def luck(decade, rest):
            return chance(count[decade], total[decade], sum(count[d] for d in rest), sum(total[d] for d in rest))

        peak = max((decade for decade in part if decade != SMALL), key=part.get)
        rest = [decade for decade in part if decade not in (peak, SMALL)]
        twice = part[peak] >= 2 * sum(part[d] for d in rest) / len(rest)
        badge = [peak] if twice else []
        for near in (peak - 10, peak + 10):
            others = [decade for decade in rest if decade != near]
            if len(badge) == 1 and near in part and part[near] >= part[peak] / 2 and all(part[near] >= 2 * part[d] for d in others):
                if near != SMALL or luck(near, others) <= SURE:
                    badge.append(near)
        tested.append((luck(peak, rest), name, badge, ', '.join(f'{d}s {count[d]}/{total[d]}' for d in count)))

    tested.sort()
    passed = max((i for i, one in enumerate(tested, 1) if one[0] <= SURE * i / len(tested)), default=0)
    print('\nWithout intros, solos and endings' if sung_only else 'All sections')
    for i, (luck, name, badge, shares) in enumerate(tested, 1):
        print(f'{luck:.5f}  {name}: {shares}  {sorted(badge) if badge and i <= passed else ""}')
    return {name: sorted(badge) for _, name, badge, _ in tested[:passed] if badge}


def main(folder, index):
    loops, collection = dict(progressions()), list(billboard(folder, index))
    every, sung = badges(loops, collection, False), badges(loops, collection, True)
    found = {name: badge for name, badge in every.items() if sung.get(name) == badge}
    found.update({name: found[other] for name, other in SAME.items() if other in found})
    for name, decade in TEXTBOOK.items():
        found[name] = sorted({decade, *found.get(name, [])})

    with open(os.path.join(FOLDER, 'src/data/progression-decades.ts'), 'w') as f:
        f.write('/**\n * The decades in which a progression was at least twice as common in US hits as, on average, in the others counted.\n'
                ' * Made by scripts/build-progression-decades.py, which explains the count, its sources and the whole rule.\n */\n'
                'export const DECADES: Record<string, number[]> = {\n')
        for name in loops:
            if name in found:
                f.write(f"  '{name}': {found[name]},\n")
        f.write('};\n')


if __name__ == '__main__':
    main(*sys.argv[1:])
