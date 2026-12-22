import test from 'node:test';
import assert from 'node:assert/strict';
import { captionTags, feedAnchor, feedDraw, isAfterFeedAnchor, rankFeedRows } from '../dist/content/feed-rank.js';

test('caption tags and surprise order are stable', () => {
  assert.deepEqual(captionTags('A #Locs look and #locs again'), ['locs']);
  assert.equal(feedDraw('post-a', 11), feedDraw('post-a', 11));
  const rows = [
    { id: 'b', accountId: 'one', publishedAt: 2 },
    { id: 'a', accountId: 'two', publishedAt: 3 },
    { id: 'c', accountId: 'one', publishedAt: 1 },
  ];
  const surprise = rankFeedRows(rows, 'surprise', new Set(), 11).map((row) => row.id);
  assert.deepEqual(surprise, rankFeedRows(rows, 'surprise', new Set(), 11).map((row) => row.id));
  assert.deepEqual(rankFeedRows(rows, 'discover', new Set(['one']), 1).map((row) => row.id), ['b', 'c', 'a']);
  assert.deepEqual(rankFeedRows(rows, 'following', new Set(['one']), 1).map((row) => row.id), ['a', 'b', 'c']);
  const follows = new Set(['one']);
  const discover = rankFeedRows(rows, 'discover', follows, 1);
  const anchor = feedAnchor(discover[0], 'discover', follows, 1);
  assert.deepEqual(
    discover.filter((row) => isAfterFeedAnchor(row, anchor, 'discover', follows, 1)).map((row) => row.id),
    discover.slice(1).map((row) => row.id),
  );
  const boosted = new Set(['two']);
  const jumped = discover.filter((row) => isAfterFeedAnchor(row, anchor, 'discover', boosted, 1)).map((row) => row.id);
  assert.equal(jumped.includes('a'), false);
  assert.deepEqual(jumped, ['c']);
});

test('For you starts with styles the viewer likes, then follows, then the newest (M-146)', () => {
  const rows = [
    { id: 'new', accountId: 'x', publishedAt: 9 }, { id: 'followed', accountId: 'f', publishedAt: 5 },
    { id: 'liked', accountId: 'x', publishedAt: 2, liked: true }, { id: 'both', accountId: 'f', publishedAt: 1, liked: true },
  ];
  const follows = new Set(['f']);
  const ranked = rankFeedRows(rows, 'discover', follows, 1);
  assert.deepEqual(ranked.map((row) => row.id), ['both', 'liked', 'followed', 'new']);
  ranked.forEach((row, index) => {
    const anchor = feedAnchor(row, 'discover', follows, 1);
    assert.deepEqual(ranked.filter((other) => isAfterFeedAnchor(other, anchor, 'discover', follows, 1)), ranked.slice(index + 1));
  });
  assert.deepEqual(rankFeedRows(rows, 'following', follows, 1).map((row) => row.id), ['new', 'followed', 'liked', 'both']);
});
