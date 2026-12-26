import { stageRustFactsRegistryInputs } from "katana-render-validation/native-build/rust-facts-registry-inputs";
import profile from "../../crates/katana-mathjax-rust-facts/owner-inputs.json" with { type: "json" };

if (import.meta.main) {
  const [root, ...rest] = Bun.argv.slice(2);
  if (!root || rest.length !== 0) throw new Error("usage: rust-facts-owner-sources.ts <owner-root>");
  stageRustFactsRegistryInputs(root, await Bun.stdin.json(), profile.rustInputs);
}
