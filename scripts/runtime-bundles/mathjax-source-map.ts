import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { parseSync } from "@swc/core";
import { z } from "zod";
import {
  browserAstNodes,
  type RawUnusedSource,
} from "katana-render-validation/runtime-unused/origin";
import {
  Lines,
  mapIndex,
  sourceMapSchema,
} from "katana-render-validation/runtime-unused/source-map";
import { MATHJAX_SOURCE_PATH } from "./mathjax-module-paths";
import {
  sourceMapInputSchema,
  inspectionSchema,
  type MathJaxModuleSource,
  type MathJaxGlobalBinding,
} from "./mathjax-inspection-schema";
import { readSource } from "./mathjax-physical-inputs";
import { findGlobalAssignment, assertNoModuleTail } from "./mathjax-script-binding";
import { parseAssetJson } from "./mathjax-rollup-graph";

function parseAssetMap(
  value: z.infer<typeof inspectionSchema>,
): z.infer<typeof sourceMapInputSchema> {
  const map = sourceMapInputSchema.parse(value.output.map);
  if (map.file !== value.output.fileName) throw new Error("MathJax source map file drift");
  if (map.sources.length === 0 || map.sources.length !== map.sourcesContent.length)
    throw new Error("changed MathJax source map source count");
  if (value.sourceMapAsset.fileName !== `${value.output.fileName}.map`)
    throw new Error("MathJax source map asset name mismatch");
  if (!value.output.code.includes(`//# sourceMappingURL=${value.sourceMapAsset.fileName}`))
    throw new Error("MathJax output source map link is missing");
  if (
    !isDeepStrictEqual(parseAssetJson(value.sourceMapAsset.source), JSON.parse(JSON.stringify(map)))
  )
    throw new Error("MathJax source map asset drift");
  return map;
}

function readMapSources(
  root: string,
  map: z.infer<typeof sourceMapInputSchema>,
): {
  sources: MathJaxModuleSource[];
  sourceLines: Map<string, Lines>;
} {
  const sourceRecords: MathJaxModuleSource[] = [];
  const sourceLines = new Map<string, Lines>();
  for (const [index, sourcePath] of map.sources.entries()) {
    const source = readSource(root, sourcePath);
    const content = map.sourcesContent[index];
    if (content === undefined || source.code !== content)
      throw new Error(`MathJax source content drift: ${sourcePath}`);
    sourceLines.set(sourcePath, new Lines(source.code));
    sourceRecords.push({ sourcePath, sourceSha256: source.sha256, rawLength: source.code.length });
  }
  if (new Set(sourceRecords.map(({ sourcePath }) => sourcePath)).size !== sourceRecords.length)
    throw new Error("duplicate MathJax source-map source");
  return { sources: sourceRecords, sourceLines };
}

function bindGlobal(
  outputCode: string,
  raw: RawUnusedSource,
  map: z.infer<typeof sourceMapInputSchema>,
  sourceLines: ReadonlyMap<string, Lines>,
  renderPath: string,
): MathJaxGlobalBinding {
  const table = mapIndex(sourceMapSchema.parse(map), new Lines(outputCode), sourceLines);
  const rawNodes = browserAstNodes(parseSync(raw.code, { syntax: "ecmascript" }));
  const generatedNodes = browserAstNodes(parseSync(outputCode, { syntax: "ecmascript" }));
  const rawAssignment = findGlobalAssignment(raw.code, rawNodes);
  const generatedAssignment = findGlobalAssignment(outputCode, generatedNodes);
  const mapped: { source: string; offset: number }[] = [];
  for (let offset = generatedAssignment.start; offset < generatedAssignment.end; offset += 1) {
    const link = table.get(offset);
    if (link !== undefined && link !== null) mapped.push(link);
  }
  if (mapped.length < 2 || mapped.some((link) => link.source !== renderPath))
    throw new Error("MathJax global assignment is not source mapped");
  const min = Math.min(...mapped.map((link) => link.offset));
  const max = Math.max(...mapped.map((link) => link.offset));
  if (min < rawAssignment.start || max >= rawAssignment.end)
    throw new Error("MathJax global source map range drift");
  assertNoModuleTail(generatedNodes);
  return {
    sourcePath: MATHJAX_SOURCE_PATH,
    sourceSha256: raw.sha256,
    generatedStart: generatedAssignment.start,
    generatedEnd: generatedAssignment.end,
    rawStart: rawAssignment.start,
    rawEnd: rawAssignment.end,
  };
}

export function validateRawAndMap(
  root: string,
  value: z.infer<typeof inspectionSchema>,
  renderId: string,
): {
  sources: MathJaxModuleSource[];
  map: z.infer<typeof sourceMapInputSchema>;
  raw: RawUnusedSource;
  global: MathJaxGlobalBinding;
} {
  const map = parseAssetMap(value);
  const { sources, sourceLines } = readMapSources(root, map);
  const renderPath = path.relative(root, renderId).split(path.sep).join("/");
  if (!map.sources.includes(renderPath))
    throw new Error("MathJax render source is absent from map");
  const raw = readSource(root, MATHJAX_SOURCE_PATH);
  const renderIndex = map.sources.indexOf(renderPath);
  if (map.sourcesContent[renderIndex] !== raw.code)
    throw new Error("MathJax render source hash drift");
  const global = bindGlobal(value.output.code, raw, map, sourceLines, renderPath);
  return { sources, map, raw, global };
}
