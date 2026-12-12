// Public invitation page: /invite/<slug>
import { $, h, setBusy } from "../core/dom.js";
import { db, friendly } from "../lib/db.js";
import { download } from "../components/forms.js";
import { icsFor, inviteCard } from "../lib/invite.js";
import { url } from "../config.js";
import { formatDate, t } from "../i18n.js";

export default async function invite() {
  const root = $("#invite-root");
  const slug = (location.pathname.split("/invite/")[1] || "").replace(/\/$/, "");
  const client = await db();
  const missing = () => {
    root.textContent = "";
    root.append(h("div", { class: "empty glass" }, h("h1", {}, t("Invitation not found")), h("p", {}, t("Please check the link with the person who sent it."))));
  };
  if (!client || !/^[a-z0-9-]{4,40}$/.test(slug)) return missing();
  const { data: inv } = await client.from("invitations").select("*").eq("slug", slug).maybeSingle();
  if (!inv) return missing();
  document.title = `${inv.title} | ${t("You're invited")}`;
  root.textContent = "";
  root.append(inviteCard(inv));
  if (!inv.published) root.prepend(h("p", { class: "form-status" }, t("Preview: this invitation isn't published yet. Only you can see it.")));
  const extra = h("div", { class: "actions center" });
  const cal = h("button", { class: "button button-ghost button-sm", type: "button" }, t("Add to calendar"));
  cal.addEventListener("click", () => download(`${slug}.ics`, icsFor(inv), "text/calendar"));
  extra.append(cal);
  if (inv.map_url) extra.append(h("a", { class: "button button-ghost button-sm", href: inv.map_url, target: "_blank", rel: "noopener noreferrer" }, t("Directions")));
  root.append(extra);

  const deadlinePassed = inv.rsvp_deadline && new Date(inv.rsvp_deadline + "T23:59:59") < new Date();
  const eventPassed = new Date(inv.starts_at) < new Date();
  const box = h("section", { class: "rsvp-box glass" });
  root.append(box);
  if (eventPassed || deadlinePassed) {
    box.append(h("h2", { style: "font-size:2rem" }, t("Replies are closed")), h("p", { class: "muted" }, t("Please contact the hosts directly.")));
  } else {
    const done = localStorage.getItem(`de-rsvp-${inv.id}`);
    const attending = h("div", { class: "chip-checks", role: "radiogroup", "aria-label": t("Will you come?") }, h("label", {}, h("input", { type: "radio", name: "attending", value: "yes", required: true }), h("span", {}, t("Joyfully accept"))), h("label", {}, h("input", { type: "radio", name: "attending", value: "no" }), h("span", {}, t("Regretfully decline"))));
    const size = h("select", { name: "party_size" }, Array.from({ length: inv.max_party }, (_, i) => h("option", { value: i + 1 }, i + 1)));
    const sizeField = h("label", { class: "field" }, h("span", {}, t("How many of you (including you)?")), size);
    const meal = inv.ask_meal && inv.meal_options?.length ? h("label", { class: "field" }, h("span", {}, t("Meal choice")), h("select", { name: "meal" }, h("option", { value: "" }, t("Choose…")), inv.meal_options.map((m) => h("option", { value: m, translate: "no" }, m)))) : null;
    const status = h("p", { class: "form-status", role: "status", hidden: true });
    const send = h("button", { class: "button", type: "submit" }, t("Send my reply"));
    const form = h(
      "form",
      { novalidate: true },
      h("h2", { style: "font-size:2.2rem;text-align:center" }, t("Will you join us?")),
      inv.rsvp_deadline ? h("p", { class: "muted", style: "text-align:center" }, t("Please reply by {date}", { date: formatDate(inv.rsvp_deadline) })) : null,
      h("label", { class: "field" }, h("span", {}, t("Your name")), h("input", { name: "name", required: true, minlength: "2", maxlength: "120", autocomplete: "name" })),
      h("div", { class: "field" }, attending),
      sizeField,
      meal,
      h("label", { class: "field" }, h("span", {}, t("Phone or email (optional)")), h("input", { name: "contact", maxlength: "120" })),
      h("label", { class: "field" }, h("span", {}, t("A message for the hosts (optional)")), h("textarea", { name: "message", rows: 3, maxlength: "1000" })),
      status,
      h("div", { class: "actions center" }, send)
    );
    form.addEventListener("change", () => {
      const no = form.elements.attending.value === "no";
      sizeField.hidden = no;
      if (meal) meal.hidden = no;
    });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      const fd = new FormData(form);
      const yes = fd.get("attending") === "yes";
      setBusy(send, true);
      const { error } = await client.from("rsvps").insert({ invitation_id: inv.id, name: fd.get("name").trim(), attending: yes, party_size: yes ? Number(fd.get("party_size")) : 0, meal: yes ? fd.get("meal") || null : null, contact: fd.get("contact").trim() || null, message: fd.get("message").trim() || null });
      setBusy(send, false);
      status.hidden = false;
      if (error) {
        status.classList.add("is-error");
        status.textContent = friendly(error);
        return;
      }
      localStorage.setItem(`de-rsvp-${inv.id}`, yes ? "yes" : "no");
      box.textContent = "";
      box.append(h("div", { class: "result-icon", "aria-hidden": "true" }, yes ? "✓" : "♡"), h("h2", { style: "font-size:2.2rem;text-align:center" }, yes ? t("See you there!") : t("You'll be missed")), h("p", { class: "muted", style: "text-align:center" }, yes ? t("Your reply has been sent to the hosts.") : t("Thank you for letting the hosts know.")));
    });
    if (done) box.append(h("p", { class: "form-status is-ok", style: "margin:0 0 1rem" }, t("You've already replied on this device. Send again only if something changed.")));
    box.append(form);
  }
  root.append(h("p", { class: "form-note", style: "text-align:center;margin-top:2rem" }, t("Made with "), h("a", { href: url("/invitations") }, "Dream Events"), t(" · create your own free invitation")));
}
