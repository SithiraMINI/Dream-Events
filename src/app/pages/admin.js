// Team dashboard: bookings, calendar, enquiries, events & tickets, check-in, reviews, venues, payments, settings.
// Everything here is protected by the database rules: only staff and admins can read or change it.
import { $, h, setBusy, toast } from "../core/dom.js";
import { getSession, renderAuth } from "../components/auth.js";
import { mountCalendar } from "../components/calendar.js";
import { buildFields, csv, download, readFields } from "../components/forms.js";
import { BOOKING_STATUS, BUDGETS, EVENT_TYPES, PACKAGES, SERVICES, TIMES } from "../data/catalog.js";
import { check, db, friendly, mediaUrl } from "../lib/db.js";
import { formatDate, formatTime, money } from "../i18n.js";

let client, user, profile, root, settings = {};
const STATUSES = Object.keys(BOOKING_STATUS);
const STATUS_TAG = { new: "", contacted: "", quoted: "gold", confirmed: "green", completed: "green", cancelled: "red" };
const tag = (s, map = STATUS_TAG, labels = BOOKING_STATUS) => h("span", { class: `tag ${map[s] || ""}` }, labels[s] || s);
const fmtDay = (d) => (d ? formatDate(d, { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "—");
const slugify = (s) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
const err = (e) => toast(e?.message ? (e.message.length < 140 ? e.message : friendly(e)) : friendly(e), "error");

export default async function admin() {
  root = $("#admin-root");
  client = await db();
  if (!client) {
    root.textContent = "";
    return root.append(h("div", { class: "empty glass" }, h("h3", {}, "The database isn't connected yet"), h("p", {}, "Add SUPABASE_URL and SUPABASE_ANON_KEY in Vercel (see SETUP.md), then redeploy.")));
  }
  client.auth.onAuthStateChange((event, session) => event === "SIGNED_IN" && !user && session && start());
  start();
}

async function start() {
  const session = await getSession();
  user = session?.user;
  if (!user) return renderAuth(root, { title: "Team sign-in", intro: "For the Dream Events team. Clients should use “My account”.", onSignedIn: start });
  ({ data: profile } = await client.from("profiles").select("*").eq("id", user.id).maybeSingle());
  if (!["staff", "admin"].includes(profile?.role)) {
    root.textContent = "";
    return root.append(h("div", { class: "empty glass" }, h("h3", {}, "No team access"), h("p", {}, `${user.email} is not on the team. An admin can give you access under Settings → Team.`), h("button", { class: "button button-ghost", onclick: async () => (await client.auth.signOut(), location.reload()) }, "Sign out")));
  }
  const { data: s } = await client.from("settings").select("key,value");
  settings = Object.fromEntries((s || []).map((r) => [r.key, r.value]));
  const tabs = [
    ["overview", "Overview", overview],
    ["bookings", "Bookings", bookings],
    ["calendar", "Calendar", calendar],
    ["enquiries", "Enquiries", enquiries],
    ["events", "Events & tickets", events],
    ["checkin", "Check-in", checkin],
    ["reviews", "Reviews", reviews],
    ["venues", "Venues & partners", venues],
    ["payments", "Payments", payments],
    ["settings", "Settings", settingsTab],
  ];
  const tablist = h("div", { class: "tabs", role: "tablist" });
  const panel = h("div", { class: "panel" });
  root.textContent = "";
  root.append(
    h("div", { class: "app-head" }, h("div", {}, h("p", { class: "eyebrow" }, "Team dashboard"), h("h1", {}, "Dream Events")), h("div", { class: "actions", style: "margin:0" }, h("span", { class: "muted" }, `${user.email} · ${profile.role}`), h("button", { class: "button button-ghost button-sm", onclick: async () => (await client.auth.signOut(), location.reload()) }, "Sign out"))),
    tablist,
    panel
  );
  const counts = {};
  const show = async (id) => {
    [...tablist.children].forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === id)));
    history.replaceState(null, "", `#${id}`);
    panel.textContent = "";
    panel.append(h("div", { class: "skeleton" }));
    try {
      const host = h("div");
      await tabs.find((x) => x[0] === id)[2](host, show);
      panel.textContent = "";
      panel.append(host);
    } catch (e) {
      panel.textContent = "";
      panel.append(h("p", { class: "form-status is-error" }, friendly(e)));
    }
  };
  tabs.forEach(([id, label]) => {
    const b = h("button", { type: "button", role: "tab", dataset: { tab: id } }, label, (counts[id] = h("span", { class: "count", hidden: true })));
    b.addEventListener("click", () => show(id));
    tablist.append(b);
  });
  // badges
  Promise.all([
    client.from("bookings").select("id", { count: "exact", head: true }).eq("status", "new"),
    client.from("leads").select("id", { count: "exact", head: true }).eq("handled", false),
    client.from("reviews").select("id", { count: "exact", head: true }).eq("approved", false),
  ]).then(([b, l, r]) => {
    [["bookings", b.count], ["enquiries", l.count], ["reviews", r.count]].forEach(([k, n]) => {
      if (n) Object.assign(counts[k], { hidden: false, textContent: n });
    });
  });
  show(tabs.some((x) => x[0] === location.hash.slice(1)) ? location.hash.slice(1) : "overview");
}

// ------------------------------------------------------------------ overview
async function overview(host, go) {
  const today = new Date().toISOString().slice(0, 10);
  const monthStart = today.slice(0, 8) + "01";
  const [nb, up, ld, rv, pay] = await Promise.all([
    client.from("bookings").select("id", { count: "exact", head: true }).eq("status", "new"),
    client.from("bookings").select("*").in("status", ["confirmed", "quoted"]).gte("event_date", today).order("event_date").limit(8),
    client.from("leads").select("id", { count: "exact", head: true }).eq("handled", false),
    client.from("reviews").select("id", { count: "exact", head: true }).eq("approved", false),
    client.from("payments").select("amount,currency").eq("status", "paid").gte("created_at", monthStart),
  ]);
  const revenue = (pay.data || []).reduce((s, p) => s + Number(p.amount), 0);
  const stat = (label, value, tab) => {
    const d = h("div", { style: tab ? "cursor:pointer" : "" }, h("dt", {}, label), h("dd", {}, value));
    if (tab) d.addEventListener("click", () => go(tab));
    return d;
  };
  host.append(
    h("dl", { class: "admin-stats" }, stat("New requests", nb.count || 0, "bookings"), stat("Upcoming events", (up.data || []).filter((b) => b.status === "confirmed").length, "calendar"), stat("Open enquiries", ld.count || 0, "enquiries"), stat("Reviews to check", rv.count || 0, "reviews"), stat("Paid this month", money(revenue), "payments")),
    h("section", { class: "panel-card glass" }, h("h3", {}, "Coming up"), (up.data || []).length ? bookingTable(up.data, () => go("overview")) : h("p", { class: "muted" }, "No confirmed or quoted events coming up."))
  );
}

