// Dream Events — browser entry point. Loaded on every page as /js/app.js.
import "./core/ui.js";
import "./core/lightbox.js";
import { welcome } from "./core/welcome.js";
import { initMotion } from "./core/motion.js";
import { bindLeadForms } from "./core/leads.js";
import { loadLanguage } from "./i18n.js";
import { initAssistant } from "./assist/launcher.js";

welcome();
initMotion();

(async () => {
  await loadLanguage();
  bindLeadForms();
  initAssistant();
  const page = document.body.dataset.page;
  if (!page) return;
  let mod = null;
  try {
    mod = await import(`./pages/${page}.js`);
  } catch (err) {
    if (!/Unknown variable dynamic import|Module not found in bundle|Failed to fetch dynamically/.test(String(err))) console.error(err);
    return;
  }
  try {
    await mod.default?.();
  } catch (err) {
    console.error(`[${page}]`, err);
  }
})();
