import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { z } from "zod";
import {
  canonicalRegularFile,
  fileSha256,
  type FileRecord,
} from "katana-render-validation/native-build/file-records";

export function record(file: string): FileRecord {
  const canonical = canonicalRegularFile(file, "MathJax evidence input");
  return { path: canonical, sha256: fileSha256(canonical), size: fs.statSync(canonical).size };
}

export function mathJaxToolRecord(lookup: string): FileRecord {
  const selected = fs.statSync(lookup, { bigint: true });
  const visited = new Set<string>();
  let candidate = lookup;
  for (;;) {
    // Bun はファイルを realpath すると macOS で別のハードリンク名を返すことがある。
    const parent = fs.realpathSync(path.dirname(candidate));
    const file = path.join(parent, path.basename(candidate));
    const physical = fs.lstatSync(file, { bigint: true });
    if (physical.isFile()) {
      if (selected.dev !== physical.dev || selected.ino !== physical.ino)
        throw new Error("MathJax executable does not match the selected regular file");
      return { path: file, sha256: fileSha256(file), size: Number(physical.size) };
    }
    if (!physical.isSymbolicLink() || visited.has(file))
      throw new Error("MathJax executable does not resolve to a regular file");
    visited.add(file);
    const target = fs.readlinkSync(file);
    // 相対リンクを正規化すると、ディレクトリリンクを含む ../ の意味が変わる。
    candidate = path.isAbsolute(target)
      ? target
      : `${parent}${parent.endsWith(path.sep) ? "" : path.sep}${target}`;
  }
}

export function verifyMathJaxToolDependencies(records: FileRecord[]) {
  const pins = new Set(records.map((entry) => entry.path));
  for (const manifest of records.filter(
    (entry) =>
      /\/node_modules\/(?:@[^/]+\/)?[^/]+\/package\.json$/.test(
        entry.path.split(path.sep).join("/"),
      ) && !entry.path.includes(`${path.sep}@mathjax${path.sep}`),
  )) {
    const metadata = z
      .object({
        dependencies: z.record(z.string(), z.string()).optional(),
        optionalDependencies: z.record(z.string(), z.string()).optional(),
      })
      .parse(JSON.parse(fs.readFileSync(manifest.path, "utf8")));
    for (const [name, optional] of [
      ...Object.keys(metadata.dependencies ?? {}).map((name) => [name, false] as const),
      ...Object.keys(metadata.optionalDependencies ?? {}).map((name) => [name, true] as const),
    ]) {
      const resolved = resolveMathJaxToolDependency(manifest.path, name, optional);
      if (resolved === null) continue;
      if (!pins.has(canonicalRegularFile(resolved, "MathJax resolved dependency")))
        throw new Error(`MathJax tool dependency is absent from physical pins: ${name}`);
    }
  }
}

function resolveMathJaxToolDependency(manifest: string, name: string, optional: boolean) {
  const resolver = createRequire(manifest);
  try {
    return resolver.resolve(`${name}/package.json`);
  } catch (error) {
    const code = z.object({ code: z.string() }).safeParse(error);
    if (
      code.success &&
      code.data.code === "MODULE_NOT_FOUND" &&
      optional &&
      !resolver.resolve.paths(name)?.some((directory) => fs.existsSync(path.join(directory, name)))
    )
      return null;
    if (!code.success || code.data.code !== "ERR_PACKAGE_PATH_NOT_EXPORTED") throw error;
    return nearestMathJaxToolManifest(resolver.resolve(name), name);
  }
}

function nearestMathJaxToolManifest(entry: string, name: string) {
  let directory = path.dirname(entry);
  for (;;) {
    const manifest = path.join(directory, "package.json");
    if (
      fs.existsSync(manifest) &&
      z.object({ name: z.string().optional() }).parse(JSON.parse(fs.readFileSync(manifest, "utf8")))
        .name === name
    )
      return manifest;
    if (directory === path.dirname(directory))
      throw new Error("MathJax tool dependency manifest is unresolved");
    directory = path.dirname(directory);
  }
}
