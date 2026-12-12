// Local preview server that behaves like Vercel for this site:
// clean URLs, the rewrites, redirects and headers from vercel.json, and the /api functions.
//
//   node scripts/serve.mjs [port]
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");
const PORT = Number(process.argv[2] || process.env.PORT || 8090);

for (const f of [".env.local", ".env"]) {
  const p = path.join(ROOT, f);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}

const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
const toRegex = (source) => {
  const params = [];
  const re = source.replace(/:(\w+)(\*)?/g, (_, name, star) => {
    params.push(name);
    return star ? "(.*)" : "([^/]+)";
  });
  return { re: new RegExp("^" + re + "$"), params };
};
const rewrites = (vercel.rewrites || []).map((r) => ({ ...r, ...toRegex(r.source) }));
const redirects = (vercel.redirects || []).map((r) => ({ ...r, ...toRegex(r.source) }));
const headerRules = (vercel.headers || []).map((r) => ({ ...r, ...toRegex(r.source) }));

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".xml": "application/xml",
  ".txt": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".mp4": "video/mp4",
  ".ico": "image/x-icon",
};

function fill(dest, m, params) {
  let out = dest;
  params.forEach((p, i) => (out = out.replace(new RegExp(":" + p + "\\*?", "g"), m[i + 1])));
  return out;
}

function resolveFile(p) {
  const clean = decodeURIComponent(p).replace(/\/+$/, "") || "/";
  const candidates = clean === "/" ? ["index.html"] : [clean.slice(1), clean.slice(1) + ".html", path.join(clean.slice(1), "index.html")];
  for (const c of candidates) {
    const f = path.join(DIST, c);
    if (!f.startsWith(DIST)) return null;
    if (fs.existsSync(f) && fs.statSync(f).isFile()) return f;
  }
  return null;
}

function applyHeaders(res, pathname) {
  for (const rule of headerRules) {
    if (!rule.re.test(pathname)) continue;
    for (const { key, value } of rule.headers) {
      let v = value;
      // allow the local Supabase in the content security policy
      if (key === "Content-Security-Policy" && process.env.SUPABASE_URL) {
        const origin = new URL(process.env.SUPABASE_URL).origin;
        v = v.replace("connect-src 'self'", `connect-src 'self' ${origin} ${origin.replace(/^http/, "ws")}`).replace("img-src 'self'", `img-src 'self' ${origin}`);
        if (process.env.PAYHERE_SANDBOX !== "false") v = v.replace("form-action 'self'", "form-action 'self' http://127.0.0.1:" + PORT);
      }
      res.setHeader(key, v);
    }
  }
}