// ------------------------------------------------------------------ bookings
async function bookings(host) {
  const filter = h("select", { class: "select" }, h("option", { value: "" }, "All statuses"), STATUSES.map((s) => h("option", { value: s }, BOOKING_STATUS[s])));
  const search = h("input", { class: "search-input", type: "search", placeholder: "Search name, ref, phone, email" });
  const add = h("button", { class: "button button-sm", type: "button" }, "+ Add a booking");
  const exp = h("button", { class: "button button-ghost button-sm", type: "button" }, "Export CSV");
  const out = h("div");
  host.append(h("div", { class: "filter-bar" }, h("div", { class: "actions", style: "margin:0" }, filter, search), h("div", { class: "actions", style: "margin:0" }, exp, add)), out);
  let rows = [];
  const load = async () => {
    let q = client.from("bookings").select("*").order("created_at", { ascending: false }).limit(500);
    if (filter.value) q = q.eq("status", filter.value);
    rows = check(await q);
    render();
  };
  const render = () => {
    const s = search.value.trim().toLowerCase();
    const list = s ? rows.filter((b) => [b.ref, b.name, b.email, b.phone, b.venue, b.area].join(" ").toLowerCase().includes(s)) : rows;
    out.textContent = "";
    out.append(list.length ? bookingTable(list, load) : h("div", { class: "empty" }, h("p", {}, "No bookings match.")));
  };
  filter.addEventListener("change", load);
  search.addEventListener("input", render);
  add.addEventListener("click", () => bookingDrawer(null, load));
  exp.addEventListener("click", () =>
    download(`bookings-${new Date().toISOString().slice(0, 10)}.csv`, csv(rows, [["ref", "Ref"], ["status", "Status"], ["name", "Name"], ["phone", "Phone"], ["email", "Email"], [(b) => EVENT_TYPES[b.event_type], "Type"], ["event_date", "Date"], ["guests", "Guests"], ["area", "Area"], ["venue", "Venue"], [(b) => PACKAGES[b.package]?.name || b.package, "Package"], ["services", "Services"], ["budget", "Budget"], ["quote_total", "Quote"], ["deposit_amount", "Deposit"], ["paid_total", "Paid"], ["notes", "Notes"], ["created_at", "Received"]]))
  );
  await load();
}

function bookingTable(list, reload) {
  return h(
    "div",
    { class: "table-wrap" },
    h(
      "table",
      { class: "table" },
      h("thead", {}, h("tr", {}, ["Ref", "Client", "Event", "Date", "Status", "Paid"].map((x) => h("th", {}, x)))),
      h(
        "tbody",
        {},
        list.map((b) => {
          const tr = h("tr", { style: "cursor:pointer", tabindex: "0" }, h("td", { translate: "no" }, b.ref), h("td", {}, h("strong", {}, b.name), h("br"), h("small", { class: "muted" }, b.phone)), h("td", {}, EVENT_TYPES[b.event_type], b.guests ? h("small", { class: "muted" }, ` · ${b.guests} guests`) : ""), h("td", {}, fmtDay(b.event_date)), h("td", {}, tag(b.status)), h("td", { class: "num" }, b.quote_total ? `${money(b.paid_total)} / ${money(b.quote_total)}` : "—"));
          const open = () => bookingDrawer(b, reload);
          tr.addEventListener("click", open);
          tr.addEventListener("keydown", (e) => e.key === "Enter" && open());
          return tr;
        })
      )
    )
  );
}

function drawer(title, sub) {
  const scrim = h("div", { class: "drawer-scrim" });
  const closeBtn = h("button", { class: "round-btn", type: "button", "aria-label": "Close" }, "✕");
  const body = h("div");
  const el = h("aside", { class: "drawer", role: "dialog", "aria-modal": "true", "aria-label": title }, h("div", { class: "drawer-head" }, h("div", {}, sub ? h("p", { class: "eyebrow" }, sub) : null, h("h2", {}, title)), closeBtn), body);
  const close = () => {
    scrim.remove();
    el.remove();
    document.removeEventListener("keydown", esc);
    el.dispatchEvent(new Event("close"));
  };
  const esc = (e) => e.key === "Escape" && close();
  scrim.addEventListener("click", close);
  closeBtn.addEventListener("click", close);
  document.addEventListener("keydown", esc);
  document.body.append(scrim, el);
  closeBtn.focus();
  return { body, close, el };
}

const BOOKING_FIELDS = [
  { name: "name", label: "Client name", required: true },
  { name: "phone", label: "Phone", type: "tel", required: true },
  { name: "email", label: "Email", type: "email", required: true },
  { name: "event_type", label: "Event type", type: "select", options: Object.entries(EVENT_TYPES) },
  { name: "event_date", label: "Date", type: "date" },
  { name: "start_time", label: "Time", type: "select", options: [["", "—"], ...Object.entries(TIMES)] },
  { name: "guests", label: "Guests", type: "number", min: 1 },
  { name: "area", label: "Area" },
  { name: "venue", label: "Venue" },
  { name: "package", label: "Package", type: "select", options: [["", "Tailor-made"], ...Object.entries(PACKAGES).map(([k, v]) => [k, `${v.name} (${v.category})`])] },
  { name: "budget", label: "Budget", type: "select", options: [["", "—"], ...Object.entries(BUDGETS)] },
  { name: "notes", label: "Client's notes", type: "textarea", rows: 3 },
];

