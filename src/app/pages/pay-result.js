// /pay/thanks and /pay/cancelled (PayHere sends people back here).
import { $, h, qs } from "../core/dom.js";
import { db } from "../lib/db.js";
import { ticketCards } from "./portal.js";
import { url } from "../config.js";
import { money, t } from "../i18n.js";

export default async function payResult() {
  const root = $("#result-root");
  const order = qs("order") || "";
  const token = qs("t");
  const o = qs("o");
  const k = qs("k");
  const params = token ? `t=${encodeURIComponent(token)}` : `o=${encodeURIComponent(o || "")}&k=${encodeURIComponent(k || "")}`;
  if (root.dataset.result === "cancelled") {
    const retry = $("[data-retry]", root);
    retry.href = token ? url(`/pay?t=${encodeURIComponent(token)}`) : url("/events");
    return;
  }
  const set = (icon, cls, title, text, actions = []) => {
    root.textContent = "";
    root.append(h("div", { class: `result-icon ${cls}`, "aria-hidden": "true" }, icon), h("h1", { class: "h2" }, title), h("p", { class: "muted" }, text), actions.length ? h("div", { class: "actions center" }, actions) : null);
  };
  let tries = 0;
  const poll = async () => {
    tries++;
    let s = null;
    try {
      const res = await fetch(`/api/payhere/status?order=${encodeURIComponent(order)}&${params}`);
      if (res.ok) s = await res.json();
    } catch {}
    if (s?.status === "paid") {
      if (s.kind === "tickets") {
        set("✓", "", t("You're going!"), t("Payment received for order {ref}. Your tickets are below, and also in your account.", { ref: s.ref }), [h("a", { class: "button", href: url(`/tickets?o=${o}&k=${k}`) }, t("Open my tickets"))]);
        const client = await db();
        const { data } = await client.rpc("get_ticket_order", { p_order: o, p_token: k });
        if (data?.tickets?.length) $("#result-extra").append(h("div", { style: "margin-top:2rem" }, ticketCards(data.tickets, data.order.ref)));
      } else {
        set("✓", "", t("Thank you, payment received"), t("{amount} was paid for booking {ref}. A receipt is in your account.", { amount: money(s.amount, s.currency), ref: s.ref }), [h("a", { class: "button", href: url("/portal") }, t("Go to my account"))]);
      }
      return;
    }
    if (s && ["failed", "cancelled", "chargeback"].includes(s.status)) {
      return set("✕", "is-bad", t("Payment not completed"), t("The payment didn't go through and no money was taken. Please try again."), [h("a", { class: "button", href: token ? url(`/pay?t=${token}`) : url("/events") }, t("Try again"))]);
    }
    if (tries < 20) return setTimeout(poll, tries < 5 ? 1500 : 3000);
    set("…", "is-wait", t("Payment is being confirmed"), t("PayHere hasn't confirmed it yet. This can take a few minutes. We'll update your account as soon as it does."), [h("a", { class: "button", href: url(token ? "/portal" : `/tickets?o=${o}&k=${k}`) }, t("Check again later"))]);
  };
  if (!order) return set("!", "is-bad", t("Payment not found"), t("Please check your account, or contact us."));
  poll();
}
