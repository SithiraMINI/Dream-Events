import { $, h, setBusy } from "../core/dom.js";
import { db, friendly } from "../lib/db.js";
import { reviewCard, stars } from "../lib/reviews.js";
import { CONFIG } from "../config.js";
import { t } from "../i18n.js";

export default async function reviews() {
  const list = $("#review-list");
  const client = await db();
  const g = $("#google-review");
  if (CONFIG.googleReviewUrl) {
    g.hidden = false;
    $("a", g).href = CONFIG.googleReviewUrl;
  }
  const load = async () => {
    const rows = client ? (await client.from("reviews").select("name,event_name,rating,body,reply,created_at,featured").eq("approved", true).order("featured", { ascending: false }).order("created_at", { ascending: false }).limit(60)).data || [] : [];
    list.textContent = "";
    if (!rows.length) {
      list.hidden = true;
      $("#review-empty").hidden = false;
      return;
    }
    rows.forEach((r) => list.append(reviewCard(r)));
    const { data: s } = await client.rpc("review_summary");
    if (s?.count) {
      const box = $("#review-summary");
      box.hidden = false;
      box.append(h("span", { class: "big" }, Number(s.average).toFixed(1)), h("div", {}, stars(Math.round(s.average)), h("p", { class: "muted", style: "margin:0" }, t("from {n} reviews", { n: s.count }))));
    }
  };
  load();
  const form = $("#review-form");
  const status = $(".form-status", form);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    const fd = new FormData(form);
    const btn = form.querySelector("button[type=submit]");
    status.hidden = false;
    if (!client) {
      status.textContent = t("Reviews open soon. Thank you for wanting to share!");
      return;
    }
    setBusy(btn, true);
    const { error } = await client.from("reviews").insert({ rating: Number(fd.get("rating")), name: fd.get("name").trim(), event_name: fd.get("event_name").trim() || null, body: fd.get("body").trim() });
    setBusy(btn, false);
    status.classList.toggle("is-error", Boolean(error));
    status.textContent = error ? friendly(error) : t("Thank you! Your review will appear once our team has checked it.");
    if (!error) form.reset();
  });
}
