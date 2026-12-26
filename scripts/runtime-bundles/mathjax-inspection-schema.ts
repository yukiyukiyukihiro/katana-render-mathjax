import { z } from "zod";
import { MATHJAX_MODULE_ENTRY, MATHJAX_SOURCE_PATH } from "./mathjax-module-paths";

export const sourceMapInputSchema = z.strictObject({
  version: z.literal(3),
  file: z.string(),
  sources: z.array(z.string()),
  sourcesContent: z.array(z.string()),
  names: z.array(z.string()),
  mappings: z.string(),
  ranges: z.array(z.string()),
  scopes: z.array(z.string().nullable()),
  x_google_ignoreList: z.array(z.number().int().nonnegative()).optional(),
}).refine((map) => map.scopes.length === map.sources.length, {
  message: "MathJax source map scope count mismatch",
});
const moduleSchema = z.strictObject({
  id: z.string(),
  code: z.string().nullable(),
  importedIds: z.array(z.string()),
  dynamicallyImportedIds: z.array(z.string()),
  importers: z.array(z.string()),
  dynamicImporters: z.array(z.string()),
  isEntry: z.boolean(),
  isExternal: z.boolean(),
  isIncluded: z.boolean().nullable(),
});
const outputSchema = z.strictObject({
  fileName: z.string(),
  code: z.string().min(1),
  facadeModuleId: z.string().nullable(),
  isDynamicEntry: z.boolean(),
  isEntry: z.boolean(),
  isImplicitEntry: z.boolean(),
  moduleIds: z.array(z.string()),
  name: z.string(),
  dynamicImports: z.array(z.string()),
  imports: z.array(z.string()),
  modules: z.record(z.string(), z.unknown()),
  map: z.unknown(),
});
export const inspectionSchema = z.strictObject({
  input: z.string(),
  modules: z.array(moduleSchema),
  output: outputSchema,
  sourceMapAsset: z.strictObject({
    fileName: z.string(),
    source: z.union([z.string(), z.instanceof(Uint8Array)]),
  }),
});
export type MathJaxModuleInspectionInput = z.input<typeof inspectionSchema>;

export interface MathJaxModuleSource {
  readonly sourcePath: string;
  readonly sourceSha256: string;
  readonly rawLength: number;
}

export interface MathJaxGlobalBinding {
  readonly sourcePath: typeof MATHJAX_SOURCE_PATH;
  readonly sourceSha256: string;
  readonly generatedStart: number;
  readonly generatedEnd: number;
  readonly rawStart: number;
  readonly rawEnd: number;
}

export interface MathJaxModuleOrigin {
  readonly acceptedConsumerClosure: false;
  readonly auditOnly: true;
  readonly incompleteConsumer: "MathJax ESM consumer (not a classic program)";
  readonly input: typeof MATHJAX_MODULE_ENTRY;
  readonly moduleCount: number;
  readonly staticImportCount: number;
  readonly sourceMapSourceCount: number;
  readonly externalNodeCount: number;
  readonly dynamicNodeCount: number;
  readonly canonicalOutputSha256: string;
  readonly physicalSources: readonly MathJaxModuleSource[];
  readonly physicalInputPins: readonly MathJaxModuleSource[];
  readonly global: MathJaxGlobalBinding;
  readonly canonicalInspectionGlobalVerified: true;
  readonly rustCallerVerified: false;
  readonly overrideRouteVerified: false;
}

export interface MathJaxModuleInspector {
  readonly inspect: (candidate: unknown) => MathJaxModuleOrigin;
  readonly inspectCanonical: () => MathJaxModuleOrigin;
}
