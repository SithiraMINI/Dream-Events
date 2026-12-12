// Site-wide motion: headings that rise word by word in 3D, a butterfly that rides the
// scroll progress line, buttons that lean towards the pointer, a trail of sparkles behind
// the cursor and a gentle 3D tilt on the home hero. All of it is skipped for people who
// ask for reduced motion, and the pointer effects only run with a mouse or trackpad.
import { $$, clamp, finePointer, reduceMotion, root } from "./dom.js";

export function initMotion() {
  if (reduceMotion) return;
  splitHeadings();
  scrollButterfly();
  sparkles();
  if (finePointer) {
    magnetic();
    heroTilt();
  }
}

/* ---------- headings: each word flips up in 3D ---------- */
function splitHeadings() {
  const heads = $$("main h2, main h1").filter(
    (h) => !h.closest(".hero, [data-no-split], .print-page, dialog, form") && !h.matches("[data-sum-title], [aria-live]") && h.textContent.trim().length < 120
  );
  if (!heads.length || !("IntersectionObserver" in window)) return;
  heads.forEach((h) => {
    let n = 0;
    const walk = (node) => {
      [...node.childNodes].forEach((c) => {
        if (c.nodeType === 3) {
          const parts = c.textContent.split(/(\s+)/);
          if (!parts.some((p) => p.trim())) return;
          const frag = document.createDocumentFragment();
          parts.forEach((p) => {
            if (!p) return;
            if (!p.trim()) return frag.append(" ");
            const o = document.createElement("span");
            o.className = "sw";
            const i = document.createElement("span");
            i.className = "sw-i";
            i.style.setProperty("--w", n++);
            i.textContent = p;
            o.append(i);
            frag.append(o);
          });
          c.replaceWith(frag);
        } else if (c.nodeType === 1 && !/^(BR|SVG|IMG)$/i.test(c.tagName)) walk(c);
      });
    };
    walk(h);
    if (n) h.classList.add("is-split");
  });
  const io = new IntersectionObserver(
    (entries) =>
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        en.target.classList.add("is-split-in");
        io.unobserve(en.target);
      }),
    { threshold: 0.25, rootMargin: "0px 0px -4% 0px" }
  );
  heads.filter((h) => h.classList.contains("is-split")).forEach((h) => io.observe(h));
}

/* ---------- a butterfly riding the scroll progress line ---------- */
function scrollButterfly() {
  const bar = document.createElement("div");
  bar.className = "scroll-fly";
  bar.setAttribute("aria-hidden", "true");
  bar.innerHTML =
    '<span class="scroll-fly-line"></span><span class="scroll-fly-b"><svg viewBox="-12 -10 24 20"><g class="wl"><path d="M0 0C-3-6-9-9-11-6c-2 3 2 6 6 6-4 1-7 4-5 7 2 2 6-1 10-7z"/></g><g class="wr"><path d="M0 0C3-6 9-9 11-6c2 3-2 6-6 6 4 1 7 4 5 7-2 2-6-1-10-7z"/></g><path class="bd" d="M0-4v9"/></svg></span>';
  document.body.append(bar);
  let raf = 0;
  const update = () => {
    raf = 0;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const p = max > window.innerHeight * 0.5 ? clamp(window.scrollY / max) : 0;
    bar.style.setProperty("--sp", p.toFixed(4));
    bar.classList.toggle("is-on", p > 0.005);
  };
  const ask = () => raf || (raf = requestAnimationFrame(update));
  window.addEventListener("scroll", ask, { passive: true });
  window.addEventListener("resize", ask);
  update();
}

/* ---------- buttons lean towards the pointer ---------- */
function magnetic() {
  const bind = (el) => {
    if (el.dataset.magnet) return;
    el.dataset.magnet = "1";
    el.addEventListener("pointermove", (e) => {
      const r = el.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
      const dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
      el.style.setProperty("--mx", `${(dx * 6).toFixed(2)}px`);
      el.style.setProperty("--my", `${(dy * 5).toFixed(2)}px`);
      el.classList.add("is-magnet");
    });
    el.addEventListener("pointerleave", () => {
      el.style.setProperty("--mx", "0px");
      el.style.setProperty("--my", "0px");
    });
  };
  $$(".button, .welcome-enter").forEach(bind);
  new MutationObserver(() => $$(".button:not([data-magnet])").forEach(bind)).observe(document.body, { childList: true, subtree: true });
}

