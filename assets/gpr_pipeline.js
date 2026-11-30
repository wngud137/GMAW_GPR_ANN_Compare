/* GPR prediction pipeline for the 02c and d043_start paths (browser and Node).
 * Port of the saved Python pipeline: predict_bundle (StandardScaler + sklearn GPR mean, ConstantKernel x ARD Matern 3/2),
 * predict_cp_segmented ("blend"), predict_cp_linear (02c links), unpack / shape_validity (bezier4) and the final melt rule.
 * Parameters come from window.GPR_DATA (data/models.js), exported from the saved joblib bundles. No values are invented. */
(function (root) {
  "use strict";
  const SQRT3 = Math.sqrt(3);
  const VALIDITY_CHECKS = ["finite", "structural_ok", "y_nonneg", "z_nonneg", "y_monotone", "z_monotone", "no_self_intersection",
    "start_tangent_ok", "end_tangent_ok", "positive_size", "width_depth_consistent"];

  class OutOfDomainError extends Error {}

  function xkey(x, dec) { const f = Math.pow(10, dec); return Math.round(x * f) / f; }

  function prepareModel(m) {
    if (m._prepared) return m;
    const n = m.n_train, T = m.X_train_scaled;
    m._gp = m.gprs.map((g) => {
      const l = g.length_scale, Ts = new Float64Array(n * 3);
      for (let i = 0; i < n; i++) for (let d = 0; d < 3; d++) Ts[i * 3 + d] = T[i][d] / l[d];
      return { c: g.constant, l, Ts, a: Float64Array.from(g.alpha_dual) };
    });
    m._prepared = true;
    return m;
  }

  /* predict_bundle: mean of every output in physical units; raises outside the applicability box (no extrapolation). */
  function predictBundle(m, I, v, x) {
    prepareModel(m);
    const q = [I, v, x], cols = m.query_columns;
    for (let j = 0; j < 3; j++) {
      const [lo, hi] = m.applicability[cols[j]];
      if (!Number.isFinite(q[j]) || q[j] < lo - 1e-9 || q[j] > hi + 1e-9) {
        throw new OutOfDomainError(`${m.model_id}: ${cols[j]} = ${q[j]} outside [${lo}, ${hi}]`);
      }
    }
    let outside = false;
    for (let j = 0; j < 3; j++) { const [lo, hi] = m.train_box[cols[j]]; if (q[j] < lo - 1e-9 || q[j] > hi + 1e-9) outside = true; }
    const xs = q.map((val, j) => (val - m.x_mean[j]) / m.x_scale[j]);
    const out = new Array(m.gprs.length);
    for (let k = 0; k < m._gp.length; k++) {
      const g = m._gp[k], u0 = xs[0] / g.l[0], u1 = xs[1] / g.l[1], u2 = xs[2] / g.l[2];
      let acc = 0;
      for (let i = 0, n = g.a.length; i < n; i++) {
        const d0 = u0 - g.Ts[i * 3], d1 = u1 - g.Ts[i * 3 + 1], d2 = u2 - g.Ts[i * 3 + 2];
        const r = SQRT3 * Math.sqrt(d0 * d0 + d1 * d1 + d2 * d2);
        acc += g.c * (1 + r) * Math.exp(-r) * g.a[i];
      }
      out[k] = acc * m.y_scale[k] + m.y_mean[k];
    }
    return { mean: out, outsideTrainBox: outside };
  }

  /* unpack (bezier4): C0 = (0, cp0_z), C1 = (cp1_y, cp0_z), C2 = (cp2_y, cp2_z), C3 = (cp3_y, 0) */
  function unpack(cp) { return [[0, cp[0]], [cp[1], cp[0]], [cp[2], cp[3]], [cp[4], 0]]; }

  const _basisCache = {};
  function bezierBasis(m) {
    if (_basisCache[m]) return _basisCache[m];
    const B = new Float64Array(m * 4);
    for (let i = 0; i < m; i++) {
      const u = m === 1 ? 0 : i / (m - 1), s = 1 - u;
      B[i * 4] = s * s * s; B[i * 4 + 1] = 3 * s * s * u; B[i * 4 + 2] = 3 * s * u * u; B[i * 4 + 3] = u * u * u;
    }
    return (_basisCache[m] = B);
  }

  function curvePoints(C, m) {
    const B = bezierBasis(m), Q = new Array(m);
    for (let i = 0; i < m; i++) {
      let y = 0, z = 0;
      for (let k = 0; k < 4; k++) { y += B[i * 4 + k] * C[k][0]; z += B[i * 4 + k] * C[k][1]; }
      Q[i] = [y, z];
    }
    return Q;
  }

  function segmentsIntersect(P) {
    const nseg = P.length - 1;
    if (nseg < 3) return false;
    // Exact shortcut: with strictly increasing y (or strictly decreasing z) the bounding-box test of the original
    // algorithm rejects every non-adjacent pair, so the result is "no intersection".
    let incY = true, decZ = true;
    for (let i = 0; i < nseg; i++) { if (!(P[i + 1][0] > P[i][0])) incY = false; if (!(P[i + 1][1] < P[i][1])) decZ = false; }
    if (incY || decZ) return false;
    const orient = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    const closed = Math.abs(P[0][0] - P[nseg][0]) <= 1e-8 + 1e-5 * Math.abs(P[nseg][0]) && Math.abs(P[0][1] - P[nseg][1]) <= 1e-8 + 1e-5 * Math.abs(P[nseg][1]);
    for (let i = 0; i < nseg - 2; i++) {
      const ai = P[i], bi = P[i + 1];
      const lo0 = Math.min(ai[0], bi[0]), hi0 = Math.max(ai[0], bi[0]), lo1 = Math.min(ai[1], bi[1]), hi1 = Math.max(ai[1], bi[1]);
      for (let j = i + 2; j < nseg; j++) {
        if (i === 0 && closed && j === nseg - 1) continue;
        const aj = P[j], bj = P[j + 1];
        if (!(Math.min(aj[0], bj[0]) <= hi0 && Math.max(aj[0], bj[0]) >= lo0 && Math.min(aj[1], bj[1]) <= hi1 && Math.max(aj[1], bj[1]) >= lo1)) continue;
        const d1 = orient(ai, bi, aj), d2 = orient(ai, bi, bj), d3 = orient(aj, bj, ai), d4 = orient(aj, bj, bi);
        if (d1 * d2 < 0 && d3 * d4 < 0) return true;
      }
    }
    return false;
  }

  function areaHalfClosed(Q) {
    const P = Q.concat([[0, 0]]), n = P.length;
    let s1 = 0, s2 = 0;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; s1 += P[i][0] * P[j][1]; s2 += P[i][1] * P[j][0]; }
    return Math.abs(s1 - s2) / 2;
  }

  /* shape_validity + plate check (as in shape_metrics / geom_of) */
  function shapeOf(cp, ev) {
    if (!cp.every(Number.isFinite)) return { shape_ok: false, failed_checks: "non_finite", W: NaN, D: NaN, A: NaN, curve: null };
    const C = unpack(cp), tol = ev.geom_tol_mm, m = ev.n_samples;
    const Q = curvePoints(C, m);
    const r = { finite: true, structural_ok: true };
    let ymin = Infinity, zmin = Infinity, ymax = -Infinity, zmax = -Infinity, ymono = true, zmono = true;
    for (let i = 0; i < m; i++) {
      const [y, z] = Q[i];
      if (y < ymin) ymin = y; if (z < zmin) zmin = z; if (y > ymax) ymax = y; if (z > zmax) zmax = z;
      if (i > 0) { if (y - Q[i - 1][0] < -tol) ymono = false; if (z - Q[i - 1][1] > tol) zmono = false; }
    }
    r.y_nonneg = ymin >= -tol; r.z_nonneg = zmin >= -tol; r.y_monotone = ymono; r.z_monotone = zmono;
    r.no_self_intersection = !segmentsIntersect(Q);
    r.start_tangent_ok = Math.hypot(C[1][0] - C[0][0], C[1][1] - C[0][1]) > ev.tangent_len_tol_mm;
    r.end_tangent_ok = Math.hypot(C[3][0] - C[2][0], C[3][1] - C[2][1]) > ev.tangent_len_tol_mm;
    const Dend = C[0][1], Whend = C[3][0];
    r.positive_size = Dend > tol && Whend > tol;
    r.width_depth_consistent = Math.abs(zmax - Dend) <= 1e-6 && Math.abs(ymax - Whend) <= 1e-6;
    const fails = VALIDITY_CHECKS.filter((k) => !r[k]);
    const within = ymax <= ev.plate_half_width_mm + 1e-9 && zmax <= ev.plate_thickness_mm + 1e-9;
    if (!within) fails.push("outside_plate");
    return { shape_ok: fails.length === 0, failed_checks: fails.join(";"), W: 2 * ymax, D: zmax, A: 2 * areaHalfClosed(Q), curve: Q };
  }

  function smoothstepWeight(x, side, plan) {
    const b = plan[side].boundary_mm, L = plan[side].blend_width_mm;
    const dist = side === "start" ? b - x : x - b;
    const s = Math.min(1, Math.max(0, 1 - dist / L)), w = s * s * (3 - 2 * s);
    return dist > 0 && dist < L ? w : 0;
  }

  function makePipeline(data, name) {
    const P = data.pipelines[name];
    if (!P) throw new Error("unknown pipeline " + name);
    const M = { start: data.models[P.start], v2c: data.models.v2c, end: data.models.end };
    const melt = data.models.melt, plan = data.plan, ev = data.evaluation, links = data.links;
    const dec = data.x_key_decimals;

    function segmentOf(x) { return x < plan.start.boundary_mm ? "start" : x <= plan.end.boundary_mm ? "v2c" : "end"; }
    function linkOf(x) {
      let out = "";
      for (const k of Object.keys(links)) { const L = links[k]; if (x >= L.x_left_mm - 1e-9 && x <= L.x_right_mm + 1e-9) out = k; }
      return out;
    }

    /* predict_cp_segmented(mode = "blend") */
    function cpSegmented(I, v, x) {
      const seg = segmentOf(xkey(x, dec));                 // segment_of uses x rounded to 1e-6 mm; the GPR query uses x as given
      const r = predictBundle(M[seg], I, v, x);
      let cp = r.mean.slice();
      for (const side of ["start", "end"]) {
        const w = smoothstepWeight(x, side, plan);          // as in the saved code: smoothstep on x as given
        if (seg === side && w > 0) {
          const xb = plan[side].boundary_mm;
          const vb = predictBundle(M.v2c, I, v, xb).mean, ob = predictBundle(M[side], I, v, xb).mean;
          cp = cp.map((c, j) => c + w * (vb[j] - ob[j]));
        }
      }
      return { cp, segment: seg, outsideTrainBox: r.outsideTrainBox };
    }

    /* predict_cp_linear (02c): segmented_blend outside the links, linear control-point interpolation inside them */
    function cpLinear(I, v, x) {
      const base = cpSegmented(I, v, x);
      const xk = xkey(x, dec);                              // link_of and t use x rounded to 1e-6 mm
      const lk = linkOf(xk);
      if (!lk) return { cp: base.cp, segment: base.segment, link: "", t: NaN, linkFailure: "", outsideTrainBox: base.outsideTrainBox };
      const L = links[lk];
      const ep = {};
      for (const end of ["left", "right"]) {
        const cp = predictBundle(M[L[end + "_model"]], I, v, L["x_" + end + "_mm"]).mean;
        ep[end] = { cp, geom: shapeOf(cp, ev) };
      }
      const t = Math.min(1, Math.max(0, (xk - L.x_left_mm) / (L.x_right_mm - L.x_left_mm)));
      const ok = ep.left.geom.shape_ok && ep.right.geom.shape_ok;
      const cp = ok ? ep.left.cp.map((c, j) => (1 - t) * c + t * ep.right.cp[j]) : [NaN, NaN, NaN, NaN, NaN];
      return { cp, segment: base.segment, link: lk, t, outsideTrainBox: base.outsideTrainBox,
        linkFailure: ok ? "" : `endpoint_invalid: left[${ep.left.geom.failed_checks}] right[${ep.right.geom.failed_checks}]` };
    }

    /* evaluate_final: melt GPR decision, then the shape; no melt -> W = D = A = 0 */
    function predict(I, v, x) {
      const mm = predictBundle(melt, I, v, x);
      const margin = mm.mean[0];
      const meltPred = margin >= data.melt_rule.margin_K;
      const c = cpLinear(I, v, x);
      const sh = shapeOf(c.cp, ev);
      const status = !meltPred ? "pred_no_melt" : sh.shape_ok ? "pred_melt_shape_ok" : "pred_melt_shape_failed";
      const fin = status === "pred_no_melt" ? 0 : status === "pred_melt_shape_ok" ? null : NaN;
      return {
        pipeline: name, I, v, x, melt_margin_K: margin, melt_pred: meltPred, cp: c.cp, segment: c.segment, link: c.link, link_t: c.t,
        link_failure: c.linkFailure, outside_train_box_shape: c.outsideTrainBox, outside_train_box_melt: mm.outsideTrainBox,
        shape_ok: sh.shape_ok, failed_checks: sh.failed_checks, W_shape: sh.W, D_shape: sh.D, A_shape: sh.A, final_status: status,
        W: fin === null ? sh.W : fin, D: fin === null ? sh.D : fin, A: fin === null ? sh.A : fin, curve: sh.curve,
      };
    }
    return { predict, segmentOf, linkOf };
  }

  const api = { makePipeline, predictBundle, shapeOf, unpack, OutOfDomainError, xkey };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GPRPipeline = api;
})(typeof window !== "undefined" ? window : globalThis);
