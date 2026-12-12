-- =====================================================================
-- Dream Events — database schema
-- Run this once in Supabase: Dashboard → SQL Editor → New query → paste → Run.
-- It is safe to run on a new, empty project.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Profiles & roles
-- ---------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  email text,
  full_name text,
  phone text,
  role text not null default 'client' check (role in ('client', 'staff', 'admin')),
  created_at timestamptz not null default now()
);
comment on table public.profiles is 'One row per signed-in person. Set role = ''admin'' for the Dream Events team.';

-- Admin emails listed here become admins automatically when they first sign in.
create table public.settings (
  key text primary key,
  value jsonb not null,
  public boolean not null default false,
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  admins jsonb;
begin
  select value into admins from public.settings where key = 'admin_emails';
  insert into public.profiles (id, email, full_name, phone, role)
  values (
    new.id,
    new.email,
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    nullif(new.raw_user_meta_data ->> 'phone', ''),
    case when admins is not null and admins ? lower(new.email) then 'admin' else 'client' end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('staff', 'admin'));
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- Only admins may change anyone's role (people cannot make themselves admins).
create or replace function public.protect_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Signed-in people can't promote themselves; only an admin can change roles.
  -- Direct database access (the Supabase SQL editor, the service key) has no user and is allowed.
  if new.role is distinct from old.role and auth.uid() is not null and not public.is_admin() then
    raise exception 'not allowed to change role';
  end if;
  return new;
end;
$$;

create or replace function public.try_uuid(v text)
returns uuid
language plpgsql
immutable
as $$
begin
  return v::uuid;
exception when others then
  return null;
end;
$$;

create or replace function public.jwt_email()
returns text
language sql
stable
as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''));
$$;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Availability
-- ---------------------------------------------------------------------
create table public.blocked_dates (
  day date primary key,
  reason text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Bookings
-- ---------------------------------------------------------------------
create sequence public.booking_number start 1001;

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique default ('DE-' || nextval('public.booking_number')::text),
  user_id uuid references auth.users on delete set null,
  name text not null check (char_length(name) between 2 and 120),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text not null check (char_length(phone) between 7 and 30),
  event_type text not null check (event_type in ('wedding', 'corporate', 'concert', 'festival', 'private', 'cultural', 'other')),
  package text,
  event_date date,
  date_flexible boolean not null default false,
  start_time text,
  guests integer check (guests is null or guests between 1 and 100000),
  venue text,
  area text,
  services text[] not null default '{}',
  budget text,
  notes text check (notes is null or char_length(notes) <= 4000),
  lang text not null default 'en',
  status text not null default 'new' check (status in ('new', 'contacted', 'quoted', 'confirmed', 'completed', 'cancelled')),
  quote_total numeric(12, 2) check (quote_total is null or quote_total >= 0),
  deposit_amount numeric(12, 2) check (deposit_amount is null or deposit_amount >= 0),
  paid_total numeric(12, 2) not null default 0,
  currency text not null default 'LKR',
  admin_notes text,
  pay_token uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index bookings_event_date_idx on public.bookings (event_date);
create index bookings_email_idx on public.bookings (lower(email));
create index bookings_user_idx on public.bookings (user_id);
create trigger bookings_touch before update on public.bookings for each row execute function public.touch_updated_at();

create table public.booking_milestones (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings on delete cascade,
  title text not null,
  due_date date,
  done boolean not null default false,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
create index on public.booking_milestones (booking_id);

create table public.booking_messages (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings on delete cascade,
  sender_id uuid references auth.users on delete set null,
  from_staff boolean not null default false,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index on public.booking_messages (booking_id, created_at);

create table public.booking_documents (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings on delete cascade,
  name text not null,
  path text not null,
  created_at timestamptz not null default now()
);
create index on public.booking_documents (booking_id);

-- Who may see a booking: the team, the person who made it, or anyone signed in with the same (confirmed) email.
create or replace function public.can_see_booking(bid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_staff() or exists (
    select 1 from public.bookings b
    where b.id = bid and auth.uid() is not null and (b.user_id = auth.uid() or lower(b.email) = public.jwt_email())
  );
$$;

-- ---------------------------------------------------------------------
-- Payments (written only by the server: api/payhere/*)
-- ---------------------------------------------------------------------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id text not null unique,
  kind text not null check (kind in ('deposit', 'balance', 'tickets')),
  booking_id uuid references public.bookings on delete set null,
  ticket_order_id uuid,
  amount numeric(12, 2) not null check (amount > 0),
  currency text not null default 'LKR',
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'cancelled', 'refunded', 'chargeback')),
  provider text not null default 'payhere',
  provider_ref text,
  method text,
  raw jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.payments (booking_id);
create index on public.payments (ticket_order_id);
create trigger payments_touch before update on public.payments for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- Public events & tickets
-- ---------------------------------------------------------------------
create table public.events (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null,
  subtitle text,
  description text,
  category text not null default 'concert' check (category in ('concert', 'festival', 'cultural', 'corporate', 'community', 'other')),
  starts_at timestamptz not null,
  ends_at timestamptz,
  venue_name text,
  venue_address text,
  map_url text,
  cover_url text,
  lineup text[] not null default '{}',
  status text not null default 'draft' check (status in ('draft', 'published', 'cancelled')),
  ticketing boolean not null default false,
  i18n jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.events (starts_at);
create trigger events_touch before update on public.events for each row execute function public.touch_updated_at();

create table public.ticket_types (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  name text not null,
  description text,
  price numeric(12, 2) not null default 0 check (price >= 0),
  currency text not null default 'LKR',
  capacity integer not null default 100 check (capacity >= 0),
  sold integer not null default 0,
  per_order_limit integer not null default 10 check (per_order_limit between 1 and 50),
  sales_end timestamptz,
  active boolean not null default true,
  sort integer not null default 0
);
create index on public.ticket_types (event_id);

create table public.ticket_orders (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique default ('TK-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  event_id uuid not null references public.events on delete restrict,
  user_id uuid references auth.users on delete set null,
  buyer_name text not null check (char_length(buyer_name) between 2 and 120),
  buyer_email text not null check (buyer_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  buyer_phone text not null check (char_length(buyer_phone) between 7 and 30),
  items jsonb not null,
  total numeric(12, 2) not null,
  currency text not null default 'LKR',
  status text not null default 'pending' check (status in ('pending', 'paid', 'cancelled', 'expired', 'refunded')),
  access_token uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index on public.ticket_orders (event_id);
create index on public.ticket_orders (lower(buyer_email));
alter table public.payments add constraint payments_ticket_order_fk foreign key (ticket_order_id) references public.ticket_orders on delete set null;

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.ticket_orders on delete cascade,
  ticket_type_id uuid not null references public.ticket_types on delete restrict,
  code text not null unique,
  checked_in_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.tickets (order_id);

-- ---------------------------------------------------------------------
-- E-invitations & RSVPs
-- ---------------------------------------------------------------------
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  slug text not null unique default lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
  kind text not null default 'wedding' check (kind in ('wedding', 'engagement', 'birthday', 'corporate', 'party', 'other')),
  title text not null check (char_length(title) between 2 and 140),
  hosts text,
  message text check (message is null or char_length(message) <= 2000),
  starts_at timestamptz not null,
  venue text,
  address text,
  map_url text,
  dress_code text,
  theme text not null default 'pearl' check (theme in ('pearl', 'lagoon', 'twilight', 'blush', 'gold')),
  cover text,
  rsvp_deadline date,
  ask_meal boolean not null default false,
  meal_options text[] not null default '{}',
  max_party integer not null default 4 check (max_party between 1 and 20),
  published boolean not null default false,
  lang text not null default 'en',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.invitations (owner_id);
create trigger invitations_touch before update on public.invitations for each row execute function public.touch_updated_at();

create table public.rsvps (
  id uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references public.invitations on delete cascade,
  name text not null check (char_length(name) between 2 and 120),
  contact text check (contact is null or char_length(contact) <= 120),
  attending boolean not null,
  party_size integer not null default 1 check (party_size between 0 and 20),
  meal text,
  message text check (message is null or char_length(message) <= 1000),
  created_at timestamptz not null default now()
);
create index on public.rsvps (invitation_id);

-- ---------------------------------------------------------------------
-- Reviews, enquiries, venues & partners
-- ---------------------------------------------------------------------
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete set null,
  name text not null check (char_length(name) between 2 and 80),
  event_type text,
  event_name text,
  rating integer not null check (rating between 1 and 5),
  body text not null check (char_length(body) between 10 and 1500),
  approved boolean not null default false,
  featured boolean not null default false,
  reply text,
  created_at timestamptz not null default now()
);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  source text not null default 'contact' check (source in ('contact', 'chat', 'newsletter', 'event-waitlist', 'partner', 'other')),
  name text check (name is null or char_length(name) <= 120),
  email text check (email is null or char_length(email) <= 160),
  phone text check (phone is null or char_length(phone) <= 40),
  message text check (message is null or char_length(message) <= 4000),
  lang text,
  page text,
  handled boolean not null default false,
  created_at timestamptz not null default now(),
  check (email is not null or phone is not null)
);

create table public.venues (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'venue' check (kind in ('venue', 'partner')),
  name text not null,
  category text,
  area text,
  address text,
  capacity_min integer,
  capacity_max integer,
  description text,
  image_url text,
  website text,
  phone text,
  map_url text,
  tags text[] not null default '{}',
  featured boolean not null default false,
  published boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.settings enable row level security;
alter table public.blocked_dates enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_milestones enable row level security;
alter table public.booking_messages enable row level security;
alter table public.booking_documents enable row level security;
alter table public.payments enable row level security;
alter table public.events enable row level security;
alter table public.ticket_types enable row level security;
alter table public.ticket_orders enable row level security;
alter table public.tickets enable row level security;
alter table public.invitations enable row level security;
alter table public.rsvps enable row level security;
alter table public.reviews enable row level security;
alter table public.leads enable row level security;
alter table public.venues enable row level security;

-- profiles
create policy "read own profile or staff" on public.profiles for select using (id = auth.uid() or public.is_staff());
create policy "update own profile" on public.profiles for update using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());
create trigger profiles_protect_role before update on public.profiles for each row execute function public.protect_role();

-- settings: public ones readable by all; the team manages all
create policy "read public settings" on public.settings for select using (public or public.is_staff());
create policy "staff manage settings" on public.settings for all using (public.is_staff()) with check (public.is_staff());

-- blocked dates: the team only (visitors use unavailable_dates())
create policy "staff manage blocked dates" on public.blocked_dates for all using (public.is_staff()) with check (public.is_staff());

-- bookings: created through create_booking(); readable by owner & team; changed by the team
create policy "owner or staff read bookings" on public.bookings for select using (
  public.is_staff() or (auth.uid() is not null and (user_id = auth.uid() or lower(email) = public.jwt_email()))
);
create policy "staff add bookings" on public.bookings for insert with check (public.is_staff());
create policy "staff update bookings" on public.bookings for update using (public.is_staff()) with check (public.is_staff());
create policy "staff delete bookings" on public.bookings for delete using (public.is_staff());

create policy "see milestones" on public.booking_milestones for select using (public.can_see_booking(booking_id));
create policy "staff manage milestones" on public.booking_milestones for all using (public.is_staff()) with check (public.is_staff());

create policy "see messages" on public.booking_messages for select using (public.can_see_booking(booking_id));
create policy "client sends messages" on public.booking_messages for insert
  with check (public.can_see_booking(booking_id) and sender_id = auth.uid() and (from_staff = false or public.is_staff()));
create policy "staff manage messages" on public.booking_messages for delete using (public.is_staff());

create policy "see documents" on public.booking_documents for select using (public.can_see_booking(booking_id));
create policy "staff manage documents" on public.booking_documents for all using (public.is_staff()) with check (public.is_staff());

create policy "see payments" on public.payments for select using (public.is_staff() or (booking_id is not null and public.can_see_booking(booking_id)));

-- events & tickets
create policy "read published events" on public.events for select using (status <> 'draft' or public.is_staff());
create policy "staff manage events" on public.events for all using (public.is_staff()) with check (public.is_staff());
create policy "read ticket types" on public.ticket_types for select using (
  public.is_staff() or exists (select 1 from public.events e where e.id = event_id and e.status <> 'draft')
);
create policy "staff manage ticket types" on public.ticket_types for all using (public.is_staff()) with check (public.is_staff());
create policy "buyer or staff read orders" on public.ticket_orders for select using (
  public.is_staff() or (auth.uid() is not null and (user_id = auth.uid() or lower(buyer_email) = public.jwt_email()))
);
create policy "staff manage orders" on public.ticket_orders for update using (public.is_staff()) with check (public.is_staff());
create policy "buyer or staff read tickets" on public.tickets for select using (
  public.is_staff() or exists (
    select 1 from public.ticket_orders o where o.id = order_id and auth.uid() is not null and (o.user_id = auth.uid() or lower(o.buyer_email) = public.jwt_email())
  )
);
create policy "staff manage tickets" on public.tickets for update using (public.is_staff()) with check (public.is_staff());

-- invitations & RSVPs
create policy "read published or own invitations" on public.invitations for select using (published or owner_id = auth.uid() or public.is_staff());
create policy "owner creates invitations" on public.invitations for insert with check (owner_id = auth.uid());
create policy "owner edits invitations" on public.invitations for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "owner deletes invitations" on public.invitations for delete using (owner_id = auth.uid() or public.is_staff());
create policy "guests reply to published invitations" on public.rsvps for insert with check (
  exists (select 1 from public.invitations i where i.id = invitation_id and i.published and (i.rsvp_deadline is null or i.rsvp_deadline >= current_date))
);
create policy "owner reads replies" on public.rsvps for select using (
  public.is_staff() or exists (select 1 from public.invitations i where i.id = invitation_id and i.owner_id = auth.uid())
);
create policy "owner removes replies" on public.rsvps for delete using (
  exists (select 1 from public.invitations i where i.id = invitation_id and i.owner_id = auth.uid())
);

-- reviews: anyone may write one, only approved ones are shown
create policy "read approved reviews" on public.reviews for select using (approved or public.is_staff());
create policy "anyone writes a review" on public.reviews for insert with check (approved = false and featured = false and reply is null and (user_id is null or user_id = auth.uid()));
create policy "staff manage reviews" on public.reviews for update using (public.is_staff()) with check (public.is_staff());
create policy "staff delete reviews" on public.reviews for delete using (public.is_staff());

-- leads: anyone may send, the team reads
create policy "anyone sends an enquiry" on public.leads for insert with check (handled = false);
create policy "staff read enquiries" on public.leads for select using (public.is_staff());
create policy "staff manage enquiries" on public.leads for update using (public.is_staff()) with check (public.is_staff());
create policy "staff delete enquiries" on public.leads for delete using (public.is_staff());

-- venues & partners
create policy "read published venues" on public.venues for select using (published or public.is_staff());
create policy "staff manage venues" on public.venues for all using (public.is_staff()) with check (public.is_staff());

-- ---------------------------------------------------------------------
-- Functions the website calls
-- ---------------------------------------------------------------------

-- Dates that cannot be booked between two days: blocked by the team, or already full.
create or replace function public.unavailable_dates(from_day date, to_day date)
returns table (day date, reason text)
language sql
stable
security definer
set search_path = public
as $$
  with cap as (
    select coalesce((select (value #>> '{}')::int from public.settings where key = 'max_events_per_day'), 2) as n
  )
  select d.day, 'blocked'::text from public.blocked_dates d where d.day between from_day and to_day
  union
  select b.event_date, 'full'::text
  from public.bookings b, cap
  where b.event_date between from_day and to_day and b.status in ('confirmed', 'completed')
  group by b.event_date, cap.n
  having count(*) >= cap.n;
$$;

-- A visitor's booking request. Returns the reference number.
create or replace function public.create_booking(payload jsonb)
returns table (id uuid, ref text)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  d date := nullif(payload ->> 'event_date', '')::date;
  b public.bookings;
begin
  if d is not null then
    if d < current_date then
      raise exception 'invalid_input: date in the past';
    end if;
    if exists (select 1 from public.unavailable_dates(d, d)) then
      raise exception 'date_unavailable';
    end if;
  end if;
  insert into public.bookings (user_id, name, email, phone, event_type, package, event_date, date_flexible, start_time, guests, venue, area, services, budget, notes, lang)
  values (
    auth.uid(),
    trim(payload ->> 'name'),
    lower(trim(payload ->> 'email')),
    trim(payload ->> 'phone'),
    coalesce(nullif(payload ->> 'event_type', ''), 'other'),
    nullif(payload ->> 'package', ''),
    d,
    coalesce((payload ->> 'date_flexible')::boolean, false),
    nullif(payload ->> 'start_time', ''),
    nullif(payload ->> 'guests', '')::int,
    nullif(trim(payload ->> 'venue'), ''),
    nullif(trim(payload ->> 'area'), ''),
    coalesce(array(select jsonb_array_elements_text(payload -> 'services')), '{}'),
    nullif(payload ->> 'budget', ''),
    nullif(trim(payload ->> 'notes'), ''),
    coalesce(nullif(payload ->> 'lang', ''), 'en')
  )
  returning * into b;

  -- a starting plan the client can follow in their portal
  insert into public.booking_milestones (booking_id, title, sort) values
    (b.id, 'Request received', 1),
    (b.id, 'Consultation call', 2),
    (b.id, 'Proposal & quote', 3),
    (b.id, 'Deposit to secure the date', 4),
    (b.id, 'Final details & run sheet', 5),
    (b.id, 'Event day', 6);
  update public.booking_milestones set done = true where booking_id = b.id and sort = 1;

  return query select b.id, b.ref;
end;
$$;

-- Reserve tickets. Prices come from the database, never from the browser.
create or replace function public.create_ticket_order(p_event uuid, p_items jsonb, p_name text, p_email text, p_phone text)
returns table (id uuid, ref text, total numeric, access_token uuid, status text)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  ev public.events;
  it jsonb;
  tt public.ticket_types;
  qty int;
  held int;
  lines jsonb := '[]'::jsonb;
  v_total numeric(12, 2) := 0;
  o public.ticket_orders;
  t_count int := 0;
begin
  select * into ev from public.events where events.id = p_event;
  if ev.id is null or ev.status <> 'published' or not ev.ticketing or ev.starts_at < now() then
    raise exception 'not_on_sale';
  end if;
  for it in select * from jsonb_array_elements(p_items) loop
    qty := coalesce((it ->> 'qty')::int, 0);
    continue when qty <= 0;
    select * into tt from public.ticket_types where ticket_types.id = (it ->> 'type')::uuid and event_id = ev.id for update;
    if tt.id is null or not tt.active or (tt.sales_end is not null and tt.sales_end < now()) then
      raise exception 'not_on_sale';
    end if;
    if qty > tt.per_order_limit then
      raise exception 'invalid_input: too many tickets';
    end if;
    -- tickets held by unpaid orders from the last 30 minutes count as taken
    select coalesce(sum((x ->> 'qty')::int), 0) into held
    from public.ticket_orders o2, jsonb_array_elements(o2.items) x
    where o2.event_id = ev.id and o2.status = 'pending' and o2.created_at > now() - interval '30 minutes' and (x ->> 'type')::uuid = tt.id;
    if tt.sold + held + qty > tt.capacity then
      raise exception 'sold_out';
    end if;
    lines := lines || jsonb_build_object('type', tt.id, 'name', tt.name, 'qty', qty, 'price', tt.price);
    v_total := v_total + tt.price * qty;
    t_count := t_count + qty;
  end loop;
  if t_count = 0 then
    raise exception 'invalid_input: no tickets chosen';
  end if;

  insert into public.ticket_orders (event_id, user_id, buyer_name, buyer_email, buyer_phone, items, total)
  values (ev.id, auth.uid(), trim(p_name), lower(trim(p_email)), trim(p_phone), lines, v_total)
  returning * into o;

  if v_total = 0 then
    perform public.issue_tickets(o.id);
    select * into o from public.ticket_orders where ticket_orders.id = o.id;
  end if;
  return query select o.id, o.ref, o.total, o.access_token, o.status;
end;
$$;

-- Mark an order paid and create its tickets (called by the payment webhook, or for free tickets).
create or replace function public.issue_tickets(p_order uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.ticket_orders;
  x jsonb;
  i int;
begin
  select * into o from public.ticket_orders where id = p_order for update;
  if o.id is null or o.status = 'paid' then
    return;
  end if;
  update public.ticket_orders set status = 'paid', paid_at = now() where id = o.id;
  for x in select * from jsonb_array_elements(o.items) loop
    update public.ticket_types set sold = sold + (x ->> 'qty')::int where id = (x ->> 'type')::uuid;
    for i in 1 .. (x ->> 'qty')::int loop
      insert into public.tickets (order_id, ticket_type_id, code)
      values (o.id, (x ->> 'type')::uuid, upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)));
    end loop;
  end loop;
end;
$$;
revoke all on function public.issue_tickets(uuid) from public, anon, authenticated;

-- A ticket order and its tickets, for whoever holds the private link.
create or replace function public.get_ticket_order(p_order uuid, p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'order', to_jsonb(o) - 'access_token' - 'user_id',
    'event', jsonb_build_object('title', e.title, 'slug', e.slug, 'starts_at', e.starts_at, 'venue_name', e.venue_name, 'venue_address', e.venue_address, 'cover_url', e.cover_url),
    'tickets', coalesce((
      select jsonb_agg(jsonb_build_object('code', t.code, 'type', tt.name, 'checked_in_at', t.checked_in_at) order by tt.sort, t.code)
      from public.tickets t join public.ticket_types tt on tt.id = t.ticket_type_id
      where t.order_id = o.id
    ), '[]'::jsonb)
  )
  from public.ticket_orders o join public.events e on e.id = o.event_id
  where o.id = p_order and o.access_token = p_token;
$$;

-- Door check-in for the team.
create or replace function public.check_in_ticket(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  t public.tickets;
  info jsonb;
begin
  if not public.is_staff() then
    raise exception 'not allowed';
  end if;
  select * into t from public.tickets where code = upper(trim(p_code)) for update;
  if t.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  select jsonb_build_object('event', e.title, 'type', tt.name, 'buyer', o.buyer_name, 'status', o.status)
    into info
  from public.ticket_orders o join public.events e on e.id = o.event_id join public.ticket_types tt on tt.id = t.ticket_type_id
  where o.id = t.order_id;
  if info ->> 'status' <> 'paid' then
    return info || jsonb_build_object('ok', false, 'reason', 'unpaid');
  end if;
  if t.checked_in_at is not null then
    return info || jsonb_build_object('ok', false, 'reason', 'already', 'at', t.checked_in_at);
  end if;
  update public.tickets set checked_in_at = now() where id = t.id;
  return info || jsonb_build_object('ok', true);
end;
$$;

-- Public summary of reviews (count and average), so the site can show them without listing everything.
create or replace function public.review_summary()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('count', count(*), 'average', round(coalesce(avg(rating), 0), 1))
  from public.reviews where approved;
$$;

-- RSVP totals for an invitation's owner.
create or replace function public.rsvp_summary(p_invitation uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when exists (select 1 from public.invitations i where i.id = p_invitation and (i.owner_id = auth.uid() or public.is_staff()))
  then (
    select jsonb_build_object(
      'replies', count(*),
      'attending', count(*) filter (where attending),
      'declined', count(*) filter (where not attending),
      'guests', coalesce(sum(party_size) filter (where attending), 0)
    ) from public.rsvps where invitation_id = p_invitation
  ) end;
$$;

-- What the private payment link shows: enough to pay, nothing more.
create or replace function public.booking_for_payment(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'ref', b.ref, 'name', split_part(b.name, ' ', 1), 'event_type', b.event_type, 'event_date', b.event_date,
    'package', b.package, 'status', b.status, 'quote_total', b.quote_total, 'deposit_amount', b.deposit_amount,
    'paid_total', b.paid_total, 'currency', b.currency
  )
  from public.bookings b where b.pay_token = p_token;
$$;

grant execute on function public.unavailable_dates(date, date) to anon, authenticated;
grant execute on function public.booking_for_payment(uuid) to anon, authenticated;
grant execute on function public.create_booking(jsonb) to anon, authenticated;
grant execute on function public.create_ticket_order(uuid, jsonb, text, text, text) to anon, authenticated;
grant execute on function public.get_ticket_order(uuid, uuid) to anon, authenticated;
grant execute on function public.check_in_ticket(text) to authenticated;
grant execute on function public.review_summary() to anon, authenticated;
grant execute on function public.rsvp_summary(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- File storage
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('media', 'media', true, 8388608, array['image/jpeg', 'image/png', 'image/webp']),
  ('documents', 'documents', false, 20971520, null)
on conflict (id) do nothing;

-- media: public images. The team uploads anything; signed-in people may upload into invitations/<their id>/
create policy "media is public" on storage.objects for select using (bucket_id = 'media');
create policy "staff upload media" on storage.objects for insert with check (bucket_id = 'media' and public.is_staff());
create policy "staff change media" on storage.objects for update using (bucket_id = 'media' and public.is_staff());
create policy "staff remove media" on storage.objects for delete using (bucket_id = 'media' and public.is_staff());
create policy "people upload invitation covers" on storage.objects for insert
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = 'invitations' and (storage.foldername(name))[2] = auth.uid()::text);

-- documents: private files per booking, stored as <booking id>/<file name>
create policy "read booking documents" on storage.objects for select
  using (bucket_id = 'documents' and public.can_see_booking(public.try_uuid((storage.foldername(name))[1])));
create policy "staff upload documents" on storage.objects for insert with check (bucket_id = 'documents' and public.is_staff());
create policy "staff remove documents" on storage.objects for delete using (bucket_id = 'documents' and public.is_staff());

-- ---------------------------------------------------------------------
-- Live updates for portal messages
-- ---------------------------------------------------------------------
alter publication supabase_realtime add table public.booking_messages;

-- ---------------------------------------------------------------------
-- Starting settings (change them in the admin dashboard)
-- ---------------------------------------------------------------------
insert into public.settings (key, value, public) values
  ('max_events_per_day', '2', true),
  ('deposit_percent', '30', true),
  ('admin_emails', '["dreammakerofc@gmail.com"]', false)
on conflict (key) do nothing;
