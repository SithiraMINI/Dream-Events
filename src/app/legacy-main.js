import { CATEGORIES, PHOTOS, byId, photoSrc } from "./photos.js";

const root = document.documentElement;
root.classList.add("js");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
if (reduceMotion) root.classList.add("reduced");
const finePointer = window.matchMedia("(pointer: fine)").matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

/* ---------------- loader ---------------- */
(function loader() {
  const el = $(".loader");
  const hero = $(".hero");
  const reveal = () => hero && hero.classList.add("is-in");
  if (!el) {
    requestAnimationFrame(reveal);
    return;
  }
  const seen = sessionStorage.getItem("de-intro-seen") === "1";
  const minTime = seen || reduceMotion ? 250 : 1700;
  const started = performance.now();
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    const wait = Math.max(0, minTime - (performance.now() - started));
    setTimeout(() => {
      el.classList.add("is-done");
      sessionStorage.setItem("de-intro-seen", "1");
      setTimeout(reveal, 250);
    }, wait);
  };
  if (root.classList.contains("scene-ready")) finish();
  window.addEventListener("de:scene-ready", finish, { once: true });
  $(".loader-skip", el)?.addEventListener("click", () => {
    done = true;
    el.classList.add("is-done");
    reveal();
  });
  setTimeout(finish, 4500); // never hold visitors back
})();

/* ---------------- header & nav ---------------- */
(function header() {
  const header = $(".site-header");
  const toggle = $(".menu-toggle");
  const nav = $(".nav");
  if (toggle && nav) {
    const close = () => {
      toggle.setAttribute("aria-expanded", "false");
      nav.classList.remove("is-open");
      document.body.style.removeProperty("overflow");
    };
    toggle.addEventListener("click", () => {
      const open = toggle.getAttribute("aria-expanded") !== "true";
      toggle.setAttribute("aria-expanded", String(open));
      nav.classList.toggle("is-open", open);
      if (open) document.body.style.setProperty("overflow", "hidden");
      else document.body.style.removeProperty("overflow");
    });
    $$("a", nav).forEach((a) => a.addEventListener("click", close));
    document.addEventListener("keydown", (e) => e.key === "Escape" && close());
    window.addEventListener("resize", () => window.innerWidth > 1080 && close());
  }
  if (!header) return;
  let last = window.scrollY;
  window.addEventListener(
    "scroll",
    () => {
      const y = window.scrollY;
      const menuOpen = nav?.classList.contains("is-open");
      header.classList.toggle("is-hidden", !menuOpen && y > 240 && y > last + 4);
      if (y < last - 4 || y < 240) header.classList.remove("is-hidden");
      last = y;
    },
    { passive: true }
  );
})();

/* ---------------- year ---------------- */
$$("[data-year]").forEach((el) => (el.textContent = String(new Date().getFullYear())));

/* ---------------- reveal on scroll ---------------- */
(function reveals() {
  const els = $$(".reveal");
  if (!("IntersectionObserver" in window) || reduceMotion) {
    els.forEach((e) => e.classList.add("is-visible"));
    return;
  }
  const io = new IntersectionObserver(
    (entries) =>
      entries.forEach((en) => {
        if (en.isIntersecting) {
          en.target.classList.add("is-visible");
          io.unobserve(en.target);
        }
      }),
    { threshold: 0.12, rootMargin: "0px 0px -6% 0px" }
  );
  els.forEach((e) => io.observe(e));
})();

