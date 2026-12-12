// The welcome sequence on the home page.
// The 3D scene gathers a light, bursts it into a spiral of butterflies and lets them settle
// into the logo (see src/scene/swarm.js). This file handles the words, the timing and
// handing over to the page.
import { $, reduceMotion, root } from "./dom.js";

const KEY = "de-welcome-seen";

export function welcome() {
  const el = $("[data-welcome]");
  const hero = $(".hero");
  const revealHero = () => hero?.classList.add("is-in");
  bindReplay();
  if (!el) {
    requestAnimationFrame(revealHero);
    return;
  }

  const params = new URLSearchParams(location.search);
  if (params.has("welcome")) {
    sessionStorage.removeItem(KEY);
    history.replaceState(null, "", location.pathname + location.hash);
  }
  // The full welcome plays whenever someone arrives at the site or reloads the page.
  // Coming back to the home page from another page of the site gets a short version.
  const seen = sessionStorage.getItem(KEY) === "1";
  const nav = performance.getEntriesByType?.("navigation")?.[0];
  let fromSite = false;
  try {
    fromSite = !!document.referrer && new URL(document.referrer).origin === location.origin && new URL(document.referrer).pathname !== location.pathname;
  } catch (_) {}
  const quick = reduceMotion || (seen && fromSite && nav?.type !== "reload");
  root.classList.add("is-welcoming");
  if (quick) root.classList.add("welcome-quick");
  splitWords(el);

  let released = false;
  const timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const release = (why) => {
    if (released) return;
    released = true;
    timers.forEach(clearTimeout);
    sessionStorage.setItem(KEY, "1");
    window.dispatchEvent(new CustomEvent("de:welcome-release", { detail: { why } }));
    el.classList.add("is-leaving");
    root.classList.remove("is-welcoming");
    root.classList.add("welcome-done");
    setTimeout(revealHero, quick ? 150 : 450);
    setTimeout(() => {
      el.remove();
      $(".welcome-veil")?.remove();
    }, 2200);
    removeListeners();
  };

  // Never hold anyone back: any intent to move on releases the welcome.
  const onIntent = (e) => {
    if (e.type === "keydown" && ["Shift", "Control", "Alt", "Meta", "Tab"].includes(e.key)) return;
    if (e.type === "keydown" && e.target.closest?.("[data-welcome] button")) return;
    release("intent");
  };
  const opts = { passive: true };
  const intents = ["wheel", "touchmove", "keydown"];
  const removeListeners = () => intents.forEach((ev) => window.removeEventListener(ev, onIntent, opts));
  setTimeout(() => !released && intents.forEach((ev) => window.addEventListener(ev, onIntent, opts)), quick ? 0 : 700);
  $(".welcome-skip", el)?.addEventListener("click", () => release("skip"));
  $("[data-welcome-enter]", el)?.addEventListener("click", () => release("enter"));

  if (quick) {
    later(() => release("quick"), reduceMotion ? 400 : 900);
    return;
  }

  const burst = () => el.classList.add("is-burst");
  let isFormed = false;
  const formed = () => {
    if (isFormed || released) return;
    isFormed = true;
    burst();
    el.classList.add("is-formed");
    // hold the finished logo for a moment, with the line counting down to the page
    later(() => release("formed"), 2900);
  };
  // Start once the scene is drawing (or straight away without WebGL).
  const staticPlay = () => {
    // no butterflies (no 3D, or they could not start): the logo and words play on their own
    root.classList.add("welcome-static");
    later(burst, 500);
    later(formed, 1800);
  };
  const begin = () => {
    el.classList.add("is-playing");
    if (root.classList.contains("no-webgl")) staticPlay();
    // the butterflies should be on their way within a few seconds; if not, don't wait for them
    else later(() => !root.classList.contains("swarm-on") && staticPlay(), 3000);
  };
  // never leave anyone waiting for the words and the Enter button
  later(burst, 4500);
  later(formed, 8500);
  if (root.classList.contains("scene-ready")) begin();
  else window.addEventListener("de:scene-ready", begin, { once: true });
  window.addEventListener("de:swarm-burst", burst, { once: true });
  window.addEventListener("de:swarm-formed", formed, { once: true });
  later(() => release("timeout"), 12000);
}

// Wrap each word so it can rise in on its own (text is translated before this runs).
function splitWords(scope) {
  scope.querySelectorAll(".welcome-name span").forEach((s, i) => s.style.setProperty("--i", i));
  scope.querySelectorAll("[data-split-words]").forEach((p) => {
    const words = p.textContent.trim().split(/\s+/);
    const full = p.textContent.trim();
    p.textContent = "";
    const sr = document.createElement("span");
    sr.className = "sr-only";
    sr.textContent = full;
    p.append(sr);
    words.forEach((w, i) => {
      const s = document.createElement("span");
      s.className = "ww";
      s.setAttribute("aria-hidden", "true");
      s.style.setProperty("--i", i);
      s.textContent = w;
      p.append(s, i < words.length - 1 ? " " : "");
    });
  });
}

// "Watch the welcome again" in the home page footer.
function bindReplay() {
  document.querySelectorAll("[data-replay-welcome]").forEach((btn) => {
    if (!$("[data-welcome]")) {
      btn.closest("[data-replay-wrap]")?.remove();
      return;
    }
    btn.addEventListener("click", () => {
      sessionStorage.removeItem(KEY);
      window.scrollTo(0, 0);
      location.reload();
    });
  });
}
