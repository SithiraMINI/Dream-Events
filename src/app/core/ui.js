import { $, $$, clamp, finePointer, reduceMotion, root } from "./dom.js";

root.classList.add("js");
if (reduceMotion) root.classList.add("reduced");

/* ---------------- header, menu & "Plan with us" panel ---------------- */
(function header() {
  const compact = () => /^(si|ta)$/.test(document.documentElement.lang) || window.innerWidth <= 1180;
  const header = $(".site-header");
  const toggle = $(".menu-toggle");
  const nav = $(".nav");
  const closeGroups = (except) =>
    $$("[data-nav-group]").forEach((g) => {
      if (g === except) return;
      g.classList.remove("is-open");
      $(".nav-group-toggle", g)?.setAttribute("aria-expanded", "false");
    });

  $$("[data-nav-group]").forEach((g) => {
    const btn = $(".nav-group-toggle", g);
    btn?.addEventListener("click", (e) => {
      e.stopPropagation();
      const open = !g.classList.contains("is-open");
      closeGroups(g);
      g.classList.toggle("is-open", open);
      btn.setAttribute("aria-expanded", String(open));
    });
    if (finePointer) {
      let timer = 0;
      g.addEventListener("pointerenter", () => {
        if (compact()) return;
        clearTimeout(timer);
        closeGroups(g);
        g.classList.add("is-open");
        btn?.setAttribute("aria-expanded", "true");
      });
      g.addEventListener("pointerleave", () => {
        if (compact()) return;
        timer = setTimeout(() => {
          g.classList.remove("is-open");
          btn?.setAttribute("aria-expanded", "false");
        }, 180);
      });
    }
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest("[data-nav-group]")) closeGroups();
  });

  if (toggle && nav) {
    const close = () => {
      toggle.setAttribute("aria-expanded", "false");
      nav.classList.remove("is-open");
      root.classList.remove("menu-open");
    };
    toggle.addEventListener("click", () => {
      const open = toggle.getAttribute("aria-expanded") !== "true";
      toggle.setAttribute("aria-expanded", String(open));
      nav.classList.toggle("is-open", open);
      root.classList.toggle("menu-open", open);
    });
    $$("a", nav).forEach((a) => a.addEventListener("click", close));
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        close();
        closeGroups();
      }
    });
    window.addEventListener("resize", () => !compact() && close());
  }
  if (!header) return;
  let last = window.scrollY;
  const onScroll = () => {
    const y = window.scrollY;
    const menuOpen = nav?.classList.contains("is-open");
    header.classList.toggle("is-scrolled", y > 24);
    header.classList.toggle("is-hidden", !menuOpen && y > 240 && y > last + 4 && !$(".nav-group.is-open"));
    if (y < last - 4 || y < 240) header.classList.remove("is-hidden");
    last = y;
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
})();

/* ---------------- year ---------------- */
$$("[data-year]").forEach((el) => (el.textContent = String(new Date().getFullYear())));

/* ---------------- reveal on scroll ---------------- */
const revealIO =
  "IntersectionObserver" in window && !reduceMotion
    ? new IntersectionObserver(
        (entries) =>
          entries.forEach((en) => {
            if (en.isIntersecting) {
              en.target.classList.add("is-visible");
              revealIO.unobserve(en.target);
            }
          }),
        { threshold: 0.12, rootMargin: "0px 0px -6% 0px" }
      )
    : null;

/** Animate in any .reveal elements inside `scope` (call after adding content). */
export function observeReveals(scope = document) {
  const els = scope.matches?.(".reveal") ? [scope, ...$$(".reveal", scope)] : $$(".reveal", scope);
  els.forEach((e) => {
    if (e.classList.contains("is-visible")) return;
    if (revealIO) revealIO.observe(e);
    else e.classList.add("is-visible");
  });
  bindTilt(scope);
}

/* ---------------- counters ---------------- */
(function counters() {
  const els = $$("[data-count]");
  if (!els.length || !("IntersectionObserver" in window)) return;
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
export function bindTilt(scope = document) {
  if (!finePointer || reduceMotion) return;
  const cards = scope.matches?.(".tilt") ? [scope, ...$$(".tilt", scope)] : $$(".tilt", scope);
  cards.forEach((card) => {
    if (card.dataset.tiltBound) return;
    card.dataset.tiltBound = "1";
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
}

observeReveals(document);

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
      el.style.setProperty("--p", clamp((vh - r.top) / (vh * 0.75)).toFixed(3));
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

/* ---------------- flip cards ---------------- */
$$(".flip").forEach((card) => {
  card.addEventListener("click", (e) => {
    if (e.target.closest("a")) return;
    if (!finePointer) card.classList.toggle("is-flipped");
  });
  card.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target === card) {
      e.preventDefault();
      card.classList.toggle("is-flipped");
    }
  });
});

/* ---------------- tabs (used by portal, admin, events) ---------------- */
export function bindTabs(scope = document, onChange) {
  $$("[role=tablist]", scope).forEach((list) => {
    const tabs = $$("[role=tab]", list);
    const select = (tab, focus) => {
      tabs.forEach((t) => {
        const on = t === tab;
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        const panel = document.getElementById(t.getAttribute("aria-controls"));
        if (panel) panel.hidden = !on;
      });
      if (focus) tab.focus();
      onChange?.(tab.dataset.tab || tab.id, tab);
    };
    tabs.forEach((tab, i) => {
      tab.addEventListener("click", () => select(tab));
      tab.addEventListener("keydown", (e) => {
        const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        select(tabs[(i + d + tabs.length) % tabs.length], true);
      });
    });
    list._select = (key) => {
      const tab = tabs.find((t) => (t.dataset.tab || t.id) === key);
      if (tab) select(tab);
    };
  });
}
