// Tiny form builder for the dashboard: describe fields once, render and read them.
import { h } from "../core/dom.js";

/**
 * fields: [{ name, label, type: text|textarea|number|date|datetime|select|checkbox|tags|file|email|url|tel, options: [[value,label]], required, help, full }]
 */
export function buildFields(fields, values = {}) {
  const wrap = h("div", { class: "grid-2" });
  for (const f of fields) {
    const v = values[f.name];
    let input;
    if (f.type === "textarea") input = h("textarea", { name: f.name, rows: f.rows || 4, required: f.required, maxlength: f.max }, v ?? "");
    else if (f.type === "select") {
      input = h("select", { name: f.name, required: f.required });
      for (const [val, label] of f.options) input.append(h("option", { value: val, selected: String(v ?? f.default ?? "") === String(val) }, label));
    } else if (f.type === "checkbox") {
      const box = h("input", { type: "checkbox", name: f.name, checked: v ?? f.default ?? false });
      wrap.append(h("label", { class: "check", style: f.full ? "grid-column:1/-1" : "" }, box, h("span", {}, f.label)));
      continue;
    } else {
      const type = f.type === "datetime" ? "datetime-local" : f.type === "tags" ? "text" : f.type || "text";
      let val = v ?? f.default ?? "";
      if (f.type === "datetime" && val) val = toLocalInput(val);
      if (f.type === "tags" && Array.isArray(val)) val = val.join(", ");
      input = h("input", { type, name: f.name, value: f.type === "file" ? null : val, required: f.required, min: f.min, max: f.type === "number" ? f.maxValue : null, step: f.step, accept: f.accept, placeholder: f.placeholder });
    }
    wrap.append(h("label", { class: "field", style: f.full || f.type === "textarea" ? "grid-column:1/-1" : "" }, h("span", {}, f.label), input, f.help ? h("small", {}, f.help) : null));
  }
  return wrap;
}

export function readFields(form, fields) {
  const out = {};
  for (const f of fields) {
    const el = form.elements[f.name];
    if (!el || f.type === "file") continue;
    if (f.type === "checkbox") out[f.name] = el.checked;
    else if (f.type === "number") out[f.name] = el.value === "" ? null : Number(el.value);
    else if (f.type === "datetime") out[f.name] = el.value ? new Date(el.value).toISOString() : null;
    else if (f.type === "tags") out[f.name] = el.value.split(",").map((s) => s.trim()).filter(Boolean);
    else out[f.name] = el.value.trim() === "" ? null : el.value.trim();
  }
  return out;
}

export function toLocalInput(value) {
  const d = new Date(value);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function csv(rows, columns) {
  const cell = (v) => {
    const s = Array.isArray(v) ? v.join("; ") : v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [columns.map((c) => cell(c[1])).join(","), ...rows.map((r) => columns.map((c) => cell(typeof c[0] === "function" ? c[0](r) : r[c[0]])).join(","))].join("\n");
}

export function download(name, text, type = "text/csv") {
  const a = h("a", { href: URL.createObjectURL(new Blob(["﻿" + text], { type })), download: name });
  document.body.append(a);
  a.click();
  setTimeout(() => (URL.revokeObjectURL(a.href), a.remove()), 500);
}
