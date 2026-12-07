# Obsidian Practice Coach 소개

한 사람이 로컬에서 사용하는 학습 코치입니다. 서로 다른 두 문항에서 같은 오개념이 반복되면, 준비된 학습 자료를 근거로 연습 문제 한 건을 제안합니다. 학습자는 실행 결과를 예측하고 해설을 확인한 뒤, 배운 내용을 새 상황에 적용하는 전이 문제를 풀고 기록을 내보낼지 선택합니다.

## 로컬에서 실행하기

[`.node-version`](.node-version)에 지정된 Node.js 24를 사용합니다. 전체 검증을 실행하려면 Gitleaks도 설치합니다.

```sh
npm ci --ignore-scripts
npm run build
export COACH_WRITE_TOKEN="$(openssl rand -hex 32)"
export COACH_READ_TOKEN="$(openssl rand -hex 32)"
npm start
```

브라우저에서 `http://127.0.0.1:4310/`을 열고 `COACH_WRITE_TOKEN` 값을 입력해 세션을 시작합니다. macOS에서는 `printf '%s' "$COACH_WRITE_TOKEN" | pbcopy`로 키를 화면에 표시하지 않고 복사할 수 있습니다. CLI를 쓰는 셸에는 같은 쓰기 키를, MCP로 조회할 때는 별도의 `COACH_READ_TOKEN`을 설정합니다. 키는 로컬에 보관하고 Git 추적 파일에는 넣지 않습니다.

`COACH_PORT`, `COACH_DB`, `COACH_OUTPUT`으로 포트, SQLite 파일, 내보내기 폴더를 각각 지정할 수 있습니다. 포트를 바꾸면 로컬 클라이언트의 `COACH_BASE_URL`도 맞춰 설정합니다.

```sh
npm run cli -- replay fixtures/attempts.json
npm run cli -- status
npm run --silent mcp
```

MCP 서버는 표준 입출력(`stdio`)으로 읽기 전용 상태 조회 도구 한 개를 제공합니다. 브라우저나 CLI에서 초기 상태로 다시 연습하려면 새 SQLite 파일과 쓰기 가능한 빈 폴더를 지정합니다. 기본 로컬 실행은 프로젝트에 포함된 합성 Markdown 자료로 정해진 초안을 만들므로 모델 제공자 자격 증명이 필요 없습니다.

## 검증하기

```sh
npm run ci:local
```

타입 검사, 린트, 모듈 간 참조 규칙, 테스트, 빌드, 위키 링크와 기록 형식 검사, 비밀값 검사를 실행합니다. [GitHub Actions 설정](.github/workflows/ci.yml)에는 Git 이력 검사도 있습니다. 현재 앱의 동작과 검증 범위는 [프로젝트 위키](docs/wiki/index.md)와 [실행·검증 기록](docs/project/VERIFICATION.md)에서 확인할 수 있습니다. 작업 순서는 [프로젝트 작업 절차](docs/project/WORKFLOW.md)를 따릅니다.
