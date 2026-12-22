/**
 * Turning CMS text into markup, at build time. Everything a CMS user types is
 * escaped; on top of that there are a few bits of formatting, because the
 * copy already uses them:
 *   **bold** (and ***bold***)
 *   [words](https://...)   a link; [words](plans) opens the plans drawer
 *   [words](/faq)          a link to another section of the site (/shop,
 *                          /faq#a-question ...); it opens in the window
 *                          without a page load, like the nav
 *   a line break           stays a line break; a blank line starts a paragraph
 *   ### words              (paras only) a paragraph whose first line starts
 *                          with ### -- that line is a small heading (h3)
 *
 * These return HTML strings for Astro's set:html. They mirror what the
 * prototype's esc()/lines()/rich()/paras() produced, so the pages read the
 * same as before.
 */
import { NAV } from "../nav";

const BASE = import.meta.env.BASE_URL.replace(/\/?$/, "/");
const SLUG_KEY: Record<string, string> = Object.fromEntries(NAV.map((n) => [n.slug, n.key]));

export const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export const lines = (s: unknown) => esc(s).replace(/\n/g, "<br/>");

export function rich(s: unknown): string {
  return autolink(esc(s)
    .replace(/\*\*\*(.+?)\*\*\*/g, "<b>$1</b>")
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, t: string, u: string) => {
      if (u === "plans") return `<a href="#" onclick="event.preventDefault(); showPlans();">${t}</a>`;
      const raw = u.replace(/&amp;/g, "&");
      if (/^(mailto|tel):/i.test(raw)) return `<a href="${u}">${t}</a>`;
      if (/^https?:\/\//i.test(raw)) return `<a href="${u}" target="_blank" rel="noopener">${t}</a>`;
      /* a page of this site: /shop, /faq#slug, / (home). data-go lets
         site.js open the section in place instead of loading a page */
      const own = raw.match(/^\/([a-z0-9-]*)\/?(#[\w-]+)?$/i);
      if (own) {
        const slug = own[1].toLowerCase(), hash = own[2] || "", key = SLUG_KEY[slug];
        return `<a href="${BASE}${slug}${hash}"${key ? ` data-go="${key}"` : ""}>${t}</a>`;
      }
      return t;
    })
    .replace(/\n/g, "<br/>"));
}
/* Anything that reads as an address is a link, even when an editor typed it
   bare (Jack, Oct 14: "if there is a link it must be clickable"): emails,
   http(s) URLs, dumb.co/paths and US phone numbers. Text already inside an
   <a> is left alone. The bare brand name "dumb.co" is a name, not a link. */
export function autolink(h: string): string {
  return h.split(/(<a\b[^>]*>[\s\S]*?<\/a>)/i).map((part, i) => {
    if (i % 2) return part;                                  // an existing link
    return part
      .replace(/(^|[^\w@"'=/])((?:https?:\/\/)[^\s<"']+?)([.,;:)!?]*)(?=$|[\s<])/g,
        (_m, pre, url, tail) => `${pre}<a href="${url}" target="_blank" rel="noopener">${url}</a>${tail}`)
      .replace(/(^|[^\w@"'=/.])(dumb\.co\/[\w\/-]+)/gi,
        (_m, pre, url) => `${pre}<a href="https://${url}" target="_blank" rel="noopener">${url}</a>`)
      .replace(/(^|[^\w@"'=/.])([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g,
        (_m, pre, mail) => `${pre}<a href="mailto:${mail}">${mail}</a>`)
      .replace(/(^|[^\w"'=/])(\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4})(?=$|[^\d])/g,
        (_m, pre, tel) => `${pre}<a href="tel:${tel.replace(/\D/g, "")}">${tel}</a>`);
  }).join("");
}

export const paras = (s: unknown, cls?: string) =>
  String(s || "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
    .map((p) => {
      const h = p.match(/^###\s+(.+?)\s*(?:\n([\s\S]*))?$/);
      if (!h) return `<p${cls ? ` class="${cls}"` : ""}>${rich(p)}</p>`;
      return `<h3>${rich(h[1])}</h3>` + (h[2] && h[2].trim() ? `<p${cls ? ` class="${cls}"` : ""}>${rich(h[2].trim())}</p>` : "");
    }).join("");

export const starRow = (n: number) =>
  `<span class="stars">${"★".repeat(n)}${"☆".repeat(5 - n)}</span>`;

/* ---- confetti --------------------------------------------------------------
   Deterministic pseudo-random dot fields, so every build lays them out
   identically. avoid = [l,t,w,h] in %, a zone (or zones) to keep clear. Same
   generator the prototype ran in the browser, so the dots land where they
   always have. */
const DOT_SIZE = 12;
const DOT_COLORS = ["var(--orange)", "var(--blue)", "var(--pink)", "var(--white)", "var(--black)", "var(--yellow)"];
export function makeDots(count: number, seed: number, avoid?: number[] | number[][]): string {
  let s = (seed * 2654435761) % 2147483647;
  const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const out: string[] = [];
  const zones: number[][] = !avoid ? [] : Array.isArray(avoid[0]) ? (avoid as number[][]) : [avoid as number[]];
  let guard = 0;
  while (out.length < count && guard++ < count * 60) {
    const l = 1 + rnd() * 95, t = 1 + rnd() * 94;
    if (zones.some((z) => l > z[0] && l < z[0] + z[2] && t > z[1] && t < z[1] + z[3])) continue;
    const c = DOT_COLORS[Math.floor(rnd() * DOT_COLORS.length)];
    out.push(`<i style="left:${l.toFixed(1)}%;top:${t.toFixed(1)}%;width:${DOT_SIZE}px;height:${DOT_SIZE}px;background:${c};"></i>`);
  }
  return out.join("");
}
export const DOTS_EDGE = () => makeDots(18, 11, [0, 0, 62, 58]);
export const DOTS_SHOP = () => makeDots(18, 11, [0, 0, 62, 100]);
export const DOTS_SHOP_NARROW = () => makeDots(14, 11, [[0, 0, 100, 45], [0, 62, 100, 38]]);
export const DOTS_SHOP_END = () => makeDots(12, 5, [0, 0, 72, 100]);
export const DOTS_PAGE = () => makeDots(46, 3, [[0, 0, 46, 20], [0, 70, 100, 30]]);
