# 내부 스튜디오 UI 기준 (S2~S12)

보호자 화면(`/m/*`)은 PRD §5.1 브랜드 톤 100%(알약 버튼, 파스텔 카드). 이 문서는 **내부 작업 화면** 기준.

## 원칙
1. **카드 대신 여백과 구분선.** 섹션은 `<Section>`(제목 + 내용, 섹션 사이 `border-t` + 32px). 테두리 박스는 실제 "물체"에만: 패턴 도면 미리보기, 입력 패널, 표.
2. **박스 중첩 금지.** 박스 안에 또 둥근 박스를 넣지 않는다. 보조 정보는 `border-l-2` 인용 블록이나 회색 글자로.
3. **색은 드물게.** `primary`는 주요 버튼 1개, 현재 메뉴 표시, 포커스 링에만. 판정색(ok/warn/bad)은 점·아이콘·글자에만, 넓은 배경으로 쓰지 않는다.
4. **위계는 타이포로.** 페이지 제목 20px semibold → 섹션 제목 14px semibold → 본문 14px → 보조 13px muted → 라벨 12px muted. 페이지 설명 문장은 넣지 않는다.
5. **여백은 4/8 배수.** Tailwind 1·2·3·4·6·8·10·12 (4~48px)만. 1.5/2.5/3.5 금지.
6. **모서리**: 버튼·입력·세그먼트 8px(`rounded-lg`), 배지 6px(`rounded-md`), 큰 프레임 12px(`rounded-xl`). 알약 금지(보호자 화면 제외).
7. **상태 표현**: 버튼은 hover(배경 한 단계), focus-visible(2px primary 링, offset 2), disabled(40% 투명). 표 행은 hover 배경. 빈 상태는 `<EmptyState icon title desc action>`.
8. **그림자 없음.** 떠 있는 요소(드롭다운·드로어)만 `shadow-lg`, 나머지는 구분선.
9. **다크모드**: `.studio` 범위에서 `prefers-color-scheme: dark` 시 토큰만 교체. 배경 #161416(순수 검정 금지). 하드코딩 색(`bg-white`, `#fff`) 대신 토큰(`bg-surface`) 사용. 패턴 도면(종이)은 흰색 유지.

## 토큰 (globals.css)
| 토큰 | 라이트 | 다크 | 용도 |
|---|---|---|---|
| `canvas` | #FAF9F8 | #161416 | 페이지 배경 |
| `sidebar` | #F4F2F1 | #1B191B | 사이드바 |
| `surface` | #FFFFFF | #211E21 | 입력·표·프레임 |
| `subtle` | #F4F2F1 | #29262A | 표 머리, hover |
| `line` | #E8E4E2 | #322E32 | 구분선 |
| `line-strong` | #D6D0CE | #46414A | 입력 테두리 |
| `ink` / `ink-soft` / `muted` | #2B2829 / #5E595A / #8E8889 | #EEEAEB / #BDB7B9 / #8C8688 | 글자 3단계 |
| `primary` / `primary-soft` | #A24D6B / #F6E9EE | #D98AA7 / #3A2430 | 강조 / 선택 배경 |

## 공용 컴포넌트 (`src/components/ui`)
`Button`(primary/secondary/ghost/danger, sm/md/lg) · `Input` `NumInput` `Select` `Textarea` · `Segmented`(=Chips) · `Section` · `PageHeader` · `StatusDot` · `GradeBadge` · `Badge` · `EmptyState` · `Card`(프레임용, 남용 금지) · `Note`(border-l 인용)
