import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const script = fileURLToPath(new URL("./wiki-spec.mjs", import.meta.url));
const domainSource = "packages/hub/src/index.ts";

function setup(t) {
  const root = mkdtempSync(join(tmpdir(), "coach-wiki-spec-"));
  const output = join(root, "output");
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", ["-c", "user.name=Coach Test", "-c", "user.email=test@example.invalid",
    "-c", "commit.gpgsign=false", ...args], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const write = (file, content) => {
    const path = join(root, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  };
  function commit(file, content) {
    write(file, content);
    git("add", file);
    git("commit", "-qm", "fixture");
    return git("rev-parse", "HEAD");
  }
  function generate(sha) {
    return execFileSync(process.execPath, [script, sha, "17", output], { cwd: root, encoding: "utf8" }).trim();
  }
  git("init", "-q", "-b", "main");
  function runPush(before, after, responses) {
    const bin = join(root, "bin");
    mkdirSync(bin, { recursive: true });
    const fixture = join(root, "responses.json");
    writeFileSync(fixture, JSON.stringify(responses));
    writeFileSync(join(bin, "gh"), `#!${process.execPath}
const { readFileSync } = require("node:fs");
const responses = JSON.parse(readFileSync(process.env.COACH_GH_FIXTURE, "utf8"));
const request = process.argv.at(-1);
if (!Object.hasOwn(responses, request)) throw new Error("Unexpected fixture request: " + request);
process.stdout.write(JSON.stringify(responses[request]));
`, { mode: 0o700 });
    return execFileSync(process.execPath, [script, "--push", before, after, repository, output], {
      cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, COACH_GH_FIXTURE: fixture, PATH: `${bin}:${process.env.PATH}` },
    });
  }
  return { git, commit, write, generate, output, runPush };
}

const repository = "example/coach";
const apiRepo = `repos/${repository}`;
const associated = (sha) => `${apiRepo}/commits/${sha}/pulls?per_page=100`;
const details = (number) => `${apiRepo}/pulls/${number}`;
const files = (number) => `${details(number)}/files?per_page=100`;
const mergedPull = (number, sha, changedFiles) => ({
  number, merged_at: "2026-12-07T00:00:00Z", merge_commit_sha: sha,
  base: { ref: "main", repo: { full_name: repository } }, changed_files: changedFiles,
});