async function bookingDrawer(b, reload) {
  const isNew = !b;
  const d = drawer(isNew ? "New booking" : b.name, isNew ? "Phone or walk-in booking" : b.ref);
  d.el.addEventListener("close", () => reload?.());
  const depositPct = Number(settings.deposit_percent ?? 30);
  // --- main form
  const form = h("form", { class: "panel-card glass" });
  if (!isNew) {
    const st = h("select", { name: "status" }, STATUSES.map((s) => h("option", { value: s, selected: s === b.status }, BOOKING_STATUS[s])));
    const quote = h("input", { name: "quote_total", type: "number", min: "0", step: "0.01", value: b.quote_total ?? "" });
    const dep = h("input", { name: "deposit_amount", type: "number", min: "0", step: "0.01", value: b.deposit_amount ?? "" });
    quote.addEventListener("input", () => {
      if (!b.deposit_amount && quote.value) dep.value = Math.round((Number(quote.value) * depositPct) / 100);
    });
    form.append(
      h("h3", {}, "Status & price"),
      h("div", { class: "grid-3" }, h("label", { class: "field" }, h("span", {}, "Status"), st), h("label", { class: "field" }, h("span", {}, "Total quote (LKR)"), quote), h("label", { class: "field" }, h("span", {}, `Deposit (${depositPct}% suggested)`), dep)),
      h("p", { class: "form-note" }, `Paid so far: ${money(b.paid_total)}. Set status to “Proposal ready” with a quote and deposit so the client can pay online.`)
    );
  }
  form.append(h("h3", { style: "margin-top:1rem" }, "Details"), buildFields(BOOKING_FIELDS, b || {}), h("div", { class: "field", style: "margin-top:.5rem" }, h("span", {}, "Services"), h("div", { class: "chip-checks" }, Object.entries(SERVICES).map(([k, v]) => h("label", {}, h("input", { type: "checkbox", name: "services", value: k, checked: (b?.services || []).includes(k) }), h("span", {}, v))))));
  form.append(h("label", { class: "field", style: "margin-top:1rem" }, h("span", {}, "Team notes (clients never see these)"), h("textarea", { name: "admin_notes", rows: 3 }, b?.admin_notes || "")));
  const save = h("button", { class: "button", type: "submit" }, isNew ? "Create booking" : "Save changes");
  form.append(h("div", { class: "form-actions" }, save));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    const v = readFields(form, BOOKING_FIELDS);
    v.services = [...form.querySelectorAll("input[name=services]:checked")].map((x) => x.value);
    v.admin_notes = form.elements.admin_notes.value.trim() || null;
    if (!isNew) {
      v.status = form.elements.status.value;
      v.quote_total = form.elements.quote_total.value === "" ? null : Number(form.elements.quote_total.value);
      v.deposit_amount = form.elements.deposit_amount.value === "" ? null : Number(form.elements.deposit_amount.value);
    }
    setBusy(save, true);
    try {
      if (isNew) {
        const created = check(await client.from("bookings").insert({ ...v, status: "contacted" }).select().single());
        await client.from("booking_milestones").insert(["Request received", "First call with our team", "Proposal & quote", "Deposit paid, date secured", "Final details confirmed", "Event day"].map((title, i) => ({ booking_id: created.id, title, sort: i + 1, done: i < 2 })));
        toast(`Booking ${created.ref} created.`);
        d.close();
        bookingDrawer(created, reload);
      } else {
        Object.assign(b, check(await client.from("bookings").update(v).eq("id", b.id).select().single()));
        toast("Saved.");
      }
    } catch (e2) {
      err(e2);
    } finally {
      setBusy(save, false);
    }
  });
  d.body.append(form);
  if (isNew) return;

  // --- contact & links
  const payLink = `${location.origin}/pay?t=${b.pay_token}`;
  const wa = `https://wa.me/${b.phone.replace(/\D/g, "").replace(/^0/, "94")}`;
  d.body.prepend(
    h(
      "div",
      { class: "actions", style: "margin:0 0 1rem" },
      h("a", { class: "button button-sm", href: wa, target: "_blank", rel: "noopener" }, "WhatsApp"),
      h("a", { class: "button button-ghost button-sm", href: `tel:${b.phone}` }, "Call"),
      h("a", { class: "button button-ghost button-sm", href: `mailto:${b.email}?subject=${encodeURIComponent(`Your Dream Events booking ${b.ref}`)}` }, "Email"),
      h("button", { class: "button button-ghost button-sm", type: "button", onclick: () => navigator.clipboard.writeText(payLink).then(() => toast("Payment link copied.")) }, "Copy payment link"),
      h("a", { class: "button button-ghost button-sm", href: `${wa}?text=${encodeURIComponent(`Hello ${b.name.split(" ")[0]}, here is your secure payment link for booking ${b.ref}: ${payLink}`)}`, target: "_blank", rel: "noopener" }, "Send payment link")
    ),
    h("p", { class: "muted", style: "font-size:.85rem" }, `Received ${formatDate(b.created_at)} ${formatTime(b.created_at)} · language ${b.lang}`)
  );

  // --- milestones
  const msCard = h("section", { class: "panel-card glass" }, h("h3", {}, "Milestones"));
  const msList = h("ol", { class: "milestones" });
  const loadMs = async () => {
    const rows = check(await client.from("booking_milestones").select("*").eq("booking_id", b.id).order("sort"));
    msList.textContent = "";
    rows.forEach((m) => {
      const box = h("input", { type: "checkbox", checked: m.done, "aria-label": `Done: ${m.title}` });
      box.addEventListener("change", async () => {
        await client.from("booking_milestones").update({ done: box.checked }).eq("id", m.id);
        loadMs();
      });
      const due = h("input", { type: "date", value: m.due_date || "", class: "select", style: "padding:.3rem .5rem;font-size:.8rem;background-image:none" });
      due.addEventListener("change", () => client.from("booking_milestones").update({ due_date: due.value || null }).eq("id", m.id));
      const del = h("button", { class: "round-btn", type: "button", "aria-label": `Remove ${m.title}`, style: "width:30px;height:30px;font-size:.8rem" }, "✕");
      del.addEventListener("click", async () => (await client.from("booking_milestones").delete().eq("id", m.id), loadMs()));
      msList.append(h("li", { class: m.done ? "is-done" : "" }, h("span", { class: "dot" }, box), h("div", {}, h("strong", {}, m.title)), h("div", { class: "actions", style: "margin:0;gap:.4rem" }, due, del)));
    });
  };
  const newMs = h("input", { placeholder: "Add a milestone…", maxlength: "160" });
  const msForm = h("form", { class: "add-task" }, newMs, h("button", { class: "button button-sm", type: "submit" }, "Add"));
  msForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!newMs.value.trim()) return;
    const { data: last } = await client.from("booking_milestones").select("sort").eq("booking_id", b.id).order("sort", { ascending: false }).limit(1);
    await client.from("booking_milestones").insert({ booking_id: b.id, title: newMs.value.trim(), sort: (last?.[0]?.sort || 0) + 1 });
    newMs.value = "";
    loadMs();
  });
  msCard.append(msList, msForm);
  d.body.append(msCard);
  loadMs();

  // --- documents
  const docCard = h("section", { class: "panel-card glass" }, h("h3", {}, "Documents"), h("p", { class: "muted" }, "Proposals, contracts, receipts. The client can download these from their account."));
  const docList = h("ul", { class: "doc-list" });
  const file = h("input", { type: "file", accept: ".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx" });
  const up = h("button", { class: "button button-sm", type: "button" }, "Upload");
  const loadDocs = async () => {
    const rows = check(await client.from("booking_documents").select("*").eq("booking_id", b.id).order("created_at"));
    docList.textContent = "";
    rows.forEach((doc) => {
      const open = h("button", { class: "button button-ghost button-sm", type: "button" }, "Open");
      open.addEventListener("click", async () => {
        const { data, error } = await client.storage.from("documents").createSignedUrl(doc.path, 120);
        error ? err(error) : window.open(data.signedUrl, "_blank", "noopener");
      });
      const del = h("button", { class: "button button-ghost button-sm", type: "button" }, "Delete");
      del.addEventListener("click", async () => {
        if (!confirm(`Delete ${doc.name}?`)) return;
        await client.storage.from("documents").remove([doc.path]);
        await client.from("booking_documents").delete().eq("id", doc.id);
        loadDocs();
      });
      docList.append(h("li", {}, h("span", {}, doc.name), open, del));
    });
    if (!rows.length) docList.append(h("li", { class: "muted" }, h("span", {}, "No documents yet.")));
  };
  up.addEventListener("click", async () => {
    const f = file.files[0];
    if (!f) return toast("Choose a file first.", "error");
    setBusy(up, true);
    const safe = f.name.replace(/[^\w.\-]+/g, "_");
    const path = `${b.id}/${Date.now()}-${safe}`;
    const { error } = await client.storage.from("documents").upload(path, f);
    if (error) err(error);
    else {
      await client.from("booking_documents").insert({ booking_id: b.id, name: f.name, path });
      file.value = "";
      loadDocs();
    }
    setBusy(up, false);
  });
  docCard.append(docList, h("div", { class: "inline-form", style: "margin-top:.8rem" }, file, up));
  d.body.append(docCard);
  loadDocs();

  // --- messages
  const log = h("div", { class: "chat-log" });
  const input = h("input", { placeholder: "Reply to the client…", maxlength: "4000" });
  const mForm = h("form", {}, input, h("button", { class: "button button-sm", type: "submit" }, "Send"));
  const seen = new Set();
  const addMsg = (m) => {
    if (seen.has(m.id)) return;
    seen.add(m.id);
    log.append(h("div", { class: `msg ${m.from_staff ? "msg-me" : "msg-bot"}` }, h("p", {}, m.body), h("small", {}, `${m.from_staff ? "Team" : b.name.split(" ")[0]} · ${formatDate(m.created_at, { day: "numeric", month: "short" })} ${formatTime(m.created_at)}`)));
    log.scrollTop = log.scrollHeight;
  };
  const { data: msgs } = await client.from("booking_messages").select("*").eq("booking_id", b.id).order("created_at");
  (msgs || []).forEach(addMsg);
  const ch = client.channel(`admin-booking-${b.id}`).on("postgres_changes", { event: "INSERT", schema: "public", table: "booking_messages", filter: `booking_id=eq.${b.id}` }, (p) => addMsg(p.new)).subscribe();
  d.el.addEventListener("close", () => ch.unsubscribe());
  mForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!input.value.trim()) return;
    const { data, error } = await client.from("booking_messages").insert({ booking_id: b.id, body: input.value.trim(), sender_id: user.id, from_staff: true }).select().single();
    if (error) return err(error);
    input.value = "";
    addMsg(data);
  });
  d.body.append(h("section", { class: "panel-card glass" }, h("h3", {}, "Messages with the client"), h("div", { class: "chat" }, log, mForm)));

  // --- payments
  const { data: pays } = await client.from("payments").select("*").eq("booking_id", b.id).order("created_at", { ascending: false });
  d.body.append(h("section", { class: "panel-card glass" }, h("h3", {}, "Payments"), (pays || []).length ? paymentsTable(pays) : h("p", { class: "muted" }, "No payments yet.")));
  if (profile.role === "admin") {
    const del = h("button", { class: "button button-danger button-sm", type: "button" }, "Delete this booking");
    del.addEventListener("click", async () => {
      if (!confirm(`Delete booking ${b.ref} for ${b.name}? This can't be undone.`)) return;
      const { error } = await client.from("bookings").delete().eq("id", b.id);
      if (error) return err(error);
      toast("Booking deleted.");
      d.close();
    });
    d.body.append(h("div", { class: "actions" }, del));
  }
}

