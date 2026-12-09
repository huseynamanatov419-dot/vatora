// node tests/solution_test.mjs  — mühərrik testləri (demo data; real fayl lazım deyil)
import { Demo } from "../src/core/demo.js";
import { Opt } from "../src/core/vatora/optimize.js";
import { Sol } from "../src/core/vatora/solution.js";

const raw = Demo.generate().sheets[0].rows.slice(1);
const rows = raw.map((r) => ({ h: r[0].getUTCHours(), work: r[4] === "İş günü", temp: r[2], occ: r[3], kwh: r[1], month: r[0].getUTCMonth() + 1 }));
const sc = 1199914 / rows.reduce((a, r) => a + r.kwh, 0); rows.forEach((r) => (r.kwh *= sc));
const groups = { cool: 390847, ahu: 261898, light: 74619 / 0.6 };
const RECEIPTS = [
  { id: "W-01", kwh: 23176, mech: "chiller" }, { id: "W-02", kwh: 22087, mech: "vent" }, { id: "N-03", kwh: 19970, mech: "night" },
  { id: "W-04", kwh: 12962, mech: "clash" }, { id: "W-05", kwh: 9420, mech: "clash" }, { id: "other", kwh: 7549, mech: "other" },
];
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log("XƏTA:", m); } else console.log("ok  :", m); };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t * Math.max(1, Math.abs(b));

// 1. optimize.js-ə toxunuşdan sonra A, B, C dəyişməməlidir (patchdən əvvəlki dəyərlər)
const o = Opt.simulate(rows, groups, 18600, 1600);
ok(Math.round(o.measures.A.save) === 33207 && Math.round(o.measures.B.save) === 125090 && Math.round(o.measures.C.save) === 7270, `A/B/C dəyişməyib: ${Math.round(o.measures.A.save)} / ${Math.round(o.measures.B.save)} / ${Math.round(o.measures.C.save)}`);
ok(near(o.meanFlow, 0.571, 1e-3), `orta hava sərfi ${(o.meanFlow * 100).toFixed(1)}%`);

const s = Sol.simulate(rows, groups, 18600, 1600, {}, { receipts: RECEIPTS });
// 2. qəbzlərin cəmi
ok(s.D.gross === 95164, "qəbzlər cəmi = 95 164");
// 3. zonal minimum: sahə hissəsi 17,5% olmalı və B2 ≥ 0
ok(near(s.floorOA, 0.3 * 18600 / ((2.5 * 1600 + 0.3 * 18600) / 0.3), 1e-9) && Math.abs(s.floorOA - 0.1747) < 5e-4, `Ra·sahə / təchizat = ${(s.floorOA * 100).toFixed(2)}%`);
ok(s.B2.save >= 0, `B2 ≥ 0: ${Math.round(s.B2.save)}`);
// 4. B2 yalnız optimallaşdırılmış rejimi dəyişir: baza eyni qalır
const o2 = Opt.simulate(rows, groups, 18600, 1600, { fanMinOpt: s.fMin });
ok(near(o2.measures.B.base, o.measures.B.base), "B2 bazanı dəyişmir");
ok(o2.measures.B.opt <= o.measures.B.opt + 1e-9, "B2 optimal rejimi artırmır");
// 5. E sıfır effektivlikdə sıfır, effektivliyə mütənasib
const e0 = Sol.simulate(rows, groups, 18600, 1600, {}, { S: { setbackEff: 0, setbackRange: [0, 0] }, receipts: RECEIPTS });
ok(e0.E.base === 0, "E(effektivlik=0) = 0");
ok(near(s.E.hi / s.E.lo, 0.35 / 0.15), "E aralığı effektivliyə mütənasibdir");
// 6. üst-üstə düşmə: 22 087 × B%
ok(near(s.D.overlap, 22087 * s.B.pct) && s.D.net < s.D.gross, `üst-üstə düşmə ${Math.round(s.D.overlap)} kVt·saat, xalis D ${Math.round(s.D.net)}`);
// 7. öz sərfiyyat
ok(s.G.watts[0] > 500 && s.G.watts[1] < 1500 && s.G.lo < s.G.hi, `öz sərfiyyat ${Math.round(s.G.watts[0])}–${Math.round(s.G.watts[1])} Vt → ${Math.round(s.G.lo)}–${Math.round(s.G.hi)} kVt·saat/il`);
// 8. cəm sıralaması
ok(s.core.cons < s.core.lo && s.core.lo < s.core.base && s.core.base < s.core.hi, `cəm: mühafizəkar ${Math.round(s.core.cons)} < aşağı ${Math.round(s.core.lo)} < baza ${Math.round(s.core.base)} < yuxarı ${Math.round(s.core.hi)}`);
console.log("\nDEMO-DATA GÖSTƏRİCİLƏRİ (real fayl deyil):", JSON.stringify({ B2: Math.round(s.B2.save), E: [s.E.lo, s.E.base, s.E.hi].map(Math.round), boşPay: +(s.E.emptyShare * 100).toFixed(1), B: Math.round(s.B.save), Bpct: +(s.B.pct * 100).toFixed(1) }));
console.log(fail ? `\n${fail} test uğursuz` : "\nbütün testlər keçdi"); process.exit(fail ? 1 : 0);
