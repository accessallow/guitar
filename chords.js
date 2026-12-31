// Frets per string, low E to high e. 'x' = string not played.
const SHAPES = {
  B: 'x24442', 'F#': '244322', Db: 'x46664', Ab: '466544', Eb: 'x68886', Bb: 'x13331',
  'G#m': '466444', 'D#m': 'x68876', Bbm: 'x13321', Fm: '133111', Cm: 'x35543', Gm: '355333',
  B7: 'x21202', 'F#7': '242322', Db7: 'x46464', Ab7: '464544', Eb7: 'x68686', Bb7: 'x13131',

  F: '133211', C: 'x32010', G: '320003', D: 'xx0232', A: 'x02220', E: '022100',
  Dm: 'xx0231', Am: 'x02210', Em: '022000', Bm: 'x24432', 'F#m': '244222', 'C#m': 'x46654',
  F7: '131211', C7: 'x32310', G7: '320001', D7: 'xx0212', A7: 'x02020', E7: '020100',
};

// Shapes for the three add-on buttons, by root: C, C#, D, ... B.
const ADD_ONS = {
  sus4: ['x33011', 'x46674', 'xx0233', 'x68896', '022200', '133311', '244422', '330013', '466644', 'x02230', 'x13341', 'x24452'],
  m7: ['x35343', 'x46454', 'xx0211', 'x68676', '022030', '131111', '242222', '353333', '464444', 'x02010', 'x13121', 'x24232'],
  maj7: ['x32000', 'x46564', 'xx0222', 'xx1333', '021100', '1x3210', '2x3322', '320002', '4x5544', 'x02120', 'x13231', 'x24342'],
};
const toFrets = s => [...s].map(c => (c === 'x' ? -1 : +c));

export const OPEN_MIDI = [40, 45, 50, 55, 59, 64]; // E2 A2 D3 G3 B3 E4
export const OPEN = [0, 0, 0, 0, 0, 0];
export const CHORDS = Object.fromEntries(
  Object.entries(SHAPES).map(([name, s]) => [name, toFrets(s)]),
);

export const ADD_ON_NAMES = Object.keys(ADD_ONS);

const SEMITONE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
// The add-on goes on the chord's root: F, Fm or F7 with maj7 all give Fmaj7.
export function withAddOn(chord, addOn) {
  const root = chord.match(/^[A-G][#b]?/)[0];
  const n = (SEMITONE[root[0]] + (root[1] === '#' ? 1 : root[1] === 'b' ? 11 : 0)) % 12;
  return { name: root + addOn, frets: toFrets(ADD_ONS[addOn][n]) };
}

// Screen order, top to bottom. Less-used chords are the small rows.
export const ROWS = [
  { type: 'major', small: true, chords: ['B', 'F#', 'Db', 'Ab', 'Eb', 'Bb'] },
  { type: 'minor', small: true, chords: ['G#m', 'D#m', 'Bbm', 'Fm', 'Cm', 'Gm'] },
  { type: 'seventh', small: true, chords: ['B7', 'F#7', 'Db7', 'Ab7', 'Eb7', 'Bb7'] },
  { type: 'major', small: false, chords: ['F', 'C', 'G', 'D', 'A', 'E'] },
  { type: 'minor', small: false, chords: ['Dm', 'Am', 'Em', 'Bm', 'F#m', 'C#m'] },
  { type: 'seventh', small: false, chords: ['F7', 'C7', 'G7', 'D7', 'A7', 'E7'] },
];