// ------------------------------------------------------------------ calendar
async function calendar(host) {
  const calEl = h("div", { class: "cal" }, h("div", { class: "cal-head" }, h("button", { class: "round-btn cal-prev", type: "button", "aria-label": "Previous month" }, "←"), h("strong", { class: "cal-title" }), h("button", { class: "round-btn cal-next", type: "button", "aria-label": "Next month" }, "→")), h("div", { class: "cal-grid" }), h("ul", { class: "cal-legend" }, h("li", {}, h("i", { class: "lg-free" }), "Open"), h("li", {}, h("i", { class: "lg-limited" }), "Blocked or full"), h("li", {}, "Numbers = bookings that day")));
  const side = h("section", { class: "panel-card glass" }, h("h3", {}, "Pick a day"), h("p", { class: "muted" }, "See that day's bookings, and block or open the date for new requests."));
  host.append(h("div", { class: "split" }, calEl, side));
  const max = Number(settings.max_events_per_day ?? 2);
  let byDay = new Map();
  let blocked = new Map();
  const loadMonth = async (from, to) => {
    const [bk, bl] = await Promise.all([client.from("bookings").select("id,ref,name,event_type,status,guests,start_time,event_date").gte("event_date", from).lte("event_date", to).neq("status", "cancelled"), client.from("blocked_dates").select("*").gte("day", from).lte("day", to)]);
    (bk.data || []).forEach((r) => byDay.set(r.event_date, [...(byDay.get(r.event_date) || []).filter((x) => x.id !== r.id), r]));
    (bl.data || []).forEach((r) => blocked.set(r.day, r.reason));
    const map = new Map();
    for (const [day, list] of byDay) if (list.filter((x) => ["confirmed", "completed"].includes(x.status)).length >= max) map.set(day, "full");
    for (const day of blocked.keys()) map.set(day, "blocked");
    return map;
  };
  const showDay = (day) => {
    side.textContent = "";
    const list = byDay.get(day) || [];
    const isBlocked = blocked.has(day);
    const toggle = h("button", { class: `button button-sm ${isBlocked ? "" : "button-ghost"}`, type: "button" }, isBlocked ? "Open this date again" : "Block this date");
    toggle.addEventListener("click", async () => {
      if (isBlocked) {
        await client.from("blocked_dates").delete().eq("day", day);
        blocked.delete(day);
      } else {
        const reason = prompt("Reason (only the team sees this):", "Team holiday") ?? null;
        if (reason === null) return;
        const { error } = await client.from("blocked_dates").insert({ day, reason });
        if (error) return err(error);
        blocked.set(day, reason);
      }
      cal.refresh();
      showDay(day);
    });
    side.append(h("p", { class: "eyebrow" }, isBlocked ? `Blocked · ${blocked.get(day) || ""}` : "Open for requests"), h("h3", {}, formatDate(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" })), list.length ? bookingTable(list, () => {}) : h("p", { class: "muted" }, "No bookings on this day."), h("div", { class: "actions" }, toggle));
  };
  const cal = mountCalendar(calEl, {
    allowUnavailable: true,
    allowPast: true,
    loadUnavailable: loadMonth,
    dayInfo: (day) => {
      const n = (byDay.get(day) || []).length;
      return n ? String(n) : "";
    },
    onSelect: showDay,
  });
}

// ------------------------------------------------------------------ enquiries
async function enquiries(host) {
  const showDone = h("input", { type: "checkbox" });
  const out = h("div");
  host.append(h("div", { class: "filter-bar" }, h("label", { class: "check", style: "margin:0" }, showDone, h("span", {}, "Show handled enquiries")), h("p", { class: "muted", style: "margin:0" }, "From the chat assistant, newsletter, event waitlists and partner forms.")), out);
  const load = async () => {
    let q = client.from("leads").select("*").order("created_at", { ascending: false }).limit(300);
    if (!showDone.checked) q = q.eq("handled", false);
    const rows = check(await q);
    out.textContent = "";
    if (!rows.length) return out.append(h("div", { class: "empty" }, h("p", {}, "Nothing waiting. Nice work.")));
    out.append(
      h(
        "div",
        { class: "table-wrap" },
        h(
          "table",
          { class: "table" },
          h("thead", {}, h("tr", {}, ["Received", "From", "Source", "Message", ""].map((x) => h("th", {}, x)))),
          h(
            "tbody",
            {},
            rows.map((l) => {
              const done = h("button", { class: "button button-ghost button-sm", type: "button" }, l.handled ? "Reopen" : "Done");
              done.addEventListener("click", async () => (await client.from("leads").update({ handled: !l.handled }).eq("id", l.id), load()));
              const del = h("button", { class: "button button-ghost button-sm", type: "button" }, "Delete");
              del.addEventListener("click", async () => confirm("Delete this enquiry?") && (await client.from("leads").delete().eq("id", l.id), load()));
              const phone = l.phone ? h("a", { href: `https://wa.me/${l.phone.replace(/\D/g, "").replace(/^0/, "94")}`, target: "_blank", rel: "noopener" }, l.phone) : null;
              return h("tr", {}, h("td", {}, formatDate(l.created_at, { day: "numeric", month: "short" }), h("br"), h("small", { class: "muted" }, formatTime(l.created_at))), h("td", {}, h("strong", {}, l.name || "—"), h("br"), phone, phone && l.email ? " · " : "", l.email ? h("a", { href: `mailto:${l.email}` }, l.email) : null), h("td", {}, h("span", { class: "tag" }, l.source), h("br"), h("small", { class: "muted" }, l.page || "")), h("td", { style: "max-width:380px;white-space:pre-line" }, l.message || ""), h("td", {}, h("div", { class: "actions", style: "margin:0;gap:.4rem" }, done, del)));
            })
          )
        )
      )
    );
  };
  showDone.addEventListener("change", load);
  await load();
}

// ------------------------------------------------------------------ events & tickets
const EVENT_FIELDS = [
  { name: "title", label: "Title", required: true },
  { name: "slug", label: "Web address (letters, numbers, dashes)", required: true, help: "dreamevents…/events/your-slug" },
  { name: "subtitle", label: "Short line under the title" },
  { name: "category", label: "Category", type: "select", options: [["concert", "Concert"], ["festival", "Festival"], ["cultural", "Cultural"], ["corporate", "Corporate"], ["community", "Community"], ["other", "Other"]] },
  { name: "starts_at", label: "Starts", type: "datetime", required: true },
  { name: "ends_at", label: "Ends", type: "datetime" },
  { name: "venue_name", label: "Venue" },
  { name: "venue_address", label: "Address" },
  { name: "map_url", label: "Google Maps link", type: "url" },
  { name: "lineup", label: "Line-up (comma separated)", type: "tags" },
  { name: "description", label: "Description", type: "textarea", rows: 6 },
  { name: "status", label: "Status", type: "select", options: [["draft", "Draft (hidden)"], ["published", "Published"], ["cancelled", "Cancelled"]] },
  { name: "ticketing", label: "Sell tickets on the website", type: "checkbox" },
  { name: "cover", label: "Cover photo (wide JPG/PNG/WebP, under 8 MB)", type: "file", accept: "image/jpeg,image/png,image/webp" },
];

async function events(host) {
  const add = h("button", { class: "button button-sm", type: "button" }, "+ New event");
  const out = h("div");
  host.append(h("div", { class: "filter-bar" }, h("p", { class: "muted", style: "margin:0" }, "Published events appear on the Events page and the home page."), add), out);
  const load = async () => {
    const rows = check(await client.from("events").select("*, ticket_types(*)").order("starts_at", { ascending: false }));
    out.textContent = "";
    if (!rows.length) return out.append(h("div", { class: "empty" }, h("h3", {}, "No events yet"), h("p", {}, "Create your next concert, festival or public event and start selling tickets.")));
    out.append(
      h(
        "div",
        { class: "table-wrap" },
        h(
          "table",
          { class: "table" },
          h("thead", {}, h("tr", {}, ["Event", "When", "Status", "Tickets sold", ""].map((x) => h("th", {}, x)))),
          h(
            "tbody",
            {},
            rows.map((ev) => {
              const sold = (ev.ticket_types || []).reduce((s, x) => s + x.sold, 0);
              const cap = (ev.ticket_types || []).reduce((s, x) => s + x.capacity, 0);
              const edit = h("button", { class: "button button-ghost button-sm", type: "button" }, "Edit");
              edit.addEventListener("click", () => eventDrawer(ev, load));
              const orders = h("button", { class: "button button-ghost button-sm", type: "button" }, "Orders");
              orders.addEventListener("click", () => ordersDrawer(ev));
              return h("tr", {}, h("td", {}, h("strong", {}, ev.title), h("br"), h("small", { class: "muted" }, ev.venue_name || "")), h("td", {}, fmtDay(ev.starts_at), " ", formatTime(ev.starts_at)), h("td", {}, tag(ev.status, { published: "green", draft: "grey", cancelled: "red" }, { published: "Published", draft: "Draft", cancelled: "Cancelled" })), h("td", {}, ev.ticketing ? `${sold} / ${cap}` : "—"), h("td", {}, h("div", { class: "actions", style: "margin:0;gap:.4rem" }, edit, orders, ev.status === "published" ? h("a", { class: "button button-ghost button-sm", href: `/events/${ev.slug}`, target: "_blank" }, "View") : null)));
            })
          )
        )
      )
    );
  };
  add.addEventListener("click", () => eventDrawer(null, load));
  await load();
}

async function uploadMedia(fileInput, folder) {
  const f = fileInput?.files?.[0];
  if (!f) return null;
  if (f.size > 8 * 1024 * 1024) throw new Error("That photo is larger than 8 MB.");
  const path = `${folder}/${Date.now()}-${f.name.replace(/[^\w.\-]+/g, "_")}`;
  const { error } = await client.storage.from("media").upload(path, f, { cacheControl: "31536000" });
  if (error) throw error;
  return path;
}

function eventDrawer(ev, reload) {
  const d = drawer(ev ? ev.title : "New event", "Event");
  d.el.addEventListener("close", reload);
  const form = h("form", { class: "panel-card glass" }, buildFields(EVENT_FIELDS, ev || { status: "draft", category: "concert" }));
  if (ev?.cover_url) form.prepend(h("img", { src: mediaUrl(ev.cover_url), alt: "", style: "border-radius:16px;margin-bottom:1rem;max-height:200px;width:100%;object-fit:cover" }));
  const title = form.elements.title;
  const slug = form.elements.slug;
  title.addEventListener("input", () => !ev && (slug.value = slugify(title.value)));
  const save = h("button", { class: "button", type: "submit" }, ev ? "Save event" : "Create event");
  form.append(h("div", { class: "form-actions" }, save));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    setBusy(save, true);
    try {
      const v = readFields(form, EVENT_FIELDS);
      v.slug = slugify(v.slug || v.title);
      const cover = await uploadMedia(form.elements.cover, "events");
      if (cover) v.cover_url = cover;
      if (ev) Object.assign(ev, check(await client.from("events").update(v).eq("id", ev.id).select().single()));
      else {
        const created = check(await client.from("events").insert(v).select().single());
        d.close();
        return eventDrawer({ ...created, ticket_types: [] }, reload);
      }
      toast("Event saved.");
    } catch (e2) {
      err(e2);
    } finally {
      setBusy(save, false);
    }
  });
  d.body.append(form);
  if (!ev) return;
  // ticket types
  const ttCard = h("section", { class: "panel-card glass" }, h("h3", {}, "Ticket types"), h("p", { class: "muted" }, "Tick “Sell tickets on the website” above to open sales. Price 0 = free registration."));
  const ttList = h("div");
  const loadTT = async () => {
    const rows = check(await client.from("ticket_types").select("*").eq("event_id", ev.id).order("sort"));
    ttList.textContent = "";
    [...rows, null].forEach((tt) => {
      const f = h(
        "form",
        { class: "inline-form", style: "padding:.8rem 0;border-top:1px solid var(--line)" },
        h("label", { class: "field" }, h("span", {}, "Name"), h("input", { name: "name", value: tt?.name || "", required: true, placeholder: "General admission" })),
        h("label", { class: "field", style: "flex:0 1 120px" }, h("span", {}, "Price LKR"), h("input", { name: "price", type: "number", min: "0", step: "0.01", value: tt?.price ?? "", required: true })),
        h("label", { class: "field", style: "flex:0 1 100px" }, h("span", {}, "Capacity"), h("input", { name: "capacity", type: "number", min: "0", value: tt?.capacity ?? 100, required: true })),
        h("label", { class: "field", style: "flex:0 1 90px" }, h("span", {}, "Max/order"), h("input", { name: "per_order_limit", type: "number", min: "1", max: "50", value: tt?.per_order_limit ?? 10 })),
        h("label", { class: "field" }, h("span", {}, "Note"), h("input", { name: "description", value: tt?.description || "", placeholder: "Includes…" })),
        h("label", { class: "check", style: "margin:0 0 .8rem" }, h("input", { type: "checkbox", name: "active", checked: tt ? tt.active : true }), h("span", {}, "On sale")),
        h("button", { class: "button button-sm", type: "submit", style: "margin-bottom:.4rem" }, tt ? "Save" : "Add"),
        tt ? h("small", { class: "muted", style: "flex-basis:100%" }, `${tt.sold} sold`) : null
      );
      f.addEventListener("submit", async (e) => {
        e.preventDefault();
        const v = { event_id: ev.id, name: f.elements.name.value.trim(), price: Number(f.elements.price.value), capacity: Number(f.elements.capacity.value), per_order_limit: Number(f.elements.per_order_limit.value || 10), description: f.elements.description.value.trim() || null, active: f.elements.active.checked, sort: tt?.sort ?? rows.length };
        const { error } = tt ? await client.from("ticket_types").update(v).eq("id", tt.id) : await client.from("ticket_types").insert(v);
        if (error) return err(error);
        toast("Ticket type saved.");
        loadTT();
      });
      ttList.append(f);
    });
  };
  ttCard.append(ttList);
  d.body.append(ttCard);
  loadTT();
}

async function ordersDrawer(ev) {
  const d = drawer(ev.title, "Ticket orders");
  const rows = check(await client.from("ticket_orders").select("*, tickets(code, checked_in_at)").eq("event_id", ev.id).order("created_at", { ascending: false }));
  const paid = rows.filter((o) => o.status === "paid");
  const exp = h("button", { class: "button button-ghost button-sm", type: "button" }, "Export guest list (CSV)");
  exp.addEventListener("click", () => {
    const flat = paid.flatMap((o) => o.tickets.map((tk) => ({ ...o, code: tk.code, checked_in_at: tk.checked_in_at })));
    download(`${ev.slug}-guests.csv`, csv(flat, [["code", "Ticket"], ["ref", "Order"], ["buyer_name", "Name"], ["buyer_phone", "Phone"], ["buyer_email", "Email"], ["checked_in_at", "Checked in"]]));
  });
  const revenue = paid.reduce((s, o) => s + Number(o.total), 0);
  d.body.append(
    h("dl", { class: "admin-stats" }, h("div", {}, h("dt", {}, "Paid orders"), h("dd", {}, paid.length)), h("div", {}, h("dt", {}, "Tickets"), h("dd", {}, paid.reduce((s, o) => s + o.tickets.length, 0))), h("div", {}, h("dt", {}, "Checked in"), h("dd", {}, paid.reduce((s, o) => s + o.tickets.filter((x) => x.checked_in_at).length, 0))), h("div", {}, h("dt", {}, "Revenue"), h("dd", { style: "font-size:1.5rem" }, money(revenue)))),
    h("div", { class: "actions", style: "margin:0 0 1rem" }, exp),
    rows.length
      ? h("div", { class: "table-wrap" }, h("table", { class: "table" }, h("thead", {}, h("tr", {}, ["Order", "Buyer", "Items", "Total", "Status"].map((x) => h("th", {}, x)))), h("tbody", {}, rows.map((o) => h("tr", {}, h("td", {}, o.ref, h("br"), h("small", { class: "muted" }, formatDate(o.created_at, { day: "numeric", month: "short" }))), h("td", {}, o.buyer_name, h("br"), h("small", { class: "muted" }, o.buyer_phone)), h("td", {}, (o.items || []).map((i) => `${i.qty} × ${i.name}`).join(", ")), h("td", { class: "num" }, money(o.total)), h("td", {}, tag(o.status, { paid: "green", pending: "gold", cancelled: "red", expired: "grey", refunded: "red" }, {})))))))
      : h("p", { class: "muted" }, "No orders yet.")
  );
}

// ------------------------------------------------------------------ check-in
async function checkin(host) {
  const input = h("input", { class: "search-input", placeholder: "Ticket code, e.g. DE-7KQ2-9XMP", autocomplete: "off", style: "background-image:none;padding-left:1.1rem;min-width:min(100%,340px);text-transform:uppercase", "aria-label": "Ticket code" });
  const go = h("button", { class: "button", type: "submit" }, "Check in");
  const result = h("div", { "aria-live": "assertive" });
  const form = h("form", { class: "actions", style: "margin:0" }, input, go);
  const video = h("video", { playsinline: true, muted: true, hidden: true });
  const camBtn = h("button", { class: "button button-ghost", type: "button" }, "Scan with camera");
  host.append(h("section", { class: "panel-card glass", style: "max-width:720px" }, h("h3", {}, "Door check-in"), h("p", { class: "muted" }, "Type the code under the QR, or scan it with the camera. Each ticket works once."), form, h("div", { class: "actions scanner" }, camBtn), video, result));
  const run = async (code) => {
    code = code.trim().toUpperCase();
    if (!code) return;
    const { data, error } = await client.rpc("check_in_ticket", { p_code: code });
    result.textContent = "";
    if (error) return err(error);
    const msg = data.ok ? ["✓", "", "Welcome in!"] : { not_found: ["✕", "is-bad", "No ticket with this code"], unpaid: ["!", "is-bad", "This order isn't paid"], already: ["!", "is-bad", `Already used ${data.at ? formatTime(data.at) : ""}`] }[data.reason];
    result.append(h("div", { class: "pay-card", style: "margin-top:1.4rem;background:#fff" }, h("div", { class: `result-icon ${msg[1]}` }, msg[0]), h("h3", {}, msg[2]), data.event ? h("p", { class: "muted" }, `${data.buyer} · ${data.type} · ${data.event}`) : null, h("p", { class: "ticket-code" }, code)));
    if (navigator.vibrate) navigator.vibrate(data.ok ? 80 : [60, 60, 60]);
    input.value = "";
    input.focus();
  };
  form.addEventListener("submit", (e) => (e.preventDefault(), run(input.value)));
  let stream;
  camBtn.addEventListener("click", async () => {
    if (!("BarcodeDetector" in window)) return toast("This browser can't scan codes. Type the code instead (Chrome on Android can scan).", "error");
    if (stream) return;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
    } catch {
      return toast("Camera permission was refused.", "error");
    }
    video.srcObject = stream;
    video.hidden = false;
    await video.play();
    const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
    let last = "";
    const tick = async () => {
      if (!document.body.contains(video)) return stream.getTracks().forEach((t) => t.stop());
      try {
        const codes = await detector.detect(video);
        const v = codes[0]?.rawValue;
        if (v && v !== last) {
          last = v;
          await run(v);
          setTimeout(() => (last = ""), 3000);
        }
      } catch {}
      requestAnimationFrame(tick);
    };
    tick();
  });
  input.focus();
}

