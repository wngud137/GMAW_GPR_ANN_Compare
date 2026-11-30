"""Local browser check of site/index.html (file://, headless Chrome via Playwright).
Writes verification/browser_checks.csv and verification/screenshots/*.png."""
import csv, json, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SITE = (ROOT / "site" / "index.html").as_uri()
SHOT = ROOT / "verification" / "screenshots"
SHOT.mkdir(parents=True, exist_ok=True)
for old in SHOT.glob("*.png"):
    old.unlink()
EXP = json.load(open(ROOT / "verification" / "expected_rows.json"))["rows"]
ANN_REF = json.load(open(sys.argv[1] if len(sys.argv) > 1 else "/mnt/user-data/uploads/ANN_Copy/reference_outputs.json"))["cases"]
rows = []


def check(name, ok, detail=""):
    rows.append({"check": name, "result": "PASS" if ok else "FAIL", "detail": str(detail)[:400]})
    print(("PASS " if ok else "FAIL ") + name, "|", str(detail)[:300])


def stored(eval_set, variant, case, x):
    r = [e for e in EXP if e["eval_set"] == eval_set and e["variant"] == variant and e["case_id"] == case and abs(e["x_mm"] - x) < 1e-6]
    assert len(r) == 1, (eval_set, variant, case, x)
    return r[0]


