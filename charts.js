// charts.js — рисуем графики как SVG-строки (без библиотек). Цвета берём из CSS-классов темы.

// Короткая подпись суммы на оси: 12 500 -> "12,5 тыс".
export function shortMoney(kop) {
  const v = Math.abs(kop) / 100;
  const sign = kop < 0 ? '−' : '';
  if (v >= 1e6) return `${sign}${(v / 1e6).toFixed(1).replace('.', ',')} млн`;
  if (v >= 1e3) return `${sign}${(v / 1e3).toFixed(v >= 1e4 ? 0 : 1).replace('.', ',')} тыс`;
  return `${sign}${Math.round(v)}`;
}

const W = 340, H = 190, PL = 46, PR = 8, PT = 12, PB = 24;

// Красивый «потолок» шкалы: 1, 2, 5 × степень десяти.
function niceMax(v) {
  if (v <= 0) return 100;
  const p = 10 ** Math.floor(Math.log10(v)); const f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

// Общая рамка: сетка, подписи оси Y и месяцев. series: [{label, a, b}] (b может отсутствовать).
// mode 'pair' — две колонки (доход/расход); mode 'balance' — одна колонка от нулевой линии вверх/вниз.
function frame(series, mode, aria) {
  const vals = series.flatMap((s) => (mode === 'pair' ? [s.a, s.b] : [s.a]));
  const maxV = niceMax(Math.max(0, ...vals));
  const minV = mode === 'balance' ? -niceMax(Math.max(0, -Math.min(0, ...vals))) * (Math.min(0, ...vals) < 0 ? 1 : 0) : 0;
  const range = maxV - minV;
  const iw = W - PL - PR; const ih = H - PT - PB;
  const y = (v) => PT + ih - ((v - minV) / range) * ih;
  const slot = iw / series.length;
  let g = '';
  const ticks = minV < 0 ? [minV, 0, maxV] : [0, maxV / 2, maxV];
  for (const t of ticks) g += `<line class="grid" x1="${PL}" x2="${W - PR}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"/><text class="ax" x="${PL - 4}" y="${(y(t) + 3).toFixed(1)}" text-anchor="end">${shortMoney(t)}</text>`;
  let bars = '';
  series.forEach((s, i) => {
    const cx = PL + slot * i + slot / 2;
    const bw = Math.min(26, (slot - 6) / (mode === 'pair' ? 2 : 1));
    const bar = (v, x, cls) => {
      const y0 = y(0); const y1 = y(v);
      return `<rect class="${cls}" x="${x.toFixed(1)}" y="${Math.min(y0, y1).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(Math.abs(y0 - y1), v ? 1.5 : 0).toFixed(1)}" rx="3"/>`;
    };
    if (mode === 'pair') { bars += bar(s.a, cx - bw - 1, 'b-inc') + bar(s.b, cx + 1, 'b-exp'); }
    else {
      bars += bar(s.a, cx - bw / 2, s.a >= 0 ? 'b-inc' : 'b-exp');
      if (series.length <= 6 && s.has) bars += `<text class="val" x="${cx.toFixed(1)}" y="${(s.a >= 0 ? y(s.a) - 3 : y(s.a) + 11).toFixed(1)}" text-anchor="middle">${shortMoney(s.a)}</text>`;
    }
    g += `<text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle">${s.label}</text>`;
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${aria}">${g}${bars}</svg>`;
}

// Доходы и расходы по месяцам (две колонки на месяц).
export function incomeExpenseChart(rows) {
  const series = rows.map((r) => ({ label: r.label, a: r.income, b: r.expense }));
  return frame(series, 'pair', 'Доходы и расходы по месяцам');
}

// Остаток денег по месяцам (вверх — в плюсе, вниз — в минусе).
export function balanceChart(rows) {
  const series = rows.map((r) => ({ label: r.label, a: r.left, has: r.hasData }));
  return frame(series, 'balance', 'Остаток по месяцам');
}
