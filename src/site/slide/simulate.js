/**
 * DEV SERVER ONLY: click through dumb.co/slide, paying included, without the
 * slide's backend. slide.astro and Confirmation.astro inline this only under
 * `astro dev` with Stripe's test key; a build never contains it.
 *
 * The page's own code (flow.js, slide.js) runs unchanged. This answers in the
 * browser what would have gone to:
 *   offline-payments    /checkout/slide/...  (session, address, details, status)
 *   offline-dc-twilio   /slide_swap/...      (no text is sent)
 *   Stripe's session    totals, updates and confirm()
 * The address and card forms are Stripe's real ones, on the test key. Nothing
 * is charged and no order is made anywhere.
 *
 *   card 4242 4242 4242 4242   paid
 *   card 4000 0000 0000 0002   declined
 *   card 4000 0000 0000 9995   declined, insufficient funds
 *   texted code                any 6 digits; 000000 is a wrong code
 *   /slide?simulate=filled     the info step already filled in with a made-up buyer
 *   /slide?simulate=soldout    the sold-out screen
 *   /slide?simulate=off        the real sandbox instead
 *
 * Tax is a flat, made-up 8%.
 */
function simulateSlide({ base, priceCents, noTwilio }) {
  const mode = new URLSearchParams(location.search).get("simulate");
  const on = mode !== "off";
  const TAX = 0.08;
  const SIMULATED_ID = /^cs_test_simulated(New|Swap)/;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const usd = (cents) => ({ amount: `$${(cents / 100).toFixed(2)}`, minorUnitsAmount: cents });
  const money = (taxed) => {
    const tax = taxed ? Math.round(priceCents * TAX) : 0;
    return { tax, total: priceCents + tax };
  };

  // ---- The servers' answers
  const BUYER = mode === "filled" ? { name: "Test Buyer", phone: "+12025550142", address: { line1: "123 Example St", line2: "", city: "Boston", state: "MA", postal_code: "02108", country: "US" } } : null;
  let order = null; // the open session: { id, ship, email }
  const answers = {
    "/__payments/checkout/slide/availability": () => ({ sold_out: mode === "soldout" }),
    "/__payments/checkout/slide/session": (b) => {
      if (mode === "soldout") return [409, { error: "sold_out" }];
      const id = `cs_test_simulated${b.answer === "swap" ? "Swap" : "New"}${Date.now()}`;
      order = { id, ship: null, email: "" };
      return { clientSecret: `${id}_secret_simulated` };
    },
    "/__payments/checkout/slide/session/address": (b) => {
      order.ship = { name: b.name, address: b.address };
      return { ok: true };
    },
    "/__payments/checkout/slide/session/details": (b) => {
      if (!b.plan === !b.swap_token) return [400, { error: "plan_or_swap_required" }];
      return { ok: true, swap: !!b.swap_token };
    },
    "/__twilio/slide_swap/start": () => ({ ok: true }),
    "/__twilio/slide_swap/verify": (b) => (b.code === "000000" ? [400, { error: "invalid_code" }] : { swap_token: "simulated".repeat(5) }),
  };
  function paidStatus(id) {
    const { tax, total } = money(true);
    return {
      status: "complete", payment_status: "paid", currency: "usd", swap: SIMULATED_ID.exec(id)[1] === "Swap",
      amount_subtotal: priceCents, amount_shipping: 0, amount_discount: 0, amount_tax: tax, amount_total: total,
      items: [{ name: "Dumbphone Slide", quantity: 1, amount: priceCents }],
    };
  }
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    if (url.origin !== location.origin) return realFetch(input, init);
    const id = url.searchParams.get("session_id") || "";
    let out = null;
    if (url.pathname === "/__payments/checkout/slide/session/status" && SIMULATED_ID.test(id)) {
      out = order && order.id === id ? { status: "open" } : paidStatus(id); // still on the checkout, or on /thank-you
    } else if (on && answers[url.pathname]) {
      out = answers[url.pathname](JSON.parse((init && init.body) || "{}"));
    } else if (!on && noTwilio && url.pathname.startsWith("/__twilio/")) {
      out = [503, { error: "dev_no_twilio" }]; // the real sandbox, but no texting backend is set: slide.js says so
    }
    if (!out) return realFetch(input, init);
    await wait(400);
    const [status, body] = Array.isArray(out) ? out : [200, out];
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  };

  // ---- Stripe's checkout session, over Stripe's real test forms
  if (!on || typeof window.Stripe !== "function") return;
  console.info("[slide] simulated checkout: no backend, nothing is charged. /slide?simulate=off uses the real sandbox.");
  const RealStripe = window.Stripe;
  window.Stripe = (key, options) => {
    const stripe = RealStripe(key, options);
    return { initCheckoutElementsSdk: ({ elementsOptions }) => simulatedCheckout(stripe, elementsOptions) };
  };

  if (BUYER) document.addEventListener("DOMContentLoaded", () => {
    for (const [name, value] of [["first_name", "Test"], ["last_name", "Buyer"], ["email", "test@example.com"]]) {
      document.querySelector(`input[name=${name}]`).value = value;
    }
  });

  const DECLINED = {
    "0002": "Your card was declined.",
    "9995": "Your card has insufficient funds.",
  };
  function simulatedCheckout(stripe, { appearance, fonts }) {
    const mine = order;
    const elements = stripe.elements({ mode: "payment", amount: priceCents, currency: "usd", paymentMethodTypes: ["card"], appearance, fonts });
    const listeners = [];
    let phone = "";
    const getSession = () => {
      const { tax, total } = money(!!mine.ship);
      return {
        id: mine.id,
        status: { type: "open" },
        currency: "usd",
        email: mine.email,
        lineItems: [{ id: "li_simulated", name: "Dumbphone Slide", quantity: 1, subtotal: usd(priceCents), total: usd(priceCents) }],
        discountAmounts: [],
        shipping: { shippingOption: { displayName: "Free shipping" } },
        shippingAddress: mine.ship,
        total: { subtotal: usd(priceCents), discount: usd(0), shippingRate: usd(0), taxExclusive: usd(tax), taxInclusive: usd(0), total: usd(total) },
      };
    };
    const changed = () => {
      const session = getSession();
      listeners.forEach((fn) => fn(session));
      return { type: "success", session };
    };
    const failed = (error) => ({ type: "error", error });
    const actions = {
      getSession,
      updateEmail: async (email) => { mine.email = email; return changed(); },
      updateBillingAddress: async () => changed(),
      runServerUpdate: async (fn) => { await fn(); return changed(); },
      // Stripe checks the card form and reads the card; no payment is made
      confirm: async () => {
        const { error: incomplete } = await elements.submit();
        if (incomplete) return failed(incomplete);
        const { error, confirmationToken } = await stripe.createConfirmationToken({
          elements,
          params: { payment_method_data: { billing_details: { name: mine.ship.name, email: mine.email, phone, address: mine.ship.address } } },
        });
        if (error) return failed(error);
        const card = confirmationToken.payment_method_preview.card || {};
        await wait(800);
        if (DECLINED[card.last4]) return failed({ type: "card_error", code: "card_declined", message: DECLINED[card.last4] });
        location.assign(`${base}thank-you?product=slide&session_id=${mine.id}`);
        return changed();
      },
    };
    return {
      on: (event, fn) => { if (event === "change") listeners.push(fn); },
      loadActions: async () => ({ type: "success", actions }),
      changeAppearance: (next) => elements.update({ appearance: next }),
      createShippingAddressElement: ({ fields }) => {
        const el = elements.create("address", {
          mode: "shipping",
          allowedCountries: ["US"],
          fields,
          validation: { phone: { required: "always" } },
          ...(mine.ship ? { defaultValues: { ...mine.ship, phone } } : BUYER ? { defaultValues: BUYER } : {}),
        });
        el.on("change", (e) => { phone = e.value.phone || phone; });
        return el;
      },
      createPaymentElement: (options) => elements.create("payment", { ...options, wallets: { applePay: "never", googlePay: "never", link: "never" } }),
    };
  }
}
