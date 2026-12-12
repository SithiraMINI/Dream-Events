import { h } from "../core/dom.js";
import { mediaUrl } from "./db.js";
import { formatDate, formatTime, t } from "../i18n.js";

export const THEMES = { pearl: "Pearl", lagoon: "Lagoon", twilight: "Twilight", blush: "Blush", gold: "Gold" };
export const KINDS = { wedding: "We're getting married", engagement: "We're engaged", birthday: "Birthday celebration", corporate: "You're invited", party: "Let's celebrate", other: "You're invited" };

/** The invitation card itself (used by the builder preview and the public page). */
export function inviteCard(inv, { heading = "h1" } = {}) {
  const when = inv.starts_at ? new Date(inv.starts_at) : null;
  return h(
    "article",
    { class: `invite-card theme-${inv.theme || "pearl"}`, translate: "no" },
    h("div", { class: "inv-wings", "aria-hidden": "true" }, h("span"), h("span"), h("span")),
    inv.cover ? h("img", { src: mediaUrl(inv.cover), alt: "", style: "width:100%;max-height:260px;object-fit:cover;border-radius:18px;margin-bottom:1.4rem;position:relative" }) : h("img", { class: "inv-mark", src: "/assets/brand/logo-mark.webp", alt: "" }),
    h("p", { class: "inv-kicker" }, t(KINDS[inv.kind] || KINDS.other)),
    h(heading, { class: "inv-title" }, inv.title || t("Your title here")),
    inv.hosts ? h("p", { class: "inv-host" }, inv.hosts) : null,
    h(
      "div",
      { class: "inv-when" },
      h("b", {}, when ? formatDate(when, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : t("Choose a date")),
      when ? h("span", {}, formatTime(when)) : null,
      inv.venue ? h("span", {}, inv.venue) : null,
      inv.address ? h("small", { style: "opacity:.8" }, inv.address) : null
    ),
    inv.message ? h("p", { class: "inv-msg" }, inv.message) : null,
    inv.dress_code ? h("p", { style: "margin-top:1rem;font-size:.9rem" }, h("strong", {}, t("Dress code: ")), inv.dress_code) : null
  );
}

/** .ics calendar file for "Add to calendar". */
export function icsFor(inv) {
  const d = new Date(inv.starts_at);
  const end = new Date(d.getTime() + 4 * 3600000);
  const f = (x) => x.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (s) => String(s || "").replace(/([,;\\])/g, "\\$1").replace(/\n/g, "\\n");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Dream Events//Invitations//EN", "BEGIN:VEVENT", `UID:${inv.slug}@dream-events`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(d)}`, `DTEND:${f(end)}`, `SUMMARY:${esc(inv.title)}`, `LOCATION:${esc([inv.venue, inv.address].filter(Boolean).join(", "))}`, `DESCRIPTION:${esc(location.href)}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n");
}
