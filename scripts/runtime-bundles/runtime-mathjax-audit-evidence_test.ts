import { registerEvidenceIntegrityCases } from "./mathjax-evidence-integrity";

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import {
  mathJaxEvidenceFingerprint,
  readMathJaxAuditEvidence,
  validateMathJaxAuditEvidence,
} from "./runtime-mathjax-audit-evidence";
import {
  inputs,
  mathJaxToolRecord,
  runtimeUnusedImportInputs,
  verifyMathJaxToolDependencies,
  verifyRuntimeUnusedImportPins,
} from "./runtime-mathjax-audit-evidence-inputs";
import { runtimeUnusedImportScan } from "katana-render-validation/runtime-unused/import-scan";
import { root, directory, currentReceipt } from "./mathjax-evidence-fixture";

test("MathJax executable pins preserve distinct hard-link paths", () => {
  const fixture = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "mathjax-tool-paths-")));
  try {
    const bun = path.join(fixture, "bun.exe");
    const bunx = path.join(fixture, "bunx.exe");
    const absoluteAlias = path.join(fixture, "absolute.exe");
    const relativeAlias = path.join(fixture, "relative.exe");
    const bytes = Buffer.from("executable fixture");
    fs.writeFileSync(bun, bytes);
    fs.linkSync(bun, bunx);
    fs.symlinkSync(bun, absoluteAlias);
    fs.symlinkSync(path.basename(bunx), relativeAlias);
    expect(fs.lstatSync(bun).ino).toBe(fs.lstatSync(bunx).ino);
    const identity = {
      sha256: createHash("sha256").update(bytes).digest("hex"),
      size: bytes.length,
    };
    expect([bun, bunx, absoluteAlias, relativeAlias].map(mathJaxToolRecord)).toEqual([
      { ...identity, path: bun },
      { ...identity, path: bunx },
      { ...identity, path: bun },
      { ...identity, path: bunx },
    ]);
  } finally {
    fs.rmSync(fixture, { recursive: true, force: true });
  }
});

test("definitions import scan resolves the real aliases without external packages", () => {
  const inputs = runtimeUnusedImportScan(
    root,
    ["scripts/runtime-bundles/bundle-runtime.ts"],
    (file) => fs.realpathSync(file),
  );
  expect(inputs.tools).toHaveLength(2);
  const resolve = createRequire(path.join(root, "package.json")).resolve;
  expect(inputs.tools).toContain(resolve("katana-diagram-bridge-scripts/bundle/bundle-runtime"));
  expect(inputs.tools).toContain(resolve("katana-diagram-bridge-scripts/bundle/runtime_bundle"));
  expect(inputs.dedicatedTools).toEqual([]);
  expect(inputs.sources).toHaveLength(2);
  expect(inputs.sources).toContain(
    path.join(root, "scripts/runtime-bundles/bundle-runtime.ts"),
  );
  expect(inputs.sources).toContain(
    path.join(root, "src/markdown/diagram_runtime/source/mathjax/runtime_definition.ts"),
  );
});

test("actual current MathJax evidence revalidates physical provenance and both diagnostic outcomes", () => {
  const evidence = readMathJaxAuditEvidence(root);
  expect(evidence.report.canonical.physicalSourceCount).toBe(219);
  expect(evidence.report.canonical.physicalInputPinCount).toBe(3);
  expect(evidence.report.diagnostics).toHaveLength(0);
  expect(evidence.unicode.diagnostics).toHaveLength(1);
  expect(evidence.unicode.exit).toBe(1);
});

test("MathJax evidence fingerprint is stable after complete validation", () => {
  const first = mathJaxEvidenceFingerprint(root);
  expect(first).toMatch(/^[a-f0-9]{64}$/);
  const receipt = currentReceipt();
  expect(first).toBe(
    createHash("sha256")
      .update(
        JSON.stringify({
          inputsAfter: receipt.inputsAfter,
          environment: receipt.environment,
          bunVersion: receipt.bunVersion,
        }),
      )
      .digest("hex"),
  );
});

test("MathJax evidence fingerprint CLI emits the stable schema", () => {
  const child = Bun.spawnSync(
    [process.execPath, "scripts/runtime-bundles/runtime-mathjax-audit-evidence.ts", "fingerprint"],
    {
      cwd: root,
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  expect(child.exitCode).toBe(0);
  expect(JSON.parse(Buffer.from(child.stdout).toString("utf8"))).toMatchObject({
    schema: "krr-mathjax-evidence-fingerprint-v1",
    fingerprint: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
});

test("MathJax import pin preflight CLI runs the existing input validation", () => {
  const child = Bun.spawnSync(
    [process.execPath, "scripts/runtime-bundles/runtime-mathjax-audit-evidence.ts", "preflight"],
    {
      cwd: root,
      env: { ...process.env, BIOME_BINARY: "untrusted-preflight-path" },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  expect(child.exitCode).toBe(1);
  expect(Buffer.from(child.stderr).toString("utf8")).toContain(
    "MathJax evidence rejects unpinned tool override",
  );
  expect(fs.readdirSync(directory)).toHaveLength(0);
});

test("fixed runtime regressions require every imported tool's physical bytes", () => {
  const imported = runtimeUnusedImportInputs(root);
  const pins = inputs(root);
  expect(() => verifyRuntimeUnusedImportPins(imported, pins)).not.toThrow();
  for (const name of [
    "@swc/core",
    "zod",
    "katana-diagram-bridge-scripts",
    "katana-render-validation",
  ]) {
    const prefix = path.join(root, "node_modules", name) + path.sep;
    expect(imported.tools.some((file) => file.startsWith(prefix))).toBe(true);
    const remaining = pins.filter((pin) => !pin.path.startsWith(prefix));
    expect(() => verifyRuntimeUnusedImportPins(imported, remaining)).toThrow(
      "not physically pinned",
    );
  }
});

test("invalid envelope and absent prepared evidence fail without acquisition", () => {
  for (const value of [
    null,
    {},
    [],
    { schema: "krr-mathjax-owned-evidence-v1", status: "completed" },
  ])
    expect(() => validateMathJaxAuditEvidence(root, value)).toThrow();
  expect(() => readMathJaxAuditEvidence(directory)).toThrow();
  expect(fs.readdirSync(directory)).toHaveLength(0);
});

test.each(["fdir", "picomatch", "@types/resolve"])(
  "actual tool dependency closure rejects omitted %s package pins",
  (name) => {
    const records = inputs(root);
    const ending = path.join("node_modules", name, "package.json");
    const remaining = records.filter((pin) => !pin.path.endsWith(ending));
    expect(remaining.length).toBeLessThan(records.length);
    expect(() => verifyMathJaxToolDependencies(remaining)).toThrow("absent from physical pins");
  },
);

registerEvidenceIntegrityCases();
