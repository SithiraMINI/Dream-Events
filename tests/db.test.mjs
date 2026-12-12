// Checks the database rules against a local Supabase (`supabase start`, then `supabase db reset`).
//   node tests/db.test.mjs
import { createClient } from "@supabase/supabase-js";
import assert from "node:assert/strict";
import fs from "node:fs";

for (const line of fs.readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}
const URL_ = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const anon = createClient(URL_, ANON, opts);
const service = createClient(URL_, SERVICE, opts);
const stamp = Date.now();

async function user(email, password = "Test-password-1") {
  const c = createClient(URL_, ANON, opts);
  const { error } = await c.auth.signUp({ email, password });
  if (error && !/registered/i.test(error.message)) throw error;
  const r = await c.auth.signInWithPassword({ email, password });
  if (r.error) throw r.error;
  return c;
}
const ok = (name) => console.log("  ✓", name);

// --- visitors ---------------------------------------------------------
const future = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10);
const clientEmail = `client${stamp}@example.com`;
{
  const { data, error } = await anon.rpc("create_booking", {
    payload: { name: "Test Client", email: clientEmail, phone: "0771234567", event_type: "wedding", event_date: future, guests: 120, services: ["decor", "sound"], notes: "Hello" },
  });
  assert.ifError(error);
  assert.match(data[0].ref, /^DE-\d+/);
  ok("a visitor can request a booking: " + data[0].ref);
  const list = await anon.from("bookings").select("*");
  assert.equal(list.data.length, 0);
  ok("a visitor cannot read bookings");
  const past = await anon.rpc("create_booking", { payload: { name: "X Y", email: "x@example.com", phone: "0771234567", event_type: "wedding", event_date: "2020-01-01" } });
  assert.ok(past.error);
  ok("dates in the past are refused");
  const rev = await anon.from("reviews").insert({ name: "Guest", rating: 5, body: "A wonderful evening, thank you!" });
  assert.ifError(rev.error);
  const rev2 = await anon.from("reviews").insert({ name: "Guest", rating: 5, body: "Sneaky approved review", approved: true });
  assert.ok(rev2.error);
  const seen = await anon.from("reviews").select("*").in("body", ["A wonderful evening, thank you!", "Sneaky approved review"]);
  assert.equal(seen.data.length, 0);
  ok("reviews can be written but only appear once approved");
  const lead = await anon.from("leads").insert({ source: "chat", phone: "0771234567", message: "Wedding in March" });
  assert.ifError(lead.error);
  assert.equal((await anon.from("leads").select("*")).data.length, 0);
  ok("enquiries can be sent but not read back");
}

// --- clients ------------------------------------------------------------
const client = await user(clientEmail);
{
  const { data } = await client.from("bookings").select("ref, status, event_date, booking_milestones(title, done)");
  assert.equal(data.length, 1);
  assert.equal(data[0].booking_milestones.length, 6);
  ok("the client sees their booking (matched by email) with its plan");
  const up = await client.from("bookings").update({ status: "confirmed", paid_total: 999999 }).eq("ref", data[0].ref).select();
  assert.equal(up.data?.length || 0, 0);
  ok("the client cannot change their booking");
  const other = await user(`other${stamp}@example.com`);
  assert.equal((await other.from("bookings").select("*")).data.length, 0);
  ok("other people cannot see it");
  const me = (await client.auth.getUser()).data.user;
  const role = await client.from("profiles").update({ role: "admin" }).eq("id", me.id);
  assert.ok(role.error);
  ok("people cannot make themselves admins");
  const b = (await client.from("bookings").select("id")).data[0];
  const msg = await client.from("booking_messages").insert({ booking_id: b.id, sender_id: me.id, body: "Can we add fireworks?" });
  assert.ifError(msg.error);
  const fake = await client.from("booking_messages").insert({ booking_id: b.id, sender_id: me.id, body: "I am staff", from_staff: true });
  assert.ok(fake.error);
  ok("clients can message the team (but not pretend to be staff)");
}

// --- the team -----------------------------------------------------------
const adminEmail = "dreammakerofc@gmail.com";
const admin = await user(adminEmail, "Admin-password-1");
{
  const me = (await admin.auth.getUser()).data.user;
  const p = await admin.from("profiles").select("role").eq("id", me.id).single();
  assert.equal(p.data.role, "admin");
  ok("the listed admin email becomes an admin on sign-up");
  const all = await admin.from("bookings").select("id, ref, status").eq("event_date", future).neq("status", "cancelled");
  assert.ok(all.data.length >= 1);
  const b = all.data[0];
  const up = await admin.from("bookings").update({ status: "confirmed", quote_total: 500000, deposit_amount: 150000 }).eq("id", b.id).select().single();
  assert.ifError(up.error);
  ok("admins see and update bookings");
  await admin.from("settings").update({ value: 1 }).eq("key", "max_events_per_day");
  const un = await anon.rpc("unavailable_dates", { from_day: future, to_day: future });
  assert.equal(un.data.length, 1);
  assert.equal(un.data[0].reason, "full");
  const again = await anon.rpc("create_booking", { payload: { name: "Late Comer", email: "late@example.com", phone: "0771234567", event_type: "corporate", event_date: future } });
  assert.match(again.error?.message || "", /date_unavailable/);
  ok("a full date shows as unavailable and cannot be booked");
  await admin.from("settings").update({ value: 2 }).eq("key", "max_events_per_day");
  const leads = await admin.from("leads").select("*");
  assert.ok(leads.data.length >= 1);
  ok("admins read enquiries");
  const rv = await admin.from("reviews").update({ approved: true }).eq("name", "Guest").select();
  assert.ok(rv.data.length >= 1);
  assert.ok((await anon.from("reviews").select("*")).data.length >= 1);
  ok("approved reviews are public");
}

