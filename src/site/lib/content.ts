/**
 * The site's editable content: src/content/*.json, which Pages CMS edits
 * (forms in /.pages.yml). Read once at build time; nothing here runs in a
 * visitor's browser.
 *
 * Nothing in here should make a build fail over content. Someone editing in
 * the CMS can't see a build log, and a failed build means their edit silently
 * never appears. So:
 *   - a field that is missing or the wrong type falls back to the shipped
 *     value in DEFAULTS (for the few the page can't do without) or to empty
 *     (everything else just doesn't render);
 *   - a press item or memory photo whose image file isn't there is skipped,
 *     with a warning in the build output;
 *   - the checkout link is only ever an https URL, or the default.
 */
import type { ImageMetadata } from "astro";
import homeJson from "../../content/home.json";
import aboutJson from "../../content/about.json";
import shopJson from "../../content/shop.json";
import communityJson from "../../content/community.json";
import settingsJson from "../../content/settings.json";
import pressJson from "../../content/press.json";
import memoriesJson from "../../content/memories.json";
import faqJson from "../../content/faq.json";

type Obj = Record<string, unknown>;

const DEFAULTS: Record<string, string> = {
  "shop.checkout_url": "https://buy.stripe.com/7sY9AM7pK6706DxgJ28N21d",
  "shop.buy_button": "buy new",
  "shop.buy_refurbished_button": "buy refurbished",
  "shop.buy_secret_button": "buy secret",
  "shop.gift_button": "gift a dumbphone",
  "shop.irl_button": "buy IRL",
  "shop.product_name": "dumbphone 2",
  "settings.support_email": "support@dumb.co",
  "settings.site_description":
    "Buy the \"world's best dumb phone\" for only $45 ($30 refurbished), with free shipping. The dumbphone 2 syncs w/ ur smartphone --contacts, messages, Rideshare, Maps.",
  "settings.org_description":
    "dumb.co makes the dumbphone 2, a $45 companion phone that syncs with your smartphone for texts, calls, maps and rideshare, without the doomscroll. Founded in Washington, DC in 2025, out of Month Offline, a 30-day smartphone-free challenge.",
  "settings.share_title": "dumb.co - Dumbphone 2",
  "press.heading": "Press",
  "memories.heading": "Memories",
  "home.button": "shop dumbphone 2 →",
  "faq.heading": "FAQ",
  "faq.general_tab": "General",
  "faq.tech_tab": "Tech Help",
  "faq.videos_tab": "Phone Demo",
};

export const warnings: string[] = [];

const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});

function text(d: Obj, key: string, file?: string): string {
  let v = d[key];
  if (typeof v === "number") v = String(v);
  if (typeof v === "string" && v.trim()) return v.trim();
  return file ? DEFAULTS[`${file}.${key}`] ?? "" : "";
}
const items = (d: Obj, key: string): unknown[] =>
  Array.isArray(d[key]) ? (d[key] as unknown[]).filter((x) => x != null) : [];
const objs = (d: Obj, key: string): Obj[] =>
  items(d, key).filter((x) => x && typeof x === "object").map((x) => x as Obj);
const strings = (d: Obj, key: string): string[] =>
  items(d, key).map((x) => String(x).trim()).filter(Boolean);
const hidden = (x: Obj) => x.hidden === true || x.hidden === "true";

export function link(v: string): string {
  v = (v || "").trim();
  if (/^(https?:\/\/|mailto:|tel:)\S+$/i.test(v)) return v;
  if (/^[\w.-]+\.[a-z]{2,}(\/\S*)?$/i.test(v)) return "https://" + v;
  return "";
}
export const slugify = (v: string) =>
  v.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
export function vimeoId(v: string): string | null {
  const m = (v || "").trim().match(/(?:vimeo\.com\/(?:video\/)?)?(\d{5,})/);
  return m ? m[1] : null;
}

/* ---- images uploaded through the CMS, matched by file name ---------------
   The CMS stores the path it uploaded to ("/src/Press/images/bi.jpg"); a
   hand-edited file might give just the name. Matched ignoring case: a Mac
   doesn't care about case, the Linux build server does. */
