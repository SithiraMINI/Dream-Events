// Shared helpers for the serverless functions in /api.
// Files and folders starting with "_" are not exposed as URLs by Vercel.
import crypto from "node:crypto";

const env = process.env;

export function config() {
  return {
    supabaseUrl: (env.SUPABASE_URL || "").replace(/\/$/, ""),
    serviceKey: env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || "",
    merchantId: env.PAYHERE_MERCHANT_ID || "",
    merchantSecret: env.PAYHERE_MERCHANT_SECRET || "",
    sandbox: env.PAYHERE_SANDBOX !== "false",
    siteUrl: (env.SITE_URL || (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : "")).replace(/\/$/, ""),
  };
}

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export const fail = (code, status = 400) => json({ error: code }, status);

/** Talk to Supabase with the service key (bypasses row level security — server only). */
export async function sb(path, { method = "GET", body, prefer } = {}) {
  const { supabaseUrl, serviceKey } = config();
  if (!supabaseUrl || !serviceKey) throw new Error("Supabase is not configured on the server");
  const headers = { apikey: serviceKey, "Content-Type": "application/json" };
  // legacy JWT keys also go in the Authorization header; new sb_secret_ keys do not
  if (serviceKey.startsWith("eyJ")) headers.Authorization = `Bearer ${serviceKey}`;
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${supabaseUrl}/rest/v1/${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const err = new Error(`Supabase ${res.status}: ${data?.message || text}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const md5 = (s) => crypto.createHash("md5").update(s).digest("hex").toUpperCase();

/** PayHere formats amounts with two decimals and no thousands separator. */
export const amount2 = (n) => Number(n).toFixed(2);

export function checkoutHash({ merchantId, merchantSecret }, orderId, amount, currency) {
  return md5(merchantId + orderId + amount2(amount) + currency + md5(merchantSecret));
}

export function notifySignature({ merchantId, merchantSecret }, p) {
  return md5(merchantId + p.order_id + p.payhere_amount + p.payhere_currency + p.status_code + md5(merchantSecret));
}

export const isUuid = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ""));

export async function readBody(request) {
  const type = request.headers.get("content-type") || "";
  if (type.includes("application/json")) return request.json().catch(() => ({}));
  const text = await request.text();
  return Object.fromEntries(new URLSearchParams(text));
}

export function splitName(full) {
  const parts = String(full || "Guest").trim().split(/\s+/);
  return { first: parts[0].slice(0, 50), last: (parts.slice(1).join(" ") || "-").slice(0, 50) };
}
