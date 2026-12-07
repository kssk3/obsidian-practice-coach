# 변경 근거 · 예측 제출 뒤 발췌 공개

- 기준 커밋: `f169ab79754a22ccca0784fff6ccba72de07e5d6`
- 영향 범위: HTTP 카드 응답, 웹 근거 영역, 조회 전용 MCP와 CLI
- 현재 규칙: [전이 문제 채점과 근거 공개](../../knowledge/practice.md)

## 확인한 동작

예측 제출 전에는 출처 ID·제목·리비전만 보입니다. 예측을 제출한 뒤 HTTP 카드 응답을 만들 때 실제 합성 자료를 확인합니다. 출처 ID와 전체 리비전이 일치하면 인용했던 절의 승인된 한 문장을 보냅니다. 출처를 읽지 못하거나 파일이 바뀌면 메타데이터만 보냅니다. 예측 응답을 다시 요청해도 같은 검사를 합니다.

실제 브라우저에서 예측 전 인용의 제목과 짧은 리비전을 볼 수 있고, 제출 뒤 근거 영역에 한 문장이 표시되는 것을 확인했습니다. 빌드한 CLI와 공식 SDK의 MCP 클라이언트로도 같은 공개 범위를 확인했습니다. 폐기용 사본에서 원본 절의 리비전만 바꾸거나 파일이 없을 때 저장된 카드의 응답에서 발췌가 빠졌습니다. 기존 합성 자료를 되돌린 뒤에는 같은 인용이 다시 표시됐습니다.

## 실행한 후보의 소스

| 파일 | SHA-256 |
| --- | --- |
| `apps/backend/src/http.ts` | `3a42429bf39529accd0aac3c712c699eed03b4832b00a961beeeef855fa22ef2` |
| `apps/backend/src/main.ts` | `96f4d26bf751040d9d3cbedee6aa2a2efd9f7bc9d9604533ec62718efa61a5a8` |
| `packages/workers/src/sample-draft.ts` | `8fd683b244088f79c052dd63d3993000fb9c28d3e6d9b398ada4bd2d5a8fd79c` |
| `apps/mcp-server/src/main.ts` | `3bc0a5851ec62b73c68ca5c5053a83e71c8f2e668509dc53ad6e5a092a9cff0f` |
| `fixtures/interrupt-resume.md` | `79ae5883553fe4656267365fc71d65af4e2f6b1f971e07d1821c2540b21f237e` |
| `apps/web/src/main.ts` | `3b5ce9bd088a4b1f9426778a37fab37ef0d770878b022ae5702ee151ce294857` |

발췌는 승인된 합성 예제의 영문 원문입니다. 실제 개인 볼트와 모델은 사용하지 않았습니다.
