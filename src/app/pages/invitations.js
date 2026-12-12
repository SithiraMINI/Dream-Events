// Invitation builder with live preview, sharing and the RSVP list.
import { $, h, qs, setBusy, toast } from "../core/dom.js";
import { getSession, noBackend, renderAuth } from "../components/auth.js";
import { buildFields, csv, download, readFields } from "../components/forms.js";
import { db, friendly } from "../lib/db.js";
import { inviteCard, KINDS, THEMES } from "../lib/invite.js";
import { url } from "../config.js";
import { formatDate, t } from "../i18n.js";

let client, user, host;

const FIELDS = () => [
  { name: "kind", label: t("Occasion"), type: "select", options: Object.entries(KINDS).map(([k]) => [k, t({ wedding: "Wedding", engagement: "Engagement", birthday: "Birthday", corporate: "Company event", party: "Party", other: "Other" }[k])]) },
  { name: "title", label: t("Title"), required: true, max: 140, placeholder: t("Amaya & Nuwan") },
  { name: "hosts", label: t("Hosted by (optional)"), placeholder: t("Together with their families") },
  { name: "starts_at", label: t("Date and time"), type: "datetime", required: true },
  { name: "venue", label: t("Venue"), placeholder: t("Hotel, hall or home") },
  { name: "address", label: t("Address") },
  { name: "map_url", label: t("Google Maps link (optional)"), type: "url" },
  { name: "dress_code", label: t("Dress code (optional)") },
  { name: "message", label: t("Your message"), type: "textarea", rows: 4, max: 2000 },
  { name: "rsvp_deadline", label: t("Reply by (optional)"), type: "date" },
  { name: "max_party", label: t("Most guests per reply"), type: "number", min: 1, maxValue: 20, default: 4 },
  { name: "ask_meal", label: t("Ask guests for a meal choice"), type: "checkbox", full: true },
  { name: "meal_options", label: t("Meal options (comma separated)"), type: "tags", placeholder: t("Chicken, Fish, Vegetarian"), full: true },
];

export default async function invitations() {
  host = $("#invite-builder");
  client = await db();
  if (!client) return noBackend(host, t("Online invitations"));
  client.auth.onAuthStateChange((ev, s) => ev === "SIGNED_IN" && !user && s && start());
  start();
}

async function start() {
  user = (await getSession())?.user || null;
  if (!user) {
    const wrap = h("div", { class: "invite-builder" });
    const authHost = h("div");
    wrap.append(authHost, h("div", {}, inviteCard({ kind: "wedding", title: "Amaya & Nuwan", hosts: t("Together with their families"), starts_at: new Date(Date.now() + 120 * 86400000).toISOString(), venue: "Matara", theme: "lagoon", message: t("We would love you to celebrate with us.") }, { heading: "p" })));
    host.textContent = "";
    host.append(wrap);
    renderAuth(authHost, { title: t("Sign in to start"), intro: t("A free account keeps your invitations and replies safe, and lets you edit them any time."), onSignedIn: start });
    return;
  }
  let inv = null;
  if (qs("edit")) inv = (await client.from("invitations").select("*").eq("id", qs("edit")).eq("owner_id", user.id).maybeSingle()).data;
  editor(inv);
}

function editor(inv) {
  host.textContent = "";
  const fields = FIELDS();
  const values = inv || { kind: "wedding", theme: "pearl", max_party: 4 };
  const theme = h("div", { class: "theme-picker", role: "radiogroup", "aria-label": t("Theme") }, Object.entries(THEMES).map(([k, label]) => h("label", { title: t(label) }, h("input", { type: "radio", name: "theme", value: k, checked: (values.theme || "pearl") === k, "aria-label": t(label) }), h("span", { class: `sw-${k}` }))));
  const cover = h("input", { type: "file", name: "cover_file", accept: "image/jpeg,image/png,image/webp" });
  const published = h("input", { type: "checkbox", name: "published", checked: values.published ?? true });
  const save = h("button", { class: "button", type: "submit" }, inv ? t("Save changes") : t("Create invitation"));
  const form = h(
    "form",
    { class: "panel-card glass", novalidate: true },
    h("p", { class: "eyebrow" }, inv ? t("Edit invitation") : t("New invitation")),
    h("h2", { style: "font-size:2.4rem" }, t("Your details")),
    buildFields(fields, values),
    h("div", { class: "field" }, h("span", {}, t("Theme")), theme),
    h("label", { class: "field" }, h("span", {}, t("Photo (optional)")), cover),
    h("label", { class: "check" }, published, h("span", {}, t("Published (guests can open the link)"))),
    h("div", { class: "form-actions" }, save, inv ? h("a", { class: "text-link", href: url("/invitations#create") }, t("Start a new one")) : null)
  );
  const preview = h("div", { style: "position:sticky;top:calc(var(--header-h) + 1rem)" });
  const read = () => ({ ...values, ...readFields(form, fields), theme: form.elements.theme.value, published: published.checked });
  const paint = () => {
    preview.textContent = "";
    preview.append(h("p", { class: "pkg-tier", style: "text-align:center" }, t("Live preview")), inviteCard(read(), { heading: "p" }));
  };
  form.addEventListener("input", paint);
  form.addEventListener("change", paint);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    const v = read();
    delete v.id;
    delete v.created_at;
    delete v.updated_at;
    delete v.owner_id;
    delete v.slug;
    if (!v.ask_meal) v.meal_options = [];
    setBusy(save, true);
    try {
      const f = cover.files[0];
      if (f) {
        if (f.size > 8 * 1024 * 1024) throw new Error(t("That photo is larger than 8 MB."));
        const path = `invitations/${user.id}/${Date.now()}-${f.name.replace(/[^\w.\-]+/g, "_")}`;
        const up = await client.storage.from("media").upload(path, f);
        if (up.error) throw up.error;
        v.cover = path;
      }
      const res = inv ? await client.from("invitations").update(v).eq("id", inv.id).select().single() : await client.from("invitations").insert(v).select().single();
      if (res.error) throw res.error;
      toast(t("Saved."));
      history.replaceState(null, "", `?edit=${res.data.id}#create`);
      editor(res.data);
    } catch (err) {
      toast(err.message && err.message.length < 140 ? err.message : friendly(err), "error");
      setBusy(save, false);
    }
  });
  host.append(h("div", { class: "invite-builder" }, form, preview));
  paint();
  if (inv) {
    host.append(sharePanel(inv));
    host.append(replies(inv));
  }
}

