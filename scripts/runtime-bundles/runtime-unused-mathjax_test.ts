import { sourceMapInputSchema } from "./mathjax-inspection-schema";
import { registerRustFactCases } from "./mathjax-rust-facts-cases";
import fs from "node:fs";
import path from "node:path";
import { expect, test } from "bun:test";
import { inspectUnusedBiomeDiagnostics } from "katana-render-validation/runtime-unused/biome";
import { bindMathJaxOwnedDiagnostics, MATHJAX_SOURCE_PATH } from "./runtime-unused-mathjax";
import { physicalUnusedSource } from "katana-render-validation/runtime-unused/origin";
import { root, evidence } from "./mathjax-report-fixture";

test("current physical actual MathJax producer evidence reports its empty unused result", () => {
  const report = evidence.report;

  expect(report).toMatchObject({
    auditOnly: true,
    acceptedConsumerClosure: false,
    incompleteConsumer: "MathJax ESM consumer (not a classic program)",
    sourcePath: MATHJAX_SOURCE_PATH,
    diagnosticExit: 0,
    canonical: {
      physicalSourceCount: 219,
      physicalInputPinCount: 3,
      canonicalInspectionGlobalVerified: true,
    },
  });
  expect(report.diagnostics).toHaveLength(0);
});

registerRustFactCases();

test("current physical actual Unicode diagnostic evidence binds and rejects invalid raw spans", () => {
  const { directory, unicode: result } = evidence;
  const { code } = result;
  expect(code).toBe(
    `${fs.readFileSync(path.join(root, MATHJAX_SOURCE_PATH), "utf8")}\nconst displayed = "😀";\nconst unused_Ω = "😀";\nconsole.log(displayed);\n`,
  );
  expect(result.diagnostics).toHaveLength(1);
  const diagnostic = result.diagnostics[0];
  if (!diagnostic) throw new Error("missing real Unicode unused diagnostic");
  const bindings = bindMathJaxOwnedDiagnostics(
    root,
    directory,
    "mathjax-unicode-unused",
    physicalUnusedSource(Buffer.from(code)),
    result.diagnostics,
  );
  const expectedStart = code.indexOf("unused_Ω");
  const expectedEnd = expectedStart + "unused_Ω".length;
  expect(expectedStart).toBeGreaterThan(0);
  expect(bindings[0]).toMatchObject({
    sourcePath: MATHJAX_SOURCE_PATH,
    rawText: "unused_Ω",
    start: expectedStart,
    end: expectedEnd,
  });
  expect(() =>
    bindMathJaxOwnedDiagnostics(
      root,
      directory,
      "mathjax-unicode-unused",
      physicalUnusedSource(Buffer.from(code)),
      [
        {
          ...diagnostic,
          location: { ...diagnostic.location, path: "outside.js" },
        },
      ],
    ),
  ).toThrow("source does not match");
  expect(() =>
    bindMathJaxOwnedDiagnostics(
      root,
      directory,
      "mathjax-unicode-unused",
      physicalUnusedSource(Buffer.from(code)),
      [
        {
          ...diagnostic,
          location: {
            ...diagnostic.location,
            start: { ...diagnostic.location.start, column: 0 },
          },
        },
      ],
    ),
  ).toThrow("invalid Biome column");
});

test("MathJax callback diagnostics reject invalid exit and diagnostic contracts", () => {
  const diagnostic = {
    severity: "warning" as const,
    category: "lint/correctness/noUnusedVariables",
    message: "unused",
    location: {
      path: "mathjax-owned-raw.js",
      start: { line: 1, column: 1 },
      end: { line: 1, column: 2 },
    },
  };
  expect(() => inspectUnusedBiomeDiagnostics([], 17)).toThrow("incomplete/failed Biome report");
  expect(() =>
    inspectUnusedBiomeDiagnostics([{ ...diagnostic, category: "lint/unknown" }], 1),
  ).toThrow("unknown Biome diagnostic");
  expect(() => inspectUnusedBiomeDiagnostics([{ ...diagnostic, severity: "error" }], 1)).toThrow(
    "unknown Biome diagnostic",
  );
});

test("Rollup map metadata follows each source and rejects unexpected fields", () => {
  const map = {
    version: 3 as const, file: "output.js", sources: ["input.js"], sourcesContent: ["let x = 1;"],
    names: [], mappings: "AAAA", scopes: [null], ranges: ["AA"],
  };
  expect(sourceMapInputSchema.parse(map)).toEqual(map);
  expect(() => sourceMapInputSchema.parse({ ...map, scopes: [] })).toThrow();
  expect(() => sourceMapInputSchema.parse({ ...map, ranges: [false] })).toThrow();
  expect(() => sourceMapInputSchema.parse({ ...map, unexpected: true })).toThrow();
});
