// /tickets?o=<order id>&k=<access token> — tickets without needing an account.
import { $, h, qs } from "../core/dom.js";
import { db } from "../lib/db.js";
import { ticketCards } from "./portal.js";
import { url } from "../config.js";
import { formatDate, formatTime, t } from "../i18n.js";

export default async function tickets() {
  const root = $("#tickets-root");
  const client = await db();
  const empty = () => {
    root.textContent = "";
    root.append(h("div", { class: "empty glass" }, h("h3", {}, t("Tickets not found")), h("p", {}, t("Open the link from your confirmation, or sign in to your account to see all your tickets.")), h("a", { class: "button", href: url("/portal#tickets") }, t("My account"))));
  };
  if (!client || !qs("o") || !qs("k")) return empty();
  const { data, error } = await client.rpc("get_ticket_order", { p_order: qs("o"), p_token: qs("k") });
  if (error || !data) return empty();
  const ev = data.event;
  root.textContent = "";
  root.append(
    h("div", { class: "app-head" }, h("div", {}, h("p", { class: "eyebrow" }, t("Order {ref}", { ref: data.order.ref })), h("h1", {}, ev.title), h("p", { class: "lead" }, `${formatDate(ev.starts_at, { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · ${formatTime(ev.starts_at)}${ev.venue_name ? " · " + ev.venue_name : ""}`)), h("button", { class: "button button-ghost no-print", type: "button", onclick: () => print() }, t("Print"))),
    data.order.status === "paid"
      ? ticketCards(data.tickets, data.order.ref)
      : h("p", { class: "form-status" }, data.order.status === "pending" ? t("This order is waiting for payment.") : t("This order is {status}.", { status: t(data.order.status) })),
    h("p", { class: "form-note", style: "margin-top:1.4rem" }, t("Show the QR code at the entrance, on your phone or printed. Each code works once."))
  );
}
