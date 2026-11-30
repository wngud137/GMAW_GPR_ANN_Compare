/* UI for the GPR 02c / d043_start comparison page and the ANN comparison view.
 * Every prediction is computed in the browser (GPRPipeline, ANNPipeline) from the inputs shown on screen; nothing is looked up. */
(function () {
  "use strict";
  const DATA = window.GPR_DATA, REF = window.REF_DATA, VER = window.VERIFY_DATA;
  const PIPE = { "02c": GPRPipeline.makePipeline(DATA, "02c"), d043_start: GPRPipeline.makePipeline(DATA, "d043_start") };
  const ANN = ANNPipeline.create(window.ANN_MODEL);
  const areaCommon = AreaCommon.areaCommon;
  const GPRS = ["02c", "d043_start"];
  const STYLE = {
    "02c": { color: "#1f5fbf", dash: "", width: 2.4, fill: "rgba(31,95,191,0.12)", label: "GPR 02c" },
    d043_start: { color: "#d9480f", dash: "9 6", width: 2.4, fill: "rgba(217,72,15,0.12)", label: "GPR d043_start" },
    ann: { color: "#2b8a3e", dash: "14 4 3 4", width: 2.6, fill: "rgba(43,138,62,0.12)", label: "ANN (1703 K 경계)" },
    annBez: { color: "#8d5a00", dash: "4 3", width: 1.4, label: "ANN 베지에 근사 (시각화용)" },
    ref: { color: "#222", dash: "1 4", width: 2.6, label: "열해석 기준 단면" },
  };
  const RANGE = { I: [150, 250], v: [75, 125], x: [0, 200] };
  const NAMES = { I: "전류 I", v: "용접 속도 v", x: "단면 위치 x" };
  const UNITS = { I: "A", v: "mm/min", x: "mm" };
  const DEFAULT = { case_id: "D043", x: 8.0 };       // start-segment difference confirmed in the 04 evaluation
  const state = { view: null, annSel: null, I: null, v: null, x: null, axes: null, lock: false, valid: false, annBezier: false,
    gprCtrl: { "02c": false, d043_start: false, compare: false } };          // each view starts with the control points off
  const CTRL = { "02c": { color: "#1f5fbf", dy: -7 }, d043_start: { color: "#d9480f", dy: 15 }, shared: { color: "#5a4a78", dy: -7 } };
  const $ = (s) => document.querySelector(s);
  const fields = {};

  /* ---------- inputs: the values shown on screen are the only source of a prediction ---------- */
  document.querySelectorAll(".field[data-key]").forEach((f) => {
    const key = f.dataset.key, num = f.querySelector("input[type=number]"), bar = f.querySelector("input[type=range]");
    num.step = "any";
    fields[key] = { box: f, num, bar, msg: f.querySelector(".fieldmsg") };
    num.addEventListener("input", () => { const r = readField(key); if (r.ok) bar.value = r.value; render(); });
    bar.addEventListener("input", () => { num.value = bar.value; render(); });
  });
  function setField(key, value) { fields[key].num.value = String(value); fields[key].bar.value = String(value); }

  /* empty, not a number or outside [lo, hi] (both ends included) -> invalid */
  function readField(key) {
    const { num } = fields[key], [lo, hi] = RANGE[key], raw = num.value;
    if (num.validity && num.validity.badInput) return { ok: false, why: "숫자로 해석할 수 없는 값입니다" };
    if (raw.trim() === "") return { ok: false, why: "빈칸입니다" };
    const v = Number(raw);
    if (!Number.isFinite(v)) return { ok: false, why: "숫자로 해석할 수 없는 값입니다" };
    if (v < lo || v > hi) return { ok: false, why: `범위 밖입니다 (${lo}~${hi} ${UNITS[key]})` };
    return { ok: true, value: v };
  }
  function readInputs() {
    const r = {};
    let ok = true;
    for (const k of ["I", "v", "x"]) {
      r[k] = readField(k);
      fields[k].box.classList.toggle("invalid", !r[k].ok);
      fields[k].msg.textContent = r[k].ok ? "" : `${NAMES[k]}: ${r[k].why}`;
      ok = ok && r[k].ok;
    }
    return { ok, r };
  }

  const doe = $("#doe");
  Object.keys(REF.cases).sort().forEach((cid) => {
    const c = REF.cases[cid], o = document.createElement("option");
    o.value = cid;
    o.textContent = `${cid} · ${c.I_A} A · ${c.v_mm_min} mm/min · 02c ${splitKo(c.split_02c)} / d043_start ${splitKo(c.split_d043_start)}`;
    doe.append(o);
  });
  doe.addEventListener("change", () => {                 // DOE condition: I and v only; x stays as shown
    const c = REF.cases[doe.value];
    if (c) { setField("I", c.I_A); setField("v", c.v_mm_min); }
    render();
  });
  $("#lockAxes").addEventListener("change", (e) => { state.lock = e.target.checked; render(); });
  $("#annBezier").addEventListener("change", (e) => { state.annBezier = e.target.checked; render(); });
  $("#gprCtrl").addEventListener("change", (e) => { if (state.view in state.gprCtrl) state.gprCtrl[state.view] = e.target.checked; render(); });
  document.querySelectorAll("input[name=annGpr]").forEach((r) => r.addEventListener("change", () => { state.annSel = r.value; render(); }));

  document.querySelectorAll(".views button").forEach((b) => b.addEventListener("click", () => {
    state.view = b.dataset.view;
    if (state.view === "ann" && !state.annSel) state.annSel = "02c";        // first opening of ANN 비교
    document.querySelectorAll(".views button").forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
    document.querySelectorAll("input[name=annGpr]").forEach((r) => { r.checked = r.value === state.annSel; });
    $("#workspace").hidden = false;
    render();
  }));

  function splitKo(s) { return s === "train" ? "Train" : s === "val" ? "Validation" : s === "test" ? "Test" : s; }
  const fmt = (v, d = 3) => (v === null || v === undefined || Number.isNaN(v)) ? "—" : v.toFixed(d);

  /* ---------- reference sections ---------- */
  function matchCase(I, v) {
    for (const [cid, c] of Object.entries(REF.cases)) if (Math.abs(c.I_A - I) < 1e-9 && Math.abs(c.v_mm_min - v) < 1e-9) return [cid, c];
    return [null, null];
  }
  function refSection(c, x) { return c ? c.sections.find((s) => Math.abs(s.x - x) < 1e-6) || null : null; }

  /* ---------- predictions (all models, from the validated on-screen values) ---------- */
  function predictAll(I, v, x) {
    const out = {};
    for (const m of GPRS) {
      try {
        const p = PIPE[m].predict(I, v, x);
        p.A_common = p.final_status === "pred_no_melt" ? 0 : p.final_status === "pred_melt_shape_ok" ? areaCommon(p.curve) : NaN;
        out[m] = p;
      } catch (e) { out[m] = { error: e.message }; }
    }
    const a = ANN.infer(I, v, x);
    out.ann = { W: a.W, D: a.D, A_orig: a.A, points: a.points, melt: a.W > 0, A_common: a.W > 0 ? areaCommon(a.points) : 0 };
    return out;
  }
  function sameOutputs(a, b) {
    if (a.error || b.error) return false;
    if (a.melt_pred !== b.melt_pred || a.melt_margin_K !== b.melt_margin_K) return false;
    if (!a.melt_pred) return true;
    return a.cp.every((v, j) => v === b.cp[j] || (Number.isNaN(v) && Number.isNaN(b.cp[j])));
  }
  function segText(p) {
    if (p.link === "start") return `연결 구간: 시작부 GPR(x = 20) ↔ V2-C(x = 30) 선형보간, t = ${p.link_t.toFixed(3)}`;
    if (p.link === "end") return `연결 구간: V2-C(x = 160) ↔ 종료부 GPR(x = 168.5) 선형보간, t = ${p.link_t.toFixed(3)}`;
    return p.segment === "start" ? "시작부 GPR" : p.segment === "v2c" ? "V2-C (중앙부 GPR)" : "종료부 GPR";
  }
  function shownModels() {
    if (state.view === "compare") return GPRS.slice();
    if (state.view === "ann") return ["ann"].concat(state.annSel === "both" ? GPRS : [state.annSel]);
    return [state.view];
  }

  /* ---------- plot ---------- */
  const W = 760, H = 400, M = { l: 56, r: 18, t: 34, b: 40 };
  const PW = W - M.l - M.r, PH = H - M.t - M.b;
  function niceCeil(v) { const steps = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40]; return steps.find((s) => s >= v) || Math.ceil(v); }
  function tickStep(r) { return r <= 2 ? 0.5 : r <= 5 ? 1 : r <= 12 ? 2 : r <= 25 ? 5 : 10; }
  /* axes depend on the inputs only (all models and the reference), so switching views or the GPR choice keeps them */
  function axesFor(preds, ref) {
    let hw = 0, d = 0;
    for (const m of GPRS) { const p = preds[m]; if (p && !p.error && p.melt_pred && p.curve) { hw = Math.max(hw, p.W_shape / 2); d = Math.max(d, p.D_shape); } }
    if (preds.ann.melt) for (const [y, z] of preds.ann.points) { hw = Math.max(hw, y); d = Math.max(d, z); }
    if (ref && ref.half) for (const [y, z] of ref.half) { hw = Math.max(hw, y); d = Math.max(d, z); }
    const Y = niceCeil(Math.max(2, hw * 1.15)), Z = niceCeil(Math.max(1.5, d * 1.2));
    const k = Math.min(PW / (2 * Y), PH / Z);                       // same mm-per-pixel on both axes
    return { k, Y: PW / (2 * k), Z: PH / k };
  }
  /* control points to draw: GPRPipeline.unpack() of the final cp (after link interpolation); none for no melt, failed shape or errors */
  function ctrlSets(preds, show) {
    if (!(state.view in state.gprCtrl) || !state.gprCtrl[state.view]) return [];
    const ok = show.filter((m) => GPRS.includes(m) && preds[m] && !preds[m].error && preds[m].final_status === "pred_melt_shape_ok");
    if (ok.length === 2 && ctrlSame(preds)) return [["shared", GPRPipeline.unpack(preds["02c"].cp)]];
    return ok.map((m) => [m, GPRPipeline.unpack(preds[m].cp)]);
  }
  function ctrlSame(preds) {
    const a = preds["02c"], b = preds.d043_start;
    return !a.error && !b.error && a.final_status === "pred_melt_shape_ok" && b.final_status === "pred_melt_shape_ok" && a.cp.every((v, j) => v === b.cp[j]);
  }
  function full(half) { return half.slice().reverse().map(([y, z]) => [-y, z]).concat(half.slice(1)); }
  function thin(Q, n) { if (Q.length <= n) return Q; const s = Math.ceil(Q.length / n), o = []; for (let i = 0; i < Q.length; i += s) o.push(Q[i]); o.push(Q[Q.length - 1]); return o; }

  function drawPlot(preds, show, ref) {
    const ax = state.axes, px = (y) => M.l + PW / 2 + y * ax.k, pz = (z) => M.t + z * ax.k;
    const svg = [];
    const ts = tickStep(Math.max(ax.Y, ax.Z));
    for (let y = -Math.floor(ax.Y / ts) * ts; y <= ax.Y + 1e-9; y += ts) {
      svg.push(`<line x1="${px(y)}" y1="${M.t}" x2="${px(y)}" y2="${M.t + PH}" stroke="#e3ebe8"/>`);
      svg.push(`<text x="${px(y)}" y="${M.t + PH + 16}" font-size="12" text-anchor="middle" fill="#41595f">${+y.toFixed(2)}</text>`);
    }
    for (let z = 0; z <= ax.Z + 1e-9; z += ts) {
      svg.push(`<line x1="${M.l}" y1="${pz(z)}" x2="${M.l + PW}" y2="${pz(z)}" stroke="#e3ebe8"/>`);
      svg.push(`<text x="${M.l - 8}" y="${pz(z) + 4}" font-size="12" text-anchor="end" fill="#41595f">${+z.toFixed(2)}</text>`);
    }
    svg.push(`<line x1="${M.l}" y1="${pz(0)}" x2="${M.l + PW}" y2="${pz(0)}" stroke="#5b6f75" stroke-width="2"/>`);
    svg.push(`<text x="${M.l + PW}" y="${M.t + PH + 34}" font-size="12" text-anchor="end" fill="#41595f">y · 좌우 거리 (mm)</text>`);
    svg.push(`<text x="${M.l - 44}" y="${M.t - 12}" font-size="12" fill="#41595f">z · 깊이 (mm)</text>`);
    const poly = (pts) => thin(pts, 500).map(([y, z]) => `${px(y).toFixed(2)},${pz(z).toFixed(2)}`).join(" ");
    const line = (pts, st, key) => svg.push(`<polyline points="${poly(pts)}" fill="none" stroke="${st.color}" stroke-width="${st.width}" stroke-dasharray="${st.dash}" stroke-linecap="round" data-curve="${key}"/>`);
    const legend = [], noMelt = [];
    if (ref && ref.half) { line(full(ref.half), STYLE.ref, "ref"); legend.push([STYLE.ref, STYLE.ref.label]); }
    show.forEach((m) => {
      const s = STYLE[m];
      if (m === "ann") {
        const a = preds.ann;
        if (!a.melt) { noMelt.push("ANN: 무용융"); legend.push([s, "ANN (무용융)"]); return; }
        const annFull = full(a.points.slice().reverse());          // ANN points run surface -> centre; full() expects centre -> surface (render copy only)
        if (show.length === 1) svg.push(`<polygon points="${poly(annFull)}" fill="${s.fill}" stroke="none"/>`);
        line(annFull, s, "ann");
        legend.push([s, s.label]);
        if (state.annBezier) {
          const C = ANN.controlPoints(a.points);
          line(full(ANN.bezierPoints(C, 201)), STYLE.annBez, "annBezier");
          C.forEach(([y, z]) => svg.push(`<circle cx="${px(y)}" cy="${pz(z)}" r="3" fill="${STYLE.annBez.color}" data-ctrl="annBezier"/>`));
          legend.push([STYLE.annBez, STYLE.annBez.label]);
        }
        return;
      }
      const p = preds[m];
      if (p.error) { noMelt.push(`${m}: 예측 불가`); return; }
      if (!p.melt_pred) { noMelt.push(`${m}: 무용융`); legend.push([s, `${s.label} (무용융)`]); return; }
      if (!p.curve || p.final_status !== "pred_melt_shape_ok") { noMelt.push(`${m}: 형상 검사 실패`); return; }
      if (show.length === 1) svg.push(`<polygon points="${poly(full(p.curve))}" fill="${s.fill}" stroke="none"/>`);
      line(full(p.curve), s, m);
      legend.push([s, s.label]);
    });
    for (const [tag, C] of ctrlSets(preds, show)) {               // GPR control points actually used for the drawn curves
      const st = CTRL[tag];
      svg.push(`<polyline points="${C.map(([y, z]) => `${px(y).toFixed(2)},${pz(z).toFixed(2)}`).join(" ")}" fill="none" stroke="${st.color}" stroke-width="1" stroke-dasharray="3 3" data-gprctrl-line="${tag}"/>`);
      C.forEach(([y, z], i) => {
        svg.push(`<circle cx="${px(y)}" cy="${pz(z)}" r="3.5" fill="${st.color}" stroke="#fff" stroke-width="1" data-gprctrl="${tag}" data-i="${i}" data-y="${y}" data-z="${z}"/>`);
        svg.push(`<text x="${px(y) + 6}" y="${pz(z) + st.dy}" font-size="11" font-weight="700" fill="${st.color}" data-gprctrl-label="${tag}">P${i}</text>`);
      });
      legend.push([{ color: st.color, dash: "3 3", width: 1 }, tag === "shared" ? "제어점 P0~P3 (두 GPR 같음)" : `${tag} 제어점 P0~P3`]);
    }
    let ly = M.t + PH - 10 - (legend.length - 1) * 18;            // legend in the lower-left corner
    if (legend.length) svg.push(`<rect x="${M.l + 4}" y="${ly - 12}" width="232" height="${legend.length * 18 + 4}" fill="#ffffff" fill-opacity="0.88" stroke="#dce6e4"/>`);
    legend.forEach(([st, text]) => { svg.push(`<line x1="${M.l + 10}" y1="${ly}" x2="${M.l + 46}" y2="${ly}" stroke="${st.color}" stroke-width="${st.width}" stroke-dasharray="${st.dash}" stroke-linecap="round"/><text x="${M.l + 52}" y="${ly + 4}" font-size="12" fill="#17363d">${text}</text>`); ly += 18; });
    noMelt.forEach((t, i) => svg.push(`<text x="${M.l + PW / 2}" y="${M.t + PH / 2 + i * 24}" font-size="18" font-weight="700" text-anchor="middle" fill="#6b6b6b" data-label="nomelt">${t}</text>`));
    $("#plot").innerHTML = svg.join("");
  }

  /* ---------- render ---------- */
  function clearResults(text) {
    state.valid = false;
    $("#plot").innerHTML = `<text x="${W / 2}" y="${H / 2}" font-size="16" text-anchor="middle" fill="#b03a2e" data-label="invalid">${text}</text>`;
    $("#side").innerHTML = ""; $("#table").innerHTML = ""; $("#condLabel").textContent = "";
  }
  function render() {
    if (!state.view) return;
    $("#annOptions").hidden = state.view !== "ann";
    $("#gprCtrlOptions").hidden = !(state.view in state.gprCtrl);
    if (state.view in state.gprCtrl) $("#gprCtrl").checked = state.gprCtrl[state.view];
    $("#viewTitle").textContent = state.view === "compare" ? "모델 비교 · 두 GPR 단면 겹쳐 보기" : state.view === "ann" ? "ANN 비교 · 팀원 ANN과 GPR 단면 겹쳐 보기" : `${state.view} · 예측 단면`;
    const inp = readInputs();
    $("#inputMsg").textContent = inp.ok ? "" : "입력값을 확인하세요. 세 값이 모두 유효할 때만 예측합니다.";
    if (!inp.ok) { renderChips(REF.cases[doe.value] || null); clearResults("입력 확인 필요 · 예측하지 않음"); return; }
    const I = inp.r.I.value, v = inp.r.v.value, x = inp.r.x.value;
    state.I = I; state.v = v; state.x = x; state.valid = true;
    const [cid, c] = matchCase(I, v);
    doe.value = cid || "";
    renderChips(c);
    const preds = predictAll(I, v, x);
    const ref = refSection(c, x);
    if (!state.lock || !state.axes) state.axes = axesFor(preds, ref);
    $("#condLabel").textContent = `전류 I = ${I} A · 용접 속도 v = ${v} mm/min · 단면 위치 x = ${x} mm` + (cid ? ` · DOE ${cid}` : "");
    const show = shownModels();
    const withRef = state.view === "compare" || state.view === "ann";
    drawPlot(preds, show, withRef ? ref : null);
    renderSide(preds, show, cid, c, withRef ? ref : null, x);
    if (state.view === "ann") renderAnnTable(preds, show, ref); else renderTable(preds, show, withRef ? ref : null);
  }

  function renderChips(c) {
    const box = $("#xChips");
    if (!c) { box.innerHTML = '<span class="hint">DOE 조건과 I·v가 같을 때 저장된 열해석 단면 위치가 여기에 표시됩니다.</span>'; return; }
    const xs = fields.x.num.value;
    box.innerHTML = '<span class="hint">열해석 단면이 저장된 x (mm, 굵게: 용융):</span>' + c.sections.map((s) =>
      `<button type="button" class="${xs !== "" && Math.abs(s.x - Number(xs)) < 1e-6 ? "on" : ""}" data-x="${s.x}" style="font-weight:${s.melt ? 700 : 400}">${+s.x.toFixed(2)}</button>`).join("");
    box.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { setField("x", Number(b.dataset.x)); render(); }));
  }

  function renderSide(preds, show, cid, c, ref, x) {
    const notes = [];
    const a = preds["02c"], b = preds.d043_start;
    const gprShown = show.filter((m) => m !== "ann");
    if (state.view === "compare" && state.gprCtrl.compare && ctrlSame(preds)) notes.push('<div class="note same" data-note="ctrl-same">두 GPR의 제어점이 같습니다</div>');
    if (sameOutputs(a, b)) notes.push(`<div class="note same" data-note="same">${state.view === "ann" ? "이 위치에서 두 GPR 모델(02c, d043_start)의 예측이 같습니다" : "이 위치에서 두 모델의 예측이 같습니다"}</div>`);
    else if (state.view === "02c" || state.view === "d043_start") notes.push('<div class="note">이 위치에서 두 모델의 예측이 다릅니다. <b>모델 비교</b>에서 겹쳐 볼 수 있습니다.</div>');
    if (show.includes("ann") && !preds.ann.melt) notes.push('<div class="note nomelt" data-note="nomelt-ann">ANN: 무용융 (중심 표면 최고온도 &lt; 1703 K)</div>');
    for (const m of gprShown) {
      const p = preds[m];
      if (p.error) { notes.push(`<div class="note warn">${m}: 예측할 수 없는 입력입니다 (${p.error})</div>`); continue; }
      if (!p.melt_pred) notes.push(`<div class="note nomelt" data-note="nomelt-${m}">${m}: 무용융 (예측 Tmax − 1703 K = ${p.melt_margin_K.toFixed(1)} K)</div>`);
      notes.push(`<div class="note"><b>${m}</b> · ${segText(p)}${p.outside_train_box_shape ? '<br><span style="color:#b26a00">형상 모델의 학습 데이터 범위(train box) 밖 입력입니다.</span>' : ""}</div>`);
    }
    if (state.view === "compare" || state.view === "ann") {
      if (ref) {
        notes.push(`<div class="note" data-note="ref">열해석 기준: DOE ${cid} x = ${+ref.x.toFixed(3)} mm · ${ref.melt ? "용융" : "무용융"}<br>GPR split: 02c ${splitKo(c.split_02c)} / d043_start ${splitKo(c.split_d043_start)}` +
          (c.split_02c === "train" || c.split_d043_start === "train" ? '<br><span style="color:#b26a00">GPR 학습에 쓴 조건이 포함되어 있어, 이 단면과의 일치는 일반화 성능을 뜻하지 않습니다.</span>' : "") + "</div>");
      } else if (c) notes.push(`<div class="note" data-note="noref">DOE ${cid}에는 x = ${x} mm의 열해석 단면이 저장되어 있지 않습니다. 왼쪽 목록의 x를 고르면 함께 표시됩니다.</div>`);
      else notes.push('<div class="note" data-note="noref">이 I·v는 DOE 조건이 아니어서 열해석 기준 단면이 없습니다. 예측만 표시합니다.</div>');
    }
    $("#side").innerHTML = notes.join("");
  }

  function renderTable(preds, show, ref) {
    const rows = [["폭 W (mm)", "W", 3], ["깊이 D (mm)", "D", 3], ["면적 A (mm²)", "A", 3]];
    const val = (p, k) => (p.error ? NaN : p[k]);
    let h;
    if (show.length === 1) {
      const p = preds[show[0]];
      h = `<table data-table="single"><thead><tr><th>${show[0]}</th><th>값</th></tr></thead><tbody>` +
        `<tr><td>용융 판정</td><td>${p.error ? "—" : p.melt_pred ? "용융" : "무용융"}</td></tr>` +
        rows.map(([lab, k, d]) => `<tr><td>${lab}</td><td data-k="${k}">${fmt(val(p, k), d)}</td></tr>`).join("") + "</tbody></table>";
    } else {
      const a = preds["02c"], b = preds.d043_start, hasRef = !!ref;
      const refVal = (k) => !ref ? NaN : !ref.melt ? 0 : k === "A" ? ref.A_ref : ref[k];
      h = `<table data-table="compare"><thead><tr><th></th><th><span class="legend-swatch" style="border-color:${STYLE["02c"].color}"></span>02c</th>` +
        `<th><span class="legend-swatch" style="border-color:${STYLE.d043_start.color};border-top-style:dashed"></span>d043_start</th><th>차이 (d043_start − 02c)</th>` +
        (hasRef ? '<th>열해석 기준</th>' : "") + "</tr></thead><tbody>" +
        `<tr><td>용융 판정</td><td>${a.error ? "—" : a.melt_pred ? "용융" : "무용융"}</td><td>${b.error ? "—" : b.melt_pred ? "용융" : "무용융"}</td><td>—</td>${hasRef ? `<td>${ref.melt ? "용융" : "무용융"}</td>` : ""}</tr>` +
        rows.map(([lab, k, d]) => {
          const va = val(a, k), vb = val(b, k), df = vb - va;
          const cls = !Number.isFinite(df) || df === 0 ? "" : df > 0 ? "pos" : "neg";
          const dtxt = !Number.isFinite(df) ? "—" : df === 0 ? "0 (같음)" : (df > 0 ? "+" : "") + df.toFixed(4);
          return `<tr><td>${lab}</td><td data-k="${k}-02c">${fmt(va, d)}</td><td data-k="${k}-d043">${fmt(vb, d)}</td><td class="${cls}" data-k="${k}-diff">${dtxt}</td>` +
            (hasRef ? `<td data-k="${k}-ref">${fmt(refVal(k), d)}</td>` : "") + "</tr>";
        }).join("") + "</tbody></table>" +
        (hasRef ? '<p class="caption">열해석 기준: W·D는 저장된 단면 값(W_code, D_code), A는 등온선 반단면 면적 × 2(A_ref). 무용융 단면은 0.</p>' : "");
    }
    $("#table").innerHTML = h;
  }

  /* ANN view: predictions side by side, then |prediction - heat analysis| per model when a stored section exists */
  function renderAnnTable(preds, show, ref) {
    const key = (m) => (m === "ann" ? "ann" : m === "02c" ? "02c" : "d043");
    const sw = (st) => `<svg width="30" height="8" style="vertical-align:middle;margin-right:6px"><line x1="1" y1="4" x2="29" y2="4" stroke="${st.color}" stroke-width="${st.width}" stroke-dasharray="${st.dash}" stroke-linecap="round"/></svg>`;
    const head = (m) => `<th>${sw(STYLE[m])}${m === "ann" ? "ANN" : m}</th>`;
    const get = (m, k) => {
      if (m === "ann") { const a = preds.ann; return { melt: a.melt, W: a.W, D: a.D, Ac: a.A_common, Ao: a.A_orig }[k]; }
      const p = preds[m];
      if (p.error) return NaN;
      return { melt: p.melt_pred, W: p.W, D: p.D, Ac: p.A_common, Ao: p.A }[k];
    };
    const r = ref ? { melt: ref.melt, W: ref.melt ? ref.W : 0, D: ref.melt ? ref.D : 0, Ac: !ref.melt ? 0 : ref.half ? areaCommon(ref.half) : NaN, Ao: ref.A_ref } : null;
    const rows = [["폭 W (mm)", "W"], ["깊이 D (mm)", "D"], ["면적 A (공통 계산, mm²)", "Ac"]];
    let h = `<table data-table="ann"><thead><tr><th>예측값</th>${show.map(head).join("")}${r ? "<th>열해석 기준</th>" : ""}</tr></thead><tbody>` +
      `<tr><td>용융 판정</td>${show.map((m) => `<td>${get(m, "melt") ? "용융" : "무용융"}</td>`).join("")}${r ? `<td>${r.melt ? "용융" : "무용융"}</td>` : ""}</tr>` +
      rows.map(([lab, k]) => `<tr><td>${lab}</td>${show.map((m) => `<td data-k="${k}-${key(m)}">${fmt(get(m, k))}</td>`).join("")}${r ? `<td data-k="${k}-ref">${fmt(r[k])}</td>` : ""}</tr>`).join("") +
      `<tr class="sub"><td>면적 (모델 원래 방식, mm²)</td>${show.map((m) => `<td data-k="Ao-${key(m)}">${fmt(get(m, "Ao"))}</td>`).join("")}${r ? `<td data-k="Ao-ref">${fmt(r.Ao)}</td>` : ""}</tr>` +
      "</tbody></table>";
    if (r) {
      h += `<table data-table="ann-error"><thead><tr><th>열해석 대비 절대오차</th>${show.map(head).join("")}</tr></thead><tbody>` +
        [["|W − W 기준| (mm)", "W"], ["|D − D 기준| (mm)", "D"], ["|A − A 기준| (공통 계산, mm²)", "Ac"]].map(([lab, k]) =>
          `<tr><td>${lab}</td>${show.map((m) => `<td data-k="err-${k}-${key(m)}">${fmt(Math.abs(get(m, k) - r[k]), 4)}</td>`).join("")}</tr>`).join("") + "</tbody></table>";
    }
    h += '<p class="caption">면적 A (공통 계산): ANN 경계 65점 · GPR 곡선 2001점 · 열해석 등온선 저장 점에 같은 방법(반단면 경계를 중심선·표면과 닫은 다각형 넓이 × 2)을 적용. ' +
      "원래 방식: ANN 부채꼴 삼각형 합, GPR 2001점 곡선 다각형(A), 열해석 A_ref. 폭·깊이는 각 모델의 원래 정의이고 기준은 W_code · D_code. 무용융은 0." +
      (r ? "" : " 이 입력에는 저장된 열해석 단면이 없어 오차는 계산하지 않습니다.") + "</p>";
    $("#table").innerHTML = h;
  }

  if (VER) $("#verifyNote").textContent = VER.text;
  { const c = REF.cases[DEFAULT.case_id]; setField("I", c.I_A); setField("v", c.v_mm_min); setField("x", DEFAULT.x); doe.value = DEFAULT.case_id; }
  window.__APP_STATE__ = state;      // read-only hook for the local browser checks
  window.__APP_TEST__ = { predictAll, areaCommon, unpack: GPRPipeline.unpack, ctrlSets };
})();
