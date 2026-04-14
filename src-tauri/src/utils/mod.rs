//! Shared utilities for the Retune backend.

use std::path::{Path, PathBuf};

/// Resolve a path relative to the project root.
/// Returns the canonical absolute path or an error.
pub fn resolve_project_path(project_root: &str, relative: &str) -> Result<PathBuf, String> {
    let root = Path::new(project_root);
    let resolved = root.join(relative);

    // Prevent path traversal outside project root
    let canonical_root = root
        .canonicalize()
        .map_err(|e| format!("Cannot resolve project root: {e}"))?;
    let canonical_path = resolved
        .canonicalize()
        .map_err(|e| format!("Cannot resolve path '{}': {e}", resolved.display()))?;

    if !canonical_path.starts_with(&canonical_root) {
        return Err(format!(
            "Path '{}' escapes project root",
            relative
        ));
    }

    Ok(canonical_path)
}

/// Make a path relative to the project root.
pub fn make_relative(project_root: &Path, absolute: &Path) -> String {
    absolute
        .strip_prefix(project_root)
        .unwrap_or(absolute)
        .to_string_lossy()
        .to_string()
}

/// Check if a file is a JSX/TSX/JS/TS source file.
pub fn is_source_file(path: &Path) -> bool {
    matches!(
        path.extension().and_then(|e| e.to_str()),
        Some("tsx" | "jsx" | "ts" | "js")
    )
}

/// Check if a file is a CSS/SCSS/SASS file.
pub fn is_style_file(path: &Path) -> bool {
    matches!(
        path.extension().and_then(|e| e.to_str()),
        Some("css" | "scss" | "sass" | "less")
    )
}

/// Check if a path should be ignored by file watchers and scanners.
pub fn should_ignore(path: &Path) -> bool {
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("");

    // Hidden files and common ignored directories
    if name.starts_with('.') {
        return true;
    }

    let ignored_dirs = [
        "node_modules",
        ".next",
        ".git",
        "dist",
        "build",
        "out",
        ".turbo",
        ".vercel",
        "__pycache__",
        "coverage",
        "__retune_preview",
    ];

    for component in path.components() {
        if let Some(s) = component.as_os_str().to_str() {
            if ignored_dirs.contains(&s) {
                return true;
            }
        }
    }

    false
}

/// Get the Next.js dev server port (find available if not specified).
pub fn find_available_port(preferred: u16) -> u16 {
    if std::net::TcpListener::bind(("127.0.0.1", preferred)).is_ok() {
        return preferred;
    }
    // Try ports in range
    for port in (preferred + 1)..=(preferred + 100) {
        if std::net::TcpListener::bind(("127.0.0.1", port)).is_ok() {
            return port;
        }
    }
    preferred // Fall back; let the dev server report the conflict
}

/// Detect the dev server start command based on package manager.
pub fn dev_server_command(package_manager: &str) -> (&str, Vec<&str>) {
    match package_manager {
        "bun" => ("bun", vec!["run", "dev"]),
        "pnpm" => ("pnpm", vec!["dev"]),
        "yarn" => ("yarn", vec!["dev"]),
        _ => ("npm", vec!["run", "dev"]),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_is_source_file() {
        assert!(is_source_file(Path::new("app/page.tsx")));
        assert!(is_source_file(Path::new("components/Button.jsx")));
        assert!(is_source_file(Path::new("lib/utils.ts")));
        assert!(!is_source_file(Path::new("styles/global.css")));
        assert!(!is_source_file(Path::new("README.md")));
    }

    #[test]
    fn test_should_ignore() {
        assert!(should_ignore(Path::new("node_modules/react/index.js")));
        assert!(should_ignore(Path::new(".next/cache/build")));
        assert!(should_ignore(Path::new(".git/HEAD")));
        assert!(!should_ignore(Path::new("src/components/Button.tsx")));
    }

    #[test]
    fn test_is_style_file() {
        assert!(is_style_file(Path::new("globals.css")));
        assert!(is_style_file(Path::new("module.scss")));
        assert!(!is_style_file(Path::new("Button.tsx")));
    }
}
