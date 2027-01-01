// Run with: node test.mjs
// Checks that every chord has the right notes and every note has a recording.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ADD_ON_NAMES, CHORDS, OPEN_MIDI, ROWS, withAddOn } from './chords.js';

const PC = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, Ab: 8, A: 9, Bb: 10, B: 11 };
const KIND = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10] };

const shown = ROWS.flatMap(r => r.chords);
assert.equal(new Set(shown).size, 36);
assert.deepEqual([...shown].sort(), Object.keys(CHORDS).sort());

const notes = new Map();
for (const name of shown) {
  const [, root, kind] = name.match(/^([A-G][#b]?)(m|7)?$/);
  const want = KIND[kind ?? ''].map(i => (PC[root] + i) % 12).sort((a, b) => a - b);
  const midi = CHORDS[name].map((f, s) => (f < 0 ? null : OPEN_MIDI[s] + f));
  const got = [...new Set(midi.filter(m => m !== null).map(m => m % 12))].sort((a, b) => a - b);
  // The usual open C7 shape leaves out the 5th, as guitarists play it.
  const allowed = name === 'C7' ? want.filter(n => n !== 7) : want;
  assert.deepEqual(got, allowed, `${name} has the wrong notes`);
  assert.equal(midi.find(m => m !== null) % 12, PC[root], `${name} does not start on its root`);
  midi.forEach((m, s) => m !== null && notes.set(`${s}:${m}`, [m, s]));
}
const ADD = { sus4: [0, 5, 7], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11] };
const added = new Set();
for (const addOn of ADD_ON_NAMES) for (const chord of shown) {
  const { name, frets } = withAddOn(chord, addOn);
  const root = PC[chord.match(/^[A-G][#b]?/)[0]];
  const midi = frets.map((f, s) => (f < 0 ? null : OPEN_MIDI[s] + f));
  const got = [...new Set(midi.filter(m => m !== null).map(m => m % 12))].sort((a, b) => a - b);
  assert.deepEqual(got, ADD[addOn].map(i => (root + i) % 12).sort((a, b) => a - b), `${name} has the wrong notes`);
  assert.equal(midi.find(m => m !== null) % 12, root, `${name} does not start on its root`);
  midi.forEach((m, s) => m !== null && notes.set(`${s}:${m}`, [m, s]));
  added.add(`${root}${addOn}`);
}
assert.equal(added.size, 36);
OPEN_MIDI.forEach((m, s) => notes.set(`${s}:${m}`, [m, s]));

const low = Math.min(...[...notes.values()].map(n => n[0])), high = Math.max(...[...notes.values()].map(n => n[0]));
assert.ok(low >= 40 && high <= 70, 'a chord needs a note that notes.bin does not have');
const bin = readFileSync(new URL('notes.bin', import.meta.url));
let total = 31 * 4;
for (let i = 0; i < 31; i++) total += bin.readUInt32LE(i * 4);
assert.equal(total, bin.length, 'notes.bin is damaged');

// A release only reaches phones when VERSION in sw.js changes.
const sw = readFileSync(new URL('sw.js', import.meta.url), 'utf8');
const hash = createHash('sha256');
for (const f of sw.match(/FILES = \[(.*)\]/)[1].match(/[^', ]+/g)) {
  const data = readFileSync(new URL(f === './' ? 'index.html' : f, import.meta.url));
  hash.update(/\.(js|css|svg|webmanifest)$|^\.\/$/.test(f) ? data.toString().replaceAll('\r\n', '\n') : data);
}
const version = hash.digest('hex').slice(0, 8);
assert.equal(sw.match(/VERSION = '(.*)'/)[1], version, `set VERSION in sw.js to '${version}'`);
console.log(`36 chords and 36 add-on chords correct, notes ${low}-${high} all recorded, notes.bin ${Math.round(bin.length / 1024)} KB.`);
