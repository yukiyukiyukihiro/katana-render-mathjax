use katana_render_mathjax::{
    MathJaxRenderer, RenderConfig, RenderContext, RenderError, RenderInput, RenderKind,
    RenderPolicy, RenderThemeMode, RenderThemeSnapshot, Renderer, RuntimePathResolver,
};
use serde_json::json;
use std::sync::atomic::{AtomicUsize, Ordering};

#[path = "mathjax_renderer/support.rs"]
mod support;
use support::{CUSTOM_MATHJAX_RUNTIME, TempMathJaxRuntime, input, input_with_theme, renderer};
#[path = "mathjax_renderer/edge_cases.rs"]
mod edge_cases;

#[path = "mathjax_renderer/runtime_path_environment.rs"]
mod runtime_path_environment;

static TEMP_ID: AtomicUsize = AtomicUsize::new(0);

#[test]
fn public_contract_types_are_shared_with_katana_render_contract() {
    fn input_identity(input: RenderInput) -> katana_render_contract::RenderInput {
        input
    }

    fn assert_renderer<T: katana_render_contract::Renderer>() {}

    let _ = input_identity(input("x", false));
    assert_renderer::<MathJaxRenderer>();
}

#[test]
fn mathjax_inline_tex_renders_svg() -> Result<(), Box<dyn std::error::Error>> {
    let renderer = renderer()?;
    let output = renderer.render(&input("E = mc^2", false))?;

    assert!(output.svg.contains("<svg"), "{:?}", output.diagnostics);
    assert!(output.svg.contains("viewBox"));
    assert!(output.width > 0.0);
    assert!(output.height > 0.0);
    assert!(output.diagnostics.errors.is_empty());
    assert!(output.svg.contains("<path"));
    Ok(())
}

#[test]
fn mathjax_display_tex_renders_svg_with_dimensions() -> Result<(), Box<dyn std::error::Error>> {
    let renderer = renderer()?;
    let output = renderer.render(&input(r"\int_{0}^{x} \frac{t^2}{1 + t^4} \, dt", true))?;

    assert!(output.svg.contains("<svg"), "{:?}", output.diagnostics);
    assert!(output.view_box.contains(' '));
    assert!(output.width > 0.0);
    assert!(output.height > 0.0);
    assert!(output.svg.contains("<path"));
    Ok(())
}

#[test]
fn mathjax_reports_invalid_tex_as_raw_string() -> Result<(), Box<dyn std::error::Error>> {
    let renderer = renderer()?;
    let output = renderer.render(&input(r"\not_a_real_mathjax_command", false))?;

    assert_eq!(output.svg, r"\not_a_real_mathjax_command");
    assert_eq!(output.width, 0.0);
    assert_eq!(output.height, 0.0);
    assert!(!output.diagnostics.errors.is_empty());
    Ok(())
}

#[test]
fn mathjax_missing_runtime_path_returns_raw_string() -> Result<(), Box<dyn std::error::Error>> {
    let renderer = MathJaxRenderer::with_runtime_path(
        std::env::temp_dir().join("missing-katana-render-runtime-mathjax.js"),
    );
    let output = renderer.render(&input("E = mc^2", false))?;

    assert_eq!(output.svg, "E = mc^2");
    assert_eq!(output.width, 0.0);
    assert_eq!(output.height, 0.0);
    assert!(output.diagnostics.errors[0].contains("MathJax runtime asset is not installed"));
    Ok(())
}

#[test]
fn mathjax_empty_or_unreadable_keeps_source() -> Result<(), Box<dyn std::error::Error>> {
    let unreadable = TempMathJaxRuntime::create([0xff])?;
    let read_error = "MathJax runtime asset could not be read";
    let cases = [
        ("unused.js".into(), " \t", "MathJax source is empty"),
        (unreadable.path.clone(), "x", read_error),
    ];
    for (path, source, diagnostic) in cases {
        let output = MathJaxRenderer::with_runtime_path(path).render(&input(source, false))?;
        assert_eq!(output.svg, source);
        assert!(
            output
                .diagnostics
                .errors
                .iter()
                .any(|error| error.contains(diagnostic)),
            "expected MathJax diagnostic {diagnostic:?}; actual diagnostics: {:?}",
            output.diagnostics.errors
        );
    }
    Ok(())
}

