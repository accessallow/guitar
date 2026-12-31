// Frets per string, low E to high e. 'x' = string not played.
const SHAPES = {
  B: 'x24442', 'F#': '244322', Db: 'x46664', Ab: '466544', Eb: 'x68886', Bb: 'x13331',
  'G#m': '466444', 'D#m': 'x68876', Bbm: 'x13321', Fm: '133111', Cm: 'x35543', Gm: '355333',
  B7: 'x21202', 'F#7': '242322', Db7: 'x46464', Ab7: '464544', Eb7: 'x68686', Bb7: 'x13131',

  F: '133211', C: 'x32010', G: '320003', D: 'xx0232', A: 'x02220', E: '022100',
  Dm: 'xx0231', Am: 'x02210', Em: '022000', Bm: 'x24432', 'F#m': '244222', 'C#m': 'x46654',
  F7: '131211', C7: 'x32310', G7: '320001', D7: 'xx0212', A7: 'x02020', E7: '020100',
};

export const OPEN_MIDI = [40, 45, 50, 55, 59, 64]; // E2 A2 D3 G3 B3 E4
export const OPEN = [0, 0, 0, 0, 0, 0];
export const CHORDS = Object.fromEntries(
  Object.entries(SHAPES).map(([name, s]) => [name, [...s].map(c => (c === 'x' ? -1 : +c))]),
);

// Screen order, top to bottom. Less-used chords are the small rows.
export const ROWS = [
  { type: 'major', small: true, chords: ['B', 'F#', 'Db', 'Ab', 'Eb', 'Bb'] },
  { type: 'minor', small: true, chords: ['G#m', 'D#m', 'Bbm', 'Fm', 'Cm', 'Gm'] },
  { type: 'seventh', small: true, chords: ['B7', 'F#7', 'Db7', 'Ab7', 'Eb7', 'Bb7'] },
  { type: 'major', small: false, chords: ['F', 'C', 'G', 'D', 'A', 'E'] },
  { type: 'minor', small: false, chords: ['Dm', 'Am', 'Em', 'Bm', 'F#m', 'C#m'] },
  { type: 'seventh', small: false, chords: ['F7', 'C7', 'G7', 'D7', 'A7', 'E7'] },
];
