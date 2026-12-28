/**
 * dumb.co/slide's own parts of the 4-step checkout. The steps, Stripe's
 * forms, the summaries and Pay are /checkout's (src/site/checkout/flow.js);
 * this is only what the Slide does differently, as that file's hooks.
 * src/pages/slide.astro inlines it after flow.js and starts the flow with
 *
 *   createCheckoutFlow({ ...CFG, thankYou: slideThankYou }, slidePage);
 *
 * CFG.slide: { TWILIO_API_URL, DEV_NO_TWILIO, PRICE_CENTS, PHOTOS, DEFAULT_COLOUR }.
 *
 *   1 phone   the Slide, its colour (pink / black; black unless changed) and
 *             the required "r u replacing ur dumbphone 2?" yes / no.
 *             Leaving step 1 makes the Stripe session for that answer.
 *   2 plan    "No": the plan cards, as /checkout.
 *     verify  "Yes": the Dumbphone 2's number → a texted 6-digit code (checked
 *             as the 6th digit goes in) → a swap token, kept in memory only.
 *             A "Yes" buyer never sees a plan or a monthly price.
 *   3 info, 4 pay: /checkout's, plus the colour and plan | swap_token at Pay.
 */
const slideThankYou = (id) => `${CFG.base}thank-you?product=slide&session_id=${encodeURIComponent(id)}`;

