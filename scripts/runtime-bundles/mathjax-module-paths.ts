
export const MATHJAX_MODULE_ENTRY = "\0krr-runtime-bundle:mathjax.js";
export const MATHJAX_SOURCE_PATH =
  "src/markdown/mathjax_renderer/js_runtime/render_mathjax.js";
export const MATHJAX_GLOBAL = "katanaRunMathJaxRuntime";

export const MATHJAX_STATIC_IMPORTS = [
  "@mathjax/src/mjs/adaptors/liteAdaptor.js",
  "@mathjax/src/mjs/handlers/html.js",
  "@mathjax/src/mjs/input/tex.js",
  "@mathjax/src/mjs/mathjax.js",
  "@mathjax/src/mjs/output/svg.js",
] as const;
export const MATHJAX_INPUT_PATHS = [
  "crates/katana-render-runtime/src/markdown/diagram_runtime/source/mathjax/runtime_definition.ts",
  "package.json",
  "bun.lock",
] as const;
