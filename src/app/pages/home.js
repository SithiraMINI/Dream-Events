import { CATEGORIES, PHOTOS, byId, photoSet, photoSrc } from "../photos.js";
import { $, $$, clamp, reduceMotion, root } from "../core/dom.js";
import { lightbox } from "../core/lightbox.js";
import { t } from "../i18n.js";
import { mountUpcoming, mountReviewStrip } from "./home-live.js";

export default function home() {
  journey();
  film();
  gallery();
  // Events and reviews come from the database. Fetch them once the visitor starts
  // exploring (or the page has settled) so they never slow down the first view.
  let live = false;
  const goLive = () => {
    if (live) return;
    live = true;
    ["scroll", "pointerdown", "keydown"].forEach((e) => window.removeEventListener(e, goLive));
    mountUpcoming();
    mountReviewStrip();
  };
  ["scroll", "pointerdown", "keydown"].forEach((e) => window.addEventListener(e, goLive, { passive: true, once: true }));
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1));
  const settle = () => setTimeout(() => idle(goLive, { timeout: 3000 }), 4000);
  if (document.readyState === "complete") settle();
  else window.addEventListener("load", settle, { once: true });
}

/* ---------------- journey chapters ---------------- */
function journey() {
  const el = $("#journey");
  if (!el) return;
  const chapters = $$("[data-chapter]", el);
  const rail = $$(".journey-rail li", el);
  const bar = $(".journey-progress", el);
  let active = -1;
  const update = () => {
    if (root.classList.contains("no-webgl") || reduceMotion) return;
    const r = el.getBoundingClientRect();
    const range = Math.max(el.offsetHeight - window.innerHeight, 1);
    const p = clamp(-r.top / range);
    el.classList.toggle("has-started", p > 0.015);
    bar?.style.setProperty("--p", p.toFixed(4));
    const idx = p <= 0.015 ? -1 : Math.min(chapters.length - 1, Math.floor(p * chapters.length));
    if (idx !== active) {
      active = idx;
      chapters.forEach((c, i) => c.classList.toggle("is-active", i === idx));
      rail.forEach((li, i) => li.classList.toggle("is-active", i === idx));
    }
  };
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update);
  update();
  rail.forEach((li, i) =>
    li.addEventListener("click", () => {
      const range = el.offsetHeight - window.innerHeight;
      window.scrollTo({ top: el.offsetTop + range * ((i + 0.5) / chapters.length), behavior: reduceMotion ? "auto" : "smooth" });
    })
  );
}

/* ---------------- film ---------------- */
function film() {
  const frame = $(".film-frame");
  if (!frame) return;
  const video = $("video", frame);
  const play = $(".film-play", frame);
  const status = $(".film-status");
  let userStarted = false;
  const setPlaying = (v) => frame.classList.toggle("is-playing", v);
  video.addEventListener("play", () => setPlaying(true));
  video.addEventListener("pause", () => setPlaying(false));
  play.addEventListener("click", () => {
    userStarted = true;
    video.muted = false;
    video.controls = true;
    video.play().catch(() => {
      if (status) status.textContent = t("Press play on the video controls to start the film.");
    });
  });
  if (reduceMotion || !("IntersectionObserver" in window)) return;
  const io = new IntersectionObserver(
    (entries) =>
      entries.forEach((en) => {
        if (en.isIntersecting && en.intersectionRatio > 0.5) {
          if (!userStarted && video.paused) {
            video.muted = true;
            video.preload = "auto";
            video
              .play()
              .then(() => (video.controls = true))
              .catch(() => {});
          }
        } else if (!video.paused) video.pause();
      }),
    { threshold: [0, 0.5] }
  );
  io.observe(frame);
}

