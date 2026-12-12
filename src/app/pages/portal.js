// Client account: bookings (status, money, milestones, documents, messages), tickets, invitations, profile.
import { $, h, qs, setBusy, toast } from "../core/dom.js";
import { getSession, noBackend, renderAuth, renderNewPassword } from "../components/auth.js";
import { qrSvg } from "../components/qr.js";
import { BOOKING_STATUS, EVENT_TYPES, PACKAGES } from "../data/catalog.js";
import { check, db, friendly } from "../lib/db.js";
import { url } from "../config.js";
import { formatDate, formatTime, money, t } from "../i18n.js";

const FLOW = ["new", "contacted", "quoted", "confirmed", "completed"];
let client, user, root, channel;

export default async function portal() {
  root = $("#portal-root");
  client = await db();
  if (!client) return noBackend(root, t("Your online account"));
  client.auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY") return renderNewPassword(root, () => start());
    if (event === "SIGNED_IN" && !user && session) start();
  });
  if (qs("reset")) {
    const s = await getSession();
    if (s) return renderNewPassword(root, () => start());
  }
  start();
}

async function start() {
  const session = await getSession();
  user = session?.user || null;
  document.querySelector(".nav-account")?.classList.toggle("is-signed-in", Boolean(user));
  if (!user) {
    return renderAuth(root, {
      title: t("Your Dream Events account"),
      intro: t("Follow your booking, pay securely, download documents, see your tickets and build invitations. Use the email address you booked with."),
      onSignedIn: () => start(),
    });
  }
  const { data: profile } = await client.from("profiles").select("*").eq("id", user.id).maybeSingle();
  const first = (profile?.full_name || user.email).split(/[ @]/)[0];
  const tabs = [
    ["bookings", t("My events")],
    ["tickets", t("My tickets")],
    ["invitations", t("Invitations")],
    ["profile", t("Profile")],
  ];
  const panel = h("div", { class: "panel" });
  const tablist = h("div", { class: "tabs", role: "tablist" });
  const signOut = h("button", { class: "button button-ghost button-sm", type: "button" }, t("Sign out"));
  signOut.addEventListener("click", async () => {
    await client.auth.signOut();
    user = null;
    location.href = url("/portal");
  });
  root.textContent = "";
  root.append(
    h(
      "div",
      { class: "app-head" },
      h("div", {}, h("p", { class: "eyebrow" }, t("My account")), h("h1", {}, t("Hello, {name}", { name: first }))),
      h("div", { class: "actions", style: "margin:0" }, ["staff", "admin"].includes(profile?.role) ? h("a", { class: "button button-sm", href: url("/admin") }, t("Team dashboard")) : null, signOut)
    ),
    tablist,
    panel
  );
  const show = (id) => {
    [...tablist.children].forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === id)));
    history.replaceState(null, "", `#${id}`);
    channel?.unsubscribe();
    panel.textContent = "";
    ({ bookings, tickets, invitations, profile: profileTab })[id](panel, profile);
  };
  tabs.forEach(([id, label]) => {
    const b = h("button", { type: "button", role: "tab", dataset: { tab: id } }, label);
    b.addEventListener("click", () => show(id));
    tablist.append(b);
  });
  show(tabs.some(([id]) => id === location.hash.slice(1)) ? location.hash.slice(1) : "bookings");
}

// ---------------------------------------------------------------- bookings
async function bookings(panel) {
  panel.append(h("div", { class: "skeleton" }));
  let rows;
  try {
    rows = check(
      await client
        .from("bookings")
        .select("*, booking_milestones(*), booking_documents(*), payments(id, kind, amount, currency, status, created_at)")
        .order("created_at", { ascending: false })
    );
  } catch (err) {
    panel.textContent = "";
    return panel.append(h("p", { class: "form-status is-error" }, err.message));
  }
  panel.textContent = "";
  if (!rows.length) {
    return panel.append(
      h(
        "div",
        { class: "empty glass" },
        h("img", { src: "/assets/brand/logo-mark.webp", alt: "" }),
        h("h3", {}, t("No events here yet")),
        h("p", {}, t("When you book with {email}, your event appears here. Booked with another email? Sign in with that one.", { email: user.email })),
        h("a", { class: "button", href: url("/book") }, t("Plan an event"))
      )
    );
  }
  const list = h("div", { class: "booking-list" });
  const detail = h("div");
  const layout = h("div", { class: "split" }, detail, h("div", {}, h("h2", { class: "h3", style: "font-size:1.6rem;margin-bottom:.8rem" }, t("All my events")), list));
  panel.append(layout);
  const select = (b, btn) => {
    [...list.children].forEach((x) => x.classList.toggle("is-active", x === btn));
    renderBooking(detail, b);
  };
  rows.forEach((b, i) => {
    const d = b.event_date ? new Date(b.event_date + "T00:00:00") : null;
    const btn = h(
      "button",
      { class: "booking-row", type: "button" },
      h("div", { class: "day" }, d ? [h("b", {}, d.getDate()), h("span", {}, formatDate(b.event_date, { month: "short" }))] : h("b", {}, "—")),
      h("div", {}, h("strong", {}, t(EVENT_TYPES[b.event_type] || b.event_type)), h("small", {}, [PACKAGES[b.package]?.name, b.area].filter(Boolean).join(" · ") || t("Details to follow")), h("div", { class: "ref", translate: "no" }, b.ref)),
      statusTag(b.status)
    );
    btn.addEventListener("click", () => select(b, btn));
    list.append(btn);
    if (i === 0) select(b, btn);
  });
}

