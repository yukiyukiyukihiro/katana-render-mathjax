export {
  record,
  mathJaxToolRecord,
  verifyMathJaxToolDependencies,
} from "./mathjax-tool-dependencies";

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import {
  canonicalRegularFile,
  type FileRecord,
} from "katana-render-validation/native-build/file-records";
import { runtimeUnusedImportScan } from "katana-render-validation/runtime-unused/import-scan";
import { MATHJAX_SOURCE_PATH } from "./runtime-unused-mathjax";
import {
  record,
  mathJaxToolRecord,
  verifyMathJaxToolDependencies,
} from "./mathjax-tool-dependencies";

const RUNTIME_UNUSED_REGRESSION_TESTS = [
  "scripts/runtime-bundles/runtime-unused-mathjax_test.ts",
  "scripts/runtime-bundles/runtime-mathjax-audit-evidence_test.ts",
] as const;
export const source = "scripts/runtime-bundles/runtime-mathjax-audit-evidence.ts";
export const owned = "mathjax-owned-raw";
export const unicode = "mathjax-unicode-unused";
export const suffix =
  '\nconst displayed = "😀";\nconst unused_Ω = "😀";\nconsole.log(displayed);\n';

export function environment() {
  return Object.fromEntries(
    Object.entries(process.env)
      .filter(
        ([key, value]) =>
          value !== undefined && /^(PATH$|NODE_|BUN_|BIOME_|SWC_|ROLLUP_|npm_config_)/.test(key),
      )
      .sort(([left], [right]) => left.localeCompare(right)),
  );
}

function mathJaxInputTree(root: string, tree: string) {
  const files: string[] = [];
  const directory = path.join(root, tree);
  if (fs.lstatSync(directory).isSymbolicLink())
    throw new Error("MathJax input tree contains symlink");
  for (const name of fs.readdirSync(directory, { recursive: true, encoding: "utf8" })) {
    const file = path.join(directory, name);
    const stat = fs.lstatSync(file);
    if (stat.isSymbolicLink()) throw new Error("MathJax input tree contains symlink");
    if (
      stat.isFile() &&
      !(tree === "scripts/runtime-bundles" && /(?:_test|\.test)\.ts$/.test(name))
    )
      files.push(file);
  }
  return files;
}

function bridgeBundleTree(root: string): string {
  const resolver = createRequire(path.join(root, "package.json"));
  const entry = canonicalRegularFile(
    resolver.resolve("katana-diagram-bridge-scripts/bundle/bundle-runtime"),
    "MathJax Bridge bundle-runtime export",
  );
  const relative = path.relative(root, path.dirname(entry));
  if (
    !relative ||
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  ) {
    throw new Error("MathJax Bridge bundle must remain inside the owner root");
  }
  return relative;
}

export function runtimeUnusedImportInputs(root: string) {
  return runtimeUnusedImportScan(root, RUNTIME_UNUSED_REGRESSION_TESTS, canonicalRegularFile);
}

export function verifyRuntimeUnusedImportPins(
  imported: ReturnType<typeof runtimeUnusedImportInputs>,
  records: FileRecord[],
): void {
  const pins = new Set(records.map((entry) => entry.path));
  for (const file of [...imported.sources, ...imported.tools])
    if (!pins.has(file)) throw new Error(`Runtime unused import is not physically pinned: ${file}`);
}

export function inputs(root: string): FileRecord[] {
  if (
    process.env.BIOME_BINARY ||
    process.env.SWC_BINARY_PATH ||
    process.env.NODE_OPTIONS ||
    process.env.NODE_PATH
  )
    throw new Error("MathJax evidence rejects unpinned tool override");
  const imported = runtimeUnusedImportInputs(root);
  const files = [
    "package.json",
    "bun.lock",
    "biome.json",
    "tsconfig.json",
    "node_modules/@mathjax/src/package.json",
    "node_modules/@mathjax/mathjax-newcm-font/package.json",
    MATHJAX_SOURCE_PATH,
    "src/markdown/diagram_runtime/source/mathjax/runtime_definition.ts",
    "src/markdown/diagram_runtime/generated/runtime-bundles.sha256",
  ].map((name) => path.join(root, name));
  files.push(...imported.sources, ...imported.dedicatedTools);
  const trees = [
    "scripts/runtime-bundles",
    bridgeBundleTree(root),
    "node_modules/katana-render-validation/scripts/runtime-bundles",
    "node_modules/katana-render-validation/scripts/native-build",
    "node_modules/@mathjax/src/mjs",
    "node_modules/@mathjax/mathjax-newcm-font/mjs",
    "node_modules/@rollup",
    "node_modules/@swc",
    "node_modules/@biomejs",
    ..."rollup terser zod acorn acorn-loose acorn-walk source-map-js magic-string estree-walker picomatch resolve is-core-module deepmerge commondir fdir p-map @jridgewell @types/resolve @types/estree is-reference is-module smob es-errors hasown function-bind path-parse supports-preserve-symlinks-flag commander source-map-support source-map buffer-from"
      .split(" ")
      .map((name) => `node_modules/${name}`),
  ];
  if (fs.existsSync(path.join(root, "node_modules/fsevents"))) trees.push("node_modules/fsevents");
  for (const tree of trees) files.push(...mathJaxInputTree(root, tree));
  const bunx = Bun.which("bunx");
  const node = Bun.which("node");
  if (!bunx || !node) throw new Error("MathJax evidence requires actual bunx/node");
  const tools = new Map(
    [process.execPath, bunx, node].map((lookup) => {
      const entry = mathJaxToolRecord(lookup);
      return [entry.path, entry];
    }),
  );
  for (const name of ["bunfig.toml", ".npmrc"])
    if (fs.existsSync(path.join(root, name))) files.push(path.join(root, name));
  const records = [...new Set([...files, ...tools.keys()])]
    .sort()
    .map((file) => tools.get(file) ?? record(file));
  verifyMathJaxToolDependencies(records);
  verifyRuntimeUnusedImportPins(imported, records);
  return records;
}

export function artifactNames() {
  return [
    "inspection.json",
    "owned-audit.json",
    "biome-context-probe.json",
    ...[owned, unicode].flatMap((name) =>
      ["js", "json", "stdout", "stderr"].map((extension) => `${name}.${extension}`),
    ),
  ].sort();
}

export function diagnosticArgv(root: string, directory: string, name: string) {
  if (fs.realpathSync(root) !== root) throw new Error("noncanonical MathJax evidence root");
  return [
    "bunx",
    "--no-install",
    "biome",
    "lint",
    `--config-path=${path.join(directory, "biome-context-probe.json")}`,
    "--only=correctness/noUnusedVariables",
    "--only=correctness/noUnusedFunctionParameters",
    "--error-on-warnings",
    "--max-diagnostics=none",
    "--reporter=json",
    `--reporter-file=${path.join(directory, `${name}.json`)}`,
    path.join(directory, `${name}.js`),
  ];
}

export function verifyEvidenceDirectory(root: string, receiptRoot: string, directory: string) {
  const evidenceRoot = path.join(root, "tmp/quality/mathjax-audit-evidence/runs");
  if (
    receiptRoot !== fs.realpathSync(root) ||
    !directory.startsWith(`${evidenceRoot}${path.sep}`) ||
    fs.realpathSync(directory) !== directory ||
    fs.lstatSync(directory).isSymbolicLink()
  )
    throw new Error("MathJax evidence directory/root mismatch");
}
