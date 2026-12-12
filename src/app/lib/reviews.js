import { h } from "../core/dom.js";
import { formatDate, t } from "../i18n.js";

export function stars(n) {
  return h("span", { class: "stars", role: "img", "aria-label": t("{n} out of 5 stars", { n }) }, [1, 2, 3, 4, 5].map((i) => h("span", { class: i <= n ? "" : "off", "aria-hidden": "true" }, "★")));
}

export function reviewCard(r) {
  return h(
    "article",
    { class: "review-card glass" },
    stars(r.rating),
    h("blockquote", { translate: "no" }, `“${r.body}”`),
    r.reply ? h("p", { class: "muted", style: "font-size:.88rem;border-left:2px solid var(--teal);padding-left:.8rem" }, h("strong", {}, "Dream Events: "), h("span", { translate: "no" }, r.reply)) : null,
    h("footer", {}, h("span", {}, h("strong", { translate: "no" }, r.name.split(" ")[0]), r.event_name ? h("span", { translate: "no" }, ` · ${r.event_name}`) : ""), h("span", {}, formatDate(r.created_at, { month: "short", year: "numeric" })))
  );
}