function statusTag(status) {
  const cls = { new: "", contacted: "", quoted: "gold", confirmed: "green", completed: "green", cancelled: "red" }[status] || "";
  return h("span", { class: `tag ${cls}` }, t(BOOKING_STATUS[status] || status));
}

function renderBooking(host, b) {
  channel?.unsubscribe();
  host.textContent = "";
  const step = FLOW.indexOf(b.status);
  const paid = Number(b.paid_total || 0);
  const deposit = Number(b.deposit_amount || 0);
  const quote = Number(b.quote_total || 0);
  const card = h("section", { class: "panel-card glass" });
  card.append(
    h("div", { class: "drawer-head" }, h("div", {}, h("p", { class: "eyebrow", translate: "no" }, b.ref), h("h2", { style: "font-size:2.2rem;margin:0" }, t(EVENT_TYPES[b.event_type] || b.event_type))), statusTag(b.status)),
    b.status === "cancelled" ? h("p", { class: "form-status is-error" }, t("This booking was cancelled. Message us if this is a mistake.")) : h("ol", { class: "status-steps", "aria-label": t("Progress") }, FLOW.map((s, i) => h("li", { class: i <= step ? "is-on" : "", title: t(BOOKING_STATUS[s]) }))),
    h(
      "dl",
      { class: "kv" },
      h("dt", {}, t("Date")),
      h("dd", {}, b.event_date ? formatDate(b.event_date, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : t("To be decided")),
      h("dt", {}, t("Guests")),
      h("dd", {}, b.guests || "—"),
      h("dt", {}, t("Where")),
      h("dd", {}, [b.venue, b.area].filter(Boolean).join(", ") || "—"),
      h("dt", {}, t("Package")),
      h("dd", {}, PACKAGES[b.package]?.name || t("Tailor-made"))
    )
  );
  // money
  if (quote || deposit) {
    const money3 = h(
      "dl",
      { class: "money-grid" },
      h("div", {}, h("dt", {}, t("Total")), h("dd", {}, quote ? money(quote, b.currency) : "—")),
      h("div", {}, h("dt", {}, t("Deposit")), h("dd", {}, deposit ? money(deposit, b.currency) : "—")),
      h("div", {}, h("dt", {}, t("Paid so far")), h("dd", {}, money(paid, b.currency)))
    );
    card.append(h("h3", { style: "font-size:1.5rem;margin:1.4rem 0 .8rem" }, t("Payments")), money3);
    const actions = h("div", { class: "actions", style: "margin-top:0" });
    if (["quoted", "confirmed"].includes(b.status) && deposit > paid) actions.append(h("a", { class: "button", href: url(`/pay?t=${b.pay_token}&kind=deposit`) }, t("Pay the deposit"), " ", h("span", { "aria-hidden": "true" }, "↗")));
    else if (b.status === "confirmed" && quote > paid) actions.append(h("a", { class: "button button-ghost", href: url(`/pay?t=${b.pay_token}&kind=balance`) }, t("Pay the balance")));
    if (actions.children.length) card.append(actions);
    const hist = (b.payments || []).filter((p) => p.status !== "pending");
    if (hist.length) card.append(h("ul", { class: "doc-list", style: "margin-top:1rem" }, hist.map((p) => h("li", {}, h("span", {}, `${t(p.kind === "deposit" ? "Deposit" : "Balance")} · ${formatDate(p.created_at)}`), h("strong", {}, money(p.amount, p.currency)), h("span", { class: `tag ${p.status === "paid" ? "green" : "red"}` }, t(p.status === "paid" ? "Paid" : p.status === "refunded" ? "Refunded" : "Not completed"))))));
  } else if (b.status !== "cancelled") {
    card.append(h("p", { class: "summary-note", style: "margin-top:1.2rem" }, h("strong", {}, t("Your proposal is being prepared")), h("span", {}, t("When it's ready you'll see the price here and can pay the deposit online."))));
  }
  host.append(card);

  // milestones
  const ms = [...(b.booking_milestones || [])].sort((a, z) => a.sort - z.sort);
  if (ms.length) {
    host.append(
      h(
        "section",
        { class: "panel-card glass" },
        h("h3", {}, t("Plan & milestones")),
        h("ol", { class: "milestones" }, ms.map((m) => h("li", { class: m.done ? "is-done" : "" }, h("span", { class: "dot", "aria-hidden": "true" }, m.done ? "✓" : ""), h("div", {}, h("strong", {}, t(m.title)), m.due_date ? h("small", {}, t("By {date}", { date: formatDate(m.due_date) })) : null), h("span", { class: "sr-only" }, m.done ? t("Done") : t("To do")))))
      )
    );
  }
  // documents
  const docs = b.booking_documents || [];
  const docCard = h("section", { class: "panel-card glass" }, h("h3", {}, t("Documents")));
  if (!docs.length) docCard.append(h("p", { class: "muted" }, t("Your proposal, contract and receipts will appear here.")));
  else
    docCard.append(
      h(
        "ul",
        { class: "doc-list" },
        docs.map((d) => {
          const btn = h("button", { class: "button button-ghost button-sm", type: "button" }, t("Download"));
          btn.addEventListener("click", async () => {
            const { data, error } = await client.storage.from("documents").createSignedUrl(d.path, 120);
            if (error) return toast(friendly(error), "error");
            window.open(data.signedUrl, "_blank", "noopener");
          });
          return h("li", {}, h("span", {}, d.name), h("small", { class: "muted" }, formatDate(d.created_at)), btn);
        })
      )
    );
  host.append(docCard);
  // messages
  host.append(messages(b));
}

function messages(b) {
  const log = h("div", { class: "chat-log", role: "log", "aria-live": "polite" });
  const input = h("input", { type: "text", maxlength: "4000", placeholder: t("Write a message to our team…"), "aria-label": t("Message") });
  const send = h("button", { class: "button button-sm", type: "submit" }, t("Send"));
  const form = h("form", {}, input, send);
  const seen = new Set();
  const add = (m) => {
    if (seen.has(m.id)) return;
    seen.add(m.id);
    log.append(h("div", { class: `msg ${m.from_staff ? "msg-bot" : "msg-me"}` }, h("p", {}, m.body), h("small", {}, `${m.from_staff ? "Dream Events · " : ""}${formatDate(m.created_at, { day: "numeric", month: "short" })} ${formatTime(m.created_at)}`)));
    log.scrollTop = log.scrollHeight;
  };
  client
    .from("booking_messages")
    .select("*")
    .eq("booking_id", b.id)
    .order("created_at")
    .then(({ data }) => {
      (data || []).forEach(add);
      if (!data?.length) log.append(h("p", { class: "muted", style: "text-align:center;font-size:.9rem" }, t("Questions about your event? Message us here and the team will reply.")));
    });
  channel = client
    .channel(`booking-${b.id}`)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "booking_messages", filter: `booking_id=eq.${b.id}` }, (p) => add(p.new))
    .subscribe();
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const body = input.value.trim();
    if (!body) return;
    setBusy(send, true);
    const { data, error } = await client.from("booking_messages").insert({ booking_id: b.id, body, sender_id: user.id, from_staff: false }).select().single();
    setBusy(send, false);
    if (error) return toast(friendly(error), "error");
    input.value = "";
    log.querySelector("p.muted")?.remove();
    add(data);
  });
  return h("section", { class: "panel-card glass" }, h("h3", {}, t("Messages")), h("div", { class: "chat" }, log, form));
}

