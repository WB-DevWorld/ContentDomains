/**
 * Programs that say what they are in the user agent: search engines, AI readers, link previews,
 * monitors and scripts. Nobody is behind them, so signed out they are never counted as a visitor
 * and a store never pays for them. One that names itself as an ordinary browser is not recognised;
 * the 30-minute rule still holds for it. Robots may open the same pages, without adverts or questions.
 */
// Many give an address to read about them, written +http. "bot" ends a word in every robot's name (Googlebot/2.1, GPTBot, Slackbot-LinkExpanding).
// CUBOT is a phone brand, so its owners must stay people.
const NAMED = /(?<!cu)bots?(?![a-z])|\+https?:|crawler|spider|slurp|headless|phantomjs|bingpreview|uripreview|imgproxy|feedfetcher|embedly|windowspowershell|zgrab|censys|statuscake|lighthouse|inspectiontool|google-extended|googleother|apis-google|mediapartners|facebookexternalhit|facebookcatalog|meta-external|(?:chatgpt|claude|perplexity|mistralai)-user|ia_archiver|scrapy/i;
/** Command-line tools and program libraries, always first in their user agent. */
const SCRIPT = /^(?:curl|wget|python|aiohttp|httpx|go-http-client|java|apache-httpclient|okhttp|axios|node|undici|got|libwww-perl|php|guzzlehttp|ruby|postmanruntime|whatsapp|umami|dart)\b/i;

/** True for a signed-out request that names itself as a robot, or names nothing at all. */
export function knownRobot(userAgent: unknown): boolean {
  const agent = typeof userAgent === 'string' ? userAgent.trim() : '';
  return !agent || NAMED.test(agent) || SCRIPT.test(agent);
}
