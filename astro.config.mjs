// @ts-check
/**
 * dumb.co -- built by Astro into plain HTML, one file per page.
 *
 *   npm run dev        local server with hot reload
 *   npm run build      dist/, what GitHub Pages serves
 *
 * SITE_BASE is only for the preview, which lives under a sub-path:
 *   SITE_BASE=/dumb.co-redesign-preview/ npm run build
 *
 * build.format "file" writes /shop as shop.html, which GitHub Pages serves at
 * /shop with a 200 -- no redirect to /shop/, no 404 fallback.
 */
import { defineConfig } from "astro/config";
import { existsSync, readFileSync } from "node:fs";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import { LEGACY_ROUTES } from "./src/legacy/routes.ts";

const base = process.env.SITE_BASE || "/";
const site = process.env.SITE_URL || "https://dumb.co";
/* Dev server only: /__payments/* is passed through to offline-payments
   (VITE_PAYMENT_API_URL, the sandbox in .env.development.local), so /checkout
   and /thank-you call their own origin. That lets them work through an ngrok
   tunnel, whose host the payments API's CORS list doesn't know. Builds still
   call VITE_PAYMENT_API_URL directly. */
const envFile = (f) => existsSync(f) ? readFileSync(f, "utf8").match(/^VITE_PAYMENT_API_URL=(.*)$/m)?.[1]?.trim() : undefined;
const paymentsApi = (process.env.VITE_PAYMENT_API_URL || envFile(".env.development.local") || envFile(".env") || "https://offline-payments-cf16686ef076.herokuapp.com").replace(/\/$/, "");
/* Dev server only: /__twilio/* goes to offline-dc-twilio for dumb.co/slide's
   phone check, the same way. Only to PUBLIC_ORDER_API_URL as set for dev (the
   environment, or the .env files Vite reads in dev) -- never a production
   default: with it unset there's no /__twilio, and /slide says so on the page. */
const devEnv = (name) => process.env[name] || [".env.development.local", ".env.local", ".env.development", ".env"]
  .map((f) => (existsSync(f) ? readFileSync(f, "utf8").match(new RegExp(`^${name}=(.*)$`, "m"))?.[1]?.trim() : undefined))
  .find(Boolean);
const twilioApi = (devEnv("PUBLIC_ORDER_API_URL") || "").replace(/\/$/, "");
const hidden = new Set(LEGACY_ROUTES.filter((r) => r.sitemap === false).map((r) => r.path));

export default defineConfig({
  site,
  base,
  output: "static",
  trailingSlash: "never",
  build: { format: "file", inlineStylesheets: "always" },
  redirects: {
    // addresses the old site answered that now live elsewhere
    // targets carry the base, or on the preview they'd point at the domain root
    "/faqs": `${base}faq`,
    // ("/faq/videos" -> /faq is in 404.astro: as a file here it would make a
    // faq/ folder, and GitHub Pages answers /faq with that folder, not faq.html)
    "/phone": `${base}shop`,
    // the old Month Offline setup and support walkthroughs, retired Oct 2026
    "/setup": `${base}faq`,
    "/support": `${base}contact`,
  },
  integrations: [
    react({ include: ["**/legacy/**", "**/*.tsx"] }),
    // sitemap-index.xml is the one sitemap (robots.txt points at it): the
    // pages (sitemap-0.xml) and the products (src/pages/sitemap-products.xml.ts)
    sitemap({
      customSitemaps: [new URL(`${base}sitemap-products.xml`, site).href],
      filter: (page) => {
        const path = new URL(page).pathname.replace(base, "").replace(/^\/|\.html$/g, "");
        return !hidden.has(path) && !["faq", "faqs", "phone", "setup", "support", "404", "signin", "desktop", "desktop-signin", "order", "activate", "checkout",
          // "faq": a 301 to help.dumb.co/faq in Cloudflare; help.dumb.co has its own sitemap
          // noindex pages: listing them here too would tell Google two opposite things
          "mobile", "quiz",
          // hidden page, reached only by its address
          "secret",
          // the order confirmation: noindex, reached only from a Stripe payment
          "thank-you",
          // the Dumbphone Slide pre-order checkout: noindex, linked only by hand
          "slide"].includes(path);
      },
    }),
  ],
  vite: {
    // dev server only: let ngrok tunnels (npm run dev + ngrok http 4321) through
    server: {
      allowedHosts: [".ngrok-free.dev", ".ngrok-free.app", ".ngrok.app", ".ngrok.io"],
      proxy: {
        "/__payments": {
          target: paymentsApi,
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/__payments/, ""),
          // the API only sees a server-to-server call, so no browser Origin to vet
          configure: (proxy) => proxy.on("proxyReq", (req) => req.removeHeader("origin")),
        },
        ...(twilioApi ? {
          "/__twilio": {
            target: twilioApi,
            changeOrigin: true,
            rewrite: (p) => p.replace(/^\/__twilio/, ""),
            configure: (proxy) => proxy.on("proxyReq", (req) => req.removeHeader("origin")),
          },
        } : {}),
      },
    },
    resolve: {
      alias: { "@tabler/icons-react": "@tabler/icons-react/dist/esm/icons/index.mjs" },
    },
  },
});
