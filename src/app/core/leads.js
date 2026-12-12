// Newsletter / "notify me" forms: <form data-lead-form="newsletter">
import { $$, setBusy } from "./dom.js";
import { db, friendly } from "../lib/db.js";
import { LANG, waLink } from "../config.js";
import { t } from "../i18n.js";

export async function saveLead(lead) {
  const client = await db();
  if (!client) return false;
  const { error } = await client.from("leads").insert({ ...lead, lang: LANG, page: location.pathname });
  if (error) throw new Error(friendly(error));
  return true;
}

export function bindLeadForms(scope = document) {
  $$("form[data-lead-form]", scope).forEach((form) => {
    if (form.dataset.bound) return;
    form.dataset.bound = "1";
    const status = form.querySelector(".form-status");
    const show = (msg, ok = true) => {
      if (!status) return;
      status.hidden = false;
      status.textContent = msg;
      status.classList.toggle("is-error", !ok);
    };
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      const fd = new FormData(form);
      const button = form.querySelector("button[type=submit]");
      const source = form.dataset.leadForm;
      const lead = {
        source,
        email: (fd.get("email") || "").toString().trim() || null,
        phone: (fd.get("phone") || "").toString().trim() || null,
        name: (fd.get("name") || "").toString().trim() || null,
        message: form.dataset.leadContext || null,
      };
      setBusy(button, true);
      try {
        const saved = await saveLead(lead);
        if (saved) {
          show(source === "newsletter" ? t("You're on the list. We'll be in touch about our next events.") : t("Thank you! We'll let you know."));
          form.reset();
        } else {
          // Not connected to the database yet: hand over to WhatsApp instead.
          const text = `${t("Hello Dream Events, please add me to your updates list.")}\n${lead.email || lead.phone || ""}`;
          window.open(waLink(text), "_blank", "noopener");
          show(t("We opened WhatsApp so you can send us your details."));
        }
      } catch (err) {
        show(err.message, false);
      } finally {
        setBusy(button, false);
      }
    });
  });
}
