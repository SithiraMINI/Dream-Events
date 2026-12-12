import { h } from "../core/dom.js";
import { mediaUrl } from "./db.js";
import { url } from "../config.js";
import { formatDate, formatTime, money, t } from "../i18n.js";

export const CATEGORY = { concert: "Concert", festival: "Festival", cultural: "Cultural night", corporate: "Corporate", community: "Community", other: "Event" };
export const FALLBACK = { concert: "a-10", festival: "b-09", cultural: "a-15", corporate: "a-19", community: "b-15", other: "a-20" };
export const cover = (ev, size = "md") => (ev.cover_url ? mediaUrl(ev.cover_url) : `/assets/photos/${FALLBACK[ev.category] || "a-10"}-${size}.webp`);

export function eventCard(ev, i = 0) {
  const d = new Date(ev.starts_at);
  const from = (ev.ticket_types || []).filter((x) => x.active).map((x) => Number(x.price));
  const min = from.length ? Math.min(...from) : null;
  return h(
    "a",
    { class: `media-card reveal is-visible${i % 3 ? " d" + (i % 3) : ""}`, href: url(`/events/${ev.slug}`) },
    h("figure", {}, h("img", { src: cover(ev), alt: "", loading: "lazy" }), h("span", { class: "tag badge", style: "background:rgba(255,255,255,.9)" }, t(CATEGORY[ev.category] || "Event")), h("div", { class: "date-badge" }, h("b", {}, d.getDate()), h("span", {}, formatDate(ev.starts_at, { month: "short" })))),
    h(
      "div",
      { class: "body" },
      h("h3", { translate: "no" }, ev.title),
      ev.subtitle ? h("p", { class: "muted", style: "margin:0", translate: "no" }, ev.subtitle) : null,
      h("div", { class: "meta" }, h("span", {}, `${formatDate(ev.starts_at, { weekday: "short", day: "numeric", month: "long" })} · ${formatTime(ev.starts_at)}`), ev.venue_name ? h("span", { translate: "no" }, ev.venue_name) : null),
      h("span", { class: "more" }, ev.status === "cancelled" ? t("Cancelled") : ev.ticketing && min !== null ? (min === 0 ? t("Free · register now") : t("Tickets from {price}", { price: money(min) })) : t("See details"), " →")
    )
  );
}
