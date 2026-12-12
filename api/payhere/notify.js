// POST /api/payhere/notify — PayHere calls this (server to server) when a payment changes.
// We only trust it after checking the md5 signature with the merchant secret, and only
// accept amounts that match the payment we created in /api/payhere/checkout.
import { amount2, config, notifySignature, readBody, sb } from "../_lib/server.js";

const STATUS = { 2: "paid", 0: "pending", "-1": "cancelled", "-2": "failed", "-3": "chargeback" };

export async function POST(request) {
  const cfg = config();
  const p = await readBody(request);
  const ok = (msg = "ok") => new Response(msg, { status: 200 });

  if (!cfg.merchantSecret || p.merchant_id !== cfg.merchantId) return new Response("unknown merchant", { status: 400 });
  if (String(p.md5sig || "").toUpperCase() !== notifySignature(cfg, p)) {
    console.warn("payhere notify: bad signature", p.order_id);
    return new Response("bad signature", { status: 400 });
  }
  const status = STATUS[String(p.status_code)];
  if (!status) return ok("ignored");

  const rows = await sb(`payments?order_id=eq.${encodeURIComponent(p.order_id)}&select=*`);
  const pay = rows[0];
  if (!pay) {
    console.warn("payhere notify: unknown order", p.order_id);
    return ok("unknown order");
  }
  if (amount2(pay.amount) !== amount2(p.payhere_amount) || pay.currency !== p.payhere_currency) {
    console.warn("payhere notify: amount mismatch", p.order_id, p.payhere_amount, pay.amount);
    await sb(`payments?id=eq.${pay.id}`, { method: "PATCH", body: { status: "failed", raw: { ...p, note: "amount mismatch" } }, prefer: "return=minimal" });
    return ok("amount mismatch");
  }

  const raw = { ...p };
  delete raw.md5sig;
  if (status !== "paid") {
    // never downgrade a payment that is already paid (except refunds/chargebacks)
    const filter = status === "chargeback" ? "" : "&status=neq.paid";
    await sb(`payments?id=eq.${pay.id}${filter}`, { method: "PATCH", body: { status, provider_ref: p.payment_id || null, method: p.method || null, raw }, prefer: "return=minimal" });
    return ok();
  }

  // Move to "paid" exactly once, even if PayHere repeats the notification.
  const changed = await sb(`payments?id=eq.${pay.id}&status=neq.paid`, {
    method: "PATCH",
    body: { status: "paid", provider_ref: p.payment_id || null, method: p.method || null, raw },
    prefer: "return=representation",
  });
  if (!changed.length) return ok("already processed");

  if (pay.booking_id) {
    const [b] = await sb(`bookings?id=eq.${pay.booking_id}&select=id,status,paid_total`);
    if (b) {
      const update = { paid_total: amount2(Number(b.paid_total || 0) + Number(pay.amount)) };
      if (b.status === "quoted") update.status = "confirmed";
      await sb(`bookings?id=eq.${b.id}`, { method: "PATCH", body: update, prefer: "return=minimal" });
      if (pay.kind === "deposit") await sb(`booking_milestones?booking_id=eq.${b.id}&sort=eq.4`, { method: "PATCH", body: { done: true }, prefer: "return=minimal" });
    }
  }
  if (pay.ticket_order_id) await sb("rpc/issue_tickets", { method: "POST", body: { p_order: pay.ticket_order_id } });
  return ok();
}
