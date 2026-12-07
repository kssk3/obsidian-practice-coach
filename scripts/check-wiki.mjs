import { readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

const root = realpathSync(resolve(process.argv[2] ?? "."));
const wiki = join(root, "docs", "wiki");
const errors = [];
const files = readdirSync(wiki, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
  .map((entry) => join(entry.parentPath, entry.name));
const required = ["SCHEMA.md", "index.md", "log.md", "sources.md"];
const sources = new Set();
const decisions = new Map();
const statuses = new Set(["proposed", "pending", "verified", "superseded"]);

for (const name of required) {
  if (!files.includes(join(wiki, name))) errors.push(`Required wiki page missing: ${name}`);
}

function resolveLink(file, target) {
  const path = target.split("#")[0];
  if (!path) return;
  if (path.startsWith("https://") || path.startsWith("http://")) return;
  try {
    const destination = decodeURIComponent(path.replace(/^<|>$/g, ""));
    if (isAbsolute(destination)) {
      errors.push(`${relative(root, file)}: use a relative project link: ${target}`);
      return;
    }
    const referenced = realpathSync(resolve(dirname(file), destination));
    const local = relative(root, referenced);
    if (local === ".." || local.startsWith(`..${sep}`) || !statSync(referenced).isFile()) {
      errors.push(`${relative(root, file)}: link must reference a project file: ${target}`);
    }
  } catch {
    errors.push(`${relative(root, file)}: unresolved link: ${target}`);
  }
}

for (const file of files) {
  const markdown = readFileSync(file, "utf8");
  for (const match of markdown.matchAll(/\]\(([^)]+)\)/g)) resolveLink(file, match[1].trim());

  if (file === join(wiki, "sources.md")) {
    for (const match of markdown.matchAll(/^\|\s*([A-Z][A-Z0-9-]*)\s*\|([^|]*)\|([^|]*)\|/gm)) {
      const [, id, revision, link] = match;
      if (sources.has(id)) errors.push(`Duplicate source ID: ${id}`);
      if (!revision.trim() || !link.trim()) errors.push(`${id}: missing source revision or location`);
      sources.add(id);
    }
  }

  if (file === join(wiki, "log.md")) {
    const entries = markdown.split(/^## /m).slice(1);
    for (const entry of entries) {
      const id = /^([A-Z]+-\d+)\s/.exec(entry)?.[1];
      if (!id) {
        errors.push("Decision headings need an ID such as INS-001");
        continue;
      }
      if (decisions.has(id)) errors.push(`Duplicate decision ID: ${id}`);
      const fields = new Map([...entry.matchAll(/^- ([^:\n]+):\s*(\S[^\n]*)$/gm)].map((match) => [match[1], match[2]]));
      decisions.set(id, fields);
      for (const field of ["Work ID", "Status", "Before", "After", "Evidence", "Limit"]) {
        if (!fields.get(field)) errors.push(`${id}: missing ${field}`);
      }
      const status = fields.get("Status");
      if (!statuses.has(status)) errors.push(`${id}: invalid status ${status}`);
      if (status === "verified" && !/\]\([^)]+\)/.test(fields.get("Evidence") ?? "")) {
        errors.push(`${id}: verified results need a linked observation`);
      }
    }
    if (!entries.length) errors.push("No decision or observation entries found");
  }
}

if (!sources.size) errors.push("No complete source records found");
for (const [id, fields] of decisions) {
  for (const match of (fields.get("Evidence") ?? "").matchAll(/\bsource ([A-Z][A-Z0-9-]*)\b/g)) {
    if (!sources.has(match[1])) errors.push(`${id}: unknown source ${match[1]}`);
  }
  if (fields.get("Status") === "superseded") {
    const replacement = fields.get("Superseded by");
    if (id === replacement || !decisions.has(replacement)) errors.push(`${id}: missing valid replacement decision`);
  }
}

if (errors.length) {
  process.stderr.write(errors.join("\n") + "\n");
  process.exitCode = 1;
} else {
  process.stdout.write(`Wiki verified: ${files.length} pages, ${sources.size} sources, ${decisions.size} decisions\n`);
}
