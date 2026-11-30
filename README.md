# 06_web_compare_02c_d043 — GPR 모델 02c / d043_start 단면 비교 웹페이지 (+ 팀원 ANN 비교)

전류 I, 용접 속도 v, 단면 위치 x에서 두 GPR 경로의 **1703 K peak 용융 경계 단면**과 폭 W · 깊이 D · 면적 A를 보여 주는 정적 웹페이지입니다. 예측은 브라우저 JavaScript가 저장된 GPR 모델 값으로 매번 계산합니다(서버·Python 불필요).

| 버튼 | 보여 주는 것 |
|---|---|
| `02c` | 02c 경로의 예측 단면, W · D · A |
| `d043_start` | 시작부 GPR만 D043 추가 재학습 모델로 바꾼 경로의 예측 단면, W · D · A |
| `모델 비교` | 같은 입력에서 두 GPR 단면을 겹쳐 표시(02c 파란 실선, d043_start 주황 파선), 모델별 W · D · A와 차이(d043_start − 02c). 입력이 DOE 조건이고 x가 저장 위치이면 열해석 기준 단면(검정 점선)과 기준값도 표시 |
| `ANN 비교` | 팀원 ANN(녹색 일점쇄선, 1703 K 용융 경계)을 항상 표시하고 GPR `02c`(처음 기본) · `d043_start` · `둘 다` 중 하나를 겹쳐 표시. 표: 모델별 W · D · **면적 A (공통 계산)**, 모델 원래 방식 면적, 열해석 기준이 있으면 **모델별 열해석 대비 절대오차**. ANN의 베지에 근사선(팀원 웹의 시각화용)은 체크박스로 따로 켜며 ANN 예측 경계와 다른 선으로 표시 |

- 첫 화면에는 제목과 버튼 네 개만 있습니다. 버튼을 처음 누르면 입력창과 기본 조건(D043: 245.8 A, 81.1 mm/min, x = 8 mm — 4단계 평가에서 두 모델 차이가 확인된 시작부 조건) 결과가 나타납니다.
- 네 화면과 ANN 비교의 GPR 선택은 같은 입력값을 씁니다. 축 범위는 입력값으로만 정해지므로(세 모델과 기준 단면 모두 포함) 화면이나 GPR 선택을 바꿔도 같습니다. `축 범위 고정`을 켜면 입력을 바꿔도 축이 유지됩니다.
- **베지에 제어점 표시** (`02c` · `d043_start` · `모델 비교`, 화면마다 처음에는 꺼짐): 단면 곡선을 만드는 데 실제로 쓴 GPR 예측 제어점 P0~P3(오른쪽 반단면)과 P0 → P1 → P2 → P3 연결선(얇은 점선)을 표시합니다. 좌표는 곡선과 같은 최종 제어점을 `GPRPipeline.unpack()`으로 변환한 값이며, 연결 구간에서는 선형보간을 마친 값입니다(다시 피팅하지 않음). 모델 비교에서는 02c 파랑 · d043_start 주황, 두 모델이 같으면 한 세트와 `두 GPR의 제어점이 같습니다`를 표시합니다. 무용융 · 입력 오류 · 형상 검사 실패이면 표시하지 않습니다. ANN 비교의 `베지에 근사선`은 ANN이 추출한 경계에 사후 피팅한 시각화용 곡선이므로 GPR 제어점과 성격이 다릅니다.
- **입력 검증:** 예측은 매번 화면에 표시된 I · v · x 세 값을 함께 검사한 뒤, 세 값이 모두 유효할 때만 그 값으로 계산합니다. 빈칸, 숫자가 아닌 값, 범위 밖 값(I 150~250 A, v 75~125 mm/min, x 0~200 mm, 양 끝값 포함)이 하나라도 있으면 해당 입력에 경고를 표시하고 그래프와 표를 비웁니다. 다른 입력을 바꾸거나 화면을 전환해도 경고가 유지됩니다. 숫자창, 슬라이더, DOE 조건 선택(I · v만 바꾸고 x 유지), 저장 위치 버튼에 같은 검사를 적용합니다.
- 두 모델의 예측(용융 판정과 제어점)이 정확히 같으면 `이 위치에서 두 모델의 예측이 같습니다`, 무용융이면 모델별로 `무용융`을 표시합니다.

## 폴더

