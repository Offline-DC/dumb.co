# Plan tax on the phone checkout: new offline-payments route

**For:** Jack (offline-payments)
**Why:** on phones, the pay step's plan card should show the plan's monthly tax for the
entered address and the monthly total (Figma: "taxes $2.10/mo … total $28.09/mo"), using
the same rules Stripe uses when it bills the plan. Only the server can ask Stripe Tax
(it needs the secret key), so the page asks offline-payments.

The page is already wired for it (`src/pages/checkout.astro`, `planTaxFor`). Until the route exists, the card hides the taxes line and shows the total as
"$25.99/mo + tax", so shipping the page first is safe.

## Contract

```
POST /checkout/session/plan-tax
{ "session_id": "cs_…", "plan": "dumb" | "dumber" | "dumbest" }

200 → { "amount_subtotal": 2599, "amount_tax": 210, "amount_total": 2809, "currency": "usd" }
```

- Amounts in cents: one regular month of the plan, tax exclusive (matching how the plan
  is billed).
- Any non-200 means "unknown". The page hides the taxes line and shows "$x/mo + tax".
- The page calls it on the pay step once an address is on the session, again if the plan
  or address changes, and caches by plan + address.

## Suggested implementation

1. Retrieve the Checkout Session by `session_id` and read its shipping address
   (`collected_information.shipping_details.address`). If there isn't one, return 400.
2. Look up the plan's recurring Stripe price, the same one the subscription uses at
   delivery, and its product.
3. Ask Stripe Tax with the plan's own product, so its tax code (telecom service, not the
   phone's goods code) applies:

```js
const calc = await stripe.tax.calculations.create({
  currency: "usd",
  line_items: [{
    amount: price.unit_amount,          // e.g. 2599
    reference: `plan_${plan}`,
    product: price.product,             // takes the product's tax_code
    tax_behavior: "exclusive",
  }],
  customer_details: {
    address: session.collected_information.shipping_details.address,
    address_source: "shipping",
  },
});
res.json({
  amount_subtotal: price.unit_amount,
  amount_tax: calc.tax_amount_exclusive,
  amount_total: calc.amount_total,
  currency: calc.currency,
});
```

4. CORS: same allowed origins as the other `/checkout/session/*` routes.

## Open questions

- Does the plan's product have a tax code set in both accounts? Without one, Stripe Tax
  uses the account default (probably goods), and the number would be wrong.
- The sandbox returns $0 tax everywhere today (no registrations?). To see a real number
  in testing, the sandbox needs Stripe Tax registrations like live.
- Plan promo codes / free months: the card shows the regular monthly price and its tax,
  with the promo badge under it. Say if the total should reflect the discount instead.
