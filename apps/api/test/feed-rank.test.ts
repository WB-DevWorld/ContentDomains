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