/* ---------------- counters ---------------- */
(function counters() {
  const els = $$("[data-count]");
  if (!els.length) return;
  const run = (el) => {
    const target = Number(el.dataset.count);
    const suffix = el.dataset.suffix || "";
    const plain = el.dataset.plain === "true";
    if (reduceMotion) {
      el.textContent = (plain ? String(target) : target.toLocaleString("en-US")) + suffix;
      return;
    }
    const t0 = performance.now();
    const dur = 1800;
    const tick = (now) => {
      const p = clamp((now - t0) / dur);
      const e = 1 - Math.pow(1 - p, 4);
      const v = Math.round(target * e);
      el.textContent = (plain ? String(v) : v.toLocaleString("en-US")) + suffix;
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  const io = new IntersectionObserver(
    (entries) =>
      entries.forEach((en) => {
        if (en.isIntersecting) {
          run(en.target);
          io.unobserve(en.target);
        }
      }),
    { threshold: 0.6 }
  );
  els.forEach((e) => io.observe(e));
})();

/* ---------------- 3D tilt cards ---------------- */
(function tilt() {
  if (!finePointer || reduceMotion) return;
  $$(".tilt").forEach((card) => {
    const max = Number(card.dataset.tilt || 9);
    let raf = 0;
    card.addEventListener("pointermove", (e) => {
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        card.classList.add("is-tilting");
        card.style.setProperty("--ry", `${(x - 0.5) * max * 2}deg`);
        card.style.setProperty("--rx", `${(0.5 - y) * max * 2}deg`);
        card.style.setProperty("--gx", `${x * 100}%`);
        card.style.setProperty("--gy", `${y * 100}%`);
        card.style.setProperty("--glare", "1");
      });
    });
    card.addEventListener("pointerleave", () => {
      cancelAnimationFrame(raf);
      card.classList.remove("is-tilting");
      card.style.setProperty("--rx", "0deg");
      card.style.setProperty("--ry", "0deg");
      card.style.setProperty("--glare", "0");
    });
  });
})();

/* ---------------- parallax photo stack ---------------- */
(function stack() {
  const el = $(".stack");
  if (!el || reduceMotion) return;
  window.addEventListener(
    "pointermove",
    (e) => {
      el.style.setProperty("--mx", ((e.clientX / window.innerWidth) * 2 - 1).toFixed(3));
      el.style.setProperty("--my", ((e.clientY / window.innerHeight) * 2 - 1).toFixed(3));
    },
    { passive: true }
  );
})();

/* ---------------- scroll-linked 3D (film frame, story visuals) ---------------- */
(function scrollLinked() {
  const els = $$("[data-scroll3d]");
  if (!els.length) return;
  if (reduceMotion) {
    els.forEach((el) => el.style.setProperty("--p", "1"));
    return;
  }
  let raf = 0;
  const update = () => {
    const vh = window.innerHeight;
    els.forEach((el) => {
      const r = el.getBoundingClientRect();
      const p = clamp((vh - r.top) / (vh * 0.75));
      el.style.setProperty("--p", p.toFixed(3));
    });
  };
  window.addEventListener(
    "scroll",
    () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    },
    { passive: true }
  );
  window.addEventListener("resize", update);
  update();
})();

/* ---------------- journey chapters ---------------- */
(function journey() {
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
    let idx = p <= 0.015 ? -1 : Math.min(chapters.length - 1, Math.floor(p * chapters.length));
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
})();

/* ---------------- film ---------------- */
(function film() {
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
      if (status) status.textContent = "Press play on the video controls to start the film.";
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
            video.play().then(() => (video.controls = true)).catch(() => {});
          }
        } else if (!video.paused) {
          video.pause();
        }
      }),
    { threshold: [0, 0.5] }
  );
  io.observe(frame);
})();

