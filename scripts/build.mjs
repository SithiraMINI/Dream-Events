// Dream Events site build.
//
//   node scripts/build.mjs            build everything into dist/
//   node scripts/build.mjs --watch    rebuild on changes (used by `npm run dev`)
//
// What it does:
//   1. copies public/ (images, fonts, css, vendor) into dist/
//   2. bundles the browser code in src/app and src/scene with esbuild
//   3. renders every page in src/pages (and every blog post in src/content/blog)
//      with the shared layout, in English, Sinhala and Tamil
//   4. writes sitemap.xml, robots.txt and a translation report
//
// Translations: the build finds the visible text on each page and looks it up in
// src/i18n/si.json and src/i18n/ta.json (English text -> translation). Text with no
// translation stays in English and is listed in dist/_i18n-missing.json.

import { build as esbuild, context as esbuildContext } from "esbuild";
import crypto from "node:crypto";
import * as cheerio from "cheerio";
import { marked } from "marked";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src");
const OUT = path.join(ROOT, "dist");
const WATCH = process.argv.includes("--watch");

export const LANGS = [
  { code: "en", prefix: "", label: "English", short: "EN", locale: "en_GB" },
  { code: "si", prefix: "/si", label: "සිංහල", short: "සිං", locale: "si_LK" },
  { code: "ta", prefix: "/ta", label: "தமிழ்", short: "த", locale: "ta_LK" },
];

// ---------------------------------------------------------------------------
// environment & public config
// ---------------------------------------------------------------------------
function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}
loadEnvFile(path.join(ROOT, ".env.local"));
loadEnvFile(path.join(ROOT, ".env"));

const env = process.env;
const siteUrl = (
  env.SITE_URL ||
  (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : "") ||
  "https://dream-events.vercel.app"
).replace(/\/$/, "");

// Everything here ends up in the browser bundle: never put secrets in it.
export const publicConfig = {
  siteUrl,
  supabaseUrl: (env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, ""),
  supabaseKey: env.SUPABASE_ANON_KEY || env.SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "",
  payhere: Boolean(env.PAYHERE_MERCHANT_ID),
  payhereSandbox: env.PAYHERE_SANDBOX !== "false",
  googleReviewUrl: env.GOOGLE_REVIEW_URL || "",
  whatsapp: env.WHATSAPP_NUMBER || "94710710706",
  email: env.CONTACT_EMAIL || "dreammakerofc@gmail.com",
  bank: env.BANK_DETAILS || "",
};
const analytics = {
  vercel: env.VERCEL_ANALYTICS === "1" || env.VERCEL_ANALYTICS === "true",
  ga: env.GA_MEASUREMENT_ID || "",
};

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
const read = (p) => fs.readFileSync(p, "utf8");
const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

function walk(dir, ext) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p, ext));
    else if (!ext || p.endsWith(ext)) out.push(p);
  }
  return out.sort();
}

