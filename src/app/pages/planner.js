// Interactive planning checklist, saved in this browser (localStorage).
import { $, h, toast } from "../core/dom.js";
import { PHASES, TEMPLATES } from "../data/checklists.js";
import { formatDate, t } from "../i18n.js";

const KEY = "de-planner";
const uid = () => Math.random().toString(36).slice(2, 9);

function fresh(template, date = "") {
  const tasks = [];
  for (const [m, list] of Object.entries(TEMPLATES[template])) list.forEach((text) => tasks.push({ id: uid(), m: Number(m), text, done: false }));
  return { template, date, tasks };
}

export default function planner() {
  const tplSel = $("#planner-template");
  const dateIn = $("#planner-date");
  const host = $("#planner-phases");
  let state;
  try {
    state = JSON.parse(localStorage.getItem(KEY));
  } catch {}
  // shared list from a link (#plan=…)
  if (location.hash.startsWith("#plan=")) {
    try {
      const shared = JSON.parse(decodeURIComponent(escape(atob(location.hash.slice(6)))));
      if (shared?.tasks && (!state || confirm(t("Open the shared checklist? This replaces the list saved on this device.")))) state = shared;
      history.replaceState(null, "", location.pathname);
    } catch {}
  }
  const qsType = new URLSearchParams(location.search).get("type");
  if (!state?.tasks) state = fresh(TEMPLATES[qsType] ? qsType : "wedding");
  const save = () => localStorage.setItem(KEY, JSON.stringify(state));

  const monthsLeft = () => {
    if (!state.date) return null;
    const days = (new Date(state.date + "T00:00:00") - new Date()) / 86400000;
    return days / 30.4;
  };

  function render() {
    tplSel.value = state.template;
    dateIn.value = state.date || "";
    const left = monthsLeft();
    const days = left === null ? null : Math.ceil(left * 30.4);
    $("#planner-days").textContent = days === null ? t("Add your date to see where you are.") : days > 0 ? t("{n} days to go", { n: days }) : days === 0 ? t("It's today! Enjoy it.") : t("Your event has passed. We hope it was wonderful.");
    host.textContent = "";
    const phases = PHASES.filter((p) => state.tasks.some((x) => x.m === p.m));
    // the phase you're in now: the first one whose time hasn't passed
    const now = left === null ? null : phases.find((p, i) => left >= p.m || i === phases.length - 1);
    phases.forEach((p) => {
      const list = state.tasks.filter((x) => x.m === p.m);
      const done = list.filter((x) => x.done).length;
      const overdue = left !== null && left < p.m && p !== now && done < list.length && phases.indexOf(p) < phases.indexOf(now);
      const dueDate = state.date ? new Date(new Date(state.date + "T00:00:00").getTime() - p.m * 30.4 * 86400000) : null;
      const sec = h(
        "section",
        { class: `phase glass${p === now ? " is-now" : ""}` },
        h("div", { class: "phase-head" }, h("h3", {}, t(p.title)), h("small", {}, `${done}/${list.length}`, dueDate && p.m > 0 ? ` · ${t("by {date}", { date: formatDate(dueDate, { day: "numeric", month: "short", year: "numeric" }) })}` : "", p === now ? ` · ${t("You are here")}` : "", overdue ? ` · ${t("Catch up")}` : ""))
      );
      list.forEach((task) => {
        const id = `task-${task.id}`;
        const box = h("input", { type: "checkbox", id, checked: task.done });
        box.addEventListener("change", () => {
          task.done = box.checked;
          save();
          render();
          host.querySelector(`#${id}`)?.focus();
        });
        const rm = h("button", { class: "remove no-print", type: "button", "aria-label": t("Remove “{task}”", { task: t(task.text) }) }, "✕");
        rm.addEventListener("click", () => {
          state.tasks = state.tasks.filter((x) => x !== task);
          save();
          render();
        });
        sec.append(h("div", { class: `task${task.done ? " is-done" : ""}` }, box, h("label", { for: id }, t(task.text)), rm));
      });
      const input = h("input", { placeholder: t("Add your own task…"), maxlength: "140", "aria-label": t("Add a task to {phase}", { phase: t(p.title) }) });
      const add = h("form", { class: "add-task no-print" }, input, h("button", { class: "button button-ghost button-sm", type: "submit" }, t("Add")));
      add.addEventListener("submit", (e) => {
        e.preventDefault();
        if (!input.value.trim()) return;
        state.tasks.push({ id: uid(), m: p.m, text: input.value.trim(), done: false });
        save();
        render();
        host.querySelectorAll(".add-task input")[phases.indexOf(p)]?.focus();
      });
      sec.append(add);
      host.append(sec);
    });
    const total = state.tasks.length;
    const done = state.tasks.filter((x) => x.done).length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    $("#planner-ring").style.setProperty("--v", pct);
    $("#planner-ring b").textContent = `${pct}%`;
    $("#planner-count").textContent = t("{done} of {total} done", { done, total });
  }

  tplSel.addEventListener("change", () => {
    const done = state.tasks.some((x) => x.done);
    if (done && !confirm(t("Switch to a new checklist? Your ticks on this one will be cleared."))) return (tplSel.value = state.template);
    state = fresh(tplSel.value, state.date);
    save();
    render();
  });
  dateIn.addEventListener("change", () => {
    state.date = dateIn.value;
    save();
    render();
  });
  $("#planner-print").addEventListener("click", () => print());
  $("#planner-reset").addEventListener("click", () => {
    if (!confirm(t("Clear your checklist and start again?"))) return;
    state = fresh(state.template, state.date);
    save();
    render();
  });
  $("#planner-share").addEventListener("click", async () => {
    const link = `${location.origin}${location.pathname}#plan=${btoa(unescape(encodeURIComponent(JSON.stringify(state))))}`;
    if (navigator.share) {
      try {
        return await navigator.share({ title: t("Our event checklist"), url: link });
      } catch {}
    }
    await navigator.clipboard?.writeText(link);
    toast(t("Link copied. Anyone with it can open a copy of your checklist."));
  });
  render();
}