| 위치 | 내용 | GitHub Pages에 올림 |
|---|---|---|
| `site/` | 웹페이지 전체: `index.html`, `assets/`(app.js, gpr_pipeline.js, ann_pipeline.js, area_common.js, style.css), `data/`(models.js, ann_model.js, reference_sections.js, verification.js), `.nojekyll` (약 11 MB, 그중 팀원 ANN 데이터 6.9 MB) | **예 (이 폴더 안의 파일만)** |
| `tools/` | 모델 내보내기, JS–저장 결과 대조, 임의 입력 대조, 브라우저 점검 스크립트 (작성 환경 경로 기준의 작업 기록) | 아니요 |
| `verification/` | 대조 결과(`parity_summary.json`, `parity_report.csv`, `random_parity_summary.json`), 브라우저 점검(`browser_checks.csv`), 스크린샷 | 아니요 |
| `run_local.bat` | `site\index.html`을 기본 브라우저로 엶 | 아니요 |

## 로컬에서 열기

모든 데이터가 `<script>` 파일로 들어 있어 웹서버 없이 열립니다.

1. `run_local.bat`을 더블클릭하거나, `site\index.html`을 브라우저로 엽니다.
2. GitHub Pages와 같은 방식(http)으로 확인하려면:
   ```
   cd C:\Users\wngud\Desktop\Juhyeong\MethodsforDesignPractice\B_workspace\continuous_ivx\06_web_compare_02c_d043
   python -m http.server 8000 --directory site
   ```
   브라우저에서 `http://localhost:8000/`을 엽니다. 인터넷 연결은 필요 없습니다.

## GitHub Pages 배포 (검토 후 진행)

1. 저장소에 `site/` **안의 파일**(숨김 파일 `.nojekyll` 포함)을 루트 또는 `docs/`에 올립니다.
2. Settings → Pages → Deploy from a branch → `main`, `/ (root)` 또는 `/docs`.
3. 모든 경로가 상대 경로라 `https://<사용자명>.github.io/<저장소명>/` 하위 경로에서도 동작합니다.

## 모델 연결

| 구성 | 02c | d043_start | 출처 (sha256 앞 12자리) |
|---|---|---|---|
| 용융 판정 GPR (예측 Tmax − 1703 K ≥ 0 K) | 공통 | 공통 | `runs/run_20261130_011114_stage02` (f9371970a27d) |
| 시작부 GPR (x < 30 mm 예측; 실제 학습점 x: 02c 10~35 mm, d043_start 8~35 mm) | 02b 모델, Train 440행 | D043 추가 모델, Train 451행 | `runs/run_20261130_081157_stage02b_segmented` (8ae8dfa15b75) / `d043_train_experiment/runs/run_20261130_115742_start_d043` (60817f0e72c2) |
| 중앙부 V2-C (30~160 mm) | 공통 | 공통 | `02_surrogate_training_v2/runs/run_20261128_233039_stage2_v2` (d3e0133b2110) |
| 종료부 GPR (x > 160 mm) | 공통 | 공통 | `runs/run_20261130_081157_stage02b_segmented` (92ece4508749) |
| 연결 구간 20~30 / 160~168.5 mm | 제어점 선형보간 | 같은 규칙 (x = 20 끝점만 각자의 시작부 모델) | `runs/run_20261130_085537_stage02c_linear_cp/interpolation_rule.json` |

### 팀원 ANN

- `site/data/ann_model.js`: `ANN_Copy/index.html`(sha256 e70e0ab9dfba…)의 `const model={...}` 텍스트를 바꾸지 않고 그대로 옮긴 것(가중치, 입력 표준화, POD 평균·모드, x 349개 위치).
- `site/assets/ann_pipeline.js`: 원본의 `decode`, `layer`, `infer`, `controlPoints` 함수를 그대로 복사했습니다(원문 일치 검사 PASS). `infer`가 최고온도장을 복원하고 0~90° 65개 방향 이분법으로 **1703 K 용융 경계**를 추출합니다. 화면의 ANN 곡선은 이 경계입니다. `controlPoints`의 베지에 근사는 팀원 웹의 시각화용이므로 선택 표시로만 둡니다.
- ANN의 학습 데이터·분할 정보는 원본 페이지에 없어 학습 여부는 표시하지 않습니다. D043은 `d043_start`의 학습 조건이라는 안내를 유지합니다.

### 면적 A (공통 계산)

ANN · GPR · 열해석 세 경계에 같은 함수(`site/assets/area_common.js`)를 적용합니다: **오른쪽 반단면 경계점을 원점(y = 0, z = 0)으로 닫은 다각형의 넓이(shoelace) × 2** — 경계 · 중심선 · 표면으로 둘러싸인 영역을 양쪽 단면으로 넓힌 값입니다. 입력은 표시용으로 줄이기 전의 경계 좌표(ANN 65점, GPR 곡선 2001점, 열해석 등온선 저장 점 전체 정밀도)입니다.

