# 결정과 근거 기록

[위키 검사기가 읽는 필드명과 상태값](SCHEMA.md)을 유지하고, 사람이 검토하는 내용은 한국어로 기록합니다.

<a id="ins-001--count-distinct-questions"></a>

## INS-001 · 서로 다른 문항만 세기

- Work ID: AFTER-1477
- Status: verified
- Before: 초기 초안은 최근에 틀린 시도 일정 개수를 참조했습니다.
- After: 같은 개념의 마지막 정답 이후 같은 오개념이 나온 서로 다른 문항을 셉니다. 같은 요청은 기존 결과를 돌려줍니다.
- Evidence: [로컬 실행 기록](../project/VERIFICATION.md) (source PLAN). 첫 오답과 동일 요청 재전송에는 카드가 없었고, 서로 다른 두 번째 문항이 조건을 충족했을 때 카드 한 건을 생성했습니다.
- Limit: 후보 동작 검증과 실제 학습 효과는 따로 확인합니다.

<a id="ins-002--retry-an-approved-write"></a>

## INS-002 · 승인한 저장 재시도

- Work ID: AFTER-1477
- Status: verified
- Before: 초기 계획은 내보내기 파일명을 고정하는 방식에 의존했습니다.
- After: 승인된 저장 작업을 기록하고 Markdown 내용을 고정합니다. 재시도에서 같은 파일을 찾으면 인정하고, 내용이 다르면 충돌로 보류합니다.
- Evidence: [SQLite 복구와 재생](../project/VERIFICATION.md) (source PLAN). 파일 쓰기 직후 완료 기록 실패를 재현했습니다. 별도 재시작 검사에서 CLI 재생과 새 브라우저도 저장된 승인을 복구했습니다.
- Limit: 초기 지원 환경은 로컬 파일시스템과 폐기용 합성 볼트입니다.

<a id="ins-003--authorize-browser-sessions"></a>

## INS-003 · 브라우저 세션 인증

- Work ID: AFTER-1477
- Status: verified
- Before: 최초 로컬 후보는 누구든 정적 페이지를 열면 브라우저 쓰기 세션을 발급했습니다.
- After: 같은 출처에서 세션을 요청해도 쓰기 키가 필요합니다. MCP 읽기 키로는 쓰기 세션을 열거나 내보내기를 재시도할 수 없습니다.
- Evidence: [인증과 새 탭 복구 검사](../project/VERIFICATION.md) (source PLAN). 읽기 전용 키는 거부됐고, 인증된 두 번째 세션에서 파일 하나를 복구했습니다.
- Limit: 단일 사용자 루프백 앱에서 확인했습니다. 호스팅 인증은 별도 설계가 필요합니다.

<a id="ins-004--apply-the-web-ui-rules"></a>

## INS-004 · 웹 화면 규칙 적용

- Work ID: AFTER-1477
- Status: verified
- Before: 시각 참고 자료 없이 화면을 만들었습니다. 저장과 거절의 비중이 달랐고, 드롭다운에 답안을 숨겼으며 상태는 카드 밖에 있고 단계 번호는 없었습니다.
- After: `apps/web`을 변경하기 전에 화면 규칙을 읽습니다. 저장과 거절은 같은 비중으로 두고 비교형 선택지는 라디오 버튼으로 펼칩니다. 질문에 답안 영역을 연결하고 상태는 해당 동작 아래에 두며 1~5단계를 번호로 표시합니다.
- Evidence: [웹 화면 규칙과 측정 결과](../project/UI-RULES.md) (source PLAN). 모의 API의 7개 화면에서 규칙 위반 합계가 19건에서 0건이 됐습니다.
- Limit: 모의 API와 로컬 Chrome에서 측정했습니다. 스크립트는 CI 밖에 있으며 실제 학습 효과는 측정하지 않았습니다.

<a id="ins-005--keep-the-learners-work-while-waiting-or-failing"></a>

## INS-005 · 대기하거나 실패해도 답안 유지

- Work ID: AFTER-1477
- Status: verified
- Before: 첫 응답 전까지 연결 양식이 잠깐 보였고, 모든 요청에 「불러오는 중입니다.」를 표시했습니다. 실패한 동일 요청을 다시 시도할 수 없었습니다.
- After: 첫 로딩에 화면 뼈대를 표시합니다. 누른 버튼에 동작 이름과 회전 표시를 붙이고, 실패하면 답안을 유지하며 같은 버튼을 재시도용으로 바꿉니다. 요청 ID를 재사용해 서버가 중복으로 기록하지 않도록 합니다.
- Evidence: [대기·실패·재시도 규칙](../project/UI-RULES.md) (source PLAN). 모의 API에서 상태 검사 8개를 모두 통과했고 화면 규칙 위반은 0건이었습니다.
- Limit: 해당 수치는 로컬 Chrome과 모의 API 기준입니다. 실제 백엔드 결과는 [통합 검증 기록](../project/VERIFICATION.md)에 있습니다. 화면 낭독기 안내는 미검증입니다.