function sharePanel(inv) {
  const link = `${location.origin}${url(`/invite/${inv.slug}`)}`;
  const copy = h("button", { class: "button button-ghost button-sm", type: "button" }, t("Copy link"));
  copy.addEventListener("click", () => navigator.clipboard?.writeText(link).then(() => toast(t("Link copied."))));
  const text = `${inv.title}\n${t("You're invited! Please reply here:")} ${link}`;
  return h(
    "section",
    { class: "panel-card glass", style: "margin-top:1.4rem" },
    h("h3", {}, t("Share your invitation")),
    inv.published ? null : h("p", { class: "form-status" }, t("It's a draft: tick “Published” and save so guests can open it.")),
    h("p", { class: "ticket-code", style: "word-break:break-all" }, link),
    h("div", { class: "actions" }, h("a", { class: "button button-sm", href: `https://wa.me/?text=${encodeURIComponent(text)}`, target: "_blank", rel: "noopener noreferrer" }, t("Share on WhatsApp")), copy, h("a", { class: "button button-ghost button-sm", href: link, target: "_blank" }, t("Open")))
  );
}

function replies(inv) {
  const sec = h("section", { class: "panel-card glass" }, h("h3", {}, t("Replies")));
  const stats = h("div", { class: "rsvp-stats" });
  const body = h("div");
  sec.append(stats, body);
  const load = async () => {
    const [{ data: rows }, { data: s }] = await Promise.all([client.from("rsvps").select("*").eq("invitation_id", inv.id).order("created_at", { ascending: false }), client.rpc("rsvp_summary", { p_invitation: inv.id })]);
    stats.textContent = "";
    if (s) stats.append(h("span", { class: "tag green" }, t("{n} coming", { n: s.attending })), h("span", { class: "tag" }, t("{n} guests", { n: s.guests })), h("span", { class: "tag grey" }, t("{n} can't come", { n: s.declined })));
    body.textContent = "";
    if (!rows?.length) return body.append(h("p", { class: "muted" }, t("No replies yet. Share the link to start collecting them.")));
    const exp = h("button", { class: "button button-ghost button-sm", type: "button" }, t("Download as spreadsheet (CSV)"));
    exp.addEventListener("click", () => download(`${inv.slug}-replies.csv`, csv(rows, [["name", "Name"], [(r) => (r.attending ? "Yes" : "No"), "Coming"], ["party_size", "Guests"], ["meal", "Meal"], ["contact", "Contact"], ["message", "Message"], ["created_at", "Replied"]])));
    const meals = {};
    rows.filter((r) => r.attending && r.meal).forEach((r) => (meals[r.meal] = (meals[r.meal] || 0) + r.party_size));
    body.append(
      Object.keys(meals).length ? h("p", { class: "muted" }, t("Meals: "), Object.entries(meals).map(([m, n]) => `${m} × ${n}`).join(" · ")) : null,
      h("div", { class: "actions", style: "margin:0 0 1rem" }, exp),
      h(
        "div",
        { class: "table-wrap" },
        h(
          "table",
          { class: "table" },
          h("thead", {}, h("tr", {}, [t("Name"), t("Coming"), t("Guests"), t("Meal"), t("Message"), ""].map((x) => h("th", {}, x)))),
          h(
            "tbody",
            { translate: "no" },
            rows.map((r) => {
              const del = h("button", { class: "button button-ghost button-sm", type: "button", "aria-label": t("Delete reply from {name}", { name: r.name }) }, "✕");
              del.addEventListener("click", async () => {
                if (!confirm(t("Delete this reply?"))) return;
                await client.from("rsvps").delete().eq("id", r.id);
                load();
              });
              return h("tr", {}, h("td", {}, h("strong", {}, r.name), r.contact ? h("small", { class: "muted", style: "display:block" }, r.contact) : null), h("td", {}, r.attending ? "✓" : "✕"), h("td", {}, r.attending ? r.party_size : "—"), h("td", {}, r.meal || ""), h("td", { style: "max-width:260px" }, r.message || ""), h("td", {}, del));
            })
          )
        )
      ),
      h("p", { class: "form-note" }, t("Updated {time}", { time: formatDate(new Date(), { hour: "numeric", minute: "2-digit" }) }))
    );
  };
  load();
  return sec;
}
