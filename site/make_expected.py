"""Stored evaluation rows (04 evaluation run) used as the reference for the JavaScript port."""
import json
import numpy as np, pandas as pd
F = "/mnt/user-data/uploads/B_workspace/continuous_ivx/gpr_full_range_0_200/d043_train_experiment/runs/run_20261130_125823_evaluation_d043/row_predictions.csv"
d = pd.read_csv(F, float_precision="round_trip")
cols = ["eval_set", "variant", "case_id", "x_node_index", "x_mm", "I_A", "v_mm_min", "melt_true", "melt_margin_pred_K", "melt_pred", "segment", "link",
        "link_failure", "shape_ok", "final_status", "W_final", "D_final", "A_final", "W_pred_mm", "D_pred_mm", "A_pred_mm2",
        "cp0_z_pred_mm", "cp1_y_pred_mm", "cp2_y_pred_mm", "cp2_z_pred_mm", "cp3_y_pred_mm", "outside_train_box_shape"]
d = d[cols]
def conv(v):
    if isinstance(v, (np.floating, float)):
        return None if np.isnan(v) else float(v)
    if isinstance(v, (np.bool_, bool)):
        return bool(v)
    if isinstance(v, (np.integer,)):
        return int(v)
    return None if (isinstance(v, float) and np.isnan(v)) else v
rows = [{k: conv(v) for k, v in r.items()} for r in d.astype(object).where(d.notna(), None).to_dict("records")]
json.dump({"source": "d043_train_experiment/runs/run_20261130_125823_evaluation_d043/row_predictions.csv", "rows": rows},
          open("/home/claude/web/verification/expected_rows.json", "w"))
print(len(rows), d.groupby(["eval_set", "variant"]).size().to_dict())
x = d.x_mm.to_numpy(); print("x<30:", int((x < 30).sum()), "x>=30:", int((x >= 30).sum()))
