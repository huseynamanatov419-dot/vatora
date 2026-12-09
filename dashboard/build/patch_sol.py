# -*- coding: utf-8 -*-
"""Həll yolu səhifəsi (Efficio: Edge Server + Otaq Kapsulu + Şit Bloku): hesabat iframe-də göstərilir.
Mənbə: dashboard/src/hell_yolu.html (rəqəmlər 2025 real datası, engine/js/solution.js)."""
import os, sys, json, html
d = os.path.dirname(os.path.abspath(__file__))
H = open(os.path.join(d, "../src/hell_yolu.html"), encoding="utf-8").read()
JS = """
const SOL_HTML = %s;
function pSolution(P) {
  P.innerHTML = '<iframe id="solf" style="width:100%%;border:0;min-height:900px;border-radius:12px;background:#F5F6F8" title="Həll yolu"></iframe>';
  const f = P.querySelector("#solf"); f.srcdoc = SOL_HTML;
  f.onload = () => { try { const fit = () => (f.style.height = f.contentDocument.documentElement.scrollHeight + 20 + "px"); fit(); setTimeout(fit, 600); } catch (e) {} };
}
""" % json.dumps(H, ensure_ascii=False).replace("</", "<\\/")
def rep(s, a, b):
    assert s.count(a) == 1, a[:60]; return s.replace(a, b)
for p in sys.argv[1:]:
    s = open(p, encoding="utf-8").read()
    if "function pSolution(" in s: continue
    s = rep(s, '  ["optimize", ["s_optsim", "s_optmeth", "s_optprev"]],', '  ["optimize", ["s_optsim", "s_optmeth", "s_optprev"]],\n  ["solution", []],')
    s = rep(s, 'p_optimize: "Optimallaşdırma",', 'p_optimize: "Optimallaşdırma", p_solution: "Həll yolu",')
    s = rep(s, 'p_optimize: "Optimization",', 'p_optimize: "Optimization", p_solution: "Solution",')
    s = rep(s, 'p_optimize: "Оптимизация",', 'p_optimize: "Оптимизация", p_solution: "Решение",')
    s = rep(s, "const ICON = {", "const ICON = {\n  solution: '<rect x=\"3\" y=\"4\" width=\"18\" height=\"12\" rx=\"2\"/><path d=\"M8 20h8M12 16v4\"/><circle cx=\"12\" cy=\"10\" r=\"2.5\"/>',")
    s = rep(s, "optimize: pOptimize,", "optimize: pOptimize, solution: pSolution,")
    s = rep(s, "function pData(P) {", JS + "\nfunction pData(P) {")
    open(p, "w", encoding="utf-8").write(s)
print("ok")
