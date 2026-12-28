import test from 'node:test';
import assert from 'node:assert/strict';
import { parseWhatsapp } from '../dist/content/whatsapp.js';

test('a WhatsApp number is read the way people write it (M-178)', () => {
  for (const typed of ['024 123 4567', '0241234567', '+233 24 123 4567', '00233241234567', '233-24-123-4567', '24 123 4567']) assert.equal(parseWhatsapp(typed), '233241234567', typed);
  assert.equal(parseWhatsapp('+44 7700 900123'), '447700900123');
  for (const none of ['', '  ', null, undefined]) assert.equal(parseWhatsapp(none), null);
  for (const wrong of ['12345', '024 123', 'call me', '02412345678', '+0241234567', '+', '+233024123456', '447700900123', '14155550123', '412345678', 5]) assert.throws(() => parseWhatsapp(wrong), /WhatsApp number/, String(wrong));
});
