import test from 'node:test';
import assert from 'node:assert/strict';
import { knownRobot } from '../dist/content/known-robots.js';
import { AnalyticsEvents } from '../dist/analytics/analytics-events.js';
import { viewerKeyFor } from '../dist/promotions/ad-traffic.js';

const GOOGLEBOT = 'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
const PHONE = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

test('robots that name themselves are known', () => {
  for (const agent of [
    GOOGLEBOT, 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)',
    'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)', 'Googlebot-Image/1.0', 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)',
    'TelegramBot (like TwitterBot)', 'Mozilla/5.0 (Linux; Android 5.0) AppleWebKit/537.36 (compatible; Bytespider; spider-feedback@bytedance.com)',
    'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)', 'meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)',
    'WhatsApp/2.23.20.0', 'python-requests/2.31.0', 'curl/8.5.0', 'Go-http-client/2.0', 'node', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36',
    'Mozilla/5.0 (compatible; ChatGPT-User/1.0; +https://openai.com/bot)', '', '  ', undefined,
    'Mozilla/5.0 (compatible; YandexImages/3.0; +http://yandex.com/bots)', 'Mozilla/5.0 (compatible; Yahoo! Slurp; http://help.yahoo.com/help/us/ysearch/slurp)', 'SkypeUriPreview Preview/0.5',
    'Slack-ImgProxy (+https://api.slack.com/robots)', 'Mozilla/5.0 AppleWebKit/534+ (KHTML, like Gecko) BingPreview/1.0b', 'Mozilla/5.0 zgrab/0.x', 'Dart/3.2 (dart:io)', 'Mozilla/5.0 (Windows NT; Windows NT 10.0; en-US) WindowsPowerShell/5.1',
  ]) assert.equal(knownRobot(agent), true, String(agent));
});

test('people are never taken for robots, in any browser or app, or on a CUBOT phone', () => {
  for (const agent of [
    PHONE, 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
    'Mozilla/5.0 (Linux; Android 11; CUBOT NOTE 20) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Linux; Android 9; CUBOT_X19) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Linux; Android 9; Hafury_CUBOT) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
    'Opera/9.80 (Android; Opera Mini/36.2.2254/119.132; U; id) Presto/2.12.423 Version/12.16',
    'Mozilla/5.0 (Linux; Android 13; TECNO KI5k) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/443.0.0.23.229;]',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 309.0.0.28.111',
    'Mozilla/5.0 (Linux; Android 12; Infinix X6816) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/99.0.4844.88 Mobile Safari/537.36 musical_ly_2023 BytedanceWebview/d8a21c6',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
    'Mozilla/5.0 (Linux; U; Android 12; en-us; SM-A127F) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/100.0 UCBrowser/13.4 Mobile Safari/537.36',
  ]) assert.equal(knownRobot(agent), false, agent);
});

test('a signed-out robot leaves no search and no advert view; a signed-in member always counts', async () => {
  let writes = 0;
  const events = new AnalyticsEvents({ query: async () => { writes += 1; return { rows: [{ id: 'x' }], rowCount: 1 }; } } as any);
  const facts = { words: 'braids', area: '', domain: 'hair', results: 3, filtered: false };
  assert.equal(await events.recordSearch(facts, events.visitor(null, '10.0.0.1', GOOGLEBOT)), false);
  assert.equal(writes, 0);
  assert.equal(await events.recordSearch(facts, events.visitor(null, '10.0.0.1', PHONE)), true);
  assert.equal(await events.recordSearch(facts, events.visitor('6b3f1c2e-0000-4000-8000-000000000001', '10.0.0.1', 'curl/8.5.0')), true);
  const context = (userAgent: string) => ({ userAgent, address: '10.0.0.1', edgeCountry: 'GH' });
  assert.equal(viewerKeyFor('secret', null, context(GOOGLEBOT)), null);
  assert.match(viewerKeyFor('secret', null, context(PHONE))!, /^g:/);
  assert.match(viewerKeyFor('secret', 'ABC', context(GOOGLEBOT))!, /^a:abc$/);
});
