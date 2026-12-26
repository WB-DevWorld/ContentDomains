import test from 'node:test';
import assert from 'node:assert/strict';
import { exactQuery, searchWords, wordQuery, wordStyles } from '../dist/content/search-words.js';

const query = (q: string) => searchWords(q).map(wordQuery).join(' & ');

test('one word finds its other forms, and short words and names stay whole (M-168)', () => {
  for (const word of ['braider', 'Braiders', 'braiding', 'braided', 'braids']) assert.equal(query(word), '(braid:*)', word);
  for (const word of ['Osu', 'Tema', 'Madina', 'Adenta', 'knotless', 'silk']) assert.equal(query(word), `(${word.toLowerCase()}:*)`, word);
  assert.equal(query('locs'), '(loc | locs | dread:* | loctician:*)', 'never "local" or "location"');
  assert.equal(query('hairdresser'), query('stylists'));
  assert.equal(query('barbering'), query('barbershop'));
});

test('filler words are dropped only when something else is asked; at most eight words, no operators', () => {
  assert.equal(query('who does braids near me in Osu?'), '(braid:*) & (osu:*)');
  assert.equal(query('near me'), '(near:*) & (me:*)');
  assert.equal(query("osu | !braids:* & 'x'"), '(osu:*) & (braid:*) & (x:*)');
  assert.equal(query('%_'), '');
  assert.equal(searchWords('1 2 3 4 5 6 7 8 9 10').length, 8);
});

test('a word names its style categories', () => {
  const styles = (q: string) => searchWords(q).map(wordStyles);
  assert.deepEqual(styles('braider'), [['Braids']]);
  assert.deepEqual(styles('loctician osu'), [['Locs'], []]);
  assert.deepEqual(styles('wig'), [['Wigs']]);
});

test('a word with accents also finds it written without them, and other letters are never dropped (M-171)', () => {
  assert.equal(query('Ọ̀yọ́'), '(oyo:* | ọ̀yọ́:*)');
  assert.equal(query('Ọ̀yọ́'.normalize('NFD')), query('Ọ̀yọ́'));
  assert.equal(query('Lomé'), '(lome:* | lomé:*)');
  assert.deepEqual(searchWords('Lomé osu').map(exactQuery), ['(lomé | lome)', 'osu']);
  assert.equal(query('日本a'), '(日本a:*)');
  // A letter without a plain form keeps the word as typed: a space inside a query is an error.
  for (const word of ['cœur', 'aʋegame', 'nẵng', 'straße', 'ærø']) assert.equal(query(word), `(${word}:*)`, word);
  assert.equal(query('ℹ️ braids™ ✂️ tema ❤️'), '(braid:*) & (tema:*)', 'an emoji is no word');
  assert.equal(query('1️⃣ braids'), '(1:*) & (braid:*)');
});
