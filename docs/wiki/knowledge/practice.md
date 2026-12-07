---
title: 전이 문제 채점과 근거 공개
doc_type: knowledge_summary
tags: [practice, transfer, evidence]
sources:
  - ../raw/practice/baseline-2026-12-07.md
  - ../raw/practice/qa-2026-12-07.md
  - ../raw/practice/transfer-options-2026-12-07.md
  - ../raw/practice/evidence-release-2026-12-07.md
last_updated: 2026-12-07
---

# 전이 문제 채점과 근거 공개

예측을 제출하면 해설과 실행 기록을 읽고, 전이 문제에서 같은 원칙을 다른 상황에 적용합니다.

## 전이 문제 답안

- 새 합성 카드에는 한국어 선택지 두 개가 표시됩니다. 화면은 선택한 ID를 기존 `answer` 필드로 보냅니다. `after-approval`은 정답이고 `before-interrupt`는 오답입니다. 등록되지 않은 ID를 제출하면 같은 단계에서 다시 선택할 수 있습니다.
- 선택지 필드가 없는 이전 저장 카드는 자유 입력과 기존 정규화 규칙을 사용합니다. CLI는 기존과 같은 명령과 `answer` 필드를 사용합니다.
- 등록된 답을 제출하면 정답 여부에 관계없이 저장 결정 단계로 넘어갑니다. 정답을 제출하면 관련 오개념 에피소드를 해소합니다.

## 학습자가 확인할 수 있는 정보

- 예측 전에는 근거 영역에 출처 제목과 리비전이 표시됩니다. 공개 응답은 출처 ID도 담습니다. 발췌, 해설, 실행 기록, 전이 문제와 선택지는 예측을 제출한 뒤에 공개합니다. 정답 키를 담는 `transferAnswer` 필드는 공개하지 않습니다.
- 예측 이후에는 승인된 합성 자료의 출처 ID와 전체 리비전이 일치할 때만 검증된 원문 한 문장을 표시합니다. 자료가 없거나 인용한 버전과 다르면 출처 정보만 남깁니다. 상태 조회와 명령 결과에 같은 규칙을 적용하며, 읽기 전용 MCP는 HTTP의 결과를 사용합니다.

[전이 문제 선택지 검증](../raw/practice/transfer-options-2026-12-07.md) · [발췌 공개 검증](../raw/practice/evidence-release-2026-12-07.md) · [기존 기준 스펙](../raw/practice/baseline-2026-12-07.md)
