// Yazdır: kâğıt başına serbest satır × sütun sayfa (N-up), sayfa ve kâğıt yönü,
// yerleşim şeması ve yazdırmadan önce önizleme. Masaüstündeki NupWidget /
// LayoutSketch / NupDialog (ui/dialogs.py) ve file_print'in karşılığı.
//
// Mobilde yazdırma, sistemin yazdırma penceresine bir PDF verilerek yapılır.
// 1 × 1 ve varsayılan ayarlarda belge olduğu gibi gönderilir; aksi hâlde motor
// sayfaları vektör bir baskı PDF'ine yerleştirir (engine/nup.js).

import { h, toast, formBody, openSheet } from "./ui.js";
import { settings, saveSettings } from "./store.js";
import * as NU from "../engine/nupcalc.js";
import { t, tn, N_ } from "../i18n.js";

const PAPER_LABELS = [
  [NU.PAPER_AUTO, N_("Otomatik")],
  [NU.PAPER_PORTRAIT, N_("Dikey")],
  [NU.PAPER_LANDSCAPE, N_("Yatay")],
];

/** Yerleşim şeması: sayfa kutuları, sıra numarası ve her sayfanın üst kenarı
 *  (kalın mavi çizgi) — yönü bir bakışta gösterir. */
export function drawSketch(canvas, o, pageSize, paperSize, marginMm = 0) {
  const dpr = window.devicePixelRatio || 1;
  const cssW = canvas.clientWidth || 190, cssH = canvas.clientHeight || 210;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  const g = canvas.getContext("2d");
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, cssW, cssH);
  const margin = (marginMm * 72) / 25.4;
  const gapPt = (o.gapMm * 72) / 25.4;
  const [pw, ph] = NU.orientPaper(paperSize, o, pageSize[0], pageSize[1], margin, gapPt);
  const s = Math.min((cssW - 12) / pw, (cssH - 12) / ph);
  const sw = pw * s, sh = ph * s;
  const ox = (cssW - sw) / 2, oy = (cssH - sh) / 2;
  g.fillStyle = "#fff";
  g.strokeStyle = "#8a92a3";
  g.lineWidth = 1;
  g.fillRect(ox, oy, sw, sh);
  g.strokeRect(ox + 0.5, oy + 0.5, sw - 1, sh - 1);
  const pad = Math.max(4, margin * s);
  const grid = NU.cellRects(sw - 2 * pad, sh - 2 * pad, o.rows, o.cols, gapPt * s);
  const n = NU.perSheet(o);
  for (let i = 0; i < n; i++) {
    const [r, c] = NU.cellPosition(i, o.rows, o.cols, o.order);
    const [cx, cy, cw, ch] = grid[r][c];
    const [x, y, w, hh, angle] = NU.fitInCell(pageSize[0], pageSize[1], [ox + pad + cx, oy + pad + cy, cw, ch], o.rotation);
    if (w < 2 || hh < 2) continue;
    g.fillStyle = "#e1e8f5";
    g.strokeStyle = "#787878";
    g.lineWidth = 1;
    g.fillRect(x, y, w, hh);
    g.strokeRect(x, y, w, hh);
    // sayfanın üst kenarı: 0° üst, 90° sağ, 180° alt, 270° sol
    const edge = {
      0: [x, y, x + w, y], 90: [x + w, y, x + w, y + hh],
      180: [x, y + hh, x + w, y + hh], 270: [x, y, x, y + hh],
    }[angle];
    g.strokeStyle = "#285ac8";
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(edge[0], edge[1]);
    g.lineTo(edge[2], edge[3]);
    g.stroke();
    if (Math.min(w, hh) >= 12) {
      g.save();
      g.translate(x + w / 2, y + hh / 2);
      g.rotate((angle * Math.PI) / 180);
      g.fillStyle = "#1e1e1e";
      g.font = `${Math.max(7, Math.round(Math.min(w, hh) * 0.45))}px system-ui, sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(String(i + 1), 0, 0);
      g.restore();
    }
  }
  return [pw, ph];
}

/** Satır × sütun seçici: hazır düzenler + iki sayı adımlayıcısı + şema. */
function gridField(opts, pageSize, paperOf) {
  return {
    key: "grid", type: "custom", label: t("Kâğıt başına sayfa"),
    render(register, refresh) {
      let rows = opts.rows, cols = opts.cols;
      const total = h("span", { class: "hint" });
      const stepper = (get, set) => {
        const out = h("output", { class: "nup-num" });
        const upd = () => { out.textContent = String(get()); };
        const mk = (d, label) => h("button", {
          type: "button", class: "nup-step", "aria-label": label,
          onclick: () => { set(Math.min(NU.MAX_CELLS, Math.max(1, get() + d))); sync(); },
        }, d > 0 ? "+" : "−");
        upd();
        return { el: h("span", { class: "nup-stepper" }, mk(-1, "−"), out, mk(1, "+")), upd };
      };
      const sr = stepper(() => rows, (v) => { rows = v; });
      const sc = stepper(() => cols, (v) => { cols = v; });
      const presets = h("div", { class: "nup-presets" }, ...NU.PRESETS.map(([r, c]) => h("button", {
        type: "button", class: "chip", title: t("{rows} satır × {cols} sütun", { rows: r, cols: c }),
        onclick: () => { rows = r; cols = c; sync(); },
      }, `${r} × ${c}`)));
      const sync = () => {
        sr.upd();
        sc.upd();
        total.textContent = tn("= kâğıt başına {n} sayfa", rows * cols, { n: rows * cols });
        for (const b of presets.children) b.classList.toggle("on", b.textContent === `${rows} × ${cols}`);
        refresh();
      };
      register(() => ({ rows, cols }));
      setTimeout(sync, 0);
      return h("div", {}, presets,
        h("div", { class: "nup-custom" },
          h("label", {}, t("Satır:")), sr.el,
          h("label", {}, t("Sütun:")), sc.el, total));
    },
  };
}

function sketchField(pageSize, paperOf) {
  const canvas = h("canvas", { class: "nup-sketch", title: t("Yerleşim şeması: numaralar basım sırasını, kalın kenar sayfanın üstünü gösterir.") });
  const info = h("div", { class: "hint" });
  return {
    type: "custom", key: "_sketch",
    render: () => h("div", { class: "nup-sketch-box" }, canvas, info),
    update(v) {
      const o = NU.normalize({ ...v, ...(v.grid || {}) });
      requestAnimationFrame(() => {
        drawSketch(canvas, o, pageSize, paperOf(v));
        const pages = (v.pages || []).length;
        const n = Math.ceil(pages / NU.perSheet(o));
        info.textContent = pages ? tn("{n} kâğıt", n, { n }) : t("Geçerli bir sayfa aralığı girin");
      });
    },
  };
}

/**
 * Yazdır penceresi. Döner: null (vazgeç) ya da
 *   { action: "print" | "preview", opts, pages, paperName }
 */
async function askLayout(app, saved, initial) {
  const engine = app.engine;
  const papers = app.consts.papers;
  const sizes = await engine.call("pageSizes");
  const first = sizes[0] || [595, 842];
  const pageSize = Array.isArray(first) ? first : [first.width, first.height];
  const paperOf = (v) => papers[v.paperName] || Object.values(papers)[0];
  const C = app.consts.nup;
  const paperNames = Object.keys(papers);
  const fields = [
    { type: "info", value: t("Sistemin yazdırma penceresinde “Kâğıt başına sayfa” seçeneğini 1 olarak bırakın; sayfalar iki kez küçülmesin.") },
    gridField(saved, pageSize, paperOf),
    sketchField(pageSize, paperOf),
    { key: "order", type: "select", label: t("Sayfa sırası:"), value: saved.order, options: Object.entries(C.orders).map(([k, l]) => [k, t(l)]) },
    { key: "rotation", type: "select", label: t("Sayfa yönü:"), value: saved.rotation, options: Object.entries(C.rotations).sort((a, b) => (a[0] === "auto" ? -1 : b[0] === "auto" ? 1 : 0)).map(([k, l]) => [k, t(l)]) },
    { key: "paper", type: "seg", label: t("Kâğıt yönü:"), value: saved.paper, options: PAPER_LABELS.map(([k, l]) => [k, t(l)]) },
    { key: "paperName", type: "select", label: t("Kâğıt"), value: paperNames.includes(saved.paperName) ? saved.paperName : paperNames[0], options: paperNames.map((k) => [k, t(k)]) },
    { key: "gapMm", type: "range", label: t("Sayfalar arası boşluk:"), value: saved.gapMm, min: 0, max: 20, step: 0.5, format: (x) => `${x} mm` },
    { key: "border", type: "check", label: t("Her sayfanın çevresine çerçeve çiz"), value: saved.border },
    { key: "pages", type: "pages", label: t("Sayfalar"), total: app.commands.total, current: app.commands.cur ?? 0, value: initial.pagesMode || "all", range: initial.range || "" },
  ];
  const { body, values } = formBody(fields);
  const action = await openSheet({
    title: t("Yazdır"), body, wide: true,
    buttons: [
      { label: t("Vazgeç"), value: null },
      { label: t("Baskı önizleme…"), value: "preview" },
      { label: t("Yazdır"), primary: true, value: "print" },
    ],
  });
  if (!action) return null;
  const v = values();
  const opts = NU.normalize({ ...v, ...v.grid });
  return { action, opts, pages: v.pages, paperName: v.paperName };
}

/** Önizleme: çıktının ilk kâğıtları. Döner: "print" | "back" | null */
async function showPreview(app, res) {
  const { opts, pages, paperName } = res;
  const papers = app.consts.papers;
  const r = await app.commands.act(() => app.engine.call("nupPreview", pages, { ...opts, paperSize: papers[paperName] }, 6, 900), t("Önizleme hazırlanıyor…"));
  if (!r) return null;
  const imgs = r.images.map((im) => {
    const url = URL.createObjectURL(new Blob([im.bytes], { type: "image/png" }));
    return h("img", { class: "nup-preview-img", src: url, width: im.width, height: im.height, alt: "" });
  });
  const more = r.sheets > r.images.length ? h("div", { class: "hint" }, t("İlk {shown} kâğıt gösteriliyor (toplam {n}).", { shown: r.images.length, n: r.sheets })) : null;
  const body = h("div", {},
    h("div", { class: "hint" }, tn("{n} kâğıt", r.sheets, { n: r.sheets }) + " · " + `${opts.rows} × ${opts.cols}`),
    h("div", { class: "nup-preview" }, ...imgs), more);
  const v = await openSheet({
    title: t("Baskı önizleme"), body, wide: true,
    buttons: [{ label: t("Geri"), value: "back" }, { label: t("Yazdır"), primary: true, value: "print" }],
  });
  for (const im of imgs) URL.revokeObjectURL(im.src);
  return v;
}

const isPlain = (o) => o.rows === 1 && o.cols === 1 && o.rotation === NU.ROT_AUTO && o.paper === NU.PAPER_AUTO && !o.border;

/** Dosya → Yazdır (masaüstündeki file_print + file_print_preview). */
export async function printDocument(app) {
  const C = app.commands;
  const saved = { ...NU.normalize(settings.nupPrint || {}), paperName: (settings.nupPrint || {}).paperName };
  let initial = {};
  for (;;) {
    const res = await askLayout(app, saved, initial);
    if (!res) return;
    if (!res.pages.length) {
      toast("Geçerli bir sayfa aralığı girin", { error: true });
      continue;
    }
    Object.assign(saved, res.opts, { paperName: res.paperName });
    settings.nupPrint = { ...res.opts, paperName: res.paperName };
    saveSettings();
    if (res.action === "preview") {
      const next = await showPreview(app, res);
      if (next === "back") continue;
      if (next !== "print") return;
    }
    const name = app.engine.state.name || "belge.pdf";
    const allPages = res.pages.length === C.total && res.pages.every((p, i) => p === i);
    if (isPlain(res.opts) && allPages) {
      // Varsayılan düzen: belge olduğu gibi (kâğıt seçimi sistemin penceresinde)
      const bytes = await C.act(() => app.engine.call("exportBytes"), t("Yazdırmaya hazırlanıyor…"));
      if (bytes) await app.bridge.writeFile("print", { name, mime: "application/pdf" }, bytes);
      return;
    }
    const papers = app.consts.papers;
    const r = await C.act(() => app.engine.call("nupPdf", res.pages, { ...res.opts, paperSize: papers[res.paperName] }), t("Baskı hazırlanıyor…"));
    if (!r) return;
    const landscape = r.paper[0] > r.paper[1];
    await app.bridge.writeFile("print", { name, mime: "application/pdf", media: res.paperName.split(" ")[0], landscape }, r.bytes);
    return;
  }
}