<a id="ins-006--attach-public-access-to-the-selected-route"></a>

## INS-006 · 등록된 경로에 공개 여부 지정

- Work ID: COACH-GATE-1542
- Status: verified
- Before: HTTP 훅이 원래 요청 주소를 기준으로 GET의 공개 여부를 판정했습니다.
- After: 정적 리소스의 등록 경로에 인증 없는 GET을 명시적으로 허용합니다. 이 표시가 없는 GET 경로는 인증을 요구합니다.
- Evidence: [조회 보호와 통합 브라우저 검사](../project/VERIFICATION.md) (source PLAN). 수정 전 기본 인증 테스트가 실패했고 수정 후 통과했습니다. 브라우저·CLI·읽기 전용 MCP의 일반 경로도 통과했습니다.
- Limit: 단일 사용자 루프백 앱에서 확인했습니다. 당시 호스팅 CI·Git 이력 검사와 실제 볼트·모델 사용은 검증 범위 밖이었습니다. [이후 첫 커밋의 CI 기록](../project/VERIFICATION.md)

<a id="ins-007--align-transfer-input-and-publish-inspectable-evidence"></a>

## INS-007 · 답안 입력을 채점 방식에 맞추고 근거 공개

- Work ID: COACH-TRANSFER
- Status: verified
- Before: 전이 문제는 자유 답안을 받지만 서버는 고정 토큰과 비교합니다. 근거에는 제목과 리비전만 표시해 학습자가 원문 구절을 확인할 수 없습니다.
- After: 고정형 예제에 한국어 선택지를 표시하고 선택한 답안 ID를 보냅니다. 예측 제출 후 인용 리비전에 연결된 짧은 합성 발췌를 보여 줍니다.
- Evidence: [전이 문제 실서버 검증](raw/practice/transfer-options-2026-12-07.md) (source PRACTICE-OPTIONS), [발췌 공개와 버전 불일치 검증](raw/practice/evidence-release-2026-12-07.md) (source PRACTICE-EXCERPT).
- Limit: 선택지와 발췌는 합성 예제에서 확인했습니다. 실제 개인 볼트·모델은 연결하지 않았습니다.

<a id="pre-implementation-impact"></a>

### 구현 전 영향도

- [현재 정책](knowledge/practice.md), [기준 스펙](raw/practice/baseline-2026-12-07.md), [통합 QA](raw/practice/qa-2026-12-07.md)에서 자유 답안이 정규화된 뒤 준비된 토큰과 비교되는 동작을 확인했습니다.
- [웹 입력 양식](../../apps/web/src/main.ts)과 [CLI](../../apps/cli/src/main.ts)가 `POST /api/commands`로 제출합니다. [HTTP 어댑터](../../apps/backend/src/http.ts)는 요청을 검증하고, [Hub](../../packages/hub/src/index.ts)는 카드 단계를 진행시키며, [채점 로직](../../packages/practice/src/index.ts)은 준비된 답과 비교합니다. 기존 CLI의 `answer` 입력을 유지하고, [SQLite에서 읽은 기존 카드](../../apps/backend/src/sqlite.ts)에 새 필드가 없는 경우를 확인합니다.
- `GET /api/practice`와 명령 결과가 같은 카드 응답 변환을 거칩니다. [읽기 전용 MCP](../../apps/mcp-server/src/main.ts)도 이 상태를 전달합니다. 발췌를 제공할 때 두 HTTP 경로와 MCP를 확인하고 정답 키는 비공개로 유지합니다.
- 구현과 리뷰 뒤 후보 식별자, 실제 동작 차이, 검증 근거를 `raw`에 추가하고, 확인한 사항을 [현재 정책](knowledge/practice.md)에 반영합니다.

<a id="acceptance-to-verify-before-promotion"></a>

### 반영 전에 확인할 기준

- `after-approval`과 `before-interrupt`에 해당하는 선택지를 고르면 각 ID가 제출되고 기대한 정답·오답으로 채점됩니다. 기존 저장 카드와 기존 클라이언트도 확인합니다.
- 예측 전에는 인용 메타데이터를 제공하고 발췌·전이 문제·정답 키를 숨깁니다. 제출 뒤 같은 리비전의 승인된 발췌를 표시합니다. 리비전이 없거나 일치하지 않으면 발췌를 제공하지 않습니다.
- 목적과 초점(보이는 주 행동 1개), 근접성과 공통 영역(질문·선택지·제출), 연속성(단계 표시), 접근성(키보드·포커스·대비·누름 영역)을 실제 화면에서 측정합니다. [웹 화면 규칙](../project/UI-RULES.md)

