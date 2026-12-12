// /events/<slug>: event details, countdown, line-up and ticket checkout.
import { $, h, setBusy } from "../core/dom.js";
import { check, db, friendly } from "../lib/db.js";
import { CATEGORY, cover } from "../lib/events.js";
import { paymentsOn, startCheckout } from "../lib/payhere.js";
import { url, waLink } from "../config.js";
import { formatDate, formatTime, money, t } from "../i18n.js";

export default async function event() {
  const root = $("#event-root");
  const slug = decodeURIComponent(location.pathname.split("/events/")[1] || "").replace(/\/$/, "");
  const client = await db();
  const notFound = () => {
    root.textContent = "";
    root.append(h("div", { class: "empty glass", style: "margin-top:2rem" }, h("h1", {}, t("Event not found")), h("p", {}, t("It may have moved or finished. See what's coming up next.")), h("a", { class: "button", href: url("/events") }, t("All events"))));
  };
  if (!client || !slug) return notFound();
  const { data: ev } = await client.from("events").select("*, ticket_types(*)").eq("slug", slug).neq("status", "draft").maybeSingle();
  if (!ev) return notFound();
  document.title = `${ev.title} | Dream Events`;
  const past = new Date(ev.starts_at) < new Date();
  const types = (ev.ticket_types || []).filter((x) => x.active).sort((a, b) => a.sort - b.sort);

  // Event structured data for Google
  document.head.append(
    h("script", { type: "application/ld+json" }, JSON.stringify({
      "@context": "https://schema.org",
      "@type": "Event",
      name: ev.title,
      description: ev.subtitle || ev.description?.slice(0, 300),
      startDate: ev.starts_at,
      endDate: ev.ends_at || undefined,
      eventStatus: ev.status === "cancelled" ? "https://schema.org/EventCancelled" : "https://schema.org/EventScheduled",
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
      image: [new URL(cover(ev, "lg"), location.origin).href],
      location: { "@type": "Place", name: ev.venue_name || "Sri Lanka", address: ev.venue_address || "Sri Lanka" },
      organizer: { "@type": "Organization", name: "Dream Events", url: location.origin },
      offers: types.map((x) => ({ "@type": "Offer", name: x.name, price: x.price, priceCurrency: x.currency, availability: x.sold >= x.capacity ? "https://schema.org/SoldOut" : "https://schema.org/InStock", url: location.href })),
    }))
  );

  const facts = h(
    "dl",
    { class: "event-facts" },
    h("div", {}, h("dt", {}, t("Date")), h("dd", {}, formatDate(ev.starts_at, { weekday: "long", day: "numeric", month: "long", year: "numeric" }))),
    h("div", {}, h("dt", {}, t("Time")), h("dd", {}, formatTime(ev.starts_at) + (ev.ends_at ? ` – ${formatTime(ev.ends_at)}` : ""))),
    ev.venue_name ? h("div", {}, h("dt", {}, t("Venue")), h("dd", { translate: "no" }, ev.venue_name, ev.map_url ? h("a", { href: ev.map_url, target: "_blank", rel: "noopener noreferrer", style: "display:block;font-size:.85rem;font-weight:600;color:var(--blue)" }, t("Open in Maps ↗")) : null)) : null
  );
  const main = h(
    "div",
    {},
    h("p", { class: "eyebrow" }, t(CATEGORY[ev.category] || "Event"), ev.status === "cancelled" ? ` · ${t("Cancelled")}` : ""),
    h("h1", { style: "font-size:clamp(2.8rem,6vw,5.4rem);line-height:.95;margin-bottom:1rem", translate: "no" }, ev.title),
    ev.subtitle ? h("p", { class: "lead", translate: "no" }, ev.subtitle) : null,
    facts,
    ev.lineup?.length ? h("div", {}, h("h2", { style: "font-size:2rem" }, t("Line-up")), h("ul", { class: "lineup", translate: "no" }, ev.lineup.map((x) => h("li", {}, x)))) : null,
    ev.description ? h("div", { class: "prose", style: "white-space:pre-line;margin-top:1.4rem", translate: "no" }, ev.description) : null
  );
  root.textContent = "";
  root.append(h("div", { class: "event-cover reveal is-visible" }, h("img", { src: cover(ev, "lg"), alt: "" })), h("div", { class: "event-layout" }, main, ticketBox(ev, types, past, client)));
}

