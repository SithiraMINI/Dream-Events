// GET /api/payhere/status?order=<order id>&t=<booking pay token>   (or &o=<ticket order id>&k=<access token>)
// Lets the "thank you" page show whether PayHere has confirmed the payment yet.
import { fail, isUuid, json, sb } from "../_lib/server.js";

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  const order = q.get("order") || "";
  if (!/^[A-Z0-9-]{4,60}$/i.test(order)) return fail("invalid_order");
  const rows = await sb(`payments?order_id=eq.${encodeURIComponent(order)}&select=status,kind,amount,currency,booking_id,ticket_order_id`);
  const pay = rows[0];
  if (!pay) return fail("not_found", 404);

  let allowed = false;
  let ref = "";
  if (pay.booking_id && isUuid(q.get("t"))) {
    const b = await sb(`bookings?id=eq.${pay.booking_id}&pay_token=eq.${q.get("t")}&select=ref`);
    allowed = b.length > 0;
    ref = b[0]?.ref || "";
  } else if (pay.ticket_order_id && isUuid(q.get("o")) && isUuid(q.get("k")) && q.get("o") === pay.ticket_order_id) {
    const o = await sb(`ticket_orders?id=eq.${pay.ticket_order_id}&access_token=eq.${q.get("k")}&select=ref`);
    allowed = o.length > 0;
    ref = o[0]?.ref || "";
  }
  if (!allowed) return fail("not_found", 404);
  return json({ status: pay.status, kind: pay.kind, amount: pay.amount, currency: pay.currency, ref });
}
