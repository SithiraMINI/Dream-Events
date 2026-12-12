// Supabase connection. The library is only downloaded on pages that need it.
import { CONFIG, hasBackend } from "../config.js";
import { t } from "../i18n.js";

let clientPromise = null;

/** Returns a Supabase client, or null when the site is not connected to Supabase yet. */
export function db() {
  if (!hasBackend()) return null;
  clientPromise ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" },
    })
  );
  return clientPromise;
}

/** Throws a friendly Error when a Supabase call fails. */
export function check({ data, error }) {
  if (error) {
    console.warn("[supabase]", error);
    throw new Error(friendly(error));
  }
  return data;
}

export function friendly(error) {
  const msg = String(error?.message || error || "");
  if (/fetch|network|Failed to fetch/i.test(msg)) return t("We couldn't reach our server. Check your connection and try again.");
  if (/date_unavailable/.test(msg)) return t("Sorry, that date is no longer available. Please choose another date.");
  if (/sold_out/.test(msg)) return t("Sorry, there are not enough tickets left for that choice.");
  if (/not_on_sale/.test(msg)) return t("Tickets for this event are not on sale right now.");
  if (/rate|too many/i.test(msg)) return t("Too many attempts. Please wait a minute and try again.");
  if (/Invalid login credentials/i.test(msg)) return t("That email and password don't match. Try again, or use a sign-in link.");
  if (/Email not confirmed/i.test(msg)) return t("Please confirm your email first. We sent you a link.");
  if (/permission|row-level security|not allowed|JWT/i.test(msg)) return t("You don't have access to that. Try signing in again.");
  if (/invalid_input|violates check constraint|invalid input/i.test(msg)) return t("Some details look incomplete. Please check the form.");
  return t("Something went wrong. Please try again, or contact us on WhatsApp.");
}

export async function currentUser() {
  const client = await db();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session?.user || null;
}

export async function myProfile() {
  const client = await db();
  const user = await currentUser();
  if (!client || !user) return null;
  const { data } = await client.from("profiles").select("*").eq("id", user.id).maybeSingle();
  return data;
}

/** Public URL of a file in the public "media" bucket, or the value itself if it's already a URL/path. */
export function mediaUrl(path) {
  if (!path) return "";
  if (/^(https?:)?\//.test(path)) return path;
  return `${CONFIG.supabaseUrl}/storage/v1/object/public/media/${path}`;
}
