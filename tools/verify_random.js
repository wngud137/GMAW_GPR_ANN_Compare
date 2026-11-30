// Arbitrary-input parity: JavaScript port vs the saved Python pipeline on 400 random (I, v, x) inside the applicability box.
const fs = require("fs"), path = require("path"), vm = require("vm");
const root = path.resolve(__dirname, "..");
const ctx = { window: {} }; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, "site/data/models.js"), "utf8"), ctx);
const G = require(path.join(root, "site/assets/gpr_pipeline.js"));
const R = JSON.parse(fs.readFileSync(path.join(root, "verification/random_inputs_python.json"), "utf8"));
const n = R.inputs.I_A.length, res = {};
const d = (a, b) => (a === null && Number.isNaN(b)) || (a === null && b === null) ? 0 : (a === null || Number.isNaN(b)) ? Infinity : Math.abs(a - b);
let marg = 0;
for (const name of ["02c", "d043_start"]) {
  const p = G.makePipeline(ctx.window.GPR_DATA, name), py = R.pipelines[name];
  const r = { rows: n, cp: 0, W: 0, D: 0, A: 0, shape_ok_mismatch: 0, link_failure_mismatch: 0 };
  for (let i = 0; i < n; i++) {
    const o = p.predict(R.inputs.I_A[i], R.inputs.v_mm_min[i], R.inputs.x_mm[i]);
    marg = Math.max(marg, Math.abs(o.melt_margin_K - R.melt_margin[i]));
    for (let j = 0; j < 5; j++) r.cp = Math.max(r.cp, d(py.cp[i][j], o.cp[j]));
    r.W = Math.max(r.W, d(py.W[i], o.W_shape)); r.D = Math.max(r.D, d(py.D[i], o.D_shape)); r.A = Math.max(r.A, d(py.A[i], o.A_shape));
    if (py.shape_ok[i] !== o.shape_ok) r.shape_ok_mismatch++;
    if (!!py.link_failure[i] !== !!o.link_failure) r.link_failure_mismatch++;
  }
  res[name] = r;
}
const pass = Object.values(res).every((r) => r.cp <= 1e-9 && r.W <= 1e-9 && r.D <= 1e-9 && r.A <= 1e-9 && !r.shape_ok_mismatch && !r.link_failure_mismatch) && marg <= 1e-8;
const out = { reference: "saved Python pipeline functions (02b / 02c / 04 notebooks) with the saved joblib bundles, 400 random inputs", result: pass ? "PASS" : "FAIL",
  melt_margin_max_abs_diff_K: marg, by_pipeline: res };
fs.writeFileSync(path.join(root, "verification/random_parity_summary.json"), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 1));