// ---------------------------------------------------------------- tickets
async function tickets(panel) {
  const { data, error } = await client
    .from("ticket_orders")
    .select("id, ref, status, total, currency, created_at, event:events(title, slug, starts_at, venue_name), tickets(code, checked_in_at, type:ticket_types(name))")
    .order("created_at", { ascending: false });
  if (error) return panel.append(h("p", { class: "form-status is-error" }, friendly(error)));
  const paid = (data || []).filter((o) => o.status === "paid");
  if (!paid.length)
    return panel.append(h("div", { class: "empty glass" }, h("h3", {}, t("No tickets yet")), h("p", {}, t("Tickets you buy with {email} show up here, ready to scan at the door.", { email: user.email })), h("a", { class: "button", href: url("/events") }, t("See upcoming events"))));
  for (const o of paid) {
    panel.append(h("h3", { style: "margin:1.6rem 0 .8rem" }, o.event?.title || "", " ", h("small", { class: "muted", style: "font-family:var(--sans);font-size:.9rem" }, o.event ? `· ${formatDate(o.event.starts_at, { weekday: "short", day: "numeric", month: "long" })} ${formatTime(o.event.starts_at)} · ${o.event.venue_name || ""}` : "")));
    panel.append(ticketCards(o.tickets || [], o.ref));
  }
}

