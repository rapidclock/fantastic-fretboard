"""
Counts which chords songs use, for the chords that Jam Mode suggests and the key it guesses. Writes src/data/song-chords.ts.

  python3 scripts/build-song-chords.py ROCK_CORPUS ROCK_LIST BILLBOARD

ROCK_CORPUS is the unpacked "rs200_harmony" folder of the Rolling Stone corpus,
version 2.1, by Trevor de Clercq and David Temperley (CC BY 4.0):
https://rockcorpus.midside.com. Of its two analyses of each song, this takes de
Clercq's. ROCK_LIST is the list of its songs and artists, "overview/rs200.txt" on
the same site. BILLBOARD is the unpacked "McGill-Billboard" folder of the McGill
Billboard annotations by Burgoyne, Wild and Fujinaga, "salami_chords" (CC0):
https://ddmal.ca/research/The_McGill_Billboard_Project_(Chord_Analysis_Dataset)/

Each song becomes one word. Every letter is a kind of chord that it uses,
counted from the home note of its main key: the root in semitones times four,
plus 0 for major, 1 for dominant 7, 2 for minor, 3 for diminished. Chords
without a third say nothing about their kind, so they are left out. A song that
is in both collections is counted once, from the Rolling Stone corpus.
"""
import collections, difflib, glob, os, re, sys

LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuv'
MAJOR, DOMINANT, MINOR, DIMINISHED = range(4)
STEPS = {'I': 0, 'II': 2, 'III': 4, 'IV': 5, 'V': 7, 'VI': 9, 'VII': 11}
PITCH = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def pitch(name):
    return (PITCH[name[0]] + name.count('#') - name.count('b')) % 12


def from_roman(sym):
    """'V7/ii', 'bVI', 'IVd7', 'viix7/V' as (semitones above home, kind)."""
    head, _, target = sym.partition('/')
    m = re.fullmatch(r'([#b]?)(VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i)([a-z0-9#]*)', head)
    if not m:
        return None
    sign, numeral, rest = m.groups()
    root = STEPS[numeral.upper()] + {'': 0, '#': 1, 'b': -1}[sign]
    if rest.startswith('5') or 's' in rest or (numeral == 'V' and not sign and rest == '11'):
        return None  # a power chord or a suspended one. V11 stands for a IV triad over the 5
    if rest[:1] in ('o', 'h', 'x'):
        kind = DIMINISHED
    elif numeral.islower():
        kind = MINOR
    elif 'd' in rest or (numeral == 'V' and not sign and re.match(r'7|65|43|42|9|13', rest)):
        kind = DOMINANT
    else:
        kind = MAJOR
    if target:
        above = from_roman(target)
        if not above:
            return None
        root += above[0]
    return root % 12, kind


def rock(folder, names):
    """Title, artist and [(home note, chord)] for each song, with its rules written out."""
    listed = dict((row[0], row[2:4]) for row in (line.split('\t') for line in open(names, encoding='latin-1')) if len(row) > 3)
    for path in sorted(glob.glob(os.path.join(folder, '*_tdc.har'))):
        rules = {}
        for line in open(path, errors='replace'):
            line = line.split('%')[0].strip()
            if ':' in line:
                name, body = line.split(':', 1)
                rules[name.strip()] = body.split()
        out = []

        def write_out(name, home=None, depth=0):
            """A new home note holds until the end of the rule that it stands in."""
            for word in rules.get(name, []) if depth < 12 else []:
                key = re.fullmatch(r'\[([A-G][#b]?)\]', word)
                if key:
                    home = pitch(key.group(1))
                elif word.startswith('$'):
                    part, _, times = word[1:].partition('*')
                    for _ in range(int(times) if times.isdigit() else 1):
                        write_out(part, home, depth + 1)
                else:
                    chord = from_roman(word)
                    if chord:
                        out.append((home, chord))

        write_out('S')
        # the list writes four of the file names a little differently
        yield *listed[difflib.get_close_matches(os.path.basename(path)[:-8], listed, 1)[0]], out


def billboard(folder):
    for path in sorted(glob.glob(os.path.join(folder, '*', 'salami_chords.txt'))):
        title, artist, home, out = '', '', None, []
        for line in open(path):
            if line.startswith('# title:'):
                title = line[8:].strip()
            elif line.startswith('# artist:'):
                artist = line[9:].strip()
            elif line.startswith('# tonic:'):
                home = pitch(line[8:].strip())
            for name, kind in re.findall(r'\b([A-G][#b]*):([^ |/]+)', line.split('\t', 1)[1] if '\t' in line else ''):
                notes = re.match(r'1\((.+)\)', kind)  # written out as single notes
                if notes:
                    kind = {'b3': 'min', '3': '7' if 'b7' in notes[1] else 'maj'}.get(next(iter(re.findall(r'(?<!\d)b?3', notes[1])), ''), '1')
                if re.match(r'(5|1(?!\d)|sus)', kind):  # no third
                    continue
                if re.match(r'(dim|hdim)', kind):
                    k = DIMINISHED
                elif kind.startswith('min'):
                    k = MINOR
                elif re.match(r'(7|9|11|13|aug\(b7)', kind) or re.match(r'maj6?\(b7', kind):
                    k = DOMINANT
                elif re.match(r'(maj|aug)', kind):
                    k = MAJOR
                else:
                    continue
                out.append((home, ((pitch(name) - home) % 12, k)))
        yield title, artist, out


def plain(name):
    """A name to compare: without what stands in brackets, "The" or "A" in front, signs and spaces."""
    return re.sub(r'^(the|an?) |[^a-z0-9]', '', re.sub(r'\(.*?\)', '', name.lower().replace('&', 'and')).strip())


songs = {'major': [], 'minor': []}
seen = collections.defaultdict(list)
for source in (rock(*sys.argv[1:3]), billboard(sys.argv[3])):
    for title, artist, chords in source:
        by = plain(artist)
        if not chords or any(by[:5] in other or other[:5] in by for other in seen[plain(title)]):
            continue
        seen[plain(title)].append(by)
        main = collections.Counter(home for home, _ in chords).most_common(1)[0][0]
        used = collections.Counter(chord for home, chord in chords if home == main)
        major, minor = used[0, MAJOR] + used[0, DOMINANT], used[0, MINOR]
        if not major and not minor:
            continue
        songs['major' if major >= minor else 'minor'].append(''.join(sorted(LETTERS[root * 4 + kind] for root, kind in used)))

print({mode: len(words) for mode, words in songs.items()})
with open(os.path.join(os.path.dirname(__file__), '../src/data/song-chords.ts'), 'w') as f:
    f.write('/**\n * The chords that songs use, one word for each song, counted from the home note of its main key.\n * Made by scripts/build-song-chords.py, which explains the letters. The songs are hits from the\n * 1950s to the 2000s in the Rolling Stone corpus (de Clercq and Temperley, CC BY 4.0) and the\n * McGill Billboard annotations (CC0).\n */\n')
    for mode, words in songs.items():
        f.write(f"export const {mode.upper()}_SONGS = '{' '.join(sorted(words))}';\n")
