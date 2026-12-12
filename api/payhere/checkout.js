// POST /api/payhere/checkout
// Body: { kind: "deposit" | "balance", token }          (booking payments; token = the booking's private pay token)
//    or { kind: "tickets", order_id, token }             (ticket orders; token = the order's access token)
// Returns the fields for a PayHere checkout form. The amount is always worked out here, never taken from the browser.
import crypto from "node:crypto";
import { amount2, checkoutHash, config, fail, isUuid, json, readBody, sb, splitName } from "../_lib/server.js";

export async function POST(request) {
  const cfg = config();
  if (!cfg.merchantId || !cfg.merchantSecret) return fail("payments_not_configured", 503);
  const body = await readBody(request);
  const kind = body.kind;
  const lang = ["si", "ta"].includes(body.lang) ? body.lang : "en";
  const prefix = lang === "en" ? "" : `/${lang}`;
  const site = cfg.siteUrl || new URL(request.url).origin;
  if (!isUuid(body.token)) return fail("invalid_token");

  let amount = 0;
  let item = "";
  let customer = {};
  let ref = "";
  let payment = {};

  try {
    if (kind === "deposit" || kind === "balance") {
      const rows = await sb(`bookings?pay_token=eq.${body.token}&select=id,ref,name,email,phone,area,status,quote_total,deposit_amount,paid_total,currency`);
      const b = rows[0];
      if (!b) return fail("not_found", 404);
      if (!["quoted", "confirmed"].includes(b.status)) return fail("not_ready_for_payment", 409);
      const paid = Number(b.paid_total || 0);
      if (kind === "deposit") {
        amount = Number(b.deposit_amount || 0) - paid;
        item = `Deposit for booking ${b.ref}`;
      } else {
        amount = Number(b.quote_total || 0) - paid;
        item = `Balance for booking ${b.ref}`;
      }
      if (!(amount > 0)) return fail("nothing_to_pay", 409);
      customer = { name: b.name, email: b.email, phone: b.phone, city: b.area };
      ref = b.ref;
      payment = { kind, booking_id: b.id, currency: b.currency || "LKR" };
    } else if (kind === "tickets") {
      if (!isUuid(body.order_id)) return fail("invalid_order");
      const rows = await sb(`ticket_orders?id=eq.${body.order_id}&access_token=eq.${body.token}&select=id,ref,status,total,currency,buyer_name,buyer_email,buyer_phone,created_at,event:events(title)`);
      const o = rows[0];
      if (!o) return fail("not_found", 404);
      if (o.status !== "pending") return fail("order_not_pending", 409);
      if (Date.now() - new Date(o.created_at).getTime() > 30 * 60 * 1000) return fail("order_expired", 410);
      amount = Number(o.total);
      if (!(amount > 0)) return fail("nothing_to_pay", 409);
      item = `${o.event?.title || "Event"} tickets (${o.ref})`;
      customer = { name: o.buyer_name, email: o.buyer_email, phone: o.buyer_phone };
      ref = o.ref;
      payment = { kind, ticket_order_id: o.id, currency: o.currency || "LKR" };
    } else {
      return fail("invalid_kind");
    }
  } catch (err) {
    console.error(err);
    return fail("server_error", 500);
  }

  const orderId = `${ref}-${kind[0].toUpperCase()}${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  try {
    await sb("payments", { method: "POST", body: { ...payment, order_id: orderId, amount: amount2(amount), status: "pending" }, prefer: "return=minimal" });
  } catch (err) {
    console.error(err);
    return fail("server_error", 500);
  }

  const { first, last } = splitName(customer.name);
  const tokenParam = kind === "tickets" ? `&o=${body.order_id}&k=${body.token}` : `&t=${body.token}`;
  const fields = {
    merchant_id: cfg.merchantId,
    return_url: `${site}${prefix}/pay/thanks?order=${encodeURIComponent(orderId)}${tokenParam}`,
    cancel_url: `${site}${prefix}/pay/cancelled?order=${encodeURIComponent(orderId)}${tokenParam}`,
    notify_url: `${site}/api/payhere/notify`,
    order_id: orderId,
    items: item.slice(0, 250),
    currency: payment.currency,
    amount: amount2(amount),
    first_name: first,
    last_name: last,
    email: customer.email,
    phone: customer.phone,
    address: "Sri Lanka",
    city: (customer.city || "Sri Lanka").slice(0, 50),
    country: "Sri Lanka",
    custom_1: kind,
    custom_2: ref,
  };
  fields.hash = checkoutHash(cfg, orderId, amount, payment.currency);
  const action = process.env.PAYHERE_CHECKOUT_URL || (cfg.sandbox ? "https://sandbox.payhere.lk/pay/checkout" : "https://www.payhere.lk/pay/checkout");
  return json({ action, fields });
}
