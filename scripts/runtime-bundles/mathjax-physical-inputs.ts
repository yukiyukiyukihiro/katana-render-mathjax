import fs from "node:fs";
import path from "node:path";
import { mathjaxRustFactsSources } from "../mathjax/owner-profile";
import {
  physicalUnusedSource,
  type RawUnusedSource,
} from "katana-render-validation/runtime-unused/origin";
import { MATHJAX_INPUT_PATHS } from "./mathjax-module-paths";
import { type MathJaxModuleSource } from "./mathjax-inspection-schema";

export function safeRelative(root: string, name: string): string {
  const physical = mathjaxRustFactsSources.logicalToPhysical[name] ?? name;
  if (
    physical.length === 0 ||
    physical.includes("\\") ||
    path.posix.isAbsolute(physical) ||
    path.win32.isAbsolute(physical) ||
    path.posix.normalize(physical) !== physical ||
    physical.split("/").some((part) => part === "." || part === "..")
  )
    throw new Error(`unsafe MathJax source path: ${name}`);
  const absolute = path.resolve(root, physical);
  if (absolute !== root && !absolute.startsWith(`${root}${path.sep}`))
    throw new Error(`MathJax source escapes repository: ${name}`);
  let current = root;
  for (const part of physical.split("/")) {
    current = path.join(current, part);
    if (fs.lstatSync(current).isSymbolicLink())
      throw new Error(`MathJax source path contains symlink: ${name}`);
  }
  if (!fs.lstatSync(absolute).isFile()) throw new Error(`MathJax source is not a file: ${name}`);
  if (fs.realpathSync(absolute) !== absolute)
    throw new Error(`MathJax source path is not canonical: ${name}`);
  return absolute;
}

export function readSource(root: string, name: string): RawUnusedSource {
  return physicalUnusedSource(fs.readFileSync(safeRelative(root, name)));
}

export function readInputPins(root: string): MathJaxModuleSource[] {
  return MATHJAX_INPUT_PATHS.map((sourcePath) => {
    const source = readSource(root, sourcePath);
    return {
      sourcePath: mathjaxRustFactsSources.logicalToPhysical[sourcePath] ?? sourcePath,
      sourceSha256: source.sha256,
      rawLength: source.code.length,
    };
  });
}