function slidePage(F) {
  // Nothing in F may be called before the flow has started (hooks and event
  // handlers run later): F's functions are defined further down flow.js.
  const { $, api } = F;
  const S = CFG.slide;
  const $$ = (sel) => [...document.querySelectorAll(sel)];
  const SHIP_WHEN = "ships late january or early february";
  const SESSION_RENEW_MS = 55 * 60 * 1000; // offline-payments' sessions last 60 minutes: renew a little before
  const RENEWED = "this checkout timed out, so we started a fresh one. everything u typed is still here: enter ur card again, then place ur order.";
  const NOT_CHARGED = "ur card hasn't been charged.";

  // ---- Page state
  let colour = S.DEFAULT_COLOUR; // "pink" | "black"; always one of them
  let replacing = null;  // "yes" | "no"
  let swapPhone = "";    // the digits the code went to
  let swapToken = null;  // from /slide_swap/verify; memory only
  // The Stripe session: made on leaving step 1 (offline-payments prices it
  // from the answer and colour), made again if the answer changes.
  let mounted = false;        // a session's forms are on the page
  let sessionAnswer = null;   // "new" | "swap": what it was made for
  let sessionStale = false;   // offline-payments said answer_mismatch: make a new one
  let sessionGen = 0;         // bumps on every new or dropped session; late answers from older ones are ignored
  let sessionMadeAt = 0;
  let sessionExpired = false; // offline-payments or Stripe said it's no longer open
  let lastShip = null;        // the last complete address { next, phone }: kept across sessions
  let giftCode = null;        // a gift card to put on the next session: from the link, or off the session before
  let planCode = null;        // a plan code (CHECKOUT_SLIDE_PLAN_CODES, e.g. DUMBSTU) off the session before
  let linkCodeRead = false;
  let confirmTried = false;   // confirm() was called on this session: it may have been paid

  const step1Msg = $("[data-step1-msg]");
  const payMsg = $("[data-pay-msg]");
  const soldOut = () => F.show("soldout");
  const answerCode = () => (replacing === "yes" ? "swap" : "new");
  const statusType = (s) => { const st = s && s.status; return typeof st === "string" ? st : st && st.type; };
  // past its time (or said to be): replaced before anything else is sent
  const sessionOld = () => !!F.actions && (sessionExpired || statusType(F.session) === "expired" || Date.now() - sessionMadeAt > SESSION_RENEW_MS);
  // a session that's gone (a card that has expired is the card's problem, not the session's)
  const sessionGoneText = (t) => !/card/i.test(t) && /session_not_open|session_not_found|(session|checkout)[^.]*\b(expired|no longer (active|open)|not open)\b|\bexpired\b[^.]*(session|checkout)/i.test(t);
  const isGone = (err) => sessionGoneText(String((err && err.message) || ""));
  const scrollToEl = (node) => {
    if (!node) return;
    const top = node.getBoundingClientRect().top + window.scrollY - F.phTopH() - 16;
    window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  };

  // ---- Gift card: a session's code doesn't follow the buyer to the next
  // one, so it's applied again (a card that can't be used says why).
  async function applyGift(gen) {
    if (!linkCodeRead) {
      linkCodeRead = true;
      if (!giftCode && /^[A-Za-z0-9_-]{1,64}$/.test(F.linkCode)) giftCode = F.linkCode;
    }
    const code = giftCode;
    if (!code) return;
    let r;
    try { r = await F.applyCode(code); } catch { r = null; }
    if (gen !== sessionGen) return; // dropped meanwhile: the next session tries it
    // refused (a big card on a swap, say): kept, the next session may take it
    if (r && r.type !== "error") giftCode = null;
    else F.promoMsg(`${code}: ${(r && r.error && r.error.message) || "couldn't add that gift card. try again."}`);
  }

  // A plan code (only for its plan, on a "No") is saved on the session, so it
  // goes on the next one too. Refused on a "Yes" (no new plan): kept, so it
  // comes back if they change the answer to "No" again.
  async function applyPlanCode(gen) {
    const code = planCode;
    if (!code) return;
    let r;
    try { r = await F.applyCode(code); } catch { r = null; }
    if (gen !== sessionGen) return;
    if (r && r.type !== "error") planCode = null;
    else F.promoMsg(`${code}: ${(r && r.error && r.error.message) || "couldn't add that code. try again."}`);
  }

  // A session before "continue", for the answer so far ("No" until they say):
  // so step 1 can show a gift card on the order, as /checkout does. Quiet if
  // it fails: "continue" tries again and says why.
  let early = null; // { answer, done } while one is being made
  function openEarly() {
    const answer = answerCode();
    if (early && early.answer === answer) return early.done;
    const mine = { answer, done: openSession(document.createElement("p")).catch(() => false) };
    early = mine;
    mine.done.then(() => { if (early === mine) early = null; });
    return mine.done;
  }
  // A card from the link, or one already on the order when the answer changes,
  // goes on by itself. body[data-gift-loading] is there meanwhile, for styling.
  let giftLoading = null;
  let opening = true; // until ready() is done
  const cardWaiting = () => giftCode || F.orderCode || (!linkCodeRead && /^[A-Za-z0-9_-]{1,64}$/.test(F.linkCode));
  function loadGift() {
    if (confirmTried || !cardWaiting()) return;
    const mine = {};
    giftLoading = mine;
    document.body.toggleAttribute("data-gift-loading", true);
    F.redraw();
    // the loading cover only as the page opens from a link: changing the answer
    // never covers the page
    if (opening) cover("code", true);
    openEarly().then(() => {
      if (giftLoading !== mine) return; // the answer changed again
      giftLoading = null;
      document.body.removeAttribute("data-gift-loading");
      F.redraw();
      cover("code", false); // the new price is drawn, or the card was refused
    });
  }

  // ---- The loading cover: over the whole window (body[data-slide-loading],
  // slide.css) for as long as something here is being waited for:
  //   "code"     a gift card from the link, as the page opens: until the new price is drawn, or it's refused
  //   "session"  a timed-out checkout, on leaving step 2 or 3: until there's a new one
  //   "form"     the info / pay step: until Stripe's form on it has drawn
  // "preparing ur code" is under the ring only for "code".
  // Leaving step 1 has no cover: the spinner in its "continue" button is enough.
  // A code typed into the box has none either (Dec 28): its "apply" button
  // spins while it's checked (flow.js), as on /checkout.
  const waits = new Set();
  let focusWas = null;
  function cover(why, on) {
    if (on) waits.add(why); else waits.delete(why);
    const now = waits.size > 0;
    // not on the way out: the text fades with the ring
    if (now) $("[data-load]").toggleAttribute("data-code", waits.has("code"));
    if (now === document.body.hasAttribute("data-slide-loading")) return;
    if (now) focusWas = document.activeElement;
    document.body.toggleAttribute("data-slide-loading", now);
    $(".body").inert = now; // nothing behind it can be tabbed to
    if (now) return;
    // focus goes back where it was; if that's gone, to the step's heading
    let to = focusWas;
    if (!to || to === document.body || !to.offsetParent) {
      to = F.step > 1 && $$(".ph-h2").find((x) => x.offsetParent);
      if (to) to.tabIndex = -1;
    }
    if (to) to.focus({ preventScroll: true });
  }
  // Only what takes a moment: something already there doesn't flash the cover.
  async function covered(why, job) {
    const timer = setTimeout(() => cover(why, true), 100);
    try { return await job(); } finally { clearTimeout(timer); cover(why, false); }
  }
  // Stripe's form on a step: its frame has a height once it has drawn. After
  // FORM_MS the step shows anyway, so a form that fails can't trap anyone.
  const FORM_MS = 20000;
  const FORMS = { 3: "#shipping-element", 4: "#payment-element" };
  let formTimer = 0;
  function coverForForm(n) {
    clearInterval(formTimer);
    if (!FORMS[n]) { cover("form", false); return; }
    // nothing to wait for: the form is hidden (the address is in, as its
    // summary), or nothing is due, so there may be no card to ask for
    const total = () => F.session && F.session.total && F.session.total.total;
    const skip = () => !$(FORMS[n]).offsetParent || (n === 4 && !!total() && total().minorUnitsAmount === 0);
    const drawn = () => skip() || $$(`${FORMS[n]} iframe`).some((f) => f.offsetHeight > 60);
    if (drawn()) { cover("form", false); return; }
    const from = Date.now();
    formTimer = setInterval(() => {
      const waited = Date.now() - from;
      if (!drawn() && waited < FORM_MS) { if (waited >= 100) cover("form", true); return; } // no flash, as covered()
      clearInterval(formTimer);
      cover("form", false);
    }, 50);
  }

  // An error line under the question goes away: it fades and folds up, and the
  // page closes in with it (the browser keeps a page that gets shorter at its
  // bottom, frame by frame), so nothing snaps, on phones too. What moves is a
  // copy; the line itself is empty at once. The question also stays where it is
  // on screen when the phone card above it gets a line taller or shorter.
  const question = $(".sl-q");
  let msgFrame = 0;
  function dropLeaving() { // a line still folding up goes now
    cancelAnimationFrame(msgFrame);
    document.documentElement.style.overflowAnchor = "";
    question.querySelectorAll("[data-leaving]").forEach((x) => x.remove());
  }
  function foldAway(line) {
    if (!line.animate || !line.offsetParent || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const copy = line.cloneNode(true);
    [...copy.attributes].forEach((a) => { if (a.name !== "class") copy.removeAttribute(a.name); });
    copy.dataset.leaving = "";
    copy.setAttribute("aria-hidden", "true");
    const { marginTop } = getComputedStyle(line), height = `${line.getBoundingClientRect().height}px`;
    line.after(copy);
    copy.style.overflow = "hidden";
    copy.style.flex = "none";
    // the gap above the line closes too
    copy.animate([
      { height, marginTop, opacity: 1 },
      { opacity: 0, offset: 0.6 },
      { height: "0px", marginTop: `-${getComputedStyle(question).rowGap}`, opacity: 0 },
    ], { duration: 300, easing: "ease-out", fill: "forwards" }).onfinish = () => copy.remove();
  }
  function glideAfter(change) { // change: clears the line(s), and whatever goes with that
    const y = window.scrollY;
    const place = () => question.getBoundingClientRect().top + window.scrollY;
    const from = place();
    cancelAnimationFrame(msgFrame);
    document.documentElement.style.overflowAnchor = "none"; // placed here, not by the browser as well
    [$("[data-replacing-msg]"), step1Msg].forEach(foldAway);
    change();
    const stay = y + place() - from;
    if (y > 0 && Math.abs(window.scrollY - stay) >= 1) window.scrollTo({ top: stay, behavior: "instant" });
    msgFrame = requestAnimationFrame(() => { msgFrame = requestAnimationFrame(() => { document.documentElement.style.overflowAnchor = ""; }); });
  }

  // ---- The session
  function drop() {
    giftCode = F.orderCode || giftCode;
    planCode = F.planCode || planCode; // read before F.dropSession() forgets it
    F.promoMsg("");
    sessionGen++;
    mounted = false;
    sessionAnswer = null;
    confirmTried = false;
    F.dropSession();
  }
  // A session for the current answer, ready to use: true; or false with the
  // reason in msgEl (sold out: the sold-out screen). A new one replaces one
  // made for the other answer, or one that has run out; the shipping address
  // typed for the old one goes straight on.
  async function openSession(msgEl = step1Msg, { checked = false } = {}) {
    const answer = answerCode();
    if (F.actions && sessionAnswer === answer && !sessionStale && !sessionOld()) return true;
    if (mounted && confirmTried && !checked && !(await oldSessionReplaceable(msgEl))) return false;
    const keep = F.shipped || lastShip;
    if (mounted) drop();
    const gen = ++sessionGen;
    msgEl.textContent = "";
    let secret;
    try {
      const d = await api("/checkout/slide/session", { method: "POST", body: JSON.stringify({ shipping: "server", answer, color: colour }) });
      secret = String((d && d.clientSecret) || "");
      if (!secret.includes("_secret_")) throw new Error("no_client_secret");
    } catch (err) {
      if (gen !== sessionGen) return false;
      if (err && err.message === "sold_out") { soldOut(); return false; }
      msgEl.textContent = err && err.status === 429
        ? "too many tries in a row. wait a few minutes, then try again."
        : "checkout couldn't start. try again in a minute.";
      return false;
    }
    if (gen !== sessionGen) return false;
    // the answer changed while that was on its way: it's for the wrong path
    if (answerCode() !== answer) return openSession(msgEl, { checked: true });
    F.mountSession(secret);
    mounted = true;
    try {
      if (!(await F.loadSession())) return false; // dropped meanwhile
    } catch {
      if (gen !== sessionGen) return false;
      drop();
      msgEl.textContent = "checkout couldn't start. try again in a minute.";
      return false;
    }
    if (gen !== sessionGen) return false;
    if (answerCode() !== answer) { drop(); return openSession(msgEl, { checked: true }); }
    F.setSessionId(secret.split("_secret_")[0]);
    sessionAnswer = answer;
    sessionStale = false;
    sessionExpired = false;
    sessionMadeAt = Date.now();
    F.render(F.actions.getSession());
    await applyGift(gen);
    if (gen !== sessionGen) return false;
    await applyPlanCode(gen);
    if (gen !== sessionGen) return false;
    F.look(F.step); // the pay step's card form takes Stripe's own look
    // an address typed for an earlier session goes on this one, shown as its summary with "edit"
    if (keep && (await F.pushAddress(keep.next)) && gen === sessionGen) F.lockShipping(keep.next, keep.phone);
    F.setPayState();
    F.redraw();
    return true;
  }
  // Before a session is replaced: was it paid after all? (Stripe can say "no
  // longer active" about a session a confirm() just completed.) Paid: the
  // confirmation. Can't tell: it is NOT replaced (a new one could charge them
  // twice); they're told to check their email, and "check again" asks again.
  async function oldSessionReplaceable(msgEl) {
    const id = F.sessionId;
    if (!id) return true;
    let status = null;
    try {
      const st = await api(`/checkout/slide/session/status?session_id=${encodeURIComponent(id)}`);
      status = st && typeof st.status === "string" ? st.status : null;
    } catch { /* unknown */ }
    if (status === "complete") {
      location.replace(slideThankYou(id));
      return false;
    }
    if (status) return true; // "open" or "expired": nothing was paid on it
    const again = F.el("button", "sl-link", "check again");
    again.type = "button";
    again.addEventListener("click", async () => {
      if (F.busy || F.checking) return;
      again.disabled = true;
      F.busy = true; // nothing else (place order, continue) while this asks
      F.setPayState();
      let ok = false;
      try { ok = await renewSession(msgEl); } finally { F.busy = false; F.setPayState(); }
      // renewed: on the pay step the card has to go in again; elsewhere, carry on
      if (ok) msgEl.textContent = F.step === 4 ? RENEWED : "";
    });
    msgEl.replaceChildren("couldn't check ur order. check ur email before trying again. ", again);
    if (msgEl.offsetParent) msgEl.scrollIntoView({ block: "center", behavior: "smooth" });
    return false;
  }
  // The session ran out: a new one, same answer and colour, everything typed
  // kept, once the old one is known not to have been paid.
  async function renewSession(msgEl) {
    if (!(await oldSessionReplaceable(msgEl))) return false;
    sessionExpired = true;
    return openSession(msgEl, { checked: true });
  }
  // At Pay: renewed means a new card form, so they pay again on purpose.
  async function renewForPay() {
    if (await renewSession(payMsg)) throw Object.assign(new Error(RENEWED), { shown: true });
    throw Object.assign(new Error("renew failed"), { silent: true }); // its message is on screen
  }
  // where a renewal's trouble is told: on the step the buyer is on
  const stepMsg = () => (F.step === 4 ? payMsg : F.step === 3 ? $("[data-ph-ship-msg]")
    : F.step === 2 ? (replacing === "yes" ? swapMsgEl() : $("[data-plan-msg]")) : step1Msg);

  // ---- Colour (black is already picked in the page's markup; changing it is optional)
  // Tab stops on each colour without picking it, as on the plan cards; Space
  // or Enter picks the focused one, the arrow keys move and pick.
  const swatches = $$("[data-colour]");
  function setColour(c) {
    colour = c;
    document.body.dataset.slideColour = c; // the cards' fills follow it (slide.css)
    swatches.forEach((b) => b.setAttribute("aria-checked", b.dataset.colour === c ? "true" : "false"));
    // the address follows (?type=, as the shop links it), so a reload or a
    // shared link keeps the colour; replaced, not a new history entry, and the
    // step flow.js keeps in history.state stays
    const u = new URL(location.href);
    if (u.searchParams.get("type") !== c) {
      u.searchParams.set("type", c);
      history.replaceState(history.state, "", u.pathname + u.search + u.hash);
    }
    glideAfter(() => { step1Msg.textContent = ""; });
    F.redraw();
  }
  swatches.forEach((b) => b.addEventListener("click", () => setColour(b.dataset.colour)));
  $("[data-colours]").addEventListener("keydown", (e) => {
    const i = swatches.indexOf(document.activeElement);
    if (i < 0 || !["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"].includes(e.key)) return;
    e.preventDefault();
    const next = swatches[(i + (e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : swatches.length - 1)) % swatches.length];
    next.focus(); next.click();
  });

  // ---- r u replacing ur dumbphone 2? (required, step 1)
  const answerRadios = $$("input[name=replacing]");
  function setReplacing(value) {
    if (value === replacing) return;
    const was = replacing;
    replacing = value;
    glideAfter(() => {
      if (value) document.body.dataset.slidePath = value;
      else delete document.body.dataset.slidePath; // unpicked: neither path
      $("[data-replacing-msg]").textContent = "";
      step1Msg.textContent = "";
      if (value !== "yes") resetSwap(); // "No", or unpicked: the token goes
      // step 2 is a different step now: it, and what follows, has to be done again
      if (was) F.phMax = 1;
      F.relabel();
      F.redraw();
    });
    loadGift();
  }
  answerRadios.forEach((r) => r.addEventListener("change", () => { if (r.checked) setReplacing(r.value); }));
  // Clicking the picked answer again unpicks it. (On a new pick, "click" comes
  // before "change", so `replacing` is still the old answer here.)
  answerRadios.forEach((r) => r.addEventListener("click", () => {
    if (r.checked && replacing === r.value) { r.checked = false; setReplacing(null); }
  }));
  // Enter on an answer picks it; it never submits the form
  document.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.name === "replacing") { e.preventDefault(); if (!e.target.checked) e.target.click(); } });

  // Tab / Shift+Tab stop on each answer without picking it, as on the plan
  // cards (flow.js); browsers otherwise leave a radio group after one stop.
  // Coming in, start at the first answer going forward, the last going back.
  let tabDir = 0;
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Tab" || e.altKey || e.ctrlKey || e.metaKey) return;
    const i = answerRadios.indexOf(e.target);
    const next = i < 0 ? null : answerRadios[i + (e.shiftKey ? -1 : 1)];
    if (next) { e.preventDefault(); next.focus(); return; }
    tabDir = e.shiftKey ? -1 : 1;
    setTimeout(() => { tabDir = 0; });
  });
  document.addEventListener("focusin", (e) => {
    if (!tabDir || !answerRadios.includes(e.target) || answerRadios.includes(e.relatedTarget)) return;
    const start = answerRadios[tabDir > 0 ? 0 : answerRadios.length - 1];
    if (e.target !== start) start.focus();
  });

  // ---- "Yes": verify the Dumbphone 2 by a texted code
  const phoneInput = $("#swap-phone");
  const codeInput = $("#swap-code");
  const sendBtn = $("[data-swap-send]");
  const resendBtn = $("[data-swap-resend]");
  const codeStatus = $("[data-code-status]");
  const swapStep = (name) => $$("[data-swap-step]").forEach((x) => { x.hidden = x.dataset.swapStep !== name; });
  // each part of the step has its message line under its own field
  const swapMsgEl = () => (!$('[data-swap-step="code"]').hidden ? $("[data-code-msg]") : $("[data-swap-msg]"));
  const say = (text) => {
    $("[data-swap-msg]").textContent = "";
    $("[data-code-msg]").textContent = "";
    if (typeof text === "string") swapMsgEl().textContent = text;
    else swapMsgEl().replaceChildren(text); // one node: the line's warning icon stays beside it
  };
  const twilio = (path, body) => (S.DEV_NO_TWILIO
    // dev server without PUBLIC_ORDER_API_URL: never reach for production ("send code" says why)
    ? Promise.reject(Object.assign(new Error("dev_no_twilio"), { status: 0 }))
    : fetch(S.TWILIO_API_URL + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
      .then(async (res) => {
        let b = null;
        try { b = await res.json(); } catch {}
        if (!res.ok) throw Object.assign(new Error((b && b.error) || `http_${res.status}`), { status: res.status, body: b });
        return b;
      }));

  // The number, formatted as it's typed: (202) 555-0142, "+1 " first when
  // it starts with the country code. Backspace / Delete next to a bracket,
  // space or dash takes the digit beside it. What's sent is the digits.
  const digitsOf = (v) => (String(v || "").match(/\d/g) || []).join("");
  function formatPhone(digits) {
    let cc = "", d = digits;
    if (d[0] === "1") { cc = "+1 "; d = d.slice(1); } // no US area code starts with 1
    d = d.slice(0, 10);
    const text = d.length <= 3 ? d : d.length <= 6 ? `(${d.slice(0, 3)}) ${d.slice(3)}` : `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
    return { text: cc + text, digits: (cc ? "1" : "") + d };
  }
  // the caret's place just after the k-th digit
  const caretAt = (text, k) => {
    if (k <= 0) return 0;
    let n = 0;
    for (let i = 0; i < text.length; i++) if (/\d/.test(text[i]) && ++n === k) return i + 1;
    return text.length;
  };
  function setPhone(digits, k) {
    const f = formatPhone(digits);
    phoneInput.value = f.text;
    const pos = caretAt(f.text, Math.min(k, f.digits.length));
    if (document.activeElement === phoneInput) phoneInput.setSelectionRange(pos, pos);
    $("[data-swap-msg]").textContent = "";
  }
  phoneInput.addEventListener("beforeinput", (e) => {
    const back = e.inputType === "deleteContentBackward", fwd = e.inputType === "deleteContentForward";
    if (!back && !fwd) return;
    const v = phoneInput.value, s = phoneInput.selectionStart, en = phoneInput.selectionEnd;
    if (s == null || s !== en) return; // a selection: the browser takes it out, then "input" tidies up
    const digits = digitsOf(v);
    const k = digitsOf(v.slice(0, s)).length; // digits before the caret
    const at = back ? k - 1 : k;
    if (at < 0 || at >= digits.length) return;
    e.preventDefault();
    setPhone(digits.slice(0, at) + digits.slice(at + 1), at);
  });
  phoneInput.addEventListener("input", () => {
    const v = phoneInput.value;
    const caret = phoneInput.selectionStart == null ? v.length : phoneInput.selectionStart;
    setPhone(digitsOf(v), digitsOf(v.slice(0, caret)).length);
  });

  let resendTimer = 0;
  function stopResendTimer() { clearInterval(resendTimer); resendTimer = 0; resendBtn.disabled = true; resendBtn.textContent = "resend code"; }
  function startResendTimer() {
    stopResendTimer();
    let left = 30;
    resendBtn.textContent = `resend code (${left}s)`;
    resendTimer = setInterval(() => {
      left -= 1;
      if (left > 0) { resendBtn.textContent = `resend code (${left}s)`; return; }
      stopResendTimer();
      resendBtn.disabled = false;
    }, 1000);
  }
  function resetSwap() {
    swapToken = null;
    swapPhone = "";
    codeInput.value = "";
    codeInput.readOnly = false;
    codeStatus.textContent = "";
    say("");
    stopResendTimer();
    swapStep("number");
    F.redraw();
  }
  $$("[data-swap-change]").forEach((b) => b.addEventListener("click", () => { resetSwap(); phoneInput.focus(); }));
  $("[data-choose-no]").addEventListener("click", () => {
    F.phSetStep(1);
    const no = answerRadios.find((r) => r.value === "no");
    no.focus({ preventScroll: true });
    no.closest(".plan").scrollIntoView({ block: "center", behavior: "smooth" });
  });
  const ERRORS = {
    invalid_phone: "that doesn’t look like a US phone number. check it and try again.",
    too_many_requests: "too many tries. wait a bit, then try again.",
    dev_no_twilio: "dev server: no texting backend is set (PUBLIC_ORDER_API_URL), so no code was sent.",
    send_failed: "couldn’t send a text right now, try again.",
    invalid_code: "that code isn’t right or has expired. check it, or resend a new one.",
  };
  // A plan set to cancel can't be swapped (offline-dc-twilio says so once the
  // right code is in, or offline-payments at Pay). Told where "already
  // swapped" is, on the number; that number can't go on with "Yes".
  const cancelBlocked = new Set(); // national digits
  const nationalOf = (digits) => (digits[0] === "1" ? digits.slice(1) : digits);
  function planSetToCancel(digits) {
    if (digits) cancelBlocked.add(nationalOf(digits));
    resetSwap(); // the code field is cleared, back to the number
    const line = F.el("span");
    const mail = F.el("a", null, "support@dumb.co");
    mail.href = "mailto:support@dumb.co";
    line.append("the plan on this number is set to cancel, so it can’t be swapped for a dumbphone slide. answer “no” to get one with a new plan, or email ", mail, " to keep ur plan first.");
    say(line);
  }
  const swapError = (err) => {
    const code = err && err.message;
    if (ERRORS[code]) return ERRORS[code];
    if (err && err.status === 429) return ERRORS.too_many_requests;
    return "couldn’t reach us just now. check ur connection and try again.";
  };
  const pretty = (digits) => nationalOf(digits).replace(/^(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3");
  let swapBusy = false;
  async function sendCode(digits) {
    if (swapBusy) return;
    say("");
    const national = nationalOf(digits);
    if (national.length !== 10) { say(ERRORS.invalid_phone); phoneInput.focus(); return; }
    if (cancelBlocked.has(national)) { planSetToCancel(); phoneInput.focus(); return; }
    swapBusy = true;
    sendBtn.disabled = true;
    resendBtn.disabled = true;
    try {
      await twilio("/slide_swap/start", { phone: digits });
      swapPhone = digits;
      codeInput.value = "";
      $("[data-swap-number]").textContent = pretty(digits);
      swapStep("code");
      startResendTimer();
      codeInput.focus();
    } catch (err) {
      say(swapError(err));
      if (swapPhone) resendBtn.disabled = false;
    } finally {
      swapBusy = false;
      sendBtn.disabled = false;
    }
  }
  sendBtn.addEventListener("click", () => sendCode(digitsOf(phoneInput.value)));
  phoneInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); sendCode(digitsOf(phoneInput.value)); } });
  resendBtn.addEventListener("click", () => { codeInput.value = ""; sendCode(swapPhone); });
  // The code is checked as soon as it has 6 digits: typed, pasted or filled in from the text.
  async function verifyCode() {
    const code = digitsOf(codeInput.value);
    if (swapBusy || code.length !== 6) return;
    swapBusy = true;
    codeInput.readOnly = true;
    say("");
    codeStatus.textContent = "checking…";
    try {
      const r = await twilio("/slide_swap/verify", { phone: swapPhone, code });
      if (!r || typeof r.swap_token !== "string" || !r.swap_token) throw new Error("invalid_code");
      swapToken = r.swap_token;
      stopResendTimer();
      $("[data-swap-verified]").textContent = `ur number is verified. ur plan and ${pretty(swapPhone)} will move to ur new dumbphone slide when u put ur current SIM in it.`;
      swapStep("verified");
      F.redraw();
    } catch (err) {
      if (err && err.message === "plan_set_to_cancel") { codeInput.readOnly = false; planSetToCancel(swapPhone); phoneInput.focus(); return; }
      say(swapError(err));
      codeInput.readOnly = false;
      codeInput.focus();
      codeInput.select();
    } finally {
      swapBusy = false;
      codeInput.readOnly = false;
      codeStatus.textContent = "";
    }
  }
  codeInput.addEventListener("paste", (e) => {
    if (codeInput.readOnly) return e.preventDefault(); // one being checked
    // "ur dumb.co code is 123456": the 6-digit run, not every digit in the text
    const text = (e.clipboardData && e.clipboardData.getData("text")) || "";
    const m = text.match(/(?:^|\D)(\d{6})(?!\d)/) || text.replace(/\s|-/g, "").match(/^(\d{6})$/);
    if (!m) return;
    e.preventDefault();
    codeInput.value = m[1];
    codeInput.dispatchEvent(new Event("input", { bubbles: true }));
  });
  codeInput.addEventListener("input", () => {
    const digits = digitsOf(codeInput.value).slice(0, 6);
    if (codeInput.value !== digits) codeInput.value = digits;
    $("[data-code-msg]").textContent = "";
    if (digits.length === 6) verifyCode();
  });
  codeInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); verifyCode(); } });

  // ---- The hooks (see flow.js)
  const DIMS = { small: [64, 80], large: [104, 130], thumb: [36, 45] };
  const phoneLine = () => (replacing === "yes" ? "dumbOS, no SIM: u move the one from ur dumbphone 2" : replacing === "no" ? "dumbOS + SIM card" : "dumbOS");
  return {
    deferSession: true,
    sessionForCode: openEarly,
    codeLoading: () => !!giftLoading,
    // before the session: the summaries show the phone at its price
    placeholderSession: () => {
      const price = { minorUnitsAmount: S.PRICE_CENTS };
      return { lineItems: [{ name: "Dumbphone Slide", quantity: 1, subtotal: price, total: price }], total: { total: price }, discountAmounts: [] };
    },
    stepName: (n) => (n === 2 && replacing === "yes" ? "verify" : ["phone", "plan", "info", "pay"][n - 1]),
    nextLabel: (n) => (n === 1
      ? (replacing === "yes" ? "continue to verify" : replacing === "no" ? "continue to plan" : "continue")
      : ["", "continue to info", "continue to pay", "place order"][n - 1]),
    // the plan counts only on "No": on "Yes" there is none, whatever was picked before
    noPlan: () => replacing !== "no",
    checkPhone: async () => {
      if (!replacing) {
        dropLeaving();
        $("[data-replacing-msg]").textContent = "choose yes or no to continue";
        scrollToEl(answerRadios[0].closest(".sl-q"));
        answerRadios[0].focus({ preventScroll: true });
        return false;
      }
      // the session for this answer (made now, or again if the answer changed); unpicked meanwhile: stay here
      // one already on its way for this answer (openEarly): wait for that one
      const made = early && early.answer === answerCode() ? await early.done : false;
      return (made || (await openSession())) && !!replacing;
    },
    checkStep2: () => {
      if (replacing !== "yes") return null; // "No": the plan, as /checkout
      if (swapToken) return true;
      if (cancelBlocked.has(nationalOf(digitsOf(phoneInput.value)))) { planSetToCancel(); return false; } // that number can't
      say("verify ur dumbphone number to continue.");
      (swapPhone ? codeInput : phoneInput).focus();
      return false;
    },
    beforeGo: async () => !(F.step > 1 && sessionOld()) || covered("session", () => renewSession(stepMsg())),
    onStep: (n) => {
      if (n === 4 && !F.busy) payMsg.textContent = ""; // a message from an earlier try doesn't greet them
      coverForForm(n);
    },
    // our own name: the session starts on one SKU's price until Pay picks the colour's
    phoneName: () => `dumbphone slide · ${colour}`,
    // the shipping date is under "shipping" in the summaries only (shipNote)
    phoneLines: () => [F.el("p", "ph-weak", phoneLine())],
    shipNote: () => SHIP_WHEN,
    phoneImage: (size) => {
      const [w, h] = DIMS[size] || DIMS.small;
      const pic = F.img(S.PHOTOS[colour][size] || S.PHOTOS[colour].small, w, h);
      pic.alt = `dumbphone slide in ${colour}`;
      return pic;
    },
    summaryNoPlan: () => {
      if (replacing !== "yes" || F.step === 1) return null; // not on the phone step
      return F.el("p", "ph-weak ph-indent", "this is a one-time payment for the phone. ur monthly plan stays the same.");
    },
    // offline-payments or Stripe said the session is gone: a new one (step 3: then the address again)
    addressFailed: async (ship, msgEl) => {
      if (ship.next) lastShip = { next: ship.next, phone: ship.phone };
      if (!isGone(ship.err)) return undefined;
      sessionExpired = true;
      if (msgEl === payMsg) return renewForPay();
      return (await renewSession(msgEl)) ? "retry" : "stop";
    },
    // everything the steps ask for, earlier steps first
    payCheck: (bad) => {
      let first = null;
      if (!replacing) { $("[data-replacing-msg]").textContent = "choose yes or no"; first = answerRadios[0]; }
      else if (replacing === "yes" && !swapToken) { swapStep(swapPhone ? "code" : "number"); say("verify ur dumbphone number first."); first = swapPhone ? codeInput : phoneInput; }
      return first || bad;
    },
    beforePay: async () => { if (sessionOld()) await renewForPay(); },
    // exactly one of plan ("No") or swap_token ("Yes"); offline-payments picks the price from the answer and colour
    detailsBody: (body) => {
      body.color = colour;
      if (replacing === "yes") { delete body.plan; body.swap_token = swapToken; }
    },
    detailsFailed: async (err, ur) => {
      const code = err && err.message;
      if (code === "swap_not_verified") {
        const reason = err.body && err.body.reason;
        const phone = swapPhone;
        resetSwap();
        F.phSetStep(2);
        if (reason === "plan_set_to_cancel") planSetToCancel(phone);
        else say(reason === "already_swapped" ? "that dumbphone 2 already has a dumbphone slide on order. choose “no”, or contact support."
          : "ur verification ran out. send a new code to ur dumbphone and try again.");
        phoneInput.focus();
        throw Object.assign(new Error(code), { silent: true }); // its message is on the verify step
      }
      if (code === "answer_mismatch") {
        // made for the other answer: step 1 again; continuing makes a new session
        sessionStale = true;
        drop();
        F.phMax = 1;
        F.phSetStep(1);
        step1Msg.textContent = "ur order changed since u started. check ur color and answer, then continue again.";
        throw Object.assign(new Error(code), { silent: true });
      }
      if (code === "sold_out") { soldOut(); throw Object.assign(new Error(code), { silent: true }); }
      const m = err ? code : ur && ur.error && ur.error.message;
      if (sessionGoneText(String(m || ""))) await renewForPay();
      if (err) throw err; // its own code, for payReason
    },
    beforeConfirm: () => {
      // so /thank-you asks for the Slide's status (swap: true | false)
      try { sessionStorage.setItem("dc-checkout-product", JSON.stringify({ session_id: F.sessionId, product: "slide" })); } catch {}
      confirmTried = true; // from here on, this session may get paid
    },
    confirmFailed: async (r) => {
      const em = String(((r.error && (r.error.code || r.error.type)) || "") + " " + ((r.error && r.error.message) || ""));
      if (sessionGoneText(em)) await renewForPay();
    },
    payReason: (err) => {
      const m = String((err && err.message) || "");
      if (/invalid_color/.test(m)) return `pick a color, then try again. ${NOT_CHARGED}`;
      if (/gift_card/.test(m)) return `that code can't be used on this order. remove it, then try again. ${NOT_CHARGED}`;
      if (/swap_check_failed/.test(m)) return `our payment system didn't answer. try again in a minute. ${NOT_CHARGED}`;
      if (isGone(err)) { sessionExpired = true; return `this checkout timed out. try again and we'll start a fresh one. ${NOT_CHARGED}`; }
      return null;
    },
    ready: () => {
      // a complete address is kept for the next session (a new answer, or a timed-out one)
      F.onShip("change", (e) => {
        const v = e && e.value, a = (v && v.address) || {};
        if (e && e.complete && v.name && a.line1 && a.city && a.state && a.postal_code && a.country) {
          lastShip = { next: { name: v.name, address: { line1: a.line1, line2: a.line2 || "", city: a.city, state: a.state, postal_code: a.postal_code, country: a.country } }, phone: v.phone || "" };
        }
      });
      // dumb.co/slide?type=pink (or black) starts with that colour picked;
      // anything else, or nothing, starts with black
      const asked = String(new URLSearchParams(location.search).get("type") || "").trim().toLowerCase();
      if (swatches.some((b) => b.dataset.colour === asked)) setColour(asked);
      // an answer the browser kept from before a reload counts
      const kept = answerRadios.find((r) => r.checked);
      if (kept) setReplacing(kept.value);
      loadGift();
      opening = false;
      F.relabel();
      // sold out already? Say so straight away. If this can't be asked, nothing
      // waits on it: making the session (leaving step 1) checks again.
      api("/checkout/slide/availability")
        .then((r) => { if (r && r.sold_out === true) soldOut(); })
        .catch(() => {});
    },
  };
}
