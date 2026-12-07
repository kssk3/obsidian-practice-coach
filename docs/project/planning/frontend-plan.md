# Obsidian Practice Coach — 프런트엔드 계획 (Mars)

> 작성 2026-12-07 · 프런트엔드 착수 전 계획 기록
>
> 아래 기술과 구조는 당시 제안이다. 현재 화면은 표준 DOM과 TypeScript를 쓰고 저장소 루트의 TypeScript 빌드로 컴파일한다. [현재 화면 규칙](../UI-RULES.md) · [실행·검증 기록](../VERIFICATION.md)
> 같은 폴더의 `scope-obsidian-practice-coach.md`(범위), `PLAN-CHANGE-REVIEW.md`(구조·검증)를 전제로, **브라우저 화면(`apps/web`)만** 자세히 다룬다. 백엔드·MCP·보안 세부는 각 담당 문서를 따른다.

## 0. 먼저 정할 것 (두 문서가 서로 다름)

| 항목 | scope 문서 | change-review 문서 | 프런트 제안 |
|---|---|---|---|
| 폴더 이름 | `apps/web` | `apps/frontend` | **`apps/web`** (CLI·MCP와 구분되는 웹 진입점) |
| 화면 기술 | React + Vite | Vite + 표준 DOM | **Vite + TypeScript DOM**. 화면 상태가 6개 안팎이고, 음성 메일 프런트에서 같은 방식으로 테스트 98개를 운영해 봤다. 화면이 10개를 넘거나 상태 공유가 복잡해지면 그때 React로 바꾼다 (결정 기록을 wiki에 남김) |
| 브라우저 화면을 1차에 넣을지 | CLI 먼저, 브라우저는 그다음 | 같음 | 같음. 단, **프런트는 Mock API로 병행 개발**해서 CLI 완료를 기다리지 않는다 |

아래 내용은 세 가지 선택을 확정하기 전에 검토한 제안이다.

## 1. 화면이 하는 일 (사용자 흐름)

```mermaid
stateDiagram-v2
  [*] --> Quiz: 퀴즈 풀기 / 기록 재생
  Quiz --> Silent: 첫 실수·다른 실수·정답
  Silent --> Quiz
  Quiz --> Hold: 근거 없음·인용 불일치
  Quiz --> Predict: 같은 실수 2회 → 카드 도착
  Predict --> Reveal: 예측 제출 (서버가 수락)
  Reveal --> Transfer: 설명·실행 명령 확인
  Transfer --> Preview: 새 질문 답 제출
  Preview --> Exported: 승인 (노트 1개)
  Preview --> Closed: 거절 (노트 0개)
  Hold --> Quiz
```

- 화면은 **판단하지 않는다.** 채점, 카드 자격, 정답 공개 시점, 승인 유효성은 모두 백엔드가 정하고, 화면은 받은 상태를 그린다.
- `Silent`도 화면에 보인다: "아직 카드 없음 · 같은 개념에서 1번 틀림" 처럼 **왜 조용한지** 이유 코드를 글로 표시한다 (대회 요구: 개입·침묵·보류의 근거).

## 2. 모듈 구조 — 헥사고날 + hub/worker와의 관계

```
apps/web/src/
  domain/        화면 규칙만. 외부 import 0
    CoachView.ts       상태·이유 코드 → 사람이 읽는 문구
    StepOrder.ts       단계 순서(Quiz < Predict < Reveal < Transfer < Preview). 뒤로 가는 응답 거부
  application/
    ports.ts           CoachApi 인터페이스 (submitAttempt, recordPrediction, answerTransfer, decideExport, status)
    CoachService.ts    입력 확인 후 포트 호출
    LatestRequest.ts   "가장 최근 요청만 화면을 바꾼다" 번호표 (음성 메일의 historySeq를 처음부터 모듈로)
  adapters/
    http/CoachHttpApi.ts   fetch + packages/contracts의 Zod 스키마로 응답 검증
    mock/MockCoachApi.ts   고정 시나리오 (모델·서버 호출 0회)
  ui/              상태별 render 함수. textContent만 사용
  main.ts          조립 지점 (HTTP 또는 Mock 선택)
```

**의존 방향:** `ui → application → domain`, `adapters → application(ports)`. domain은 아무것도 import하지 않는다.

**hub/worker와의 관계:** 프런트는 hub도 worker도 모른다. 아는 것은 `packages/contracts`의 **공개 HTTP 계약 하나**뿐이다. 그래서 백엔드에서 worker를 바꾸거나 나눠도 화면 코드는 바뀌지 않는다. 이걸 import 규칙으로 강제한다 (6절).