/* ---------------- coverflow gallery ---------------- */
function gallery() {
  const section = $("#gallery");
  if (!section) return;
  const flow = $(".flow", section);
  const stage = $(".flow-stage", section);
  const grid = $(".photo-grid", section);
  const countEl = $(".flow-count", section);
  const flowWrap = $(".flow-wrap", section);
  const lb = lightbox();
  let ids = PHOTOS.map((p) => p.id);
  let pos = 0;
  let target = 0;
  let items = [];
  let raf = 0;
  let dragging = false;
  let dragMoved = false;

  const build = () => {
    stage.textContent = "";
    grid.textContent = "";
    items = ids.map((id, i) => {
      const p = byId[id];
      const b = document.createElement("button");
      b.type = "button";
      b.className = "flow-item";
      b.setAttribute("aria-label", t("{title}. Open photo {n} of {total}", { title: t(p.title), n: i + 1, total: ids.length }));
      const im = document.createElement("img");
      im.sizes = "(max-width: 1100px) 34vw, 380px";
      im.srcset = photoSet(id);
      im.src = photoSrc(id, "sm");
      im.alt = t(p.alt);
      im.loading = "lazy";
      im.decoding = "async";
      im.draggable = false;
      const cap = document.createElement("span");
      cap.className = "cap";
      const small = document.createElement("small");
      small.textContent = t(CATEGORIES[p.cat]);
      cap.append(small, document.createTextNode(t(p.title)));
      b.append(im, cap);
      b.addEventListener("click", () => {
        if (dragMoved) return;
        if (Math.round(pos) === i) lb?.open(ids, i);
        else go(i);
      });
      stage.append(b);

      const g = document.createElement("button");
      g.type = "button";
      g.setAttribute("aria-label", t("Open photo: {title}", { title: t(p.title) }));
      const gi = document.createElement("img");
      gi.sizes = "(max-width: 700px) 50vw, 300px";
      gi.srcset = photoSet(id);
      gi.src = photoSrc(id, "sm");
      gi.alt = t(p.alt);
      gi.loading = "lazy";
      gi.decoding = "async";
      g.append(gi);
      g.addEventListener("click", () => lb?.open(ids, i));
      grid.append(g);
      return b;
    });
    pos = target = 0;
    render();
  };

  const render = () => {
    const n = items.length;
    const spacing = Math.min(window.innerWidth * 0.2, 250);
    items.forEach((el, i) => {
      const o = i - pos;
      const a = Math.abs(o);
      if (a > 7.5) {
        if (el.style.visibility !== "hidden") el.style.visibility = "hidden";
        return;
      }
      el.style.visibility = "visible";
      const s = Math.sign(o);
      const x = a < 1 ? o * spacing * 1.1 : s * (spacing * 1.1 + (a - 1) * spacing * 0.55);
      const rot = -clamp(o, -1, 1) * 50;
      const z = -Math.min(a, 1) * 260 - Math.max(0, a - 1) * 90;
      el.style.transform = `translate3d(${x.toFixed(1)}px,0,${z.toFixed(1)}px) rotateY(${rot.toFixed(2)}deg)`;
      el.style.zIndex = String(100 - Math.round(a * 10));
      el.style.opacity = String(clamp(1.25 - a * 0.16, 0, 1));
      el.style.setProperty("--cap", String(clamp(1 - a * 1.5)));
      el.tabIndex = Math.round(pos) === i ? 0 : -1;
    });
    const cur = Math.round(clamp(pos, 0, n - 1));
    countEl.innerHTML = `${String(cur + 1).padStart(2, "0")} <span>/ ${String(n).padStart(2, "0")}</span>`;
  };

  const animate = () => {
    const d = target - pos;
    pos += d * (reduceMotion ? 1 : 0.14);
    if (Math.abs(d) < 0.001) pos = target;
    render();
    if (pos !== target && !dragging) raf = requestAnimationFrame(animate);
  };
  const go = (i) => {
    target = clamp(i, 0, items.length - 1);
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(animate);
  };

  let startX = 0;
  let startPos = 0;
  flow.addEventListener("pointerdown", (e) => {
    dragging = true;
    dragMoved = false;
    startX = e.clientX;
    startPos = pos;
    cancelAnimationFrame(raf);
  });
  window.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    if (Math.abs(dx) > 6) dragMoved = true;
    if (!dragMoved) return;
    const spacing = Math.min(window.innerWidth * 0.2, 250);
    pos = clamp(startPos - dx / (spacing * 1.1), -0.4, items.length - 0.6);
    target = pos;
    render();
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    go(Math.round(pos));
    setTimeout(() => (dragMoved = false), 0);
  };
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
  flow.addEventListener(
    "wheel",
    (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      target = clamp(target + e.deltaX / 160, 0, items.length - 1);
      go(Math.round(target * 4) / 4);
      clearTimeout(flow._snap);
      flow._snap = setTimeout(() => go(Math.round(target)), 140);
    },
    { passive: false }
  );
  flow.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      go(Math.round(target) + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      go(Math.round(target) - 1);
    } else if (e.key === "Home") go(0);
    else if (e.key === "End") go(items.length - 1);
  });
  $(".flow-prev", section)?.addEventListener("click", () => go(Math.round(target) - 1));
  $(".flow-next", section)?.addEventListener("click", () => go(Math.round(target) + 1));
  window.addEventListener("resize", () => render());

  $$(".chip[data-filter]", section).forEach((chip) =>
    chip.addEventListener("click", () => {
      $$(".chip[data-filter]", section).forEach((c) => c.setAttribute("aria-pressed", String(c === chip)));
      const f = chip.dataset.filter;
      ids = PHOTOS.filter((p) => f === "all" || p.cat === f).map((p) => p.id);
      build();
    })
  );
  $$(".view-toggle button", section).forEach((btn) =>
    btn.addEventListener("click", () => {
      $$(".view-toggle button", section).forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      const gridView = btn.dataset.view === "grid";
      grid.hidden = !gridView;
      flowWrap.hidden = gridView;
    })
  );

  build();
  pos = target = Math.min(4, items.length - 1);
  render();
}
