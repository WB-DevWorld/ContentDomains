import test from 'node:test';
import assert from 'node:assert/strict';
import { pickRankingImages, styleMatchScore, stylePhrases } from '../dist/admin/ranking-images.js';

// Pictures for ranking entries (M-096): a photo is only borrowed when a post clearly names the style.
test('style names match captions and hashtags strictly', () => {
  assert.deepEqual(stylePhrases('Didi (cornrows)'), ['Didi', 'cornrows']);
  assert.equal(styleMatchScore('Knotless braids', 'Mid-back knotless braids, start to finish.', ['knotless']), 3);
  assert.equal(styleMatchScore('Twist-out', 'Day one and day five.', ['twistout', 'washday']), 3);
  assert.equal(styleMatchScore('Twist-out', 'Day five #twistout', []), 3, 'hashtags written in the caption count');
  assert.equal(styleMatchScore('Mid fade with design', 'Mid fade with a design on the side.', ['fade', 'hairdesign']), 2);
  assert.equal(styleMatchScore('Didi (cornrows)', 'Cornrows straight back.', ['cornrows']), 3);
  assert.equal(styleMatchScore('Locs', 'Loc attachments: before and after.', ['locs']), 3);
  assert.equal(styleMatchScore('Locs', 'Flocs of birds', []), 0, 'a one-word name needs the whole word');
  assert.equal(styleMatchScore('Ghana weaving (all-back)', 'Four looks from the festival.', ['ghana', 'festivalhair']), 0, 'one shared word is not enough');
  assert.equal(styleMatchScore('Silk press', 'Our wash bay. Deep condition with steam.', ['washday', 'salon']), 0);
  assert.equal(styleMatchScore('Short natural afro', 'Hand-carved ebony combs.', ['afrocomb', 'tools']), 0, 'a comb is not an afro');
  assert.equal(styleMatchScore('Bantu knots', 'Lovely community day', ['community']), 0);
});

test('a related style stands in, as a similar look, when no post names the style', () => {
  assert.equal(styleMatchScore('Low taper fade', 'A crisp mid fade.', ['fade']), 1);
  assert.equal(styleMatchScore('Short natural afro', 'Big afro, nothing added.', ['afro']), 1);
  assert.equal(styleMatchScore('Frontal wig', 'Afro fringe unit in black and wine.', ['wig', 'afrowig']), 1);
  assert.equal(styleMatchScore('Ghana weaving (all-back)', 'Neat straight-back lines.', ['cornrows']), 1, 'all-back weaving is the cornrows family');
  assert.equal(styleMatchScore('Burst fade', 'Mid fade, sharp line-up.', ['midfade']), 1);
});

test('each style gets its best post, and a photo is used once per list', () => {
  const post = (postId: string, caption: string, likes: number, image = true) => ({ postId, caption, hashtags: [], likes, publishedAt: 1,
    image: image ? { url: `/api/media/${postId}/content?postId=${postId}` } : null });
  const picks = pickRankingImages(['Knotless braids', 'Box braids', 'Silk press'], [
    post('a', 'Knotless braids, box braids style', 1),
    post('b', 'Knotless braids again', 9),
    post('c', 'Knotless braids, no photo', 50, false),
  ]);
  assert.equal(picks[0].postCount, 3);
  assert.equal(picks[0].image?.postId, 'b', 'most liked post with a photo');
  assert.equal(picks[1].image?.postId, 'a', 'the next style does not repeat the same photo');
  assert.deepEqual(picks[2], { postCount: 0, image: null });
});

test('exact matches choose photos first, then similar looks take what is left', () => {
  const post = (postId: string, caption: string, hashtags: string[] = []) => ({ postId, caption, hashtags, likes: 0, publishedAt: 1, image: { url: '/x/' + postId } });
  const picks = pickRankingImages(['Low taper fade', 'Mid fade', 'Burst fade'], [post('a', 'Mid fade, sharp.'), post('b', 'Clean fade on Saturday.')]);
  assert.equal(picks[1].image?.postId, 'a', 'Mid fade keeps its exact photo even though Low taper fade comes first');
  assert.equal(picks[1].image?.match, undefined);
  assert.equal(picks[0].image?.postId, 'b');
  assert.equal(picks[0].image?.match, 'similar');
  assert.equal(picks[2].image, null, 'no photo is repeated');
  assert.equal(picks[0].postCount, 0, 'similar posts are not counted as posts of the style');
});
