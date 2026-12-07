import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const practiceDefinitions = [
  "packages/contracts/src/index.ts",
  "packages/practice/src/index.ts",
  "packages/hub/src/index.ts",
  "packages/workers/src/sample-draft.ts",
  "apps/backend/src/http.ts",
  "apps/web/src/main.ts",
  "fixtures/interrupt-resume.md",
];
const reviewDocuments = {
  practice: {
    title: "전이 문제 채점과 근거 공개",
    path: "knowledge/practice.md",
    question: "채점·근거 공개 또는 API 계약이 달라졌는지 확인하고, 영향을 받는 정책 문장을 고치거나 유지하는 이유를 기록한다.",
  },
  wiki: {
    title: "위키 기록 규칙",
    path: "SCHEMA.md",
    question: "위키 초안 생성 조건, 근거 링크, 재실행 결과가 운영 절차와 일치하는지 확인하고 고칠 설명을 기록한다.",
  },
};
const wikiSources = new Set([
  "scripts/wiki-spec.mjs",
  "scripts/wiki-spec.test.mjs",
  "scripts/check-wiki.mjs",
  ".github/workflows/wiki-spec.yml",
]);
const changeLabels = new Map([
  ["added", "추가"],
  ["modified", "수정"],
  ["removed", "삭제"],
  ["renamed", "이름 변경"],
  ["type changed", "파일 유형 변경"],
]);
const shaPattern = /^[a-f0-9]{40}$/;
const numberPattern = /^[1-9][0-9]*$/;

function git(...args) {
  return execFileSync("git", args);
}

function text(...args) {
  return git(...args).toString("utf8").trim();
}

function api(endpoint, paginate = false) {
  const args = paginate ? ["api", "--paginate", "--slurp", endpoint] : ["api", endpoint];
  const result = JSON.parse(execFileSync("gh", args, {
    encoding: "utf8", timeout: 20_000, maxBuffer: 64 * 1024 * 1024,
  }));
  if (!paginate) return result;
  if (!Array.isArray(result) || result.length === 0 || result.some((page) => !Array.isArray(page))) {
    throw new Error("GitHub에서 페이지 목록을 확인할 수 없습니다.");
  }
  return result.flat();
}

function matchesMerge(pull, repository, commit) {
  return Boolean(pull.merged_at) && pull.merge_commit_sha === commit &&
    pull.base?.ref === "main" && pull.base.repo?.full_name === repository;
}

function pullFiles(repository, number, commit) {
  const endpoint = `repos/${repository}/pulls/${number}`;
  const pull = api(endpoint);
  if (String(pull.number) !== number || !matchesMerge(pull, repository, commit)) {
    throw new Error(`PR #${number}의 병합 대상이 조회 중에 달라졌습니다.`);
  }
  const expected = pull.changed_files;
  if (!Number.isInteger(expected) || expected < 0 || expected > 3000) {
    throw new Error(`PR #${number}의 전체 변경 파일 목록을 조회할 수 없습니다.`);
  }
  const files = api(`${endpoint}/files?per_page=100`, true);
  const named = files.map((file) => file?.filename);
  if (files.length !== expected || new Set(named).size !== expected ||
    named.some((file) => typeof file !== "string" || file.length === 0)) {
    throw new Error(`PR #${number}의 변경 파일 목록이 불완전합니다.`);
  }
  if (files.some(({ status, previous_filename: previous }) =>
    status === "renamed" && (typeof previous !== "string" || previous.length === 0))) {
    throw new Error(`PR #${number}의 이름 변경 전 경로가 없습니다.`);
  }
  return files.map(({ filename: path, status, previous_filename: previous }) =>
    ({ path, status, previous: status === "renamed" ? previous : undefined }));
}

