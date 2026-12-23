/**
 * "Chrome on Android": enough for a member to recognise their own sign-in, and nothing more.
 * The result is built only from the fixed words below, never from the browser's own text.
 */
export function deviceName(userAgent: unknown): string | null {
  if (typeof userAgent !== 'string') return null;
  const text = userAgent.slice(0, 600);
  const first = (pairs: [RegExp, string][]) => pairs.find(([pattern]) => pattern.test(text))?.[1] ?? null;
  // Order matters: Edge, Opera and Samsung Internet also call themselves Chrome, and Chrome calls itself Safari.
  const browser = first([
    [/\b(Edg|EdgA|EdgiOS)\//, 'Edge'], [/\b(OPR|OPiOS|OPT)\/|Opera Mini/, 'Opera'], [/\bSamsungBrowser\//, 'Samsung Internet'],
    [/\b(Firefox|FxiOS)\//, 'Firefox'], [/\b(Chrome|CriOS|Chromium)\//, 'Chrome'], [/\bSafari\//, 'Safari'],
  ]);
  const system = first([
    [/\biPhone\b/, 'iPhone'], [/\biPad\b/, 'iPad'], [/\bAndroid\b/, 'Android'], [/\bWindows\b/, 'Windows'],
    // Safari on an iPad says it is a Mac, so the two cannot be told apart.
    [/\bMacintosh\b/, browser === 'Safari' ? 'Mac or iPad' : 'Mac'], [/\bCrOS\b/, 'Chromebook'], [/\bLinux\b/, 'Linux'],
  ]);
  if (browser && system) return `${browser} on ${system}`;
  return browser ?? system;
}
