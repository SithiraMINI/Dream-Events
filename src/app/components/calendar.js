// Month calendar with unavailable days, used by the booking wizard and the admin dashboard.
import { $, h } from "../core/dom.js";
import { locale, t } from "../i18n.js";

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const todayIso = () => iso(new Date());

/**
 * mountCalendar(el, {
 *   value, minDate, onSelect(isoDate),
 *   loadUnavailable(fromIso, toIso) -> Promise<Map<iso, reason>>,
 *   allowUnavailable: false,   // admin can pick blocked days to unblock them
 *   dayInfo(iso) -> string     // extra label (admin: number of bookings)
 * })
 */
export function mountCalendar(el, opts = {}) {
  const grid = $(".cal-grid", el);
  const title = $(".cal-title", el);
  const min = opts.minDate ? new Date(opts.minDate + "T00:00:00") : null;
  let selected = opts.value || "";
  const start = selected ? new Date(selected + "T00:00:00") : new Date();
  let view = new Date(start.getFullYear(), start.getMonth(), 1);
  const cache = new Map();
  let unavailable = new Map();

  const monthName = (d) => {
    try {
      return d.toLocaleDateString(locale, { month: "long", year: "numeric" });
    } catch {
      return d.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
    }
  };
  const weekdays = (() => {
    const base = new Date(2024, 0, 1); // a Monday
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      try {
        return d.toLocaleDateString(locale, { weekday: "short" });
      } catch {
        return d.toLocaleDateString("en-GB", { weekday: "short" });
      }
    });
  })();

  async function load() {
    if (!opts.loadUnavailable) return;
    const key = iso(view);
    if (!cache.has(key)) {
      const from = new Date(view.getFullYear(), view.getMonth(), 1);
      const to = new Date(view.getFullYear(), view.getMonth() + 1, 0);
      cache.set(key, opts.loadUnavailable(iso(from), iso(to)).catch(() => new Map()));
    }
    unavailable = await cache.get(key);
    render();
  }

  function render() {
    title.textContent = monthName(view);
    grid.textContent = "";
    weekdays.forEach((w) => grid.append(h("span", { class: "cal-dow", role: "columnheader" }, w)));
    const first = new Date(view.getFullYear(), view.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    for (let i = 0; i < offset; i++) grid.append(h("span", { class: "cal-pad", "aria-hidden": "true" }));
    const days = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
    const today = todayIso();
    for (let d = 1; d <= days; d++) {
      const date = new Date(view.getFullYear(), view.getMonth(), d);
      const id = iso(date);
      const reason = unavailable.get(id);
      const past = (min && date < min) || id < today;
      const disabled = past || (reason && !opts.allowUnavailable);
      const extra = opts.dayInfo?.(id);
      const label = [
        date.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" }),
        reason === "full" ? t("Fully booked") : reason === "blocked" ? t("Not available") : "",
        id === selected ? t("Selected") : "",
        extra || "",
      ]
        .filter(Boolean)
        .join(", ");
      const b = h(
        "button",
        {
          type: "button",
          class: ["cal-day", id === today && "is-today", id === selected && "is-picked", reason && `is-${reason}`, past && "is-past"].filter(Boolean).join(" "),
          "aria-label": label,
          "aria-pressed": String(id === selected),
          disabled,
          dataset: { date: id },
        },
        String(d),
        extra ? h("small", {}, extra) : null
      );
      b.addEventListener("click", () => {
        selected = id;
        render();
        opts.onSelect?.(id, reason);
        grid.querySelector(`[data-date="${id}"]`)?.focus();
      });
      grid.append(b);
    }
  }

  $(".cal-prev", el).addEventListener("click", () => {
    const now = new Date();
    const prev = new Date(view.getFullYear(), view.getMonth() - 1, 1);
    if (!opts.allowPast && prev < new Date(now.getFullYear(), now.getMonth(), 1)) return;
    view = prev;
    render();
    load();
  });
  $(".cal-next", el).addEventListener("click", () => {
    view = new Date(view.getFullYear(), view.getMonth() + 1, 1);
    render();
    load();
  });
  grid.addEventListener("keydown", (e) => {
    const cur = e.target.closest(".cal-day");
    if (!cur) return;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!step) return;
    e.preventDefault();
    const days = [...grid.querySelectorAll(".cal-day:not([disabled])")];
    const all = [...grid.querySelectorAll(".cal-day")];
    const idx = all.indexOf(cur) + step;
    const target = all[idx];
    if (target && !target.disabled) target.focus();
    else if (days.length) (step > 0 ? days[days.length - 1] : days[0]).focus();
  });

  render();
  load();
  return {
    refresh() {
      cache.clear();
      load();
    },
    set(value) {
      selected = value || "";
      if (value) {
        const d = new Date(value + "T00:00:00");
        view = new Date(d.getFullYear(), d.getMonth(), 1);
      }
      render();
      load();
    },
    rerender: render,
  };
}
