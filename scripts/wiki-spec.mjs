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
  const named = files.map(({ filename }) => filename);
  if (files.length !== expected || new Set(named).size !== expected ||
    named.some((file) => typeof file !== "string" || file.length === 0)) {
    throw new Error(`PR #${number}의 변경 파일 목록이 불완전합니다.`);
  }
  const previousPaths = files.filter(({ status }) => status === "renamed")
    .map(({ previous_filename }) => previous_filename);
  if (previousPaths.some((path) => typeof path !== "string" || path.length === 0)) {
    throw new Error(`PR #${number}의 이름 변경 전 경로가 없습니다.`);
  }
  return [...new Set([...named, ...previousPaths])].sort();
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
    pulls.push({ number, commit, paths: pullFiles(repository, number, commit) });
  }
  for (const { number, commit, paths } of pulls) {
    generate(commit, number, directory, { repository, pullPaths: paths });
  }
}

function reviewScope(path) {
  if (/^apps\/(backend|cli|mcp-server|web)\//.test(path) ||
    /^packages\/(contracts|hub|practice|workers)\//.test(path) ||
    path.startsWith("fixtures/")) return "practice";
  if (path.startsWith("docs/") || /\.md$/i.test(path)) return null;
  return "manual";
}

function displayPath(path) {
  return "`" + JSON.stringify(path).replaceAll("`", "\\u0060") + "`";
}

function revision(sha, path) {
  const entry = text("--literal-pathspecs", "ls-tree", "--full-tree", sha, "--", path);
  const match = /^100(?:644|755) blob ([a-f0-9]{40})\t/.exec(entry);
  if (!match) return "해당 커밋에 일반 파일 없음";
  return createHash("sha256").update(git("cat-file", "blob", match[1])).digest("hex");
}

function draftMarkdown({ number, merge, base, changes, repository }) {
  const practice = changes.filter(({ scope }) => scope === "practice");
  const manual = changes.filter(({ scope }) => scope === "manual");
  const repositoryUrl = repository && `https://github.com/${repository}`;
  const codePull = repositoryUrl ? `[#${number} 변경 파일](${repositoryUrl}/pull/${number}/files)` : `#${number}`;
  const mergeRevision = repositoryUrl ? `[\`${merge}\`](${repositoryUrl}/commit/${merge})` : `\`${merge}\``;
  const lines = [
    "# 위키 변경 스펙 검토 초안",
    "",
    "- 상태: 사람 검토 대기",
    `- 코드 PR: ${codePull}`,
    base ? `- 기준 커밋: \`${base}\`` : "- 변경 범위: GitHub PR 전체 변경 파일",
    `- 병합 커밋: ${mergeRevision}`,
    "",
    "## 변경 경로",
    "",
    ...practice.map(({ path }) => `- ${displayPath(path)}`),
  ];
  if (manual.length) {
    lines.push("", "## 영향 범위 수동 분류", "", ...manual.map(({ path }) => `- ${displayPath(path)}`));
  }
  if (practice.length) {
    lines.push(
      "",
      "## 정책 검토 대상",
      "",
      "- 현재 정책: [전이 문제 채점과 근거 공개](../../knowledge/practice.md)",
      "- 병합 커밋의 관련 파일 SHA-256:",
      ...practiceDefinitions.map((path) => `  - ${displayPath(path)} · ${revision(merge, path)}`),
    );
  }
  lines.push(
    "",
    "## 사람 검토",
    "",
    "- [ ] 실제 동작 차이와 테스트 근거를 적는다.",
    "- [ ] 현재 정책을 고치거나 그럴 필요가 없는 이유를 적는다.",
    "- [ ] 정책을 고쳤다면 이 근거와 연결한 뒤 검토자 승인과 검사를 확인한다.",
    "",
  );
  return lines.join("\n");
}

function generate(merge, number, directory, { repository, pullPaths } = {}) {
  if (!shaPattern.test(merge ?? "") || !numberPattern.test(number ?? "") || !directory) {
    throw new Error("사용법: node scripts/wiki-spec.mjs <병합 커밋 SHA> <PR 번호> <출력 폴더>");
  }
  const base = pullPaths === undefined ? text("rev-parse", "--verify", merge + "^1") : null;
  const paths = pullPaths ?? git("diff", "-z", "--name-only", "--no-renames", base, merge, "--")
    .toString("utf8").split("\0").filter(Boolean);
  const changes = paths
    .map((path) => ({ path, scope: reviewScope(path) }))
    .filter(({ scope }) => scope);
  if (!changes.length) return;

  mkdirSync(directory, { recursive: true });
  const draft = resolve(directory, `pr-${number}-${merge}.md`);
  const markdown = draftMarkdown({ number, merge, base, changes, repository });
  try {
    writeFileSync(draft, markdown, { flag: "wx" });
  } catch (error) {
    if (error.code !== "EEXIST" || readFileSync(draft, "utf8") !== markdown) throw error;
  }
  process.stdout.write(draft + "\n");
}

const args = process.argv.slice(2);
if (args[0] === "--push") preparePush(...args.slice(1));
else generate(...args.slice(0, 3));
