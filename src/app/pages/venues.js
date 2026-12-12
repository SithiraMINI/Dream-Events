import { $, $$, h } from "../core/dom.js";
import { db, mediaUrl } from "../lib/db.js";
import { t } from "../i18n.js";

const PLACEHOLDERS = ["a-19", "a-15", "a-20", "a-23"];

export default async function venues() {
  const list = $("#venue-list");
  const areaSel = $("#venue-area");
  const search = $("#venue-search");
  const map = $("#venue-map iframe");
  const client = await db();
  let rows = [];
  if (client) {
    const res = await client.from("venues").select("*").eq("published", true).order("featured", { ascending: false }).order("sort").order("name");
    rows = res.data || [];
  }
  let kind = "venue";
  [...new Set(rows.map((r) => r.area).filter(Boolean))].sort().forEach((a) => areaSel.append(h("option", { value: a, translate: "no" }, a)));

  const showMap = (v) => {
    const q = v.address || `${v.name}, ${v.area || ""} Sri Lanka`;
    map.src = `https://www.google.com/maps?q=${encodeURIComponent(q)}&z=14&output=embed`;
    map.title = t("Map of {name}", { name: v.name });
  };

  const card = (v, i) => {
    const el = h(
      "article",
      { class: "media-card", tabindex: "0" },
      h(
        "figure",
        {},
        h("img", { src: v.image_url ? mediaUrl(v.image_url) : `/assets/photos/${PLACEHOLDERS[i % 4]}-md.webp`, alt: "", loading: "lazy" }),
        v.featured ? h("span", { class: "tag gold badge", style: "background:rgba(255,255,255,.92)" }, t("Featured")) : null
      ),
      h(
        "div",
        { class: "body", translate: "no" },
        h("h3", {}, v.name),
        h("div", { class: "meta" }, v.category ? h("span", {}, v.category) : null, v.area ? h("span", {}, v.area) : null, v.capacity_max ? h("span", {}, t("{a}–{b} guests", { a: v.capacity_min || 1, b: v.capacity_max })) : null),
        v.description ? h("p", { class: "muted", style: "margin:0;font-size:.92rem" }, v.description) : null,
        v.tags?.length ? h("div", { class: "chips" }, v.tags.slice(0, 4).map((x) => h("span", { class: "tag grey" }, x))) : null,
        h(
          "div",
          { class: "actions", style: "margin-top:auto;padding-top:.6rem" },
          v.phone ? h("a", { class: "button button-ghost button-sm", href: `tel:${v.phone}` }, t("Call")) : null,
          v.website ? h("a", { class: "button button-ghost button-sm", href: v.website, target: "_blank", rel: "noopener noreferrer" }, t("Website")) : null,
          v.map_url ? h("a", { class: "text-link", href: v.map_url, target: "_blank", rel: "noopener noreferrer" }, t("Directions")) : null
        )
      )
    );
    el.addEventListener("click", (e) => !e.target.closest("a") && showMap(v));
    el.addEventListener("keydown", (e) => e.key === "Enter" && showMap(v));
    return el;
  };

  const render = () => {
    const s = search.value.trim().toLowerCase();
    const shown = rows.filter(
      (r) => r.kind === kind && (!areaSel.value || r.area === areaSel.value) && (!s || [r.name, r.category, r.area, r.description, ...(r.tags || [])].join(" ").toLowerCase().includes(s))
    );
    list.textContent = "";
    $("#venue-empty").hidden = rows.length > 0;
    $(".venue-layout").hidden = rows.length === 0;
    if (!shown.length) return list.append(h("p", { class: "muted" }, t("Nothing matches. Try another area or search.")));
    shown.forEach((v, i) => list.append(card(v, i)));
  };

  $$("[data-kind]").forEach((b) =>
    b.addEventListener("click", () => {
      kind = b.dataset.kind;
      $$("[data-kind]").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
      render();
    })
  );
  areaSel.addEventListener("change", render);
  search.addEventListener("input", render);
  render();
}