/* ---------------- lightbox ---------------- */
const lightbox = (function makeLightbox() {
  const dlg = $(".lightbox");
  if (!dlg) return null;
  const img = $("img", dlg);
  const title = $(".lightbox-text strong", dlg);
  const caption = $(".lightbox-text span", dlg);
  let list = [];
  let index = 0;
  const show = (i) => {
    index = (i + list.length) % list.length;
    const p = byId[list[index]];
    img.src = photoSrc(p.id, "lg");
    img.alt = p.alt;
    title.textContent = p.title;
    caption.textContent = `${CATEGORIES[p.cat]} · ${index + 1} / ${list.length}`;
    // restart the entrance animation
    img.style.animation = "none";
    void img.offsetWidth;
    img.style.removeProperty("animation");
  };
  $(".lightbox-prev", dlg)?.addEventListener("click", () => show(index - 1));
  $(".lightbox-next", dlg)?.addEventListener("click", () => show(index + 1));
  $(".lightbox-close", dlg)?.addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (e) => {
    if (e.target === dlg || e.target.tagName === "FIGURE") dlg.close();
  });
  dlg.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") show(index - 1);
    if (e.key === "ArrowRight") show(index + 1);
  });
  let sx = 0;
  dlg.addEventListener("touchstart", (e) => (sx = e.touches[0].clientX), { passive: true });
  dlg.addEventListener("touchend", (e) => {
    const dx = e.changedTouches[0].clientX - sx;
    if (Math.abs(dx) > 50) show(index + (dx < 0 ? 1 : -1));
  });
  return {
    open(ids, i) {
      list = ids;
      show(i);
      if (!dlg.open) dlg.showModal();
    },
  };
})();

window.addEventListener("de:photo", (e) => {
  const id = e.detail?.id;
  if (!lightbox || !byId[id]) return;
  const ids = PHOTOS.map((p) => p.id);
  lightbox.open(ids, ids.indexOf(id));
});

/* ---------------- coverflow gallery ---------------- */
(function gallery() {
  const section = $("#gallery");
  if (!section) return;
  const flow = $(".flow", section);
  const stage = $(".flow-stage", section);
  const grid = $(".photo-grid", section);
  const countEl = $(".flow-count", section);
  const flowWrap = $(".flow-wrap", section);
  let ids = PHOTOS.map((p) => p.id);
  let pos = 0; // current (float) index
  let target = 0;
  let items = [];
  let raf = 0;

  const build = () => {
    stage.textContent = "";
    grid.textContent = "";
    items = ids.map((id, i) => {
      const p = byId[id];
      const b = document.createElement("button");
      b.type = "button";
      b.className = "flow-item";
      b.setAttribute("aria-label", `${p.title}. Open photo ${i + 1} of ${ids.length}`);
      const im = document.createElement("img");
      im.src = photoSrc(id, "sm");
      im.alt = p.alt;
      im.loading = Math.abs(i) < 6 ? "eager" : "lazy";
      im.decoding = "async";
      im.draggable = false;
      const cap = document.createElement("span");
      cap.className = "cap";
      cap.innerHTML = `<small></small>`;
      cap.firstChild.textContent = CATEGORIES[p.cat];
      cap.append(document.createTextNode(p.title));
      b.append(im, cap);
      b.addEventListener("click", () => {
        if (dragMoved) return;
        if (Math.round(pos) === i) lightbox?.open(ids, i);
        else go(i);
      });
      stage.append(b);

      const g = document.createElement("button");
      g.type = "button";
      g.setAttribute("aria-label", `Open photo: ${p.title}`);
      const gi = document.createElement("img");
      gi.src = photoSrc(id, "sm");
      gi.alt = p.alt;
      gi.loading = "lazy";
      gi.decoding = "async";
      g.append(gi);
      g.addEventListener("click", () => lightbox?.open(ids, i));
      grid.append(g);
      return b;
    });
    pos = target = 0;
    render(true);
  };

  const render = (force) => {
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
    if (force) return;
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

  // drag / swipe
  let dragging = false;
  let dragMoved = false;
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

  // filters
  $$(".chip[data-filter]", section).forEach((chip) =>
    chip.addEventListener("click", () => {
      $$(".chip[data-filter]", section).forEach((c) => c.setAttribute("aria-pressed", String(c === chip)));
      const f = chip.dataset.filter;
      ids = PHOTOS.filter((p) => f === "all" || p.cat === f).map((p) => p.id);
      build();
    })
  );

  // view toggle
  $$(".view-toggle button", section).forEach((btn) =>
    btn.addEventListener("click", () => {
      $$(".view-toggle button", section).forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      const gridView = btn.dataset.view === "grid";
      grid.hidden = !gridView;
      flowWrap.hidden = gridView;
    })
  );

  build();
  // start a few photos in, so the 3D fan is visible straight away
  pos = target = Math.min(4, items.length - 1);
  render();
})();

/* ---------------- flip cards on touch ---------------- */
$$(".flip").forEach((card) => {
  card.addEventListener("click", (e) => {
    if (e.target.closest("a")) return;
    if (!finePointer) card.classList.toggle("is-flipped");
  });
  card.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      if (e.target !== card) return;
      e.preventDefault();
      card.classList.toggle("is-flipped");
    }
  });
});

