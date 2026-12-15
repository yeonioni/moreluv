# 몰럽 패턴 스튜디오 (moreluv)

견종 체형 DB 기반 실측값 검증 + 반려견 맞춤 의류 패턴 자동 생성. 요구사항: [docs/PRD.md](docs/PRD.md)

## 실행

```bash
npm install
cp .env.example .env.local   # 값 채우기
npm run dev
```

1. 공유 Supabase SQL Editor에서 `../supabase-shared/supabase/migrations/00130_moreluv_tables.sql` 실행 (mlv_ 테이블 + Storage 버킷 `moreluv` + 측정 가이드 초안)
2. 로그인: 이름 + `STAFF_PASSWORD`
3. 견종 DB 화면에서 "개발용 시드 데이터 넣기" (실데이터 엑셀 이관 전까지)
4. 첫 주문 생성 시 PRD 부록 A 공식이 v1으로 자동 등록됨

`ANTHROPIC_API_KEY`가 없으면 판정 설명·재측정 안내문은 템플릿 문구로 나옵니다 (기능은 동일).

## 테스트

```bash
npm test                      # 엔진 단위 테스트 (DB 불필요)
# 통합 테스트 — 로컬 Supabase 에서만 (운영 DB 금지)
MLV_IT=1 npx vitest run flow.it
```

- `src/lib/sizing` — 엑셀 `size_table.xlsx` 시트 1의 8개 사이즈 × 40여 항목과 소수 둘째 자리까지 일치 검증
- `src/lib/pattern` — 외곽선 닫힘, 봉제 맞닿는 변(어깨·옆선) 길이 일치, 시접 1cm 오프셋
- `src/lib/pdf` — A4 분할 장수/크기, A1, 플로터 롤

**매 배포마다**: A4 PDF 인쇄 → 10cm 사각형을 자로 재서 확인 (PRD §6).

## 구조

| 경로 | 내용 |
|---|---|
| `src/lib/sizing` | 사이즈 공식 엔진 — 공식은 JSON 룰 테이블(`rules.ts`)+안전한 수식 평가기, DB에 버전 저장 |
| `src/lib/validation` | F2 검증 — z-score(체중 정규화), 비율, 체중-사이즈 정합성, 보정 추천값. 숫자 판정은 여기서만 |
| `src/lib/pattern` | 티셔츠 등판·배판 파라메트릭 정의(부록 B) → 시접 → 도면 프리미티브 → SVG |
| `src/lib/pdf` | 같은 프리미티브로 1:1 실척 PDF (A4 분할+조립 안내 / A1·A0 / 롤) |
| `src/lib/server` | Supabase 접근(service_role, 서버 전용), 세션, Claude API(설명·안내문만) |
| `src/app/(studio)` | 내부 작업 화면 S2~S10, S12 |
| `src/app/m/[token]` | 보호자 측정 마법사 S11 (로그인 없음, 모바일) |
| `docs/drafting_ref` | 대표님 티셔츠 제도 그림 16장 (원래 `reference/`) |

## 대표님 확인 전 임시로 정한 값 (§9)

| 항목 | 임시 결정 | 근거 |
|---|---|---|
| Q2 엑셀 "맞춤" 행 | 공식의 상수항으로 해석 (입력 0일 때 값과 정확히 일치) | 예: AH=N/4+1 → 1, AQ=AN×0.7 → 0.35 |
| Q3 올인원 등길이 | **B×1.06** (머리글은 ×1.05지만 실제 셀 수식은 `=D*1.06`) | 엑셀 셀 수식 |
| Q10 목표 어깨선 | 사이즈표 값을 가슴둘레로 선형 보간 | 사이즈표 값과 일치 |
| Q14-1,2 h₁·h₂ | AJ 등목점(N/8) | 그림 15·16 실측 2.76 ≈ 2.75 |
| Q14-2 h₃ | AG (어깨 아래 이동) | 등판·배판 어깨선 길이가 같아야 봉제됨 (그림상 1.81) |
| Q14-3 밑단 곡선 | 끝점 2cm, 구분선 위 (AN−AU, B×0.6) 통과 | 그림 15 표시점 14.4cm |
| Q14-4 등판 옆선 | 겨드랑이점 → (AN−AU, AS) → (AN, AS)로 배판과 연결, 그 아래는 밑단 곡선 | 봉제 길이 일치 |
| Q14-6 노란 삼각형 | 골선(접어서 재단)으로 처리 | |
| 앞다리 체형 | 좁음→AQ, 넓음→AR을 구분선(등판폭) 위치로 사용, 미지정 시 AN−AU | AQ·AR·AN−AU가 각각 AN의 0.7·0.63·0.667배 |
| Q5 모질 보정 | 0cm (장모·이중모가 크게 나오면 "털 포함 가능성" 안내만) | 설정 화면에서 수정 |

h₁·h₂·h₃·밑단 값은 공식·설정 화면의 `pattern_params`에서 수정 가능. S 패턴 출력물을 대표님 기존 패턴지에 겹쳐 5mm 이내인지 확인 필요.