// ------------------------------------------------------------------ reviews
async function reviews(host) {
  const out = h("div");
  host.append(h("p", { class: "muted" }, "New reviews stay hidden until you approve them. Featured reviews show on the home page."), out);
  const load = async () => {
    const rows = check(await client.from("reviews").select("*").order("approved").order("created_at", { ascending: false }));
    out.textContent = "";
    if (!rows.length) return out.append(h("div", { class: "empty" }, h("p", {}, "No reviews yet. Share the reviews page link with happy clients after their event.")));
    const grid = h("div", { class: "grid-2" });
    rows.forEach((r) => {
      const reply = h("textarea", { rows: 2, placeholder: "Public reply (optional)" }, r.reply || "");
      const approve = h("button", { class: `button button-sm ${r.approved ? "button-ghost" : ""}`, type: "button" }, r.approved ? "Hide" : "Approve");
      const feature = h("button", { class: "button button-ghost button-sm", type: "button" }, r.featured ? "Unfeature" : "Feature on home");
      const saveR = h("button", { class: "button button-ghost button-sm", type: "button" }, "Save reply");
      const del = h("button", { class: "button button-ghost button-sm", type: "button" }, "Delete");
      const upd = async (v) => {
        const { error } = await client.from("reviews").update(v).eq("id", r.id);
        error ? err(error) : load();
      };
      approve.addEventListener("click", () => upd({ approved: !r.approved }));
      feature.addEventListener("click", () => upd({ featured: !r.featured, approved: true }));
      saveR.addEventListener("click", () => upd({ reply: reply.value.trim() || null }));
      del.addEventListener("click", async () => confirm("Delete this review?") && (await client.from("reviews").delete().eq("id", r.id), load()));
      grid.append(h("article", { class: "review-card glass" }, h("div", { class: "actions", style: "margin:0;justify-content:space-between" }, stars(r.rating), h("span", {}, r.approved ? tag("ok", { ok: "green" }, { ok: "Live" }) : tag("p", { p: "gold" }, { p: "Waiting" }), r.featured ? tag("f", { f: "" }, { f: "Featured" }) : "")), h("blockquote", {}, r.body), h("footer", {}, h("span", {}, h("strong", {}, r.name), r.event_name ? ` · ${r.event_name}` : ""), h("span", {}, formatDate(r.created_at))), reply, h("div", { class: "actions", style: "margin:0;gap:.4rem" }, approve, feature, saveR, del)));
    });
    out.append(grid);
  };
  await load();
}

