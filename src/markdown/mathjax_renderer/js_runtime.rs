use super::js_runtime_scripts::MathJaxRuntimeScripts;
#[cfg(test)]
use crate::markdown::runtime_resource_loader::RuntimeResourceLoader as runtime_resource_loader;
use katana_render_support::color_preset::DiagramColorPreset;
use serde::Deserialize;
#[cfg(test)]
use std::{borrow::Cow, path::Path};

pub(super) struct MathJaxJsRuntimeOps;

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
enum MathJaxRuntimeResponse {
    Svg { svg: String },
    Error { message: String },
}

impl MathJaxJsRuntimeOps {
    #[cfg(test)]
    pub(super) fn render(
        source: &str,
        mathjax_js: &Path,
        preset: &DiagramColorPreset,
        display: bool,
    ) -> Result<String, String> {
        Self::render_with_origin(source, mathjax_js, preset, display, false)
    }

    #[cfg(test)]
    pub(super) fn render_with_origin(
        source: &str,
        mathjax_js: &Path,
        preset: &DiagramColorPreset,
        display: bool,
        bundled: bool,
    ) -> Result<String, String> {
        let mathjax_source = if bundled {
            Cow::Borrowed(MathJaxRuntimeScripts::runtime_source())
        } else {
            Cow::Owned(runtime_source_from(mathjax_js)?)
        };
        Self::render_bundle(source, &mathjax_source, preset, display)
    }

    pub(super) fn render_bundle(
        source: &str,
        mathjax_source: &str,
        preset: &DiagramColorPreset,
        display: bool,
    ) -> Result<String, String> {
        let request = MathJaxRenderRequest::new(source, preset, display);
        let request_json = request.to_json_value().to_string();
        let scripts = MathJaxRuntimeScripts::build(mathjax_source, &request_json);
        let output = katana_diagram_bridge::DiagramV8Runtime::render(&scripts)?;
        match parse_response(&output)? {
            MathJaxRuntimeResponse::Svg { svg } => Ok(svg),
            MathJaxRuntimeResponse::Error { message } => Err(message),
        }
    }
}

#[cfg(test)]
fn runtime_source_from(mathjax_js: &Path) -> Result<String, String> {
    match runtime_resource_loader::read_file(mathjax_js) {
        Ok(source) => Ok(source),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Err(format!(
            "MathJax runtime asset is not installed: {}",
            mathjax_js.display()
        )),
        Err(error) => Err(format!(
            "MathJax runtime asset could not be read: {}: {error}",
            mathjax_js.display()
        )),
    }
}

struct MathJaxRenderRequest<'a> {
    source: &'a str,
    display: bool,
    text: &'a str,
    dark_mode: bool,
}

impl<'a> MathJaxRenderRequest<'a> {
    fn new(source: &'a str, preset: &'a DiagramColorPreset, display: bool) -> Self {
        Self {
            source,
            display,
            text: preset.text.as_ref(),
            dark_mode: preset.dark_mode,
        }
    }

    fn to_json_value(&self) -> serde_json::Value {
        serde_json::json!({
            "source": self.source,
            "display": self.display,
            "text": self.text,
            "darkMode": self.dark_mode,
        })
    }
}

fn parse_response(output: &str) -> Result<MathJaxRuntimeResponse, String> {
    serde_json::from_str(output).map_err(|err| format!("Invalid MathJax runtime response: {err}"))
}

#[cfg(test)]
#[path = "js_runtime_tests.rs"]
mod tests;
