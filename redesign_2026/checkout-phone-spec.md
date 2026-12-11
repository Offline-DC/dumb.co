# dumb.co phone checkout — implementation spec (from Figma)

Figma file `VmHNUhqfDqheCH843UVdS3`. 390px-wide mobile frames, 4 steps: phone → plan → info → pay.
Assets live in `src/site/assets/checkout/figma-phone/` (see "Assets" section at the end).

## 0. Shared shell (applies to every frame unless noted)

Already captured from step 1 base (1557:1268); summary:

- Page bg `#fffef5` (`primary/background`). Frame is a flex column; root bottom padding 48px (24px in 1636:12350).
- **Navigation** (sticky top, z3): bg `#fffef5`, padding 24, `justify-content: space-between`; dumb.co logo 112×24 box, inner SVG aspect 88/19 at width 100% (`logo.svg`), inset 1.22% 0.96% 0.72% 0.
- **Stepper** ("steps", z2, max-width 1200, padding 24, bg `#fffef5`): 4 equal flex columns (gap 4 between circle row and label). Each column: `[line flex-1 h2] [circle 28×28 r24 p8] [line flex-1 h2]`. First column's left line and last column's right line are transparent `#00000000`. Done circle: `#000` (`fixed/black`) with 12×12 check icon (`check.svg`, 10.76×7.75 white `#fafaf0` path, centered; Figma box: top 16.67%, bottom 18.75%, left calc(50% - .24px), translateX(-50%)). Not-yet circle: `#14140c14` (`primary/fill`). Lines: `#14140c14`. Labels `phone / plan / info / pay`: Helvetica Now Text Regular 14px/1.5, tracking -0.28px, centered; `#14140c` (`primary/text-strong`) for reached steps, `#575757` (`primary/text-weak`) otherwise.
  - Annotation (data-development-annotations, on "steps", every frame): "user should be able to move between steps once steps are completed, keeping their changes saved.\n\nlike if they are at the last step and they press on any previous step they are brought to that step"
  - NOTE: on the step-1 frames the "phone" circle is already black-with-check while the user is ON step 1 (i.e. "current" = black-with-check as well). Treat current+completed as black with check; future = fill.
- **Checkout body** (z1): padding 8 top / 24 sides / 48 bottom, flex column, gap 48 between blocks.
- **Bottom bar** ("bottom bottons", absolute/sticky bottom, z2, width 390): bg `#fffef5`, `backdrop-filter: blur(10px)`, border-top 1px `#e8e8e7` (`primary/stroke-weak`), padding 16 top / 32 sides / 24 bottom, flex column gap 8, centered. Contains the primary button:
  - Primary pill: bg `#0f0f0f` (`fixed/dark-bg`), radius 96, full width; inner padding 12 top / 16 sides / 16 bottom, gap 4; label Helvetica Now Display Extra Bold (800) 20px / 1.4, `text-transform: lowercase`, color `#fafaf0` (`fixed/text-strong-on-dark-bg`), centered, nowrap.
- Type tokens: h2 = Cheltenham Extra Condensed Bold 36px/1.5, tracking -0.72px; h3 = same family 28px/1.5, tracking -0.56px; body = Helvetica Now Text 17px/1.5, -0.34px (Regular 400 / Bold 700); body-small = 14px/1.5, -0.28px; chip button text (`sp/bttns/chips`) = Helvetica Now Display Extra Bold 16px/1.4, 0 tracking.
- Gaps tokens: 4/8/12/16/24/32/48/80.

---

## STEP 1 — phone

### 1557:1268 — base (ALREADY EXTRACTED, see parent notes)
State: nothing added, eggshell-yellow case swatch selected, no promo.

