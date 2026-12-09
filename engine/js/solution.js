/* Efficio — "Həll yolu" (Edge Server + Ağıllı Otaq Kapsulu + Ağıllı Şit Bloku) qənaət modeli. DOM-suz.
   optimize.js-dəki A, B, C tədbirlərinə toxunmur; üstünə əlavə edir:
     B2  AHU: zonal idarə ilə minimum hava sərfi 0,30-dan ASHRAE 62.1-in sahə hissəsinə (Ra·sahə) enir    [simulyasiya]
     E   Boş otaqların soyutması: kapsul 15-20 dəq boşluq görəndə otaq setback-a düşür (26 °C)           [simulyasiya]
     F   Rozetka yüklərinin kəsilməsi (Şit Bloku, 10-15 dəq boşluqdan sonra)                              [ədəbiyyat intervalı]
     D   Vatora-nın ölçdüyü israf; B ilə üst-üstə düşən hissə çıxılır                                      [ölçülüb]
     G   Sistemin öz sərfiyyatı (kapsullar, şit blokları, Edge Server)                                    [mühəndis fərziyyəsi]
   Hər sətrin "səviyyəsi" (tier) nəyə əsaslandığını göstərir: measured | modeled | literature | assumption. */

const Sol = (() => {
  const DEF = {
    setbackEff: 0.25, setbackRange: [0.15, 0.35],   // boş otaqda soyutma enerjisinin azalan hissəsi (fərziyyə)
    plugLo: 0.13, plugHi: 0.26,                    // GSA/NREL: iş yerlərində 26% (yuxarı), aşağı sərhəd = onun yarısı
    plugShare: 149672 / 1199914,                   // təşkilatçı faylı: "Elektrik qızdırıcılar, rozetkalar" payı
    capsules: 760, wCap: [0.6, 1.0], panels: 12, wPanel: [5, 10], wServer: [60, 120],
    fanShareCons: 0.6,                             // mühafizəkar ssenari: AHU+VAV qrupunun ventilyator payı (ölçülməyib)
  };
  const sum = (a) => a.reduce((x, y) => x + y, 0);

  /* receipts: [{id, kwh, mech}]  mech: vent | night | clash | chiller | other   (Vatora qəbzləri) */
  function simulate(rows, groups, area, staff, P0, ctx) {
    const S = Object.assign({}, DEF, (ctx && ctx.S) || {});
    const base = Opt.simulate(rows, groups, area, staff, P0), P = base.P, G = base.groups, M = base.measures;
    const rng = Opt.range(rows, groups, area, staff, P0);

    // B2 — zonal minimum: ASHRAE 62.1-in sahə hissəsi (adam yoxdursa belə lazım olan təmiz hava)
    const floorOA = (P.Ra * area) / base.Vsup;
    const fMin = Math.min(P.fanMin, floorOA);
    const b2 = Opt.simulate(rows, groups, area, staff, Object.assign({}, P0, { fanMinOpt: fMin })).measures.B.save - M.B.save;

    // E — boş otaq setback: soyutmanın nasos olmayan hissəsi × boş otaq ehtimalı × effektivlik
    const h = base.hourly, Nd = base.Nd, k = Nd / P.rooms, Gc = (1 - P.pumpShare) * G.cool, sw = sum(h.cdh);
    let eRaw = 0;
    rows.forEach((r, i) => { if (h.cdh[i] > 0) eRaw += ((Gc * h.cdh[i]) / sw) * (1 - Math.min(1, r.occ / Nd)) ** k; });
    const E = { base: eRaw * S.setbackEff, lo: eRaw * S.setbackRange[0], hi: eRaw * S.setbackRange[1], emptyShare: eRaw / Gc };

    // F — rozetka yükləri
    const Gp = groups && groups.plug > 0 ? groups.plug : S.plugShare * base.total;
    const F = { lo: Gp * S.plugLo, hi: Gp * S.plugHi, base: (Gp * (S.plugLo + S.plugHi)) / 2, group: Gp };

    // D — ölçülmüş israf və B ilə üst-üstə düşmə: ventilyasiya qəbzində AHU artıq işləyir, VFD bunun B% qədərini onsuz da azaldır
    const R = (ctx && ctx.receipts) || [], Dsum = sum(R.map((x) => x.kwh));
    const overlap = sum(R.filter((x) => x.mech === "vent").map((x) => x.kwh)) * M.B.pct;
    const D = { gross: Dsum, overlap, net: Dsum - overlap };

    // G — sistemin öz sərfiyyatı (kVt·saat/il)
    const kw = (i) => (S.capsules * S.wCap[i] + S.panels * S.wPanel[i] + S.wServer[i]) / 1000, hrs = rows.length;
    const Gs = { lo: kw(0) * hrs, hi: kw(1) * hrs }; Gs.base = (Gs.lo + Gs.hi) / 2; Gs.watts = [kw(0) * 1000, kw(1) * 1000];

    const A = M.A, B = M.B, C = M.C;
    const core = {
      lo: rng.A[0] + rng.B[0] + rng.C[0] + F.lo + D.net - Gs.hi,
      base: A.save + B.save + C.save + F.base + D.net - Gs.base,
      hi: rng.A[1] + rng.B[1] + rng.C[1] + F.hi + D.net - Gs.lo,
    };
    // mühafizəkar ssenari: ventilyator payı fanShareCons, hər şey aşağı sərhəddə
    core.cons = rng.A[0] + B.save * S.fanShareCons + rng.C[0] + F.lo + D.net - Gs.hi;
    const up = { lo: E.lo, base: b2 + E.base, hi: b2 + E.hi };   // B2-nin aşağı sərhədi 0 (zonal idarə işləməsə)
    const tariff = P.tariff;
    const money = (x) => x * tariff;
    return {
      base, rng, P, S, floorOA, fMin, A, B, C, B2: { save: b2 }, E, F, D, G: Gs, core, up, tariff,
      total: base.total, withUpside: core.base + up.base, money,
      co2t: (x) => (x * P.co2) / 1000,
    };
  }

  return { DEF, simulate };
})();

if (typeof module !== "undefined") module.exports = Sol;
