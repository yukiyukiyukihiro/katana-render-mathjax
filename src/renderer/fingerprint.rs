use super::api::RenderInput;
use katana_render_support::color_preset::DiagramColorPreset;

pub(super) struct CacheFingerprintOps;

impl CacheFingerprintOps {
    pub(super) fn with_resource(base: String, digest: Option<&str>) -> String {
        katana_render_support::fingerprint::CacheFingerprintOps::with_resource(base, digest)
    }

    pub(super) fn render(
        input: &RenderInput,
        runtime_version: &str,
        runtime_checksum: &str,
    ) -> String {
        katana_render_support::fingerprint::CacheFingerprintOps::render(
            input,
            runtime_version,
            runtime_checksum,
            env!("CARGO_PKG_VERSION"),
            include_str!("../markdown/diagram_runtime/generated/runtime-bundles.sha256"),
        )
    }
}

#[cfg(test)]
#[path = "fingerprint_tests.rs"]
mod tests;
