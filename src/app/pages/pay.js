// /pay?t=<booking pay token>&kind=deposit|balance
import { $, h, qs, setBusy } from "../core/dom.js";
import { EVENT_TYPES, PACKAGES } from "../data/catalog.js";
import { db } from "../lib/db.js";
import { paymentsOn, startCheckout } from "../lib/payhere.js";
import { CONFIG, url, waLink } from "../config.js";
import { formatDate, money, t } from "../i18n.js";

export default async function pay() {
  const root = $("#pay-root");
  const token = qs("t") || "";
  const client = await db();
  const fail = (title, text) => {
    root.textContent = "";
    root.append(h("div", { class: "result-icon is-bad", "aria-hidden": "true" }, "!"), h("h1", { class: "h2" }, title), h("p", { class: "muted" }, text), h("div", { class: "actions center" }, h("a", { class: "button", href: waLink(t("Hello Dream Events, I'd like to pay for my booking.")), target: "_blank", rel: "noopener noreferrer" }, t("Message us on WhatsApp"))));
  };
  if (!client || !/^[0-9a-f-]{36}$/i.test(token)) return fail(t("Payment link not found"), t("Please use the link from your account or message, or contact us."));
  const { data: b, error } = await client.rpc("booking_for_payment", { p_token: token });
  if (error || !b) return fail(t("Payment link not found"), t("Please use the link from your account or message, or contact us."));
  const paid = Number(b.paid_total || 0);
  const deposit = Number(b.deposit_amount || 0);
  const quote = Number(b.quote_total || 0);
  let kind = qs("kind") === "balance" ? "balance" : "deposit";
  if (kind === "deposit" && !(deposit > paid) && quote > paid) kind = "balance";
  const due = kind === "deposit" ? deposit - paid : quote - paid;
  if (!["quoted", "confirmed"].includes(b.status)) return fail(t("Not ready for payment yet"), t("We'll send you the payment link once your proposal is ready."));
  if (!(due > 0)) {
    root.textContent = "";
    return root.append(h("div", { class: "result-icon", "aria-hidden": "true" }, "✓"), h("h1", { class: "h2" }, t("All paid, thank you!")), h("p", { class: "muted" }, t("There's nothing left to pay on booking {ref}.", { ref: b.ref })), h("a", { class: "button", href: url("/portal") }, t("Go to my account")));
  }
  const btn = h("button", { class: "button", type: "button" }, t("Pay {amount} securely", { amount: money(due, b.currency) }), " ", h("span", { "aria-hidden": "true" }, "↗"));
  const status = h("p", { class: "form-status is-error", role: "alert", hidden: true });
  btn.addEventListener("click", async () => {
    setBusy(btn, true);
    status.hidden = true;
    try {
      await startCheckout({ kind, token });
    } catch (err) {
      status.hidden = false;
      status.textContent = err.message;
      setBusy(btn, false);
    }
  });
  root.textContent = "";
  root.append(
    h("p", { class: "eyebrow center" }, kind === "deposit" ? t("Secure your date") : t("Final payment")),
    h("h1", { class: "h2" }, t("Hello {name}", { name: b.name })),
    h("p", { class: "muted" }, kind === "deposit" ? t("Your deposit confirms your booking and holds your date.") : t("This is the remaining balance for your event.")),
    h("div", { class: "amount" }, money(due, b.currency)),
    h(
      "dl",
      { class: "kv" },
      h("dt", {}, t("Booking")),
      h("dd", { translate: "no" }, b.ref),
      h("dt", {}, t("Event")),
      h("dd", {}, t(EVENT_TYPES[b.event_type] || b.event_type) + (b.package && PACKAGES[b.package] ? ` · ${PACKAGES[b.package].name}` : "")),
      h("dt", {}, t("Date")),
      h("dd", {}, b.event_date ? formatDate(b.event_date) : t("To be decided")),
      h("dt", {}, t("Total")),
      h("dd", {}, quote ? money(quote, b.currency) : "—"),
      h("dt", {}, t("Paid so far")),
      h("dd", {}, money(paid, b.currency))
    ),
    paymentsOn() ? btn : h("p", { class: "form-status" }, t("Online card payments are being set up. Please contact us to pay by bank transfer.")),
    status,
    h("p", { class: "form-note", style: "margin-top:1rem" }, t("You'll pay on PayHere's secure page. We never see or store your card details.")),
    h("div", { class: "pay-logos", "aria-label": t("Ways to pay") }, ["Visa", "Mastercard", "Amex", "eZ Cash", "mCash", "Bank apps"].map((x) => h("span", { translate: "no" }, x))),
    CONFIG.bank
      ? h("details", { class: "bank-details", style: "margin-top:1.2rem" },
          h("summary", {}, t("Prefer a bank transfer?")),
          h("p", { class: "form-note", style: "white-space:pre-line;margin:.6rem 0" }, CONFIG.bank),
          h("p", { class: "form-note" }, t("Use {ref} as the reference, then send us the slip on WhatsApp.", { ref: b.ref })))
      : null
  );
}