## 3. TDD 작업 단위 (RED 테스트 이름 먼저)

모든 단위는 **Mock API**로 돈다. 실제 모델·Gemini·Deep Agents 호출 0회.

| # | 먼저 실패시킬 테스트 | 끝나면 되는 것 |
|---|---|---|
| FE-1 | `contracts 스키마에 안 맞는 응답은 화면에 그리지 않고 "서버 응답 형식 오류"를 보인다` | HTTP 어댑터 + Zod 검증 |
| FE-2 | `예측 제출 전 응답에는 explanation·answer 필드가 없다` (계약 테스트) + `화면에 정답 문구가 없다` | 정답 비공개 보장 (서버·화면 이중) |
| FE-3 | `침묵 이유 코드마다 다른 문구가 나온다` | Silent / Hold 표시 |
| FE-4 | `예측 → 설명 → 새 질문 순서로만 진행되고, 늦게 온 이전 단계 응답은 무시된다` | StepOrder + LatestRequest |
| FE-5 | `같은 예측을 두 번 눌러도 요청은 1번, 결과는 1개` | 버튼 잠금 + 같은 eventId 재사용 |
| FE-6 | `승인 화면에서 draft 번호가 바뀌면 승인 버튼 대신 "카드가 바뀌었어요, 다시 확인" 표시` | 오래된 승인 방지 |
| FE-7 | `거절 후에는 노트 미리보기가 사라지고 Closed 이유가 남는다` | 거절 흐름 |
| FE-8 | `429·503은 "잠시 후 다시", 자동 재시도 없음` | 오류 표시 |
| FE-9 | `domain·application이 adapters·ui·SDK를 import하면 실패` | 구조 테스트 |

각 단위: RED(실패 확인) → GREEN(최소 구현) → REFACTOR(아래 코드 검토 기준) → wiki 한 줄.

## 4. 불필요한 코드의 검토 기준

음성 메일 프런트 리팩토링에서 실제로 발견한 중복과 불필요한 코드을 기준으로 삼는다.

| 실제로 나온 것 | 막는 도구·규칙 |
|---|---|
| 같은 검사 코드·오류 문구 3번 복붙 | `jscpd` 중복 임계값 (예: 3% 초과 시 실패) |
| `x!` 강제 단언, 경계에서 `as` 캐스팅 | ESLint `@typescript-eslint/no-non-null-assertion`, `consistent-type-assertions` |
| 안 쓰는 export·파일 | `knip` |
| `error instanceof Error ? ...` 4번 반복 | jscpd + 리뷰 체크리스트 |
| 코드를 그대로 읽어 주는 주석 | 리뷰 체크리스트: "주석은 왜만" |
| 날짜 검사가 예외를 던져 "알 수 없는 오류" 표시 | 경계값 테스트 의무 (없는 달·빈 값·최대 길이) |

리뷰 단계: 작업 단위마다 다른 리뷰어(Change Reviewer)가 위 표 + 점수표로 평가하고, 지적은 다음 단위 전에 처리한다.

## 5. 화면 품질 — 만들기 전에 고르고, 만든 뒤에 잰다

게슈탈트 인사이트 「게슈탈트 원리를 측정 가능한 화면 규칙으로 바꾸기」를 계획 단계에서 읽고 적용 행을 골랐다.

| 원리 | 이 화면에서 | 재는 법 |
|---|---|---|
| 목적 | 상태마다 주 행동 1개 (예측 제출 / 답 제출 / 승인) | 900px 화면 안에 주 행동이 보이는지 |
| 근접성 | 질문·예측 입력·오류 문구는 붙이고 다음 묶음과 띄움 | 간격 비율 ≥ 2 |
| 유사성 | 채운 버튼은 동시에 1개. 승인·거절은 같은 크기 (거짓 위계 금지) | 채운 버튼 수 = 1 |
| 공통 영역 | 질문+입력+버튼 한 상자. "근거 노트"는 다른 모양의 상자 | 배경·테두리 다름 |
| 연결성 | 초기 제안은 1 퀴즈 → 2 예측 → 3 설명 → 4 전이 문제 → 5 저장. 실제 화면의 단계는 [웹 화면 규칙](../UI-RULES.md)에 기록한다. | 단계 번호 표시 |
| 접근성 | 대비 4.5:1, 터치 44px, Tab 순서 = 화면 순서, 상태를 색+글자로 | 측정 스크립트 |
| 폐쇄성 | 해당 없음 (가로 스크롤 목록 없음) | — |

음성 메일에서 쓴 측정 스크립트를 재사용해 6개 상태(Quiz, Silent, Predict, Reveal, Preview, Hold)를 잰다.

## 6. CI — 프런트가 통과해야 할 것

