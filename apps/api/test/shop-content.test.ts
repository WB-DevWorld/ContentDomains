import test from 'node:test';
import assert from 'node:assert/strict';
import { productFromMedusa } from '../dist/shop/medusa.js';
import { forShelf } from '../dist/shop/shop.service.js';

// M-181: the words, pictures, documents and videos that staff choose for Matlao in the PIM, as the
// Commerce Bridge 0.30.0 writes them (its docs/MEDUSA.md and docs/PICTURE_STORE.md).
const id = (n: number) => String(n).padStart(26, '0').replace(/^0/, 'A');
const CHANNEL = `sc_${id(5)}`; const OTHER = `sc_${id(6)}`;
const at = (name: string) => `https://media.example.test/p1/${name}.webp`;
const store = { key: 'cetech', label: 'CETECH', mode: 'sell' as const };
const version = (n: number, size: string, more: object = {}) => ({ id: `variant_${id(n)}`, manage_inventory: false, calculated_price: { calculated_amount: 10 * n, currency_code: 'ghs' }, options: [{ value: size, option: { title: 'Size' } }], ...more });
const show = (more: object = {}, metadata: object = {}, currency = 'GHS', channel: string | null = CHANNEL): any => productFromMedusa({
  id: `prod_${id(1)}`, title: 'Work gloves', subtitle: 'Strong gloves.', description: '<p>The long text.</p>', status: 'published', images: [{ url: at('a') }, { url: at('b') }],
  variants: [version(1, 'M')], metadata: { company: 'cb', ...metadata }, ...more,
} as any, store, currency, channel ?? undefined, 'cb');
const words = (rows: object[]) => ({ cetech_local_texts: rows });
const row = (more: object) => ({ place: 'ghana', kind: 'country', country: 'GH', only_here: false, locale: 'en-GH', text: {}, ...more });
const here = { only_here: true, channels: [CHANNEL] };

test('M-181: words for Ghana and for Matlao alone fill each box on its own', () => {
  const product = show({}, words([
    row({ text: { title: 'Gloves for Ghana', short_description: 'Short for Ghana.', long_description: '<p>Long for Ghana.</p>' } }),
    row({ ...here, text: { title: 'Gloves on Matlao' } }),
    row({ ...here, place: null, kind: 'everywhere', country: null, text: { title: 'Everywhere on Matlao', short_description: 'Everywhere.' } }),
  ]));
  assert.deepEqual([product.title, product.description, product.details], ['Gloves on Matlao', 'Short for Ghana.', 'Long for Ghana.']);
  assert.equal(product.images[0].alt, 'Gloves on Matlao');
  const only = show({}, words([row({ ...here, place: null, kind: 'everywhere', country: null, text: { short_description: 'Everywhere.' } })]));
  assert.deepEqual([only.title, only.description, only.details], ['Work gloves', 'Everywhere.', 'The long text.']);
});

test('M-181: words that are not for this shopper or this shop are never shown', () => {
  const own = ['Work gloves', 'Strong gloves.', 'The long text.'];
  const text = { title: 'Wrong', short_description: 'Wrong', long_description: 'Wrong' };
  for (const [why, sent] of Object.entries({
    'another country': row({ country: 'TG', text }), 'another language': row({ locale: 'fr', text }), 'a language that only starts like English': row({ locale: 'enm', text }),
    'a town, which the shop does not ask for': row({ kind: 'city', place: 'ghana-accra', text }),
    'a shop that is not named': row({ only_here: true, text }), 'another shop': row({ only_here: true, channels: [OTHER], text }),
    'empty boxes': row({ text: { title: ' ', short_description: '<p>&nbsp;</p>', long_description: 7 } }), 'boxes that read as nothing': row({ text: { title: '&nbsp;', short_description: '&#160;', long_description: '<p>&#160;</p>' } }), 'nonsense': 'x', 'no text': row({ text: null }),
  })) { const p = show({}, words([sent as object])); assert.deepEqual([p.title, p.description, p.details], own, why); }
  assert.equal(show({}, { cetech_local_texts: 'x' }).title, own[0]);
  assert.equal(show({}, words([row({ ...here, text })]), 'GHS', null).title, own[0], 'without a channel no shop is known');
  assert.equal(show({ variants: [version(1, 'M', { calculated_price: { calculated_amount: 3, currency_code: 'usd' } })] }, words([row({ text })]), 'USD')?.title, own[0], 'in dollars the country is not known');
});

test('M-181: a long text for Ghana does not push out the short one, and is the short one when there is none', () => {
  const sent = words([row({ text: { long_description: '<p>Long for Ghana.</p><p>More.</p>' } })]);
  assert.equal(show({}, sent).description, 'Strong gloves.');
  assert.equal(show({ subtitle: null }, sent).description, 'Long for Ghana.');
});