export function stars(n) {
  return h("span", { class: "stars", role: "img", "aria-label": `${n} out of 5` }, [1, 2, 3, 4, 5].map((i) => h("span", { class: i <= n ? "" : "off", "aria-hidden": "true" }, "★")));
}

// ------------------------------------------------------------------ venues & partners
const VENUE_FIELDS = [
  { name: "kind", label: "Type", type: "select", options: [["venue", "Venue"], ["partner", "Partner (vendor)"]] },
  { name: "name", label: "Name", required: true },
  { name: "category", label: "Category", help: "Venue: hotel, beach, hall, garden… Partner: photography, catering, sound…" },
  { name: "area", label: "Area", placeholder: "Matara" },
  { name: "address", label: "Address" },
  { name: "capacity_min", label: "Guests from", type: "number", min: 0 },
  { name: "capacity_max", label: "Guests up to", type: "number", min: 0 },
  { name: "website", label: "Website / Instagram", type: "url" },
  { name: "phone", label: "Phone" },
  { name: "map_url", label: "Google Maps link", type: "url" },
  { name: "tags", label: "Tags (comma separated)", type: "tags", placeholder: "beachfront, outdoor, air-conditioned" },
  { name: "sort", label: "Order (lower first)", type: "number" },
  { name: "description", label: "Description", type: "textarea" },
  { name: "featured", label: "Featured", type: "checkbox" },
  { name: "published", label: "Show on the website", type: "checkbox", default: true },
  { name: "image", label: "Photo (JPG/PNG/WebP, under 8 MB)", type: "file", accept: "image/jpeg,image/png,image/webp" },
];

