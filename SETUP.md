# Setting up Dream Events online

The website works without any setup: pages, the 3D scenes, the planner, the chat assistant and booking requests by WhatsApp or email all run on their own.

Four services turn on the rest:

| Service | What it turns on | Cost to start |
|---|---|---|
| **Supabase** (database and logins) | Booking requests saved online, My account, the team dashboard, reviews, events and tickets, invitations and RSVPs, enquiries | Free plan |
| **PayHere** (payments) | Card, eZ Cash, mCash and bank-app payments for deposits and tickets | No monthly fee; a fee on each payment |
| **Vercel** (hosting) | The live website and its payment functions | Free plan |
| **Google** (optional) | Analytics and the "Review us on Google" button | Free |

Do the steps in this order: Supabase, then Vercel, then PayHere.

---

## 1. Supabase: database and logins

1. Create a free account at **supabase.com** and click **New project**.
   - Name: `dream-events`.
   - Region: **Singapore** (closest to Sri Lanka).
   - Save the database password somewhere safe.
2. When the project is ready, open **SQL Editor → New query**.
3. Open `supabase/migrations/20261212000000_dream_events.sql` from this repository, copy all of it, paste it in, and click **Run**. This creates every table, security rule, storage folder and function.
4. **Choose who runs the team dashboard.** The SQL makes `dreammakerofc@gmail.com` an admin when that address signs up. To use other addresses, run this in the SQL Editor (put your own addresses in):

   ```sql
   update public.settings
   set value = '["dreammakerofc@gmail.com", "another.person@example.com"]'
   where key = 'admin_emails';
   ```

   If someone has **already** signed up and needs admin access, run:

   ```sql
   update public.profiles set role = 'admin'
   where id = (select id from auth.users where email = 'their.email@example.com');
   ```

   Admins can then give other people the *staff* or *admin* role from **Team dashboard → Settings**.
5. Open **Authentication → URL Configuration**:
   - **Site URL:** your live address, for example `https://dream-events.vercel.app` (or your own domain).
   - **Redirect URLs:** add `https://dream-events.vercel.app/**` and, if you have one, `https://yourdomain.lk/**`.
6. **Emails:** Supabase's built-in email sender only sends a few emails an hour, which is fine for testing. Before launch, open **Authentication → Emails → SMTP Settings** and connect a real email service (for example Brevo, Resend or Zoho Mail) so sign-in emails always arrive.
7. Open **Project Settings → API keys** and copy these values for step 2:
   - **Project URL**
   - **anon / publishable key** (safe for the browser)
   - **service_role / secret key** (**secret**: only ever put it in Vercel, never in the code or a message)

## 2. Vercel: the live website

The repository is already set up for Vercel (`vercel.json`). If the project is not on Vercel yet, import it: **Add New → Project → SithiraMINI/Dream-Events → Deploy**.

Then open the project's **Settings → Environment Variables** and add:

| Name | Value | Needed for |
|---|---|---|
| `SITE_URL` | `https://dream-events.vercel.app` (or your domain, no slash at the end) | Links in emails and payments, search engines |
| `SUPABASE_URL` | Project URL from Supabase | Everything online |
| `SUPABASE_ANON_KEY` | anon / publishable key | Everything online |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role / secret key (**secret**) | Confirming payments |
| `PAYHERE_MERCHANT_ID` | From PayHere (step 3) | Payments |
| `PAYHERE_MERCHANT_SECRET` | From PayHere (step 3, **secret**) | Payments |
| `PAYHERE_SANDBOX` | `true` while testing, `false` when live | Payments |
| `WHATSAPP_NUMBER` | `94710710706` (country code, no `+` or spaces) | WhatsApp buttons (optional; this is the default) |
| `CONTACT_EMAIL` | `dreammakerofc@gmail.com` | Email buttons (optional; this is the default) |
| `BANK_DETAILS` | Your bank name, account name and number, branch | Shown to clients who prefer a bank transfer (optional) |
| `GOOGLE_REVIEW_URL` | Your Google review link (Google Business Profile → **Ask for reviews**) | "Review us on Google" button (optional) |
| `VERCEL_ANALYTICS` | `true` | Vercel's visitor analytics (optional; also turn on **Analytics** in the Vercel project) |
| `GA_MEASUREMENT_ID` | `G-XXXXXXX` | Google Analytics (optional) |

After adding them, open **Deployments**, click **⋯** on the latest one and choose **Redeploy**. The keys are read when the site is built.

**Your own domain:** **Settings → Domains → Add**, then add the DNS records Vercel shows where you bought the domain. After that, update `SITE_URL` and the Supabase URLs (step 1.5) to the new domain, and redeploy.

## 3. PayHere: payments

1. Apply for a business account at **payhere.lk** (you will need your business registration documents). While you wait, sign up at **sandbox.payhere.lk** to test with fake cards.
2. In PayHere, open **Settings → Domains & Credentials → Add Domain/App**:
   - Domain: `dream-events.vercel.app` (and your own domain if you have one).
   - Copy the **Merchant ID** and the **Merchant Secret** PayHere creates for that domain into Vercel (step 2).
3. You don't need to set a notify URL in PayHere: the site sends it with every payment (`https://your-site/api/payhere/notify`).
4. Test with `PAYHERE_SANDBOX=true` and PayHere's test card numbers. When PayHere approves your live account, use the live Merchant ID and Secret, set `PAYHERE_SANDBOX=false`, and redeploy.

**How payments flow:** the team sets a quote and deposit in the dashboard → the client sees **Pay the deposit** in My account (or you send the payment link from the dashboard) → PayHere tells the site the payment succeeded → the booking moves to *Confirmed* and the receipt appears for both sides. Ticket orders work the same way, and the QR tickets appear straight after payment.

## 4. Before you launch: check these

- [ ] **Legal pages** (`/terms`, `/privacy`, `/refunds`): they are a starting draft written for you. The refund page says deposits are **non-refundable**: change it if that isn't your policy, and ideally have a lawyer read all three.
- [ ] **Sinhala and Tamil text:** a fluent speaker should read through `/si/` and `/ta/`. Corrections go in `src/i18n/si.json`, `ta.json` (page text) and `ui.si.json`, `ui.ta.json` (buttons and messages).
- [ ] **Case studies** (`/case-studies`): check the facts and add anything you'd like to tell.
- [ ] **Venues & partners:** add the venues and suppliers you work with from **Team dashboard → Venues**. To show a map pin, add the venue's Google Maps link or exact address.
- [ ] **Events:** create your next public event in **Team dashboard → Events** (cover photo, date, ticket types and prices) and publish it.
- [ ] Make one test booking, one test payment (sandbox) and one test ticket purchase from your phone.

## Running it on your computer (for developers)

Install Node.js 20 or newer.

```bash
npm install
```

```bash
npm start
```

Open http://localhost:8090. Without a `.env.local` file the site runs with online features switched off.

For a local database you need Docker and the Supabase CLI.

```bash
npx supabase start
```

Put the URL and keys it prints into `.env.local` (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`). Then run the database security checks:

```bash
node tests/db.test.mjs
```
