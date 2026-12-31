import assert from "node:assert/strict";
import test from "node:test";
import { classesIn, parseRules, usedRules } from "../src/features/first-view/critical-css.ts";
import { firstView, withoutSheets } from "../src/features/first-view/first-view.ts";
import { firstViewOn, innerPath } from "../src/features/first-view/address.ts";

const used = (css: string, ...classes: string[]) => usedRules(parseRules(css), new Set(classes));

test("a rule stays only when the page has the classes that it needs", () => {
  assert.equal(used(".a{x:1}.b{x:2}.a.b{x:3}.a .c{x:4}", "a"), ".a{x:1}");
  assert.equal(used(".a.b{x:3}.c,.a{x:1}", "a", "b"), ".a.b{x:3}.c,.a{x:1}", "one of several selectors is enough");
  assert.equal(used("body{x:1}:root{--y:2}*{x:3}[hidden]{x:4}"), "body{x:1}:root{--y:2}*{x:3}[hidden]{x:4}");
});

test("when in doubt a rule stays", () => {
  for (const css of [".a:not(.gone){x:1}", ".a:is(.x,.y){x:1}", ".a:has(.z){x:1}", "@font-face{font-family:D}", "@keyframes k{from{x:1}to{x:2}}", ".md\\:up{x:1}", "@layer base{.gone{x:1}}"]) assert.equal(used(css, "a"), css);
});

test("rules inside screen sizes are chosen one by one, and an empty size is left out", () => {
  assert.equal(used("@media (max-width:760px){.a{x:1}.b{x:2}}@media print{.b{x:3}}", "a"), "@media (max-width:760px){.a{x:1}}");
});

test("brackets inside strings, comments and addresses do not end a rule", () => {
  const css = `.a{content:"}";background:url(data:image/svg+xml;x={1})}/* } */.a{x:2}`;
  assert.equal(used(css + ".b{x:3}", "a"), css);
});

test("the classes of a page are found once each", () => {
  assert.deepEqual([...classesIn('<p class="a b"><b class="a  c"></b>')], ["a", "b", "c"]);
});

const SHEET = '<link rel="stylesheet" href="/_next/static/chunks/one.css" data-precedence="next"/>';
const SCRIPT = '<script src="/_next/static/chunks/main.js" id="_R_" async=""></script>';
const page = (head = SHEET + SCRIPT, body = "") => `<!DOCTYPE html><html><head><title>T</title>${head}</head><body><p class="a">Hi</p>${body}<script>self.__next_f=[]</script></body></html>`;
const sheet = async () => ".a{color:red}.b{color:blue}";

test("a page gets the styles that it uses, and asks for sheets and scripts later", async () => {
  const html = await firstView(page('<link rel="preload" as="script" fetchPriority="low" href="/_next/static/chunks/main.js"/>' + SHEET + SCRIPT), sheet);
  assert.match(html, /<style id="first-styles">\.a\{color:red\}<\/style><noscript><link rel="stylesheet" href="\/_next\/static\/chunks\/one\.css"><\/noscript>/);
  assert.ok(!html.includes(SCRIPT) && !html.includes(SHEET) && !html.includes('as="script"'));
  assert.ok(html.includes('[["/_next/static/chunks/one.css","next"]],[["/_next/static/chunks/main.js","_R_"]]'), "each sheet keeps its place and each script its name");
  assert.ok(html.includes('<script>self.__next_f=[]</script>'), "the page's own data is not touched");
});

test("a page that is not as expected goes out as it was made", async () => {
  for (const html of [
    page(SHEET), page(SCRIPT), "", "plain words",
    page('<link rel="stylesheet" href="https://elsewhere.test/a.css"/>' + SHEET + SCRIPT),
    page('<script src="/_next/static/chunks/other.js" defer=""></script>' + SHEET + SCRIPT),
    page(SHEET + SCRIPT, SHEET),
  ]) assert.equal(await firstView(html, sheet), html);
});

test("styles that would not work inside the page leave it as it was made", async () => {
  // Another sheet name each time: a sheet is read once.
  for (const [i, css] of [".a{background:url(../x.png)}", ".a{content:'</style>'}", ".b{x:1}", ".a{x:" + "1".repeat(130_000) + "}"].entries()) {
    const html = page(SHEET.replace("one", "odd" + i) + SCRIPT);
    assert.equal(await firstView(html, async () => css), html);
  }
  await assert.rejects(firstView(page(SHEET.replace("one", "gone") + SCRIPT), async () => { throw new Error("no"); }));
});

test("only the style sheets leave the Link header", () => {
  assert.equal(withoutSheets('</a.css>; rel=preload; as="style", </f.woff2>; rel=preload; as="font"; crossorigin=""'), '</f.woff2>; rel=preload; as="font"; crossorigin=""');
  assert.equal(withoutSheets("</a.css>; rel=preload; as=style"), "");
});

test("the visitor's address comes back as it was", () => {
  assert.equal(innerPath(), "/");
  assert.equal(innerPath(["looks", "knots-in-osu-1a2b"]), "/looks/knots-in-osu-1a2b/");
  assert.equal(innerPath(["looks", "a/../b?c"]), "/looks/a%2F..%2Fb%3Fc/", "a part never becomes another address");
});

test("it can be turned off without a new version", () => {
  assert.equal(firstViewOn({}), true);
  assert.equal(firstViewOn({ MATLAO_FIRST_VIEW: "" }), true);
  assert.equal(firstViewOn({ MATLAO_FIRST_VIEW: " OFF " }), false);
});
