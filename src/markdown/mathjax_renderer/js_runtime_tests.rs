use super::MathJaxJsRuntimeOps;
use super::{MathJaxRuntimeResponse, parse_response, runtime_source_from};
use katana_render_support::color_preset::DiagramColorPreset;

#[test]
fn runtime_source_reports_non_file_read_errors() -> std::io::Result<()> {
    let directory = tempfile::tempdir()?;
    let result = runtime_source_from(directory.path());
    assert!(matches!(result, Err(error) if error.contains("could not be read")));
    Ok(())
}

#[test]
fn runtime_source_reports_missing_assets() -> std::io::Result<()> {
    let directory = tempfile::tempdir()?;
    let result = runtime_source_from(&directory.path().join("missing.js"));
    assert!(matches!(result, Err(error) if error.contains("not installed")));
    Ok(())
}

#[test]
fn parses_svg_error_and_invalid_runtime_responses() {
    let svg = parse_response(r#"{"kind":"svg","svg":"<svg/>"}"#);
    let error = parse_response(r#"{"kind":"error","message":"invalid TeX"}"#);
    let invalid = parse_response("not-json");
    assert!(matches!(svg, Ok(MathJaxRuntimeResponse::Svg { svg }) if svg == "<svg/>"));
    assert!(
        matches!(error, Ok(MathJaxRuntimeResponse::Error { message }) if message == "invalid TeX")
    );
    assert!(
        matches!(invalid, Err(message) if message.contains("Invalid MathJax runtime response"))
    );
}

#[test]
fn render_propagates_runtime_and_response_contract_errors() -> std::io::Result<()> {
    let directory = tempfile::tempdir()?;
    let path = directory.path().join("contract-errors.js");
    let preset = DiagramColorPreset::current();
    std::fs::write(
        &path,
        "function katanaRunMathJaxRuntime() { return 'not-json'; }",
    )?;
    let invalid_response = MathJaxJsRuntimeOps::render("x", &path, preset, false);
    std::fs::write(
        &path,
        "function katanaRunMathJaxRuntime() { throw new Error('runtime failure'); }",
    )?;
    let runtime_failure = MathJaxJsRuntimeOps::render("x", &path, preset, false);
    assert!(
        matches!(invalid_response, Err(message) if message.contains("Invalid MathJax runtime response"))
    );
    assert!(matches!(runtime_failure, Err(message) if message.contains("runtime failure")));
    Ok(())
}

#[test]
fn render_returns_svg_and_runtime_reported_errors() -> std::io::Result<()> {
    let directory = tempfile::tempdir()?;
    let path = directory.path().join("runtime-responses.js");
    let preset = DiagramColorPreset::current();
    std::fs::write(
        &path,
        r#"function katanaRunMathJaxRuntime() { return '{"kind":"svg","svg":"<svg/>"}'; }"#,
    )?;
    let svg = MathJaxJsRuntimeOps::render("x", &path, preset, false);
    std::fs::write(
        &path,
        r#"function katanaRunMathJaxRuntime() { return '{"kind":"error","message":"bad math"}'; }"#,
    )?;
    let error = MathJaxJsRuntimeOps::render("x", &path, preset, false);
    assert!(matches!(svg, Ok(value) if value == "<svg/>"));
    assert!(matches!(error, Err(message) if message == "bad math"));
    Ok(())
}
