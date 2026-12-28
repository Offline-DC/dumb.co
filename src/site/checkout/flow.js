/**
 * The 4-step checkout's script (Figma "dumb design system" → checkout,
 * 1762:5849), shared by dumb.co/checkout and dumb.co/slide. Each page
 * inlines it (src/site/checkout/client.ts) and calls
 *
 *   createCheckoutFlow(CFG, page)
 *
 * CFG: the page's settings -- keys, API base and paths (PATHS below), images.
 * page: nothing (/checkout: the Dumbphone 2, as it always worked), or a
 * function given F (what the page may read and call here) that returns the
 * page's hooks (/slide: src/site/slide/slide.js). Every hook is optional;
 * without one this does what /checkout does. They are:
 *   deferSession      no session at load: the page makes it (F.mountSession, F.loadSession)
 *   placeholderSession  a stand-in for the summaries until there is a session
 *   stepName(n), nextLabel(n)   a step's name / the continue button's words
 *   checkPhone(), checkStep2()  leaving step 1 / step 2 (null: the plan check as usual)
 *   noPlan()          no plan on this path: none asked for, shown or sent
 *   sessionBody()     extra fields for the POST that makes the session
 *   phoneName(li), phoneLines(li), phoneImage("small"|"large"|"thumb"), summaryNoPlan()
 *   demoView(s)       dev server only: the session as the page wants it shown (a stand-in)
 *   phoneWas(li)      { amount, text }: a higher price to strike through next to the phone's
 *                     (/checkout: a refurbished phone shows the new one's price)
 *   shipNote()        the line under "shipping" saying when it ships (default SHIP_NOTE)
 *   onPrices(p)       Stripe's prices arrived (GET /checkout/prices; also F.prices)
 *   beforeGo(n), onStep(n), ready()
 *   addressFailed(ship, msgEl) → "retry" | "stop" | undefined
 *   payCheck(bad), beforePay(), detailsBody(body), detailsFailed(err, ur),
 *   beforeConfirm(), confirmFailed(r), payReason(err)
 *   sessionForCode()  a code was entered before there's a session: make one → true once it's ready
 *   codeLoading()     the page is putting a code on by itself (the code box waits)
 * CFG.stripeStill: Stripe's forms load and work without animations (/slide)
 * CFG.giftCardsOnly: every code must be cleared by offline-payments first
 * (/slide); without it, a code goes straight to Stripe if that can't be asked.
 *
 * Talks to offline-payments (routes/checkout.js there, or the page's own
 * routes), which holds the Stripe secret key; see the notes in
 * src/pages/checkout.astro for what each call does.
 */
