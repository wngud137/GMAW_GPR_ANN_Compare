// ANN checks: (1) copied functions = original source text, (2) port vs ANN_Copy/reference_outputs.json (15 cases),
// (3) port vs the original page script run directly (random + edge inputs), (4) common-area formula vs each original area.
const fs = require("fs"), path = require("path"), vm = require("vm");
const root = path.resolve(__dirname, "..");
const ANN_DIR = process.argv[2] || "/mnt/user-data/uploads/ANN_Copy";
const html = fs.readFileSync(path.join(ANN_DIR, "index.html"), "utf8");
const js = html.slice(html.indexOf("<script>") + 8, html.indexOf("</script>"));
const modelEnd = js.indexOf("\n", js.indexOf("const model="));
const origFuncs = js.slice(modelEnd + 1, js.indexOf("function paintBezier"));
const port = fs.readFileSync(path.join(root, "site/assets/ann_pipeline.js"), "utf8");
const portBlock = port.slice(port.indexOf("// ---- original code (ANN_Copy/index.html) ----") , port.indexOf("// ---- end of original code ----")).split("\n").slice(1).join("\n");
const norm = (s) => s.split(/\r?\n/).map((l) => l.trim()).filter((l) => l).join("\n");
const out = { source_identity: norm(origFuncs) === norm(portBlock) ? "PASS" : "FAIL" };

const ctx = { window: {}, atob };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, "site/data/ann_model.js"), "utf8"), ctx);
const ANN = require(path.join(root, "site/assets/ann_pipeline.js")).create(ctx.window.ANN_MODEL, atob);
const { areaCommon } = require(path.join(root, "site/assets/area_common.js"));

// (2) stored reference outputs (verification only)
const ref = JSON.parse(fs.readFileSync(path.join(ANN_DIR, "reference_outputs.json"), "utf8"));
let r2 = { cases: ref.cases.length, W: 0, D: 0, A: 0, controls: 0 };
const refRows = [];
for (const c of ref.cases) {
  const p = ANN.infer(c.I, c.v, c.x), C = p.W > 0 ? ANN.controlPoints(p.points) : null;
  const dW = Math.abs(p.W - c.W), dD = Math.abs(p.D - c.D), dA = Math.abs(p.A - c.A);
  let dC = 0;
  if (c.controls && C) for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) dC = Math.max(dC, Math.abs(C[i][j] - c.controls[i][j]));
  r2.W = Math.max(r2.W, dW); r2.D = Math.max(r2.D, dD); r2.A = Math.max(r2.A, dA); r2.controls = Math.max(r2.controls, dC);
  refRows.push([c.I, c.v, c.x, c.W, p.W, dW, c.D, p.D, dD, c.A, p.A, dA, dC].join(","));
}
r2.result = r2.W === 0 && r2.D === 0 && r2.A === 0 && r2.controls === 0 ? "PASS (identical)" : (Math.max(r2.W, r2.D, r2.A, r2.controls) <= 1e-12 ? "PASS" : "FAIL");
out.reference_outputs = r2;

// (3) original page script run as is (functions up to paintBezier), random and edge inputs
const octx = { atob };
vm.createContext(octx);
vm.runInContext(js.slice(0, js.indexOf("function paintBezier")) + "\nthis.__infer = infer; this.__cp = controlPoints;", octx);
let seed = 20261130; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const inputs = [];
for (const I of [150, 250]) for (const v of [75, 125]) for (const x of [0, 8, 10, 130, 170, 200]) inputs.push([I, v, x]);
for (let k = 0; k < 600; k++) inputs.push([150 + 100 * rnd(), 75 + 50 * rnd(), k < 300 ? 35 * rnd() : 200 * rnd()]);
let r3 = { inputs: inputs.length, max_abs_diff: 0, no_melt: 0 };
for (const [I, v, x] of inputs) {
  const a = octx.__infer(I, v, x), b = ANN.infer(I, v, x);
  let d = Math.max(Math.abs(a.W - b.W), Math.abs(a.D - b.D), Math.abs(a.A - b.A));
  for (let k = 0; k < a.points.length; k++) d = Math.max(d, Math.abs(a.points[k][0] - b.points[k][0]), Math.abs(a.points[k][1] - b.points[k][1]));
  if (a.W > 0) { const ca = octx.__cp(a.points), cb = ANN.controlPoints(b.points); for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) d = Math.max(d, Math.abs(ca[i][j] - cb[i][j])); }
  else r3.no_melt++;
  r3.max_abs_diff = Math.max(r3.max_abs_diff, d);
}
r3.result = r3.max_abs_diff === 0 ? "PASS (identical)" : "FAIL";
out.original_script_vs_port = r3;

// (4) common area vs each model's original area
let annA = 0, annRel = 0;
for (const [I, v, x] of inputs) { const p = ANN.infer(I, v, x); const d = Math.abs(areaCommon(p.W > 0 ? p.points : []) - p.A); annA = Math.max(annA, d); if (p.A > 0) annRel = Math.max(annRel, d / p.A); }
const rctx = { window: {} }; vm.createContext(rctx);
vm.runInContext(fs.readFileSync(path.join(root, "site/data/reference_sections.js"), "utf8"), rctx);
let refA = 0, nref = 0;
for (const c of Object.values(rctx.window.REF_DATA.cases)) for (const s of c.sections) if (s.half) { refA = Math.max(refA, Math.abs(areaCommon(s.half) - s.A_ref)); nref++; }
const gctx = { window: {} }; vm.createContext(gctx);
vm.runInContext(fs.readFileSync(path.join(root, "site/data/models.js"), "utf8"), gctx);
const G = require(path.join(root, "site/assets/gpr_pipeline.js"));
let gprA = 0, ngpr = 0;
for (const name of ["02c", "d043_start"]) { const P = G.makePipeline(gctx.window.GPR_DATA, name); for (const [I, v, x] of inputs) { const p = P.predict(I, v, x); if (p.curve) { gprA = Math.max(gprA, Math.abs(areaCommon(p.curve) - p.A_shape)); ngpr++; } } }
out.common_area = { formula: "2 x shoelace area of the right-half boundary polygon closed through (0, 0)",
  ann_fan_sum_vs_common: { inputs: inputs.length, max_abs_diff_mm2: annA, max_rel_diff: annRel },
  gpr_curve_area_vs_common: { curves: ngpr, max_abs_diff_mm2: gprA },
  heat_analysis_A_ref_vs_common: { sections: nref, max_abs_diff_mm2: refA } };
fs.writeFileSync(path.join(root, "verification/ann_summary.json"), JSON.stringify(out, null, 2));
fs.writeFileSync(path.join(root, "verification/ann_reference_outputs_check.csv"),
  "I,v,x,W_ref,W_port,abs_diff_W,D_ref,D_port,abs_diff_D,A_ref,A_port,abs_diff_A,max_abs_diff_controls\n" + refRows.join("\n") + "\n");
console.log(JSON.stringify(out, null, 1));
