/* global __DE_CONFIG__ */
// Filled in at build time from environment variables (see scripts/build.mjs).
export const CONFIG = typeof __DE_CONFIG__ !== "undefined" ? __DE_CONFIG__ : {};

export const LANG = (document.documentElement.lang || "en").slice(0, 2);
export const PREFIX = LANG === "en" ? "" : `/${LANG}`;

/** Link to a page in the visitor's language: url("/book") -> "/si/book" */
export const url = (path) => (path.startsWith("/") && !path.startsWith("/api") ? PREFIX + path : path);

export const hasBackend = () => Boolean(CONFIG.supabaseUrl && CONFIG.supabaseKey);

export const WHATSAPP = CONFIG.whatsapp || "94710710706";
export const EMAIL = CONFIG.email || "dreammakerofc@gmail.com";
export const waLink = (text) => `https://wa.me/${WHATSAPP}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
