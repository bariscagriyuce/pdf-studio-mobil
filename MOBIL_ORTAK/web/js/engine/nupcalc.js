// Kâğıt başına sayfa (N-up) yerleşim hesapları — masaüstündeki core/nup.py ile
// birebir aynı. Motor (nup.js) ve arayüzdeki yerleşim şeması birlikte kullanır;
// bu yüzden mupdf'e bağımlı değildir.
//
// Tüm ölçüler aynı birimdedir (çağıran ne verirse o: nokta ya da piksel).
// Koordinatlar görüntülenen düzlemdedir (sol üst köşe orijin, y aşağı).

const N_ = (text) => text;

// Sayfaların hücrelere diziliş sırası
export const LRTB = "lrtb"; // soldan sağa, sonra aşağı
export const RLTB = "rltb"; // sağdan sola, sonra aşağı
export const TBLR = "tblr"; // yukarıdan aşağı, sonra sağa
export const TBRL = "tbrl"; // yukarıdan aşağı, sonra sola
export const ORDERS = [LRTB, RLTB, TBLR, TBRL];

export const MAX_CELLS = 20; // satır ya da sütun için üst sınır

// Sayfanın hücre içindeki yönü
export const ROT_AUTO = "auto"; // hangisi daha büyük sığıyorsa (0° ya da 90°)
export const ROTATIONS = [ROT_AUTO, "0", "90", "270", "180"];

// Kâğıt yönü. Masaüstündeki "yazıcı ayarındaki gibi" seçeneği mobilde "otomatik"
// olur: kâğıt, yerleşimde sayfaların daha büyük basıldığı yöne çevrilir.
export const PAPER_AUTO = "auto";
export const PAPER_PORTRAIT = "portrait";
export const PAPER_LANDSCAPE = "landscape";
export const PAPERS = [PAPER_AUTO, PAPER_PORTRAIT, PAPER_LANDSCAPE];

export const ORDER_LABELS = {
  [LRTB]: N_("Soldan sağa, sonra aşağı"),
  [RLTB]: N_("Sağdan sola, sonra aşağı"),
  [TBLR]: N_("Yukarıdan aşağı, sonra sağa"),
  [TBRL]: N_("Yukarıdan aşağı, sonra sola"),
};
export const ROTATION_LABELS = {
  auto: N_("Otomatik (en büyük sığan)"),
  0: N_("Döndürme yok"),
  90: N_("90° sağa (saat yönünde)"),
  270: N_("90° sola (saat yönü tersine)"),
  180: N_("Baş aşağı (180°)"),
};
export const PRESETS = [[1, 1], [1, 2], [2, 1], [2, 2], [2, 3], [3, 3], [4, 4]];

export const DEFAULTS = Object.freeze({
  rows: 1, cols: 1, order: LRTB, gapMm: 0, border: false, rotation: ROT_AUTO, paper: PAPER_AUTO,
});

const clampInt = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v)) || lo));

/** Eksik/bozuk ayarları düzeltir (kayıtlı ayarlar ve arayüz girdileri için). */
export function normalize(o = {}) {
  const d = { ...DEFAULTS, ...(o || {}) };
  const gap = Number(d.gapMm);
  return {
    rows: clampInt(d.rows, 1, MAX_CELLS),
    cols: clampInt(d.cols, 1, MAX_CELLS),
    order: ORDERS.includes(d.order) ? d.order : LRTB,
    gapMm: Number.isFinite(gap) ? Math.min(100, Math.max(0, gap)) : 0,
    border: !!d.border,
    rotation: ROTATIONS.includes(String(d.rotation)) ? String(d.rotation) : ROT_AUTO,
    paper: PAPERS.includes(d.paper) ? d.paper : PAPER_AUTO,
  };
}

export const perSheet = (o) => o.rows * o.cols;

/** Kâğıttaki index. sayfanın [satır, sütun] konumu. */
export function cellPosition(index, rows, cols, order = LRTB) {
  let r, c;
  if (order === TBLR || order === TBRL) {
    r = index % rows;
    c = Math.floor(index / rows);
    if (order === TBRL) c = cols - 1 - c;
  } else {
    r = Math.floor(index / cols);
    c = index % cols;
    if (order === RLTB) c = cols - 1 - c;
  }
  return [r, c];
}

/** Alanı eşit hücrelere böler → rects[satır][sütun] = [x, y, gen, yük]. */
export function cellRects(width, height, rows, cols, gap = 0) {
  const gx = cols > 1 ? gap : 0;
  const gy = rows > 1 ? gap : 0;
  const cw = Math.max(0, (width - gx * (cols - 1)) / cols);
  const ch = Math.max(0, (height - gy * (rows - 1)) / rows);
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => [c * (cw + gx), r * (ch + gy), cw, ch]));
}

/**
 * Sayfayı en-boy oranını koruyarak hücreye ortalar.
 * Döner: [x, y, gen, yük, açı]. açı saat yönünde 0/90/180/270; gen/yük sayfa
 * döndürüldükten sonra kâğıt üzerindeki ölçülerdir.
 */
export function fitInCell(pageW, pageH, cell, rotation = ROT_AUTO) {
  const [cx, cy, cw, ch] = cell;
  if (pageW <= 0 || pageH <= 0 || cw <= 0 || ch <= 0) return [cx, cy, 0, 0, 0];
  let angle;
  if (String(rotation) === ROT_AUTO) {
    const s0 = Math.min(cw / pageW, ch / pageH);
    const s90 = Math.min(cw / pageH, ch / pageW);
    angle = s90 > s0 * 1.001 ? 90 : 0;
  } else {
    angle = ((parseInt(rotation, 10) || 0) % 360 + 360) % 360;
    if (![0, 90, 180, 270].includes(angle)) angle = 0;
  }
  const sideways = angle === 90 || angle === 270;
  const [pw, ph] = sideways ? [pageH, pageW] : [pageW, pageH];
  const s = Math.min(cw / pw, ch / ph);
  const w = pw * s, h = ph * s;
  return [cx + (cw - w) / 2, cy + (ch - h) / 2, w, h, angle];
}

/** Sayfa listesini kâğıtlara böler. */
export function sheets(pages, per) {
  per = Math.max(1, per);
  const out = [];
  for (let i = 0; i < pages.length; i += per) out.push(pages.slice(i, i + per));
  return out;
}

/** Yerleşimde sayfaların kapladığı toplam alan (kâğıt yönünü seçmek için). */
function coverage(paperW, paperH, o, pageW, pageH, margin, gap) {
  const grid = cellRects(paperW - 2 * margin, paperH - 2 * margin, o.rows, o.cols, gap);
  let sum = 0;
  for (const row of grid) for (const cell of row) {
    const [, , w, h] = fitInCell(pageW, pageH, cell, o.rotation);
    sum += w * h;
  }
  return sum;
}

/**
 * Seçilen kâğıt yönüne göre [gen, yük]. "auto": sayfaların daha büyük basıldığı yön
 * (eşitlikte kâğıdın verildiği yön).
 */
export function orientPaper(paper, o, pageW, pageH, margin = 0, gap = 0) {
  const [a, b] = [Math.min(paper[0], paper[1]), Math.max(paper[0], paper[1])];
  if (o.paper === PAPER_PORTRAIT) return [a, b];
  if (o.paper === PAPER_LANDSCAPE) return [b, a];
  const por = coverage(a, b, o, pageW, pageH, margin, gap);
  const land = coverage(b, a, o, pageW, pageH, margin, gap);
  return land > por * 1.001 ? [b, a] : [a, b];
}
