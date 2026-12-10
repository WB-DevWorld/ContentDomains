import test from 'node:test';
import assert from 'node:assert/strict';
import { captionTags, feedDraw, rankFeedRows } from '../dist/content/feed-rank.js';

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
});