const PRESS_IMAGES = import.meta.glob<{ default: ImageMetadata | string }>(
  "/src/Press/images/*.{jpg,jpeg,png,webp,avif,gif,svg,JPG,JPEG,PNG,WEBP,AVIF}",
  { eager: true },
);
const MEMORY_IMAGES = import.meta.glob<{ default: ImageMetadata }>(
  "/src/site/assets/memories/*.{jpg,jpeg,png,webp,avif,JPG,JPEG,PNG,WEBP}",
  { eager: true },
);
function findImage<T>(path: unknown, table: Record<string, { default: T }>): T | null {
  if (typeof path !== "string" || !path.trim()) return null;
  const want = path.trim().split("/").pop()!.toLowerCase();
  for (const [k, mod] of Object.entries(table)) {
    if (k.split("/").pop()!.toLowerCase() === want) return mod.default;
  }
  return null;
}

/* ------------------------------------------------------------------ copy */
const home = obj(homeJson), about = obj(aboutJson), shop = obj(shopJson);
const community = obj(communityJson), settings = obj(settingsJson);
const press = obj(pressJson), memories = obj(memoriesJson), faq = obj(faqJson);

const pick = (d: Obj, file: string, keys: string[]) =>
  Object.fromEntries(keys.map((k) => [k, text(d, k, file)])) as Record<string, string>;

const checkoutCms = text(shop, "checkout_url");
/* On `npm run dev` the buy buttons open this machine's /checkout instead of
   the live dumb.co one, so checkout changes can be tried end to end. Builds
   (preview and live) keep the CMS address untouched. */