export function ticketCards(list, ref) {
  return h(
    "div",
    { class: "grid-2" },
    list.map((tk) =>
      h(
        "article",
        { class: `ticket-card${tk.checked_in_at ? " is-used" : ""}` },
        h("div", {}, h("p", { class: "pkg-tier" }, tk.type?.name || tk.type || t("Ticket")), h("p", { class: "ticket-code", translate: "no" }, tk.code), h("small", { class: "muted" }, tk.checked_in_at ? t("Used {date}", { date: formatDate(tk.checked_in_at, { day: "numeric", month: "short" }) }) : t("Order {ref}", { ref }))),
        h("div", { class: "qr", html: qrSvg(tk.code), role: "img", "aria-label": t("QR code for ticket {code}", { code: tk.code }) })
      )
    )
  );
}

// ---------------------------------------------------------------- invitations
async function invitations(panel) {
  const { data, error } = await client.from("invitations").select("*").eq("owner_id", user.id).order("created_at", { ascending: false });
  if (error) return panel.append(h("p", { class: "form-status is-error" }, friendly(error)));
  panel.append(h("div", { class: "actions", style: "margin:0 0 1rem" }, h("a", { class: "button", href: url("/invitations#create") }, t("Create an invitation"))));
  if (!data.length) return panel.append(h("div", { class: "empty glass" }, h("h3", {}, t("No invitations yet")), h("p", {}, t("Design a beautiful online invitation, share the link on WhatsApp, and watch the replies come in."))));
  const grid = h("div", { class: "grid-2" });
  for (const inv of data) {
    const stats = h("div", { class: "rsvp-stats" });
    client.rpc("rsvp_summary", { p_invitation: inv.id }).then(({ data: s }) => {
      if (!s) return;
      stats.append(h("span", { class: "tag green" }, t("{n} coming", { n: s.attending })), h("span", { class: "tag" }, t("{n} guests", { n: s.guests })), h("span", { class: "tag grey" }, t("{n} can't come", { n: s.declined })));
    });
    grid.append(
      h(
        "article",
        { class: "card glass" },
        h("p", { class: "pkg-tier" }, inv.published ? t("Published") : t("Draft")),
        h("h3", {}, inv.title),
        h("p", { class: "muted" }, formatDate(inv.starts_at, { weekday: "long", day: "numeric", month: "long", year: "numeric" })),
        stats,
        h("div", { class: "actions" }, h("a", { class: "button button-sm", href: url(`/invitations?edit=${inv.id}#create`) }, t("Edit & replies")), inv.published ? h("a", { class: "text-link", href: url(`/invite/${inv.slug}`), target: "_blank" }, t("Open")) : null)
      )
    );
  }
  panel.append(grid);
}

// ---------------------------------------------------------------- profile
function profileTab(panel, profile) {
  const name = h("input", { name: "full_name", value: profile?.full_name || "", maxlength: "120", autocomplete: "name" });
  const phone = h("input", { name: "phone", value: profile?.phone || "", maxlength: "30", autocomplete: "tel", type: "tel" });
  const save = h("button", { class: "button", type: "submit" }, t("Save"));
  const form = h("form", { class: "panel-card glass", style: "max-width:560px" }, h("h3", {}, t("Your details")), h("label", { class: "field" }, h("span", {}, t("Email")), h("input", { value: user.email, disabled: true })), h("label", { class: "field" }, h("span", {}, t("Full name")), name), h("label", { class: "field" }, h("span", {}, t("Mobile number")), phone), save);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    setBusy(save, true);
    const { error } = await client.from("profiles").update({ full_name: name.value.trim() || null, phone: phone.value.trim() || null }).eq("id", user.id);
    setBusy(save, false);
    toast(error ? friendly(error) : t("Saved."), error ? "error" : "info");
  });
  const pw = h("input", { type: "password", minlength: "8", autocomplete: "new-password", required: true });
  const pwBtn = h("button", { class: "button button-ghost", type: "submit" }, t("Set password"));
  const pwForm = h("form", { class: "panel-card glass", style: "max-width:560px" }, h("h3", {}, t("Password")), h("p", { class: "muted" }, t("Optional. You can always sign in with an email link instead.")), h("label", { class: "field" }, h("span", {}, t("New password (8 characters or more)")), pw), pwBtn);
  pwForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!pwForm.reportValidity()) return;
    setBusy(pwBtn, true);
    const { error } = await client.auth.updateUser({ password: pw.value });
    setBusy(pwBtn, false);
    pw.value = "";
    toast(error ? friendly(error) : t("Password saved."), error ? "error" : "info");
  });
  panel.append(form, pwForm);
}
