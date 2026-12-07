# 변경 근거 · 전이 문제 선택지

- 기준 커밋: `f169ab79754a22ccca0784fff6ccba72de07e5d6`
- 영향 범위: 선택지 생성과 채점, 응답 계약, 웹 입력, 오래된 SQLite 초안
- 현재 규칙: [전이 문제 채점과 근거 공개](../../knowledge/practice.md)

## 확인한 동작

기존 합성 문항은 자유 입력을 받았지만 정해진 답안 토큰으로 채점했습니다. 새 카드의 전이 문제에서는 한국어 선택지 두 개를 표시하고, 웹이 선택한 ID를 기존 `answer` 필드로 보냅니다. 예측을 제출하기 전에는 선택지가 보이지 않습니다. 선택지 정보가 없는 이전 카드에는 기존 입력과 채점이 적용됩니다. 새 카드에서 등록되지 않은 ID를 보내면 같은 단계에 머뭅니다.

실제 로컬 백엔드에 연결한 브라우저에서 두 선택지를 별도 시나리오로 확인했습니다. `after-approval`은 정답으로 표시됐고 승인하면 Markdown 한 개를 저장했습니다. `before-interrupt`는 오답으로 표시됐고 거절하면 파일이 만들어지지 않았습니다. 390×844 화면에서 전이 문제는 질문과 주 버튼이 각각 하나였고, 버튼 아래 끝은 434px, 선택지 높이는 각각 46px였습니다. 키보드 포커스가 보였으며 첫 선택은 비어 있었습니다. 자동 테스트에서 이전 SQLite 초안과 HTTP 입력을 확인했습니다.

## 실행한 후보의 소스

| 파일 | SHA-256 |
| --- | --- |
| `packages/contracts/src/index.ts` | `0c03f2ac1ad1dabff26a0b9074182cb27fdb10bad369b1e9103eef9c4cc475c8` |
| `packages/hub/src/index.ts` | `d8f5db5f4692187238ee3f28cffbb6de7a80e987e6ca82ac613ff3593142b393` |
| `packages/workers/src/sample-draft.ts` | `8fd683b244088f79c052dd63d3993000fb9c28d3e6d9b398ada4bd2d5a8fd79c` |
| `apps/backend/src/http.ts` | `3a42429bf39529accd0aac3c712c699eed03b4832b00a961beeeef855fa22ef2` |
| `apps/web/src/main.ts` | `3b5ce9bd088a4b1f9426778a37fab37ef0d770878b022ae5702ee151ce294857` |
| `apps/web/static/coach.css` | `bc5ad9342f173d0e867a380921235338853fcb05db78bf3ebd9857dc36eea661` |

합성 자료와 폐기용 SQLite를 사용했습니다. 학습 효과와 화면 낭독기 동작은 이 실행에서 측정하지 않았습니다. 기초 관찰은 [기존 QA 기록](qa-2026-12-07.md)에 있습니다.
