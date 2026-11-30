"""Export the saved GPR bundles (02c and d043_start pipelines) and the stored reference sections to static JS data files.
Reads only; run from the project copy. Values are written with full float precision (repr)."""
import json, hashlib
from pathlib import Path
import numpy as np
import pandas as pd

U = Path("/mnt/user-data/uploads/B_workspace/continuous_ivx")
FR = U / "gpr_full_range_0_200"
OUT = Path("/home/claude/web/site/data")
raw = json.load(open("/home/claude/web/models_raw.json"))
plan = json.load(open(FR / "runs/run_20261130_081157_stage02b_segmented/segment_plan.json"))
rule = json.load(open(FR / "runs/run_20261130_085537_stage02c_linear_cp/interpolation_rule.json"))
pipe = json.load(open(FR / "d043_train_experiment/runs/run_20261130_115742_start_d043/pipeline_config.json"))
cfg_v2 = json.load(open(U / "02_surrogate_training_v2/runs/run_20261128_233039_stage2_v2/config_used.json"))
spec = json.load(open(FR / "runs/run_20261130_002629_fullrange01/targets/bezier4__repr_spec.json"))
assert pipe["links"] == rule["links"]
assert raw["start_d043"]["sha256"] == pipe["models"]["start"]["sha256"]
for k, pk in (("melt", "melt"), ("v2c", "v2c"), ("end", "end"), ("start_02c", "start_previous")):
    assert raw[k]["sha256"] == pipe["models"][pk]["sha256"], k
links = {k: v for k, v in rule["links"].items() if not k.startswith("_")}
data = {
    "version": "gpr-web-1",
    "pipelines": {
        "02c": {"label": "02c", "start": "start_02c", "description": "02c linear_cp: melt GPR + 02b start GPR (Train 440 rows) + V2-C + 02b end GPR"},
        "d043_start": {"label": "d043_start", "start": "start_d043",
                       "description": "same path with the start GPR retrained with D043 (Train 451 rows = 440 + D043 11)"},
    },
    "models": raw,
    "plan": {s: {"boundary_mm": plan[s]["boundary_mm"], "blend_width_mm": plan[s]["blend_width_mm"]} for s in ("start", "end")},
    "v2c_x_range_mm": plan["v2c"]["x_range_mm"],
    "links": links,
    "melt_rule": {"threshold_K": 1703.0, "margin_K": 0.0, "text": pipe["melt_rule"]},
    "evaluation": {k: cfg_v2["evaluation"][k] for k in ("n_samples", "geom_tol_mm", "tangent_len_tol_mm", "plate_half_width_mm", "plate_thickness_mm")},
    "repr": {k: spec[k] for k in ("repr_id", "degree", "n_ctrl", "knots", "output_columns", "fixed_coordinates", "dependent_coordinates", "direction")},
    "x_key_decimals": 6,
    "sources": {"02c_interpolation_rule": "runs/run_20261130_085537_stage02c_linear_cp/interpolation_rule.json",
                "segment_plan": "runs/run_20261130_081157_stage02b_segmented/segment_plan.json",
                "pipeline_config": "d043_train_experiment/runs/run_20261130_115742_start_d043/pipeline_config.json"},
}
txt = "window.GPR_DATA = " + json.dumps(data, separators=(",", ":")) + ";\n"
(OUT / "models.js").write_text(txt)

# reference sections (stored 1703 K peak isotherms; half section, right side)
old = pd.read_csv(U / "splits/doe64_seed2026_44_10_10/split.csv") if (U / "splits/doe64_seed2026_44_10_10/split.csv").exists() else None
new = pd.read_csv(FR / "d043_train_experiment/splits/doe64_seed2026_d043_to_train_45_10_9/split.csv")
src = [("train", FR / "runs/run_20261130_002629_fullrange01/train_sections.csv", FR / "runs/run_20261130_002629_fullrange01/targets/train__contours_raw_half.csv",
        "run_20261130_002629_fullrange01 (Train, 36 grid positions)"),
       ("val", FR / "runs/run_20261130_002629_fullrange01/val_sections.csv", FR / "runs/run_20261130_002629_fullrange01/targets/val__contours_raw_half.csv",
        "run_20261130_002629_fullrange01 (Validation, 59 positions)"),
       ("test", FR / "runs/run_20261130_094249_stage03_test/test_sections.csv", FR / "runs/run_20261130_094249_stage03_test/targets/test__contours_raw_half.csv",
        "run_20261130_094249_stage03_test (Test, 59 positions)")]
split_new = dict(zip(new.case_id, new.split))
cases = {}
n_sec = n_cont = 0
for sp, fs, fc, label in src:
    s = pd.read_csv(fs, float_precision="round_trip")
    c = pd.read_csv(fc, float_precision="round_trip")
    c["x_key"] = np.round(c.x_mm, 6)
    cont = {k: g.sort_values("point")[["y_mm", "z_mm"]].to_numpy(float) for k, g in c.groupby(["case_id", "x_key"])}
    for r in s.itertuples():
        cid = r.case_id
        e = cases.setdefault(cid, {"I_A": float(r.I_A), "v_mm_min": float(r.v_mm_min), "split_02c": sp, "split_d043_start": split_new[cid],
                                   "source": label, "sections": []})
        assert e["I_A"] == float(r.I_A) and e["v_mm_min"] == float(r.v_mm_min)
        xk = round(float(r.x_mm), 6)
        melt = bool(r.Tmax_K >= 1703.0)
        sec = {"x": xk, "melt": melt, "W": float(r.W_code_mm), "D": float(r.D_code_mm), "A_ref": (float(r.A_ref_mm2) if melt else 0.0),
               "category": r.category}
        k = (cid, xk)
        if melt and k in cont:
            sec["half"] = [[float(a), float(b)] for a, b in cont[k]]          # full precision (common-area calculation)
            n_cont += 1
        e["sections"].append(sec)
        n_sec += 1
for e in cases.values():
    e["sections"].sort(key=lambda d: d["x"])
assert len(cases) == 64, len(cases)
ref = {"note": "stored 1703 K peak isotherms (right half) from the stage-01 (Train / Validation) and stage-03 (Test) target extraction; "
               "full-precision coordinates as stored", "split_ids": {"02c": "split_589a7c4ce092", "d043_start": "split_82e5bb74122b"},
       "cases": cases}
(OUT / "reference_sections.js").write_text("window.REF_DATA = " + json.dumps(ref, separators=(",", ":")) + ";\n")
print("cases", len(cases), "sections", n_sec, "with contour", n_cont)
for f in OUT.iterdir():
    print(f.name, f.stat().st_size, hashlib.sha256(f.read_bytes()).hexdigest()[:12])
