import { classesIn, parseRules, usedRules } from "./critical-css.ts";

/**
 * M-229: what a visitor sees first comes first. Next.js sends a page whose first drawing waits for every style
 * sheet, while the scripts and the main photo use the same slow connection. This puts the styles that the page
 * needs into the page itself, and lets the whole sheets and the scripts follow the main photos.
 *
 * It changes only a page that looks exactly as expected. Anything else goes out as Next.js made it, so an update
 * of Next.js can make pages slower, never broken.
 */
export const LATE_MS = 1500;
/** By then the other photos are asked for, whether the page is ready to use or not. */
const PHOTOS_MS = 5000;
/** More than this inside the page would cost more than it saves. */
export const MOST_STYLES = 120_000;

const SHEET = /<link rel="stylesheet" href="(\/_next\/static\/[\w./~-]+\.css(?:\?[\w=.~-]*)?)" data-precedence="([\w-]+)"\/?>/g;
const SCRIPT = /<script src="(\/_next\/static\/[\w./~-]+\.js(?:\?[\w=.~-]*)?)"(?: id="([\w-]+)")? async=""><\/script>/g;
const SCRIPT_HINT = /<link rel="preload" as="script" fetchPriority="low" href="\/_next\/static\/[^"]+"\/>/g;

/**
 * Photos marked lazy wait for the main ones, and for the scripts that make the page answer to a touch. A browser on a slow connection asks early for photos far below
 * the screen, and they then share the connection with everything else. Moved far to the side, a photo is not asked
 * for, and nothing on the page moves. Without scripts the rule is not there.
 */
const WAIT = `<script>document.head.insertAdjacentHTML("beforeend",'<style id="first-wait">img[loading=lazy]{transform:translateX(-99999px)!important}</style>')</script>`;

/**
 * Runs at the end of the page. The sheets go where they stood, before the scripts, so React finds them in place.
 * A touch or a key starts everything at once: somebody who acts waits for nothing.
 */
function startLater(sheets: string[][], scripts: string[][]): string {
  return `(function(sheets,scripts){
var begun=false,left=1,going=scripts.length,acts=["pointerdown","keydown","touchstart"];
function photos(){removeEventListener("scroll",photos);var wait=document.getElementById("first-wait");if(wait)wait.remove()}
function gone(){if(!--going)photos()}
function begin(){
if(begun)return;begun=true;
acts.forEach(function(a){removeEventListener(a,begin,true)});
var after=document.getElementById("first-styles").nextSibling;
sheets.forEach(function(s){var l=document.createElement("link");l.rel="stylesheet";l.href=s[0];l.setAttribute("data-precedence",s[1]);document.head.insertBefore(l,after)});
scripts.forEach(function(s){var e=document.createElement("script");e.src=s[0];if(s[1])e.id=s[1];e.async=true;e.onload=e.onerror=gone;document.head.appendChild(e)});
}
acts.forEach(function(a){addEventListener(a,begin,{capture:true,passive:true})});
addEventListener("scroll",photos,{passive:true});
setTimeout(begin,${LATE_MS});setTimeout(photos,${PHOTOS_MS});
function one(){if(!--left)begin()}
document.querySelectorAll('img[fetchpriority="high"]').forEach(function(p){if(!p.complete){left++;p.addEventListener("load",one);p.addEventListener("error",one)}});
requestAnimationFrame(function(){setTimeout(one,0)});
})(${JSON.stringify(sheets)},${JSON.stringify(scripts)})`;
}

type Parsed = ReturnType<typeof parseRules>;
const parsed = new Map<string, Parsed>();
const chosen = new Map<string, string>();

/** The styles for these classes. Pages of one kind mostly have the same classes, so the last answers are kept. */
async function stylesFor(html: string, sheets: string[], readSheet: (path: string) => Promise<string>): Promise<string> {
  const classes = classesIn(html);
  const key = sheets.join() + "|" + [...classes].sort().join(" ");
  const known = chosen.get(key);
  if (known !== undefined) { chosen.delete(key); chosen.set(key, known); return known; }
  const rules = await Promise.all(sheets.map(async path => {
    let sheet = parsed.get(path);
    if (!sheet) { sheet = parseRules(await readSheet(path)); parsed.set(path, sheet); }
    return sheet;
  }));
  const css = rules.map(sheet => usedRules(sheet, classes)).join("");
  chosen.set(key, css);
  if (chosen.size > 60) chosen.delete(chosen.keys().next().value!);
  return css;
}

export async function firstView(html: string, readSheet: (path: string) => Promise<string>): Promise<string> {
  const sheets = [...html.matchAll(SHEET)].map(([, href, precedence]) => [href, precedence]);
  const scripts = [...html.matchAll(SCRIPT)].map(([, src, id]) => (id ? [src, id] : [src]));
  const headEnd = html.indexOf("</head>"), bodyEnd = html.lastIndexOf("</body>");
  const all = (part: RegExp) => (html.match(part) ?? []).length;
  // Each sheet and each of Next.js's scripts must be one that was understood, and stand where it is expected. Only
  // browsers too old for this app run the one marked noModule, so it stays where it is.
  if (!sheets.length || !scripts.length || headEnd < 0 || bodyEnd < headEnd
    || all(/<link rel="stylesheet"/g) !== sheets.length || html.slice(headEnd).includes('<link rel="stylesheet"')
    || all(/<script src="\/_next\/(?![^>]*noModule)/g) !== scripts.length) return html;
  const css = await stylesFor(html, sheets.map(([href]) => href), readSheet);
  // An address in a sheet is relative to the sheet; inside the page it would point somewhere else.
  if (!css || css.length > MOST_STYLES || /<\/style/i.test(css) || /url\(\s*["']?(?![/"']|data:|https?:|#)/i.test(css)) return html;
  const links = sheets.map(([href]) => `<link rel="stylesheet" href="${href}">`).join("");
  let first = true;
  const body = (part: string) => part.replace(SCRIPT, "").replace(SCRIPT_HINT, "");
  const head = body(html.slice(0, headEnd)).replace(SHEET, () => {
    if (!first) return "";
    first = false;
    return `<style id="first-styles">${css}</style><noscript>${links}</noscript>${WAIT}`;
  });
  return head + body(html.slice(headEnd, bodyEnd)) + `<script>${startLater(sheets, scripts)}</script>` + html.slice(bodyEnd);
}

/** Next.js also names the sheets in a Link header, and a browser would fetch them at once. Everything else in it stays. */
export const withoutSheets = (link: string) => link.split(/,\s*(?=<)/).filter(part => !/;\s*as="?style"?/i.test(part)).join(", ");