/* ---------------- reservation form ---------------- */
(function reservation() {
  const form = $("#reservation-form");
  if (!form) return;
  const PACKAGES = {
    executive: { name: "The Executive", category: "Corporate events" },
    "corporate-pinnacle": { name: "The Corporate Pinnacle", category: "Corporate events" },
    "enterprise-elite": { name: "The Enterprise Elite", category: "Corporate events" },
    "intimate-romance": { name: "The Intimate Romance", category: "Weddings" },
    "classic-elegance": { name: "The Classic Elegance", category: "Weddings" },
    "royal-dream": { name: "The Royal Dream", category: "Weddings" },
    "indie-showcase-stage": { name: "The Indie Showcase Stage", category: "Concerts & festivals" },
    "concert-horizon": { name: "The Concert Horizon", category: "Concerts & festivals" },
    "mega-arena-production": { name: "The Mega Arena Production", category: "Concerts & festivals" },
    custom: { name: "A custom event", category: "Tailored plan" },
  };
  const select = $("#package-select");
  const nameEl = $("#selected-package-name");
  const catEl = $("#selected-package-category");
  const status = $("#reservation-status");
  const actions = $("#reservation-actions");
  const gmail = $("#reservation-gmail-link");
  const whatsapp = $("#reservation-whatsapp-link");
  const mail = $("#reservation-email-link");

  const setPackage = (key) => {
    const p = PACKAGES[key] || PACKAGES.custom;
    nameEl.textContent = p.name;
    catEl.textContent = p.category;
    if (select) select.value = PACKAGES[key] ? key : "custom";
  };
  const initial = new URLSearchParams(window.location.search).get("package");
  setPackage(initial && PACKAGES[initial] ? initial : "custom");
  select?.addEventListener("change", () => {
    setPackage(select.value);
    actions.hidden = true;
    status.hidden = true;
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    const fd = new FormData(form);
    const p = PACKAGES[select?.value] || PACKAGES.custom;
    const extra = [
      ["Event date", fd.get("event_date")],
      ["Guests", fd.get("guests")],
      ["Location", fd.get("location")],
      ["Notes", fd.get("notes")],
    ]
      .filter(([, v]) => v && String(v).trim())
      .map(([k, v]) => `${k}: ${String(v).trim()}`);
    const message = [
      "Hello Dream Events,",
      "",
      "I would like to discuss this package:",
      `Package: ${p.name}`,
      `Category: ${p.category}`,
      "",
      `Name: ${fd.get("customer_name")}`,
      `Mobile: ${fd.get("mobile_number")}`,
      `Email: ${fd.get("email")}`,
      ...extra,
    ].join("\r\n");
    const subject = `Package enquiry — ${p.name}`;
    const params = new URLSearchParams({ view: "cm", fs: "1", to: "dreammakerofc@gmail.com", su: subject, body: message });
    gmail.href = `https://mail.google.com/mail/?${params.toString()}`;
    whatsapp.href = `https://wa.me/94710710706?text=${encodeURIComponent(message)}`;
    mail.href = `mailto:dreammakerofc@gmail.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
    status.textContent = "Your request is ready but has not been sent yet. Choose how to send it below, then review and send.";
    status.hidden = false;
    actions.hidden = false;
    actions.querySelector("a")?.focus();
  });
})();