// A verified push range emits one draft per merged code PR, with all changed paths
// from that PR. Direct commits produce no draft, and order does not matter.
test("한 푸시의 여러 PR과 리베이스 앞부분의 파일을 모두 기록한다", (t) => {
  const { git, commit, runPush, output } = setup(t);
  const sourceFromRebasedFirstCommit = "apps/backend/src/http.ts";
  const directSource = "packages/direct/src/index.ts";
  const before = commit(domainSource, "export const output = 1;\n");
  git("switch", "-qc", "feature");
  commit(domainSource, "export const output = 2;\n");
  git("switch", "-q", "main");
  git("merge", "--no-ff", "-qm", "merge fixture", "feature");
  const firstMerge = git("rev-parse", "HEAD");
  const earlier = commit(sourceFromRebasedFirstCommit, "export const api = 2;\n");
  const secondMerge = commit(domainSource, "export const output = 3;\n");
  const after = commit(directSource, "export const unrelated = 4;\n");
  const first = mergedPull(17, firstMerge, 1);
  const second = mergedPull(18, secondMerge, 2);

  runPush(before, after, {
    [associated(firstMerge)]: [[first]],
    [associated(earlier)]: [[second]],
    [associated(secondMerge)]: [[second]],
    [associated(after)]: [[]],
    [details(17)]: first,
    [details(18)]: second,
    [files(17)]: [[{ filename: domainSource, status: "modified" }]],
    [files(18)]: [[{ filename: sourceFromRebasedFirstCommit, status: "added" }], [{ filename: domainSource, status: "modified" }]],
  });

  const firstDraft = `pr-17-${firstMerge}.md`;
  const secondDraft = `pr-18-${secondMerge}.md`;
  assert.deepEqual(readdirSync(output).sort(), [firstDraft, secondDraft].sort());
  for (const [number, sha, draft] of [[17, firstMerge, firstDraft], [18, secondMerge, secondDraft]]) {
    const content = readFileSync(join(output, draft), "utf8");
    assert.ok(content.includes(`](https://github.com/${repository}/pull/${number}/files)`), "원본 PR의 변경 파일 링크");
    assert.ok(content.includes(`](https://github.com/${repository}/commit/${sha})`), "정확한 병합 커밋 링크");
  }
  const markdown = readFileSync(join(output, secondDraft), "utf8");
  assert.match(markdown, /## 변경 경로\n\n- .*apps\/backend\/src\/http\.ts/);
  assert.ok(markdown.includes(createHash("sha256").update("export const api = 2;\n").digest("hex")));
  assert.ok(!markdown.includes(directSource));
});

test("변경 파일 목록이 잘렸으면 같은 푸시의 다른 초안도 내보내지 않는다", (t) => {
  const { commit, runPush, output } = setup(t);
  const before = commit(domainSource, "export const output = 1;\n");
  const goodMerge = commit(domainSource, "export const output = 2;\n");
  const badMerge = commit(domainSource, "export const output = 3;\n");
  const good = mergedPull(17, goodMerge, 1);
  const incomplete = mergedPull(18, badMerge, 2);
  assert.throws(() => runPush(before, badMerge, {
    [associated(goodMerge)]: [[good]],
    [associated(badMerge)]: [[incomplete]],
    [details(17)]: good,
    [details(18)]: incomplete,
    [files(17)]: [[{ filename: domainSource, status: "modified" }]],
    [files(18)]: [[{ filename: domainSource, status: "modified" }]],
  }), /PR #18의 변경 파일 목록이 불완전합니다/);
  assert.throws(() => readdirSync(output), { code: "ENOENT" });
});

test("병합된 코드 변경을 첫 부모와 대조하고 같은 입력으로 같은 초안을 제시한다", (t) => {
  const { git, commit, write, generate, output } = setup(t);
  const baseline = commit(domainSource, "export const output = 1;\n");
  git("switch", "-qc", "feature");
  const after = "export const output = 2;\n";
  const feature = commit(domainSource, after);
  git("switch", "-q", "main");
  git("merge", "--no-ff", "-qm", "merge fixture", "feature");
  const merged = git("rev-parse", "HEAD");
  assert.notEqual(merged, feature);
  write(domainSource, "export const output = 3;\n");

  const artifact = generate(merged);
  const markdown = readFileSync(artifact, "utf8");
  assert.ok(markdown.includes(baseline));
  assert.ok(markdown.includes(merged));
  assert.ok(markdown.includes("- 코드 PR: #17"));
  assert.ok(!markdown.includes("https://github.com/"));
  assert.ok(markdown.includes(domainSource));
  assert.ok(markdown.includes(createHash("sha256").update(after).digest("hex")));
  assert.ok(markdown.includes("사람 검토"));
  assert.equal(generate(merged), artifact);
  assert.deepEqual(readdirSync(output), [`pr-17-${merged}.md`]);
  assert.equal(readFileSync(artifact, "utf8"), markdown);
});

test("문서만 바뀐 PR은 초안을 만들지 않는다", (t) => {
  const { commit, generate } = setup(t);
  commit(domainSource, "export const output = 1;\n");
  const merged = commit("docs/wiki/knowledge/practice.md", "# 현재 정책\n");
  assert.equal(generate(merged), "");
});

test("매핑되지 않은 소스 변경도 사람 검토 대상으로 남긴다", (t) => {
  const { commit, generate } = setup(t);
  commit(domainSource, "export const output = 1;\n");
  const source = "packages/new-module/src/index.ts";
  const merged = commit(source, "export const output = 2;\n");
  const markdown = readFileSync(generate(merged), "utf8");
  assert.ok(markdown.includes(source));
  assert.ok(markdown.includes("영향 범위 수동 분류"));
});
