import { resolve, relative, sep } from "node:path";
import ts from "typescript";

const root = resolve(process.argv[2] ?? ".");
const configPath = ts.findConfigFile(root, ts.sys.fileExists);
if (!configPath) throw new Error("Project TypeScript config not found");
const loaded = ts.readConfigFile(configPath, ts.sys.readFile);
if (loaded.error) throw new Error(ts.flattenDiagnosticMessageText(loaded.error.messageText, "\n"));
const config = ts.parseJsonConfigFileContent(loaded.config, ts.sys, root);
if (config.errors.length) {
  throw new Error(config.errors.map((error) => ts.flattenDiagnosticMessageText(error.messageText, "\n")).join("\n"));
}

const allowed = new Map([
  ["apps/backend", ["packages/contracts", "packages/hub", "packages/workers"]],
  ["apps/cli", ["packages/contracts"]],
  ["apps/mcp-server", ["packages/contracts"]],
  ["apps/web", ["packages/contracts"]],
  ["packages/hub", ["packages/contracts", "packages/practice"]],
  ["packages/practice", ["packages/contracts"]],
  ["packages/workers", ["packages/contracts"]],
  ["packages/contracts", []],
]);

const purePackages = new Set(["packages/contracts", "packages/hub", "packages/practice"]);
const errors = [];
let checked = 0;

function location(file) {
  const path = relative(root, file).split(sep).join("/");
  const parts = path.split("/");
  if (!["apps", "packages"].includes(parts[0]) || parts[2] !== "src") return null;
  return { path, unit: parts.slice(0, 2).join("/"), source: parts.slice(3).join("/") };
}

function workerFeature(source) {
  return source.split("/")[0];
}

for (const file of config.fileNames) {
  const from = location(file);
  if (!from) continue;
  checked += 1;
  const source = ts.createSourceFile(file, ts.sys.readFile(file) ?? "", ts.ScriptTarget.Latest, true);
  function fail(node, message) {
    const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
    errors.push(`${from.path}:${line + 1} ${message}`);
  }

  if (!allowed.has(from.unit)) {
    fail(source, "Workspace source has no boundary rule");
    continue;
  }

  function check(node, specifier) {
    if (!specifier || !ts.isStringLiteralLike(specifier)) {
      fail(node, "Module specifier must be a statically resolvable string");
      return;
    }
    const name = specifier.text;
    const dependency = ts.resolveModuleName(name, file, config.options, ts.sys).resolvedModule;
    const to = dependency ? location(dependency.resolvedFileName) : null;
    if (!to) {
      if (name.startsWith(".") || name.startsWith("/") || name.startsWith("@practice-coach/") ||
          (dependency && !dependency.isExternalLibraryImport)) {
        fail(node, `Module is outside a known source boundary or unresolved: ${name}`);
      } else if (purePackages.has(from.unit)) {
        fail(node, `Domain and application modules cannot import external implementations: ${name}`);
      }
      return;
    }

    if (from.unit === to.unit) {
      if (from.unit === "packages/workers" && from.source !== "index.ts" &&
          workerFeature(from.source) !== workerFeature(to.source)) {
        fail(node, `Workers cannot import another worker or the workspace barrel: ${name}`);
      }
      return;
    }

    if (!allowed.get(from.unit).includes(to.unit)) {
      fail(node, `Forbidden dependency ${from.unit} → ${to.unit}: ${name}`);
    } else if (to.source !== "index.ts") {
      fail(node, `Cross-workspace imports must target src/index.ts: ${name}`);
    } else if (to.unit === "packages/workers" && !["main.ts", "composition.ts"].includes(from.source)) {
      fail(node, `Only the backend composition root can import concrete workers: ${name}`);
    }
  }

  function visit(node) {
    if (ts.isImportDeclaration(node) || (ts.isExportDeclaration(node) && node.moduleSpecifier)) {
      check(node, node.moduleSpecifier);
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      check(node, node.moduleReference.expression);
    } else if (ts.isImportTypeNode(node)) {
      check(node, ts.isLiteralTypeNode(node.argument) ? node.argument.literal : undefined);
    } else if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(node.expression) && node.expression.text === "require"))) {
      check(node, node.arguments[0]);
    }
    ts.forEachChild(node, visit);
  }

  visit(source);
}

if (checked === 0) errors.push("No workspace source files were checked");
if (errors.length) {
  process.stderr.write(errors.join("\n") + "\n");
  process.exitCode = 1;
} else {
  process.stdout.write(`Import boundaries verified across ${checked} source files\n`);
}