async function handleApi(req, res, pathname) {
  const file = path.join(ROOT, pathname.replace(/^\//, "") + ".js");
  if (!file.startsWith(path.join(ROOT, "api")) || !fs.existsSync(file)) {
    res.writeHead(404).end("Not found");
    return;
  }
  const mod = await import(pathToFileURL(file).href + "?t=" + fs.statSync(file).mtimeMs);
  const handler = mod[req.method] || mod.default?.fetch;
  if (!handler) {
    res.writeHead(405).end("Method not allowed");
    return;
  }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const url = `http://${req.headers.host}${req.url}`;
  const request = new Request(url, { method: req.method, headers: req.headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : body });
  try {
    const response = await handler(request);
    res.statusCode = response.status;
    response.headers.forEach((v, k) => res.setHeader(k, v));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (err) {
    console.error(err);
    res.writeHead(500).end("Server error");
  }
}

// A local stand-in for PayHere's checkout page, so payments can be tested end to end
// without a merchant account. It exists only in this preview server (never deployed).
async function fakePayHere(req, res, u) {
  const crypto = await import("node:crypto");
  const md5 = (s) => crypto.createHash("md5").update(s).digest("hex").toUpperCase();
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const p = Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString()));
  const secret = process.env.PAYHERE_MERCHANT_SECRET || "";
  if (req.method === "POST" && !p.__result) {
    const expected = md5(p.merchant_id + p.order_id + p.amount + p.currency + md5(secret));
    const ok = expected === p.hash;
    const hidden = Object.entries(p).map(([k, v]) => `<input type="hidden" name="${k}" value="${String(v).replace(/"/g, "&quot;")}">`).join("");
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><title>PayHere (local test)</title><body style="font:16px system-ui;max-width:520px;margin:60px auto">
      <h1>PayHere — local test checkout</h1><p>${p.items}</p><p><b>${p.currency} ${p.amount}</b> · order ${p.order_id}</p>
      <p>Hash check: <b id="hash">${ok ? "valid" : "INVALID"}</b></p>
      <form method="post">${hidden}<button name="__result" value="2" id="pay-ok">Pay successfully</button> <button name="__result" value="-2" id="pay-fail">Fail</button></form>
      <p><a href="${p.cancel_url}" id="pay-cancel">Cancel and return</a></p></body>`);
    return;
  }
  if (req.method === "POST" && p.__result) {
    const n = { merchant_id: p.merchant_id, order_id: p.order_id, payment_id: "TEST" + Date.now(), payhere_amount: p.amount, payhere_currency: p.currency, status_code: p.__result, method: "TEST", status_message: "local test" };
    n.md5sig = md5(n.merchant_id + n.order_id + n.payhere_amount + n.payhere_currency + n.status_code + md5(secret));
    await fetch(`http://127.0.0.1:${PORT}/api/payhere/notify`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(n) });
    res.writeHead(303, { Location: p.__result === "2" ? p.return_url : p.cancel_url }).end();
    return;
  }
  res.writeHead(405).end();
}

http
  .createServer(async (req, res) => {
    const u = new URL(req.url, "http://localhost");
    let pathname = u.pathname;
    if (pathname.startsWith("/api/")) return handleApi(req, res, pathname);
    if (pathname === "/__payhere-sandbox") return fakePayHere(req, res, u);

    for (const r of redirects) {
      const m = pathname.match(r.re);
      if (m) {
        res.writeHead(r.permanent ? 308 : 307, { Location: fill(r.destination, m, r.params) + u.search }).end();
        return;
      }
    }
    // clean URLs: /story.html -> /story
    if (pathname.endsWith(".html") && pathname !== "/pitch-deck.html") {
      res.writeHead(308, { Location: pathname.replace(/(index)?\.html$/, "") + u.search }).end();
      return;
    }
    let file = resolveFile(pathname);
    if (!file) {
      for (const r of rewrites) {
        const m = pathname.match(r.re);
        if (m) {
          file = resolveFile(fill(r.destination, m, r.params));
          if (file) break;
        }
      }
    }
    applyHeaders(res, pathname);
    if (!file) {
      const lang = pathname.match(/^\/(si|ta)\//)?.[1];
      const nf = resolveFile(lang ? `/${lang}/404` : "/404");
      res.writeHead(404, { "Content-Type": TYPES[".html"] });
      res.end(nf ? fs.readFileSync(nf) : "Not found");
      return;
    }
    const ext = path.extname(file);
    const stat = fs.statSync(file);
    res.setHeader("Content-Type", TYPES[ext] || "application/octet-stream");
    res.setHeader("Cache-Control", "no-store");
    const range = req.headers.range;
    if (range && ext === ".mp4") {
      const [s, e] = range.replace("bytes=", "").split("-");
      const start = Number(s);
      const end = e ? Number(e) : stat.size - 1;
      res.writeHead(206, { "Content-Range": `bytes ${start}-${end}/${stat.size}`, "Accept-Ranges": "bytes", "Content-Length": end - start + 1 });
      fs.createReadStream(file, { start, end }).pipe(res);
      return;
    }
    res.setHeader("Content-Length", stat.size);
    fs.createReadStream(file).pipe(res);
  })
  .listen(PORT, () => console.log(`Dream Events preview: http://127.0.0.1:${PORT}`));