function preparePush(before, after, repository, directory) {
  if (!shaPattern.test(before ?? "") || !shaPattern.test(after ?? "") ||
    !/^[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+$/.test(repository ?? "") ||
    /^.+\/\.{1,2}$/.test(repository) || !directory) {
    throw new Error("사용법: node scripts/wiki-spec.mjs --push <이전 SHA> <현재 SHA> <저장소> <출력 폴더>");
  }
  const commits = text("rev-list", "--first-parent", "--reverse", `${before}..${after}`)
    .split("\n").filter(Boolean);
  if (before === after) return;
  if (!commits.length || text("rev-parse", "--verify", `${commits[0]}^1`) !== before) {
    throw new Error("푸시 범위가 이전 main의 첫 부모 이력과 이어지지 않습니다.");
  }

  const pulls = [];
  for (const commit of commits) {
    const candidates = api(`repos/${repository}/commits/${commit}/pulls?per_page=100`, true)
      .filter((pull) => matchesMerge(pull, repository, commit));
    if (candidates.length === 0) continue;
    const number = String(candidates[0].number);
    if (candidates.length !== 1 || !numberPattern.test(number)) {
      throw new Error("커밋과 연결된 병합 PR을 한 건으로 확인할 수 없습니다.");
    }
    pulls.push({ number, commit, files: pullFiles(repository, number, commit) });
  }
  for (const { number, commit, files } of pulls) {
    generate(commit, number, directory, { repository, pullChanges: files });
  }
}

function reviewScope(path) {
  if (wikiSources.has(path)) return "wiki";
  if (/^apps\/(backend|cli|mcp-server|web)\//.test(path) ||
    /^packages\/(contracts|hub|practice|workers)\//.test(path) ||
    path.startsWith("fixtures/")) return "practice";
  if (path.startsWith("docs/") || /\.md$/i.test(path)) return null;
  return "manual";
}

function truncate(value, limit) {
  const characters = Array.from(value);
  return characters.length <= limit ? value : characters.slice(0, limit).join("").trimEnd() + "…";
}

function displayPath(path, compact) {
  const visible = JSON.stringify(compact ? truncate(path, 180) : path)
    .replace(/[`\p{Cc}\p{Cf}]/gu, (character) =>
      `\\u${character.codePointAt(0).toString(16).padStart(4, "0")}`);
  return inlineCode(visible);
}

function localChanges(base, merge) {
  const fields = git("diff", "-z", "--name-status", "--find-renames", base, merge, "--")
    .toString("utf8").split("\0");
  fields.pop();
  const statuses = { A: "added", M: "modified", D: "removed", T: "type changed" };
  const changes = [];
  for (let index = 0; index < fields.length;) {
    const status = fields[index++];
    const firstPath = fields[index++];
    if (status.startsWith("R")) {
      changes.push({ path: fields[index++], previous: firstPath, status: "renamed" });
    } else {
      changes.push({ path: firstPath, status: statuses[status] });
    }
  }
  return changes;
}

function singleLine(value, limit) {
  return truncate(value.replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/gu, " ").trim(), limit);
}

function inlineCode(value) {
  const literal = value.replaceAll("](", "] (");
  const ticks = value.match(/`+/gu) ?? [];
  const marker = "`".repeat(Math.max(0, ...ticks.map((run) => run.length)) + 1);
  return `${marker} ${literal} ${marker}`;
}

function commitDescription(merge) {
  const [subject, before, after] = text(
    "show", "-s", "--format=%s%x00%(trailers:key=Wiki-before,valueonly,unfold=true)%x00%(trailers:key=Wiki-after,valueonly,unfold=true)", merge,
  ).split("\0");
  const title = singleLine(subject.replace(/^[a-z]+(?:\([^)]*\))?!?:\s*/iu, "")
    .replace(/\s+\(#[1-9][0-9]*\)\s*$/u, "")
    .replace(/[^\p{L}\p{M}\p{N}\p{Z} .,!?:()/-]/gu, " "), 100);
  const previous = before && !before.trim().includes("\n") && singleLine(before, 240);
  const next = after && !after.trim().includes("\n") && singleLine(after, 240);
  return {
    title: title || "병합 코드의 위키 영향 검토",
    behavior: previous && next && previous !== next ? [previous, next] : null,
  };
}

function revision(sha, path) {
  const entry = text("--literal-pathspecs", "ls-tree", "--full-tree", sha, "--", path);
  const match = /^100(?:644|755) blob ([a-f0-9]{40})\t/.exec(entry);
  if (!match) return "해당 커밋에 일반 파일 없음";
  return createHash("sha256").update(git("cat-file", "blob", match[1])).digest("hex");
}

function changeRow({ path, status, previous }, compact) {
  const label = changeLabels.get(status) ?? "변경 유형 확인 필요";
  const name = displayPath(path, compact);
  if (status === "renamed") return `- ${displayPath(previous, compact)} → ${name} · ${label}`;
  return `- ${name} · ${label}`;
}

function reviewMarkdown({ number, merge, base, changes, repository, description }, compact = false) {
  const scopes = new Set(changes.flatMap(({ scopes }) => scopes));
  const documents = Object.entries(reviewDocuments).filter(([scope]) => scopes.has(scope));
  const repositoryUrl = repository && `https://github.com/${repository}`;
  const codePull = repositoryUrl ? `[#${number} 변경 파일](${repositoryUrl}/pull/${number}/files)` : `#${number}`;
  const mergeRevision = repositoryUrl ? `[\`${merge}\`](${repositoryUrl}/commit/${merge})` : `\`${merge}\``;
  const excerpt = compact ? changes.slice(0, 8) : changes;
  const lines = [
    ...(compact ? [] : ["# 위키 변경 스펙 검토 초안", ""]),
    "## 변경 요약",
    "",
    `- 병합 커밋 제목: ${inlineCode(description.title)}`,
    "- 위키가 이 변경을 설명하는지 검토하고, 갱신할 정책과 검증 근거를 기록합니다.",
    "",
    "## 원본 변경과 검사",
    "",
    "- 상태: 사람 검토 대기",
    `- 코드 PR: ${codePull}`,
    base ? `- 기준 커밋: \`${base}\`` : "- 변경 범위: GitHub PR 전체 변경 파일",
    `- 병합 커밋: ${mergeRevision}`,
    ...(repositoryUrl ? [`- [원본 코드 PR 검사](${repositoryUrl}/pull/${number}/checks)`] : []),
    ...(compact ? [`- 스펙 초안: \`docs/wiki/raw/changes/pr-${number}-${merge}.md\``] : []),
    "",
    "## 변경 전후",
    "",
    ...(description.behavior ? [
      "- 작성자 설명",
      `  - 이전: ${inlineCode(description.behavior[0])}`,
      `  - 이후: ${inlineCode(description.behavior[1])}`,
    ] : ["- 병합 커밋에 동작 전후 설명이 없습니다. 아래 파일 변경에서 실제 동작 차이를 확인합니다."]),
    "",
    "## 변경 경로",
    "",
    ...excerpt.map((change) => changeRow(change, compact)),
    ...(changes.length > excerpt.length ? [`- 나머지 ${changes.length - excerpt.length}개 경로는 원본 PR 또는 스펙 문서에서 확인합니다.`] : []),
    "",
    "## 영향받는 위키 문서",
    "",
    ...documents.map(([, { title, path }]) => {
      const link = compact ? `${repositoryUrl}/blob/${merge}/docs/wiki/${path}` : `../../${path}`;
      return `- [${title}](${link})`;
    }),
    ...(!documents.length || scopes.has("manual") ? ["- 영향 범위 수동 분류: 아직 위키 문서를 연결하지 못한 경로가 있습니다."] : []),
  ];
  if (!compact && scopes.has("manual")) {
    lines.push("", "## 영향 범위 수동 분류", "",
      ...changes.filter(({ scopes }) => scopes.includes("manual")).map((change) => changeRow(change, false)));
  }
  if (!compact && scopes.has("practice")) {
    lines.push(
      "",
      "## 병합 커밋의 근거 파일",
      "",
      ...practiceDefinitions.map((path) => `- ${displayPath(path)} · SHA-256 ${revision(merge, path)}`),
    );
  }
  lines.push(
    "",
    "## 사람 검토 요청",
    "",
    ...documents.map(([, { question }]) => `- [ ] ${question}`),
    ...(scopes.has("manual") ? ["- [ ] 미분류 경로가 바꾼 동작과 영향받는 위키 문서를 찾아 근거와 함께 기록한다."] : []),
    "- [ ] 작성자 설명 또는 파일 변경을 코드와 대조하고, 동작을 재현한 테스트와 결과를 기록한다.",
    "",
  );
  return lines.join("\n");
}

function writeStable(path, content) {
  try {
    writeFileSync(path, content, { flag: "wx" });
  } catch (error) {
    if (error.code !== "EEXIST" || readFileSync(path, "utf8") !== content) throw error;
  }
}

function generate(merge, number, directory, { repository, pullChanges } = {}) {
  if (!shaPattern.test(merge ?? "") || !numberPattern.test(number ?? "") || !directory) {
    throw new Error("사용법: node scripts/wiki-spec.mjs <병합 커밋 SHA> <PR 번호> <출력 폴더>");
  }
  const base = pullChanges === undefined ? text("rev-parse", "--verify", merge + "^1") : null;
  const changes = (pullChanges ?? localChanges(base, merge))
    .map((change) => ({
      ...change,
      scopes: [...new Set([change.path, change.previous].filter(Boolean).map(reviewScope).filter(Boolean))],
    }))
    .filter(({ scopes }) => scopes.length)
    .sort((a, b) => a.path.localeCompare(b.path, "en"));
  if (!changes.length) return;

  mkdirSync(directory, { recursive: true });
  const stem = resolve(directory, `pr-${number}-${merge}`);
  const description = commitDescription(merge);
  const review = { number, merge, base, changes, repository, description };
  writeStable(stem + ".md", reviewMarkdown(review));
  if (repository) {
    writeStable(stem + ".title", `docs(wiki): ${description.title} · 코드 PR #${number}\n`);
    writeStable(stem + ".body", reviewMarkdown(review, true));
  }
  process.stdout.write(stem + ".md\n");
}

const args = process.argv.slice(2);
if (args[0] === "--push") preparePush(...args.slice(1));
else generate(...args.slice(0, 3));
