# 합성 학습 자료

## 중단과 재개

같은 스레드에서 중단된 노드를 재개하면, 그 노드의 처음부터 다시 실행됩니다. 이미 완료한 준비 노드는 다시 실행되지 않습니다. 한 번만 저장해야 하는 처리는 중단 이전 구간에서 분리하고, 재시도해도 중복 기록이 생기지 않도록 만듭니다.

아래 영문 절은 Worker가 출처 제목과 리비전을 생성할 때 읽는 원문입니다.

## Interrupt and resume

When an interrupted node resumes on the same thread, it starts again from the beginning of that node. An already completed setup node is not run again. Keep a one-time persisted side effect out of the pre-interrupt section, and make the write idempotent so a retry cannot duplicate it.
