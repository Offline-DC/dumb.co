/**
 * The sections, in nav order: their addresses (dumb.co/<slug>), the label in
 * the sidebar and the phone's menu, and the window title they open under.
 */
/* label: the sidebar. The phone's menu shows the same words, lowercase;
   mlabel, where a row should read differently there.
   href: the row leaves dumb.co for that address, in a new tab (its nav isn't
   ours, so the site stays open behind it). */
export const NAV = [
  { key: "shop", slug: "shop", label: "Shop" },
  { key: "about", slug: "about", label: "About" },
  { key: "community", slug: "community", label: "Community" },
  { key: "press", slug: "press", label: "Press" },
  { key: "memories", slug: "memories", label: "Memories" },
  { key: "faq", slug: "faq", label: "FAQ", href: "https://help.dumb.co/" },
  { key: "contact", slug: "contact", label: "Contact" },
] as const satisfies readonly { key: string; slug: string; label: string; mlabel?: string; href?: string }[];

/* what a nav row's <a> needs: a section's own address, or a new tab.
   scripts/site.js leaves .external rows to the browser. */
export const navLink = (n: (typeof NAV)[number], base: string) =>
  "href" in n ? { href: n.href, target: "_blank", rel: "noopener" } : { href: `${base}${n.slug}` };

export type SectionKey = (typeof NAV)[number]["key"];

/* all lowercase (Jack, Oct 9: "Community.exe is community.exe") */
export const EXE: Record<SectionKey | "home", string> = {
  home: "flipoff.exe", about: "about.exe", shop: "shop.exe", community: "community.exe",
  press: "press.exe", memories: "memories.exe", faq: "faq.exe", contact: "contact.exe",
};

/* sections that draw their own edge-to-edge blocks */
export const BLEED: SectionKey[] = ["about", "press", "shop", "community", "contact"];