// "---\nkey: value\n---\nbody" front matter. Values may be JSON (arrays, objects, true/false, numbers).
function frontMatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { data: {}, body: text };
  const data = {};
  for (const line of m[1].split(/\r?\n/)) {
    const mm = line.match(/^([A-Za-z0-9_]+)\s*:\s*(.*)$/);
    if (!mm) continue;
    let v = mm[2].trim();
    if (/^[\[{]|^(true|false|null)$|^-?\d+(\.\d+)?$/.test(v)) {
      try {
        v = JSON.parse(v);
      } catch {
        /* keep as string */
      }
    } else v = v.replace(/^(['"])(.*)\1$/, "$2");
    data[mm[1]] = v;
  }
  return { data, body: text.slice(m[0].length) };
}

// ---------------------------------------------------------------------------
// translations
// ---------------------------------------------------------------------------
const BLOCK = new Set(
  "address,article,aside,blockquote,details,dialog,dd,div,dl,dt,fieldset,figcaption,figure,footer,form,h1,h2,h3,h4,h5,h6,header,hr,li,main,nav,ol,p,pre,section,table,ul,select,optgroup,textarea,img,svg,video,picture,canvas,iframe,input,label,button,tr,td,th,tbody,thead".split(
    ","
  )
);
const SKIP = new Set(["script", "style", "noscript", "template", "svg", "code", "pre", "textarea", "head", "title"]);
const TEXT_ATTRS = ["alt", "placeholder", "aria-label", "title", "data-label"];

export function normalise(html) {
  return String(html)
    .replace(/<br\s*\/?>/gi, "<br>")
    .replace(/\s+/g, " ")
    .replace(/&nbsp;/g, " ")
    .trim();
}
const hasWords = (s) => /\p{L}{2,}/u.test(String(s).replace(/<[^>]*>/g, ""));

function loadDict(code) {
  const file = path.join(SRC, "i18n", `${code}.json`);
  if (!fs.existsSync(file)) return new Map();
  const raw = JSON.parse(read(file));
  const map = new Map();
  for (const [k, v] of Object.entries(raw)) if (k !== "_note" && v) map.set(normalise(k), v);
  return map;
}

// Walk the DOM and call fn(el) on each translatable element: the highest element
// that holds text but no block-level children.
function eachTextBlock($, rootSel, fn) {
  const visit = (el) => {
    if (el.type !== "tag") return;
    const tag = el.name;
    if (SKIP.has(tag)) return;
    const $el = $(el);
    if ($el.attr("translate") === "no" || $el.is("[data-no-t]")) return;
    const kids = el.children || [];
    const hasBlockChild = $el.find("*").toArray().some((c) => BLOCK.has(c.name) && !(tag === "label" && c.name === "label"));
    const ownText = kids.some((c) => c.type === "text" && c.data.trim());
    if (!hasBlockChild && tag !== "select" && $el.text().trim() && (ownText || !BLOCK_ONLY_CONTAINERS.has(tag))) {
      fn(el);
      return;
    }
    kids.forEach(visit);
  };
  $(rootSel).each((_, el) => visit(el));
}
const BLOCK_ONLY_CONTAINERS = new Set(["html", "body", "main", "section", "div", "header", "footer", "nav", "ul", "ol", "dl", "form", "article", "aside", "figure", "fieldset", "table", "tbody", "thead", "tr", "optgroup"]);

const plain = (s) => s.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

function translateDom($, dict, missing, pageId) {
  const t = (s) => {
    const key = normalise(s);
    if (!hasWords(key)) return null;
    const hit = dict.get(key);
    if (hit) return hit;
    if (!missing.has(key)) missing.set(key, new Set());
    missing.get(key).add(pageId);
    return null;
  };
  eachTextBlock($, "body", (el) => {
    const $el = $(el);
    const tr = t($el.html());
    if (tr != null) $el.html(tr);
  });
  $("[" + TEXT_ATTRS.join("],[") + "]").each((_, el) => {
    const $el = $(el);
    if ($el.closest('[translate="no"]').length) return;
    for (const a of TEXT_ATTRS) {
      const v = $el.attr(a);
      if (!v) continue;
      const tr = t(v);
      if (tr != null) $el.attr(a, plain(tr));
    }
  });
  $("optgroup[label]").each((_, el) => {
    const tr = t($(el).attr("label"));
    if (tr != null) $(el).attr("label", plain(tr));
  });
  return t;
}

function collectMessages($, into, pageId) {
  const add = (s) => {
    const key = normalise(s);
    if (!hasWords(key)) return;
    if (!into.has(key)) into.set(key, new Set());
    into.get(key).add(pageId);
  };
  eachTextBlock($, "body", (el) => add($(el).html()));
  $("[" + TEXT_ATTRS.join("],[") + "]").each((_, el) => {
    if ($(el).closest('[translate="no"]').length) return;
    for (const a of TEXT_ATTRS) if ($(el).attr(a)) add($(el).attr(a));
  });
  $("optgroup[label]").each((_, el) => add($(el).attr("label")));
  return add;
}

// ---------------------------------------------------------------------------
// pages
// ---------------------------------------------------------------------------
const partial = (name) => read(path.join(SRC, "partials", `${name}.html`));

function loadPages() {
  const pages = [];
  for (const file of walk(path.join(SRC, "pages"), ".html")) {
    const rel = path.relative(path.join(SRC, "pages"), file).replace(/\\/g, "/");
    const { data, body } = frontMatter(read(file));
    let route = "/" + rel.replace(/\.html$/, "").replace(/(^|\/)index$/, "");
    if (route !== "/") route = route.replace(/\/$/, "");
    pages.push({ ...data, file: rel, route, out: rel, body });
  }
  // blog posts (markdown, English)
  const posts = [];
  for (const file of walk(path.join(SRC, "content", "blog"), ".md")) {
    const slug = path.basename(file, ".md");
    const { data, body } = frontMatter(read(file));
    if (data.draft) continue;
    posts.push({ slug, ...data, html: marked.parse(body) });
  }
  posts.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  return { pages, posts };
}

function postPage(post) {
  const date = new Date(post.date + "T00:00:00Z");
  const nice = date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const body = `
<main id="main" class="page">
  <article class="post">
    <header class="page-hero post-hero">
      <div class="shell narrow">
        <p class="eyebrow reveal"><a href="/blog">Ideas &amp; inspiration</a> · ${esc(post.category || "Planning")}</p>
        <h1 class="reveal d1">${esc(post.title)}</h1>
        <p class="lead reveal d2">${esc(post.excerpt || "")}</p>
        <p class="post-meta reveal d3"><time datetime="${esc(post.date)}">${nice}</time> · ${esc(post.read || "5 min read")} · Dream Events</p>
      </div>
    </header>
    ${post.cover ? `<figure class="shell post-cover reveal"><img src="${esc(post.cover)}" alt="${esc(post.coverAlt || "")}" /></figure>` : ""}
    <div class="shell narrow prose post-body">
      ${post.html}
    </div>
    <aside class="shell narrow post-cta glass reveal">
      <div>
        <p class="eyebrow">Planning something?</p>
        <h2>Let's make it <em>effortless.</em></h2>
        <p class="muted">Tell us the date and the feeling you want. We will take it from there.</p>
      </div>
      <div class="actions">
        <a class="button" href="/book">Book a consultation <span aria-hidden="true">↗</span></a>
        <a class="text-link" href="/planner">Open the planner</a>
      </div>
    </aside>
  </article>
  <script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.excerpt,
    datePublished: post.date,
    image: post.cover ? siteUrl + post.cover : undefined,
    author: { "@type": "Organization", name: "Dream Events" },
    publisher: { "@type": "Organization", name: "Dream Events", logo: { "@type": "ImageObject", url: siteUrl + "/assets/brand/icon-512.png" } },
    mainEntityOfPage: `${siteUrl}/blog/${post.slug}`,
  })}</script>
</main>`;
  return {
    title: `${post.title} | Dream Events`,
    description: post.excerpt,
    image: post.cover,
    scene: "ambient",
    nav: "plan",
    page: "post",
    i18n: false,
    ogType: "article",
    file: `blog/${post.slug}.md`,
    route: `/blog/${post.slug}`,
    out: `blog/${post.slug}.html`,
    body,
  };
}

function blogCards(posts, limit) {
  return posts
    .slice(0, limit || posts.length)
    .map(
      (p, i) => `
      <article class="post-card glass tilt reveal${i % 3 ? " d" + (i % 3) : ""}" data-tilt="5">
        <a href="/blog/${p.slug}" class="post-card-link">
          <div class="post-card-media"><img src="${esc((p.cover || "/assets/photos/a-10-md.webp").replace("-lg.", "-md."))}" alt="" loading="lazy" /></div>
          <div class="post-card-body">
            <p class="pkg-tier" translate="no">${esc(p.category || "Planning")}</p>
            <h3 translate="no">${esc(p.title)}</h3>
            <p class="muted" translate="no">${esc(p.excerpt || "")}</p>
            <span class="text-link">Read the guide <span aria-hidden="true">↗</span></span>
          </div>
        </a>
      </article>`
    )
    .join("");
}

function renderShell(page, lang) {
  const base = read(path.join(SRC, "layout", "base.html"));
  const scene = page.scene || "ambient";
  const head = [];
  const route = page.route;
  const prefix = lang.prefix;
  const canonical = siteUrl + (prefix + (route === "/" ? "/" : route) || "/");
  const image = page.image || "/assets/og/default.jpg";
  head.push(`<link rel="canonical" href="${canonical}" />`);
  if (page.i18n !== false && !page.noindex) {
    for (const l of LANGS) head.push(`<link rel="alternate" hreflang="${l.code}" href="${siteUrl}${l.prefix}${route === "/" && l.prefix ? "/" : route}" />`);
    head.push(`<link rel="alternate" hreflang="x-default" href="${siteUrl}${route}" />`);
  }
  if (page.noindex) head.push(`<meta name="robots" content="noindex" />`);
  head.push(
    `<meta property="og:type" content="${page.ogType || "website"}" />`,
    `<meta property="og:site_name" content="Dream Events" />`,
    `<meta property="og:locale" content="${lang.locale}" />`,
    `<meta property="og:url" content="${canonical}" />`,
    `<meta property="og:title" content="${esc(page.ogTitle || page.title)}" />`,
    `<meta property="og:description" content="${esc(page.description || "")}" />`,
    `<meta property="og:image" content="${siteUrl}${image}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`
  );
  if (scene !== "none") head.push(`<script src="${ASSET["/js/gpu.js"]}"></script>`, `<script type="module" src="${ASSET["/js/scene.js"]}"></script>`);
  if (analytics.vercel) head.push(`<script defer src="/_vercel/insights/script.js"></script>`);
  if (analytics.ga) head.push(`<script async src="https://www.googletagmanager.com/gtag/js?id=${esc(analytics.ga)}"></script><script src="${ASSET["/js/ga.js"]}" data-ga="${esc(analytics.ga)}"></script>`);

  const bodyAttrs = [`data-page="${esc(page.page || path.basename(page.file, ".html"))}"`];
  if (scene !== "none") bodyAttrs.push(`data-scene="${esc(scene)}"`);
  if (page.butterfly) bodyAttrs.push("data-hero-butterfly");
  if (page.bodyClass) bodyAttrs.push(`class="${esc(page.bodyClass)}"`);

  const extras = [];
  if (page.lightbox || scene === "home") extras.push(partial("lightbox"));
  if (page.chat !== false) extras.push(partial("chat"));

  return base
    .replace(CSS_LINKS, ASSET.css ? `<link rel="stylesheet" href="${ASSET.css}" />` : CSS_LINKS)
    .replace('src="/js/app.js"', `src="${ASSET["/js/app.js"]}"`)
    .replaceAll("{{siteUrl}}", siteUrl)
    .replace("{{lang}}", lang.code)
    .replace("{{title}}", esc(page.title || "Dream Events"))
    .replace("{{description}}", esc(page.description || ""))
    .replace("<!--@head-->", head.join("\n    "))
    .replace("{{bodyAttrs}}", bodyAttrs.join(" "))
    .replace("<!--@canvas-->", scene !== "none" ? '<canvas id="scene-canvas" aria-hidden="true"></canvas>' : "")
    .replace("<!--@welcome-->", scene === "home" ? partial("welcome") : "")
    .replace("<!--@header-->", page.header === false ? "" : partial("header"))
    .replace("<!--@content-->", page.body)
    .replace("<!--@footer-->", page.footer === false ? partial("footer-mini") : partial("footer"))
    .replace("<!--@extras-->", extras.join("\n"));
}

const LOCAL_PREFIXES = ["/assets", "/css", "/js", "/vendor", "/api", "/_vercel", "/si/", "/ta/", "/pitch-deck"];

function localiseLinks($, lang, enOnly) {
  if (!lang.prefix) return;
  $("a[href]").each((_, el) => {
    const $a = $(el);
    if ($a.attr("hreflang")) return; // language switcher
    const href = $a.attr("href");
    if (!href.startsWith("/") || href.startsWith("//")) return;
    if (LOCAL_PREFIXES.some((p) => href === p || href.startsWith(p + (p.endsWith("/") ? "" : "/")) || href.startsWith(p + "."))) return;
    const pathOnly = href.split(/[?#]/)[0];
    if (enOnly.has(pathOnly)) return;
    $a.attr("href", lang.prefix + (href === "/" ? "/" : href));
  });
  $("form[action^='/']").each((_, el) => {
    const a = $(el).attr("action");
    if (!a.startsWith("/api")) $(el).attr("action", lang.prefix + a);
  });
}

function langSwitcher(page, current) {
  const route = page.route;
  return LANGS.map((l) => {
    const href = page.i18n === false && l.code !== "en" ? `${l.prefix}/` : `${l.prefix}${route === "/" ? (l.prefix ? "/" : "/") : route}`;
    const cur = l.code === current.code ? ' aria-current="true"' : "";
    return `<a href="${href}" hreflang="${l.code}" lang="${l.code}"${cur} title="${l.label}" translate="no">${l.short}</a>`;
  }).join("");
}

async function renderAll() {
  const { pages, posts } = loadPages();
  const all = [...pages, ...posts.map(postPage)];
  const enOnly = new Set(all.filter((p) => p.i18n === false).map((p) => p.route));
  const dicts = Object.fromEntries(LANGS.filter((l) => l.code !== "en").map((l) => [l.code, loadDict(l.code)]));
  const messages = new Map();
  const missing = Object.fromEntries(Object.keys(dicts).map((c) => [c, new Map()]));
  const sitemap = [];

  for (const page of all) {
    // page-level substitutions
    page.body = page.body.replace("<!--@blog-cards-->", blogCards(posts)).replace("<!--@blog-latest-->", blogCards(posts, 3));

    for (const lang of LANGS) {
      if (page.i18n === false && lang.code !== "en") continue;
      const html = renderShell(page, lang);
      const $ = cheerio.load(html);

      // active nav
      if (page.nav) $(`[data-nav="${page.nav}"]`).attr("aria-current", "page");
      $("[data-lang-switch]").html(langSwitcher(page, lang));
      $("html").attr("dir", "ltr");

      if (lang.code === "en") {
        const add = collectMessages($, messages, page.route);
        add(page.title || "");
        add(page.description || "");
      } else {
        const t = translateDom($, dicts[lang.code], missing[lang.code], page.route);
        const tt = t(page.title || ""), td = t(page.description || "");
        const title = tt ? plain(tt) : page.title;
        const desc = td ? plain(td) : page.description;
        $("title").text(title);
        $('meta[name="description"]').attr("content", desc);
        $('meta[property="og:title"]').attr("content", title);
        $('meta[property="og:description"]').attr("content", desc);
      }
      localiseLinks($, lang, enOnly);

      const outFile = path.join(OUT, lang.prefix.replace(/^\//, ""), page.out);
      await fsp.mkdir(path.dirname(outFile), { recursive: true });
      await fsp.writeFile(outFile, "<!doctype html>\n" + $.html().replace(/^<!DOCTYPE html>\s*/i, ""));

      if (!page.noindex && page.route !== "/404") sitemap.push({ page, lang });
    }
  }

  // sitemap with hreflang
  const urls = sitemap
    .filter(({ lang }) => lang.code === "en")
    .map(({ page }) => {
      const loc = (l) => `${siteUrl}${l.prefix}${page.route === "/" ? "/" : page.route}`;
      const alts = page.i18n === false ? [] : LANGS.map((l) => `<xhtml:link rel="alternate" hreflang="${l.code}" href="${loc(l)}"/>`);
      const entries = (page.i18n === false ? [LANGS[0]] : LANGS).map((l) => `  <url><loc>${loc(l)}</loc>${alts.join("")}</url>`);
      return entries.join("\n");
    });
  await fsp.writeFile(
    path.join(OUT, "sitemap.xml"),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join("\n")}\n</urlset>\n`
  );
  await fsp.writeFile(
    path.join(OUT, "robots.txt"),
    `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /portal\nDisallow: /api/\n\nSitemap: ${siteUrl}/sitemap.xml\n`
  );

  // translation helpers: every English message, and what each language is missing
  const msgObj = Object.fromEntries([...messages].map(([k, v]) => [k, [...v].sort()]));
  await fsp.writeFile(path.join(OUT, "_i18n-messages.json"), JSON.stringify(msgObj, null, 1));
  const missObj = Object.fromEntries(Object.entries(missing).map(([c, m]) => [c, Object.fromEntries([...m].map(([k, v]) => [k, [...v].sort()]))]));
  await fsp.writeFile(path.join(OUT, "_i18n-missing.json"), JSON.stringify(missObj, null, 1));
  const counts = Object.entries(missObj).map(([c, m]) => `${c}: ${Object.keys(m).length} missing`).join(", ");
  console.log(`pages: ${all.length} × languages → ${sitemap.length} files · ${messages.size} messages · ${counts}`);
}

// ---------------------------------------------------------------------------
// javascript
// ---------------------------------------------------------------------------
// Fingerprinted names (app.js -> app-HASH.js) so browsers can cache them for a year.
const ASSET = { "/js/app.js": "/js/app.js", "/js/scene.js": "/js/scene.js", "/js/gpu.js": "/js/gpu.js", "/js/ga.js": "/js/ga.js", css: null };
const CSS_LINKS = `<link rel="stylesheet" href="/css/fonts.css" />
    <link rel="stylesheet" href="/css/site.css" />
    <link rel="stylesheet" href="/css/app.css" />`;

const jsOptions = {
  entryPoints: { app: path.join(SRC, "app", "main.js"), scene: path.join(SRC, "scene", "boot.js"), ga: path.join(SRC, "app", "ga.js") },
  outdir: path.join(OUT, "js"),
  bundle: true,
  splitting: true,
  format: "esm",
  target: "es2020",
  minify: !WATCH,
  sourcemap: WATCH ? "inline" : false,
  chunkNames: "chunks/[name]-[hash]",
  entryNames: WATCH ? "[name]" : "[name]-[hash]",
  metafile: true,
  legalComments: "none",
  define: { __DE_CONFIG__: JSON.stringify(publicConfig) },
  logLevel: "warning",
};

async function copyPublic() {
  await fsp.rm(OUT, { recursive: true, force: true });
  await fsp.cp(path.join(ROOT, "public"), OUT, { recursive: true });
}

async function main() {
  const t0 = Date.now();
  await copyPublic();
  if (WATCH) {
    await esbuild({ entryPoints: { gpu: path.join(SRC, "scene", "gpu.js") }, outdir: path.join(OUT, "js"), bundle: true, format: "iife", target: "es2020", logLevel: "warning" });
    const ctx = await esbuildContext(jsOptions);
    await ctx.rebuild();
    await renderAll();
    await ctx.watch();
    let timer = null;
    const again = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        try {
          await fsp.cp(path.join(ROOT, "public"), OUT, { recursive: true });
          await renderAll();
        } catch (e) {
          console.error(e);
        }
      }, 120);
    };
    for (const dir of ["pages", "partials", "layout", "content", "i18n"]) fs.watch(path.join(SRC, dir), { recursive: true }, again);
    fs.watch(path.join(ROOT, "public"), { recursive: true }, again);
    console.log("watching for changes…");
    return;
  }
  const js = await esbuild(jsOptions);
  // the GPU check runs in <head> before the first paint, so it is a plain script on its own
  const gpu = await esbuild({ entryPoints: { gpu: path.join(SRC, "scene", "gpu.js") }, outdir: path.join(OUT, "js"), entryNames: "[name]-[hash]", bundle: true, format: "iife", target: "es2020", minify: true, metafile: true, legalComments: "none", logLevel: "warning" });
  js.metafile.outputs = { ...js.metafile.outputs, ...gpu.metafile.outputs };
  for (const [file, info] of Object.entries(js.metafile.outputs)) {
    if (!info.entryPoint) continue;
    const name = path.basename(file).replace(/-[A-Z0-9]+\.js$/, ".js");
    ASSET[`/js/${name}`] = "/js/" + path.relative(path.join(OUT, "js"), file).split(path.sep).join("/");
  }
  // one minified stylesheet instead of three
  const css = await esbuild({
    stdin: { contents: '@import "./fonts.css";\n@import "./site.css";\n@import "./app.css";\n', resolveDir: path.join(ROOT, "public", "css"), loader: "css", sourcefile: "main.css" },
    bundle: true,
    minify: true,
    write: false,
    external: ["*.woff2", "*.png", "*.webp", "*.jpg", "*.svg"],
    target: ["chrome100", "safari15", "firefox100"],
    logLevel: "warning",
  });
  const cssText = css.outputFiles[0].text;
  const cssName = `main-${crypto.createHash("sha256").update(cssText).digest("hex").slice(0, 10)}.css`;
  await fsp.writeFile(path.join(OUT, "css", cssName), cssText);
  ASSET.css = `/css/${cssName}`;
  await renderAll();
  console.log(`built in ${((Date.now() - t0) / 1000).toFixed(1)}s → dist/ (supabase: ${publicConfig.supabaseUrl ? "on" : "off"}, payhere: ${publicConfig.payhere ? "on" : "off"})`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