// --- events & tickets ---------------------------------------------------
{
  const ev = await admin
    .from("events")
    .insert({ slug: `test-night-${stamp}`, title: "Test Night", starts_at: new Date(Date.now() + 20 * 864e5).toISOString(), status: "published", ticketing: true })
    .select()
    .single();
  assert.ifError(ev.error);
  const types = await admin
    .from("ticket_types")
    .insert([
      { event_id: ev.data.id, name: "General", price: 2500, capacity: 3, sort: 1 },
      { event_id: ev.data.id, name: "Free pass", price: 0, capacity: 10, sort: 2 },
    ])
    .select();
  assert.ifError(types.error);
  const [general, free] = types.data;
  const seenTypes = await anon.from("ticket_types").select("*").eq("event_id", ev.data.id);
  assert.equal(seenTypes.data.length, 2);
  ok("published events and their tickets are public");
  const o = await anon.rpc("create_ticket_order", { p_event: ev.data.id, p_items: [{ type: general.id, qty: 2 }], p_name: "Buyer One", p_email: "buyer@example.com", p_phone: "0771234567" });
  assert.ifError(o.error);
  assert.equal(Number(o.data[0].total), 5000);
  assert.equal(o.data[0].status, "pending");
  ok("ticket orders are priced by the database: LKR " + o.data[0].total);
  const tooMany = await anon.rpc("create_ticket_order", { p_event: ev.data.id, p_items: [{ type: general.id, qty: 2 }], p_name: "Buyer Two", p_email: "b2@example.com", p_phone: "0771234567" });
  assert.match(tooMany.error?.message || "", /sold_out/);
  ok("unpaid orders hold their tickets for 30 minutes (no overselling)");
  const direct = await anon.rpc("issue_tickets", { p_order: o.data[0].id });
  assert.ok(direct.error);
  ok("visitors cannot mark orders as paid");
  const paid = await service.rpc("issue_tickets", { p_order: o.data[0].id });
  assert.ifError(paid.error);
  const view = await anon.rpc("get_ticket_order", { p_order: o.data[0].id, p_token: o.data[0].access_token });
  assert.equal(view.data.tickets.length, 2);
  const wrong = await anon.rpc("get_ticket_order", { p_order: o.data[0].id, p_token: crypto.randomUUID() });
  assert.equal(wrong.data, null);
  ok("paid orders get ticket codes, visible only with the private link");
  const fr = await anon.rpc("create_ticket_order", { p_event: ev.data.id, p_items: [{ type: free.id, qty: 1 }], p_name: "Free Guest", p_email: "free@example.com", p_phone: "0771234567" });
  assert.equal(fr.data[0].status, "paid");
  ok("free tickets are issued straight away");
  const code = view.data.tickets[0].code;
  const c1 = await admin.rpc("check_in_ticket", { p_code: code });
  assert.equal(c1.data.ok, true);
  const c2 = await admin.rpc("check_in_ticket", { p_code: code });
  assert.equal(c2.data.reason, "already");
  const c3 = await client.rpc("check_in_ticket", { p_code: code });
  assert.ok(c3.error);
  ok("the team checks tickets in at the door (once only)");
}

// --- invitations --------------------------------------------------------
{
  const inv = await client
    .from("invitations")
    .insert({ title: "Nimal & Ayesha", starts_at: new Date(Date.now() + 60 * 864e5).toISOString(), published: true, ask_meal: true, meal_options: ["Vegetarian", "Fish"] })
    .select()
    .single();
  assert.ifError(inv.error);
  const pub = await anon.from("invitations").select("*").eq("slug", inv.data.slug).single();
  assert.equal(pub.data.title, "Nimal & Ayesha");
  const r = await anon.from("rsvps").insert({ invitation_id: inv.data.id, name: "Guest One", attending: true, party_size: 2, meal: "Fish" });
  assert.ifError(r.error);
  assert.equal((await anon.from("rsvps").select("*")).data.length, 0);
  const sum = await client.rpc("rsvp_summary", { p_invitation: inv.data.id });
  assert.equal(sum.data.guests, 2);
  const other = await user(`other${stamp}@example.com`);
  assert.equal((await other.rpc("rsvp_summary", { p_invitation: inv.data.id })).data, null);
  ok("invitations are public once published; replies are private to the host");
}

console.log("\nAll database checks passed.");