async function venues(host) {
  const add = h("button", { class: "button button-sm", type: "button" }, "+ Add venue or partner");
  const out = h("div");
  host.append(h("div", { class: "filter-bar" }, h("p", { class: "muted", style: "margin:0" }, "Only add venues and partners you actually work with."), add), out);
  const load = async () => {
    const rows = check(await client.from("venues").select("*").order("kind").order("sort").order("name"));
    out.textContent = "";
    if (!rows.length) return out.append(h("div", { class: "empty" }, h("p", {}, "No venues or partners yet.")));
    out.append(h("div", { class: "table-wrap" }, h("table", { class: "table" }, h("thead", {}, h("tr", {}, ["Name", "Type", "Area", "Guests", "Shown", ""].map((x) => h("th", {}, x)))), h("tbody", {}, rows.map((v) => h("tr", {}, h("td", {}, h("strong", {}, v.name), h("br"), h("small", { class: "muted" }, v.category || "")), h("td", {}, v.kind), h("td", {}, v.area || ""), h("td", {}, v.capacity_max ? `${v.capacity_min || 0}–${v.capacity_max}` : ""), h("td", {}, v.published ? "Yes" : "No"), h("td", {}, h("button", { class: "button button-ghost button-sm", type: "button", onclick: () => venueDrawer(v, load) }, "Edit"))))))));
  };
  add.addEventListener("click", () => venueDrawer(null, load));
  await load();
}

