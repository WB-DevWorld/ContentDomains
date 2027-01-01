/**
 * A page drawn on the server (M-175) shows its buttons before its scripts have arrived, and a press in that
 * time did nothing. This small script stands in the page itself and notes the presses; when the page runs and
 * knows who is there, they are done in the same order, each after the one before (M-229).
 */
export type EarlyPress = { button: HTMLButtonElement | null; name: string; nth: number; at: number; /** The address it was pressed on: a press never follows somebody to another page. */ page: string };
type Watch = { presses: EarlyPress[]; stop: () => void };
declare global { interface Window { matlaoEarly?: Watch } }

/** Later than this the person has gone on to something else, and a page that acts by itself would only surprise. */
export const EARLY_PRESS_MS = 20_000;
/** What somebody fills in or chooses: presses made before it may no longer be meant, so they are dropped. */
export const FIELDS = "input,select,textarea,label";

/**
 * Runs before anything else, so it is written for the page as it comes: no imports, nothing newer than the
 * browsers Matlao supports. Only plain buttons: a form's own button has already sent its form.
 * Nothing answers yet, so the same button again is somebody waiting, not a second wish; only a button marked
 * data-each-press (one more, one fewer) counts every time. At most thirty are kept.
 */
export const EARLY_PRESS_SCRIPT = `(function(){
  var name=function(b){return (b.getAttribute("aria-label")||b.textContent||"").replace(/\\s+/g," ").trim()};
  var watch={presses:[],stop:function(){document.removeEventListener("click",note,true)}};
  function note(e){
    var t=e.target,list=watch.presses;
    if(!t||!t.closest)return;
    if(t.closest("${FIELDS}")){watch.presses=[];return}
    var b=t.closest("button");
    if(!b||b.type!=="button"||b.disabled)return;
    var last=list[list.length-1];
    if(last&&last.button===b&&!b.hasAttribute("data-each-press")){last.at=Date.now();return}
    if(list.length>=30)return;
    var called=name(b);
    var same=[].slice.call(document.querySelectorAll("button")).filter(function(x){return name(x)===called});
    list.push({button:b,name:called,nth:same.indexOf(b),at:Date.now(),page:location.href});
  }
  document.addEventListener("click",note,true);
  window.matlaoEarly=watch;
})()`;

const nameOf = (button: HTMLButtonElement) => (button.getAttribute("aria-label") || button.textContent || "").replace(/\s+/g, " ").trim();

/**
 * The button that was pressed, or the one that took its place: once a member is known the page is drawn afresh.
 * Null when it is gone, says something else now, or the press is too long ago. It may be switched off for the
 * moment, because the press before it is still being done.
 */
export function pressedButton(press: EarlyPress, buttons: readonly HTMLButtonElement[], now: number, page: string): HTMLButtonElement | null {
  if (now - press.at > EARLY_PRESS_MS || press.page !== page || !press.name) return null;
  const same = buttons.filter(button => nameOf(button) === press.name);
  const found = press.button && same.includes(press.button) ? press.button : same[press.nth];
  return found ?? null;
}
