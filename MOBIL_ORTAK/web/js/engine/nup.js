// Bir kâğıda birden çok sayfa yerleştirme (N-up). Masaüstündeki core/nup.py
// karşılığı: hesaplar birebir aynıdır.
//
// Masaüstü sayfaları Qt yazıcısına raster olarak çizer. Mobilde yazdırma,
// sistemin yazdırma penceresine bir PDF verilerek yapıldığı için sayfalar
// doğrudan vektör bir "baskı PDF'i"ne yerleştirilir (areaprint.js ile aynı
// yöntem): metin seçilebilir kalır, çözünürlük kaybı olmaz.
//
// Yerleşim hesapları nupcalc.js'tedir (arayüzdeki şema da onları kullanır).

import { mu } from "./mu.js";
import * as G from "./geom.js";
import { PageWriter, pageToXObject } from "./writer.js";
import { EngineError } from "./engine.js";
import { normalize, perSheet, cellPosition, cellRects, fitInCell, sheets, orientPaper } from "./nupcalc.js";

export * from "./nupcalc.js";

const N_ = (text) => text;

/** Kaynak sayfanın görüntülenen düzlemini kâğıttaki kutuya (döndürerek) taşıyan matris. */
function placeMatrix(bounds, x, y, w, h, angle) {
  const sideways = angle === 90 || angle === 270;
  const bw = G.width(bounds), bh = G.height(bounds);
  const s = (sideways ? h : w) / bw;
  let m = [s, 0, 0, s, -bounds[0] * s, -bounds[1] * s];
  m = G.concat(m, G.rotation(angle));
  const r = G.transformRect(bounds, m);
  return G.concat(m, [1, 0, 0, 1, x - r[0], y - r[1]]);
}

/**
 * Sayfaları kâğıt başına satır × sütun yerleştiren baskı PDF'i üretir.
 * pages: yazdırılacak sayfa numaraları (sırayla)
 * opts: normalize() alanları + paper: [g, y] kâğıt boyutu (nokta), marginMm: kenar boşluğu
 * Döner: { bytes, sheets, paper: [g, y] }
 */
export function nupPdf(E, pages, opts = {}) {
  const o = normalize(opts);
  const paperSize = opts.paperSize || [595, 842];
  const margin = Math.max(0, Number(opts.marginMm) || 0) * 72 / 25.4;
  const gap = o.gapMm * 72 / 25.4;
  const src = new mu.PDFDocument(E.requireDoc().saveToBuffer(""));
  const out = new mu.PDFDocument();
  try {
    if (E.password && src.needsPassword()) src.authenticatePassword(E.password);
    // Açıklamalar ve form alanları ayrı nesnelerdir; içeriğe gömülmezlerse basılmaz
    try { src.bake(true, true); } catch { /* gömülemeyen açıklama: olduğu gibi */ }
    const total = src.countPages();
    const list = (pages && pages.length ? pages : [...Array(total).keys()]).filter((p) => p >= 0 && p < total);
    if (!list.length) throw new EngineError(N_("Yazdırılacak sayfa yok"), "nup");
    const bounds = list.map((p) => {
      const pg = src.loadPage(p);
      try { return pg.getBounds(); } finally { pg.destroy(); }
    });
    const [fw, fh] = [G.width(bounds[0]), G.height(bounds[0])];
    const [pw, ph] = orientPaper(paperSize, o, fw, fh, margin, gap);
    const grid = cellRects(pw - 2 * margin, ph - 2 * margin, o.rows, o.cols, gap);
    const map = out.newGraftMap();
    const ctx = { doc: out, fonts: E.fonts, cache: { fonts: new Map(), gs: new Map(), text: new Map() } };
    const lw = 0.25 * 72 / 25.4; // 0,25 mm çerçeve
    const chunks = sheets(list.map((p, i) => i), perSheet(o));
    chunks.forEach((chunk, n) => {
      out.insertPage(n, out.addPage([0, 0, pw, ph], 0, {}, ""));
      const w = new PageWriter(ctx, n);
      chunk.forEach((i, k) => {
        const [r, c] = cellPosition(k, o.rows, o.cols, o.order);
        const [cx, cy, cw, ch] = grid[r][c];
        const b = bounds[i];
        const [x, y, bw, bh, angle] = fitInCell(G.width(b), G.height(b), [margin + cx, margin + cy, cw, ch], o.rotation);
        if (bw < 0.5 || bh < 0.5) return;
        const { ref, T } = pageToXObject(out, src, list[i], map);
        const m = G.concat(T, placeMatrix(b, x, y, bw, bh, angle));
        w.raw(`q ${x} ${y} ${bw} ${bh} re W n`);
        w.form(ref, m);
        w.raw("Q");
        if (o.border) w.raw(`q 0 0 0 RG ${lw} w ${x} ${y} ${bw} ${bh} re S Q`);
      });
      w.commit();
    });
    const bytes = out.saveToBuffer("garbage=compact,compress").asUint8Array().slice();
    return { bytes, sheets: chunks.length, paper: [pw, ph] };
  } finally {
    out.destroy();
    src.destroy();
  }
}

/**
 * Baskı önizlemesi: N-up PDF'ini üretir ve ilk kâğıtları PNG olarak döndürür.
 * Döner: { sheets, paper, images: [{ bytes, width, height }] }
 */
export function nupPreview(E, pages, opts = {}, maxSheets = 6, maxSide = 900) {
  const r = nupPdf(E, pages, opts);
  const doc = new mu.PDFDocument(r.bytes);
  try {
    const images = [];
    const n = Math.min(maxSheets, doc.countPages());
    for (let i = 0; i < n; i++) {
      const page = doc.loadPage(i);
      try {
        const b = page.getBounds();
        const z = maxSide / Math.max(G.width(b), G.height(b));
        const pix = page.toPixmap(mu.Matrix.scale(z, z), mu.ColorSpace.DeviceRGB, false, true);
        try {
          images.push({ bytes: pix.asPNG().slice(), width: pix.getWidth(), height: pix.getHeight() });
        } finally {
          pix.destroy();
        }
      } finally {
        page.destroy();
      }
    }
    return { sheets: r.sheets, paper: r.paper, images };
  } finally {
    doc.destroy();
  }
}