function venueDrawer(v, reload) {
  const d = drawer(v ? v.name : "New venue or partner", "Directory");
  const form = h("form", { class: "panel-card glass" }, buildFields(VENUE_FIELDS, v || { kind: "venue", published: true }));
  const save = h("button", { class: "button", type: "submit" }, "Save");
  const actions = h("div", { class: "form-actions" }, save);
  if (v) {
    const del = h("button", { class: "button button-ghost", type: "button" }, "Delete");
    del.addEventListener("click", async () => {
      if (!confirm(`Delete ${v.name}?`)) return;
      await client.from("venues").delete().eq("id", v.id);
      d.close();
      reload();
    });
    actions.append(del);
  }
  form.append(actions);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    setBusy(save, true);
    try {
      const val = readFields(form, VENUE_FIELDS);
      val.sort = val.sort ?? 0;
      const img = await uploadMedia(form.elements.image, "venues");
      if (img) val.image_url = img;
      check(v ? await client.from("venues").update(val).eq("id", v.id) : await client.from("venues").insert(val));
      toast("Saved.");
      d.close();
      reload();
    } catch (e2) {
      err(e2);
    } finally {
      setBusy(save, false);
    }
  });
  d.body.append(form);
}

// ------------------------------------------------------------------ payments
function paymentsTable(rows) {
  return h("div", { class: "table-wrap" }, h("table", { class: "table" }, h("thead", {}, h("tr", {}, ["When", "Order", "For", "Method", "Amount", "Status"].map((x) => h("th", {}, x)))), h("tbody", {}, rows.map((p) => h("tr", {}, h("td", {}, formatDate(p.created_at, { day: "numeric", month: "short", year: "numeric" }), h("br"), h("small", { class: "muted" }, formatTime(p.created_at))), h("td", { translate: "no" }, p.order_id, p.provider_ref ? h("small", { class: "muted" }, h("br"), `PayHere ${p.provider_ref}`) : ""), h("td", {}, p.kind), h("td", {}, p.method || ""), h("td", { class: "num" }, money(p.amount, p.currency)), h("td", {}, tag(p.status, { paid: "green", pending: "grey", failed: "red", cancelled: "red", refunded: "red", chargeback: "red" }, {})))))));
}

async function payments(host) {
  const rows = check(await client.from("payments").select("*").order("created_at", { ascending: false }).limit(500));
  const paid = rows.filter((p) => p.status === "paid");
  const exp = h("button", { class: "button button-ghost button-sm", type: "button" }, "Export CSV");
  exp.addEventListener("click", () => download("payments.csv", csv(rows, [["created_at", "When"], ["order_id", "Order"], ["kind", "Kind"], ["amount", "Amount"], ["currency", "Currency"], ["status", "Status"], ["method", "Method"], ["provider_ref", "PayHere ref"]])));
  host.append(
    h("dl", { class: "admin-stats" }, h("div", {}, h("dt", {}, "Paid payments"), h("dd", {}, paid.length)), h("div", {}, h("dt", {}, "Total received"), h("dd", { style: "font-size:1.6rem" }, money(paid.reduce((s, p) => s + Number(p.amount), 0))))),
    h("div", { class: "filter-bar" }, h("p", { class: "muted", style: "margin:0" }, "Payments are confirmed by PayHere automatically. Refunds are made in the PayHere dashboard."), exp),
    rows.length ? paymentsTable(rows) : h("div", { class: "empty" }, h("p", {}, "No payments yet."))
  );
}

// ------------------------------------------------------------------ settings
async function settingsTab(host) {
  const isAdmin = profile.role === "admin";
  const maxDay = h("input", { type: "number", min: "1", max: "20", value: settings.max_events_per_day ?? 2 });
  const dep = h("input", { type: "number", min: "0", max: "100", value: settings.deposit_percent ?? 30 });
  const save = h("button", { class: "button", type: "submit" }, "Save");
  const form = h("form", { class: "panel-card glass", style: "max-width:720px" }, h("h3", {}, "Bookings"), h("div", { class: "grid-2" }, h("label", { class: "field" }, h("span", {}, "Confirmed events per day before a date shows as full"), maxDay), h("label", { class: "field" }, h("span", {}, "Suggested deposit (% of quote)"), dep)), save);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    setBusy(save, true);
    const { error } = await client.from("settings").upsert([
      { key: "max_events_per_day", value: Number(maxDay.value), public: false },
      { key: "deposit_percent", value: Number(dep.value), public: false },
    ]);
    setBusy(save, false);
    if (error) return err(error);
    settings.max_events_per_day = Number(maxDay.value);
    settings.deposit_percent = Number(dep.value);
    toast("Settings saved.");
  });
  host.append(form);
  if (!isAdmin) return;
  // team
  const team = h("section", { class: "panel-card glass", style: "max-width:720px" }, h("h3", {}, "Team"), h("p", { class: "muted" }, "People get team access when an admin changes their role here. They must have signed in once (any account) first."));
  const list = h("div");
  const find = h("input", { class: "search-input", type: "email", placeholder: "Find a person by email" });
  const findBtn = h("button", { class: "button button-ghost button-sm", type: "button" }, "Find");
  const loadTeam = async (email) => {
    let q = client.from("profiles").select("*").order("role").limit(50);
    q = email ? q.ilike("email", email.trim()) : q.in("role", ["staff", "admin"]);
    const rows = check(await q);
    list.textContent = "";
    if (!rows.length) list.append(h("p", { class: "muted" }, email ? "Nobody with that email has signed in yet." : "No team members."));
    rows.forEach((p) => {
      const sel = h("select", { class: "select", "aria-label": `Role for ${p.email}`, disabled: p.id === user.id }, ["client", "staff", "admin"].map((r) => h("option", { value: r, selected: r === p.role }, r)));
      sel.addEventListener("change", async () => {
        const { error } = await client.from("profiles").update({ role: sel.value }).eq("id", p.id);
        error ? err(error) : toast(`${p.email} is now ${sel.value}.`);
      });
      list.append(h("div", { class: "booking-row", style: "cursor:default;grid-template-columns:1fr auto" }, h("div", {}, h("strong", {}, p.full_name || p.email), h("small", {}, p.email)), sel));
    });
  };
  findBtn.addEventListener("click", () => loadTeam(find.value));
  team.append(h("div", { class: "actions", style: "margin:0 0 1rem" }, find, findBtn), list);
  host.append(team);
  loadTeam();
}
