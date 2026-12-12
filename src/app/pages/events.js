import { $, $$, h } from "../core/dom.js";
import { db } from "../lib/db.js";
import { eventCard } from "../lib/events.js";
import { t } from "../i18n.js";

export default async function events() {
  const list = $("#events-list");
  const empty = $("#events-empty");
  const client = await db();
  let when = "upcoming";
  const load = async () => {
    list.hidden = false;
    empty.hidden = true;
    if (!client) return show([]);
    const now = new Date().toISOString();
    let q = client.from("events").select("*, ticket_types(price, active)").neq("status", "draft");
    q = when === "upcoming" ? q.gte("starts_at", now).order("starts_at") : q.lt("starts_at", now).order("starts_at", { ascending: false }).limit(24);
    const { data } = await q;
    show(data || []);
  };
  const show = (rows) => {
    list.textContent = "";
    if (!rows.length) {
      if (when === "upcoming") {
        list.hidden = true;
        empty.hidden = false;
      } else list.append(h("p", { class: "muted" }, t("Past events will appear here.")));
      return;
    }
    rows.forEach((ev, i) => list.append(eventCard(ev, i)));
  };
  $$("[data-when]").forEach((b) =>
    b.addEventListener("click", () => {
      when = b.dataset.when;
      $$("[data-when]").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
      load();
    })
  );
  load();
}