<a id="ins-008--separate-source-evidence-and-current-policy"></a>

## INS-008 · 코드 근거와 현재 정책 구분

- Work ID: COACH-WIKI
- Status: verified
- Before: 결정과 출처는 위키에 있었으나, 현재 동작은 코드·화면 규칙·검증 보고서를 함께 읽어 재구성해야 했습니다.
- After: 전이 문제의 기준 스펙과 QA 관찰은 `raw`에, 현재 규칙은 `knowledge`에 정리했습니다. 개선안은 근거가 확인될 때까지 결정 기록의 제안으로 남깁니다.
- Evidence: [현재 학습 정책](knowledge/practice.md)과 [코드 기준 스펙](raw/practice/baseline-2026-12-07.md) (source LINE-WIKI).
- Limit: 현재는 로컬 Markdown과 수동 검토를 사용합니다. 코드 PR의 변경 스펙 자동 반영, 내용의 최신성 자동 검사, HTML·검색 색인 빌드는 아직 구성하지 않았습니다.

## INS-009 · 로컬 코치 브라우저 세션 유지

- Work ID: COACH-SESSION
- Status: verified
- Before: 같은 호스트의 두 로컬 코치에 연결하면 두 번째 연결이 첫 번째의 쿠키를 덮어써 답안 제출이 403으로 돌아올 수 있었습니다.
- After: 코치 포트별로 브라우저 세션을 유지하고, 요청이 거절되면 서버에서 이유를 확인할 수 있습니다.
- Evidence: [두 포트 및 재시작 HTTP 검증](raw/practice/session-403-2026-12-07.md) (source PRACTICE-SESSION).
- Limit: 과거에 한 차례 관찰된 403의 정확한 원인은 확인할 수 없습니다. 재시작 뒤 다시 연결하는 절차는 현재도 필요합니다.

## INS-010 · 학습 화면을 한국어로 정리하고 화면 회귀를 CI에서 검사

- Work ID: COACH-WEB
- Status: proposed
- Before: 첫 퀴즈에서 정답이 미리 선택돼 있었고, 예측 문제·해설·근거·저장 카드가 영어였습니다. 예측과 실제 로그를 비교할 수 없었고, 화면 규칙 검사는 저장소 밖에 있었습니다.
- After: 답을 미리 고르지 않고 고르기 전에는 제출을 비활성으로 둡니다. 학습 문장과 카드를 한국어로 표시합니다. 예측 직후에는 내 예측과 실제 로그를 비교하는 피드백 화면을 먼저 보여 주고, 전이 판정은 저장 결정 위에 표시합니다(Refero의 Brilliant·Duolingo 화면 참고). 화면 규칙 측정과 실패 뒤 같은 ID 재시도 검사를 `npm test`와 CI에서 실행합니다.
- Evidence: [웹 학습 화면 품질 개선 기록](raw/practice/web-quality-2026-12-07.md) (source PRACTICE-WEB).
- Limit: 코드 PR 리뷰와 스펙 PR 검토를 거친 뒤 현재 정책에 반영합니다. 학습 효과와 화면 낭독기 안내는 측정하지 않았습니다.

## INS-011 · 단계별 재생, Deep Agents 모의 초안, SQLite 초안 복구 통합

- Work ID: COACH-INTEGRATION
- Status: proposed
- Before: 예측 피드백은 실행 로그 전체를 한 번에 보여 줬습니다. 초안은 고정 문장으로만 만들었고, 초안 생성 중 서버가 종료되면 `COACHING_PENDING`이 남아 복구할 방법이 없었습니다. 다른 문항으로 바꿔도 이전에 고른 답이 남아 그대로 제출될 수 있었습니다.
- After: 피드백 화면에서 합성 실행 기록을 한 줄씩 재생합니다. `COACH_DRAFT_MODE=deep-agents-mock`에서는 Deep Agents가 합성 노트 읽기 도구를 실행하고, 같은 실행에서 읽은 출처만 인용합니다. 서버가 종료된 초안은 `COACHING_RECOVERABLE`로 표시되고 쓰기 키의 명시적 `retry-draft`로만 다시 만들어집니다. 문항을 바꾸면 답 선택이 초기화됩니다.
- Evidence: [통합 후보 기록](raw/practice/integration-2026-12-08.md) (source PRACTICE-INTEGRATION).
- Limit: 코드 PR 리뷰와 스펙 PR 검토를 거친 뒤 현재 정책에 반영합니다. 웹 복구 화면은 없고, 실제 모델 품질·비용과 화면 낭독기는 확인하지 않았습니다.