function createCheckoutFlow(CFG, page) {
  const { PUBLISHABLE_KEY, API_URL, DEV_ON_LIVE, DEMO_FREE, PHONE_IMG, PHONE_BLURB, CASE_IMAGES, base, PLANS, PH_CASE_IMAGES, phImg, phIcon } = CFG;
  // offline-payments' routes; a page can use its own (null: it has none)
  const PATHS = {
    session: "/checkout/session",
    address: "/checkout/session/address",
    details: "/checkout/session/details",
    cases: "/checkout/session/cases",
    promo: "/checkout/session/promo",
    planTax: "/checkout/session/plan-tax",
    prices: "/checkout/prices",
    ...(CFG.paths || {}),
  };
  let hk = {}; // the page's hooks (set once the flow starts)
  // ?for=<key>: a partner's page (dumb.co/checkout?for=dumbwireless). Sent
  // with the session request; offline-payments picks that page's phone price
  // and shipping (CHECKOUT_PHONE_VARIANTS there) and refuses a key it doesn't
  // know. Nothing else on the page changes: cases, plans and Pay are the same.
  const FOR_KEY = String(new URLSearchParams(location.search).get("for") || "").trim();
  // Partner products are named for the 3PL ("NEW dumbphone 2 (dumbwireless)");
  // the buyer reads "dumbphone 2".
  const partnerName = (n) => (FOR_KEY ? String(n || "").replace(/^\s*new\s+/i, "").replace(/\s*\([^)]*\)\s*$/, "") : n);
    const $ = (sel) => document.querySelector(sel);
    const screens = document.querySelectorAll("[data-screen]");
    // Every width gets the 4-step layout: body[data-ph-step]. Set as soon as
    // the page runs so the loading and error screens are styled too. phMq is
    // phones (≤741px): the fixed bottom bar and per-step summaries; wider
    // screens get the desktop frames (summary column, buttons under it).
    const phMq = matchMedia("(max-width:741px)");
    let phStepNow = 1;
    // The shipping form comes above the two survey questions (all frames).
    // Move the questions (never Stripe's form: moving its iframe reloads it),
    // so the tab order matches what's on screen.
    const phPlaceSurvey = () => {
      const ship = document.getElementById("shipping-element")?.closest(".group");
      const why = document.getElementById("why")?.closest(".group");
      const ref = document.getElementById("referral")?.closest(".group");
      if (!ship || !why || !ref || ship.nextElementSibling === why) return;
      ship.after(why, ref);
    };
    // Survey fields: drag the corner grip to make the field taller
    document.querySelectorAll(".ph-grow-grip").forEach((grip) => {
      const ta = grip.parentNode.querySelector("textarea");
      grip.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        grip.setPointerCapture(e.pointerId);
        const y0 = e.clientY, h0 = ta.offsetHeight;
        const move = (ev) => { ta.style.height = `${Math.min(320, Math.max(40, h0 + ev.clientY - y0))}px`; };
        const up = () => { grip.removeEventListener("pointermove", move); grip.removeEventListener("pointerup", up); grip.removeEventListener("pointercancel", up); };
        grip.addEventListener("pointermove", move);
        grip.addEventListener("pointerup", up);
        grip.addEventListener("pointercancel", up);
      });
    });
    // back / continue: a fixed bar on phones, under the order summary wider up
    const phPlaceBar = () => {
      const bar = document.querySelector("[data-ph-bar]");
      const home = phMq.matches ? document.querySelector(".body") : document.querySelector(".ph-side");
      if (bar && home && bar.parentNode !== home) home.append(bar);
    };
    // what stays stuck to the top while scrolling: the logo bar on phones, the whole header wider up
    const phTopH = () => (phMq.matches ? document.querySelector(".ph-nav") : document.querySelector(".ph-head"))?.getBoundingClientRect().height || 0;
    const phMode = () => {
      document.body.dataset.phStep = String(phStepNow);
      phPlaceSurvey();
      phPlaceBar();
    };
    phMq.addEventListener("change", phMode);
    phMode();
    const show = (name) => {
      screens.forEach((s) => { s.hidden = s.dataset.screen !== name; });
      $(".body").dataset.view = name; // lets CSS reorder the columns for result screens
      document.body.toggleAttribute("data-ph-view-other", name !== "form");
    };
    const fail = (detail) => {
      if (detail) $("[data-error-detail]").textContent = detail;
      show("error");
    };
    // Stripe.js money: a formatted string, or { amount: "$1.00", minorUnitsAmount } in newer versions.
    // Stripe formats in the browser's language, so a phone set to Italian or
    // British English got "US$25.99". The store sells in US dollars only (see
    // Pay's currency check), so prices are written as a US page writes them:
    // "$25.99", from the cents when Stripe gives them.
    const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
    const money = (v) => {
      if (v && typeof v.minorUnitsAmount === "number") return usd.format(v.minorUnitsAmount / 100);
      const str = typeof v === "string" ? v : v && typeof v.amount === "string" ? v.amount : "";
      return str.replace(/\bUS\s?\$/g, "$");
    };
    const minor = (v) => (v && typeof v.minorUnitsAmount === "number" ? v.minorUnitsAmount : typeof v === "number" ? v : null);

    async function api(path, options = {}) {
      const res = await fetch(API_URL + path, {
        ...options,
        headers: { "content-type": "application/json", ...(options.headers || {}) },
      });
      let body = null;
      try { body = await res.json(); } catch {}
      if (!res.ok) {
        const err = new Error((body && body.error) || `http_${res.status}`);
        err.status = res.status;
        err.body = body; // e.g. /slide's swap_not_verified { reason }
        throw err;
      }
      return body;
    }

    const params = new URLSearchParams(location.search);
    const returnedId = params.get("session_id");
    if (DEV_ON_LIVE) return fail("dev server is on the LIVE Stripe key. put the sandbox values in .env.development.local and restart npx astro dev.");
    // Paid (or tried to): the confirmation is its own page now, dumb.co/thank-you
    // (Figma confirmation.exe). offline-payments returns there directly; this
    // catches sessions made before that change and a CHECKOUT_RETURN_URL that
    // still points at /checkout. (showResult below is no longer reached.)
    if (returnedId) return location.replace(CFG.thankYou ? CFG.thankYou(returnedId) : `${base}thank-you?session_id=${encodeURIComponent(returnedId)}`);
    if (!PUBLISHABLE_KEY || typeof Stripe !== "function") return fail("checkout couldn't load. try again in a minute.");
    startCheckout();

    // ---- Confirmation (Stripe sends the customer back with ?session_id=) --
    // The order summary on the left stays after payment, as on Stripe's
    // confirmation: offline-payments returns the items and totals (no
    // customer data) with the status.
    function renderPaidSummary(s) {
      const fmt = (cents) => new Intl.NumberFormat("en-US", { style: "currency", currency: (s.currency || "usd").toUpperCase() }).format((cents || 0) / 100);
      const caseColour = (name) => (/yellow/i.test(name) ? "yellow" : /pink/i.test(name) ? "pink" : /black/i.test(name) ? "black" : null);
      const isCase = (name) => /\bcases?\b/i.test(name || "");
      $("[data-lines]").replaceChildren(
        ...s.items.map((it) => {
          const row = document.createElement("div");
          row.className = "line";
          const pic = document.createElement("div");
          pic.className = "line-img";
          const art = isCase(it.name) ? CASE_IMAGES[caseColour(it.name)] || {} : { image: PHONE_IMG };
          if (art.image) {
            const im = document.createElement("img");
            im.src = art.image; im.alt = "";
            pic.append(im);
          } else {
            const tile = document.createElement("span");
            tile.className = "tile";
            tile.style.background = art.swatch || "#eee";
            pic.append(tile);
          }
          const main = document.createElement("div");
          main.className = "line-main";
          const head = document.createElement("div");
          head.className = "line-head";
          const nm = document.createElement("span");
          nm.textContent = it.name;
          const amt = document.createElement("span");
          amt.textContent = fmt(it.amount);
          head.append(nm, amt);
          main.append(head);
          if (it.quantity > 1) {
            const q = document.createElement("p");
            q.className = "line-qty";
            q.textContent = `Qty ${it.quantity}`;
            main.append(q);
          }
          if (!isCase(it.name)) {
            const d = document.createElement("p");
            d.className = "line-desc";
            d.textContent = PHONE_BLURB;
            main.append(d);
          }
          row.append(pic, main);
          return row;
        }),
      );
      $("[data-totals]").hidden = false;
      document.querySelector(".promo").hidden = true; // nothing to apply after payment
      $("[data-subtotal]").textContent = fmt(s.amount_subtotal);
      if (s.amount_discount) {
        $("[data-discount-row]").hidden = false;
        $("[data-discount-name]").textContent = "Discount";
        $("[data-discount]").textContent = `−${fmt(s.amount_discount)}`;
      }
      $("[data-ship-name]").textContent = s.shipping_name || "";
      $("[data-shipping]").textContent = fmt(s.amount_shipping);
      const tax = $("[data-tax]");
      tax.textContent = fmt(s.amount_tax);
      tax.classList.remove("muted");
      document.querySelector(".tip-btn").hidden = true;
      $("[data-total]").textContent = fmt(s.amount_total);
      document.querySelector(".trow.total span").textContent = s.status === "complete" ? "Total paid" : "Total due";
      if (s.plan_discount) {
        $("[data-plan-promo]").hidden = false;
        $("[data-plan-promo-label]").textContent = s.plan_discount;
        $("[data-plan-promo-chip]").hidden = true;
        $("[data-plan-promo-title]").hidden = false; // no code to show after payment
      }
    }

    async function showResult(id) {
      try {
        const s = await api(`/checkout/session/status?session_id=${encodeURIComponent(id)}`);
        if (typeof s.amount_total === "number") {
          $("[data-amount]").textContent = new Intl.NumberFormat("en-US", { style: "currency", currency: (s.currency || "usd").toUpperCase() }).format(s.amount_total / 100);
          if (s.status === "complete") $("[data-pay-to]").textContent = "Paid to Offline DC Inc.";
        }
        if (Array.isArray(s.items) && s.items.length) renderPaidSummary(s);
        if (s.status === "complete" && s.payment_status === "paid") show("paid");
        else if (s.status === "complete") show("processing");
        else show("unpaid");
      } catch {
        fail("we couldn't check ur payment. if u were charged, ur receipt is in ur email.");
      }
    }

    // ---- Checkout ---------------------------------------------------------
    async function startCheckout() {
      const form = $("form[data-screen=form]");
      const payBtn = $("[data-pay]");
      // developerTools: hides the "stripe >" assistant pill Stripe.js floats over test-mode pages
      const stripe = Stripe(PUBLISHABLE_KEY, { developerTools: { assistant: { enabled: false } } });
      const CASES_COUNT = document.querySelectorAll("[data-rec]").length;

      // Preselect a plan from ?plan= (the quiz result passes it).
      const wanted = String(params.get("plan") || "").toLowerCase();
      const radio = form.querySelector(`input[name=plan][value="${CSS.escape(wanted)}"]`);
      if (radio && CFG.planFromQuery !== false) radio.checked = true;

      // Tab / Shift+Tab step through the three plans one at a time (browsers
      // otherwise jump out of a radio group after one stop). The arrow keys
      // still change the plan as usual; Space picks the focused one. Tab past
      // the last plan (or Shift+Tab before the first) leaves as normal.
      const planRadios = [...form.querySelectorAll("input[name=plan]")];
      form.addEventListener("keydown", (e) => {
        // Enter picks the focused plan (like Space), and never submits the
        // form (which would run Pay's checks from the plan list).
        if (e.key === "Enter" && planRadios.includes(e.target)) {
          e.preventDefault();
          // Enter on the chosen plan clears it, like a second click
          e.target.checked = !e.target.checked;
          e.target.dispatchEvent(new Event("change", { bubbles: true }));
          return;
        }
        if (e.key !== "Tab" || e.altKey || e.ctrlKey || e.metaKey) return;
        const i = planRadios.indexOf(e.target);
        if (i < 0) return;
        const next = planRadios[i + (e.shiftKey ? -1 : 1)];
        if (!next) return;
        e.preventDefault();
        next.focus();
      });
      // Every width: clicking / tapping the chosen plan again (or Space on it) clears it.
      // A radio is already checked by the time its click runs, so whether it
      // was chosen before is noted on the press that starts the click.
      let planWasOn = null;
      const notePlan = (e) => {
        const r = e.target.closest && e.target.closest(".plan")?.querySelector("input[name=plan]");
        planWasOn = r && r.checked ? r : null;
      };
      form.addEventListener("pointerdown", notePlan, true);
      form.addEventListener("keydown", (e) => { if (e.key === " ") notePlan(e); }, true);
      form.addEventListener("click", (e) => {
        const r = e.target;
        if (!planRadios.includes(r)) return;
        const was = planWasOn;
        planWasOn = null;
        if (was !== r) return;
        r.checked = false;
        r.dispatchEvent(new Event("change", { bubbles: true }));
      });
      // Tabbing INTO the group lands on the chosen plan by default (dumber,
      // from the quiz), skipping the ones before it. Start at the first plan
      // going forward, the last going back.
      let tabDir = 0;
      document.addEventListener("keydown", (e) => { if (e.key === "Tab") { tabDir = e.shiftKey ? -1 : 1; setTimeout(() => (tabDir = 0)); } }, true);
      form.addEventListener("focusin", (e) => {
        if (!tabDir || !planRadios.includes(e.target) || planRadios.includes(e.relatedTarget)) return;
        const start = tabDir > 0 ? planRadios[0] : planRadios[planRadios.length - 1];
        if (e.target !== start) start.focus();
      });

      let sessionId = null;
      let session = null;
      let busy = false;
      let caseBusy = false;
      let cart = new Set();
      let cartQty = new Map(); // colour → quantity, from the session's line items
      let phHook = null;    // phones: redraws the step summaries (set further down)
      let phPayHook = null; // phones: mirrors Pay's state on the bar's button

      // The page's own parts, if it has any (/slide: src/site/slide/slide.js),
      // handed F: what they may read and call here. /checkout has none.
      const F = {
        $, form, api, show, fail, money, minor, base, PLANS,
        get session() { return session; }, get sessionId() { return sessionId; }, get actions() { return actions; },
        get busy() { return busy; }, set busy(v) { busy = v; },
        get step() { return phStepNow; }, get phMax() { return phMax; }, set phMax(v) { phMax = v; },
        get checking() { return phChecking; },
        get prices() { return prices; }, // Stripe's prices, once GET /checkout/prices answers (null until then)
        get shipped() { return shipLocked; }, // the address on the session, once the form is swapped for its summary
        mountSession: (secret) => mountSession(secret), loadSession: () => loadSession(), dropSession: () => dropSession(),
        look: (n) => phStripeLook(n),
        setSessionId: (id) => { sessionId = id; },
        render: (s) => render(s), redraw: () => redraw(), setPayState: () => setPayState(), relabel: () => relabel(),
        phSetStep: (n, o) => phSetStep(n, o), phTopH: () => phTopH(), inQueue: (fn) => inQueue(fn),
        pushAddress: (next) => pushAddress(next), lockShipping: (next, phone) => lockShipping(next, phone), onShip: (ev, fn) => onShip(ev, fn),
        // codes: the one Stripe has applied, one from the link (?code=), and applying one
        get orderCode() { return actions ? orderCode() : null; }, get linkCode() { return linkCode; },
        // the plan code on the session (not a dev demo), for /slide to put on its next session
        get planCode() { try { return planPromo && !planPromo.demo ? planPromo.code : null; } catch { return null; } },
        applyCode: (code) => inQueue(() => applyCode(code)), promoMsg: (text) => { $("[data-promo-msg]").textContent = text; },
        el: (...a) => el(...a), img: (...a) => img(...a), tidy: (v) => tidy(v), stateName: (c) => stateName(c),
      };
      hk = (typeof page === "function" ? page(F) : page) || {};

      // Prices the session doesn't hold yet -- the plans (billed later), a
      // case before it's added, the new phone's price struck through beside a
      // refurbished one -- come from Stripe through offline-payments:
      //   GET /checkout/prices → { currency: "usd",
      //     phone: { new: 4500, refurbished: 3000 },
      //     plans: { dumb: 2599, dumber: 2099, dumbest: 1599 }, case: 1000 }  (cents)
      // Everything in the session (phone, cases added, shipping, tax, totals)
      // is Stripe's already. Until this answers, or if it can't, the page's
      // own copies stand in (PLANS, the case label, CFG.NEW_PHONE_PRICE), so
      // checkout never shows a blank price.
      let prices = null;
      const okCents = (n) => Number.isInteger(n) && n >= 0;
      const priceText = (c, fmt) => {
        const t = `$${(c / 100).toFixed(2)}`;
        return fmt === "mo" ? `${t}/mo` : fmt === "full" ? t : t.replace(/\.00$/, "");
      };
      if (PATHS.prices) api(PATHS.prices).then((p) => {
        if (!p || typeof p !== "object" || (p.currency && String(p.currency).toLowerCase() !== "usd")) return;
        prices = p;
        PLANS.forEach((x) => { const c = p.plans && p.plans[x.tier]; if (okCents(c)) x.price = priceText(c, "mo"); });
        document.querySelectorAll("[data-plan-price]").forEach((e) => {
          const c = p.plans && p.plans[e.dataset.planPrice];
          if (okCents(c)) e.textContent = priceText(c, e.dataset.fmt);
        });
        if (okCents(p.case)) document.querySelectorAll("[data-case-price]").forEach((e) => { e.textContent = priceText(p.case, e.dataset.fmt); });
        if (hk.onPrices) hk.onPrices(p);
        redraw();
      }).catch((e) => console.warn("[checkout] couldn't load Stripe's prices; showing the page's own", e && e.message));
      // a page can have no plan on some path (/slide's "Yes"): then none is asked for, shown or sent
      const planOff = () => !!(hk.noPlan && hk.noPlan());
      const planInput = () => (planOff() ? null : form.querySelector("input[name=plan]:checked"));
      // The session: made now (/checkout), or by the page later (hk.deferSession: /slide, on leaving step 1).
      const clientSecret = hk.deferSession ? null : api(PATHS.session, { method: "POST", body: JSON.stringify({ ...(hk.sessionBody ? hk.sessionBody() : {}), shipping: "server", ...(FOR_KEY ? { for: FOR_KEY } : {}) }) }).then((d) => {
        sessionId = String(d.clientSecret).split("_secret_")[0];
        return d.clientSecret;
      });
      if (clientSecret) clientSecret.catch((e) => fail(e && e.message === "unknown_checkout"
        ? "this checkout link isn't right. check the link u were sent, or shop at dumb.co."
        : "checkout couldn't load. try again in a minute."));

      // Stripe's Elements, dressed like the mockup's fields.
      // CFG.stripeStill (/slide): none of Stripe's own animations -- no moving
      // placeholder while its forms load, nothing moving in their fields.
      const still = CFG.stripeStill ? { disableAnimations: true } : {};
      const stillLoad = CFG.stripeStill ? { loader: "never" } : {};
      const appearance = {
        ...still,
        theme: "stripe",
        // "condensed": card number / expiry / CVC joined into one box, and the
        // address fields stacked, as on Stripe's hosted checkout (the mockup).
        inputs: "condensed",
        labels: "above",
        variables: {
          colorPrimary: "#1a1a1a",
          colorBackground: "#ffffff",
          colorText: "#1a1a1a",
          colorTextSecondary: "rgba(26,26,26,0.7)",
          colorTextPlaceholder: "rgba(26,26,26,0.6)",
          colorDanger: "#df1b41",
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Ubuntu, sans-serif',
          fontWeightNormal: "400",
          fontWeightMedium: "500",
          fontWeightBold: "600",
          fontSizeBase: "14px",
          borderRadius: "6px",
        },
        rules: {
          ".Input": { border: "1px solid #e0e0e0", boxShadow: "0 1px 1.5px rgba(0,0,0,0.05)" },
          ".Input:focus": { border: "1px solid rgba(26,26,26,0.6)", boxShadow: "0 0 0 3px rgba(26,26,26,0.12)" },
          ".Label": { fontWeight: "500", fontSize: "13px", color: "rgba(26,26,26,0.7)" },
          // Payment methods as one bordered list with a radio each (Card, …), as on Stripe's page.
          ".AccordionItem": { border: "1px solid #e0e0e0", boxShadow: "0 2px 4px rgba(0,0,0,0.07), 0 1px 1.5px rgba(0,0,0,0.05)", padding: "16px" },
          ".AccordionItem--selected": { color: "#1a1a1a" },
          ".AccordionItemLabel": { fontWeight: "500", fontSize: "14px" },
        },
      };
      // Phones, step 3 (address): the Figma fields (no fill, #898985 edge, 8px corners,
      // Helvetica Now 17px, lowercase labels). Chosen once, at load.
      const phAppearance = {
        ...still,
        theme: "stripe",
        inputs: "condensed",
        labels: "above",
        variables: {
          colorPrimary: "#14140c",
          colorBackground: "#fffef5", // the page's own background: fields have no fill
          colorText: "#14140c",
          colorTextSecondary: "#575757",
          colorTextPlaceholder: "#575757",
          colorDanger: "#df1b41",
          fontFamily: '"Helvetica Now Text", "Helvetica Neue", Helvetica, Arial, sans-serif',
          fontSizeBase: "17px",
          fontWeightNormal: "400",
          fontWeightMedium: "400",
          fontWeightBold: "700",
          borderRadius: "8px",
        },
        rules: {
          ".Input": { border: "1px solid #898985", boxShadow: "none", letterSpacing: "-0.34px" },
          ".Input:focus": { border: "1px solid #14140c", boxShadow: "none" },
          // no autofill tint: painted over with the page colour, as on the page's own fields
          ".Input:autofill": { backgroundColor: "#fffef5", boxShadow: "inset 0 0 0 1000px #fffef5", color: "#14140c" },
          // the red outlines show which fields; our one line ("enter ur full
          // address.") says it, so Stripe's per-field text isn't repeated
          ".Error": { fontSize: "0px", lineHeight: "0", margin: "0", padding: "0" },
          ".Label": { fontSize: "17px", fontWeight: "400", color: "#14140c", textTransform: "lowercase", letterSpacing: "-0.34px" },
          ".AccordionItem": { border: "1px solid #898985", boxShadow: "none", padding: "16px", backgroundColor: "#ffffff" },
          ".AccordionItemLabel": { fontWeight: "400", fontSize: "17px" },
        },
      };
      const onPhone = true; // the Figma field look at every width (desktop frames too)
      const phFonts = ["Regular:400", "Bold:700"].map((f) => {
        const [file, weight] = f.split(":");
        return { family: "Helvetica Now Text", src: `url(${new URL(`${base}fonts/HelveticaNowText-${file}.woff2`, location.href).href})`, weight };
      });
      const init = (stripe.initCheckoutElementsSdk || stripe.initCheckout).bind(stripe);
      const SHIP_OPTS = { fields: { phone: "always" } };
      // Handlers are kept so a rebuilt form (see unlockShipping), or a new
      // session's (mountSession), gets them too.
      const shipHandlers = [];
      const checkoutHandlers = [];
      let checkout = null, shippingEl = null, paymentEl = null;
      const onShip = (ev, fn) => { shipHandlers.push([ev, fn]); if (shippingEl) shippingEl.on(ev, fn); };
      // a dropped session's events don't reach the page
      const onCheckout = (ev, fn) => {
        checkoutHandlers.push([ev, fn]);
        const co = checkout;
        if (co) co.on(ev, (x) => { if (co === checkout) fn(x); });
      };
      // Stripe's checkout and its two forms for a session (its client secret, or a promise of one).
      function mountSession(secret) {
        const co = init({ clientSecret: secret, elementsOptions: onPhone
          ? { ...stillLoad, appearance: phAppearance, fonts: phFonts, syncAddressCheckbox: "none" }
          : { ...stillLoad, appearance, syncAddressCheckbox: "none" } });
        checkout = co;
        shippingEl = co.createShippingAddressElement(SHIP_OPTS);
        shippingEl.mount("#shipping-element");
        shipHandlers.forEach(([ev, fn]) => shippingEl.on(ev, fn));
        // Our own terms line sits above Pay (the mockup), so the Element doesn't repeat it.
        paymentEl = co.createPaymentElement({
          terms: { card: "never" },
          // Billing is always the shipping address, set on the session at Pay
          // (updateBillingAddress), so the card box never asks for it.
          fields: { billingDetails: { name: "never", address: "never" } },
          // Stripe's hosted layout: each payment method a row with a radio, open on load.
          layout: { type: "accordion", radios: true, defaultCollapsed: false, spacedAccordionItems: false },
        });
        paymentEl.mount("#payment-element");
        checkoutHandlers.forEach(([ev, fn]) => co.on(ev, (x) => { if (co === checkout) fn(x); }));
        return co;
      }
      if (clientSecret) mountSession(clientSecret);

      const setPayState = () => {
        // Not disabled while the form is incomplete: a grey button gives no
        // reason. Clicking runs our checks, then actions.confirm(), whose
        // errors name (and Stripe's Elements highlight) whatever is missing.
        payBtn.disabled = busy || !session;
        payBtn.classList.toggle("busy", busy);
        payBtn.setAttribute("aria-busy", busy ? "true" : "false");
        // Just "Pay", as in the mockup: the total is in the summary.
        if (phPayHook) phPayHook();
      };

      // Which case a line item is (by its Stripe name), for its picture.
      const isCase = (name) => /\bcases?\b/i.test(name || "");
      const caseColour = (name) => (/yellow/i.test(name) ? "yellow" : /pink/i.test(name) ? "pink" : /black/i.test(name) ? "black" : null);

      function lineRow(li) {
        const row = document.createElement("div");
        row.className = "line";
        const pic = document.createElement("div");
        pic.className = "line-img";
        const colour = isCase(li.name) ? caseColour(li.name) : null;
        const art = isCase(li.name) ? CASE_IMAGES[colour] || {} : { image: PHONE_IMG };
        if (art.image) {
          const im = document.createElement("img");
          im.src = art.image; im.alt = "";
          pic.append(im);
        } else {
          const tile = document.createElement("span");
          tile.className = "tile";
          tile.style.background = art.swatch || "#eee";
          pic.append(tile);
        }
        const main = document.createElement("div");
        main.className = "line-main";
        const head = document.createElement("div");
        head.className = "line-head";
        const nm = document.createElement("span");
        nm.textContent = partnerName(li.name);
        const amt = document.createElement("span");
        amt.textContent = money(li.subtotal) || money(li.total);
        head.append(nm, amt);
        main.append(head);
        if (li.quantity > 1) {
          const q = document.createElement("p");
          q.className = "line-qty";
          q.textContent = `Qty ${li.quantity}`;
          main.append(q);
        }
        if (colour) {
          const rm = document.createElement("button");
          rm.type = "button";
          rm.className = "line-remove";
          rm.textContent = "Remove";
          rm.disabled = caseBusy;
          rm.addEventListener("click", () => setCase(colour, false));
          main.append(rm);
        } else if (!isCase(li.name)) {
          const d = document.createElement("p");
          d.className = "line-desc";
          d.textContent = PHONE_BLURB;
          main.append(d);
        }
        row.append(pic, main);
        return { row, colour };
      }

      const legacyDom = !!$("[data-lines]");
      function render(s) {
        session = s;
        if (legacyDom) renderLegacy(s);
        setPayState();
        if (phHook) phHook(s);
      }
      function renderLegacy(s) {
        const t = s.total || {};
        $("[data-amount]").textContent = money(t.total) || " ";

        const inCart = new Set();
        const qty = new Map();
        $("[data-lines]").replaceChildren(
          ...(s.lineItems || []).map((li) => {
            const { row, colour } = lineRow(li);
            if (colour) { inCart.add(colour); qty.set(colour, (qty.get(colour) || 0) + (li.quantity || 1)); }
            return row;
          }),
        );
        cart = inCart;
        cartQty = qty;
        document.querySelectorAll("[data-rec]").forEach((el) => { el.hidden = inCart.has(el.dataset.rec); });
        $("[data-upsell]").hidden = inCart.size === CASES_COUNT;
        document.querySelectorAll("[data-rec-add]").forEach((b) => (b.disabled = caseBusy));

        $("[data-totals]").hidden = false;
        $("[data-subtotal]").textContent = money(t.subtotal);
        const opt = s.shipping && s.shipping.shippingOption;
        // A gift card swaps shipping for a $1 "Processing fee" rate: the row
        // takes the rate's name, with no carrier line under it.
        const isFee = !!(opt && /processing fee/i.test(opt.displayName || ""));
        $("[data-ship-label]").textContent = isFee ? (opt.displayName || "Processing fee") : "Shipping";
        $("[data-ship-name]").hidden = isFee;
        if (opt && opt.displayName && !isFee) $("[data-ship-name]").textContent = opt.displayName;
        $("[data-shipping]").textContent = minor(t.shippingRate) === 0 ? "Free" : money(t.shippingRate) || "–";
        // Tax only means something once Stripe has an address to work from.
        const taxText = money(t.taxExclusive);
        const taxEl = $("[data-tax]");
        const haveTax = taxShown(s, t);
        taxEl.textContent = haveTax ? taxText : "Enter address to calculate";
        taxEl.classList.toggle("muted", !haveTax);

        const promo = (s.discountAmounts || []).find((d) => d.promotionCode);
        const discount = (s.discountAmounts || []).length > 0 || (minor(t.discount) || 0) > 0;
        // A promotion code shows its amount on its own row (Stripe's layout);
        // the plain "Discount" row is only for a discount without a code.
        $("[data-discount-row]").hidden = !discount || !!promo;
        if (promo) {
          $("[data-promo-amount]").textContent = `−${money(promo.amount)}`;
        }
        if (discount) {
          $("[data-discount]").textContent = `−${money(t.discount)}`;
          $("[data-discount-name]").textContent = (promo && (promo.displayName || promo.promotionCode)) || "Discount";
        }
        const fieldOpen = !$("[data-promo-field]").hidden;
        if (promo) {
          $("[data-promo-field]").hidden = true;
          $("[data-promo-code]").textContent = promo.promotionCode;
        }
        $("[data-promo-applied]").hidden = !promo;
        $("[data-promo-open]").hidden = !!promo || (fieldOpen && !promo);
        $("[data-total]").textContent = money(t.total);
      }

      onCheckout("change", render);

      let actions = null;
      // The mounted session's actions (Stripe's updateEmail, confirm, ...).
      // Throws if Stripe can't load it; false if it was dropped meanwhile.
      async function loadSession() {
        const co = checkout;
        const loaded = await co.loadActions();
        if (loaded.type === "error") throw new Error(loaded.error && loaded.error.message);
        if (co !== checkout) return false;
        actions = loaded.actions;
        return true;
      }
      if (clientSecret) {
        try {
          await loadSession();
        } catch {
          return fail("checkout couldn't load. try again in a minute.");
        }
        render(actions.getSession());
      }
      show("form");

      // ---- One update at a time. Stripe recalculates tax (and the totals) on
      // every session update -- new address, cases, promo code -- but two
      // updates at once can be refused, and a refused one would leave the tax
      // from before. So address, case and promo updates queue up behind each
      // other, and Pay waits for the queue.
      let stripeQueue = Promise.resolve();
      const inQueue = (fn) => {
        const p = stripeQueue.then(fn, fn);
        stripeQueue = p.then(() => {}, () => {});
        return p;
      };

      // ---- Tax as soon as the address is in. The Shipping Address Element only
      // hands its address to the session on confirm, so until Pay the summary
      // would say "Enter address to calculate". Stripe's hosted page updates as
      // soon as the address is filled in; do the same, through offline-payments
      // (POST /checkout/session/address): Stripe.js's own updateShippingAddress()
      // can't be used while the Element is mounted -- confirm() then refuses to
      // charge. Sessions are created with update_shipping_details=server_only,
      // so ONLY this sends the address; the Element still submits the phone.
      let sentAddress = "";
      let addressTimer = 0;
      let addressErr = null; // the last failed try's error
      // The Element's value → what offline-payments takes, or null if incomplete.
      const addressOf = (v) => {
        v = v || {};
        const a = v.address || {};
        if (!(v.name && a.country && a.line1 && a.city && a.state && a.postal_code)) return null;
        return { name: v.name, address: { line1: a.line1, line2: a.line2 || "", city: a.city, state: a.state, postal_code: a.postal_code, country: a.country } };
      };
      // Put an address on the session (one retry). True once it's there.
      async function pushAddress(next) {
        const key = JSON.stringify(next);
        if (key === sentAddress) return true;
        addressErr = null;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const r = await inQueue(() =>
              actions.runServerUpdate(() =>
                api(PATHS.address, { method: "POST", body: JSON.stringify({ session_id: sessionId, ...next }) }),
              ),
            );
            if (r && r.type !== "error") { sentAddress = key; return true; }
          } catch (err) { addressErr = err; /* retry */ }
        }
        return false;
      }
      // Every change to a complete address is sent (after a short pause), so
      // the tax follows the latest one.
      // The form's latest state, from Stripe's change events (null until typed in).
      let shipNow = null;
      let shipRebuilt = false; // made again from the session: filled, though not typed in
      let shipReady = Promise.resolve();
      onShip("change", (e) => {
        shipNow = e || null;
        const next = addressOf(e && e.value);
        // phones: "add ur shipping address…" goes once the address is complete
        const shipMsg = $("[data-ph-ship-msg]");
        if (e && e.complete) shipMsg.textContent = "";
        else if (shipMsg.textContent) shipMsg.textContent = shipMessage(e && e.value); // keep it to what's still missing
        if (!next || JSON.stringify(next) === sentAddress) return;
        clearTimeout(addressTimer);
        addressTimer = setTimeout(() => { if (!busy) pushAddress(next); }, 400);
      });
      // Pay. With server-only shipping, Stripe.js neither sends the address on
      // confirm nor lets confirm() run while the address form is mounted. So
      // Pay: (1) makes sure the latest complete address is on the session,
      // (2) swaps the form for a summary (with "edit"), (3) confirms, passing
      // the phone from the form. A declined card leaves the summary up; Pay
      // again goes straight to confirm.
      let shipLocked = null; // { next, phone } once the form is swapped out
      // One line under the shipping form: "enter ur full name." or "enter ur
      // phone number." when that's all that's missing, else "enter ur full address."
      // ("enter ur full name and address." if the name is missing too).
      const SHIP_FIELDS = [["name", "full name"], ["line1", "street address"], ["city", "city"], ["state", "state"], ["postal_code", "ZIP code"], ["phone", "phone number"]];
      function shipMessage(v) {
        v = v || {};
        const a = v.address || {};
        const missing = SHIP_FIELDS.filter(([k]) => !String((k === "name" || k === "phone" ? v[k] : a[k]) || "").trim()).map(([, label]) => label);
        if (!missing.length) return "check ur address and phone number."; // all there, but Stripe says something's invalid
        if (missing.length === 1 && missing[0] === "full name") return "enter ur full name.";
        if (missing.length === 1 && missing[0] === "phone number") return "enter ur phone number.";
        return missing.includes("full name") ? "enter ur full name and address." : "enter ur full address.";
      }
      // ---- ZIP vs state. Stripe's form takes any 5 digits with any state, so
      // a browser autofill that changes every field but the ZIP (seen with a
      // saved Italian address, then a US one) ships to a ZIP in another state
      // and taxes it wrong. USPS gives each state its first 3 ZIP digits
      // (ranges below, inclusive). A few ZIPs straddle a line, so a mismatch
      // asks once; continuing again with the same address goes through.
      const ZIP3 = {
        AL: [[350, 369]], AK: [[995, 999]], AZ: [[850, 865]], AR: [[716, 729]], CA: [[900, 961]],
        CO: [[800, 816]], CT: [[60, 69]], DE: [[197, 199]], DC: [[200, 205], [569, 569]], FL: [[320, 349]],
        GA: [[300, 319], [398, 399]], HI: [[967, 968]], ID: [[832, 838]], IL: [[600, 629]], IN: [[460, 479]],
        IA: [[500, 528]], KS: [[660, 679]], KY: [[400, 427]], LA: [[700, 714]], ME: [[39, 49]],
        MD: [[206, 219]], MA: [[10, 27], [55, 55]], MI: [[480, 499]], MN: [[550, 567]], MS: [[386, 397]],
        MO: [[630, 658]], MT: [[590, 599]], NE: [[680, 693]], NV: [[889, 898]], NH: [[30, 38]],
        NJ: [[70, 89]], NM: [[870, 884]], NY: [[5, 5], [63, 63], [100, 149]], NC: [[270, 289]], ND: [[580, 588]],
        OH: [[430, 459]], OK: [[730, 749]], OR: [[970, 979]], PA: [[150, 196]], RI: [[28, 29]],
        SC: [[290, 299]], SD: [[570, 577]], TN: [[370, 385]], TX: [[750, 799], [885, 885]], UT: [[840, 847]],
        VT: [[50, 59]], VA: [[201, 201], [220, 246]], WA: [[980, 994]], WV: [[247, 268]], WI: [[530, 549]],
        WY: [[820, 831]], PR: [[6, 9]], VI: [[8, 8]], GU: [[969, 969]], AS: [[967, 967]], MP: [[969, 969]],
        AA: [[340, 340]], AE: [[90, 98]], AP: [[962, 966]],
      };
      let zipAccepted = ""; // an address whose ZIP the buyer kept after being asked
      function zipMismatch(next) {
        const a = next && next.address;
        if (!a || a.country !== "US") return "";
        const ranges = ZIP3[String(a.state || "").toUpperCase()];
        const m = /^(\d{3})\d{2}(-\d{4})?$/.exec(String(a.postal_code || "").trim());
        if (!ranges || !m) return "";
        const z3 = Number(m[1]);
        if (ranges.some(([lo, hi]) => z3 >= lo && z3 <= hi)) return "";
        if (zipAccepted === JSON.stringify(next)) return "";
        zipAccepted = JSON.stringify(next); // asked once: the same address again goes through
        const where = stateName(a.state);
        return `ur zip code (${a.postal_code}) isn't in ${where}. fix it, or tap again if it's correct.`;
      }
      async function addressForPay() {
        if (shipLocked) return { ok: true, next: shipLocked.next, phone: shipLocked.phone };
        clearTimeout(addressTimer);
        await shipReady;
        // Phones: while no address has been started, the form is just its first
        // two rows (name, address line 1). Asking Stripe for the value would
        // validate it, opening every field in red at once, so only our line
        // shows. Stripe opens the rest itself as the address is typed.
        const a = (shipNow && shipNow.value && shipNow.value.address) || {};
        if (onPhone && !shipRebuilt && !shipNow?.complete && !(a.line1 || a.line2 || a.city || a.state || a.postal_code)) {
          return { ok: false, message: shipNow?.value?.name ? "enter ur full address." : "enter ur full name and address." };
        }
        const r = await shippingEl.getValue();
        const next = r && r.complete ? addressOf(r.value) : null;
        if (!next) return { ok: false, message: shipMessage(r && r.value) };
        const zipMsg = zipMismatch(next);
        if (zipMsg) return { ok: false, message: zipMsg };
        if (!(await pushAddress(next))) return { ok: false, err: addressErr, next, phone: (r.value && r.value.phone) || "", message: "couldn't save ur shipping address. try again." };
        return { ok: true, next, phone: (r.value && r.value.phone) || "" };
      }
      // Leaving the info step locks the address too: Stripe's address form
      // goes (its saved copy stays on the session) so nothing on the pay step
      // -- browser autofill of a saved card, Link -- can fill or clear its
      // fields while they're off screen. Back on the info step the form is
      // made again: Stripe fills a new form from the session, while the old
      // one, mounted again, comes back empty after a declined payment.
      function lockShipping(next, phone) {
        const a = next.address;
        const lines = [next.name, a.line1, a.line2, `${a.city}, ${a.state} ${a.postal_code}`, phone].filter(Boolean);
        $("[data-ship-lines]").replaceChildren(...lines.flatMap((t, i) => (i ? [document.createElement("br"), t] : [t])));
        if (!shipLocked) shippingEl.unmount();
        $("#shipping-element").hidden = true;
        $("[data-ship-summary]").hidden = false;
        shipLocked = { next, phone };
      }
      function unlockShipping() {
        if (busy || !shipLocked) return;
        shipLocked = null;
        $("[data-ship-summary]").hidden = true;
        $("#shipping-element").hidden = false;
        shippingEl.destroy();
        shippingEl = checkout.createShippingAddressElement(SHIP_OPTS);
        shipHandlers.forEach(([ev, fn]) => shippingEl.on(ev, fn));
        shipNow = null;
        shipRebuilt = true;
        shipReady = new Promise((r) => { shippingEl.on("ready", r); setTimeout(r, 8000); });
        shippingEl.mount("#shipping-element");
      }
      $("[data-ship-edit]").addEventListener("click", unlockShipping);

      // ---- Cases: offline-payments sets the line items (prices from its env, never from here).
      // Quantities (phones' + / − stepper): a colour is listed once per case,
      // e.g. ["yellow", "yellow"]. The page always redraws from the session
      // Stripe returns, so it shows whatever offline-payments really set.
      let caseUpdate = Promise.resolve();
      function setCase(colour, on) {
        return setCaseQty(colour, on ? cartQty.get(colour) || 1 : 0);
      }
      function setCaseQty(colour, n) {
        const next = new Map(cartQty);
        if (n > 0) next.set(colour, n); else next.delete(colour);
        const list = [...next].flatMap(([c, k]) => Array(k).fill(c));
        $("[data-case-msg]").textContent = "";
        caseBusy = true;
        render(session);
        caseUpdate = inQueue(() => actions
          .runServerUpdate(() => api(PATHS.cases, { method: "POST", body: JSON.stringify({ session_id: sessionId, cases: list }) })))
          .then((r) => { if (r && r.type === "error") throw new Error(); })
          .catch(() => { $("[data-case-msg]").textContent = "couldn't update ur order. try again."; })
          .finally(() => { caseBusy = false; render(actions.getSession()); });
        return caseUpdate;
      }
      document.querySelectorAll("[data-rec-add]").forEach((b) => b.addEventListener("click", () => setCase(b.dataset.recAdd, true)));
      document.querySelectorAll("[data-rec-more]").forEach((b) => b.addEventListener("click", () => {
        const open = b.closest(".rec").classList.toggle("open");
        b.setAttribute("aria-expanded", open ? "true" : "false");
        b.setAttribute("aria-label", open ? "show less" : "show more");
      }));

      // Gallery arrows: one card at a time; hidden when every card fits.
      const gallery = $("[data-gallery]");
      if (gallery) {
      // The card on view is the one whose left edge is nearest the scroll
      // position; the arrows scroll straight to the card before/after it.
      const cards = () => [...gallery.querySelectorAll(".rec:not([hidden])")];
      const pad = 2; // .gallery padding (room for the cards' shadow)
      const current = () => {
        const list = cards();
        let best = 0;
        list.forEach((c, i) => {
          if (Math.abs(c.offsetLeft - pad - gallery.scrollLeft) < Math.abs(list[best].offsetLeft - pad - gallery.scrollLeft)) best = i;
        });
        return best;
      };
      let target = null; // index being scrolled to (clicks during the scroll go on from there)
      // Close an opened description when moving to another case, so the
      // gallery goes back to its normal height.
      const closeAll = () => gallery.querySelectorAll(".rec.open").forEach((r) => {
        r.classList.remove("open");
        const b = r.querySelector("[data-rec-more]");
        if (b) { b.setAttribute("aria-expanded", "false"); b.setAttribute("aria-label", "show more"); }
      });
      const go = (delta) => {
        const list = cards();
        if (!list.length) return;
        closeAll();
        const from = target ?? current();
        target = Math.max(0, Math.min(list.length - 1, from + delta));
        gallery.scrollTo({ left: list[target].offsetLeft - pad });
        syncNav();
      };
      const syncNav = () => {
        const n = cards().length;
        const i = Math.min(n - 1, target ?? current());
        $("[data-gal-nav]").hidden = n <= 1;
        $("[data-gal-prev]").disabled = i <= 0;
        $("[data-gal-next]").disabled = i >= n - 1;
        $("[data-gal-count]").textContent = n > 1 ? `${i + 1} of ${n}` : "";
      };
      let settle;
      gallery.addEventListener("scroll", () => {
        clearTimeout(settle);
        settle = setTimeout(() => { target = null; syncNav(); }, 120);
      }, { passive: true });
      $("[data-gal-prev]").addEventListener("click", () => go(-1));
      $("[data-gal-next]").addEventListener("click", () => go(1));
      window.addEventListener("resize", syncNav);
      onCheckout("change", () => requestAnimationFrame(syncNav));
      requestAnimationFrame(syncNav);
      }

      // ---- Promotion code: pill → field → chip, as on Stripe's page.
      const promoField = $("[data-promo-field]");
      const promoInput = promoField && promoField.querySelector("input");
      const promoApply = $("[data-promo-apply]");
      if (promoField) {
      $("[data-promo-open]").addEventListener("click", () => {
        $("[data-promo-open]").hidden = true;
        promoField.hidden = false;
        promoInput.focus();
      });
      promoInput.addEventListener("input", () => { promoApply.disabled = !promoInput.value.trim(); $("[data-promo-msg]").textContent = ""; });
      promoField.addEventListener("focusout", () => {
        // Empty and left: fold back into the pill, as Stripe does.
        setTimeout(() => {
          if (!promoBusy && !promoField.contains(document.activeElement) && !promoInput.value.trim()) {
            promoField.hidden = true;
            $("[data-promo-msg]").textContent = "";
            render(session);
          }
        }, 150);
      });
      }
      let promoBusy = false;
      const setPromoBusy = (on) => {
        promoBusy = on;
        promoApply.classList.toggle("busy", on);
        promoField.classList.toggle("busy", on);
        promoApply.setAttribute("aria-busy", on ? "true" : "false");
        promoInput.readOnly = on;
      };
      // ---- Plan code (comes off the monthly plan, not today's total).
      let planPromo = null; // { code, tiers, label, both }
      // Phones use Matteo's Figma copy for a plan code, not the server's label.
      // offline-payments only sends a label ("8 months of ur plan free"), so
      // the number of free months is read from it. Every gift card (4 months,
      // 8 months...) uses the 4-month wording (1751:5387) with its own number;
      // there are no 1-month cards any more. No number → the label as is.
      function phFreeMonths(label) {
        const t = String(label || "").toLowerCase();
        if (/\b(1st|first|one)\s+month\b/.test(t)) return 1;
        const m = t.match(/\b(\d+)\s*(?:free\s+)?months?\b/);
        return m ? Number(m[1]) : null;
      }
      function phPromoCopy(promo) {
        const n = phFreeMonths(promo.label);
        const months = n === 1 ? "1 month" : `${n} months`;
        if (n) return { badge: `${months} free`, sub: `u were gifted ${months}. u’ll begin to pay monthly after that, unless u cancel.` };
        return { badge: promo.label, sub: null };
      }
      // The order code Stripe has applied, if any.
      const orderCode = () => {
        const d = ((actions.getSession() || {}).discountAmounts || []).find((x) => x.promotionCode);
        return d ? d.promotionCode : null;
      };
      const sameCode = (a, b) => !!a && !!b && a.toUpperCase() === b.toUpperCase();
      function renderPlanPromo() {
        if (!$("[data-plan-promo]")) return;
        $("[data-plan-promo]").hidden = !planPromo;
        if (!planPromo) return;
        $("[data-plan-promo-code]").textContent = planPromo.code;
        $("[data-plan-promo-label]").textContent = planPromo.label;
        const chosen = form.querySelector("input[name=plan]:checked");
        $("[data-plan-promo-msg]").textContent =
          chosen && !planPromo.tiers.includes(chosen.value)
            ? `this code doesn't cover the ${chosen.value} plan, so it won't be used.`
            : "";
      }
      // offline-payments sorts the code: { checkout, plan, code } or { message }.
      // null if it can't be reached (then the code goes to Stripe.js as before).
      async function checkCode(code) {
        let out = null;
        try {
          const r = await actions.runServerUpdate(() =>
            api(PATHS.promo, { method: "POST", body: JSON.stringify({ session_id: sessionId, code }) }).then((b) => { out = b; }),
          );
          if (r && r.type === "error") return null;
        } catch { return null; }
        return out;
      }
      let phDemo = false; // dev only: "freedemo" is on (see DEMO_FREE)
      async function applyCode(code) {
        if (DEMO_FREE && code.toLowerCase() === "freedemo") {
          phDemo = true;
          setTimeout(() => { if (session) phRender(session); });
          return { type: "success" };
        }
        // dev only: a gift card giving n months of any plan (1751:5387), as
        // offline-payments would send it ("4monthsdemo", "8monthsdemo"). The
        // server never hears of it.
        const demoMonths = DEMO_FREE && code.toLowerCase().match(/^(\d+)monthsdemo$/);
        if (demoMonths) {
          planPromo = { code: code.toLowerCase(), tiers: PLANS.map((x) => x.tier), label: `${demoMonths[1]} months of ur plan free`, both: false, demo: true };
          renderPlanPromo();
          return { type: "success" };
        }
        const c = await checkCode(code);
        if (!c && CFG.giftCardsOnly) return { type: "error", error: { message: "couldn't check that code. try again." } };
        if (!c) return actions.applyPromotionCode(code);
        if (c.plan) { planPromo = { code: c.code, tiers: c.plan.tiers, label: c.plan.label, both: !!c.checkout }; renderPlanPromo(); }
        if (c.checkout) {
          const r = await actions.applyPromotionCode(c.code);
          // Stripe refused it after the server had swapped in the gift's $1
          // rate: put shipping back (Pay would too, at /session/details).
          if (r && r.type === "error" && c.gift) { try { await restoreShipping(); } catch {} }
          return r;
        }
        if (c.plan) return { type: "success" };
        return { type: "error", error: { message: c.message || "that code isn't valid." } };
      }
      // The order code is gone: if it was a gift card, shipping comes back.
      // Never fails the caller: an older offline-payments has no such call
      // (404), and Pay re-checks shipping anyway (/session/details).
      const restoreShipping = async () => {
        try {
          await actions.runServerUpdate(() =>
            api(PATHS.promo, { method: "POST", body: JSON.stringify({ session_id: sessionId, remove_order: true }) }));
        } catch {}
      };
      // Take the plan code off the session (and the page).
      async function removePlanPromo() {
        const r = await inQueue(() => actions.runServerUpdate(() =>
          api(PATHS.promo, { method: "POST", body: JSON.stringify({ session_id: sessionId, remove_plan: true }) })));
        if (r && r.type === "error") throw new Error();
        planPromo = null;
        renderPlanPromo();
      }
      // One code that covers both the order and the plan comes off both,
      // whichever ✕ is clicked.
      $("[data-plan-promo-remove]")?.addEventListener("click", async (e) => {
        const b = e.currentTarget;
        if (b.disabled) return;
        b.disabled = true;
        b.style.opacity = ".5";
        if (planPromo && planPromo.demo) { planPromo = null; renderPlanPromo(); b.disabled = false; b.style.opacity = ""; return; }
        const alsoOrder = planPromo && planPromo.both && sameCode(orderCode(), planPromo.code);
        try {
          await removePlanPromo();
          if (alsoOrder) { await inQueue(() => actions.removePromotionCode()); await inQueue(() => restoreShipping()); }
        } catch {
          $("[data-plan-promo-msg]").textContent = "couldn't remove that code. try again.";
        } finally { b.disabled = false; b.style.opacity = ""; }
      });
      async function applyPromo() {
        const code = promoInput.value.trim();
        if (!code || promoBusy || busy) return;
        promoApply.disabled = true;
        setPromoBusy(true);
        let r;
        try {
          // no session yet (/slide, step 1): the page makes one to put the code on
          if (!actions && hk.sessionForCode && !(await hk.sessionForCode())) throw new Error("no_session");
          r = await inQueue(() => applyCode(code));
        }
        catch { r = { type: "error", error: { message: "couldn't check that code. try again." } }; }
        setPromoBusy(false);
        if (r.type === "error") { $("[data-promo-msg]").textContent = r.error.message; promoApply.disabled = false; promoInput.focus(); }
        else { promoInput.value = ""; $("[data-promo-msg]").textContent = ""; }
      }
      promoApply?.addEventListener("click", applyPromo);
      promoInput?.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); applyPromo(); } });
      $("[data-promo-remove]")?.addEventListener("click", async (e) => {
        const b = e.currentTarget;
        if (b.disabled) return;
        b.disabled = true;
        b.style.opacity = ".5";
        const alsoPlan = planPromo && planPromo.both && sameCode(orderCode(), planPromo.code);
        try {
          await inQueue(() => actions.removePromotionCode());
          await inQueue(() => restoreShipping());
          if (alsoPlan) await removePlanPromo();
        } catch {
          $("[data-promo-msg]").textContent = "couldn't remove that code. try again.";
        } finally { b.disabled = false; b.style.opacity = ""; }
      });

      // ---- A code in the link: dumb.co/checkout?code=GIFT7K2M9Q4X (a gift
      // card's QR code; ?promo= works too). Applied once as the page opens,
      // exactly as if it had been typed: a wrong or used code shows the usual
      // message and the page carries on. The code is taken out of the address
      // so it isn't kept in history or shared with a screenshot of the page.
      const linkCode = String(params.get("code") || params.get("promo") || "").trim();
      if (params.has("code") || params.has("promo")) {
        try {
          const u = new URL(location.href);
          u.searchParams.delete("code");
          u.searchParams.delete("promo");
          history.replaceState(history.state, "", u.pathname + u.search + u.hash);
        } catch {}
      }
      // (hk.deferSession: there's no session yet; the page applies it, F.linkCode)
      if (promoField && !hk.deferSession && /^[A-Za-z0-9_-]{1,64}$/.test(linkCode)) {
        $("[data-promo-open]").hidden = true;
        promoField.hidden = false;
        promoInput.value = linkCode;
        promoApply.disabled = false;
        applyPromo();
      }

      // ---- Contact details
      const email = form.elements.email;
      // First and last name are two fields (1666:6569); offline-payments still
      // gets one buyer_name, "first last".
      const firstName = form.elements.first_name;
      const lastName = form.elements.last_name;
      const buyerName = () => [firstName.value.trim(), lastName.value.trim()].filter(Boolean).join(" ");
      const rowOf = (input) => input.closest(".stack-row");
      // Flags the empty name fields; returns what to ask for ("ur first name", …) and the first empty one.
      function checkName(missing) {
        const noFirst = !firstName.value.trim(), noLast = !lastName.value.trim();
        if (noFirst) rowOf(firstName).setAttribute("aria-invalid", "true");
        if (noLast) rowOf(lastName).setAttribute("aria-invalid", "true");
        if (noFirst && noLast) missing.push("ur name");
        else if (noFirst) missing.push("ur first name");
        else if (noLast) missing.push("ur last name");
        return noFirst ? firstName : noLast ? lastName : null;
      }
      email.addEventListener("change", async () => {
        $("[data-contact-msg]").textContent = "";
        rowOf(email).removeAttribute("aria-invalid");
        if (!email.value.trim() || !actions) return; // /slide: no session yet
        const r = await actions.updateEmail(email.value.trim());
        if (r.type === "error") {
          rowOf(email).setAttribute("aria-invalid", "true");
          $("[data-contact-msg]").textContent = r.error.message;
        }
      });
      [firstName, lastName].forEach((el) => el.addEventListener("input", () => rowOf(el).removeAttribute("aria-invalid")));
      // Browsers fill given-name/family-name from saved profiles, and a profile
      // made from a card has the card's name: "MATTEO". An all-caps name goes
      // back to normal case ("O'BRIEN-SMITH" → "O'Brien-Smith"); mixed case
      // ("McDonald", "de Luca") is left as typed.
      const unshout = (v) => (/[A-Z]{2}/.test(v) && v === v.toUpperCase()
        ? v.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_, sep, c) => sep + c.toUpperCase())
        : v);
      [firstName, lastName].forEach((el) => el.addEventListener("change", () => { el.value = unshout(el.value); }));
      // Stripe's Link box under the card shows as a "Save my information for
      // faster checkout" checkbox (as on Stripe's page) once Stripe knows the
      // email, and as a bigger "Optional" sign-up box before that. So tell
      // Stripe the email as soon as it looks complete, not only on blur.
      let emailTimer;
      let sentEmail = "";
      email.addEventListener("input", () => {
        rowOf(email).removeAttribute("aria-invalid");
        clearTimeout(emailTimer);
        const v = email.value.trim();
        if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v) || v === sentEmail || !actions) return;
        emailTimer = setTimeout(async () => {
          if (!actions) return;
          const r = await actions.updateEmail(v);
          if (r.type !== "error") sentEmail = v;
        }, 400);
      });
      form.addEventListener("change", (e) => { if (e.target.name === "plan") { $("[data-plan-msg]").textContent = ""; renderPlanPromo(); } });

      // ---- Phones: the 4-step checkout (Figma 1762:5849) ----------------
      // Steps: 1 phone (order, promo, cases) → 2 plan → 3 info (contact,
      // Stripe's address, the two questions) → 4 pay (summary, plan, Stripe's
      // card form, "place order" = the form's own submit, so Pay's checks and
      // confirm() are unchanged). Moving between steps keeps everything typed:
      // it only shows and hides parts of the one form.
      const phBody = document.body;
      const phOn = () => true; // the 4-step flow runs at every width
      let phMax = 1;               // furthest step reached
      const PH_NEXT = ["continue to plan", "continue to info", "continue to pay", "place order"];
      const phNext = $("[data-ph-next]");
      const tidy = (v) => (v || "").replace(/\.00(?!\d)/g, ""); // "$20.00" → "$20", as in the frames
      const el = (tag, cls, text) => {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text != null) n.textContent = text;
        return n;
      };
      const img = (src, w, h, cls) => {
        const i = el("img", cls);
        i.src = src; i.alt = ""; i.width = w; if (h) i.height = h;
        return i;
      };

      let phStepShown = 0; // the step the stepper last showed
      function phStepper() {
        const from = phStepShown;
        phStepShown = phStepNow;
        document.querySelectorAll(".ph-step").forEach((li) => {
          const n = Number(li.dataset.phStep);
          const reached = n <= phMax;
          li.classList.toggle("is-reached", reached);
          // done = "continue" has taken the buyer past it at least once. It
          // keeps its check (1559:2156) when the buyer comes back to it; only a
          // step not completed yet shows in progress (1804:5274).
          const done = n < phMax;
          // The check draws only as a step is completed: moving forward past
          // it. Going back shows earlier checks as they are, without drawing.
          const completing = done && !li.classList.contains("is-done") && from && phStepNow > from && n >= from && n < phStepNow;
          li.classList.toggle("is-done", done);
          if (completing) {
            li.classList.remove("is-drawing");
            void li.offsetWidth; // restart the draw if it was mid-way
            li.classList.add("is-drawing");
          } else if (!done) li.classList.remove("is-drawing");
          li.classList.toggle("is-current", n === phStepNow);
          // completed, but after the step the buyer went back to (Figma 1559:1947)
          li.classList.toggle("is-ahead", reached && n > phStepNow);
          const b = li.querySelector("button");
          b.disabled = n > phMax; // the current step and completed ones can be clicked (1559:1946)
          if (n === phStepNow) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
          if (hk.stepName) li.querySelector(".ph-step-name").textContent = stepName(n);
          b.setAttribute("aria-label", `${stepName(n)}${n === phStepNow ? " (current step)" : n <= phMax ? (n > phStepNow ? " (completed)" : " (completed, go back)") : ""}`);
        });
      }
      const PH_STEPS_NAMES = ["phone", "plan", "info", "pay"];
      const stepName = (n) => (hk.stepName ? hk.stepName(n) : PH_STEPS_NAMES[n - 1]);
      const nextLabel = (n) => (hk.nextLabel ? hk.nextLabel(n) : PH_NEXT[n - 1]);
      // the page changed what a step is (/slide: the answer): names and the button again
      const relabel = () => { phStepper(); $("[data-ph-next-label]").textContent = nextLabel(phStepNow); };

      // Stripe styles all its fields from one appearance. On phones the
      // address fields (step 3) take the Figma field look, but the payment
      // box (step 4) stays Stripe's own -- the same look as on desktop. Only
      // one of the two is ever on screen, so switch when entering/leaving pay.
      let phLook = "ph";
      function phStripeLook(n) {
        if (!onPhone || !checkout || typeof checkout.changeAppearance !== "function") return;
        const want = n === 4 ? "stripe" : "ph";
        if (want === phLook) return;
        phLook = want;
        Promise.resolve()
          // phones: 16px card fields, or iOS zooms in when one is tapped
          .then(() => checkout.changeAppearance(want === "stripe"
            ? (phMq.matches ? { ...appearance, rules: { ...appearance.rules, ".Input": { ...appearance.rules[".Input"], fontSize: "16px" } } } : appearance)
            : phAppearance))
          .catch((e) => console.warn("[checkout] couldn't switch Stripe's look", e));
      }

      // extra space under step 2, only while it scrolls its first plan to the top
      let phRoomPx = 0, phRoomDone = null;
      const phRoom = (px) => {
        if (phRoomDone) { window.removeEventListener("scrollend", phRoomDone); phRoomDone = null; }
        phRoomPx = px;
        $(".body").style.paddingBottom = px ? `${128 + px}px` : "";
      };
      // a plan is picked: glide back to where the page can stay without the
      // lent room (the same smooth scroll that brought it down), then take the
      // room back; dropping it at once made the browser snap the page up
      form.addEventListener("change", (e) => {
        if (e.target.name !== "plan" || !phRoomPx) return;
        const top = Math.max(0, document.documentElement.scrollHeight - phRoomPx - window.innerHeight);
        if (window.scrollY <= top || matchMedia("(prefers-reduced-motion: reduce)").matches) return phRoom(0);
        const done = () => { if (phRoomDone === done) phRoom(0); };
        phRoomDone = done;
        window.addEventListener("scrollend", done, { once: true });
        setTimeout(done, 1500); // no scrollend (older Safari), or the scroll was cut short
        window.scrollTo({ top, behavior: "smooth" });
      });

      // the summaries, from the session (or the page's stand-in before there is one)
      const redraw = () => { const s = session || (hk.placeholderSession && hk.placeholderSession()); if (s) phRender(s); };
      function phSetStep(n, { fromHistory = false, initial = false, replace = false } = {}) {
        const prev = phStepNow;
        phStepNow = n;
        phRoom(0);
        phMax = Math.max(phMax, n);
        phMode();
        if (n === 3) unlockShipping(); // the address form again, filled from the session
        phStripeLook(n);
        phStepper();
        $("[data-ph-next-label]").textContent = nextLabel(n);
        $("[data-ph-back]").hidden = n === 1;
        phPlacePromo();
        redraw();
        phSyncPay();
        if (hk.onStep) hk.onStep(n);
        if (replace) history.replaceState({ phStep: n, phPrev: (history.state && history.state.phPrev) || 0 }, "");
        else if (!fromHistory) history.pushState({ phStep: n, phPrev: prev }, "");
        if (initial) return;
        window.scrollTo(0, 0);
        // move focus to the step's heading, for screen readers and keyboards
        const h = [...document.querySelectorAll(".ph-h2")].find((x) => x.offsetParent);
        if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
      }
      history.replaceState({ ...(history.state || {}), phStep: 1 }, "");
      window.addEventListener("popstate", (e) => {
        const n = e.state && e.state.phStep;
        if (!n || n === phStepNow) return;
        if (busy || phChecking) { history.replaceState({ ...(e.state || {}), phStep: phStepNow }, ""); return; }
        if (n > phMax) return history.back(); // left over from before a reload
        if (n > phStepNow) phGo(n, { fromHistory: true }); // forward: the same checks as continue
        else phSetStep(n, { fromHistory: true });
      });

      // Checks before leaving a step (the same rules Pay applies at the end).
      async function phCheck(k) {
        if (k === 1) { await caseUpdate; return hk.checkPhone ? hk.checkPhone() : true; }
        if (k === 2) {
          if (hk.checkStep2) { const r = await hk.checkStep2(); if (r != null) return r; }
          if (form.querySelector("input[name=plan]:checked")) return true;
          $("[data-plan-msg]").textContent = "choose a plan to continue";
          const first = form.querySelector(".plans .plan");
          if (first) {
            const top = first.getBoundingClientRect().top + window.scrollY - phTopH() - 16;
            // a short step can't scroll that far: lend it the room until a plan is picked or the step changes
            const short = top - (document.documentElement.scrollHeight - window.innerHeight);
            if (short > 0) { phRoom(short); void document.documentElement.scrollHeight; } // reflow, so the scroll isn't clamped to the old height
            window.scrollTo({ top, behavior: "smooth" });
          }
          return false;
        }
        if (k === 3) {
          $("[data-contact-msg]").textContent = "";
          $("[data-ph-ship-msg]").textContent = "";
          const missing = [];
          let bad = null;
          bad = checkName(missing);
          const ev = email.value.trim();
          if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(ev)) { rowOf(email).setAttribute("aria-invalid", "true"); missing.push(ev ? "a valid email" : "ur email"); bad = bad || email; }
          if (missing.length) { $("[data-contact-msg]").textContent = `enter ${missing.join(" and ")}`; bad.focus(); return false; }
          const er = await actions.updateEmail(ev);
          if (er.type === "error") { rowOf(email).setAttribute("aria-invalid", "true"); $("[data-contact-msg]").textContent = er.error.message; return false; }
          // the address goes on the session now, so step 4 shows the tax
          let ship = await addressForPay();
          if (!ship.ok && hk.addressFailed) {
            const h = await hk.addressFailed(ship, $("[data-ph-ship-msg]"));
            if (h === "stop") return false; // the page has said why
            if (h === "retry") ship = await addressForPay();
          }
          if (!ship.ok) { $("[data-ph-ship-msg]").textContent = ship.message; return false; }
          if (ship.next) lockShipping(ship.next, ship.phone);
          return true;
        }
        return true;
      }
      let phChecking = false;
      // While Pay runs, codes and cases stay as they are: the total charged is
      // the one on screen.
      document.addEventListener("click", (e) => {
        if (!busy || !e.target.closest("[data-ph-promo], .ph-tag-hit, [data-plan-promo-remove], [data-promo-remove], [data-promo-apply], [data-promo-open], [data-ph-addon], [data-colour], input[name=replacing], [data-swap]")) return;
        e.preventDefault();
        e.stopImmediatePropagation();
      }, true);
      async function phGo(n, { fromHistory = false } = {}) {
        if (phChecking || busy) return;
        // the current step: back to its top (the step component is clickable there too)
        if (n === phStepNow) return window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        if (n < phStepNow) {
          // one step back to the entry before this one: the browser's own back
          const st = history.state || {};
          if (st.phStep === phStepNow && st.phPrev === n) return history.back();
          return phSetStep(n, { replace: true });
        }
        phChecking = true;
        phNext.disabled = true;
        phNext.classList.add("busy");
        try {
          if (hk.beforeGo && !(await hk.beforeGo(n))) return;
          for (let k = phStepNow; k < n; k++) {
            if (!(await phCheck(k))) {
              if (k !== phStepNow) phSetStep(k, { replace: fromHistory });
              else if (fromHistory) history.back(); // the browser moved forward; put it back on this step
              const m = [...document.querySelectorAll("[data-plan-msg],[data-contact-msg],[data-ph-ship-msg]")].find((x) => x.textContent && x.offsetParent);
              if (m && k !== 2) m.scrollIntoView({ block: "center", behavior: "smooth" }); // the plan step scrolls to its first plan itself
              return;
            }
          }
          phSetStep(n, { replace: fromHistory });
        } catch (err) {
          console.error("[checkout] step check failed:", err);
          const m = phStepNow === 3 ? $("[data-ph-ship-msg]") : $("[data-pay-msg]");
          if (m) { m.textContent = payReason(err); m.scrollIntoView({ block: "center", behavior: "smooth" }); }
        } finally {
          phChecking = false;
          phNext.classList.remove("busy");
          phSyncPay();
        }
      }
      // For Pay's own checks: show the step that holds a field it flags.
      const phGoToStepOf = (node) => {
        if (!phOn() || !node) return;
        const holder = node.closest("[data-ph-in]");
        const n = holder ? Number(holder.dataset.phIn.split(" ")[0]) : 0;
        if (n && n !== phStepNow) phSetStep(n);
      };
      phStepNow = 1;

      document.querySelectorAll("[data-ph-go]").forEach((b) => b.addEventListener("click", () => phGo(Number(b.dataset.phGo))));
      $("[data-ph-back]").addEventListener("click", () => phGo(phStepNow - 1));

      // While someone types, the bottom bar steps aside: it never rides on the
      // keyboard (iOS can float fixed bars above it). Text fields of ours, and
      // Stripe's address fields.
      // Focus alone isn't trusted: on iPhone, Stripe's address frame can stay
      // "focused" after a suggestion is picked or the user taps away, with no
      // keyboard, and the bar stayed hidden. So the bar goes only while the
      // keyboard is really on screen (the visible viewport is shorter than the
      // page's by a keyboard's height) and a text field -- ours, or inside a
      // Stripe frame -- holds focus. Every event just asks for a re-check a
      // moment later, which also smooths field-to-field hops.
      const isTextField = (t) => t && (t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && !/^(radio|checkbox|button|submit|hidden)$/.test(t.type)));
      const phKeyboardUp = () => {
        const vv = window.visualViewport;
        return !!vv && innerHeight - vv.height * vv.scale > 150; // scale: pinch-zoom isn't a keyboard
      };
      let phTypingTimer = 0;
      const phTypingNow = () => {
        const a = document.activeElement;
        return phOn() && phKeyboardUp() && (isTextField(a) || (a && a.tagName === "IFRAME"));
      };
      const phTypingCheck = () => {
        clearTimeout(phTypingTimer);
        phTypingTimer = setTimeout(() => document.body.toggleAttribute("data-ph-typing", phTypingNow()), 100);
      };
      document.addEventListener("focusin", phTypingCheck);
      document.addEventListener("focusout", phTypingCheck);
      if (window.visualViewport) visualViewport.addEventListener("resize", phTypingCheck); // keyboard in/out
      onShip("focus", phTypingCheck);
      onShip("blur", phTypingCheck);

      // Info step: the field arrows above the iPhone keyboard (and Tab where
      // the browser can't step into Stripe's frame) jump from email straight to
      // "why", skipping the address: a cross-origin frame isn't in their list.
      // A jump that skips the address, made without a tap or click, is sent into
      // the address instead (down from email, or up from "why"). Leaving the
      // address, Stripe's own Tab already goes on to "why".
      let phPointerAt = 0;
      document.addEventListener("pointerdown", () => { phPointerAt = Date.now(); }, true);
      const phShipReady = () => { const f = $("#shipping-element iframe"); return !!(f && f.offsetParent); };
      [email, form.elements.why].forEach((el) => {
        if (!el) return;
        el.addEventListener("focus", (e) => {
          if (!phOn() || phStepNow !== 3 || Date.now() - phPointerAt < 600 || !phShipReady()) return;
          const from = e.relatedTarget;
          const skippedDown = el === form.elements.why && from === email;
          const skippedUp = el === email && from === form.elements.why;
          if (skippedDown || skippedUp) shippingEl.focus();
        });
      });

      // Info step: Return (the keyboard's "next") goes down the fields in the
      // order they're on screen -- first and last name, email, Stripe's address, why, referral --
      // instead of submitting the form from the first field. From the last one it
      // continues to pay. (Stripe's address fields handle their own keys inside
      // its frame; .focus() puts the cursor in its first field.)
      const phFieldOrder = () => [firstName, lastName, email, $("#shipping-element"), form.elements.why, form.elements.referral]
        .filter((el) => el && el.offsetParent)
        .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
      [firstName, lastName, email, form.elements.why, form.elements.referral].forEach((el) => {
        if (!el) return;
        el.enterKeyHint = "next";
        el.addEventListener("keydown", (e) => {
          if (e.key !== "Enter" || e.isComposing || !phOn() || phStepNow !== 3) return;
          e.preventDefault();
          const order = phFieldOrder();
          const next = order[order.indexOf(el) + 1];
          if (!next) return phNext.click();
          if (next.id === "shipping-element") shippingEl.focus();
          else next.focus();
        });
      });
      // the last field on the phone's info step says "go" (it continues to pay)
      if (form.elements.referral) form.elements.referral.enterKeyHint = "go";
      phNext.addEventListener("click", () => {
        if (phStepNow < 4) return phGo(phStepNow + 1);
        $("[data-ph-ship-msg]").textContent = "";
        form.requestSubmit(); // Pay
      });
      function phSyncPay() {
        if (phStepNow === 4) {
          phNext.disabled = payBtn.disabled;
          phNext.classList.toggle("busy", payBtn.classList.contains("busy"));
        } else if (!phChecking) {
          phNext.disabled = !session && !hk.deferSession;
          phNext.classList.remove("busy");
        }
      }
      phPayHook = phSyncPay;

      // Phones' placeholders are the frames' (lowercase); wider screens keep theirs.
      const phPlaceholders = () => {
        firstName.placeholder = phOn() ? "first name" : "First name";
        lastName.placeholder = phOn() ? "last name" : "Last name";
        email.placeholder = phOn() ? "email" : "email@example.com";
      };
      phPlaceholders();
      phMq.addEventListener("change", () => { phPlaceholders(); redraw(); phPlacePromo(); });

      // ---- compare plans: an accordion on phones
      const phCompare = $("[data-ph-compare]");
      let phCompareClosing = null;
      const phCompareSet = (open) => {
        phCompare.setAttribute("aria-expanded", open ? "true" : "false");
        $("[data-ph-compare-body]").classList.toggle("open", open);
      };
      phCompare.addEventListener("click", () => {
        const open = phCompare.getAttribute("aria-expanded") !== "true";
        if (phCompareClosing) { window.removeEventListener("scrollend", phCompareClosing); phCompareClosing = null; }
        if (open) { phCompareSet(true); return phCompareToTop(); }
        // Closing near the bottom of the page: the table's height goes, and the
        // browser would snap the page up to the new bottom. Glide there first
        // (the same smooth scroll as the plan nudge), then fold the table.
        const body = $("[data-ph-compare-body]");
        const gone = body.getBoundingClientRect().height + (parseFloat(getComputedStyle(body).marginTop) || 0);
        const top = Math.max(0, document.documentElement.scrollHeight - gone - window.innerHeight);
        if (window.scrollY <= top + 1 || phCompareBehavior() === "auto") return phCompareSet(false);
        const done = () => { if (phCompareClosing !== done) return; phCompareClosing = null; phCompareSet(false); };
        phCompareClosing = done;
        window.addEventListener("scrollend", done, { once: true });
        setTimeout(done, 1500); // no scrollend (older Safari), or the scroll was cut short
        window.scrollTo({ top, behavior: "smooth" });
      });
      // Opening it brings the toggle up to just under the sticky logo bar, so
      // the table below it is in view. The page grows as the drawer opens, so
      // the first scroll can fall short at the bottom; it's finished once the
      // drawer is fully open.
      const phCompareTarget = () => {
        const navH = phTopH();
        return Math.max(0, phCompare.getBoundingClientRect().top + window.scrollY - navH - 16);
      };
      const phCompareBehavior = () => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");
      function phCompareToTop() {
        window.scrollTo({ top: phCompareTarget(), behavior: phCompareBehavior() });
      }
      $("[data-ph-compare-body]").addEventListener("transitionend", (e) => {
        if (e.propertyName !== "grid-template-rows" || phCompare.getAttribute("aria-expanded") !== "true") return;
        if (Math.abs(window.scrollY - phCompareTarget()) > 2) phCompareToTop();
      });

      // ---- promotion code (phones): fills in and presses the desktop field,
      // so codes go through exactly the same checks.
      const phPromo = $("[data-ph-promo]");
      const phPromoOpen = $("[data-ph-promo-open]");
      const phPromoField = $("[data-ph-promo-field]");
      const phPromoInput = $("[data-ph-promo-input]");
      const phPromoApply = $("[data-ph-promo-apply]");
      const phPromoMsg = $("[data-ph-promo-msg]");
      if (phPromo) {
      phPromoOpen.addEventListener("click", () => { phPromoOpen.hidden = true; phPromoField.hidden = false; phPromoInput.focus(); });
      phPromoInput.addEventListener("input", () => { phPromoApply.disabled = !phPromoInput.value.trim(); phPromoMsg.textContent = ""; });
      phPromoField.addEventListener("focusout", () => setTimeout(() => {
        if (!promoBusy && !phPromoField.contains(document.activeElement) && !phPromoInput.value.trim()) {
          phPromoField.hidden = true; phPromoOpen.hidden = false; phPromoMsg.textContent = "";
        }
      }, 150));
      async function phApply() {
        const code = phPromoInput.value.trim();
        if (!code || promoBusy) return;
        promoInput.value = code;
        phPromoApply.disabled = true;
        phPromoApply.classList.add("busy");
        phPromoInput.readOnly = true;
        await applyPromo();
        phPromoApply.classList.remove("busy");
        phPromoInput.readOnly = false;
        if ($("[data-promo-msg]").textContent) { phPromoApply.disabled = false; phPromoInput.focus(); }
        else { phPromoInput.value = ""; phPromoField.hidden = true; phPromoOpen.hidden = false; }
        if (session) phRender(session);
      }
      phPromoApply.addEventListener("click", phApply);
      phPromoInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); phApply(); } });
      // messages from the shared code paths show up on phones too
      const mirror = (from, to) => new MutationObserver(() => { $(to).textContent = $(from).textContent; }).observe($(from), { childList: true, characterData: true, subtree: true });
      // order-code and plan-code messages share the phone line, latest first
      const phPromoLine = () => { $("[data-ph-promo-msg]").textContent = $("[data-plan-promo-msg]")?.textContent || $("[data-promo-msg]").textContent; };
      [$("[data-promo-msg]"), $("[data-plan-promo-msg]")].filter(Boolean).forEach((m) => new MutationObserver(() => {
        phPromoLine();
        // keep it in sight: the keyboard or the bottom bar can be over it
        const line = $("[data-ph-promo-msg]");
        if (line.textContent && line.offsetParent) line.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }).observe(m, { childList: true, characterData: true, subtree: true }));
      if ($("[data-case-msg]")) mirror("[data-case-msg]", "[data-ph-case-msg]");
      }
      // phones, step 1: under the order card; step 4: inside it, above the
      // total. Wider screens: in the order summary, on every step.
      function phPlacePromo() {
        const slot = !phMq.matches ? $("[data-ph-promo-slot-sum]") : phStepNow === 4 ? $("[data-ph-promo-slot4]") : $('[data-ph-promo-slot="1"]');
        if (slot && phPromo && phPromo.parentNode !== slot) slot.append(phPromo);
      }

      // ---- cases (phones): colour swatches, add, + / −
      const phAddon = $("[data-ph-addon]");
      const phColour = () => { const b = document.querySelector('[data-ph-swatch][aria-checked="true"]'); return b && b.dataset.phSwatch; };
      document.querySelectorAll("[data-ph-swatch]").forEach((b) => b.addEventListener("click", () => {
        document.querySelectorAll("[data-ph-swatch]").forEach((x) => x.setAttribute("aria-checked", x === b ? "true" : "false"));
        const sold = !!b.dataset.soldOut;
        $("[data-ph-swatch-caption]").textContent = b.dataset.label + (sold ? " - currently out of stock" : "");
        $("[data-ph-addon-img]").src = b.dataset.img;
        if (session) phRender(session);
      }));
      // arrow keys move between swatches (a radio group)
      document.querySelector(".ph-swatches")?.addEventListener("keydown", (e) => {
        const list = [...document.querySelectorAll("[data-ph-swatch]")];
        const i = list.indexOf(document.activeElement);
        if (i < 0 || !["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"].includes(e.key)) return;
        e.preventDefault();
        const next = list[(i + (e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : list.length - 1)) % list.length];
        next.focus(); next.click();
      });
      $("[data-ph-add-case]")?.addEventListener("click", () => {
        const c = phColour();
        if (c) setCaseQty(c, (cartQty.get(c) || 0) + 1);
      });
      const shownQty = new Map(); // what each stepper showed last, for the roll

      // ---- drawing the summaries ------------------------------------------
      const priceOf = (li) => {
        const box = el("span", "ph-price");
        const sub = minor(li.subtotal), tot = minor(li.total);
        // the struck price: the page's own (hk.phoneWas, 2014:6653: a refurbished
        // phone next to the new one's price) when higher, else the pre-code price
        const w = !isCaseName(li.name) && hk.phoneWas ? hk.phoneWas(li) : null;
        const wasText = w && sub != null && w.amount > sub ? w.text : sub != null && tot != null && tot < sub ? tidy(money(li.subtotal)) : null;
        if (wasText && tot != null) {
          const now = tot === 0 ? "free" : tidy(money(li.total));
          box.append(now, el("s", null, wasText));
          box.setAttribute("aria-label", `${now}, was ${wasText}`);
        } else box.append(tidy(money(li.subtotal) || money(li.total)));
        return box;
      };
      // Shipping (1701:5585): a code that takes shipping off shows "free" and
      // the regular price struck through, as the phone line does. The regular
      // price is the one this session showed before the code, never a guess;
      // a gift card's $1 processing fee is still charged, so it keeps its row.
      let phShipRegular = null; // { amt, text }: the last regular shipping rate seen
      // "shipping", with when it ships on a line under it, as the plan row's
      // "starting 8 days after shipping": the Dumbphone 2's, or the page's own
      const SHIP_NOTE = "expect in 5-7 business days";
      function shipLabel() {
        const note = hk.shipNote ? hk.shipNote() : SHIP_NOTE;
        if (!note) return "shipping";
        const box = el("span", "ph-ship-label");
        box.append(el("span", null, "shipping"), el("span", "ph-weak", note));
        return box;
      }
      function phShipRows(s, t, opt, isFee) {
        const amt = minor(t.shippingRate);
        const now = tidy(money(t.shippingRate));
        const coded = (s.discountAmounts || []).some((d) => d.promotionCode);
        // the regular rate is whatever shipping costs with no order code on
        if (!coded && !isFee && amt != null && amt > 0) phShipRegular = { amt, text: now };
        const struck = (label) => {
          const box = el("span", "ph-price");
          box.append(label, el("s", null, phShipRegular.text));
          box.setAttribute("aria-label", `${label}, was ${phShipRegular.text}`);
          return box;
        };
        if (isFee) return [
          row(shipLabel(), phShipRegular ? struck("free") : "free", "ph-indent"),
          row((opt.displayName || "processing fee").toLowerCase(), now, "ph-indent"),
        ];
        if (coded && amt != null && phShipRegular && amt < phShipRegular.amt) return [row(shipLabel(), struck(amt === 0 ? "free" : now), "ph-indent")];
        // free shipping reads "free" (Figma 1768:5990), not "$0"
        return [row(shipLabel(), amt === 0 ? "free" : now || "–", "ph-indent")];
      }
      const row = (label, value, cls) => {
        const r = el("div", "ph-row" + (cls ? " " + cls : ""));
        const a = typeof label === "string" ? el("span", null, label) : label; // a label may be a node (shipLabel)
        r.append(a, typeof value === "string" ? el("span", "ph-nowrap", value) : value); // a price stays on one line
        return r;
      };
      // Applied codes: one tag per code, with ✕ (the desktop remove buttons do the work)
      // opts.skipPlanOnly: leave out a code that's only about the plan (the pay
      // step shows that one in the plan card, 1790:10371)
      // The promo code tag (component 1794:10665), the same everywhere: 17px
      // tag icon, the code in body Regular 17px, 17px close icon. It sits in a
      // button that is the tap target; only that button's padding changes with
      // the place (none on the phone card, room around it in the plan card).
      function phCodeTag(code, onRemove, hitCls) {
        const hit = el("button", "ph-tag-hit" + (hitCls ? " " + hitCls : ""));
        hit.type = "button";
        hit.setAttribute("aria-label", `remove promotion code ${code}`);
        hit.addEventListener("click", onRemove);
        const t = el("span", "ph-tag");
        const lead = el("span", "ph-tag-lead");
        const icon = el("span", "ph-tag-icon");
        icon.append(img(phIcon.tag, 17, 17));
        lead.append(icon, el("span", "ph-tag-code", code));
        const x = el("span", "ph-tag-x");
        x.append(img(phIcon.close, 17, 17));
        t.append(lead, x);
        hit.append(t);
        return hit;
      }
      function phTags(s, notes = true, opts = {}) {
        const order = (s.discountAmounts || []).find((d) => d.promotionCode && !(phDemo && d.promotionCode === "freedemo"));
        const tags = [];
        const tag = (code, onRemove, note) => {
          const wrap = el("div");
          wrap.append(phCodeTag(code, onRemove)); // the whole tag is the tap target
          if (note && notes) wrap.append(el("span", "ph-tag-note", note));
          return wrap;
        };
        if (order) tags.push(tag(order.promotionCode, () => $("[data-promo-remove]").click(),
          planPromo && sameCode(planPromo.code, order.promotionCode) ? `${tidy(money(order.amount))} off ur order · ${planPromo.label}` : `${tidy(money(order.amount))} off ur order`));
        if (planPromo && !opts.skipPlanOnly && !(order && sameCode(planPromo.code, order.promotionCode))) tags.push(tag(planPromo.code, () => $("[data-plan-promo-remove]").click(), planPromo.label));
        if (phDemo && !order) tags.push(tag("freedemo", () => { phDemo = false; if (session) phRender(session); }));
        if (!tags.length) return null;
        const box = el("div", "ph-tags ph-indent");
        box.append(...tags);
        return box;
      }
      const isCaseName = (n) => /\bcases?\b/i.test(n || "");
      const colourOf = (n) => (/yellow/i.test(n) ? "yellow" : /pink/i.test(n) ? "pink" : /black/i.test(n) ? "black" : null);
      const colourLabel = (c) => (c === "yellow" ? "eggshell yellow" : c);

      // dev only: the session as a code making the phone and shipping free would leave it
      function phDemoView(s) {
        const as = (v, n) => ({ ...(v || {}), amount: String((v && v.amount) || "$0").replace(/[\d.,]+/, (n / 100).toFixed(2)), minorUnitsAmount: n });
        const zero = (v) => as(v, 0);
        const isPhone = (li) => !isCaseName(li.name);
        const t = s.total || {};
        phShipRows(s, t, s.shipping && s.shipping.shippingOption, false); // remember the regular rate
        // the total has to add up to what's shown: take the phone and shipping
        // out, and scale the tax to what's left (Stripe would re-tax it)
        const phoneNow = (s.lineItems || []).filter(isPhone).reduce((n, li) => n + (minor(li.total) || 0), 0);
        const tax = minor(t.taxExclusive) || 0;
        const before = Math.max(0, (minor(t.total) || 0) - tax);
        const after = Math.max(0, before - phoneNow - (minor(t.shippingRate) || 0));
        const taxAfter = before ? Math.round((tax * after) / before) : 0;
        return {
          ...s,
          lineItems: (s.lineItems || []).map((li) => (isPhone(li) ? { ...li, total: zero(li.total) } : li)),
          total: { ...t, shippingRate: zero(t.shippingRate), taxExclusive: t.taxExclusive ? as(t.taxExclusive, taxAfter) : t.taxExclusive, total: as(t.total, after + taxAfter) },
          discountAmounts: [...(s.discountAmounts || []), { promotionCode: "freedemo", amount: (s.lineItems || []).find(isPhone)?.subtotal }],
        };
      }
      // Order summary (tablets and desktops): picking a plan grows its row out
      // from under "dumbphone 2", and the "next monthly charge" box with it;
      // clearing it folds them away. Height (and the flex gap above, as a
      // negative margin), a short slide and a fade, so the rows below, the
      // total and the buttons move down or up with it instead of jumping.
      // The summary is rebuilt on every render: a render mid-way (taxes
      // arriving, say) carries the animation on from where it was.
      let phSumState = null; // { had, plan, next, dir, start }
      const PH_SUM_MS = 360;
      function phSumGrow(box, was, has) {
        const rows = [...box.querySelectorAll("[data-ph-sum-grow]")];
        const now = performance.now();
        let dir = null, start = now;
        if (was && was.dir && now - was.start < PH_SUM_MS && (was.dir === "in") === has) { dir = was.dir; start = was.start; }
        else if (was && was.had !== has) dir = has ? "in" : "out";
        // while folding away, the outgoing rows stay known so a render mid-way can put them back
        const keep = !has && dir === "out";
        phSumState = { had: has, plan: has || keep ? box.querySelector('[data-ph-sum-grow="plan"]') : null, next: has || keep ? box.querySelector('[data-ph-sum-grow="next"]') : null, dir, start };
        if (!dir) return;
        if (matchMedia("(prefers-reduced-motion: reduce)").matches || !box.offsetParent) {
          if (dir === "out") rows.forEach((r) => r.remove());
          phSumState.dir = null;
          return;
        }
        const gap = parseFloat(getComputedStyle(box).rowGap) || 0;
        rows.forEach((r) => {
          r.getAnimations().forEach((x) => x.cancel()); // measure the row at rest, not mid-way
          const h = r.getBoundingClientRect().height;
          const cs = getComputedStyle(r);
          // padding goes to 0 too (the next-charge box has 16 + 16), or the box can't shut
          const shut = { height: "0px", paddingTop: "0px", paddingBottom: "0px", marginTop: `${-gap}px`, opacity: 0, transform: "translateY(-12px)", clipPath: "inset(-8px 0 0 0)" };
          const open = { height: `${h}px`, paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom, marginTop: "0px", opacity: 1, transform: "translateY(0)", clipPath: "inset(-8px 0 0 0)" };
          const a = r.animate(dir === "in" ? [shut, { opacity: 0, offset: 0.25 }, open] : [open, { opacity: 0, offset: 0.75 }, shut],
            { duration: PH_SUM_MS, easing: "cubic-bezier(.4,0,.2,1)", fill: dir === "out" ? "forwards" : "none" });
          a.currentTime = now - start;
          if (dir === "out") a.finished.then(() => { if (!phSumState || !phSumState.had) r.remove(); }, () => {});
        });
      }

      function phRender(s) {
        if (!phOn()) return;
        if (DEMO_FREE && phDemo) s = phDemoView(s);
        if (DEMO_FREE && hk.demoView) s = hk.demoView(s); // dev only: the page's stand-in session (/checkout?demo=refurbished)
        const t = s.total || {};
        const items = s.lineItems || [];
        const opt = s.shipping && s.shipping.shippingOption;
        const isFee = !!(opt && /processing fee/i.test(opt.displayName || ""));
        const taxText = money(t.taxExclusive);
        const haveTax = taxShown(s, t);
        const tags = (notes, opts) => phTags(s, notes, opts);
        const anyCode = !!((s.discountAmounts || []).find((d) => d.promotionCode) || planPromo);
        if (phPromo) phPromo.hidden = anyCode || !!(hk.codeLoading && hk.codeLoading()); // the "add promotion code" button goes once a code is on, or while the page is putting one on

        // Step 1: phone card (pink), then a yellow card per case colour.
        // Wider screens: just the phone and the cases ("ur phone", 1866:4929);
        // shipping, taxes and codes are in the order summary beside it.
        const wide = !phMq.matches;
        const cards = [];
        const phoneLi = items.find((li) => !isCaseName(li.name));
        const pc = el("div", "ph-card");
        if (phoneLi) {
          const it = el("div", "ph-item");
          const txt = el("div", "ph-item-text");
          const head = el("div", "ph-row");
          head.append(el("span", "ph-strong", hk.phoneName ? hk.phoneName(phoneLi) : partnerName(phoneLi.name).toLowerCase()), priceOf(phoneLi));
          txt.append(head, ...(hk.phoneLines ? hk.phoneLines(phoneLi) : [el("p", "ph-weak", "dumbOS + SIM card")]));
          it.append(hk.phoneImage ? hk.phoneImage(wide ? "large" : "small") : wide ? img(phImg.phoneLg, 104, 130) : img(phImg.phone, 64, 80), txt);
          pc.append(it);
        }
        if (!wide) pc.append(...phShipRows(s, t, opt, isFee));
        // A code that makes the phone and shipping free (1701:5585): a "tax" row
        // ("-" until there's an address), then the tag. Any other code: just the
        // tag, and taxes stay the usual line at the end of the last card.
        const tg = tags(false);
        const phoneFree = !!phoneLi && minor(phoneLi.total) === 0 && (minor(phoneLi.subtotal) || 0) > 0;
        const shipFree = isFee || minor(t.shippingRate) === 0;
        const freeOrder = !!tg && phoneFree && shipFree;
        if (freeOrder && !wide) pc.append(row("tax", haveTax ? tidy(taxText) : "-", "ph-indent"));
        cards.push(pc); // the tag goes on last, after the taxes line (below)
        items.filter((li) => isCaseName(li.name)).forEach((li) => {
          const c = colourOf(li.name);
          const q = cartQty.get(c) || li.quantity || 1;
          const cc = el("div", "ph-card is-case");
          const it = el("div", "ph-item");
          const pic = img(PH_CASE_IMAGES[c] || "", 64, 56);
          pic.style.borderRadius = "4px";
          const head = el("div", "ph-row");
          head.append(el("span", "ph-strong", "dumbphone 2 case"), priceOf(li));
          const txt = el("div", "ph-item-text");
          txt.append(head);
          if (c && c !== "yellow") txt.append(el("p", "ph-weak", colourLabel(c)));
          it.append(pic, txt);
          // quantity: + n − (minus at 1 takes the case off)
          const qr = el("div", "ph-qty ph-indent");
          const st = el("div", "ph-stepper");
          const btn = (icon, label, fn) => {
            const b = el("button");
            b.type = "button";
            b.setAttribute("aria-label", label);
            const f = el("span");
            f.append(img(icon, 24, 24));
            b.append(f);
            b.disabled = caseBusy;
            b.addEventListener("click", fn);
            return b;
          };
          const num = el("span", "ph-num");
          num.setAttribute("aria-live", "polite");
          num.setAttribute("aria-label", `quantity ${q}`);
          const before = shownQty.get(c);
          if (before != null && before !== q) {
            num.classList.add(q > before ? "up" : "down");
            num.append(el("span", "old", String(before)), el("span", "new", String(q)));
          } else num.append(el("span", null, String(q)));
          shownQty.set(c, q);
          st.append(
            btn(phIcon.plus24, `add one more ${colourLabel(c)} case`, () => setCaseQty(c, q + 1)),
            num,
            btn(phIcon.minus24, q > 1 ? `one less ${colourLabel(c)} case` : `remove the ${colourLabel(c)} case`, () => setCaseQty(c, q - 1)),
          );
          qr.append(el("span", null, "quantity"), st);
          cc.append(it, qr);
          cards.push(cc);
        });
        // otherwise taxes close the last card, whichever it is (1701:5438: under the case's quantity)
        if (!freeOrder && !wide) cards[cards.length - 1].append(haveTax ? row(taxesLabel(s), tidy(taxText), "ph-indent") : el("p", "ph-indent", "taxes will be calculated based on ur address"));
        if (tg && !wide) pc.append(tg); // the code is always the last thing on the phone card
        $("[data-ph-order1]").replaceChildren(...cards);

        // "add to ur order": add case off while updating or sold out
        if (phAddon) {
          const b = $("[data-ph-add-case]");
          const sw = document.querySelector('[data-ph-swatch][aria-checked="true"]');
          b.disabled = caseBusy || !!(sw && sw.dataset.soldOut);
        }

        // Step 4: what's due today; place order shows this very figure ("place order · $10.60", 1789:10242)
        const dueToday = tidy(money(t.total));
        $("[data-ph-next-amount]").textContent = dueToday;
        $("[data-ph-next-price]").hidden = !dueToday;

        // The order summary. Tablets and desktops: beside every step. Phones: the
        // pay step's "ur order" card (1956:9643), the same rows.
        // (1953:8952 phone · 1953:8836 info · 1953:8995 pay): items, the plan
        // under the phone once one is chosen, taxes, shipping, codes, the
        // total, then the next monthly charge.
        const chosenS = planInput();
        const ps = chosenS && PLANS.find((x) => x.tier === chosenS.value);
        const giftS = !!(ps && planPromo && planPromo.tiers.includes(ps.tier));
        const nS = giftS ? phFreeMonths(planPromo.label) : null;
        const buildSum = (slotKey) => {
        const sum = [];
        items.forEach((li) => {
          const it = el("div", "ph-item");
          const th = el("span", "ph-thumb");
          const c = isCaseName(li.name) ? colourOf(li.name) : null;
          th.append(c ? img(PH_CASE_IMAGES[c] || "", 36, 32) : hk.phoneImage ? hk.phoneImage("thumb") : img(phImg.phone, 36, 45));
          const name = c ? `case · ${colourLabel(c)}${li.quantity > 1 ? ` × ${li.quantity}` : ""}` : hk.phoneName ? hk.phoneName(li) : partnerName(li.name).toLowerCase();
          const r = el("div", "ph-row");
          r.style.flex = "1 0 0";
          r.append(el("span", null, name), priceOf(li));
          it.append(th, r);
          sum.push(it);
          if (!ps || c) return;
          // the plan hangs off the phone (1953:8849): nothing to pay for it today
          const pr = el("div", "ph-sum-plan");
          const pb = el("div", "ph-sum-plan-body");
          const ptx = el("div", "ph-sum-plan-text");
          const freeFor = giftS && nS ? `free for ${nS === 1 ? "1 month" : `${nS} months`}, then ` : "";
          ptx.append(el("span", null, `${ps.tier} plan`), el("span", "ph-weak", `${freeFor}${ps.price} + tax, starting 8 days after shipping`));
          const pcost = el("div", "ph-sum-plan-cost");
          pcost.append(el("span", null, "$0"), el("span", "ph-weak", "today"));
          pb.append(ptx, pcost);
          pr.append(el("span", "ph-sum-elbow"), pb);
          pr.dataset.phSumGrow = "plan";
          sum.push(pr);
        });
        sum.push(haveTax ? row(taxesLabel(s), tidy(taxText), "ph-indent") : row("taxes will be calculated based on ur address", "-", "ph-indent"));
        sum.push(...phShipRows(s, t, opt, isFee));
        const tgS = tags(true);
        if (tgS) sum.push(tgS);
        const slotS = el("div");
        slotS.dataset[slotKey] = "";
        sum.push(slotS);
        sum.push(el("div", "ph-divider"));
        const totS = el("div", "ph-total ph-indent");
        const trS = el("div", "ph-row");
        trS.append(el("span", null, phStepNow === 4 ? "total due today" : "subtotal"), el("span", "ph-big", dueToday));
        totS.append(trS);
        sum.push(totS);
        if (ps) {
          const ptS = planTaxFor(ps.tier, s);
          const perMoS = ptS.state === "ok" ? `${cents(ptS.total)}/mo` : `${ps.price}\u00a0+\u00a0tax`;
          const nx = el("div", "ph-sum-next");
          const nr = el("div", "ph-row");
          // the label keeps one line; "$25.99/mo + tax" may break before "+ tax"
          nr.append(el("span", "ph-strong ph-nowrap", "next monthly charge"), el("span", "ph-sum-next-val", giftS && nS ? "free" : perMoS.replace(/\u00a0\+\u00a0/, " +\u00a0")));
          // free months end ("…, then $x/mo"); a money-off code just says what it takes off
          nx.append(nr, el("p", "ph-weak", (giftS ? (nS ? `${planPromo.label}, then ${perMoS}. ` : `${planPromo.label}. `) : "")
            + "ur first plan payment is due 8 days after ur phone ships - even if u haven’t activated it. u’ll be billed monthly after that, for 4 months minimum."));
          nx.dataset.phSumGrow = "next";
          sum.push(nx);
        } else if (hk.summaryNoPlan) {
          const x = hk.summaryNoPlan(); // /slide's "Yes": no plan, no monthly charge
          if (x) sum.push(x);
        }
        return sum;
        };
        $("[data-ph-sum4]").replaceChildren(...buildSum("phPromoSlot4"));
        const sum = buildSum("phPromoSlotSum");
        const sumBox = $("[data-ph-sum]");
        const sumWas = phSumState;
        // a plan picked or cleared: put the outgoing rows back for their exit
        if (sumWas && !ps && (sumWas.had || (sumWas.dir === "out" && performance.now() - sumWas.start < PH_SUM_MS))) {
          const phoneRow = sum.find((n) => n.classList.contains("ph-item"));
          if (sumWas.plan && phoneRow) sum.splice(sum.indexOf(phoneRow) + 1, 0, sumWas.plan);
          if (sumWas.next) sum.push(sumWas.next);
        }
        sumBox.replaceChildren(...sum);
        phSumGrow(sumBox, sumWas, !!ps);

        // Step 2: a plan code puts its badge on the plans it covers
        document.querySelectorAll("[data-ph-plan]").forEach((card) => {
          const covered = !!(planPromo && planPromo.tiers.includes(card.dataset.phPlan));
          card.classList.toggle("is-gift", covered);
          const badge = card.querySelector("[data-ph-badge]");
          badge.hidden = !covered;
          badge.textContent = covered ? phPromoCopy(planPromo).badge : "";
          card.querySelector("[data-ph-then]").hidden = !covered;
        });
        $("[data-ph-plan-sub]").textContent = (planPromo && phPromoCopy(planPromo).sub)
          || "billed monthly, starting 8 days after the phone is shipped. 4-month minimum.";

        phPlacePromo();
        phSyncPay();
      }
      phHook = phRender;

      // ---- Plan tax (phones, step 4): the plan's monthly tax at the entered
      // address, from offline-payments, which asks Stripe Tax -- the same
      // engine that taxes the plan's invoices. Contract (cents, USD):
      //   POST /checkout/session/plan-tax { session_id, plan }
      //   → { amount_subtotal, amount_tax, amount_total, currency }
      // See redesign_2026/plan-tax-endpoint.md. Until the route exists (or if
      // it fails) the card has no taxes line and the total reads "$x/mo + tax".
      const cents = (c) => `$${(c / 100).toFixed(2)}`;
      // "taxes (Massachusetts)" (1557:1539): the state the tax is for, from
      // the shipping address on the session. Just "taxes" until there's one.
      function stateName(code) {
        const US_STATES = { AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", PR: "Puerto Rico", GU: "Guam", VI: "U.S. Virgin Islands", AS: "American Samoa", MP: "Northern Mariana Islands", AA: "Armed Forces Americas", AE: "Armed Forces Europe", AP: "Armed Forces Pacific" };
        code = String(code || "").trim().toUpperCase();
        return code ? US_STATES[code] || code : "";
      }
      function taxesLabel(s) {
        const a = (s && s.shippingAddress && (s.shippingAddress.address || s.shippingAddress)) || formAddress();
        const name = a && stateName(a.state);
        return name ? `taxes (${name})` : "taxes";
      }
      // The address typed so far (the session gets it only once the name is in too).
      function formAddress() {
        const v = shipNow && shipNow.value;
        return (v && v.address) || null;
      }
      // Is there a tax to show? Once the address is on the session, yes. Before
      // that, Stripe already prices the tax from the address form while the name
      // is still empty: then the subtotal has the tax in it, and the taxes row
      // shows it too, instead of "taxes will be calculated based on ur address".
      function taxShown(s, t) {
        if (!money(t.taxExclusive)) return false;
        return !!s.shippingAddress || (minor(t.taxExclusive) || 0) > 0;
      }
      const planTax = new Map(); // "plan|address" → { state, tax, total }
      function planTaxFor(plan, s) {
        if (!s || !s.shippingAddress || !sessionId || !PATHS.planTax) return { state: "none" };
        const key = plan + "|" + JSON.stringify(s.shippingAddress.address || s.shippingAddress);
        const hit = planTax.get(key);
        if (hit) return hit;
        const entry = { state: "loading" };
        planTax.set(key, entry);
        api(PATHS.planTax, { method: "POST", body: JSON.stringify({ session_id: sessionId, plan }) })
          .then((r) => {
            const ok = r && Number.isFinite(r.amount_tax) && Number.isFinite(r.amount_total) && (!r.currency || r.currency.toLowerCase() === "usd");
            Object.assign(entry, ok ? { state: "ok", tax: r.amount_tax, total: r.amount_total } : { state: "none" });
          })
          .catch(() => { entry.state = "none"; })
          .finally(() => { if (session) phRender(session); });
        return entry;
      }
      const phRenderPlan = () => redraw();
      form.addEventListener("change", (e) => { if (e.target.name === "plan") phRenderPlan(); });
      // plan codes change outside render(): redraw after renderPlanPromo runs
      if ($("[data-plan-promo]")) new MutationObserver(phRenderPlan).observe($("[data-plan-promo]"), { attributes: true, attributeFilter: ["hidden"], childList: true, subtree: true, characterData: true });

      // /slide: forget the session and its Stripe forms (a new one is made when the buyer continues)
      function dropSession() {
        for (const x of [shippingEl, paymentEl]) { try { if (x) x.destroy(); } catch {} }
        $("#shipping-element").replaceChildren();
        $("#payment-element").replaceChildren();
        checkout = actions = shippingEl = paymentEl = null;
        session = null; sessionId = null;
        // a plan code was saved on that session: the page puts it on the next one (F.planCode)
        try { planPromo = null; renderPlanPromo(); } catch {} // (not set up yet: nothing to forget)
        clearTimeout(addressTimer);
        sentAddress = ""; shipNow = null; shipLocked = null; sentEmail = ""; shipRebuilt = false; shipReady = Promise.resolve();
        $("[data-ship-summary]").hidden = true;
        $("#shipping-element").hidden = false;
        stripeQueue = Promise.resolve();
        phLook = "ph";
        setPayState();
        redraw();
      }

      phSetStep(1, { fromHistory: true, initial: true });
      if (actions) phRender(actions.getSession());
      if (hk.ready) hk.ready();

      // ---- Pay
      // A Pay error is never left off screen: it's brought up to just above the
      // bottom bar (phones) / the bottom of the window, so the card fields above
      // it stay in view too.
      // Pay failed without a message meant for people (Stripe's card errors
      // already have one). Name the cause when we can tell what it was:
      // offline-payments' error codes (http status + "error"), no connection,
      // or Stripe.js refusing because the card form isn't ready yet.
      const NOT_CHARGED = "ur card hasn't been charged.";
      function payReason(err) {
        if (hk.payReason) { const t = hk.payReason(err); if (t) return t; }
        const m = String((err && err.message) || "");
        const st = err && err.status;
        if (st === 429 || /too_many_requests/.test(m)) return `too many tries in a row. wait a few minutes, then place ur order again. ${NOT_CHARGED}`;
        if (st === 409 || /session_not_open|session_not_found|expired|no longer (active|open)/i.test(m)) return `this checkout expired. refresh the page to start again. ${NOT_CHARGED}`;
        if (err instanceof TypeError || /failed to fetch|load failed|networkerror|network request failed/i.test(m)) return `couldn't connect. check ur internet, then try again. ${NOT_CHARGED}`;
        if (/mounted|ready event|not ready/i.test(m)) return `the card form is still loading. wait a second, then try again. ${NOT_CHARGED}`;
        if (/invalid_plan/.test(m)) return `choose a plan, then try again. ${NOT_CHARGED}`;
        if ((st && st >= 500) || /stripe_error|checkout_not_configured|http_5\d\d/.test(m)) return `our payment system didn't answer. try again in a minute. ${NOT_CHARGED}`;
        return `something went wrong, ${NOT_CHARGED} try again.`;
      }
      function showPayMsg(text) {
        const m = $("[data-pay-msg]");
        m.textContent = text;
        const bring = (smooth) => {
          if (!m.offsetParent || !m.textContent) return; // not on this step (phones: a field on another step was flagged)
          const bar = phMq.matches ? $(".ph-bar") : null; // fixed only on phones
          const barH = (bar && bar.offsetHeight) || 0;
          m.style.scrollMarginBottom = `${barH + 16}px`;
          const r = m.getBoundingClientRect();
          if (r.top < 0 || r.bottom > window.innerHeight - barH - 16) m.scrollIntoView({ block: "end", behavior: smooth ? "smooth" : "auto" });
        };
        requestAnimationFrame(() => bring(true));
        // Stripe's payment box grows after a card error (red fields, extra
        // rows), which would push the message back under the bar: keep it in
        // view while the box settles
        const box = $("#payment-element");
        if (!box || typeof ResizeObserver === "undefined") return;
        if (showPayMsg.stop) showPayMsg.stop();
        const ro = new ResizeObserver(() => bring(false));
        ro.observe(box);
        // until the buyer moves the page themselves (or 8s): never fight them
        const userMoves = ["touchstart", "wheel", "keydown", "pointerdown"];
        const stop = () => {
          ro.disconnect();
          clearTimeout(t);
          userMoves.forEach((ev) => window.removeEventListener(ev, stop, true));
          showPayMsg.stop = null;
        };
        const t = setTimeout(stop, 8000);
        userMoves.forEach((ev) => window.addEventListener(ev, stop, { capture: true, passive: true }));
        showPayMsg.stop = stop;
      }
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (busy) return;
        $("[data-pay-msg]").textContent = "";
        $("[data-contact-msg]").textContent = "";

        const plan = planInput();
        let bad = null;
        const missing = [];
        bad = checkName(missing);
        if (!email.value.trim()) { rowOf(email).setAttribute("aria-invalid", "true"); missing.push("ur email"); bad = bad || email; }
        if (missing.length) $("[data-contact-msg]").textContent = `enter ${missing.join(" and ")}`;
        if (!plan && !planOff()) { $("[data-plan-msg]").textContent = "choose a plan"; bad = bad || form.querySelector("input[name=plan]"); }
        if (hk.payCheck) bad = hk.payCheck(bad);
        if (bad && phGoToStepOf) phGoToStepOf(bad);
        if (bad) { bad.focus(); bad.scrollIntoView({ block: "center", behavior: "smooth" }); return; }

        // dev only: the demo codes change what the page shows, not what Stripe
        // charges. With Stripe's test key that's fine -- the whole point is a
        // fake purchase -- but against a live key they could charge real money
        // differently from what the page says, so there they're refused.
        const demoOn = DEMO_FREE && (phDemo || (planPromo && planPromo.demo));
        if (demoOn && !PUBLISHABLE_KEY.startsWith("pk_test_")) { showPayMsg("demo codes only work with Stripe's test key."); return; }

        busy = true;
        setPayState();
        try {
          await caseUpdate;
          if (hk.beforePay) await hk.beforePay();
          let ship = await addressForPay();
          if (!ship.ok && hk.addressFailed) {
            const h = await hk.addressFailed(ship, $("[data-pay-msg]"));
            if (h === "retry") ship = await addressForPay();
          }
          if (!ship.ok) {
            if (phGoToStepOf) { phGoToStepOf($("#shipping-element")); $("[data-ph-ship-msg]").textContent = ship.message; }
            $("#shipping-element").scrollIntoView({ block: "center", behavior: "smooth" });
            throw Object.assign(new Error(ship.message), { shown: true, scrolled: true });
          }
          await stripeQueue;
          const er = await actions.updateEmail(email.value.trim());
          if (er.type === "error") throw Object.assign(new Error(er.error.message), { shown: true });

          let details = null;
          const body = {
            session_id: sessionId,
            plan: plan ? plan.value : undefined, // none: /slide's "Yes"
            buyer_name: buyerName(),
            why: form.elements.why.value,
            referral: form.elements.referral.value,
            // The note above Pay (the mockup) is the billing confirmation.
            confirmed_billing: true,
            newsletter: form.elements.newsletter.checked,
          };
          if (hk.detailsBody) hk.detailsBody(body);
          let detailsErr = null;
          let ur;
          try {
            ur = await actions.runServerUpdate(() =>
              api(PATHS.details, {
                method: "POST",
                body: JSON.stringify(body),
              }).then((b) => { details = b; }, (err) => { detailsErr = err; throw err; }),
            );
          } catch (err) {
            if (hk.detailsFailed) await hk.detailsFailed(detailsErr || err);
            throw err;
          }
          if (hk.detailsFailed && (detailsErr || (ur && ur.type === "error"))) await hk.detailsFailed(detailsErr, ur);
          if (ur && ur.type === "error") throw Object.assign(new Error("details update: " + ((ur.error && ur.error.message) || "error")), { status: ur.error && ur.error.status });
          // The $1 gift rate was still on without its gift code: shipping is
          // back to normal, so the total changed. Show it before charging.
          if (details && details.shipping_restored) {
            throw Object.assign(new Error("ur shipping was updated. check ur total, then pay again."), { shown: true });
          }
          // The plan code doesn't cover this plan (or there's no plan): it won't be used.
          if (details && details.plan_promo_removed) { planPromo = null; renderPlanPromo(); }

          // Billing = shipping. While the address form is up, the card box
          // offers "billing is same as shipping"; once the form is swapped for
          // its summary (below) that link is gone and Stripe would ask for a
          // billing ZIP, failing the first Pay with "Your ZIP code is invalid".
          // Putting the shipping address on the session as billing first
          // leaves the card box nothing to ask for.
          if (ship.next) {
            const br = await inQueue(() => actions.updateBillingAddress(ship.next));
            if (br && br.type === "error") throw Object.assign(new Error(br.error.message), { shown: true });
          }

          if (hk.beforeConfirm) hk.beforeConfirm();
          // Redirects to /checkout?session_id=… on success.
          if (ship.next) lockShipping(ship.next, ship.phone);
          $("[data-ship-edit]").disabled = true;
          const r = await actions.confirm(shipLocked.phone ? { phoneNumber: shipLocked.phone } : {});
          if (r.type === "error") {
            if (hk.confirmFailed) await hk.confirmFailed(r);
            throw Object.assign(new Error(r.error.message), { shown: true });
          }
        } catch (err) {
          console.error("[checkout] pay failed:", err);
          const text = err && err.shown && err.message ? err.message : payReason(err);
          if (err && err.silent) { /* the page already said why, where it sent the buyer */ }
          else if (err && err.scrolled) $("[data-pay-msg]").textContent = text; // the page already went to the field at fault
          else showPayMsg(text);
          $("[data-ship-edit]").disabled = false;
          busy = false;
          setPayState();
        }
      });
    }
}
