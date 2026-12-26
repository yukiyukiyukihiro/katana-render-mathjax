import path from "node:path";
import { readMathJaxAuditEvidence } from "./runtime-mathjax-audit-evidence";
import { inspectMathJaxRustFacts } from "./runtime-unused-mathjax";

export const root = path.resolve(import.meta.dir, "../..");
// 準備済みhost/evidenceの検証をmodule読み込み時に一度だけ行い、5秒のBun hook制限による子process中断を防ぐ。
export const evidence = readMathJaxAuditEvidence(root);
export const rustFacts = inspectMathJaxRustFacts(root);
