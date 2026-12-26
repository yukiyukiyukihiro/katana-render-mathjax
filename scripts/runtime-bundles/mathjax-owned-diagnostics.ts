import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { type FileRecord } from "katana-render-validation/native-build/file-records";
import { inspectUnusedBiomeDiagnostics } from "katana-render-validation/runtime-unused/biome";
import {
  type RawUnusedSource,
  type UnusedDiagnostic,
} from "katana-render-validation/runtime-unused/origin";
import { Lines } from "katana-render-validation/runtime-unused/source-map";
import { MATHJAX_SOURCE_PATH } from "./mathjax-module-paths";
import {
  type MathJaxModuleInspectionInput,
  type MathJaxModuleOrigin,
} from "./mathjax-inspection-schema";
import { readSource } from "./mathjax-physical-inputs";
import {
  validateTrustedMathJaxInspection,
  createMathJaxModuleInspector,
} from "./mathjax-module-inspection";

export const MATHJAX_OWNED_DIAGNOSTIC_NAME = "mathjax-owned-raw";

export interface MathJaxDiagnosticsResult {
  readonly diagnostics: readonly UnusedDiagnostic[];
  readonly exit: number;
  readonly codeSha256: string;
}

export type MathJaxDiagnosticsRunner = (name: string, code: string) => MathJaxDiagnosticsResult;

export interface MathJaxOwnedRawBinding {
  readonly diagnostic: UnusedDiagnostic;
  readonly sourcePath: typeof MATHJAX_SOURCE_PATH;
  readonly sourceSha256: string;
  readonly start: number;
  readonly end: number;
  readonly rawText: string;
}

export interface MathJaxOwnedRawReport {
  readonly auditOnly: true;
  readonly acceptedConsumerClosure: false;
  readonly incompleteConsumer: "MathJax ESM consumer (not a classic program)";
  readonly sourcePath: typeof MATHJAX_SOURCE_PATH;
  readonly sourceSha256: string;
  readonly rawLength: number;
  readonly diagnosticName: typeof MATHJAX_OWNED_DIAGNOSTIC_NAME;
  readonly diagnostics: readonly MathJaxOwnedRawBinding[];
  readonly diagnosticExit: number;
  readonly canonical: {
    readonly moduleCount: number;
    readonly staticImportCount: number;
    readonly sourceMapSourceCount: number;
    readonly physicalSourceCount: number;
    readonly physicalInputPinCount: number;
    readonly canonicalOutputSha256: string;
    readonly canonicalInspectionGlobalVerified: true;
  };
}

export function bindMathJaxOwnedDiagnostics(
  root: string,
  directory: string,
  name: string,
  raw: RawUnusedSource,
  diagnostics: readonly UnusedDiagnostic[],
): readonly MathJaxOwnedRawBinding[] {
  const expectedFile = path.resolve(directory, `${name}.js`);
  const lines = new Lines(raw.code);
  return diagnostics.map((diagnostic) => {
    if (path.resolve(root, diagnostic.location.path) !== expectedFile)
      throw new Error("MathJax diagnostic source does not match owned temporary input");
    const start = lines.biome(diagnostic.location.start.line, diagnostic.location.start.column);
    const end = lines.biome(diagnostic.location.end.line, diagnostic.location.end.column);
    if (end <= start) throw new Error("MathJax diagnostic range is empty or reversed");
    return {
      diagnostic,
      sourcePath: MATHJAX_SOURCE_PATH,
      sourceSha256: raw.sha256,
      start,
      end,
      rawText: raw.code.slice(start, end),
    };
  });
}

export async function auditMathJaxOwnedSource(
  root: string,
  directory: string,
  runDiagnostics: MathJaxDiagnosticsRunner,
  observeInspection?: (inspection: MathJaxModuleInspectionInput) => void,
): Promise<MathJaxOwnedRawReport> {
  const inspector = await createMathJaxModuleInspector(root, observeInspection);
  const before = inspector.inspectCanonical();
  const source = before.physicalSources.find((entry) => entry.sourcePath === MATHJAX_SOURCE_PATH);
  if (!source) throw new Error("MathJax owned render source is missing from physical inventory");
  const raw = readSource(root, MATHJAX_SOURCE_PATH);
  if (raw.sha256 !== source.sourceSha256 || raw.code.length !== source.rawLength)
    throw new Error("MathJax owned render source pin changed before diagnostics");
  const result = runDiagnostics(MATHJAX_OWNED_DIAGNOSTIC_NAME, raw.code);
  if (result.codeSha256 !== raw.sha256) throw new Error("MathJax diagnostic input hash changed");
  const validatedDiagnostics = inspectUnusedBiomeDiagnostics(result.diagnostics, result.exit);
  const diagnostics = bindMathJaxOwnedDiagnostics(
    root,
    directory,
    MATHJAX_OWNED_DIAGNOSTIC_NAME,
    raw,
    validatedDiagnostics,
  );
  const after = inspector.inspectCanonical();
  const afterSource = after.physicalSources.find(
    (entry) => entry.sourcePath === MATHJAX_SOURCE_PATH,
  );
  if (!afterSource || !isDeepStrictEqual(afterSource, source))
    throw new Error("MathJax owned render source pin changed after diagnostics");
  return ownedRawReport(after, raw, diagnostics, result.exit);
}

export function readMathJaxOwnedAuditEvidence(
  root: string,
  directory: string,
  inspection: unknown,
  result: MathJaxDiagnosticsResult,
  inputPins?: readonly FileRecord[],
): MathJaxOwnedRawReport {
  const origin = validateTrustedMathJaxInspection(root, inspection);
  if (
    inputPins &&
    [...origin.physicalSources, ...origin.physicalInputPins].some(
      (source) =>
        !inputPins.some(
          (pin) =>
            pin.path === path.resolve(root, source.sourcePath) &&
            pin.sha256 === source.sourceSha256,
        ),
    )
  )
    throw new Error("MathJax inspection source/input is absent from acquisition pins");
  const raw = readSource(root, MATHJAX_SOURCE_PATH);
  if (result.codeSha256 !== raw.sha256) throw new Error("MathJax diagnostic input hash changed");
  const diagnostics = bindMathJaxOwnedDiagnostics(
    root,
    directory,
    MATHJAX_OWNED_DIAGNOSTIC_NAME,
    raw,
    inspectUnusedBiomeDiagnostics(result.diagnostics, result.exit),
  );
  return ownedRawReport(origin, raw, diagnostics, result.exit);
}

function ownedRawReport(
  origin: MathJaxModuleOrigin,
  raw: RawUnusedSource,
  diagnostics: readonly MathJaxOwnedRawBinding[],
  diagnosticExit: number,
): MathJaxOwnedRawReport {
  return {
    auditOnly: true,
    acceptedConsumerClosure: false,
    incompleteConsumer: "MathJax ESM consumer (not a classic program)",
    sourcePath: MATHJAX_SOURCE_PATH,
    sourceSha256: raw.sha256,
    rawLength: raw.code.length,
    diagnosticName: MATHJAX_OWNED_DIAGNOSTIC_NAME,
    diagnostics,
    diagnosticExit,
    canonical: {
      moduleCount: origin.moduleCount,
      staticImportCount: origin.staticImportCount,
      sourceMapSourceCount: origin.sourceMapSourceCount,
      physicalSourceCount: origin.physicalSources.length,
      physicalInputPinCount: origin.physicalInputPins.length,
      canonicalOutputSha256: origin.canonicalOutputSha256,
      canonicalInspectionGlobalVerified: true,
    },
  };
}