원래 방식과의 관계(검증 결과): ANN의 원래 면적(부채꼴 삼각형 r_i·r_(i+1)·sin Δθ의 합), GPR의 원래 면적(2001점 곡선 다각형 × 2), 열해석 A_ref(등온선 반단면 다각형 × 2)는 모두 수식상 같은 다각형 넓이이고, 공통 계산값과의 차이는 각각 최대 4.8e-13 mm², 0, 4.0e-13 mm²입니다. 즉 세 면적의 차이는 계산식이 아니라 **경계 자체(추출·표현 방식과 점 개수)** 의 차이에서 옵니다. 표에는 공통 계산값을 `면적 A (공통 계산)`, 원래 값을 `면적 (모델 원래 방식)`으로 나눠 적었습니다.

### GPR

`site/assets/gpr_pipeline.js`는 저장된 Python 코드(`predict_bundle`, `predict_cp_segmented`의 blend, `predict_cp_linear`, `unpack`, `shape_validity`, 최종 용융 규칙)를 그대로 옮긴 것입니다. 모델 값은 joblib 파일의 sha256을 확인한 뒤 학습된 커널(ConstantKernel × ARD Matérn 3/2), 스케일된 학습 입력, `alpha_`, 입력·출력 StandardScaler를 꺼내 `site/data/models.js`에 넣었습니다.

## 검증 (2026-11-30)

| 항목 | 결과 |
|---|---|
| JS 계산 vs 저장된 4단계 평가 `row_predictions.csv` 2,360행 (Validation 590, 평가 9조건 531, D043 59 × 두 모델; x < 30 mm 640행, x ≥ 30 mm 1,720행) | PASS. 최대 차이: 제어점 1.0e-11 mm, W 1.2e-11 mm, D 8.7e-12 mm, A 1.2e-10 mm², 용융 여유 2.1e-9 K. 용융 판정 · 최종 상태 · 구간 · 형상 검사 · train box 불일치 0건 (`verification/parity_summary.json`) |
| JS 계산 vs 저장된 Python 예측 함수 + joblib 모델, 임의 입력 400점 (I 150~250, v 75~125, x 0~35와 0~200; 경계 x 0, 8, 9.3, 20, 25, 30, 160, 164, 168.5, 200 포함) | PASS. 최대 차이: 제어점 9.4e-12 mm, A 1.1e-10 mm², 용융 여유 1.2e-9 K. 형상 검사 결과와 연결 끝점 실패 불일치 0건 (`verification/random_parity_summary.json`) |
| 팀원 ANN (`verification/ann_summary.json`, `ann_reference_outputs_check.csv`) | 복사한 함수 = 원본 소스(공백 제외 일치). 원본 페이지 스크립트를 그대로 실행한 결과와 624개 입력(네 모서리 × x 6곳, 무작위 600)에서 W · D · A · 경계점 · 제어점 차이 0. `ANN_Copy/reference_outputs.json` 15개 기준값과 W · D · A 차이 0, 제어점 최대 5.3e-15 mm (저장 기준값은 대조에만 사용) |
| 공통 면적 | ANN 원래 면적 vs 공통 계산 최대 4.8e-13 mm²(624개 입력), GPR 곡선 면적 vs 공통 계산 0(1,248개 곡선), 열해석 A_ref vs 공통 계산 4.0e-13 mm²(2,336개 단면) |
| 브라우저 점검 3차 (베지에 제어점 추가, headless Chrome, `file://`) | 35/35 PASS (`verification/browser_checks.csv`, `verification/screenshots/`): 2차 항목 전체 재확인(첫 화면 네 버튼, 입력 검증 버그 순서 전류 251 → x 15 → 화면 전환, ANN 비교 세 선택지 등) + `베지에 제어점 표시` 기본값 꺼짐(02c · d043_start · 모델 비교 각각), 켜기 · 끄기, 표시한 P0~P3 = 곡선에 쓴 최종 제어점(unpack), 토글 전후 축 · 입력 · 결과표 동일, D043 x = 8 두 모델 다른 제어점(파랑 · 주황), x = 25 연결 구간 보간 후 최종 제어점(0.5 · 시작부(20) + 0.5 · V2-C(30)와 차이 0), x = 130 한 세트와 `두 GPR의 제어점이 같습니다`, x = 4 무용융 · I = 251 입력 오류 · 형상 검사 실패(선택 규칙에 실패 결과 입력) 때 미표시, ANN 비교에서 GPR 제어점 체크박스 숨김과 ANN 경계가 표면을 가로지르지 않음 |
| 브라우저 점검 2차 (ANN 비교 추가 시, headless Chrome, `file://`) | 26/26 PASS (`verification/browser_checks_v2_ann.csv`, `verification/screenshots/previous_v2_ann/`): 첫 화면 네 버튼, 기존 GPR 화면 · 모델 비교 · 입력 공유 · x = 130 '같습니다' · 무용융, 입력 검증 버그 순서(전류 251 → x 15 → 네 화면 전환에서 계속 숨김 → 전류 250으로 되돌리면 화면 값 250 / 81.1 / 15로 다시 계산), v 빈칸 · v 74.9 · x 200.1 · x 빈칸 · I 149.99 · x '1e', 범위 양 끝값, 슬라이더 · 저장 위치 버튼 · DOE 선택의 검증, ANN 비교 세 선택지(기본 02c)와 입력 · 축 유지, 네 곡선 겹침, D043 x = 8 · x = 130에서 표의 절대오차 = 페이지에서 계산한 예측값과 기준값의 절대차, DOE가 아닌 입력에서 기준 없이 예측(ANN 값 = reference_outputs.json), 베지에 근사선 분리, 축 범위 고정, GPR 표시값 vs 저장 평가 8단면 × 2모델, 콘솔 오류 없음 |
| 브라우저 점검 1차 (GPR만, 첫 버전) | 16/16 PASS (`verification/browser_checks_v1_gpr_only.csv`, `verification/screenshots/previous_v1_gpr_only/`): 첫 화면, 세 버튼, 입력 공유(02c에서 x = 15 → 모델 비교), 화면 전환 시 축 유지, 겹쳐 표시와 선 모양, 기준 단면, x = 130 mm '같습니다', x = 4 mm 무용융, 범위 밖 입력 미예측, 페이지 표시값 vs 저장 결과 10단면 × 2모델(x = 8~25 mm와 130 · 164 · 169 · 173 mm), 콘솔 오류 없음 |

