// Opens the assistant panel; the assistant itself is loaded on first use.
import { $ } from "../core/dom.js";

export function initAssistant() {
  const wrap = $("[data-assist]");
  if (!wrap) return;
  const fab = $(".assist-fab", wrap);
  const panel = $(".assist-panel", wrap);
  let loaded = null;
  const open = async (question) => {
    panel.hidden = false;
    wrap.classList.add("is-open");
    fab.setAttribute("aria-expanded", "true");
    loaded ??= import("./assistant.js").then((m) => {
      const api = m.start(wrap);
      wrap.dataset.ready = "1";
      return api;
    });
    const api = await loaded;
    if (question) api.ask(question);
    $("#assist-input", wrap)?.focus();
  };
  const close = () => {
    panel.hidden = true;
    wrap.classList.remove("is-open");
    fab.setAttribute("aria-expanded", "false");
    fab.focus();
  };
  fab.addEventListener("click", () => (panel.hidden ? open() : close()));
  // Until the assistant has loaded, hold on to anything typed instead of letting the form submit.
  const form = $(".assist-form", wrap);
  form?.addEventListener("submit", (e) => {
    e.preventDefault();
    if (wrap.dataset.ready) return;
    const input = $("#assist-input", wrap);
    const q = input.value;
    input.value = "";
    open(q);
  });
  $(".assist-close", wrap)?.addEventListener("click", close);
  document.addEventListener("keydown", (e) => e.key === "Escape" && !panel.hidden && close());
  // Any element can open the assistant: <button data-ask="Do you do weddings?">
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-ask]");
    if (!b) return;
    e.preventDefault();
    open(b.dataset.ask || "");
  });
  // Show the label briefly after a while, so people notice it.
  setTimeout(() => wrap.classList.add("is-hinting"), 9000);
  setTimeout(() => wrap.classList.remove("is-hinting"), 15000);
}
