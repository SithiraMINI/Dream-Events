// Sign-in box used by the client account and the admin dashboard.
// Email link (no password) is the default; a password tab is there for people who prefer it.
import { $, h, qs, setBusy } from "../core/dom.js";
import { db, friendly } from "../lib/db.js";
import { t } from "../i18n.js";

export function renderAuth(host, { title, intro, onSignedIn } = {}) {
  host.textContent = "";
  let mode = "link"; // link | password | signup | reset
  const status = h("p", { class: "form-status", role: "status", hidden: true });
  const show = (msg, ok = true) => {
    status.hidden = false;
    status.textContent = msg;
    status.classList.toggle("is-error", !ok);
    status.classList.toggle("is-ok", ok);
  };
  const email = h("input", { type: "email", name: "email", autocomplete: "email", required: true, value: qs("email") || "" });
  const password = h("input", { type: "password", name: "password", autocomplete: "current-password", minlength: "8" });
  const name = h("input", { type: "text", name: "full_name", autocomplete: "name", maxlength: "120" });
  const pwField = h("label", { class: "field" }, h("span", {}, t("Password")), password);
  const nameField = h("label", { class: "field" }, h("span", {}, t("Your name")), name);
  const submit = h("button", { class: "button", type: "submit" });
  const tabs = h("div", { class: "tabs", role: "tablist", "aria-label": t("How to sign in") });
  const tabDefs = [
    ["link", t("Email me a link")],
    ["password", t("Use a password")],
    ["signup", t("Create an account")],
  ];
  const tabButtons = tabDefs.map(([m, label]) => {
    const b = h("button", { type: "button", role: "tab", "aria-selected": String(m === mode) }, label);
    b.addEventListener("click", () => setMode(m));
    tabs.append(b);
    return [m, b];
  });
  const forgot = h("button", { type: "button", class: "text-link", style: "border:0;background:none;cursor:pointer;padding:0" }, t("Forgot your password?"));
  forgot.addEventListener("click", () => setMode("reset"));
  const form = h(
    "form",
    { class: "stack-sm", novalidate: true },
    nameField,
    h("label", { class: "field" }, h("span", {}, t("Email address")), email),
    pwField,
    status,
    h("div", { class: "form-actions" }, submit, forgot)
  );

  function setMode(m) {
    mode = m;
    tabButtons.forEach(([k, b]) => b.setAttribute("aria-selected", String(k === m || (m === "reset" && k === "password"))));
    pwField.hidden = !(m === "password" || m === "signup");
    password.required = !pwField.hidden;
    password.autocomplete = m === "signup" ? "new-password" : "current-password";
    nameField.hidden = m !== "signup";
    forgot.hidden = m !== "password";
    submit.textContent = { link: t("Send me a sign-in link"), password: t("Sign in"), signup: t("Create my account"), reset: t("Send a reset link") }[m];
    status.hidden = true;
  }
  setMode("link");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    const client = await db();
    const redirect = location.origin + location.pathname;
    setBusy(submit, true);
    try {
      let res;
      const mail = email.value.trim().toLowerCase();
      if (mode === "link") {
        res = await client.auth.signInWithOtp({ email: mail, options: { emailRedirectTo: redirect } });
        if (!res.error) show(t("Check your inbox: we sent a sign-in link to {email}.", { email: mail }));
      } else if (mode === "password") {
        res = await client.auth.signInWithPassword({ email: mail, password: password.value });
      } else if (mode === "signup") {
        res = await client.auth.signUp({ email: mail, password: password.value, options: { emailRedirectTo: redirect, data: { full_name: name.value.trim() } } });
        if (!res.error && !res.data.session) show(t("Almost there: please confirm your email with the link we sent to {email}.", { email: mail }));
      } else {
        res = await client.auth.resetPasswordForEmail(mail, { redirectTo: redirect + "?reset=1" });
        if (!res.error) show(t("If there is an account for {email}, a reset link is on its way.", { email: mail }));
      }
      if (res.error) throw res.error;
      if (res.data?.session) onSignedIn?.(res.data.session.user);
    } catch (err) {
      show(friendly(err), false);
    } finally {
      setBusy(submit, false);
    }
  });

  host.append(
    h(
      "div",
      { class: "auth-card glass" },
      h("p", { class: "eyebrow" }, t("Welcome")),
      h("h1", {}, title || t("Your account")),
      intro ? h("p", { class: "muted" }, intro) : null,
      tabs,
      h("div", { style: "height:1.2rem" }),
      form
    )
  );
}

/** After a password-reset link: ask for the new password. */
export function renderNewPassword(host, onDone) {
  host.textContent = "";
  const pw = h("input", { type: "password", autocomplete: "new-password", minlength: "8", required: true });
  const btn = h("button", { class: "button", type: "submit" }, t("Save my new password"));
  const status = h("p", { class: "form-status is-error", hidden: true });
  const form = h("form", {}, h("label", { class: "field" }, h("span", {}, t("New password (8 characters or more)")), pw), status, btn);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    setBusy(btn, true);
    const client = await db();
    const { error } = await client.auth.updateUser({ password: pw.value });
    setBusy(btn, false);
    if (error) {
      status.hidden = false;
      status.textContent = friendly(error);
      return;
    }
    history.replaceState(null, "", location.pathname);
    onDone?.();
  });
  host.append(h("div", { class: "auth-card glass" }, h("h1", {}, t("Choose a new password")), form));
}

/** Waits for the session (also after a magic-link redirect). */
export async function getSession() {
  const client = await db();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session;
}

export function noBackend(host, what) {
  host.textContent = "";
  host.append(
    h(
      "div",
      { class: "empty glass" },
      h("img", { src: "/assets/brand/logo-mark.webp", alt: "", width: 441, height: 254 }),
      h("h3", {}, t("{what} is opening soon", { what })),
      h("p", {}, t("In the meantime our team is happy to help you directly on WhatsApp or by phone.")),
      h("a", { class: "button", href: "https://wa.me/94710710706", target: "_blank", rel: "noopener noreferrer" }, t("Message us on WhatsApp"))
    )
  );
}
