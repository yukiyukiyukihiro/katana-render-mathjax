import fs from "node:fs";
import path from "node:path";
import { expect, test } from "bun:test";
import {
  readMathJaxAuditEvidence,
  validateMathJaxAuditEvidence,
} from "./runtime-mathjax-audit-evidence";
import { inputs, record } from "./runtime-mathjax-audit-evidence-inputs";
import { inspectUnusedBiomeReport } from "katana-render-validation/runtime-unused/biome";
import { readMathJaxOwnedAuditEvidence } from "./runtime-unused-mathjax";
import { root, objectSchema, objectsSchema, currentReceipt } from "./mathjax-evidence-fixture";
import { mutations } from "./mathjax-evidence-changes";

export function registerEvidenceIntegrityCases(): void {
  test.each(mutations)("actual evidence rejects mutated %s", (_name, mutate) => {
    const receipt = currentReceipt();
    mutate(receipt);
    expect(() => validateMathJaxAuditEvidence(root, receipt)).toThrow();
  });

  test.each(["map", "sourceMapAsset", "modules"])(
    "physical inspection consumer rejects actual %s transport drift",
    (field) => {
      const evidence = readMathJaxAuditEvidence(root);
      const inspection = objectSchema.parse(
        JSON.parse(fs.readFileSync(path.join(evidence.directory, "inspection.json"), "utf8")),
      );
      if (field === "map") {
        const output = objectSchema.parse(inspection.output);
        output.map = {};
        inspection.output = output;
      } else inspection[field] = [];
      expect(() =>
        readMathJaxOwnedAuditEvidence(root, evidence.directory, inspection, {
          diagnostics: inspectUnusedBiomeReport(
            JSON.parse(
              fs.readFileSync(path.join(evidence.directory, "mathjax-owned-raw.json"), "utf8"),
            ),
            evidence.report.diagnosticExit,
          ),
          exit: evidence.report.diagnosticExit,
          codeSha256: evidence.report.sourceSha256,
        }),
      ).toThrow();
    },
  );

  test("actual NewCM font metadata and SVG module belong to acquisition pins", () => {
    const pins = inputs(root);
    for (const relative of ["package.json", "mjs/svg.js"]) {
      const file = path.join(root, "node_modules/@mathjax/mathjax-newcm-font", relative);
      expect(pins).toContainEqual(record(file));
    }
  });

  test.each(["package.json", "mjs/svg.js"])(
    "current evidence rejects omitted NewCM font %s acquisition pins",
    (relative) => {
      const value = currentReceipt();
      const file = path.join(root, "node_modules/@mathjax/mathjax-newcm-font", relative);
      for (const field of ["inputsBefore", "inputsAfter"]) {
        const pins = objectsSchema.parse(value[field]);
        const remaining = pins.filter((pin) => pin.path !== file);
        expect(remaining).toHaveLength(pins.length - 1);
        value[field] = remaining;
      }
      expect(() => validateMathJaxAuditEvidence(root, value)).toThrow("input drift");
    },
  );
}
