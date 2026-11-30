"""Arbitrary-input check: saved Python pipeline (functions copied from the 02b/02c/04 notebooks, sklearn bundles)
vs the JavaScript port, on random (I, v, x) inside the applicability box. Writes verification/random_inputs.json for node."""
import ast, json, sys, warnings, joblib
import numpy as np, pandas as pd
warnings.simplefilter("ignore")
src = open("/home/claude/nb12/all_code.py").read()
tree = ast.parse(src); L = src.splitlines()
want = {"stable_hash", "sha256_file", "read_json", "NotebookStopError", "CompatibilityError", "DataLeakError", "OutOfDomainError", "InputMismatchError",
        "ReprSpec", "open_uniform_knots", "bspline_basis_matrix", "curve_from_basis", "_basis_cached", "curve_points", "check_structural",
        "_segments_intersect", "area_half_closed", "VALIDITY_CHECKS", "GEOMETRY_VERSION", "unpack", "mirror_half", "shape_validity", "xkey",
        "spec_from_repr_json", "BUNDLE_FORMAT", "check_query", "predict_bundle", "segment_of", "smoothstep_weight", "predict_cp_segmented", "geom_of",
        "link_of", "endpoint_predictions", "predict_cp_linear", "use_start"}
G = {}
exec("import numpy as np, pandas as pd, json, hashlib, warnings, itertools\nfrom functools import lru_cache\nfrom dataclasses import dataclass\n"
     "from typing import Any, Dict, List, Optional, Sequence, Tuple\nfrom scipy.interpolate import BSpline\nfrom pathlib import Path", G)
seen = set()
for n in tree.body:
    nm = getattr(n, "name", None) or (n.targets[0].id if isinstance(n, ast.Assign) and isinstance(n.targets[0], ast.Name) else None)
    if nm in want and nm not in seen:
        seen.add(nm)
        st = min([n.lineno] + [d.lineno for d in getattr(n, "decorator_list", [])])
        exec("\n".join(L[st - 1:n.end_lineno]), G)
assert want <= seen, want - seen
U = "/mnt/user-data/uploads/B_workspace/continuous_ivx"
FR = U + "/gpr_full_range_0_200"
ld = lambda p: joblib.load(p)
B = {"melt": ld(FR + "/runs/run_20261130_011114_stage02/models/fullrange__melt_tmax_minus_1703__const_matern32__alpha1e-04.joblib"),
     "v2c": ld(U + "/02_surrogate_training_v2/runs/run_20261128_233039_stage2_v2/models/continuous__amp_matern32__alpha1e-04.joblib"),
     "end": ld(FR + "/runs/run_20261130_081157_stage02b_segmented/models/seg_end__shape_bezier4__const_matern32__alpha1e-04.joblib"),
     "start_02c": ld(FR + "/runs/run_20261130_081157_stage02b_segmented/models/seg_start__shape_bezier4__const_matern32__alpha1e-04.joblib"),
     "start_d043": ld(FR + "/d043_train_experiment/runs/run_20261130_115742_start_d043/models/seg_start_d043__shape_bezier4__const_matern32__alpha1e-04.joblib")}
spec = json.load(open(FR + "/runs/run_20261130_002629_fullrange01/targets/bezier4__repr_spec.json"))
G["SPEC"] = G["spec_from_repr_json"](spec)
G.update(PLAN=json.load(open(FR + "/runs/run_20261130_081157_stage02b_segmented/segment_plan.json")),
         ST={"links": json.load(open(FR + "/runs/run_20261130_085537_stage02c_linear_cp/interpolation_rule.json"))["links"]},
         EVAL=json.load(open(U + "/02_surrogate_training_v2/runs/run_20261128_233039_stage2_v2/config_used.json"))["evaluation"],
         REPR_ID=spec["repr_id"], OUT_COLS=["cp0_z", "cp1_y", "cp2_y", "cp2_z", "cp3_y"], QC=["I_A", "v_mm_min", "x_mm"],
         B_V2C=B["v2c"], B_END=B["end"])
G["LINK_NAMES"] = [k for k in G["ST"]["links"] if not k.startswith("_")]
rng = np.random.default_rng(20261130)
n = 400
X = pd.DataFrame({"I_A": rng.uniform(150, 250, n), "v_mm_min": rng.uniform(75, 125, n),
                  "x_mm": np.r_[rng.uniform(0, 35, n // 2), rng.uniform(0, 200, n - n // 2)]})
X.loc[:9, "x_mm"] = [0.0, 8.0, 9.3, 20.0, 25.0, 30.0, 160.0, 164.0, 168.5, 200.0]
mm = G["predict_bundle"](B["melt"], X[G["QC"]])[0][:, 0]
out = {"inputs": X.to_dict("list"), "melt_margin": mm.tolist(), "pipelines": {}}
for name, sb in (("02c", "start_02c"), ("d043_start", "start_d043")):
    G["use_start"](B[sb])
    lin = G["predict_cp_linear"](X, 2001)
    geo = G["geom_of"](lin["cp"], 2001)
    out["pipelines"][name] = {"cp": np.where(np.isnan(lin["cp"]), None, lin["cp"]).tolist(), "shape_ok": geo.shape_ok.tolist(),
                              "W": geo.W_mm.where(geo.W_mm.notna(), None).tolist(), "D": geo.D_mm.where(geo.D_mm.notna(), None).tolist(),
                              "A": geo.A_mm2.where(geo.A_mm2.notna(), None).tolist(), "link_failure": list(lin["link_failure"])}
json.dump(out, open("/home/claude/web/verification/random_inputs_python.json", "w"))
print("python done", n, "rows; link failures:", {k: sum(1 for f in v["link_failure"] if f) for k, v in out["pipelines"].items()},
      "invalid shapes:", {k: sum(1 for f in v["shape_ok"] if not f) for k, v in out["pipelines"].items()})
