#!/usr/bin/env bash
# Dashboardu (../index.html) mənbələrdən yenidən yığır. Python 3 lazımdır.
# Zəncir: 30 noyabr bazası → yeni mühərrik → dayanıqlı oxuyucu → Təmizləmə → axın xəritəsi → sürüşdürmə
#         → yaddaşda saxlama → vizual cilalama → elektrik detalları → addım izahları → iki sətirli adlar → özünü yoxlama
set -euo pipefail
export SC_SRC=../../engine/js/selfcheck.js
cd "$(dirname "$0")"
python3 patch_dashboard.py base_2026-11-30.html ../../engine/js/engine_core.js /tmp/vatora_build.html
for p in patch_robust patch_clean patch_flow patch_slider patch_persist patch_polish patch_electric patch_flowintro patch_labels patch_selfcheck patch_diag patch_rules patch_wastecal patch_allday patch_bank patch_reliab patch_chat patch_opt patch_sol patch_nozones patch_ru; do
  python3 "$p.py" /tmp/vatora_build.html
done
cp /tmp/vatora_build.html ../index.html
echo "Hazır: dashboard/index.html"