```
npm run typecheck   # tsc --noEmit, strict
npm run lint        # ESLint + typescript-eslint strict + import 경계 규칙
npm run test        # vitest + happy-dom, Mock API만
npm run build       # vite build
npx knip            # 안 쓰는 코드
npx jscpd src       # 중복
gitleaks detect     # 저장소 전체 + gitleaks dir apps/web/dist (빌드 결과물)
```

- **import 경계**: 음성 메일의 `architecture.test.ts`는 정규식이라 동적 import·경로 별칭을 놓친다. 이번에는 `dependency-cruiser`(또는 `eslint-plugin-boundaries`)로 실제 해석된 경로를 검사한다.
- **빌드 결과물 검사**: Vite는 `VITE_`로 시작하는 환경 변수를 번들에 그대로 넣는다. 그래서 `.env`뿐 아니라 **`dist/`도 gitleaks로 검사**하고, 프런트에는 `VITE_API_BASE` 외 변수를 두지 않는다.

## 7. LLM-wiki · 인사이트-라인 (프런트 몫)

```
wiki/
  frontend/
    decisions.md      결정 1줄 + 이유 + 날짜 (예: React 대신 DOM)
    insight-lines.md  인사이트 → 근거(테스트 이름·커밋) → 적용 위치
```

한 줄 형식:
`[2026-12-0x] 늦게 온 응답은 출발 번호로 판단한다 → test: FE-4 "늦게 온 이전 단계 응답은 무시" @커밋 → apps/web/src/application/LatestRequest.ts`

작업 단위가 끝날 때마다 한 줄을 추가하고, 근거 링크가 없는 줄은 CI의 wiki 검사에서 실패시킨다 (형식 검사만, 내용 판단은 리뷰).

## 8. 작업 계획의 변경 전후

| # | 변경 전 · 초기 계획 또는 이전 프로젝트 | 변경 후 · 당시 제안 | 이유 |
|---|---|---|---|
| 1 | 브라우저 화면은 CLI 이후로 미룸 → 화면은 마지막에 몰아서 | **Mock API로 1주차부터 병행**. 계약(`packages/contracts`)만 먼저 고정 | 음성 메일에서도 Mock 병행으로 모델 사용량 0회에 화면 검증을 끝냈다 |
| 2 | 늦은 응답 처리는 버그가 난 뒤 8단계에 추가 (`historySeq`) | **FE-4로 처음부터 테스트 먼저** | 같은 문제를 다시 고치지 않기 |
| 3 | 정답 비공개는 "화면에서 질문을 먼저 보여 준다"는 UI 규칙 | **서버가 예측 전 응답에서 정답 필드를 빼고**, 계약 테스트로 확인 (FE-2) | 화면만 가리면 개발자 도구로 정답이 보인다 |
| 4 | `thread_id` 정규식을 프런트·백엔드에 각각 복사 | **Zod 스키마 하나를 `packages/contracts`에서 공유** | 규칙이 어긋나 128자 버그가 났던 경험 |
| 5 | 구조 검사는 정규식 테스트 | **dependency-cruiser**로 실제 해석 경로 검사 | 별칭·동적 import 누락 방지 |
| 6 | CI에 typecheck·test·build만 (lint 없음) | **lint + knip + jscpd + gitleaks(저장소 + dist)** 추가 | 자동 검사를 보완해 리뷰는 동작 판단에 집중 |
| 7 | 게슈탈트 측정은 화면 완성 후 | **계획에서 적용 행을 고르고**(5절), 상태별 측정을 작업 단위 완료 조건에 넣음 | AS IS에서 강조 버튼 3개가 남았던 경험 |
| 8 | 인사이트는 프로젝트 끝에 회고 노트로 | **작업 단위마다 근거 링크 달린 한 줄** (7절) | 근거 없는 인사이트는 다시 쓰기 어렵다 |
| 9 | 두 계획 문서가 폴더명·기술을 다르게 씀 | **0절에서 한 번 결정**, wiki `decisions.md`에 기록 | 구현 중 혼선 방지 |

## 9. 확인한 것 / 못 한 것

- 확인: 첨부 계획, 이 폴더의 두 계획 문서, 음성 메일 프런트의 구조 테스트·스크립트(lint 없음), 게슈탈트 인사이트, 이 컴퓨터의 `gitleaks` 설치(`/opt/homebrew/bin/gitleaks`).
- 못 한 것: 패키지 설치·버전 호환, CI 실제 실행, 화면 구현과 측정. 위 항목은 초안 작성 당시 미검증 내용이다. 이후 실제 검증은 [실행·검증 기록](../VERIFICATION.md)에서 확인한다.
