---
title: 단계별 재생, Deep Agents 모의 초안, SQLite 복구 통합 기록
doc_type: raw_observation
captured_at: 2026-12-08
---

# 통합 후보 기록 (2026-12-08)

[웹 학습 화면 품질 개선](web-quality-2026-12-07.md) 위에 네 가지 변경을 합친 로컬 후보의 기록입니다. 모든 검증은 합성 자료, 임시 SQLite와 출력 폴더, 고정 응답 모의 모델로 했습니다. 실제 모델 제공자와 추적 서비스는 호출하지 않았습니다.

- Git 기준: `838c68d9ccf32f206c7c23ced5ae52087bf2a40b`
- 웹 화면 변경의 기준: `feat/web-quality` `8373e57053572c374fbf6f6a969dc723c58cebe8`
- 후보 소스 66개 파일의 내용·실행 권한 목록 SHA-256: `5a906e8594d909f64805ff6f9d364764ff02bff171460135a8f48267df9ab12e`
- 기준→후보 diff SHA-256: `c8612064dd0b8585c7b501ac3792ab77df01c3f18841f5fa2d0108d69cbc9d55`

## 변경

| 구분 | 내용 | 주요 파일 |
| --- | --- | --- |
| 예측 결과의 단계별 재생 | 예측 직후 피드백 화면에서 「합성 기록 재생 · 승인 노드」를 한 줄씩 진행합니다. 멈춘 줄, 재개된 줄, 실행된 줄을 글자 표지로도 구분합니다. 재생 버튼은 Enter 뒤에도 초점을 유지하고, 새로고침하면 멈춘 줄로 돌아옵니다. | [웹 화면](../../../../apps/web/src/main.ts), [화면 스타일](../../../../apps/web/static/coach.css) |
| Deep Agents 모의 초안 | `COACH_DRAFT_MODE=deep-agents-mock`일 때만 Deep Agents SDK가 합성 노트 읽기 도구 `read_practice_note`를 실행합니다. 모델 응답은 고정이며, 인용 ID와 리비전은 같은 실행의 도구 결과와 일치해야 합니다. 기본 모드는 SDK 없이 기존 고정 초안을 만듭니다. | [Deep Agents 초안](../../../../packages/workers/src/deep-agent-draft.ts), [합성 초안](../../../../packages/workers/src/sample-draft.ts) |
| SQLite 초안 복구 | 원래 시도, 작업을 맡은 서버, 복구 리비전을 SQLite에 저장합니다. 초안 생성 중 서버가 종료되면 재시작 뒤 `COACHING_RECOVERABLE`이 되고, 쓰기 키가 있는 `retry-draft <attemptId> <revision>`만 작업을 다시 시작합니다. 조회와 일반 재전송은 Worker를 실행하지 않습니다. | [백엔드](../../../../apps/backend/src/main.ts), [HTTP 어댑터](../../../../apps/backend/src/http.ts), [Hub](../../../../packages/hub/src/index.ts), [CLI](../../../../apps/cli/src/main.ts) |
| 통합 충돌 해결 | 복구 변경의 초안 Worker 구조를 유지하고, 한국어 「중단과 재개」 절의 제목·발췌·질문·해설을 넣었습니다. 영문 절을 찾던 상태로는 초안이 만들어지지 않았습니다. | [합성 초안](../../../../packages/workers/src/sample-draft.ts), [통합 회귀 테스트](../../../../packages/workers/test/integrated-draft.test.ts) |
| 문항 전환 시 답 초기화 | 다른 문항으로 바꾸면 이전에 고른 답과 임시 답을 함께 비웁니다. 새 답을 고르기 전에는 제출이 비활성입니다. 같은 문항의 전송 실패 뒤 재시도는 선택과 요청 ID를 유지합니다. | [웹 화면](../../../../apps/web/src/main.ts), [화면 자동 검사](../../../../scripts/web-ui.test.mjs) |

## 검증

| 항목 | 결과 |
| --- | --- |
| 통합 회귀 테스트 | 충돌을 복구 변경 쪽으로만 해결하면 8개 중 6개 실패, 한국어 절로 해결한 뒤 8/8 통과 |
| 문항 전환 화면 검사 | 수정 전 1개 실패(다른 문항에서 체크된 답 1개), 수정 뒤 8/8 통과 |
| 깨끗한 소스 ZIP에서 `npm ci --ignore-scripts`, `npm run ci:local` | Node.js 24.21.0, 테스트 49/49 통과, 실패·건너뜀 0, Gitleaks 파일 검사 탐지 0 |
| CLI 모의 모드 | 첫 오답 `ATTEMPT_RECORDED`와 도구 호출 0회. 두 번째 오답 `COACHING_READY`, SDK `read_practice_note` 1회, 카드 1건. 인용 `synthetic-interrupt-resume:96f339230d1c`가 도구 결과와 일치. 추적과 외부 연결 시도 0회 |
| CLI 기본 모드 | SDK 도구 0회, 같은 인용과 발췌 |
| 실제 SQLite 강제 종료와 복구 | 예약 직후와 복구 도중 `SIGKILL`. 재시작 뒤 조회·재전송은 Worker 0회, 읽기 키 쓰기 `403`, 바뀐 답 `409 ATTEMPT_CONFLICT`, 이전 리비전 `409 STALE_DRAFT_RETRY`. 유효한 복구는 Worker 1회와 카드 1건. 승인 분기 Markdown 1개, 거절 분기 0개 |
| 웹 API, CLI, 읽기 전용 MCP 공개 범위 | 모든 단계에서 세 응답이 같음. 예측 전 발췌·해설·기대 로그·전이 문제·정답 0개, 전이 정답은 끝까지 비공개. MCP 도구는 `get_coach_status` 하나(`readOnlyHint: true`) |
| 실제 앱 브라우저 390×844, 1280×900 (모의·기본) | 가로 넘침 0px, 대비 미달·44px 미만 누름 영역 0개, 채운 버튼 1개 이하, 저장 선택지 면적비 1.00, 상태 문구와 버튼 간격 12px. 「전이 문제 풀기」 아래 끝은 모바일 731~806px, 데스크톱 808px |

## 한계

- 웹에는 `COACHING_RECOVERABLE` 안내와 복구 버튼이 없습니다. 복구는 CLI와 HTTP로만 할 수 있습니다. 웹에 넣으려면 화면 방향 선택을 먼저 거쳐야 합니다.
- 앞 문항의 전송이 실패한 상태에서 문항을 바꾸면 새 문항의 비활성 버튼 아래에 앞 문항의 「다시 시도」 문구가 남을 수 있습니다(낮음, 코드 경로 리뷰로 확인, 실행 재현 없음). 새 답을 고르기 전에는 추가 전송이 막힙니다.
- 강제 종료는 읽기 도구 실행 전 시점에서만 검증했습니다. 운영체제가 이전 프로세스 ID를 재사용하면 대기 상태가 유지될 수 있습니다.
- 실제 모델의 해설 품질과 비용, 화면 낭독기, 실제 학습자 효과, 호스팅 CI는 이 기록에서 확인하지 않았습니다.
