// Parity check: JavaScript pipeline (site/assets/gpr_pipeline.js + site/data/models.js) vs the stored 04 evaluation rows.
const fs = require("fs"), path = require("path"), vm = require("vm");
const root = path.resolve(__dirname, "..");
const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, "site/data/models.js"), "utf8"), ctx);
const data = ctx.window.GPR_DATA;
const G = require(path.join(root, "site/assets/gpr_pipeline.js"));
const exp = JSON.parse(fs.readFileSync(path.join(root, "verification/expected_rows.json"), "utf8"));
const pipes = { "02c": G.makePipeline(data, "02c"), d043_start: G.makePipeline(data, "d043_start") };
const CP = ["cp0_z_pred_mm", "cp1_y_pred_mm", "cp2_y_pred_mm", "cp2_z_pred_mm", "cp3_y_pred_mm"];
const diff = (a, b) => (a === null || a === undefined || Number.isNaN(a)) && (b === null || b === undefined || Number.isNaN(b)) ? 0
  : (a === null || b === null || Number.isNaN(a) || Number.isNaN(b)) ? Infinity : Math.abs(a - b);
const rep = [], groups = {};
const t0 = Date.now();
for (const r of exp.rows) {
  const p = pipes[r.variant].predict(r.I_A, r.v_mm_min, r.x_mm);
  const d = {
    cp: Math.max(...CP.map((c, j) => diff(p.cp[j], r[c]))),
    margin: diff(p.melt_margin_K, r.melt_margin_pred_K),
    W: diff(p.W, r.W_final), D: diff(p.D, r.D_final), A: diff(p.A, r.A_final),
    Wshape: diff(p.W_shape, r.W_pred_mm), Ashape: diff(p.A_shape, r.A_pred_mm2),
  };
  const same = { melt: p.melt_pred === r.melt_pred, status: p.final_status === r.final_status, segment: p.segment === r.segment,
    link: (p.link || null) === (r.link || null), shape_ok: p.shape_ok === r.shape_ok, box: p.outside_train_box_shape === r.outside_train_box_shape };
  const band = r.x_mm < 30 ? "x<30" : "x>=30";
  const key = `${r.eval_set}|${r.variant}|${band}`;
  const g = groups[key] || (groups[key] = { rows: 0, cp: 0, margin: 0, W: 0, D: 0, A: 0, Wshape: 0, Ashape: 0, decision_mismatch: 0 });
  g.rows++;
  for (const k of ["cp", "margin", "W", "D", "A", "Wshape", "Ashape"]) g[k] = Math.max(g[k], d[k]);
  if (!Object.values(same).every(Boolean)) g.decision_mismatch++;
  rep.push([r.eval_set, r.variant, r.case_id, r.x_node_index, r.x_mm, band, d.cp, d.margin, d.W, d.D, d.A, Object.entries(same).filter(([, v]) => !v).map(([k]) => k).join(";")]);
}
const tol = { cp: 1e-9, margin: 1e-8, W: 1e-9, D: 1e-9, A: 1e-9, Wshape: 1e-9, Ashape: 1e-9 };
const all = Object.values(groups).reduce((a, g) => { for (const k in tol) a[k] = Math.max(a[k] || 0, g[k]); a.mm = (a.mm || 0) + g.decision_mismatch; return a; }, {});
const pass = Object.keys(tol).every((k) => all[k] <= tol[k]) && all.mm === 0;
const summary = { reference: exp.source, rows: exp.rows.length, seconds: (Date.now() - t0) / 1000, tolerances: tol, max_abs_diff: all,
  decision_mismatches: all.mm, result: pass ? "PASS" : "FAIL", by_group: groups, node: process.version };
fs.writeFileSync(path.join(root, "verification/parity_summary.json"), JSON.stringify(summary, null, 2));
fs.writeFileSync(path.join(root, "verification/parity_report.csv"),
  "eval_set,variant,case_id,x_node_index,x_mm,band,max_abs_diff_cp_mm,abs_diff_melt_margin_K,abs_diff_W_mm,abs_diff_D_mm,abs_diff_A_mm2,mismatched_fields\n" +
  rep.map((r) => r.join(",")).join("\n") + "\n");
console.log(JSON.stringify({ result: summary.result, rows: summary.rows, seconds: summary.seconds, max_abs_diff: all }, null, 1));
for (const [k, g] of Object.entries(groups)) console.log(k, g.rows, "cp", g.cp.toExponential(2), "W", g.W.toExponential(2), "A", g.A.toExponential(2), "margin", g.margin.toExponential(2), "mismatch", g.decision_mismatch);
