// Starts a PayHere payment: our server works out the amount and signs it, then the browser posts to PayHere.
import { h } from "../core/dom.js";
import { CONFIG, LANG } from "../config.js";
import { t } from "../i18n.js";

const REASONS = {
  payments_not_configured: "Online payments are not switched on yet. Please contact us to pay.",
  not_ready_for_payment: "This booking isn't ready for payment yet. We'll let you know when it is.",
  nothing_to_pay: "There's nothing left to pay on this booking. Thank you!",
  order_expired: "This order has expired. Please choose your tickets again.",
  order_not_pending: "This order has already been paid or cancelled.",
  not_found: "We couldn't find that payment link. Please check it or contact us.",
};

export const paymentsOn = () => Boolean(CONFIG.payhere);

export async function startCheckout(body) {
  const res = await fetch("/api/payhere/checkout", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...body, lang: LANG }),
  });
  let data = {};
  try {
    data = await res.json();
  } catch {}
  if (!res.ok) throw new Error(t(REASONS[data.error] || "We couldn't start the payment. Please try again, or contact us on WhatsApp."));
  const form = h("form", { method: "post", action: data.action, hidden: true });
  for (const [k, v] of Object.entries(data.fields)) form.append(h("input", { type: "hidden", name: k, value: v }));
  document.body.append(form);
  form.submit();
}