const sizes = (name: string) => [400, 800, 1600].map((width) => ({ url: at(`${name}-${width}`), width, height: width }));
test('M-181: pictures bring their sizes and words, and a card only those of its own picture', () => {
  const product = show({}, { cetech_pictures: [{ url: at('a'), jpeg: 'x', sizes: sizes('a').reverse(), alt: 'A pair of yellow gloves' }, { url: at('b'), sizes: sizes('b') }] });
  assert.deepEqual(product.images[0], { src: at('a'), alt: 'A pair of yellow gloves', sizes: [400, 800, 1600].map((width) => ({ src: at(`a-${width}`), width })) });
  assert.equal(product.images[1].alt, 'Work gloves');
  const card = forShelf(product);
  assert.equal(card.images[0]!.sizes!.length, 3);
  assert.deepEqual(card.images[1], { src: at('b'), alt: 'Work gloves' });
  const bad = show({}, { cetech_pictures: [{ url: at('a'), sizes: [{ url: 'http://x.test/a', width: 400 }, { url: at('a, b'), width: 500 }, { url: at('c'), width: 'x' }, null] }, null, 'x'], cetech_picture_words: { [at('b')]: 'Seen from behind' } });
  assert.deepEqual(bad.images, [{ src: at('a'), alt: 'Work gloves' }, { src: at('b'), alt: 'Seen from behind' }]);
  assert.deepEqual(show({ images: [{ url: 'javascript:alert(1)' }, { url: 'http://x.test/a.png' }, { url: 'https:evil' }, { url: 'https://user:pw@x.test/a.png' }], thumbnail: at('t') }).images.map((i: any) => i.src), [at('t')]);
});

test('M-181: pictures, documents and videos chosen for Matlao stand in for the shared ones', () => {
  const metadata = {
    cetech_documents: [{ title: 'Shared manual', kind: 'manual', url: 'https://media.example.test/d1/shared.pdf' }], cetech_videos: [{ title: 'Shared video', kind: 'video', url: 'https://www.youtube.com/watch?v=1' }],
    cetech_media_by_channel: { [CHANNEL]: { cetech_pictures: [{ url: at('m'), sizes: sizes('m'), alt: 'For Matlao' }, { url: at('b') }], cetech_documents: [] }, [OTHER]: { cetech_pictures: [{ url: at('z') }] } },
  };
  const variants = [version(1, 'M', { thumbnail: at('a'), metadata: { cetech_variant_pictures: [at('a')] } }), version(2, 'L', { thumbnail: at('a'), metadata: { cetech_variant_pictures: [at('a'), at('b')] } })];
  const options = [{ id: 'o', title: 'Size', values: [{ value: 'M' }, { value: 'L' }] }];
  const product = show({ variants, options }, metadata);
  assert.deepEqual(product.images.map((i: any) => i.src), [at('m'), at('b')]);
  assert.equal(product.image, at('m'));
  assert.equal(product.documents, undefined, 'an empty list means none here');
  assert.deepEqual(product.videos, [{ title: 'Shared video', url: 'https://www.youtube.com/watch?v=1' }], 'what is not named is shared');
  assert.deepEqual(product.variations.map((v: any) => v.image), [null, at('b')], 'no version brings back a picture that was not chosen');
  const shared = show({ variants, options }, metadata, 'GHS', null);
  assert.deepEqual([shared.image, shared.variations.map((v: any) => v.image), shared.documents.length], [at('a'), [at('a'), at('a')], 1]);
  assert.deepEqual(show({}, { cetech_media_by_channel: { [CHANNEL]: { cetech_pictures: [] } } }).images, [], 'an empty list of pictures too');
});

test('M-181: documents and videos are links with words, on the product page only', () => {
  const product = show({}, {
    cetech_documents: [{ title: 'PG-20 user manual', kind: 'manual', url: 'https://media.example.test/d1/a.pdf' }, { title: 'PG-20', kind: 'sds', url: 'https://media.example.test/d1/b.pdf' }, { title: '', kind: 'certificate', url: 'https://media.example.test/d1/c.pdf' }, { title: 'x', kind: 'toString', url: 'https://media.example.test/d1/d.pdf' },
      { title: 'Bad', url: 'javascript:alert(1)' }, { title: 'Twice', url: 'https://media.example.test/d1/a.pdf' }, null],
    cetech_videos: 'x',
  });
  assert.deepEqual(product.documents.map((d: any) => [d.title, d.kind]), [['PG-20 user manual', undefined], ['PG-20', 'Safety data sheet'], ['Certificate', undefined], ['x', undefined]]);
  assert.equal(product.videos, undefined);
  assert.equal('documents' in forShelf(product), false);
});
