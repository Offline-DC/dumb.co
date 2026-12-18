/* The 4-step checkout's script (flow.js), inlined into a page with the
   page's settings: <script is:inline set:html={checkoutScript(cfg, page)}>.
   Inline, as the script always was: it runs as the page is read, with
   Stripe.js (loaded in <head>) already there. cfg becomes CFG; page is the
   page's own code, which calls createCheckoutFlow (default: /checkout's
   plain call). */
import flowJs from "./flow.js?raw";

export function checkoutScript(cfg: Record<string, unknown>, page = "createCheckoutFlow(CFG);"): string {
  // JSON in a <script>: nothing in it may close the tag or end a JS line
  const json = JSON.stringify(cfg).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  return `(() => {\nconst CFG = ${json};\n${flowJs}\n${page}\n})();`;
}