with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--allow-file-access-from-files"])
    pg = br.new_page(viewport={"width": 1320, "height": 1250})
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.goto(SITE)
    pg.wait_for_load_state("load")
    shot = lambda n: pg.screenshot(path=str(SHOT / n), full_page=True)
    shot("01_first_screen.png")
    vis = pg.evaluate("""() => {
      const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
      return {buttons: [...document.querySelectorAll('.views button')].filter(visible).map(b => [b.textContent, b.getAttribute('aria-pressed')]),
              workspaceHidden: document.getElementById('workspace').hidden,
              controls: [...document.querySelectorAll('input,select,svg,table')].filter(visible).length,
              blocks: [...document.querySelectorAll('main > *')].filter(visible).map(e => e.tagName)}; }""")
    check("first screen: title and exactly four buttons (02c, d043_start, 모델 비교, ANN 비교), none selected",
          [b[0] for b in vis["buttons"]] == ["02c", "d043_start", "모델 비교", "ANN 비교"] and all(b[1] == "false" for b in vis["buttons"]), vis["buttons"])
    check("first screen: no input, graph, table or empty plot frame visible", vis["workspaceHidden"] and vis["controls"] == 0 and vis["blocks"] == ["H1", "NAV"], vis)

    btn = lambda v: pg.click(f'button[data-view="{v}"]')
    tv = lambda: pg.evaluate("() => Object.fromEntries([...document.querySelectorAll('#table td[data-k]')].map(td => [td.dataset.k, td.textContent]))")
    curves = lambda: pg.eval_on_selector_all("#plot [data-curve]", "els => els.map(e => e.dataset.curve)")
    axes = lambda: pg.evaluate("() => JSON.stringify(window.__APP_STATE__.axes)")
    shown = lambda: pg.evaluate("() => ['I','v','x'].map(k => document.getElementById('num-' + k).value)")
    invalid_state = lambda: pg.evaluate("""() => ({invalidLabel: !!document.querySelector('#plot [data-label=invalid]'), curves: document.querySelectorAll('#plot [data-curve]').length,
        table: document.getElementById('table').textContent, fieldMsgs: [...document.querySelectorAll('.fieldmsg')].map(e => e.textContent).filter(t => t),
        invalidFields: [...document.querySelectorAll('.field.invalid')].map(e => e.dataset.key), valid: window.__APP_STATE__.valid})""")

    # ---------- existing GPR views ----------
    btn("02c")
    r = stored("d043_train_reproduction", "02c", "D043", 8.0)
    t = tv()
    check("02c: inputs appear with D043 (245.8, 81.1, x = 8); 02c curve only; W / D / A = stored evaluation",
          shown() == ["245.8", "81.1", "8"] and curves() == ["02c"] and t == {"W": f"{r['W_final']:.3f}", "D": f"{r['D_final']:.3f}", "A": f"{r['A_final']:.3f}"}, t)
    shot("02_view_02c_default.png")
    ax0 = axes()
    btn("d043_start")
    r = stored("d043_train_reproduction", "d043_start", "D043", 8.0)
    t = tv()
    check("d043_start: same inputs, own curve, W / D / A = stored evaluation; axes kept",
          curves() == ["d043_start"] and t == {"W": f"{r['W_final']:.3f}", "D": f"{r['D_final']:.3f}", "A": f"{r['A_final']:.3f}"} and axes() == ax0, t)
    btn("compare")
    st = pg.eval_on_selector_all("#plot polyline[data-curve]", "els => els.map(e => [e.dataset.curve, e.getAttribute('stroke'), e.getAttribute('stroke-dasharray')])")
    t = tv()
    check("모델 비교 (GPR only): 02c + d043_start + reference, three distinct colour/line styles, table with difference and reference; axes kept",
          sorted(c for c, _, _ in st) == ["02c", "d043_start", "ref"] and len({(a, b) for _, a, b in st}) == 3 and "W-diff" in t and "W-ref" in t and axes() == ax0, st)
    shot("03_compare_gpr_D043_x8.png")
    btn("02c")
    pg.fill("#num-x", "15")
    btn("compare")
    check("shared inputs: x = 15 set in 02c is used in 모델 비교", shown() == ["245.8", "81.1", "15"] and {"02c", "d043_start"} <= set(curves())
          and "x = 15 mm" in pg.text_content("#condLabel"), shown())
    pg.fill("#num-x", "130")
    t = tv()
    check("모델 비교 x = 130: '이 위치에서 두 모델의 예측이 같습니다', differences 0",
          pg.eval_on_selector_all("[data-note=same]", "els => els.map(e => e.textContent)") == ["이 위치에서 두 모델의 예측이 같습니다"]
          and t["W-diff"] == t["D-diff"] == t["A-diff"] == "0 (같음)", t)
    pg.fill("#num-x", "4")
    check("모델 비교 x = 4: 무용융 for each GPR", pg.eval_on_selector_all("#plot [data-label=nomelt]", "els => els.map(e => e.textContent)") == ["02c: 무용융", "d043_start: 무용융"], "")

    # ---------- input-validation bug (reported sequence) ----------
    pg.select_option("#doe", "D043")
    pg.fill("#num-x", "8")
    ok_before = len(curves()) == 3
    pg.fill("#num-I", "251")
    s1 = invalid_state()
    pg.fill("#num-x", "15")
    s2 = invalid_state()
    check("bug sequence: compare valid -> I = 251 -> x = 15: warning kept, no curve, empty table, I field still 251",
          ok_before and s1["invalidLabel"] and s2["invalidLabel"] and s2["curves"] == 0 and s2["table"] == "" and s2["invalidFields"] == ["I"]
          and shown() == ["251", "81.1", "15"] and not s2["valid"], s2)
    shot("04_bug_I251_x15_compare.png")
    views_ok = True
    for v in ("02c", "d043_start", "ann", "compare"):
        btn(v)
        s = invalid_state()
        views_ok &= s["invalidLabel"] and s["curves"] == 0 and s["table"] == "" and s["invalidFields"] == ["I"]
    check("bug sequence: switching to 02c, d043_start, ANN 비교 and back keeps the warning and hides results", views_ok, invalid_state())
    pg.fill("#num-I", "250")
    exp = pg.evaluate("() => { const p = window.__APP_TEST__.predictAll(250, 81.1, 15); return [p['02c'].W, p['02c'].D, p['02c'].A, p.d043_start.W]; }")
    old = pg.evaluate("() => { const p = window.__APP_TEST__.predictAll(245.8, 81.1, 15); return p['02c'].W; }")
    t = tv()
    check("I back to 250 (upper bound included): recomputed with the shown values I = 250, v = 81.1, x = 15 (not the old 245.8 A)",
          invalid_state()["valid"] and "I = 250 A" in pg.text_content("#condLabel") and "x = 15 mm" in pg.text_content("#condLabel")
          and t["W-02c"] == f"{exp[0]:.3f}" and t["A-02c"] == f"{exp[2]:.3f}" and t["W-d043"] == f"{exp[3]:.3f}" and f"{old:.3f}" != t["W-02c"],
          f"W 02c shown {t['W-02c']} expected {exp[0]:.3f} (245.8 A would give {old:.3f})")
    shot("05_bug_fixed_I250_x15.png")
    cases = []
    for key, bad, why in (("v", "", "빈칸"), ("v", "74.9", "범위 밖"), ("x", "200.1", "범위 밖"), ("x", "", "빈칸"), ("I", "149.99", "범위 밖")):
        good = pg.input_value(f"#num-{key}")
        pg.fill(f"#num-{key}", bad)
        s = invalid_state()
        cases.append((key, bad, s["invalidFields"] == [key] and s["curves"] == 0 and any(why in m for m in s["fieldMsgs"])))
        pg.fill(f"#num-{key}", good)
    check("other inputs: v empty, v = 74.9, x = 200.1, x empty, I = 149.99 each show the warning on that input and hide results", all(c[2] for c in cases), cases)
    pg.click("#num-x")
    pg.keyboard.press("Control+A")
    pg.keyboard.type("1e")
    s = invalid_state()
    check("x typed as '1e' (not a number): warning, no prediction", s["invalidFields"] == ["x"] and s["curves"] == 0 and any("숫자" in m for m in s["fieldMsgs"]), s)
    pg.fill("#num-x", "15")
    bounds = []
    for vals in (("150", "75", "0"), ("250", "125", "200")):
        for k, val in zip("Ivx", vals):
            pg.fill(f"#num-{k}", val)
        s_b = invalid_state()
        bounds.append((vals, s_b["valid"], s_b["table"] != "" and not s_b["invalidLabel"]))
    check("range end values are valid: (150, 75, 0) and (250, 125, 200) are predicted (table shown, no warning)", all(b[1] and b[2] for b in bounds), bounds)
    # slider, DOE selection and stored-position buttons go through the same check
    pg.select_option("#doe", "D043")
    pg.fill("#num-x", "8")
    pg.fill("#num-I", "251")
    pg.eval_on_selector('.field[data-key="x"] input[type=range]', "el => { el.value = '20'; el.dispatchEvent(new Event('input', {bubbles: true})); }")
    s_slider = invalid_state()
    pg.click('#xChips button[data-x="10"]')
    s_chip = invalid_state()
    pg.fill("#num-x", "201")
    pg.select_option("#doe", "D027")
    s_doe = invalid_state()
    doe_iv = shown()
    pg.click('#xChips button[data-x="20"]')
    s_doe_chip = invalid_state()
    check("x slider and stored-position button while I = 251: still invalid (I warning kept)",
          s_slider["invalidFields"] == ["I"] and s_slider["curves"] == 0 and s_chip["invalidFields"] == ["I"] and s_chip["curves"] == 0, (s_slider, s_chip))
    check("DOE selection while x = 201: I, v replaced by D027 (241.5, 82), x kept as 201 and still invalid; then button x = 20 -> predicted",
          doe_iv == ["241.5", "82", "201"] and s_doe["invalidFields"] == ["x"] and s_doe["curves"] == 0 and s_doe_chip["valid"] and shown() == ["241.5", "82", "20"],
          (doe_iv, s_doe["invalidFields"], shown()))

    # ---------- ANN 비교 ----------
    pg.select_option("#doe", "D043")
    pg.fill("#num-x", "8")
    btn("ann")
    sel = pg.evaluate("() => [...document.querySelectorAll('input[name=annGpr]')].map(r => [r.value, r.checked])")
    c1 = curves()
    check("ANN 비교 first opening: GPR choice 02c selected (choices 02c / d043_start / 둘 다); ANN + 02c + reference curves",
          sel == [["02c", True], ["d043_start", False], ["both", False]] and sorted(c1) == ["02c", "ann", "ref"], (sel, c1))
    axA = axes()
    shot("06_ann_02c_D043_x8.png")
    pg.check('input[name=annGpr][value="d043_start"]')
    c2 = curves()
    pg.check('input[name=annGpr][value="both"]')
    c3 = curves()
    st = pg.eval_on_selector_all("#plot polyline[data-curve]", "els => els.map(e => [e.dataset.curve, e.getAttribute('stroke'), e.getAttribute('stroke-dasharray')])")
    check("ANN 비교 d043_start: ANN + d043_start + reference; 둘 다: ANN + 02c + d043_start + reference, four distinct colour/line styles; inputs and axes kept",
          sorted(c2) == ["ann", "d043_start", "ref"] and sorted(c3) == ["02c", "ann", "d043_start", "ref"] and len({(a, b) for _, a, b in st}) == 4
          and axes() == axA and shown() == ["245.8", "81.1", "8"], st)
    shot("07_ann_both_D043_x8.png")

    def error_table_ok():
        return pg.evaluate("""() => {
          const st = window.__APP_STATE__, ref = window.REF_DATA.cases.D043.sections.find(s => Math.abs(s.x - st.x) < 1e-6);
          const p = window.__APP_TEST__.predictAll(st.I, st.v, st.x), A = window.__APP_TEST__.areaCommon;
          const rv = {W: ref.melt ? ref.W : 0, D: ref.melt ? ref.D : 0, Ac: ref.melt ? A(ref.half) : 0};
          const pv = {ann: {W: p.ann.W, D: p.ann.D, Ac: p.ann.A_common}, '02c': {W: p['02c'].W, D: p['02c'].D, Ac: p['02c'].A_common},
                      d043: {W: p.d043_start.W, D: p.d043_start.D, Ac: p.d043_start.A_common}};
          const td = k => document.querySelector(`#table td[data-k="${k}"]`).textContent;
          const out = [];
          for (const m of ['ann', '02c', 'd043']) for (const k of ['W', 'D', 'Ac']) {
            out.push([m, k, td(`err-${k}-${m}`), Math.abs(pv[m][k] - rv[k]).toFixed(4), td(`${k}-${m}`), pv[m][k].toFixed(3), td(`${k}-ref`), rv[k].toFixed(3)]);
          }
          return out; }""")
    e8 = error_table_ok()
    same8 = pg.eval_on_selector_all("[data-note=same]", "els => els.length")
    check("둘 다, D043 x = 8 (GPRs differ): table predictions and |prediction - reference| match the values computed in the page (W, D, A common, 3 models)",
          all(a == b and c == d and e == f for _, _, a, b, c, d, e, f in e8) and same8 == 0, e8)
    pg.fill("#num-x", "130")
    e130 = error_table_ok()
    same130 = pg.eval_on_selector_all("[data-note=same]", "els => els.map(e => e.textContent)")
    t = tv()
    check("둘 다, D043 x = 130 (GPRs equal): '두 GPR 모델 ... 같습니다' shown, 02c and d043_start values identical, error table = |prediction - reference|",
          same130 == ["이 위치에서 두 GPR 모델(02c, d043_start)의 예측이 같습니다"] and t["W-02c"] == t["W-d043"] and t["Ac-02c"] == t["Ac-d043"]
          and all(a == b and c == d and e == f for _, _, a, b, c, d, e, f in e130), (same130, e130[:3]))
    shot("08_ann_both_D043_x130.png")
    # ANN numbers on the page vs ANN_Copy/reference_outputs.json (non-DOE input: prediction without a reference section)
    rc = [c for c in ANN_REF if (c["I"], c["v"], c["x"]) == (200, 100, 130)][0]
    pg.fill("#num-I", "200"); pg.fill("#num-v", "100"); pg.fill("#num-x", "130")
    t = tv()
    noref = pg.eval_on_selector_all("[data-note=noref]", "els => els.length")
    check("non-DOE input I = 200, v = 100, x = 130: predicted without a reference (no reference curve, no error table); ANN W / D / A (original) = reference_outputs.json",
          "ref" not in curves() and noref == 1 and not pg.query_selector('table[data-table="ann-error"]') and t["W-ann"] == f"{rc['W']:.3f}"
          and t["D-ann"] == f"{rc['D']:.3f}" and t["Ao-ann"] == f"{rc['A']:.3f}", t)
    shot("09_ann_both_nonDOE_I200_v100_x130.png")
    pg.check("#annBezier")
    bz = curves()
    pg.uncheck("#annBezier")
    check("ANN Bezier approximation: off by default, shown as a separate labelled line when switched on", "annBezier" in bz and "annBezier" not in curves(), bz)
    # GPR choice kept when leaving and returning; axis lock
    btn("compare"); btn("ann")
    keep = pg.evaluate("() => [window.__APP_STATE__.annSel, document.querySelector('input[name=annGpr]:checked').value]")
    pg.check("#lockAxes")
    axL = axes()
    pg.fill("#num-x", "20")
    axL2 = axes()
    pg.uncheck("#lockAxes")
    check("ANN 비교: GPR choice kept after switching views; 축 범위 고정 keeps axes when x changes", keep == ["both", "both"] and axL == axL2, (keep, axL, axL2))
    # ANN no melt
    pg.select_option("#doe", "D043")
    pg.fill("#num-x", "0")
    annmelt = pg.evaluate("() => window.__APP_TEST__.predictAll(245.8, 81.1, 0).ann.melt")
    labels = pg.eval_on_selector_all("#plot [data-label=nomelt]", "els => els.map(e => e.textContent)")
    check("x = 0: 무용융 labels follow each model's own melt result (ANN included)", ("ANN: 무용융" in labels) == (not annmelt) and "02c: 무용융" in labels, labels)

    # ---------- GPR Bezier control points ----------
    ctrl = lambda: pg.evaluate("""() => [...document.querySelectorAll('#plot circle[data-gprctrl]')].map(c => [c.dataset.gprctrl, +c.dataset.i, c.dataset.y, c.dataset.z, c.getAttribute('fill')])""")
    ctrl_labels = lambda: pg.eval_on_selector_all("#plot [data-gprctrl-label]", "els => els.map(e => [e.dataset.gprctrlLabel, e.textContent])")
    ctrl_lines = lambda: pg.eval_on_selector_all("#plot [data-gprctrl-line]", "els => els.map(e => [e.dataset.gprctrlLine, e.getAttribute('stroke-width'), e.getAttribute('stroke-dasharray'), e.getAttribute('stroke')])")
    used = lambda model, x: pg.evaluate(f"() => {{ const p = window.__APP_TEST__.predictAll(245.8, 81.1, {x})['{model}']; return [window.__APP_TEST__.unpack(p.cp).map(([y, z]) => [String(y), String(z)]), p.final_status, p.link, p.link_t]; }}")
    snap = lambda: (axes(), pg.inner_text("#table"), shown())
    pg.select_option("#doe", "D043")
    pg.fill("#num-x", "8")
    defaults = {}
    for v in ("02c", "d043_start", "compare"):
        btn(v)
        defaults[v] = (pg.is_visible("#gprCtrl"), pg.is_checked("#gprCtrl"), len(ctrl()))
    check("베지에 제어점 표시: checkbox shown in 02c, d043_start and 모델 비교, off by default in each, no control points drawn",
          all(d == (True, False, 0) for d in defaults.values()), defaults)
    res = {}
    for v in ("02c", "d043_start"):
        btn(v)
        before = snap()
        pg.check("#gprCtrl")
        pts = ctrl()
        u = used(v, 8)
        same_xy = [[p_[2], p_[3]] for p_ in sorted(pts, key=lambda q: q[1])] == u[0]
        lines = ctrl_lines()
        res[v] = (len(pts), [l[1] for l in ctrl_labels()], same_xy, lines, snap() == before)
        if v == "02c":
            shot("10_ctrl_02c_D043_x8.png")
        pg.uncheck("#gprCtrl")
        res[v] += (len(ctrl()) == 0 and snap() == before,)
    check("single views at D043 x = 8: P0~P3 points, names and thin dashed P0->P3 line; coordinates = unpack(final cp) used for the curve; axes, inputs and table unchanged by on/off",
          all(r[0] == 4 and r[1] == ["P0", "P1", "P2", "P3"] and r[2] and r[3][0][1] == "1" and r[3][0][2] == "3 3" and r[4] and r[5] for r in res.values()), res)
    btn("compare")
    check("모델 비교 keeps its own setting (still off after turning it on/off in the single views)", not pg.is_checked("#gprCtrl") and len(ctrl()) == 0, "")
    before = snap()
    pg.check("#gprCtrl")
    pts8 = ctrl()
    u2, u4 = used("02c", 8), used("d043_start", 8)
    sets8 = {}
    for tag, i, y, z, col in pts8:
        sets8.setdefault(tag, []).append(([y, z], col))
    check("모델 비교 x = 8: two different sets, 02c blue and d043_start orange, each = the control points used by that model; no 'same' note",
          set(sets8) == {"02c", "d043_start"} and [q[0] for q in sets8["02c"]] == u2[0] and [q[0] for q in sets8["d043_start"]] == u4[0]
          and {q[1] for q in sets8["02c"]} == {"#1f5fbf"} and {q[1] for q in sets8["d043_start"]} == {"#d9480f"} and u2[0] != u4[0]
          and not pg.query_selector("[data-note=ctrl-same]") and snap() == before, {k: [q[0] for q in v_] for k, v_ in sets8.items()})
    shot("11_ctrl_compare_D043_x8.png")
    pg.fill("#num-x", "25")
    pts25 = ctrl()
    chk25 = pg.evaluate("""() => {
      const D = window.GPR_DATA, G = GPRPipeline, out = {};
      for (const [m, sm] of [['02c', 'start_02c'], ['d043_start', 'start_d043']]) {
        const L = G.predictBundle(D.models[sm], 245.8, 81.1, 20).mean, R = G.predictBundle(D.models.v2c, 245.8, 81.1, 30).mean;
        const cp = L.map((l, j) => 0.5 * l + 0.5 * R[j]), C = G.unpack(cp);
        const shown = [...document.querySelectorAll(`#plot circle[data-gprctrl="${m}"]`)].map(c => [+c.dataset.y, +c.dataset.z]);
        const p = window.__APP_TEST__.predictAll(245.8, 81.1, 25)[m];
        out[m] = {link: p.link, t: p.link_t, n: shown.length, maxdiff: Math.max(...shown.flatMap((q, i) => [Math.abs(q[0] - C[i][0]), Math.abs(q[1] - C[i][1])]))};
      }
      return out; }""")
    check("모델 비교 x = 25 (start link, t = 0.5): drawn points = final control points after interpolation 0.5 * start(x = 20) + 0.5 * V2-C(x = 30), per model",
          all(v_["link"] == "start" and abs(v_["t"] - 0.5) < 1e-12 and v_["n"] == 4 and v_["maxdiff"] <= 1e-12 for v_ in chk25.values()), chk25)
    shot("12_ctrl_compare_D043_x25.png")
    pg.fill("#num-x", "130")
    pts130 = ctrl()
    note = pg.eval_on_selector_all("[data-note=ctrl-same]", "els => els.map(e => e.textContent)")
    u130 = used("02c", 130)
    check("모델 비교 x = 130: control points equal -> one set (4 points, P0~P3) and '두 GPR의 제어점이 같습니다'",
          len(pts130) == 4 and {q[0] for q in pts130} == {"shared"} and [[q[2], q[3]] for q in pts130] == u130[0] and note == ["두 GPR의 제어점이 같습니다"]
          and [l[1] for l in ctrl_labels()] == ["P0", "P1", "P2", "P3"], (len(pts130), note))
    shot("13_ctrl_compare_D043_x130.png")
    pg.fill("#num-x", "4")
    no4 = (len(ctrl()), pg.eval_on_selector_all("#plot [data-label=nomelt]", "els => els.length"))
    pg.fill("#num-I", "251")
    no251 = len(ctrl())
    pg.fill("#num-I", "245.8")
    pg.fill("#num-x", "8")
    failed = pg.evaluate("""() => { const p = window.__APP_TEST__.predictAll(245.8, 81.1, 8);
        const f = Object.assign({}, p['02c'], {final_status: 'pred_melt_shape_failed'}), g = Object.assign({}, p.d043_start, {melt_pred: false, final_status: 'pred_no_melt'});
        return [window.__APP_TEST__.ctrlSets(Object.assign({}, p, {'02c': f}), ['02c', 'd043_start']).map(s => s[0]),
                window.__APP_TEST__.ctrlSets(Object.assign({}, p, {'02c': f, d043_start: g}), ['02c', 'd043_start']).length]; }""")
    check("no control points for no melt (x = 4), input error (I = 251) and shape-check failure (same selection rule fed a failed / no-melt result)",
          no4 == (0, 2) and no251 == 0 and failed == [["d043_start"], 0], (no4, no251, failed))
    pg.uncheck("#gprCtrl")
    check("모델 비교 control points off again: none drawn, axes / table unchanged", len(ctrl()) == 0 and snap()[0] == axes(), "")
    btn("ann")
    annview = (pg.is_visible("#gprCtrl"), pg.is_visible("#annBezier"), "사후" in pg.inner_text("#annOptions") or "나중에" in pg.inner_text("#annOptions"))
    pts_ann = pg.evaluate("""() => { const e = document.querySelector('#plot polyline[data-curve=ann]'); if (!e) return null;
        const P = e.getAttribute('points').trim().split(' ').map(s => s.split(',').map(Number));
        let maxSeg = 0; for (let i = 1; i < P.length; i++) maxSeg = Math.max(maxSeg, Math.hypot(P[i][0] - P[i-1][0], P[i][1] - P[i-1][1]));
        const ys = P.map(p => p[0]); return {first: P[0], last: P[P.length - 1], width: Math.max(...ys) - Math.min(...ys), maxSeg}; }""")
    check("ANN 비교: GPR control-point checkbox hidden, ANN Bezier option kept with the explanation; ANN boundary drawn without a segment across the surface",
          annview == (False, True, True) and pts_ann and pts_ann["first"][0] < pts_ann["last"][0] and pts_ann["maxSeg"] < 0.25 * pts_ann["width"], (annview, pts_ann))
    shot("14_ann_both_D043_x8_after_fix.png")

    # ---------- GPR numbers still equal the stored evaluation ----------
    btn("compare")
    worst, shown_ok = 0.0, True
    for es, cid, x in [("eval9_posthoc", "D027", 20.0), ("validation", "D029", 18.0), ("eval9_posthoc", "D052", 10.0), ("d043_train_reproduction", "D043", 8.0),
                       ("eval9_posthoc", "D038", 130.0), ("validation", "D014", 169.0), ("eval9_posthoc", "D064", 25.0), ("eval9_posthoc", "D008", 173.0)]:
        pg.select_option("#doe", cid)
        pg.fill("#num-x", f"{x:g}")
        t = tv()
        for var, key in (("02c", "02c"), ("d043_start", "d043")):
            r = stored(es, var, cid, x)
            full = pg.evaluate(f"() => {{ const p = GPRPipeline.makePipeline(window.GPR_DATA, '{var}').predict({r['I_A']}, {r['v_mm_min']}, {r['x_mm']}); return [p.W, p.D, p.A]; }}")
            worst = max(worst, *(abs(a - b) for a, b in zip(full, (r["W_final"], r["D_final"], r["A_final"]))))
            shown_ok &= t[f"W-{key}"] == f"{r['W_final']:.3f}" and t[f"A-{key}"] == f"{r['A_final']:.3f}"
    check("GPR values on the page vs stored evaluation, 8 sections x 2 models (x = 8~25 and x >= 30)", shown_ok and worst <= 1e-9, f"max |diff| {worst:.2e}")
    check("no JavaScript errors in the console", not errors, errors[:3])
    br.close()

with open(ROOT / "verification" / "browser_checks.csv", "w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=["check", "result", "detail"])
    w.writeheader()
    w.writerows(rows)
print(sum(r["result"] == "PASS" for r in rows), "/", len(rows), "PASS")
sys.exit(0 if all(r["result"] == "PASS" for r in rows) else 1)
