# Aero Snap (Desktop) — Smoke Test Checklist

> 실행: `npm run tauri dev` → 아래 항목을 순서대로 ✓
>
> 4 Phase + 6 도메인 픽스 + Settings 리팩터링까지 모두 반영된 상태.
> 항목마다 **기대 동작 한 줄** + 작은 글씨로 **세부 확인 포인트**.

---

## A. Phase A — 키보드 우선

| # | 동작 | 기대 |
|---|---|---|
| A1 | 앱 시작 직후 ⌘F | Search 탭으로 점프 + 검색 input에 자동 focus + 기존 텍스트 selected |
| A2 | 검색창에 `2024` 타이핑 → ↓ | 첫 결과 row 선택 + input blur + accent 1.5px 인셋 ring 보임 |
| A3 | ↓ 5번 연속 | 5개 row 순서대로 selected, 화면 밖이면 자동 scroll into view |
| A4 | 최상단에서 한번 더 ↑ / 최하단에서 한번 더 ↓ | 그 자리에 머묾 (wrap-around 안 함) |
| A5 | 선택된 상태에서 ⌘C | 토스트 `Copied AD 2024-17-05` 1.8초 표시 + 실제 클립보드 검증 (다른 곳에 paste) |
| A6 | ⌘D | 토스트 `Added AD ... to favorites` + ⌘4 (Favorites)로 가서 들어있는지 확인 |
| A7 | 같은 AD에 ⌘D 다시 | 토스트 `Removed AD ... from favorites` + Favorites에서 사라짐 |
| A8 | ⌘1 ⌘2 ⌘3 ⌘4 ⌘5 | Search / 14 CFR / TCDS / Favorites / Collections 순서로 점프 |
| A9 | ⌘, | Settings 탭 |
| A10 | ⌘N | Collections 탭 |
| A11 | ⌘B | 좌측 list pane 즉시 collapse (« 버튼 자리에 » 표시) → 다시 ⌘B로 expand |
| A12 | input focused 상태에서 ↑ | 페이지 navigation 발동 안 함 (input 안에서 커서만) |

## B. Phase A — Recents

| # | 동작 | 기대 |
|---|---|---|
| B1 | AD 3개 차례로 detail 열어보기 | Search 탭 빈 상태로 가면 `Recent` 섹션에 가장 최근 것이 맨 위 |
| B2 | Recent 한 row에 마우스 우측 × 클릭 | 그 row만 제거 + 선택돼있었으면 detail pane도 비워짐 |
| B3 | Recent 헤더 `Clear` 클릭 | Tauri ask() 다이얼로그 떠야 함 (window.confirm 아님) → OK → 전체 비워짐 |
| B4 | Recent에서 ↑↓ | results와 동일하게 row 이동 (ping-pong 없음, 같은 row 1↔2 왕복 X) |
| B5 | Recent row 클릭 → 즉시 ↑↓ 누름 | 클릭한 row가 promoted 되어도 navigation 멈추지 않음 (stableRecents fix) |

## C. Phase B — Split / Resize / Collapse

| # | 동작 | 기대 |
|---|---|---|
| C1 | list-pane과 detail-pane 사이 6px 영역에 hover | divider 가운데 1px line이 accent로 표시 |
| C2 | 그 line drag → 우측으로 | list-pane 폭 늘어남, 280px 미만으로 안 줄고 520px 초과로 안 늘어남 |
| C3 | 앱 종료 → 다시 실행 | 마지막 drag 폭 그대로 복원 |
| C4 | 좌측 헤더 우측의 « 버튼 클릭 | list-pane이 visibility:hidden + grid 0px, detail이 전체 폭 |
| C5 | 우측 상단 » 버튼 클릭 | list-pane 다시 펴짐 |
| C6 | 우측 detail이 좌측 panes 위로 스크롤되는지 (긴 AD body) | scroll할 때 « 버튼이 따라 사라지지 않음 (.split 컨테이너 absolute) |

## D. Phase C — ⌘K Command Palette

| # | 동작 | 기대 |
|---|---|---|
| D1 | 어디서든 ⌘K | 600px wide, top 18vh 위치에 팔레트 떠오름 + input autoFocus |
| D2 | 빈 query 상태 | Recent 3 + Favorites 3 + Go to 6 + Actions 1 그룹 보임 |
| D3 | `boeing` 타이핑 (1글자) | AD 그룹은 안 보임 (≥ 2자 가드) |
| D4 | `bo` (2글자) | 150ms 후 AD 그룹에 최대 5개 결과 |
| D5 | `set` | "Settings" Go to 항목 fuzzy 매치 |
| D6 | `wind` 또는 `cfr` 또는 `fav` | 각각 14 CFR / Favorites Go to 매치 |
| D7 | ↑↓로 항목 선택 → Enter | AD: Search 탭 + 해당 AD 선택 / Go to: 탭 점프 |
| D8 | Esc | 팔레트 닫힘 (back to list) |
| D9 | 팔레트 열고 ↑↓ 두 번 | navigation 안 멈춤 (cmdk 가드 검증) |
| D10 | Actions → Toggle List Pane | ⌘B와 동일 효과 |

## E. Phase D — Native Menu Bar

