// Runtime translations for text that JavaScript writes into the page.
// Keys are the English text itself; src/i18n/ui.si.json and ui.ta.json hold translations.
import { LANG } from "./config.js";

let dict = {};

export async function loadLanguage() {
  if (LANG === "si") dict = (await import("../i18n/ui.si.json")).default;
  else if (LANG === "ta") dict = (await import("../i18n/ui.ta.json")).default;
}

/** t("Hello {name}", { name }) */
export function t(text, vars) {
  let s = dict[text] || text;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ""));
  return s;
}

const LOCALE = { en: "en-GB", si: "si-LK", ta: "ta-LK" }[LANG] || "en-GB";
export const locale = LOCALE;

export function formatDate(value, opts = { day: "numeric", month: "long", year: "numeric" }) {
  if (!value) return "";
  const d = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(value + "T00:00:00") : new Date(value);
  try {
    return d.toLocaleDateString(LOCALE, opts);
  } catch {
    return d.toLocaleDateString("en-GB", opts);
  }
}

export function formatTime(value) {
  const d = new Date(value);
  try {
    return d.toLocaleTimeString(LOCALE, { hour: "numeric", minute: "2-digit" });
  } catch {
    return d.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit" });
  }
}

export function money(amount, currency = "LKR") {
  const n = Number(amount || 0);
  return `${currency} ${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
}