const checkoutLive = /^https:\/\/\S+$/.test(checkoutCms) ? checkoutCms : DEFAULTS["shop.checkout_url"];
const checkout = import.meta.env.DEV
  ? checkoutLive.replace(/^https:\/\/(www\.)?dumb\.co\/checkout(?=[/?#]|$)/, `${import.meta.env.BASE_URL.replace(/\/?$/, "/")}checkout`)
  : checkoutLive;
const irl = text(shop, "irl_url");

export const COPY = {
  site: pick(settings, "settings", ["site_description", "org_description", "share_title", "share_image_alt"]),
  /* each page's <title> and description, for Google and link previews */
  pages: Object.fromEntries(
    ["home", "shop", "about", "community", "press", "memories", "faq", "contact"].map((k) => {
      const pg = obj(obj(settings.pages)[k]);
      return [k, {
        title: text(pg, "title") || (k === "home" ? "dumb.co" : `${k} - dumb.co`),
        description: text(pg, "description") || text(settings, "site_description", "settings"),
      }];
    }),
  ) as Record<string, { title: string; description: string }>,
  home: pick(home, "home", ["headline", "body", "button", "intro_heading", "intro"]),
  about: pick(about, "about", ["heading", "body", "more_heading", "more", "sign_off"]),
  shop: {
    ...pick(shop, "shop", [
      "product_name", "heading", "hero_sub", "buy_button", "buy_refurbished_button", "buy_secret_button", "gift_button", "price", "refurbished_price", "plan_line",
      "included_title", "essentials_title",
      "specs_title", "specs_intro", "plans_title", "plans_sub", "plans_note",
      "quiz_button", "reviews_heading", "more_heading", "more", "end_heading", "end_line",
    ]),
    checkout_url: checkout,
    irl_button: text(shop, "irl_button", "shop"),
    irl_url: /^https:\/\/\S+$/.test(irl) ? irl : "",
    hero_lines: strings(shop, "hero_lines"),
    highlights: strings(shop, "highlights"),
    included: strings(shop, "included"),
    essentials: strings(shop, "essentials"),
    specs: objs(shop, "specs")
      .map((x) => ({ label: text(x, "label"), value: text(x, "value") }))
      .filter((x) => x.label),
  },
  community: {
    ...pick(community, "community", [
      "heading", "lede", "more_heading", "more_intro", "more_outro", "footer_text", "footer_email",
    ]),
    programs: objs(community, "programs")
      .filter((x) => !hidden(x) && text(x, "name"))
      .map((x) => ({
        name: text(x, "name"),
        sub: text(x, "sub"),
        body: text(x, "body"),
        link_label: text(x, "link_label"),
        link_url: link(text(x, "link_url")),
      })),
  },
  contact: {
    ...pick(settings, "settings", [
      "support_email", "support_phone", "contact_heading", "contact_sub", "support_heading",
      "support_tagline", "contact_more_heading", "contact_more", "social_line",
    ]),
    hours: objs(settings, "hours")
      .map((x) => ({ days: text(x, "days"), hours: text(x, "hours") }))
      .filter((x) => x.days || x.hours),
  },
  press: pick(press, "press", ["heading", "sub", "contact_email", "more_heading", "more"]),
  memories: pick(memories, "memories", ["heading", "sub", "more_heading"]),
  faq: {
    ...pick(faq, "faq", ["heading", "sub", "more_heading", "general_tab", "tech_tab", "videos_tab", "more_outro"]),
    questions: objs(faq, "questions")
      .filter((x) => !hidden(x) && text(x, "question") && text(x, "answer"))
      .map((x) => ({
        question: text(x, "question"),
        answer: text(x, "answer"),
        category: text(x, "category").toLowerCase() === "tech" ? "tech" : "general",
        group: text(x, "group").toLowerCase(),
        /* the address of the question (dumb.co/faq#slug), shareable; the
           CMS can pin one so an address keeps working after a rewording */
        slug: text(x, "slug") || slugify(text(x, "question")),
      })),
    videos: objs(faq, "videos")
      .map((x) => ({ title: text(x, "title"), vimeoId: vimeoId(text(x, "link")) }))
      .filter((x): x is { title: string; vimeoId: string } => !!(x.title && x.vimeoId)),
  },
};

/* ----------------------------------------------------------------- press */
export type PressItem = {
  id: string; title: string; source: string; href: string; alt: string;
  image: ImageMetadata | string;
};
export const PRESS_ITEMS: PressItem[] = (() => {
  const out: PressItem[] = [];
  const seen = new Set<string>();
  for (const x of objs(press, "items")) {
    if (hidden(x)) continue;
    const title = text(x, "title"), href = link(text(x, "link"));
    const image = findImage(x.image, PRESS_IMAGES);
    if (!title || !href || !image) {
      warnings.push(`press: skipped ${title || JSON.stringify(x)} (${
        !title ? "no title" : !href ? "no usable link" : `image not found: ${x.image}`})`);
      continue;
    }
    let id = text(x, "id") || title.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "");
    while (seen.has(id)) id += "-2";
    seen.add(id);
    const source = text(x, "source");
    out.push({ id, title, source, href, image, alt: text(x, "alt") || source || title });
  }
  return out;
})();

/* -------------------------------------------------------------- memories */
export type MemoryEvent = {
  name: string; when: string; where: string; blurb: string; vimeoId: string | null;
  photos: { image: ImageMetadata; caption: string; alt: string }[];
};
export const MEMORY_EVENTS: MemoryEvent[] = objs(memories, "events")
  .filter((x) => !hidden(x) && text(x, "name"))
  .map((x) => ({
    name: text(x, "name"),
    when: text(x, "when"),
    where: text(x, "where"),
    blurb: text(x, "blurb"),
    vimeoId: vimeoId(text(x, "video")),
    photos: objs(x, "photos").flatMap((ph) => {
      const image = findImage(ph.image, MEMORY_IMAGES);
      if (!image) {
        warnings.push(`memories: ${text(x, "name")}: photo not found: ${ph.image}`);
        return [];
      }
      const caption = text(ph, "caption");
      return [{ image, caption, alt: text(ph, "alt") || caption || text(x, "name") }];
    }),
  }));

if (warnings.length && typeof process !== "undefined" && !(globalThis as Obj).__contentWarned) {
  (globalThis as Obj).__contentWarned = true;
  console.warn("\n  content (src/content/*.json):\n" + warnings.map((w) => "    " + w).join("\n") + "\n");
}
