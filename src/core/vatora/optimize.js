/* Vatora — Optimallaşdırma simulyatoru (DOM-suz). Python istinadı: engine/python/optimize.py (eyni düsturlar).
   Saat-saat iki rejim: indiki (baza) və optimallaşdırılmış.
     A. Çiller nasoslarına VFD   B. AHU ventilyatorlarına VFD + CO₂ ilə DCV   C. İşıqda mövcudluq sensorları
   Baza sistem yükləri illik alt-sayğac cəmlərinə kalibrlənir; saatlıq alt-sayğac yoxdur — bu modeldir. */
const Opt = (() => {
  const DEF = {
    tariff: 0.125, co2: 0.45, cop: 3.0, T0: 10, TH: 15, occOn: 0.1,
    pumpShare: 0.15, pumpMin: 0.5, pumpExp: 2.0, vfdEff: 0.97,
    fanMin: 0.3, fanMinOpt: null, oaFrac: 0.3, Rp: 2.5, Ra: 0.3, Tsp: 24,   // fanMinOpt: zonal rejimdə minimum (null → fanMin; nəticə dəyişmir)
    lightFrac: 0.6, always: 0.15, rooms: 660, fanBase: "damper",
  };
  const FAN = [0.0013, 0.147, 0.9506, -0.0998];            // VFD — ASHRAE 90.1 Appendix G, Table G3.1.3.15
  const DAMP = [0.37073425, 0.97250253, -0.34240761];      // VFD-siz VAV, çıxış damperi — EnergyPlus, Fan:VariableVolume
  const SHARE_DEF = { cool: 0.326, ahu: 0.218, light: 0.103 };
  const fanCurve = (s) => FAN[0] + FAN[1] * s + FAN[2] * s * s + FAN[3] * s ** 3;
  const damperCurve = (s) => DAMP[0] + DAMP[1] * s + DAMP[2] * s * s;
  const quant = (a, q) => { const b = a.slice().sort((x, y) => x - y), i = (b.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i); return b[lo] + (b[hi] - b[lo]) * (i - lo); };
  const sum = (a) => a.reduce((x, y) => x + y, 0);

  /* rows: [{h, work, temp, occ, kwh, month}]; groups: {cool, ahu, light} kVt·saat (yoxdursa — orqanizator paylarından) */
  function simulate(rows, groups, area, staff, P0) {
    const P = Object.assign({}, DEF, P0 || {});
    const total = sum(rows.map((r) => r.kwh));
    const G = {}; for (const k in SHARE_DEF) G[k] = groups && groups[k] > 0 ? groups[k] : SHARE_DEF[k] * total;
    const occH = new Array(24).fill(0), nH = new Array(24).fill(0);
    for (const r of rows) if (r.work) { occH[r.h] += r.occ; nH[r.h]++; }
    for (let h = 0; h < 24; h++) occH[h] = nH[h] ? occH[h] / nH[h] : 0;
    const pk = Math.max(...occH) || 1, win = occH.map((o) => o >= P.occOn * pk);
    const on = rows.map((r) => !!r.work && win[r.h]);
    const Nd = staff || Math.max(...rows.map((r) => r.occ)) / 0.8;
    const Ton = rows.filter((_, i) => on[i]).map((r) => r.temp);
    const Tdes = quant(Ton, 0.995), Tmin = quant(Ton, 0.005);
    const cdh = rows.map((r, i) => (on[i] ? Math.max(0, r.temp - P.T0) : 0));
    const plrC = cdh.map((c) => Math.min(1, c / Math.max(1e-9, Tdes - P.T0)));
    const plrH = rows.map((r, i) => (on[i] ? Math.min(1, Math.max(0, P.TH - r.temp) / Math.max(1e-9, P.TH - Tmin)) : 0));
    // A. nasoslar
    const plant = cdh.map((c) => c > 0), nPlant = plant.filter(Boolean).length;
    const kwP = (P.pumpShare * G.cool) / Math.max(1, nPlant);
    const pumpB = plant.map((p) => (p ? kwP : 0));
    const pumpO = plant.map((p, i) => (p ? (kwP * Math.max(P.pumpMin, plrC[i]) ** P.pumpExp) / P.vfdEff : 0));
    // B. ventilyatorlar + DCV
    const nOn = on.filter(Boolean).length, OAd = P.Rp * Nd + P.Ra * area, Vsup = OAd / P.oaFrac;
    const flow = rows.map((r, i) => (on[i] ? Math.max(P.fanMin, plrC[i], plrH[i], (P.Rp * r.occ + P.Ra * area) / Vsup) : 0));
    const fMo = P.fanMinOpt == null ? P.fanMin : P.fanMinOpt;   // optimallaşdırılmış rejimin minimumu (baza həmişə fanMin)
    const flowO = rows.map((r, i) => (on[i] ? Math.max(fMo, plrC[i], plrH[i], (P.Rp * r.occ + P.Ra * area) / Vsup) : 0));
    const baseCurve = P.fanBase === "cav" ? () => 1 : damperCurve;
    let den = 0; for (let i = 0; i < rows.length; i++) if (on[i]) den += baseCurve(flow[i]);
    const kwF = G.ahu / Math.max(1e-9, den);
    const fanB = [], fanO = [], oaSave = [];
    rows.forEach((r, i) => {
      if (!on[i]) { fanB.push(0); fanO.push(0); oaSave.push(0); return; }
      const OAr = P.Rp * r.occ + P.Ra * area, dV = Math.max(0, OAd - OAr) / 1000;
      fanB.push(kwF * baseCurve(flow[i])); fanO.push((kwF * fanCurve(flowO[i])) / P.vfdEff);
      oaSave.push((1.2 * 1.006 * dV * Math.max(0, r.temp - P.Tsp)) / P.cop);
    });
    // C. işıqlandırma
    const Elt = P.lightFrac * G.light, c = P.always, k = Nd / P.rooms;
    const wB = on.map((o) => (o ? 1 : c)), kwL = Elt / sum(wB);
    const litB = wB.map((w) => kwL * w);
    const litO = rows.map((r, i) => { const p = Math.min(1, r.occ / Nd), frac = c + (1 - c) * (1 - (1 - p) ** k); return kwL * Math.min(wB[i], frac); });
    const M = { A: { base: pumpB, opt: pumpO }, B: { base: fanB, opt: fanO.map((f, i) => f - oaSave[i]) }, C: { base: litB, opt: litO } };
    const out = { window: win.map((w, h) => (w ? h : -1)).filter((h) => h >= 0), Nd, Tdes, Tmin, kwP, kwF, kwL, plantHours: nPlant, onHours: nOn, OAd, Vsup, total, groups: G, measures: {}, P };
    for (const key in M) {
      const m = M[key], b = sum(m.base), o = sum(m.opt), s = b - o, mon = new Array(12).fill(0);
      rows.forEach((r, i) => (mon[r.month - 1] += m.base[i] - m.opt[i]));
      out.measures[key] = { base: b, opt: o, save: s, pct: b ? s / b : 0, azn: s * P.tariff, co2t: (s * P.co2) / 1000, monthly: mon };
    }
    out.dcvPart = sum(oaSave); out.fanPart = sum(fanB) - sum(fanO);
    out.meanFlow = sum(flow) / Math.max(1, nOn);
    out.hourly = { on, plrC, flow, flowO, cdh, Ab: pumpB, Ao: pumpO, Bb: fanB, Bo: M.B.opt, Cb: litB, Co: litO };
    const S = sum(Object.values(out.measures).map((m) => m.save));
    out.sum = { save: S, pctTotal: S / total, azn: S * P.tariff, co2t: (S * P.co2) / 1000, pctTarget: S / (G.cool + G.ahu + Elt) };
    return out;
  }

  /* həssaslıq: əsas fərziyyələrin aşağı/yuxarı sərhədlərində ümumi qənaət */
  const RANGE = {
    A: [{ pumpShare: 0.1, pumpMin: 0.6 }, { pumpShare: 0.25, pumpMin: 0.4 }],
    B: [{ fanMin: 0.4 }, { fanMin: 0.25, fanBase: "cav" }],
    C: [{ lightFrac: 0.4 }, { lightFrac: 0.8 }],
  };
  function range(rows, groups, area, staff, P0) {
    const out = {};
    for (const k in RANGE) {
      const lo = simulate(rows, groups, area, staff, Object.assign({}, P0, RANGE[k][0])).measures[k].save;
      const hi = simulate(rows, groups, area, staff, Object.assign({}, P0, RANGE[k][1])).measures[k].save;
      out[k] = [Math.min(lo, hi), Math.max(lo, hi)];
    }
    return out;
  }

  /* Vatora nəticəsindən sətirlər: R.rows + R.days (iş günü) + R.groups (rol) */
  function fromR(R) {
    const work = new Map(R.days.map((d) => [d.day, !!d.work]));
    const rows = R.rows.map((r) => ({ h: r.h, work: !!work.get(r.day), temp: r.temp, occ: r.occ || 0, kwh: r.kwh, month: new Date(r.ts).getUTCMonth() + 1 }));
    const groups = {};
    for (const g of R.groups || []) if (g.role in SHARE_DEF) groups[g.role] = (groups[g.role] || 0) + g.kwh;
    return { rows, groups, hasGroups: Object.keys(groups).length > 0 };
  }
  return { DEF, SHARE_DEF, simulate, range, fromR, fanCurve, damperCurve };
})();
// (CommonJS export removed for the browser build)

export { Opt };
