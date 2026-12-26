use super::*;

#[test]
fn mathjax_theme_changes_cache_fingerprint() -> Result<(), Box<dyn std::error::Error>> {
    let renderer = renderer()?;
    let light = renderer.render(&input_with_theme(RenderThemeMode::Light))?;
    let dark = renderer.render(&input_with_theme(RenderThemeMode::Dark))?;
    assert_ne!(light.cache_fingerprint, dark.cache_fingerprint);
    Ok(())
}

#[test]
fn mathjax_rejects_non_mathjax_inputs() -> Result<(), Box<dyn std::error::Error>> {
    let renderer = renderer()?;
    let mut input = input("graph TD; A-->B", false);
    input.kind = RenderKind::Mermaid;
    assert!(matches!(
        renderer.render(&input),
        Err(RenderError::UnsupportedKind)
    ));
    Ok(())
}