#[test]
fn mathjax_uses_explicit_runtime_path() -> Result<(), Box<dyn std::error::Error>> {
    let runtime = TempMathJaxRuntime::create(CUSTOM_MATHJAX_RUNTIME)?;
    let renderer = MathJaxRenderer::with_runtime_path(runtime.path.clone());
    let output = renderer.render(&input("custom runtime", false))?;

    assert!(output.svg.contains("data-runtime=\"custom\""));
    assert!(output.diagnostics.errors.is_empty());
    Ok(())
}

#[test]
fn resolver_forwards_mathjax_request() -> Result<(), Box<dyn std::error::Error>> {
    let runtime = TempMathJaxRuntime::create(CUSTOM_MATHJAX_RUNTIME)?;
    let (path, renderer) = RuntimePathResolver::resolve_renderer(
        RenderKind::MathJax,
        Some(runtime.path.clone()),
        None,
    )?;
    assert_eq!(path, runtime.path);

    let output = renderer.render(&input_with_theme(RenderThemeMode::Dark))?;
    assert!(output.svg.contains("data-runtime=\"custom\""));
    assert!(output.svg.contains("data-display=\"true\""));
    assert!(output.svg.contains("data-dark-mode=\"true\""));
    assert!(output.diagnostics.errors.is_empty());
    Ok(())
}

#[test]
fn resolver_preserves_explicit_runtime_path() -> Result<(), Box<dyn std::error::Error>> {
    let runtime = TempMathJaxRuntime::create(CUSTOM_MATHJAX_RUNTIME)?;
    let (path, _renderer) = RuntimePathResolver::resolve_renderer(
        RenderKind::MathJax,
        Some(runtime.path.clone()),
        None,
    )?;

    assert_eq!(path, runtime.path);
    assert_eq!(
        RuntimePathResolver::resolve(RenderKind::MathJax, Some(path.clone()))?,
        path
    );
    Ok(())
}

#[test]
fn resolver_rejects_non_mathjax_kind() {
    let result = RuntimePathResolver::resolve_renderer(RenderKind::Mermaid, None, None);
    assert!(matches!(result, Err(RenderError::UnsupportedKind)));

    let result = RuntimePathResolver::resolve(RenderKind::Mermaid, None);
    assert!(matches!(result, Err(RenderError::UnsupportedKind)));
}

#[test]
fn mathjax_invalid_runtime_response_returns_raw_string() -> Result<(), Box<dyn std::error::Error>> {
    let runtime =
        TempMathJaxRuntime::create("function katanaRunMathJaxRuntime() { return 'not-json'; }")?;
    let renderer = MathJaxRenderer::with_runtime_path(runtime.path.clone());
    let output = renderer.render(&input("invalid response", false))?;

    assert_eq!(output.svg, "invalid response");
    assert!(
        output
            .diagnostics
            .errors
            .iter()
            .any(|error| error.contains("Invalid MathJax runtime response"))
    );
    Ok(())
}

#[test]
fn mathjax_runtime_error_response_returns_raw_string() -> Result<(), Box<dyn std::error::Error>> {
    let runtime = TempMathJaxRuntime::create(
        r#"function katanaRunMathJaxRuntime() { return '{"kind":"error","message":"bad math"}'; }"#,
    )?;
    let renderer = MathJaxRenderer::with_runtime_path(runtime.path.clone());
    let output = renderer.render(&input("bad source", false))?;

    assert_eq!(output.svg, "bad source");
    assert!(
        output
            .diagnostics
            .errors
            .iter()
            .any(|error| error.contains("bad math"))
    );
    Ok(())
}
