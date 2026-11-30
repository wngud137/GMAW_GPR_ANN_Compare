/* Common area calculation applied to every boundary (ANN, GPR, heat analysis):
 *   A = 2 x (area of the polygon formed by the right-half boundary points, closed through the origin (y = 0, z = 0)),
 * i.e. the region bounded by the boundary, the centreline y = 0 and the top surface z = 0, mirrored to the full section.
 * Shoelace sum s1 - s2 over the closed polygon, the same formula as area_half_closed() in the Python evaluation code.
 * Input: the boundary points as computed (no thinning for display). Returns 0 for an empty boundary. */
(function (root) {
  "use strict";
  function areaCommon(half) {
    if (!half || half.length < 2) return 0;
    const P = half.concat([[0, 0]]), n = P.length;
    let s1 = 0, s2 = 0;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; s1 += P[i][0] * P[j][1]; s2 += P[i][1] * P[j][0]; }
    return 2 * (Math.abs(s1 - s2) / 2);
  }
  const api = { areaCommon };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.AreaCommon = api;
})(typeof window !== "undefined" ? window : globalThis);
