// The welcome sequence on the home page.
// The 3D scene flies a swarm of butterflies in to form the logo (see src/scene/swarm.js),
// this file handles the words, the timing and handing over to the page.
import { $, reduceMotion, root } from "./dom.js";

export function welcome() {
  const el = $("[data-welcome]");
  const hero = $(".hero");
  const revealHero = () => hero?.classList.add("is-in");
  if (!el) {
    requestAnimationFrame(revealHero);
    return;
  }

  const seen = sessionStorage.getItem("de-welcome-seen") === "1";
  const quick = seen || reduceMotion;
  root.classList.add("is-welcoming");
  if (quick) root.classList.add("welcome-quick");

  let released = false;
  const release = (why) => {
    if (released) return;
    released = true;
    sessionStorage.setItem("de-welcome-seen", "1");
    window.dispatchEvent(new CustomEvent("de:welcome-release", { detail: { why } }));
    el.classList.add("is-leaving");
    root.classList.remove("is-welcoming");
    root.classList.add("welcome-done");
    setTimeout(revealHero, 200);
    setTimeout(() => el.remove(), 1400);
    removeListeners();
  };

  // Never hold anyone back: any intent to move on releases the welcome.
  const onIntent = (e) => {
    if (e.type === "keydown" && ["Shift", "Control", "Alt", "Meta", "Tab"].includes(e.key)) return;
    release("intent");
  };
  const opts = { passive: true };
  const intents = ["wheel", "touchmove", "keydown"];
  const removeListeners = () => intents.forEach((ev) => window.removeEventListener(ev, onIntent, opts));
  setTimeout(() => intents.forEach((ev) => window.addEventListener(ev, onIntent, opts)), quick ? 0 : 500);
  $(".welcome-skip", el)?.addEventListener("click", () => release("skip"));

  if (quick) {
    setTimeout(() => release("quick"), reduceMotion ? 400 : 900);
    return;
  }

  // Start the words once the scene is drawing (or straight away without WebGL).
  const begin = () => el.classList.add("is-playing");
  if (root.classList.contains("scene-ready")) begin();
  else window.addEventListener("de:scene-ready", begin, { once: true });

  // When the butterflies have formed the logo, hold the moment, then let them go.
  window.addEventListener("de:swarm-formed", () => setTimeout(() => release("formed"), 1500), { once: true });
  // Without WebGL there is no swarm: show the static mark briefly.
  if (root.classList.contains("no-webgl")) setTimeout(() => release("static"), 2400);
  else window.addEventListener("de:scene-ready", () => root.classList.contains("no-webgl") && setTimeout(() => release("static"), 2400), { once: true });
  setTimeout(() => release("timeout"), 7500);
}
