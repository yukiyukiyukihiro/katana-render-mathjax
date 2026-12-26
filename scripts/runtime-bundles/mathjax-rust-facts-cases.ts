import { expect, test } from "bun:test";
import {
  inspectMathJaxRustFacts,
  parseMathJaxRustFactsOutput,
  validateMathJaxRustFacts,
} from "./runtime-unused-mathjax";
import { root, rustFacts } from "./mathjax-report-fixture";

export function registerRustFactCases(): void {
  test("the guarded Rust facts route binds the live parser, facts, and input inventory", () => {
    expect(rustFacts).toMatchObject({
      schema: "kdr-linter/mathjax-static-facts/v1",
      status: "verified",
      parser: {
        crate: "syn",
        resolvedVersion: "3.0.10",
        features: ["full", "visit"],
        spanLocations: true,
      },
    });
    expect(rustFacts.facts).toHaveLength(13);
    expect(rustFacts.facts.map((fact) => fact.id)).toContain("default-materializer");
    expect(Object.keys(rustFacts.inputSha256)).toHaveLength(22);
    expect(Object.keys(rustFacts.inputSha256)).toEqual(
      expect.arrayContaining([
        "crates/katana-render-runtime/src/markdown/runtime_resource_loader.rs",
        "crates/katana-render-runtime/src/markdown/mermaid_renderer/render.rs",
        "crates/katana-render-runtime/src/renderer/backends/mermaid.rs",
        "crates/katana-render-runtime/src/resource_bytes.rs",
      ]),
    );
    expect(
      rustFacts.inputSha256["crates/katana-render-runtime/src/markdown/runtime_assets.rs"],
    ).toMatch(/^[a-f0-9]{64}$/);
    expect(rustFacts.generatedGlobalVerified).toBe(false);
    expect(rustFacts.overrideContentVerified).toBe(false);
  });

  test.each([
    [
      "schema",
      (value: ReturnType<typeof inspectMathJaxRustFacts>) => Reflect.set(value, "schema", "forged"),
    ],
    [
      "fact ID",
      (value: ReturnType<typeof inspectMathJaxRustFacts>) => {
        const fact = value.facts[0];
        if (!fact) throw new Error("missing fact fixture");
        fact.id = "forged";
      },
    ],
    [
      "default materializer fact",
      (value: ReturnType<typeof inspectMathJaxRustFacts>) => {
        value.facts = value.facts.filter((fact) => fact.id !== "default-materializer");
      },
    ],
    [
      "input inventory",
      (value: ReturnType<typeof inspectMathJaxRustFacts>) => {
        delete value.inputSha256["Cargo.lock"];
      },
    ],
    [
      "fact path",
      (value: ReturnType<typeof inspectMathJaxRustFacts>) => {
        const fact = value.facts[0];
        if (!fact) throw new Error("missing fact fixture");
        fact.path = "forged.rs";
      },
    ],
    [
      "fact span",
      (value: ReturnType<typeof inspectMathJaxRustFacts>) => {
        const fact = value.facts[0];
        if (!fact) throw new Error("missing fact fixture");
        fact.range.lineStart = 0;
      },
    ],
    [
      "reversed fact range",
      (value: ReturnType<typeof inspectMathJaxRustFacts>) => {
        const fact = value.facts.find((item) => item.id === "default-materializer");
        if (!fact) throw new Error("missing materializer fact fixture");
        [fact.range.lineStart, fact.range.lineEnd] = [fact.range.lineEnd, fact.range.lineStart];
        [fact.range.columnStart, fact.range.columnEnd] = [
          fact.range.columnEnd,
          fact.range.columnStart,
        ];
      },
    ],
    [
      "out-of-file fact range",
      (value: ReturnType<typeof inspectMathJaxRustFacts>) => {
        const fact = value.facts.find((item) => item.id === "default-materializer");
        if (!fact) throw new Error("missing materializer fact fixture");
        fact.range.lineStart = 999_999;
        fact.range.lineEnd = 999_999;
        fact.range.columnStart = 1;
        fact.range.columnEnd = 2;
      },
    ],
    [
      "source pin",
      (value: ReturnType<typeof inspectMathJaxRustFacts>) => {
        value.inputSha256["Cargo.lock"] = "0".repeat(64);
      },
    ],
    [
      "shared read helper omitted",
      (value: ReturnType<typeof inspectMathJaxRustFacts>) => {
        delete value.inputSha256["crates/katana-render-runtime/src/markdown/runtime_assets.rs"];
      },
    ],
    [
      "shared byte resource omitted",
      (value: ReturnType<typeof inspectMathJaxRustFacts>) => {
        delete value.inputSha256["crates/katana-render-runtime/src/resource_bytes.rs"];
      },
    ],
    [
      "shared byte resource hash",
      (value: ReturnType<typeof inspectMathJaxRustFacts>) => {
        value.inputSha256["crates/katana-render-runtime/src/resource_bytes.rs"] = "0".repeat(64);
      },
    ],
    [
      "shared read helper hash",
      (value: ReturnType<typeof inspectMathJaxRustFacts>) => {
        value.inputSha256["crates/katana-render-runtime/src/markdown/runtime_assets.rs"] = "0".repeat(
          64,
        );
      },
    ],
  ])("Rust facts reject mutated %s", (_name, mutate) => {
    const value = structuredClone(rustFacts);
    mutate(value);
    expect(() => validateMathJaxRustFacts(root, value)).toThrow();
  });

  test("Rust facts reject empty or trailing unknown command output", () => {
    expect(() => parseMathJaxRustFactsOutput(root, "")).toThrow("no JSON");
    expect(() => parseMathJaxRustFactsOutput(root, `${JSON.stringify(rustFacts)}\nforged`)).toThrow(
      "invalid",
    );
  });

  test("Rust facts reject stale or failed guarded-tool metadata", () => {
    const failed = structuredClone(rustFacts);
    Reflect.set(failed, "status", "failed");
    expect(() => validateMathJaxRustFacts(root, failed)).toThrow();
    const staleParser = structuredClone(rustFacts);
    Reflect.set(staleParser.parser, "resolvedVersion", "3.0.9");
    expect(() => validateMathJaxRustFacts(root, staleParser)).toThrow();
  });
}
