use super::*;

pub(super) fn renderer() -> Result<MathJaxRenderer, Box<dyn std::error::Error>> {
    Ok(MathJaxRenderer::with_runtime_path(
        RuntimePathResolver::resolve(RenderKind::MathJax, None)?,
    ))
}

pub(super) fn input(source: &str, display: bool) -> RenderInput {
    RenderInput {
        kind: RenderKind::MathJax,
        source: source.to_string(),
        config: RenderConfig {
            vendor_config: json!({ "display": display }),
        },
        policy: RenderPolicy::default(),
        context: RenderContext::default(),
    }
}

pub(super) fn input_with_theme(mode: RenderThemeMode) -> RenderInput {
    RenderInput {
        kind: RenderKind::MathJax,
        source: r"\sum_{n=1}^{10} n^2".to_string(),
        config: RenderConfig {
            vendor_config: json!({ "display": true }),
        },
        policy: RenderPolicy::default(),
        context: RenderContext {
            theme_fingerprint: None,
            document_id: None,
            theme: Some(theme(mode)),
        },
    }
}

fn theme(mode: RenderThemeMode) -> RenderThemeSnapshot {
    let palette = ThemePalette::for_mode(mode);
    RenderThemeSnapshot {
        mode,
        background: palette.background.to_string(),
        text: palette.text.to_string(),
        fill: palette.fill.to_string(),
        stroke: palette.stroke.to_string(),
        arrow: palette.stroke.to_string(),
        drawio_label_color: palette.stroke.to_string(),
        mermaid_theme: palette.mermaid_theme.to_string(),
        plantuml_class_bg: palette.fill.to_string(),
        plantuml_note_bg: palette.note_bg.to_string(),
        plantuml_note_text: palette.text.to_string(),
        syntax_theme_dark: "base16-ocean.dark".to_string(),
        syntax_theme_light: "base16-ocean.light".to_string(),
        preview_text: palette.text.to_string(),
    }
}

pub(super) struct ThemePalette {
    background: &'static str,
    text: &'static str,
    fill: &'static str,
    stroke: &'static str,
    mermaid_theme: &'static str,
    note_bg: &'static str,
}
impl ThemePalette {
    fn for_mode(mode: RenderThemeMode) -> Self {
        match mode {
            RenderThemeMode::Light => Self::light(),
            RenderThemeMode::Dark => Self::dark(),
        }
    }
    fn light() -> Self {
        Self {
            background: "#ffffff",
            text: "#111111",
            fill: "#f7fbff",
            stroke: "#222222",
            mermaid_theme: "default",
            note_bg: "#fff7cc",
        }
    }
    fn dark() -> Self {
        Self {
            background: "#111111",
            text: "#f5f5f5",
            fill: "#243447",
            stroke: "#f5f5f5",
            mermaid_theme: "dark",
            note_bg: "#3d3522",
        }
    }
}

pub(super) struct TempMathJaxRuntime {
    pub(super) path: std::path::PathBuf,
}
impl TempMathJaxRuntime {
    pub(super) fn create(source: impl AsRef<[u8]>) -> Result<Self, Box<dyn std::error::Error>> {
        let id = TEMP_ID.fetch_add(1, Ordering::Relaxed);
        let path = std::env::temp_dir().join(format!(
            "katana-render-runtime-mathjax-custom-{}-{id}.js",
            std::process::id()
        ));
        std::fs::write(&path, source)?;
        Ok(Self { path })
    }
}
impl Drop for TempMathJaxRuntime {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.path);
    }
}

pub(super) const CUSTOM_MATHJAX_RUNTIME: &str = r#"
function katanaRunMathJaxRuntime(request) {
  return JSON.stringify({
    kind: "svg",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="8" viewBox="0 0 12 8" data-runtime="custom" data-display="${request.display}" data-dark-mode="${request.darkMode}"><text>${request.source}</text></svg>`
  });
}
"#;
