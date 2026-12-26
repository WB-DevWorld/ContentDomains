// Trial of the merge rules (M-172): this test fails on purpose, so that GitHub refuses the change.
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('fails on purpose', () => assert.fail('A trial: GitHub must refuse this change.'));
