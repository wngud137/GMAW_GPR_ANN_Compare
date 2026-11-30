import json
a = json.load(open("/home/claude/web/verification/parity_summary.json"))
b = json.load(open("/home/claude/web/verification/random_parity_summary.json"))
m = a["max_abs_diff"]
txt = (f"검증: 이 페이지의 계산을 저장된 4단계 평가 결과 {a['rows']:,}행(Validation 590 · 평가 9조건 531 · D043 59, 두 모델, x < 30 mm와 x ≥ 30 mm 포함)과 대조해 "
       f"제어점 최대 차이 {m['cp']:.1e} mm, 폭·깊이 {max(m['W'], m['D']):.1e} mm, 면적 {m['A']:.1e} mm², 용융 여유 {m['margin']:.1e} K, 판정·상태 불일치 {a['decision_mismatches']}건입니다. "
       f"임의 입력 400점에서도 저장된 Python 예측 코드와 같았습니다(최대 차이 {max(b['by_pipeline']['02c']['A'], b['by_pipeline']['d043_start']['A']):.1e} mm²).")
c = json.load(open("/home/claude/web/verification/ann_summary.json"))
txt += (f" 팀원 ANN: 원본 페이지의 추론 함수를 그대로 옮겼고, 원본 스크립트를 직접 실행한 결과와 {c['original_script_vs_port']['inputs']}개 입력에서 완전히 같았으며, "
        f"ANN_Copy/reference_outputs.json의 {c['reference_outputs']['cases']}개 기준값과 W·D·A가 같았습니다(차이 0). "
        f"공통 면적 계산은 ANN 부채꼴 합과 최대 {c['common_area']['ann_fan_sum_vs_common']['max_abs_diff_mm2']:.1e} mm², GPR 곡선 면적과 {c['common_area']['gpr_curve_area_vs_common']['max_abs_diff_mm2']:.1e} mm², "
        f"열해석 A_ref와 {c['common_area']['heat_analysis_A_ref_vs_common']['max_abs_diff_mm2']:.1e} mm² 차이입니다.")
open("/home/claude/web/site/data/verification.js", "w").write("window.VERIFY_DATA = " + json.dumps({"text": txt, "parity": a["result"], "random": b["result"]}, ensure_ascii=False) + ";\n")
print(txt)
