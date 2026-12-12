import { $, $$, qs, setBusy } from "../core/dom.js";
import { mountCalendar, todayIso } from "../components/calendar.js";
import { BUDGETS, EVENT_TYPES, PACKAGES, SERVICES, TIMES } from "../data/catalog.js";
import { check, db } from "../lib/db.js";
import { EMAIL, LANG, url, waLink } from "../config.js";
import { formatDate, t } from "../i18n.js";

const DRAFT_KEY = "de-booking-draft";
const STEPS = 5;

export default async function book() {
  const form = $("#booking-form");
  if (!form) return;
  const steps = $$(".wizard-step", form);
  const dots = $$("[data-step-dot]", form);
  const back = $("[data-wizard-back]", form);
  const next = $("[data-wizard-next]", form);
  const submit = $("[data-wizard-submit]", form);
  const status = $("#booking-status");
  const progress = $(".wizard-progress span", form);
  const pkgSelect = $("#package-select");
  let step = 1;
  const client = await db();

  // ---------- calendar ----------
  const dateInput = form.elements.event_date;
  const picked = $(".cal-picked", form);
  const cal = mountCalendar($("[data-calendar]", form), {
    value: "",
    minDate: todayIso(),
    loadUnavailable: async (from, to) => {
      if (!client) return new Map();
      const rows = check(await client.rpc("unavailable_dates", { from_day: from, to_day: to }));
      return new Map(rows.map((r) => [r.day, r.reason]));
    },
    onSelect: (d) => {
      dateInput.value = d;
      form.elements.no_date.checked = false;
      showPicked();
      update();
    },
  });
  const showPicked = () => {
    picked.textContent = dateInput.value ? t("You chose {date}.", { date: formatDate(dateInput.value, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) }) : "";
  };
  form.elements.no_date.addEventListener("change", () => {
    if (form.elements.no_date.checked) {
      dateInput.value = "";
      cal.set("");
      showPicked();
    }
    update();
  });

  // ---------- packages follow the occasion ----------
  const filterPackages = () => {
    const type = form.elements.event_type.value;
    $$("optgroup", pkgSelect).forEach((g) => {
      const fits = !type || ["other", "private", "cultural"].includes(type) || g.dataset.for.split(" ").includes(type);
      g.hidden = !fits;
      g.disabled = !fits;
    });
    const opt = pkgSelect.selectedOptions[0];
    if (opt && opt.parentElement.disabled) pkgSelect.value = "";
  };

  // ---------- restore a draft / ?package= ----------
  const restore = () => {
    let draft = null;
    try {
      draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
    } catch {
      /* ignore */
    }
    const pkg = qs("package");
    const type = qs("type");
    if (draft && Date.now() - (draft.savedAt || 0) < 14 * 864e5) {
      for (const [k, v] of Object.entries(draft.values || {})) {
        const field = form.elements[k];
        if (!field || k === "consent") continue;
        if (field instanceof RadioNodeList) {
          [...field].forEach((f) => {
            if (f.type === "checkbox" || f.type === "radio") f.checked = Array.isArray(v) ? v.includes(f.value) : f.value === v;
          });
        } else if (field.type === "checkbox") field.checked = !!v;
        else field.value = v;
      }
      if (dateInput.value && dateInput.value >= todayIso()) cal.set(dateInput.value);
      else dateInput.value = "";
    }
    if (pkg && PACKAGES[pkg]) {
      const r = form.querySelector(`input[name=event_type][value="${PACKAGES[pkg].type}"]`);
      if (r) r.checked = true;
      pkgSelect.value = pkg;
    } else if (type && EVENT_TYPES[type]) {
      const r = form.querySelector(`input[name=event_type][value="${type}"]`);
      if (r) r.checked = true;
    }
    // "Let's talk" asks for something made to measure: don't keep a package from an old draft
    if (pkg === "custom") pkgSelect.value = "";
    filterPackages();
    showPicked();
  };

  const values = () => {
    const fd = new FormData(form);
    return {
      event_type: fd.get("event_type") || "",
      event_date: fd.get("event_date") || "",
      no_date: !!fd.get("no_date"),
      date_flexible: !!fd.get("date_flexible"),
      start_time: fd.get("start_time") || "",
      guests: fd.get("guests") || "",
      area: fd.get("area") || "",
      venue: (fd.get("venue") || "").trim(),
      package: fd.get("package") || "",
      services: fd.getAll("services"),
      mood: fd.get("mood") || "",
      budget: fd.get("budget") || "",
      notes: (fd.get("notes") || "").trim(),
      name: (fd.get("name") || "").trim(),
      phone: (fd.get("phone") || "").trim(),
      email: (fd.get("email") || "").trim(),
    };
  };

  const saveDraft = () => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ savedAt: Date.now(), values: values() }));
    } catch {
      /* private mode */
    }
  };

  // ---------- live summary ----------
  const sum = (k) => $(`[data-sum="${k}"]`);
  function update() {
    const v = values();
    $("[data-sum-title]").textContent = v.event_type ? t(EVENT_TYPES[v.event_type]) : t("Let's start with the occasion");
    sum("date").textContent = v.event_date
      ? formatDate(v.event_date, { weekday: "short", day: "numeric", month: "short", year: "numeric" }) + (v.start_time ? ` · ${t(TIMES[v.start_time])}` : "") + (v.date_flexible ? ` · ${t("flexible")}` : "")
      : v.no_date
        ? t("To be decided")
        : "—";
    sum("guests").textContent = v.guests ? Number(v.guests).toLocaleString("en-US") : "—";
    sum("area").textContent = [v.venue, v.area && t(v.area === "Other" ? "Somewhere else in Sri Lanka" : v.area)].filter(Boolean).join(", ") || "—";
    sum("package").textContent = v.package ? t(PACKAGES[v.package].name) : v.event_type ? t("We'll help you choose") : "—";
    sum("services").textContent = v.services.length ? v.services.map((s) => t(SERVICES[s])).join(", ") : "—";
    saveDraft();
  }

  // ---------- navigation ----------
  function go(n, focus = true) {
    step = Math.max(1, Math.min(STEPS, n));
    steps.forEach((s) => (s.hidden = Number(s.dataset.step) !== step));
    dots.forEach((d) => {
      const i = Number(d.dataset.stepDot);
      d.classList.toggle("is-done", i < step);
      if (i === step) d.setAttribute("aria-current", "step");
      else d.removeAttribute("aria-current");
    });
    progress.style.setProperty("--p", String((step - 1) / (STEPS - 1)));
    back.hidden = step === 1;
    next.hidden = step === STEPS;
    submit.hidden = step !== STEPS;
    hideStatus();
    if (focus) {
      const legend = $(`.wizard-step[data-step="${step}"] legend`, form);
      legend?.setAttribute("tabindex", "-1");
      legend?.focus({ preventScroll: true });
      const top = form.getBoundingClientRect().top + window.scrollY - 110;
      if (window.scrollY > top) window.scrollTo({ top, behavior: "smooth" });
    }
  }
  const showStatus = (msg) => {
    status.textContent = msg;
    status.hidden = false;
  };
  const hideStatus = () => (status.hidden = true);

  function validStep() {
    const v = values();
    if (step === 1 && !v.event_type) return t("Please choose the kind of event.");
    if (step === 2 && !v.event_date && !v.no_date) return t("Choose a date on the calendar, or tick “I don't have a date yet”.");
    if (step === 3 && v.guests && (Number(v.guests) < 1 || Number(v.guests) > 100000)) return t("Please enter a guest number between 1 and 100,000.");
    if (step === 5) {
      const fields = ["name", "phone", "email", "consent"].map((n) => form.elements[n]);
      for (const f of fields) if (!f.checkValidity()) return f.reportValidity(), "";
    }
    return null;
  }

  next.addEventListener("click", () => {
    const err = validStep();
    if (err) return showStatus(err);
    if (err === "") return;
    go(step + 1);
  });
  back.addEventListener("click", () => go(step - 1));
  form.addEventListener("change", (e) => {
    if (e.target.name === "event_type") {
      filterPackages();
      update();
      setTimeout(() => step === 1 && go(2), 260);
      return;
    }
    update();
  });
  form.addEventListener("input", (e) => e.target.matches("input[type=text], input[type=number], input[type=email], input[type=tel], textarea") && update());
  form.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.tagName === "INPUT" && step < STEPS) {
      e.preventDefault();
      next.click();
    }
  });

  // ---------- send ----------
  const summaryText = (v, ref) =>
    [
      t("Hello Dream Events,"),
      "",
      ref ? `${t("Booking reference")}: ${ref}` : t("I would like to plan an event with you."),
      `${t("Occasion")}: ${t(EVENT_TYPES[v.event_type] || "Something else")}`,
      v.package ? `${t("Package")}: ${t(PACKAGES[v.package].name)}` : "",
      `${t("Date")}: ${v.event_date ? formatDate(v.event_date) : t("To be decided")}${v.date_flexible ? ` (${t("flexible")})` : ""}`,
      v.start_time ? `${t("Time of day")}: ${t(TIMES[v.start_time])}` : "",
      v.guests ? `${t("Guests")}: ${v.guests}` : "",
      v.venue || v.area ? `${t("Where")}: ${[v.venue, v.area].filter(Boolean).join(", ")}` : "",
      v.services.length ? `${t("Services")}: ${v.services.map((s) => t(SERVICES[s])).join(", ")}` : "",
      v.mood ? `${t("Mood")}: ${t(v.mood)}` : "",
      v.budget ? `${t("Budget")}: ${t(BUDGETS[v.budget])}` : "",
      v.notes ? `${t("Notes")}: ${v.notes}` : "",
      "",
      `${t("Name")}: ${v.name}`,
      `${t("Mobile")}: ${v.phone}`,
      `${t("Email")}: ${v.email}`,
    ]
      .filter((l) => l !== null && l !== false && l !== undefined)
      .filter((l, i, a) => !(l === "" && a[i - 1] === ""))
      .join("\n");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = validStep();
    if (err) return showStatus(err);
    if (err === "") return;
    const v = values();
    setBusy(submit, true, t("Sending…"));
    try {
      let ref = "";
      if (client) {
        const payload = {
          ...v,
          event_date: v.no_date ? null : v.event_date || null,
          guests: v.guests ? Number(v.guests) : null,
          notes: [v.mood ? `${t("Mood")}: ${v.mood}` : "", v.notes].filter(Boolean).join("\n") || null,
          lang: LANG,
        };
        delete payload.no_date;
        delete payload.mood;
        const rows = check(await client.rpc("create_booking", { payload }));
        ref = rows[0].ref;
      }
      done(v, ref);
    } catch (err2) {
      showStatus(err2.message);
      if (/date/.test(err2.message)) {
        cal.refresh();
        go(2);
      }
    } finally {
      setBusy(submit, false);
    }
  });

  function done(v, ref) {
    localStorage.removeItem(DRAFT_KEY);
    $$(".wizard-step, .wizard-steps, .wizard-progress, .wizard-nav", form).forEach((el) => (el.hidden = true));
    const panel = $("[data-wizard-done]", form);
    panel.hidden = false;
    $("[data-done-name]", panel).textContent = v.name.split(" ")[0];
    const message = summaryText(v, ref);
    if (ref) {
      $("[data-done-ref]", panel).textContent = ref;
      $("[data-done-whatsapp]", panel).href = waLink(message);
      $("[data-done-portal]", panel).href = url(`/portal?email=${encodeURIComponent(v.email)}`);
    } else {
      // Not connected to the database yet: send the request through WhatsApp or email instead.
      $(".lead", panel).textContent = t("Your request is ready. Send it to us below and we'll reply within one working day.");
      $(".actions", panel).hidden = true;
      $("[data-offline-actions]", panel).hidden = false;
      const subject = `${t("Event request")} — ${t(EVENT_TYPES[v.event_type])}`;
      $("[data-offline-whatsapp]", panel).href = waLink(message);
      $("[data-offline-gmail]", panel).href = `https://mail.google.com/mail/?${new URLSearchParams({ view: "cm", fs: "1", to: EMAIL, su: subject, body: message })}`;
      $("[data-offline-mail]", panel).href = `mailto:${EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
    }
    panel.focus();
    panel.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  restore();
  update();
  go(1, false);
  // coming from a package with the occasion already known: start at the date
  if (qs("package") && form.elements.event_type.value) go(2, false);
}
