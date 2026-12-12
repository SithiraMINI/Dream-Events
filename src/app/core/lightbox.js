import { CATEGORIES, PHOTOS, byId, photoSrc } from "../photos.js";
import { $ } from "./dom.js";
import { t } from "../i18n.js";

let api = null;

export function lightbox() {
  if (api) return api;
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
    img.alt = t(p.alt);
    title.textContent = t(p.title);
    caption.textContent = `${t(CATEGORIES[p.cat])} · ${index + 1} / ${list.length}`;
    img.classList.remove("is-in");
    void img.offsetWidth;
    img.classList.add("is-in");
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
  api = {
    open(ids, i) {
      list = ids;
      show(i);
      if (!dlg.open) dlg.showModal();
    },
  };
  return api;
}

// 3D photo cards in the hero dispatch this event when clicked.
window.addEventListener("de:photo", (e) => {
  const id = e.detail?.id;
  const lb = lightbox();
  if (!lb || !byId[id]) return;
  const ids = PHOTOS.map((p) => p.id);
  lb.open(ids, ids.indexOf(id));
});

// Any element with data-photo-open="a-01,a-02" opens those photos.
document.addEventListener("click", (e) => {
  const trigger = e.target.closest("[data-photo-open]");
  if (!trigger) return;
  const lb = lightbox();
  if (!lb) return;
  e.preventDefault();
  const ids = trigger.dataset.photoOpen.split(",").map((s) => s.trim()).filter((id) => byId[id]);
  const start = Math.max(0, ids.indexOf(trigger.dataset.photoStart || ids[0]));
  if (ids.length) lb.open(ids, start);
});