| # | 동작 | 기대 |
|---|---|---|
| E1 | macOS 상단 메뉴바 보기 | Aero Snap / File / Edit / View / Window / Help 6개 메뉴 |
| E2 | Aero Snap → About | OS native About 다이얼로그 (앱 아이콘 + v1.0.0 + © Ryan) |
| E3 | Aero Snap → Preferences… (⌘,) | Settings 탭으로 점프 |
| E4 | File → New Search (⌘N) | Search 탭 + input focus |
| E5 | File → Open Command Palette… (⌘K) | 팔레트 열림 |
| E6 | View → 14 CFR (FAR) (⌘2) | FAR 탭 |
| E7 | View → Toggle List Pane (⌘B) | list collapse |
| E8 | View → Reset List Pane Width | 토스트 `List pane reset` + 폭 380px로 복원 + collapsed 풀림 |
| E9 | Help → How to Use… | Settings 탭 + How to Use 모달 자동 open |
| E10 | Help → Database Details… | Settings 탭 + Database 모달 |
| E11 | Help → FAA DRS (web) | 네이티브 브라우저로 drs.faa.gov 열림 |
| E12 | Help → Federal Register AD (web) | 네이티브 브라우저로 federalregister.gov/.../faa 열림 |
| E13 | Help → eCFR 14 CFR (web) | ecfr.gov/current/title-14 열림 |

## F. Phase D — Status Bar

| # | 동작 | 기대 |
|---|---|---|
| F1 | 앱 하단에 26px high 바 | 좌측 accent 닷 + `9,408 ADs · v1 · FAA Federal Register + DRS` |
| F2 | 우측 끝 | `Press ⌘K for commands` + kbd 스타일 박스 |
| F3 | 다크 테마로 변경 | 자동으로 어두운 톤으로 따라감 (var() 7테마 자동) |

## G. Settings — Tariff UK 패턴 (Help / Data / About)

| # | 동작 | 기대 |
|---|---|---|
| G1 | Settings 탭 진입 | rail에서 About 탭은 사라졌고 (Search/FAR/TCDS/Favorites/Collections/Settings 6개) |
| G2 | Appearance / Copy format / License 섹션 그대로 | 변경 없음 |
| G3 | **Help** 섹션 → `How to Use` 클릭 | 680px 모달 + 8개 섹션 (Search/Favorites/Recents/Export/Layout/Keyboard Shortcuts/Tips) |
| G4 | Keyboard Shortcuts 섹션 | 10개 항목, ⌘ 키가 hardware-key 메타포로 (border-bottom 2px) |
| G5 | **Data** 섹션 → `Database Details` 클릭 | Source / Coverage (count 자동 채워짐) / Included / Not Included / Update Cadence / Licence |
| G6 | **About** 섹션 → `About This App` 클릭 | 중앙 정렬 `Aero Snap` 헤더 + tagline + 7개 섹션 (Why / Free / Source / Privacy / Disclaimer / OSS) |
| G7 | About 모달의 OSS 섹션 | rusqlite, printpdf, React, Tauri, Inter 5개 행 |
| G8 | 어느 모달이든 Esc 키 | 닫힘 |
| G9 | 모달 backdrop 클릭 | 닫힘 |

## H. 검색 도메인 픽스 (T1, T5, T10, T16 등)

| # | 입력 모드 | 입력 | 기대 |
|---|---|---|---|
| H1 | AD # | `2024-17-05` | 정확히 1건 (`2024-17-05`) |
| H2 | AD # | `2024-7` | zero-pad 자동 보정 → `2024-07-*` 12건 |
| H3 | AD # | `2024-17-5` | `2024-17-05` 1건 |
| H4 | AD # | `2024` | 271건 |
| H5 | AD # | `2000-16-02R1` | revision suffix 그대로 매치 |
| H6 | Make/Model | `boeing 737` | 561건 (Boeing 737 전체) |
| H7 | Make/Model | `C172` | 9건 (C-prefix 자동 alias → `172`) |
| H8 | Make/Model | `C-172` | 9건 |
| H9 | ATA | `53` | 535건 (Fuselage) |
| H10 | ATA | `5` | 279건 (`05%` prefix 매치) |
| H11 | Full text | `corrosion` | 884건 |
| H12 | Full text | `landing gear` | 765건 (AND 두 단어) |
| H13 | Full text | `737-800` | `"737" AND "800"*` 토큰화 → 224건 (FTS5 syntax error 없음) |
| H14 | Full text | `EAD` | 96건 (약어 검색됨) |
| H15 | All | `43.13` | 결과 위에 14 CFR cross-reference 카드 표시 → 클릭하면 FAR 탭으로 점프 |

## I. UI 디테일

| # | 동작 | 기대 |
|---|---|---|
| I1 | Search 결과 row | accent 인셋 ring + ☆ 별 버튼 + ATA 배지 |
| I2 | FAR / TCDS row 시각 | Search row와 동일 padding/border (`code-row` 패턴 통일) |
| I3 | Collection detail row | search-row-wrap + minimal × 닫기 버튼 (별 버튼처럼) |
| I4 | Collection detail 헤더 | `Export ▾` 버튼 (PDF/CSV 메뉴) + `⋯` (Rename/Delete) 별도 분리 |
| I5 | TCDS / FAR / Search 탭의 mode chip | 균등 width grid (모든 칩 동일 너비) |
| I6 | 좁은 윈도우 (~640px) | chip이 wrap (모든 row의 chip은 여전히 동일 width) |
| I7 | Selected chip hover | accent 배경 유지 (이전엔 흰 배경+흰글자 사라지는 버그 있었음) |

## J. 데이터 통합

| # | 동작 | 기대 |
|---|---|---|
| J1 | Search → AD detail 열기 → 좌측 ⌘4 (Favorites) 이동 → ⌘1 다시 Search | 선택된 AD 유지됨 (selectedAd lift-up) |
| J2 | Search → query "boeing" → ⌘5 (Collections) → ⌘1 Search | "boeing" query + results 유지됨 |
| J3 | Collections → 한 컬렉션 열기 → 다른 탭 이동 → 다시 Collections | 그 컬렉션이 여전히 열려있음 (openCollectionId lift-up) |

---

## 발견된 이슈 작성용 (테스트 중 메모)

- [ ]
- [ ]
- [ ]