**Interaction context (1557:1268):**
- Primary bottom button ("continue to plan", node I1647:13931;585:429): ON_HOVER → change to variant 274:706 (button hover variant); ON_CLICK → NAVIGATE_TO 1557:1291 (step 2 plan base).
- I1647:13931;585:430 (second button slot of the bottom-bar component, hidden in this frame): ON_HOVER → change to 465:419.
- 1559:1487 "button": ON_HOVER → change to 234:2485 (chip/secondary button hover variant).
- 1636:12466 "case-color" (a swatch): ON_CLICK → UNSUPPORTED (Figma couldn't express; intended: select that colour).
- 1564:2985 "button" (add case): ON_CLICK → UNSUPPORTED (intended: add case → frame 1636:12476 state).
- Hover variants 274:706 / 465:419 / 234:2485 aren't in the extracted frames; implement a subtle hover (e.g. slight darken/opacity) — exact hover visuals not specified.

**Motion context (1557:1268, recursive):** one animated node — the step check icon's stroke ("Vector 1", I1559:2044;1559:2014;1559:2137;1430:4243): path-trim "draw-on" animation.
```css
/* Requires pathLength="1" on the SVG path element (stroked check, not the filled check.svg). */
stroke-dashoffset: 0;
animation: kf_0_64_path-trim_0 2s linear;
animation-iteration-count: infinite;
@keyframes kf_0_64_path-trim_0 {
  0%    { animation-timing-function: ease-out; stroke-dasharray: 0 1; visibility: hidden; }
  37.5% { stroke-dasharray: 1 1; visibility: visible; }
  100%  { stroke-dasharray: 1 1; visibility: visible; }
}
```
i.e. check draws in over 0.75s ease-out then holds 1.25s; prototype loops it. Recommended: play once when a step becomes completed (looping forever is a prototype artifact — see open questions). The downloaded `check.svg` is a filled path; to animate, use a stroked polyline check (`M1 4.3 L3.44 6.7 L10.3 0.43`, stroke `#fafaf0`, ~0.86 width, round caps) with `pathLength="1"`.

### 1636:12350 — pink case swatch selected (out of stock)
State: user tapped the pink swatch; pink is out of stock so "add case" is disabled. Bottom padding of root is 24 instead of 48 (insignificant).
Differences vs base:
- Swatches: 1st (yellow) = `swatch-yellow.svg` (no ring, interactive `<a>`, cursor pointer); 2nd (pink) = `swatch-pink-selected.svg` (selected ring: 29×29 circle stroke 1px `#898985` around 24px dot); 3rd black = `swatch-black.svg`.
- Colour caption under swatches: "pink - currently out of stock" (14px `#575757`).
  - data-checkout-review-annotations: "Use “pink (out of stock).” Make the option visibly unavailable and keep the in-stock color and checkout path easy to find."
- "add case" chip button: `opacity: 0.38` (disabled), otherwise identical.
- Case description has annotation (data-checkout-review-annotations, on "our flips are SEALED!…" text): "Suggested rewrite: “keep your dumbphone 2 safe while you explore offline.” Keep the playful voice without making the shopper parse the current sentence."
- Order card (pink) and promo chip identical to base: "ur order"; dumbphone 2 / $20 / dumbOS + SIM card; shipping $10; "taxes will be calculated based on ur address"; small "add promotion code" chip (bg `#14140c14`, r96, padding 8 top/12 sides/12 bottom, plus-16 icon + 14px text `#14140c`), wrapper padding-block 4.

### 1636:12476 — case added, quantity 1
State: user tapped "add case" with yellow selected; a yellow case line item card appears in "ur order".
Differences vs base:
- New card inserted after the phone card (gap 8 inside "ur-phone" column): **case line item** — bg `#faf594` (`primary/brand-(sunscreen)`), radius 16, padding 16, flex column gap 16.
  - Row (gap 16, align center): image 64×56, radius 4, object-fit cover (`case-eggshell-yellow-cart.png`); then details column: name+price row (flex-wrap, gap 4): "dumbphone 2 case" body Bold 17px `#14140c` (`fixed/text-strong-on-light-bg`) flex-1, "$10" body Regular nowrap.
    - Annotation on "$10" (data-checkout-review-annotations): "Is $10 the unit price or the line total? Label it “$10 each” and show the updated line total when quantity changes."
  - **Quantity row**: padding-left 80, `justify-content: space-between`, align center: "quantity" (body 17px) + **stepper** component (flex gap 12, align center, radius 20):
    - [plus button] wrapper padding 4 radius 16 → fill bg `#14140c14` radius 8 padding 8 → 24×24 `plus-24.svg`. (Order in Figma: PLUS first, then number, then MINUS.)
    - number column width 16px, body 17px centered `#14140c`, overflow clip: shows "1"; a "2" sits absolutely at top 24px (hidden below) → odometer-style vertical roll when incrementing.
    - [minus button] same styling with `minus-24.svg`. At qty 1 only the PLUS is marked interactive (`<a>`); minus is non-interactive (see open question re: remove at qty 1).
  - Taxes row (padding-left 80): "taxes will be calculated based on ur address" body 17px.
    - Annotation (data-checkout-review-annotations): "Use “taxes are calculated at checkout based on your shipping address.” Show this once per order, not again on the case."
- Promo button changes from the small inline chip to a **full-width chip button** (node 1701:5296): bg `#14140c14`, r96, width 100%, inner padding 12 top/12 sides/16 bottom, gap 4; plus-16 icon + "add promotion code" in Helvetica Now Display Extra Bold 16px/1.4 `#14140c` (`sp/bttns/chips`). (Base frame uses the small 14px chip — inconsistency, see open questions.)
- "add to ur order" case card still shown below, unchanged (yellow swatch selected via `swatch-yellow-selected.svg`; middle pink swatch is interactive `<a>`), caption "eggshell yellow", "add case" button enabled (no opacity). It does NOT turn into "added"/"remove".

### 1677:7165 — case added, quantity 2
State: same as 1636:12476 after tapping + once.
Differences vs 1636:12476:
- Stepper number shows "2"; "1" now positioned absolutely at top -24px (rolled up out of view) — confirms vertical roll-up animation: old value moves up/out, new value comes from below.
- Minus fill is now interactive (`<a>` on the inner fill) — i.e. minus enabled at qty ≥ 2; plus is not marked interactive in this frame (likely just prototype wiring).
- Case line price still "$10" (same annotation about "$10 each" / line total).
- Full-width promo chip button is interactive (`<a>`).

### 1701:5438 — promo code applied: phone free + shipping free (case qty 2)
State: a promotion code was applied that makes the phone and shipping free; case still in cart at qty 2; the "add promotion code" button is gone (replaced by an applied-code tag in the phone card).
Differences vs 1677:7165:
- Phone card (pink, radius uses token `radius/smartphone/mid` 16): price slot becomes a right-aligned price group (flex gap 4): "free" (body 17 Regular `#14140c`) + "$20" struck through (`text-decoration: line-through`, body 17 Regular, `#575757` text-weak; Figma style `web/body strike through`).
- Shipping row: "shipping" + "free" + struck "$10" (same treatment).
- The "taxes will be calculated…" row in the phone card is REPLACED by a **discount tag row**: wrapper padding-left 80, padding-block 12; tag = bg `#14140c14`, radius 4, padding 4 top / 4 sides / 8 bottom, flex gap 8 align center:
  - leading: 12×12 tag icon (`tag-12.svg`, fill `#14140c`) in a wrapper with padding-top 2, gap 4, then text "code name" — Helvetica Now Text Bold 12px/1.5 (`web/text-sizes/body-caption` = 12px), tracking -0.24px, `#14140c` (placeholder for the real code).
    - Annotation (data-checkout-review-annotations): "When the promotion is applied, name the actual code and say what it covers. Provide a clear remove action and reflect its effect in the subtotal."
  - trailing: remove "×" 12×12 (`close-x-12.svg`, fill `#14140c`), wrapper padding-top 2 — tap removes the code (make it a real button, aria-label "remove promotion code").
- Case line card unchanged (qty 2, its own taxes row still shown).
- No "add promotion code" button anywhere.
- Primary "continue to plan" ON_CLICK → NAVIGATE_TO **1751:5387** (plan variant reflecting the promo, see step 2) instead of 1557:1291.

**Interactions (step-1 variants, all frames):** bottom button hover → 274:706 (instant), click → 1557:1291 (instant, reset scroll) [1701:5438 → 1751:5387]; second hidden bottom-bar button hover → 465:419; "add case" hover → 234:2485; case-color swatches ON_CLICK UNSUPPORTED (= select colour); stepper +/− ON_CLICK UNSUPPORTED (= change qty); promo full-width button ON_CLICK UNSUPPORTED (= open promo input field 1697:5085). No motion besides the check draw-on.

### Loose component 1677:7348 — stepper, value 2 (dark-mode instance)
Same structure as the in-card stepper (plus button | number | minus button, gap 12, root radius 20; each button: wrapper padding 4 radius 16 → fill padding 8 radius 8 → 24px icon). Rendered with dark-mode token values: fill `#fafaf01a`, text `#fafaf0`, icons `plus-24-on-dark.svg` / `minus-24-on-dark.svg` (fill `#FAFAF0`). In the light checkout use `#14140c14` fill, `#14140c` text, `plus-24.svg` / `minus-24.svg`.
Number column width 16, overflow hidden: current "2" in flow; previous "1" absolute at left calc(50% - 4px), top -24px.
**Interaction:** minus (I1677:7348;1677:7422) ON_CLICK → NAVIGATE_TO 1677:7358 (value 1) with **SMART_ANIMATE, EASE_OUT, 300ms**.

### Loose component 1677:7358 — stepper, value 1
Number column: "1" in flow; "2" absolute, centered (left 50%, translateX(-50%), width 8), top +24px (waiting below).
**Interaction:** plus (I1677:7358;1677:7136) ON_CLICK → NAVIGATE_TO 1677:7348 (value 2) with **SMART_ANIMATE, EASE_OUT, 200ms**.
=> Implement the quantity digit as a vertical roll: on increment, old digit translates from 0 to -24px and new digit from +24px to 0 (200ms ease-out); on decrement, reverse direction (old → +24px, new from -24px → 0, 300ms ease-out). Number column height = one line (17px × 1.5 ≈ 25.5px), overflow hidden. Minus is non-interactive at qty 1 in the designs (see open questions).

### Loose component 1734:6839 — "promotion code" small chip button (dark-mode instance)
Wrapper padding-block 4, flex column. Button `<a>`/`<button>`: bg fill (`#fafaf01a` dark / `#14140c14` light), radius 96, auto width; inner padding 8 top / 12 sides / 12 bottom, gap 4; 16×16 plus icon (`plus-16-on-dark.svg` dark / `plus-16.svg` light) + "add promotion code" Helvetica Now Text Regular 14px/1.5, -0.28px, text-strong (`#fafaf0` dark / `#14140c` light). This is the chip used in base 1557:1268 and 1636:12350.
**Interaction:** ON_CLICK UNSUPPORTED → intended: reveal the promo input field (1697:5085).

### Loose component 1697:5085 — promotion code input + apply (dark-mode instance)
- Text field: full width, border 1px text-strong (`#fafaf0` dark → `#14140c` light), radius 8, padding 4, flex row align center.
  - Input area: flex 1, padding 4 top / 8 sides / 8 bottom, (top radii 8), placeholder "promotion code" — body 17px Regular, -0.34px, color text-weak (`#b4b4ad` dark → `#575757` light).
  - Apply button (self-stretch, min-height 44): bg fill (`#fafaf01a` dark → `#14140c14` light), radius 4; inner padding 4 top / 12 sides / 8 bottom; label "apply" Helvetica Now Text Bold 14px/1.5, -0.28px, text-strong.
- **Interaction:** apply ON_CLICK UNSUPPORTED → intended: validate code; on success show applied-tag state (1701:5438 style: discount tag + struck prices); error state NOT designed (open question).

### Loose component 1697:5002 — "bttn": full-width "add promotion code" chip (dark-mode instance)
Wrapper padding-left 48 (!) then full-width button: bg fill (`#fafaf01a` / light `#14140c14`), radius 96, inner padding 12 top / 12 sides / 16 bottom, gap 4; plus-16 icon + "add promotion code" Helvetica Now Display Extra Bold 16px/1.4 (`sp/bttns/chips`), text-strong. Same as the full-width promo button in 1636:12476 / 1677:7165 (those have no 48px left inset).
**Interaction:** ON_CLICK UNSUPPORTED → intended: reveal promo input.

---

## STEP 2 — plan

### 1557:1291 — base: no plan selected, comparison collapsed
Shell: root bottom padding 24. Bottom button label "continue to info".
Stepper: phone = done (black + check), connecting line phone→plan **black** (`fixed/black`, both the phone right-line and the plan left-line), plan = current (black + check), info/pay = fill grey, labels phone+plan `#14140c`, info/pay `#575757`. The "phone" step column is an `<a>` (tappable → go back to step 1, keeping state; interaction ON_CLICK UNSUPPORTED). No development annotation on the steps in step-2 frames (the step-1 annotation applies globally).
So the rule: line segments between two reached steps are black; others `#14140c14`.

Body (padding 8/24/48, gap 48):
1. **pick-plan** (flex column gap 24):
   - Plan heading (gap 8): h2 "pick ur monthly plan" (36px Cheltenham ExCond Bold, -0.72px, `#14140c`); subline "billed monthly, starting 8 days after the phone is shipped. 4-month minimum." (body 17 Regular, `#575757`).
     - Annotation (data-checkout-review-annotations): "Keep the commitment next to the price: “your first plan payment is due 8 days after your phone ships. then you’ll be billed monthly for at least 4 months.” Use “/mo” on each price."
   - Monthly plans (flex column gap 12) — 3 radio cards. Each card: bg `#ff7df240` (`primary/pink-fill`), radius 8 (`radius/smartphone/small`), padding 16, flex row gap 12, align start; card is the tap target (radio group semantics, "radio button item" component: select one of mutually exclusive options).
     - 48×48 radio graphic slot: unselected = `radio-unselected-48.svg` (20px circle, 2px inner stroke `#14140c`, centered in 48 box).
     - Description column (flex 1, gap 4): row (gap 8): plan name body Bold 17 `#14140c` flex-1 + price body Regular 17 nowrap; then tagline body-small 14 `#575757`.
     - Cards in order:
       - "dumb" — "$25.99" — "for the music streaming lovers"
         - Annotation on tagline: "Use “for music streaming fans” instead of “for the music streaming lovers.”"
       - "dumber" — "$20.99" — "our basic companion plan"
       - "dumbest" — "$15.99" — "for those ready to ditch their smartphone completely"
2. **Compare plans** accordion trigger (`<a>`/button): bg `#14140c14`, radius 16, padding 12 top / 16 sides / 16 bottom, full width; row space-between: "compare plans" body 17 Regular `#14140c` + 20×20 chevron (`chevron-down-20.svg`, 1.5px stroke `#14140c`, path M5 7.5 L10 12.5 L15 7.5).
   - Annotation: "Show the one or two key differences in the cards so most shoppers don’t need to open the full comparison or leave checkout."
3. **Paragraph**: Helvetica Now Display Medium 16px / line-height 1.1, `#575757`: "see plans at " + link "dumb.co/shop" (https://dumb.co/shop, target _blank) + ". not sure which plan? " + link "take the quiz" (https://dumb.co/quiz, target _blank) + ".". Links: color `#5e5a03` (`primary/link`), underline (text-underline-position: from-font).

**Interactions (1557:1291):** bottom button hover → 274:706; click → NAVIGATE_TO 1557:1314 (info), instant, reset scroll. Step "1"/phone ON_CLICK UNSUPPORTED (→ step 1). "dumb plan" card ON_CLICK UNSUPPORTED (→ select, = 1638:12644). **Compare plans ON_CLICK → NAVIGATE_TO 1653:19546 (comparison expanded) with SMART_ANIMATE, EASE_OUT, 300ms, no scroll reset** → implement as accordion expand (height + chevron rotate 180°) 300ms ease-out.
**Motion (1557:1291):** check draw-on (same path-trim keyframes as step 1: 2s, 0–37.5% ease-out stroke-dasharray 0→1, loop) on BOTH the phone and plan step check icons, in one timeline cohort (2000ms, loop) — i.e. they animate simultaneously.
Note: the prototype lets the user continue with NO plan selected (button not disabled) — see open questions.

### 1638:12644 — "dumb" plan selected, comparison collapsed
Differences vs 1557:1291:
- "dumb" card: bg `#ff7df2` (`fixed/field-of-flowers`, solid pink) instead of 25% pink; radio = `radio-selected-48.svg` (ring: circle r7.5 stroke 5 `#14140c` → 20px outer, 10px hole); all text in the card `#14140c` (`fixed/text-strong-on-light-bg`) INCLUDING the tagline (was `#575757`).
- "dumber"/"dumbest" stay unselected (`radio-unselected-48.svg`, bg `#ff7df240`).
- Compare plans trigger is wrapped in a "comparison open" container (flex column gap 16, center, width 342) but still collapsed (same chevron-down).
- "dumber" tagline annotation (data-checkout-review-annotations): "Use “our basic companion plan.” The current wording makes it sound as if the plan itself is a device."
- "dumb" tagline annotation is absent in this frame (copy still "for the music streaming lovers").
- Interactions: bottom → 1557:1314; "dumb plan" click UNSUPPORTED; compare plans click UNSUPPORTED.

### 1653:19546 — compare plans EXPANDED (no plan selected)
Differences vs 1557:1291:
- Plan cards identical to base (all unselected; radio graphic here is `radio-unselected-48-b.svg` = 18px circle r9 stroke 2 — visually equivalent to `radio-unselected-48.svg`; use one). Annotation on "dumber" tagline: "Use “our basic companion plan.” The current wording makes it sound as if the plan itself is a device." Annotation on heading subline is absent in this frame (copy same).
- "comparison open" container: flex column, **gap 24**, width 100% (342), align center:
  1. Compare plans trigger (same styling) with chevron rotated **180°** (pointing up).
     - Annotation on "compare plans" (data-checkout-review-annotations): "Ensure the sticky footer doesn’t cover the comparison header or the final rows while scrolling. Keep plan names visible alongside feature values."
  2. **Comparison table** (flex column, no bg):
     - Header row: "feature" (body-small **Bold** 14/1.5 -0.28 `#14140c`, flex 1, padding-top 4) | plan header cells "dumb" | "dumber" | "dumbest" (body-small Bold, nowrap; each cell padding 4 top / 8 sides / 20 bottom), separated by 1px vertical dividers `#14140c1a` (`primary/stroke-weak-(transparent)`) that stretch the row height.
     - Body rows (each a flex row, align start): feature label cell flex 1, padding-bottom 20, body-small Regular 14 `#575757`; then value cells with fixed widths **52 / 65 / 72px** (dumb / dumber / dumbest), padding 4, content centered top, separated by 1px vertical dividers `#14140c1a` (self-stretch). Values: 16×16 icon — included = green check (`check-green.svg`, 14.35×10.33 path fill `#007021`, positioned in 16px box: top 16.67%, bottom 18.75%, centered) ; not included = red × (`x-red-16.svg`, fill `#9E2D28`, 16×16).
     - Rows (dumb / dumber / dumbest):
       | feature | dumb | dumber | dumbest |
       |---|---|---|---|
       | spotify & apple music | ✓ | ✗ | ✗ |
       | podcast | ✓ | ✗ | ✗ |
       | forward calls to dumbphone | ✓ | ✓ | ✗ |
       | sync txts/contacts | ✓ | ✓ | ✗ |
       | signal | ✓ | ✓ | ✗ |
       | whatsapp | ✓ | ✓ | ✗ |
       | unlimited calls/sms | ✓ | ✓ | ✓ |
       | 1GB data | ✓ | ✓ | ✓ |
       | mp3 music | ✓ | ✓ | ✓ |
       | custom maps | ✓ | ✓ | ✓ |
       | rideshare | ✓ | ✓ | ✓ |
       | 2-factor authentication | ✓ | ✓ | ✓ |
     - Row annotations (data-checkout-review-annotations): "spotify & apple music" row: "Preserve brand spellings: “Spotify & Apple Music.”"; "podcast" row: "Use “podcasts” for the feature label."; "signal" row: "Use “Signal” (brand spelling)."; "whatsapp" row: "Use “WhatsApp” (brand spelling)."
     - Use a semantic `<table>` (or role=table) with the check/× icons given accessible text ("included"/"not included").
- Paragraph (shop/quiz links) follows the comparison block (48px gap).
- Interactions: bottom → 1557:1314 (instant); Compare plans ON_CLICK UNSUPPORTED (= collapse, back to 1557:1291). Plan cards have no interactions wired in this frame (still should be selectable).

### 1751:5387 — gift / promo: "4 months free" on all plans, none selected
State: reached from step-1 promo-applied frame (1701:5438 → continue). The applied code grants 4 free months of plan; every plan card shows a "4 months free" badge and the post-free price.
Differences vs 1557:1291:
- Subline copy: "u were gifted 4 months. u’ll begin to pay monthly after that, unless u cancel." (body 17 `#575757`).
  - Annotation (data-checkout-review-annotations): "The 8-day billing line reads as if a charge starts then, but this state includes free service. Separate the plan start from the first paid renewal; confirm when the free period starts and any minimum term."
- Plan card internals change (card itself same: bg `#ff7df240`, r8, p16, gap 12, radio `radio-unselected-48.svg`): description column **gap 8** (was 4):
  1. "Plan name and offer badge" row (gap 8, align center): name body Bold 17 `#14140c` flex 1 + **Free-period badge**: bg `#ff7df2` (`fixed/field-of-flowers`), radius 8, padding 4/8, text "4 months free" body-small **Bold** 14/1.5 -0.28 `#14140c` (Figma fixed text width 89px — use nowrap).
  2. Tagline body-small Regular 14 — color `#14140c` (text-strong, NOT weak as in base).
  3. Price line body-small Regular 14 `#14140c`: "then $25.99/mo" / "then $20.99/mo" / "then $15.99/mo". The right-aligned price in the name row is REMOVED.
- Compare plans collapsed (chevron down) + paragraph same.
- Interactions: bottom → 1557:1314; step 1 click UNSUPPORTED; "dumb" card click UNSUPPORTED (→ 1751:5012); Compare plans → 1653:19546 SMART_ANIMATE ease-out 300ms (note: destination is the NON-gift expanded frame — prototype shortcut; expanded state should keep gift copy/badges).

### 1751:5012 — gift: "dumb" plan selected
Differences vs 1751:5387:
- "dumb" card: bg `#ff7df2` solid; radio `radio-selected-48-b.svg` (ring r5–r10 `#14140c`, visually same as `radio-selected-48.svg`); all text `#14140c` (`fixed/text-strong-on-light-bg`); **badge inverts**: bg `#0f0f0f` (`fixed/dark-bg`), text `#fafaf0` (`fixed/text-strong-on-dark-bg`).
- "dumber"/"dumbest" unchanged (unselected, pink badges).
- Same annotation on subline. Interactions identical to 1751:5387.

### 1744:4800 — gift variant: "1 month free" on all plans, none selected
State: alternative promo — 1 free month within the 4-month minimum.
Differences vs 1751:5387:
- Subline: "plans have a 4-month minimum. u were gifted month 1, and u’ll pay for months 2–4. after that, ur plan renews monthly unless u cancel." (wraps to 4 lines; body 17 `#575757`). Same annotation as 1751:5387 ("The 8-day billing line reads as if a charge starts then, but this state includes free service. Separate the plan start from the first paid renewal; confirm when the free period starts and any minimum term.").
- Badges read "1 month free" (Figma text width 79px) — same pink badge styling.
- All three cards are `<a>` (each tappable); layer names "02 · Free-period badge". Monthly plans container has `cursor: pointer`.
- Prices "then $25.99/mo" / "then $20.99/mo" / "then $15.99/mo", taglines `#14140c`.
- No selected-state frame for this variant: reuse 1751:5012 rules (solid pink card, black badge with `#fafaf0` text, selected radio).
- Interactions: bottom hover 274:706 / click → 1557:1314; step 1 click UNSUPPORTED; each of the 3 cards click UNSUPPORTED (= select); Compare plans → 1653:19546 (smart-animate expand).

---

## STEP 3 — info

### 1557:1314 — base (only frame): contact + shipping + survey form, empty
Shell: root bottom padding 24; bottom button "continue to pay". Stepper: phone, plan, info all black+check; lines phone→plan→info black; info→pay grey; labels phone/plan/info `#14140c`, pay `#575757`. Steps 1 ("phone") and 2 ("plan") are `<a>` (ON_CLICK UNSUPPORTED = navigate back to that step keeping data).
**Motion:** check draw-on on all three checks (phone, plan, info) in one 2s loop cohort (same keyframes as step 1).

Body ("Checkout body"): padding 8/24/48, **gap 64** (not 48).
- data-development-annotations (on Checkout body): "every form must support autofill"

Structure:
- "heading+blocks" (flex column gap 16):
  - h2 "shipping information" (36px Cheltenham ExCond Bold, -0.72, `#14140c`).
    - Annotation (data-checkout-review-annotations): "Use “contact & shipping” as the page title so it covers both sections without repeating “shipping information.”"
  - "blocks" (flex column **gap 32**):
    1. **contact** group (gap 8): label "contact details" (body 17 Regular `#14140c`), then a **grouped text-field box**: bg `#ff7df240` (pink-fill), border 1px `#898985` (`primary/stroke-strong`), radius 8, flex column, width 342:
       - field "full name": height 40, padding 4 top / 8 sides / 8 bottom, gap 4, top radii 8; placeholder text body 17 Regular `#575757`.
         - Annotation (data-checkout-review-annotations): "Ask for the name once by default. Offer a different recipient name if needed. Use persistent labels rather than placeholder-only fields."
       - 1px divider `#898985` full width.
       - field "email": same styling, bottom radii 8. (`type=email`, `autocomplete=email`; name `autocomplete=name`.)
    2. **shipping** group (gap 8): label "shipping information" (body 17 `#14140c`); grouped box identical: "full name" | divider | "address".
       - Annotation on "address": "If this is address lookup, show how to enter an address manually. Include street, optional apt/unit, city, region, ZIP/postal code and country as applicable. Use autofill and inline validation."
       - (autocomplete: `shipping name`, `shipping street-address` …)
    3. **survey** (flex column **gap 20**, cursor pointer):
       - text field: label "why do u wanna dumb down?" (body 17 `#14140c`), gap 8, then single input: bg `#ff7df240`, border 1px `#898985`, radius 8, padding 4/8/8, empty (zero-width-space placeholder → ~33.5px tall: 25.5 line + 12 padding + 2 border ≈ 39–40px).
         - Annotation: "Move this survey question after purchase, or label it optional. If kept, “why do you want to dumb down?” reads more clearly."
       - text field: label "how did you hear about us?" + same empty input.
         - Annotation: "Move this survey question after purchase, or label it optional so it doesn’t look like a blocker."
       - Interactions on each survey text field: ON_HOVER UNSUPPORTED and ON_PRESS UNSUPPORTED (hover/pressed/focus states of the "text field" component 16:876 not exported — implement focus ring, e.g. border `#14140c`).
- Interactions: bottom hover → 274:706; click → NAVIGATE_TO 1557:1337 (pay), instant, reset scroll.
- No validation/error/filled states designed (see open questions).

---

## STEP 4 — pay  (NOT EXTRACTED)

**The Figma MCP server disconnected ("Connection closed" / "Not connected") before frames 1557:1337 (pay base), 1709:5678 and 1715:6368 (pay variants) could be fetched.** Their structure, annotations, interactions, motion and assets are NOT in this spec. Re-run get_design_context + get_interaction_context + get_motion_context on those three nodes (sessionId `976a06cc-8c80-44ed-a896-fd4eef2630df`) and append here.
Known from neighbours only: step-3 primary button navigates to 1557:1337 (instant, reset scroll); stepper on step 4 should show phone/plan/info done (black+check, black lines) and pay current (black+check), all labels `#14140c`.

---

## Assets (all in `src/site/assets/checkout/figma-phone/`, all verified non-empty with `ls -l`)

| file | bytes | Figma asset | used in (frame / slot) | rendered size |
|---|---|---|---|---|
| logo.svg | 4805 | 143ba712d6a42c88.svg | every frame, nav logo | 112×24 box, svg at width 100% (aspect 88/19) inset 1.22% 0.96% 0.72% 0 |
| check.svg | 880 | 193b61b62d2ab989.svg | stepper done/current circle (white `#fafaf0` fill) | 10.76×7.75 inside 12×12 icon box |
| dumbphone-2.png | 58301 (256×320) | 81be549b696b56f4.png | step 1 phone card image | 64×80, object-fit cover |
| case-eggshell-yellow.png | 26503 (137×120) | fc4b48968e499d4a.png | step 1 "add to ur order" case card image | 80×70, cover |
| case-eggshell-yellow-cart.png | 87202 (256×224) | 683941cf7c486fb9.png | step 1 case line-item card (1636:12476, 1677:7165, 1701:5438) | 64×56, radius 4, cover |
| plus-16.svg | 893 | 725f58288ef2dd79.svg | promo chip + "add case" + full-width promo button leading icon (fill `#14140c`) | 16×16 |
| plus-16-on-dark.svg | 893 | 51d5c2afeed716a0.svg | loose components 1734:6839 / 1697:5002 (dark-mode instance, fill `#FAFAF0`) | 16×16 |
| plus-24.svg | 930 | 9f5a09108193b44d.svg | quantity stepper + (light) | 24×24 |
| minus-24.svg | 581 | 0d9af94e05477147.svg | quantity stepper − (light) | 24×24 |
| plus-24-on-dark.svg | 930 | 536a6c53a103d85b.svg | loose stepper 1677:7348/7358 (dark instance) | 24×24 |
| minus-24-on-dark.svg | 581 | 01b3b9e45949aa56.svg | loose stepper (dark instance) | 24×24 |
| swatch-yellow-selected.svg | 358 | cb2071cf97540448.svg | eggshell yellow `#FAF594` dot + selected ring `#898985` | 30×30 (in 8px-padded hit area = 46×46) |
| swatch-yellow.svg | 284 | 18712e3b97d18d81.svg | yellow unselected (1636:12350) | 30×30 |
| swatch-pink.svg | 251 | 0515b06d0eff945a.svg | pink `#FF7DF2` unselected | 30×30 |
| swatch-pink-selected.svg | 325 | c1098a0b95b3bb10.svg | pink selected w/ ring (1636:12350) | 30×30 |
| swatch-black.svg | 250 | d49e5eacedd1071c.svg | black `#000` (never selected in designs) | 30×30 |
| tag-12.svg | 1511 | d2ac003a0f0415d3.svg | applied promo tag leading icon (1701:5438) | 12×12 |
| close-x-12.svg | 1299 | 8e12da4c9fd9a6b0.svg | applied promo tag remove × (1701:5438) | 12×12 |
| radio-unselected-48.svg | 596 | f0dcc3c2d46fc768.svg | plan card radio, unselected (20px circle, 2px inner stroke) | 48×48 slot |
| radio-unselected-48-b.svg | 290 | eff502c14957d9e1.svg | same visual, used in 1653:19546 (r9 stroke 2) — interchangeable | 48×48 |
| radio-selected-48.svg | 292 | 261492ab377b5995.svg | plan card radio selected (ring r5–r10) 1638:12644 | 48×48 |
| radio-selected-48-b.svg | 597 | 2a79781af5bad87b.svg | same visual, used in 1751:5012 — interchangeable | 48×48 |
| chevron-down-20.svg | 292 | ddcd32c1a31707ba.svg (= a749e8277a08ff8f, c670b734b6f462a2 identical) | compare plans chevron; rotate 180° when open | 20×20 |
| check-green.svg | 891 | 6da6e3202735ac5a.svg | comparison table "included" (`#007021`) | 14.35×10.33 in 16×16 box |
| x-red-16.svg | 1291 | 170ec9f254a74fd9.svg (= 3c8a85becb944164 identical) | comparison table "not included" (`#9E2D28`) | 16×16 |

Not yet downloaded: any step-4 (pay) assets.

---

## Consolidated states & behaviors

Global
1. Stepper: per step one of {future: grey fill, label `#575757`; reached (current or done): black circle + white check, label `#14140c`}; connecting line segments black between reached steps, grey otherwise. Completed steps are tappable links back to that step; all entered data must persist across steps (annotation).
2. Check draw-on animation when a step check appears (0.75s ease-out stroke trim; prototype loops every 2s — recommend play once).
3. Sticky nav (top) and sticky bottom bar with blur; content must scroll under the bar without hiding last rows (comparison annotation).
4. Primary button: default + hover (variant 274:706 not exported); label per step: continue to plan / continue to info / continue to pay / (pay: unknown).
5. All forms must support autofill (annotation).

Step 1 (phone)
6. Case colour selection: yellow (default selected) / pink / black; selected swatch has 1px `#898985` ring; caption shows colour name ("eggshell yellow"); pink = out of stock → caption "pink - currently out of stock" (copy rec: "pink (out of stock)") and "add case" disabled (opacity .38).
7. Add case → yellow case line-item card in "ur order" with quantity stepper; case card in "add to ur order" stays visible.
8. Quantity stepper: + / − with vertical digit roll (inc 200ms ease-out up, dec 300ms ease-out down); minus disabled at 1 (designs) — removal path undefined.
9. Promo code: entry button (small chip in base; full-width chip once a case is added) → input field + "apply" button (1697:5085) → applied state: tag with code name + remove ×; prices struck-through and replaced with "free" (phone $20→free, shipping $10→free in 1701:5438); "add promotion code" button hidden while applied.
10. Promo applied + continue → plan step in "gift" mode (1751:5387).

Step 2 (plan)
11. Radio-group of 3 plan cards; selected card = solid `#ff7df2`, selected radio, tagline text `#14140c`.
12. Gift modes: "4 months free" or "1 month free" badges on every card, price shown as "then $X/mo", alternative subline copy; selected card inverts badge to black/`#fafaf0`.
13. Compare plans accordion: collapsed / expanded (chevron rotates 180°, table appears, 300ms ease-out).
14. Shop/quiz links open in new tab.

Step 3 (info)
15. Contact (full name, email), shipping (full name, address) grouped fields; two survey text inputs; hover/press/focus states for text fields (not exported).

Step 4 (pay) — unknown (not extracted).

---

## Open questions / inconsistencies

1. **Step 4 not extracted** (MCP disconnect) — pay base + 2 variants still need extraction.
2. Promo entry button inconsistency: base frames use a small 14px Text-Regular chip ("promotion code" 1734:6839); case-added frames use a full-width 16px Display-ExtraBold chip (1701:5296 / 1697:5002, the latter with an odd 48px left inset). Which is canonical?
3. Promo input (1697:5085) and the buttons are only provided in dark-mode token values; light values inferred (`#14140c` border/text, `#575757` placeholder, `#14140c14` fill). No error / invalid-code / loading state.
4. What the promo actually grants differs by frame: step-1 1701:5438 makes the PHONE and SHIPPING free (no mention of plan months), while the step-2 destination 1751:5387 says "u were gifted 4 months" of plan, and 1744:4800 says "1 month free". Is the gift phone+shipping, plan months, or both? Which code yields which?
5. Applied-tag text is placeholder "code name"; annotation asks to show the actual code and what it covers and to reflect it in a subtotal — there is no subtotal/total row in any step-1 frame.
6. Taxes line appears in BOTH the phone card and the case card (annotation: show once per order). In 1701:5438 the phone-card taxes line is replaced by the promo tag, leaving taxes only on the case card.
7. Shipping $10 in all step-1 frames (free with promo) — check vs live pricing / pay-step summary (unverified, step 4 missing).
8. Case price "$10" doesn't update with quantity (annotation: label "$10 each" + show line total).
9. Stepper: Figma order is PLUS, number, MINUS (unusual; usually − n +). Minus not interactive at qty 1 → no way to remove the case once added; "add case" button remains active after adding (adds more? toggles?).
10. Stepper motion durations differ per direction (200ms inc vs 300ms dec) — likely accidental; consider one value.
11. Step-1 frames show the "phone" circle already checked while on step 1 (current = checked) — confirm intended vs. "current" style.
12. Check draw-on animation loops infinitely in Figma (2s cycle) — likely should play once on completion.
13. Continuing with no plan selected is wired in the prototype (1557:1291 → info); should the button be disabled / validation shown until a plan is chosen? No default selection specified.
14. Compare-plans from gift frames navigates to the non-gift expanded frame; expanded state with gift copy/badges and with a selected plan isn't designed.
15. Copy-review annotations propose alternative copy (plan subline with "/mo", "for music streaming fans", "contact & shipping" title, "podcasts", brand casing "Spotify & Apple Music", "Signal", "WhatsApp", survey questions optional/after purchase, persistent labels instead of placeholder-only fields). Decide whether to apply now; designs still show the original lowercase copy.
16. Info step asks for "full name" twice (contact + shipping); address is a single field — annotation asks for full address fields/manual entry. Field-level validation/error states not designed.
17. Hover variants (274:706, 465:419, 234:2485) and text-field hover/press states referenced but not exported.
18. Radio and chevron assets have duplicate-but-equivalent versions across frames (radio-*-b.svg); use one of each.
