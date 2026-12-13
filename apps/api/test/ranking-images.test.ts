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
  assert.equal(styleMatchScore('Ghana weaving (all-back)', 'Four looks from the festival.', ['ghana', 'braids']), 0, 'one shared word is not enough');
  assert.equal(styleMatchScore('Low taper fade', 'A crisp mid fade.', ['fade']), 0);
  assert.equal(styleMatchScore('Short natural afro', 'Big afro, nothing added.', ['afro']), 0);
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