function countdown(target) {
  const el = h("div", { class: "countdown", role: "timer", "aria-label": t("Time until the event") });
  const parts = [["d", t("Days")], ["h", t("Hours")], ["m", t("Min")], ["s", t("Sec")]].map(([k, label]) => {
    const b = h("b", {}, "0");
    el.append(h("div", {}, b, h("span", {}, label)));
    return [k, b];
  });
  const tick = () => {
    let s = Math.max(0, Math.floor((new Date(target) - Date.now()) / 1000));
    const v = { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
    parts.forEach(([k, b]) => (b.textContent = String(v[k]).padStart(2, "0")));
    if (s > 0 && document.body.contains(el)) setTimeout(tick, 1000);
  };
  tick();
  return el;
}

function ticketBox(ev, types, past, client) {
  const box = h("aside", { class: "ticket-box glass" });
  if (ev.status === "cancelled") return box.append(h("h2", { style: "font-size:2rem" }, t("This event is cancelled")), h("p", { class: "muted" }, t("If you bought tickets, our team will contact you about a refund."))), box;
  if (past) return box.append(h("h2", { style: "font-size:2rem" }, t("This event has ended")), h("p", { class: "muted" }, t("Thank you to everyone who came!")), h("a", { class: "button", href: url("/events") }, t("See upcoming events"))), box;
  box.append(h("p", { class: "pkg-tier" }, t("Starts in")), countdown(ev.starts_at));
  if (!ev.ticketing || !types.length) {
    box.append(h("h2", { style: "font-size:1.9rem" }, t("Tickets coming soon")), h("p", { class: "muted" }, t("Leave your number and we'll message you when tickets go on sale.")));
    const f = h("form", { class: "newsletter", dataset: { leadForm: "event-waitlist", leadContext: `Waitlist: ${ev.title}` }, novalidate: true }, h("div", { class: "newsletter-row" }, h("input", { type: "tel", name: "phone", placeholder: t("Mobile number"), required: true, "aria-label": t("Mobile number") }), h("button", { class: "button", type: "submit" }, t("Notify me"))), h("p", { class: "form-status", hidden: true }));
    box.append(f);
    import("../core/leads.js").then((m) => m.bindLeadForms(box));
    return box;
  }
  const qty = new Map(types.map((x) => [x.id, 0]));
  const total = h("b", {}, money(0));
  const buy = h("button", { class: "button", type: "submit", disabled: true, style: "width:100%" }, t("Get tickets"));
  const status = h("p", { class: "form-status is-error", role: "alert", hidden: true });
  const recalc = () => {
    let sum = 0;
    let n = 0;
    for (const x of types) {
      sum += qty.get(x.id) * Number(x.price);
      n += qty.get(x.id);
    }
    total.textContent = money(sum);
    buy.disabled = n === 0;
    buy.textContent = n === 0 ? t("Choose your tickets") : sum === 0 ? t("Register {n} free", { n }) : t("Pay {amount}", { amount: money(sum) });
  };
  box.append(h("h2", { style: "font-size:1.9rem;margin-bottom:.2rem" }, t("Tickets")));
  for (const x of types) {
    const left = x.capacity - x.sold;
    const out = h("output", {}, "0");
    const minus = h("button", { type: "button", "aria-label": t("One fewer {name}", { name: x.name }) }, "−");
    const plus = h("button", { type: "button", "aria-label": t("One more {name}", { name: x.name }) }, "+");
    const max = Math.min(left, x.per_order_limit);
    const set = (v) => {
      v = Math.max(0, Math.min(max, v));
      qty.set(x.id, v);
      out.textContent = v;
      recalc();
    };
    minus.addEventListener("click", () => set(qty.get(x.id) - 1));
    plus.addEventListener("click", () => set(qty.get(x.id) + 1));
    box.append(h("div", { class: "tt-row" }, h("div", {}, h("strong", { translate: "no" }, x.name), x.description ? h("small", { translate: "no" }, x.description) : null, left <= 0 ? h("small", { style: "color:#a03535;display:block" }, t("Sold out")) : left < 20 ? h("small", { style: "display:block" }, t("Only {n} left", { n: left })) : null), h("div", { style: "text-align:right" }, h("div", { class: "tt-price" }, Number(x.price) ? money(x.price, x.currency) : t("Free")), left > 0 ? h("div", { class: "qty" }, minus, out, plus) : null)));
  }
  const name = h("input", { name: "name", autocomplete: "name", required: true, minlength: "2", maxlength: "120" });
  const email = h("input", { name: "email", type: "email", autocomplete: "email", required: true });
  const phone = h("input", { name: "phone", type: "tel", autocomplete: "tel", required: true, pattern: "[0-9\\s\\+\\(\\)\\-]{7,20}" });
  const form = h(
    "form",
    { novalidate: true },
    h("div", { class: "ticket-total" }, h("span", {}, t("Total")), total),
    h("label", { class: "field" }, h("span", {}, t("Full name")), name),
    h("label", { class: "field" }, h("span", {}, t("Email (your tickets are sent here)")), email),
    h("label", { class: "field" }, h("span", {}, t("Mobile number")), phone),
    status,
    buy,
    h("p", { class: "form-note", style: "margin-top:.8rem" }, t("Tickets are held for 30 minutes while you pay. Secure payment by PayHere."))
  );
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    status.hidden = true;
    if (!form.reportValidity()) return;
    const items = types.filter((x) => qty.get(x.id) > 0).map((x) => ({ type: x.id, qty: qty.get(x.id) }));
    setBusy(buy, true);
    try {
      const [o] = check(await client.rpc("create_ticket_order", { p_event: ev.id, p_items: items, p_name: name.value.trim(), p_email: email.value.trim(), p_phone: phone.value.trim() }));
      if (o.status === "paid") return (location.href = url(`/tickets?o=${o.id}&k=${o.access_token}`));
      if (!paymentsOn()) throw new Error(t("Online payments are being set up. Please contact us to buy tickets."));
      await startCheckout({ kind: "tickets", order_id: o.id, token: o.access_token });
    } catch (err) {
      status.hidden = false;
      status.textContent = err.message || friendly(err);
      status.append(" ", h("a", { href: waLink(t("Hello Dream Events, I'd like tickets for {title}.", { title: ev.title })), target: "_blank", rel: "noopener noreferrer" }, t("WhatsApp us")));
      setBusy(buy, false);
    }
  });
  box.append(form);
  recalc();
  return box;
}
