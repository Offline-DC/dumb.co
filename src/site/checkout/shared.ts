/* The 4-step checkout (Figma "dumb design system" → checkout, 1762:5849),
   shared by dumb.co/checkout (src/pages/checkout.astro) and dumb.co/slide
   (src/pages/slide.astro): plan data, the Figma icons, the fonts.
   Spec and open questions: redesign_2026/checkout-phone-spec.md. Icons and
   photos in src/site/assets/checkout/figma-phone/ are the frames' own. */
import phLogo from "../assets/checkout/figma-phone/logo.svg?url";
import phCheckboxCheck from "../assets/checkout/figma-phone/checkbox-check.svg?url"; // 1803:5218
import phPlus16 from "../assets/checkout/figma-phone/plus-16.svg?url";
import phPlus24 from "../assets/checkout/figma-phone/plus-24.svg?url";
import phMinus24 from "../assets/checkout/figma-phone/minus-24.svg?url";
import phTag from "../assets/checkout/figma-phone/tag-17.svg?url"; // 1735:6881
import phClose from "../assets/checkout/figma-phone/close-x-17.svg?url"; // 1735:6884
import phDot from "../assets/checkout/figma-phone/dot-4.svg?url"; // 1789:10298 (place order · price)
import phRadioOff from "../assets/checkout/figma-phone/radio-unselected-48.svg?url";
import phExpand from "../assets/checkout/figma-phone/expand-16.svg?url";
import phRadioOn from "../assets/checkout/figma-phone/radio-selected-48-b.svg?url";
import phChevron from "../assets/checkout/figma-phone/chevron-down-20.svg?url";
import phYes from "../assets/checkout/figma-phone/check-green.svg?url";
import phNo from "../assets/checkout/figma-phone/x-red-16.svg?url";
import phWarning from "../assets/checkout/figma-phone/warning-19.svg?url"; // Figma "feedback" 1777:9822

export const phIcon = { logo: phLogo, plus16: phPlus16, plus24: phPlus24, minus24: phMinus24, tag: phTag, close: phClose, dot: phDot, radioOff: phRadioOff, expand: phExpand, radioOn: phRadioOn, chevron: phChevron, yes: phYes, no: phNo };
export { phCheckboxCheck };
export const PH_STEPS = ["phone", "plan", "info", "pay"];

/* Plan cards: copy from the mockup. The prices are stand-ins: checkout swaps in
   Stripe's from GET /checkout/prices once it answers (src/site/checkout/flow.js). */
export const PLANS = [
  { tier: "dumb", price: "$25.99/mo", line: "for the music streaming lovers" },
  { tier: "dumber", price: "$20.99/mo", line: "most popular plan" },
  { tier: "dumbest", price: "$15.99/mo", line: "for those ready to ditch their smartphone completely" },
];

/* "compare plans": rows from the mockup (dumb, dumber, dumbest). Keep the
   ticks in step with the quiz's PLAN_DATA (src/pages/quiz.astro and
   mobile.astro): checked against it Dec 7 (no signal/whatsapp on dumbest). */
export const COMPARE: [string, boolean, boolean, boolean][] = [
  ["spotify & apple music", true, false, false],
  ["podcast", true, false, false],
  ["forward calls to dumbphone", true, true, false],
  ["sync txts/contacts", true, true, false],
  ["signal", true, true, false],
  ["whatsapp", true, true, false],
  ["unlimited calls/sms", true, true, true],
  ["1GB data", true, true, true],
  ["mp3 music", true, true, true],
  ["custom maps", true, true, true],
  ["rideshare", true, true, true],
  ["2 factor authentication", true, true, true],
];

/* Plan cards on phones: the frames' taglines (1557:1291). */
export const PH_PLAN_LINE = { dumb: "for the music streaming lovers", dumber: "our basic companion plan", dumbest: "for those ready to ditch their smartphone completely" };
/* Font faces for the 4-step look, and the warning icon the error lines use. */
export const PH_FONTS = (base: string) => `
@font-face{font-family:"Helvetica Now Text";src:url("${base}fonts/HelveticaNowText-Regular.woff2") format("woff2");font-weight:400;font-display:swap;}
@font-face{font-family:"Helvetica Now Text";src:url("${base}fonts/HelveticaNowText-Medium.woff2") format("woff2");font-weight:500;font-display:swap;}
@font-face{font-family:"Helvetica Now Text";src:url("${base}fonts/HelveticaNowText-Bold.woff2") format("woff2");font-weight:700;font-display:swap;}
@font-face{font-family:"Helvetica Now Text";src:url("${base}fonts/HelveticaNowText-ExtraBold.woff2") format("woff2");font-weight:800;font-display:swap;}
@font-face{font-family:"Helvetica Now Display";src:url("${base}fonts/HelveticaNowDisplay-Medium.woff2") format("woff2");font-weight:500;font-display:swap;}
@font-face{font-family:"Helvetica Now Display";src:url("${base}fonts/HelveticaNowDisplay-ExtraBold.woff2") format("woff2");font-weight:800;font-display:swap;}
@font-face{font-family:"Cheltenham";src:url("${base}fonts/Cheltenham-BoldExtraCondensed.woff2") format("woff2");font-weight:700;font-display:swap;}
:root{--ph-warning-icon:url("${phWarning}");}`;
