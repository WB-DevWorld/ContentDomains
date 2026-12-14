import test from 'node:test';
import assert from 'node:assert/strict';
import { AI_JOB_KINDS, workerLanes } from '../dist/worker.js';

test('the worker runs AI jobs and other jobs in separate lanes with bounded sizes (M-116)', () => {
  const [ai, media] = workerLanes({});
  assert.deepEqual(ai.kinds, AI_JOB_KINDS);
  assert.equal(ai.excluded, null);
  assert.equal(media.kinds, null);
  assert.deepEqual(media.excluded, AI_JOB_KINDS);
  assert.equal(ai.size, 4);
  assert.equal(media.size, 1);
  const set = workerLanes({ WORKER_AI_CONCURRENCY: '8', WORKER_MEDIA_CONCURRENCY: '3' });
  assert.deepEqual(set.map((lane) => lane.size), [8, 3]);
  assert.deepEqual(workerLanes({ WORKER_AI_CONCURRENCY: '0', WORKER_MEDIA_CONCURRENCY: 'x' }).map((lane) => lane.size), [4, 1]);
  assert.deepEqual(workerLanes({ WORKER_AI_CONCURRENCY: '500', WORKER_MEDIA_CONCURRENCY: '99' }).map((lane) => lane.size), [32, 16]);
  for (const kind of ['write-article', 'regenerate-article', 'generate-image']) assert.ok(AI_JOB_KINDS.includes(kind));
});
