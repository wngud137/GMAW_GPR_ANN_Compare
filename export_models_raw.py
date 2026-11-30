import json, hashlib, warnings, joblib, numpy as np
from pathlib import Path
warnings.simplefilter("ignore")
U = Path("/mnt/user-data/uploads/B_workspace/continuous_ivx")
FR = U / "gpr_full_range_0_200"
M = {
 "melt": (FR/"runs/run_20261130_011114_stage02", "fullrange__melt_tmax_minus_1703__const_matern32__alpha1e-04"),
 "v2c": (U/"02_surrogate_training_v2/runs/run_20261128_233039_stage2_v2", "continuous__amp_matern32__alpha1e-04"),
 "end": (FR/"runs/run_20261130_081157_stage02b_segmented", "seg_end__shape_bezier4__const_matern32__alpha1e-04"),
 "start_02c": (FR/"runs/run_20261130_081157_stage02b_segmented", "seg_start__shape_bezier4__const_matern32__alpha1e-04"),
 "start_d043": (FR/"d043_train_experiment/runs/run_20261130_115742_start_d043", "seg_start_d043__shape_bezier4__const_matern32__alpha1e-04"),
}
out = {}
for k, (run, mid) in M.items():
    idx = json.load(open(run/"models/model_index.json"))
    p = run/idx[mid]["file"]
    sha = hashlib.sha256(p.read_bytes()).hexdigest()
    assert sha == idx[mid]["sha256"], k
    b = joblib.load(p)
    assert b["format"] == "stage2-gpr-bundle-v1"
    gps = []
    for g in b["gprs"]:
        kp = g.kernel_.get_params()
        names = sorted(kp)
        c = g.kernel_.k1.constant_value; m = g.kernel_.k2
        assert type(g.kernel_).__name__ == "Product" and type(g.kernel_.k1).__name__ == "ConstantKernel" and type(m).__name__ == "Matern" and m.nu == 1.5
        assert g.normalize_y is False
        ym, ys = np.atleast_1d(g._y_train_mean), np.atleast_1d(g._y_train_std)
        assert np.allclose(ym, 0) and np.allclose(ys, 1), (ym, ys)
        gps.append({"constant": float(c), "length_scale": np.atleast_1d(m.length_scale).astype(float).tolist(),
                    "alpha_dual": np.asarray(g.alpha_).ravel().tolist(), "kernel": str(g.kernel_)})
        Xtr = np.asarray(g.X_train_)
    # all outputs share X_train_
    assert all(np.array_equal(np.asarray(g.X_train_), Xtr) for g in b["gprs"])
    out[k] = {"model_id": mid, "sha256": sha, "source_run": run.name, "input_columns": list(b["input_columns"]), "query_columns": list(b["query_columns"]),
              "output_columns": list(b["output_columns"]), "x_mean": b["x_scaler"].mean_.tolist(), "x_scale": b["x_scaler"].scale_.tolist(),
              "y_mean": b["y_scaler"].mean_.tolist(), "y_scale": b["y_scaler"].scale_.tolist(), "X_train_scaled": Xtr.tolist(),
              "applicability": {c: [float(v) for v in b["applicability"][c]] for c in b["query_columns"]},
              "train_box": {c: [float(v) for v in b["train_box"][c]] for c in b["query_columns"]}, "gprs": gps,
              "n_train": int(len(Xtr)), "threshold_K": b.get("threshold_K"), "melt_decision_margin_K": b.get("melt_decision_margin_K")}
    print(k, mid, len(Xtr), b["applicability"], [g["kernel"] for g in gps][:1])
json.dump(out, open("models_raw.json", "w"))
