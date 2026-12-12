// Home page sections filled from the database: upcoming events and featured reviews.
// Each section stays hidden when there is nothing real to show.
import { $, h } from "../core/dom.js";
import { db } from "../lib/db.js";
import { eventCard } from "../lib/events.js";
import { reviewCard, stars } from "../lib/reviews.js";
import { t } from "../i18n.js";

export async function mountUpcoming() {
  const section = $("#upcoming");
  const client = await db();
  if (!section || !client) return;
  const { data } = await client
    .from("events")
    .select("*, ticket_types(price, active)")
    .eq("status", "published")
    .gte("starts_at", new Date().toISOString())
    .order("starts_at")
    .limit(3);
  if (!data?.length) return;
  const grid = $("[data-upcoming]", section);
  data.forEach((ev, i) => grid.append(eventCard(ev, i)));
  section.hidden = false;
}

export async function mountReviewStrip() {
  const section = $("#reviews-strip");
  const client = await db();
  if (!section || !client) return;
  const { data } = await client
    .from("reviews")
    .select("name,event_name,rating,body,reply,created_at")
    .eq("approved", true)
    .order("featured", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(8);
  if (!data?.length) return;
  const rail = $("[data-reviews]", section);
  data.forEach((r) => rail.append(reviewCard(r)));
  const { data: s } = await client.rpc("review_summary");
  if (s?.count) {
    const p = $("[data-review-summary]", section);
    p.textContent = "";
    p.append(stars(Math.round(s.average)), " ", t("{avg} average from {n} reviews", { avg: Number(s.average).toFixed(1), n: s.count }));
  }
  section.hidden = false;
}