- 저장 결과 대조는 사용자 PC(scikit-learn 1.8.0)에서 만든 평가 파일과의 비교입니다. 임의 입력 대조의 Python 쪽은 작성 환경(scikit-learn 1.9.1)에서 같은 joblib 모델을 불러 계산했습니다.
- 저장 결과 2,360행에는 형상 검사 실패나 연결 끝점 실패 사례가 없어, 이 실패 경로는 임의 입력 대조(형상 검사 결과 일치)로만 확인했습니다.

## 제약

- **입력 범위:** 모델 설정의 적용 범위 I 150~250 A, v 75~125 mm/min, x 0~200 mm만 예측합니다. 범위 밖 입력은 예측하지 않고 안내만 표시합니다. 범위 안이어도 형상 모델의 학습 데이터 범위(train box) 밖이면 표시합니다. 시작부 형상 GPR의 실제 학습점 x 범위는 **02c 10~35 mm, d043_start 8~35 mm**입니다(02b 계획의 학습 범위 0~35 mm 중 용융 · 피팅 성공 단면만 학습).
- **표시하지 않는 것:** 예측 표준편차 σ(내보낸 값에 Cholesky 행렬이 없고, 연결 구간은 원래 σ가 정의되지 않음).
- **열해석 기준 단면:** DOE 64조건의 저장된 위치에서만 있습니다(Train 36곳, Validation · Test 59곳). 저장된 1703 K 등온선 반단면 좌표(전체 정밀도)이며, 조회 자료이고 예측이 아닙니다. 그 밖의 입력에서도 세 모델의 예측은 표시되고, 오차 표만 생략됩니다.
- **ANN:** 원본과 같이 단면 격자가 y 0~10 mm · z 0~7.5 mm(0.5 mm 간격)이므로 경계도 이 범위 안에서만 추출됩니다. ANN의 폭 · 깊이(2·r(0°), r(90°))와 GPR의 폭 · 깊이(곡선 최대값), 열해석 W_code · D_code는 정의가 서로 달라 이 세 값의 오차는 원래 정의끼리 비교한 값입니다.
- **공개 범위:** `site/data/ann_model.js`는 팀원이 공개한 페이지의 모델 데이터를 그대로 담고 있습니다(팀원과 함께 공개 여부 확인). `site/data/models.js`에는 스케일러와 스케일된 학습 입력이 있어 Train (I, v, x)를 복원할 수 있고, `reference_sections.js`에는 Validation · Test 조건의 열해석 정답 단면이 들어 있습니다. 공개 저장소에 올리기 전에 팀과 공개 여부를 정하세요.
- 정답은 시뮬레이션 결과이며 실험 측정값이 아닙니다. 평가 9조건은 02c Test 결과를 본 뒤의 사후 비교 사례이고, D043은 d043_start의 학습 조건입니다.

기존 모델, 노트북, 평가 코드, 결과 파일과 `ANN_Copy`는 수정하지 않았습니다(`ANN_Copy`는 모델 데이터 복사와 기준값 대조를 위해 읽기만 함).