/* ---------- sparkles behind the cursor ---------- */
function sparkles() {
  const c = document.createElement("canvas");
  c.className = "sparkle-canvas";
  c.setAttribute("aria-hidden", "true");
  document.body.append(c);
  const ctx = c.getContext("2d");
  let dpr = 1;
  const size = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = window.innerWidth * dpr;
    c.height = window.innerHeight * dpr;
  };
  size();
  window.addEventListener("resize", size);
  const COLS = ["214,162,74", "58,143,140", "79,143,192", "231,192,122"];
  const P = [];
  let lx = -1;
  let ly = -1;
  let raf = 0;
  window.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "mouse" || !finePointer) return;
      if (e.target.closest?.("input, textarea, select, [contenteditable], .no-sparkle")) return;
      const d = Math.hypot(e.clientX - lx, e.clientY - ly);
      if (lx < 0 || d > 11) {
        lx = e.clientX;
        ly = e.clientY;
        const n = d > 40 ? 2 : 1;
        for (let k = 0; k < n && P.length < 70; k++)
          P.push({
            x: e.clientX + (Math.random() - 0.5) * 8,
            y: e.clientY + (Math.random() - 0.5) * 8,
            vx: (Math.random() - 0.5) * 22,
            vy: 8 + Math.random() * 26,
            r: 3 + Math.random() * 3.6,
            t: 0,
            life: 0.6 + Math.random() * 0.6,
            c: COLS[(Math.random() * COLS.length) | 0],
            rot: Math.random() * Math.PI,
          });
        if (!raf) {
          last = performance.now();
          raf = requestAnimationFrame(tick);
        }
      }
    },
    { passive: true }
  );
  const spawn = (x, y, vx, vy) =>
    P.length < 90 &&
    P.push({ x, y, vx, vy, r: 3 + Math.random() * 3.6, t: 0, life: 0.6 + Math.random() * 0.6, c: COLS[(Math.random() * COLS.length) | 0], rot: Math.random() * Math.PI });
  const start = () => {
    if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(tick);
    }
  };
  // on phones and tablets: a little burst of sparkles wherever you tap
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (e.pointerType === "mouse") return;
      if (e.target.closest?.("input, textarea, select, [contenteditable], .no-sparkle")) return;
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2 + Math.random() * 0.4;
        const sp = 50 + Math.random() * 90;
        spawn(e.clientX, e.clientY, Math.cos(a) * sp, Math.sin(a) * sp);
      }
      start();
    },
    { passive: true }
  );
  let last = 0;
  function tick(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      p.t += dt;
      if (p.t >= p.life) {
        P.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += dt * 2;
      const k = p.t / p.life;
      const a = Math.sin(k * Math.PI) * 0.9;
      const r = p.r * (1 - k * 0.5);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = `rgba(${p.c},${a})`;
      ctx.beginPath();
      // a four-point star
      for (let j = 0; j < 8; j++) {
        const rr = j % 2 ? r * 0.28 : r;
        const an = (j / 8) * Math.PI * 2;
        ctx[j ? "lineTo" : "moveTo"](Math.cos(an) * rr, Math.sin(an) * rr);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    raf = P.length ? requestAnimationFrame(tick) : 0;
    if (!raf) ctx.clearRect(0, 0, c.width, c.height);
  }
}

/* ---------- the home hero leans gently in 3D with the pointer ---------- */
function heroTilt() {
  const hero = document.querySelector(".hero");
  if (!hero) return;
  root.classList.add("tilt-on");
  let raf = 0;
  let x = 0;
  let y = 0;
  window.addEventListener(
    "pointermove",
    (e) => {
      x = (e.clientX / window.innerWidth) * 2 - 1;
      y = (e.clientY / window.innerHeight) * 2 - 1;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (window.scrollY > window.innerHeight) return;
        root.style.setProperty("--hx", x.toFixed(3));
        root.style.setProperty("--hy", y.toFixed(3));
      });
    },
    { passive: true }
  );
}
