use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::{command, State};

use crate::AppState;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenProjectCmd {
    pub project_path: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenProjectResult {
    pub config: ProjectConfig,
    pub routes: Vec<PageRoute>,
    pub components: Vec<DiscoveredComponent>,
    pub component_count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredComponent {
    pub name: String,
    pub file_path: String,
    pub export_name: String,
    pub is_default: bool,
    pub is_client_component: bool,
    pub preview_route: String,
    pub prop_count: usize,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectConfig {
    pub root_path: String,
    pub name: String,
    pub router_type: String,
    pub next_version: String,
    pub typescript: bool,
    pub package_manager: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PageRoute {
    pub path: String,
    pub file_path: String,
    pub is_dynamic: bool,
    pub is_layout: bool,
    pub children: Vec<PageRoute>,
}

fn detect_project_name(root: &Path) -> String {
    let pkg_path = root.join("package.json");
    if let Ok(content) = std::fs::read_to_string(&pkg_path) {
        if let Ok(json) = serde_json::from_str::<serde_json::Value>(&content) {
            if let Some(name) = json.get("name").and_then(|v| v.as_str()) {
                return name.to_string();
            }
        }
    }
    root.file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("project")
        .to_string()
}

fn detect_package_manager(root: &Path) -> String {
    if root.join("bun.lockb").exists() || root.join("bun.lock").exists() {
        "bun".to_string()
    } else if root.join("pnpm-lock.yaml").exists() {
        "pnpm".to_string()
    } else if root.join("yarn.lock").exists() {
        "yarn".to_string()
    } else {
        "npm".to_string()
    }
}

fn detect_typescript(root: &Path) -> bool {
    root.join("tsconfig.json").exists()
}

/// Scan the project for reusable React components (PascalCase exports in component directories).
fn scan_components(root: &Path) -> Vec<DiscoveredComponent> {
    let mut components = Vec::new();

    // Candidate directories for components
    let candidate_dirs: Vec<PathBuf> = [
        "src/components",
        "components",
        "src/ui",
        "src/common",
        "app/components",
    ]
    .iter()
    .map(|d| root.join(d))
    .filter(|d| d.is_dir())
    .collect();

    for dir in candidate_dirs {
        scan_components_recursive(&dir, root, &mut components);
    }

    components
}

fn scan_components_recursive(dir: &Path, project_root: &Path, out: &mut Vec<DiscoveredComponent>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };

    let mut items: Vec<_> = entries.filter_map(|e| e.ok()).collect();
    items.sort_by_key(|e| e.path());

    for entry in items {
        let path = entry.path();
        let name = path
            .file_stem()
            .and_then(|n| n.to_str())
            .unwrap_or("");
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("");

        // Skip hidden, test, story, and type-only files
        if name.starts_with('.') || name.starts_with('_') {
            continue;
        }
        if name.ends_with(".test")
            || name.ends_with(".spec")
            || name.ends_with(".stories")
            || name.ends_with(".story")
            || name.ends_with(".d")
        {
            continue;
        }

        if path.is_dir() {
            if name == "node_modules" || name == "__tests__" || name == "__retune_preview" {
                continue;
            }
            scan_components_recursive(&path, project_root, out);
        } else if matches!(ext, "tsx" | "jsx") {
            // Read file and look for PascalCase exports
            let Ok(source) = std::fs::read_to_string(&path) else {
                continue;
            };

            let rel_path = path
                .strip_prefix(project_root)
                .unwrap_or(&path)
                .to_string_lossy()
                .to_string();

            let is_client = source.trim_start().starts_with("\"use client\"")
                || source.trim_start().starts_with("'use client'");

            // Derive a fallback name from the filename (for anonymous default exports)
            let file_stem_name = path
                .file_stem()
                .and_then(|n| n.to_str())
                .unwrap_or("")
                .to_string();
            // Convert kebab/snake to PascalCase: "my-button" → "MyButton"
            let fallback_name = to_pascal_case(&file_stem_name);

            let found_exports = find_exported_components(&source, &fallback_name);

            // Count props (rough heuristic: count destructured params)
            let prop_count = count_component_props(&source);

            for (comp_name, export_name, is_default) in found_exports {
                let slug = comp_name
                    .chars()
                    .enumerate()
                    .map(|(i, c)| {
                        if c.is_uppercase() && i > 0 {
                            format!("-{}", c.to_lowercase())
                        } else {
                            c.to_lowercase().to_string()
                        }
                    })
                    .collect::<String>();

                out.push(DiscoveredComponent {
                    name: comp_name,
                    file_path: rel_path.clone(),
                    export_name,
                    is_default,
                    is_client_component: is_client,
                    preview_route: format!("/__retune_preview/{slug}"),
                    prop_count,
                });
            }
        }
    }
}

/// Convert a kebab-case or snake_case string to PascalCase.
/// "my-button" → "MyButton", "text_input" → "TextInput", "Button" → "Button"
fn to_pascal_case(s: &str) -> String {
    s.split(|c: char| c == '-' || c == '_' || c == '.')
        .filter(|p| !p.is_empty())
        .map(|part| {
            let mut chars = part.chars();
            match chars.next() {
                Some(c) => c.to_uppercase().to_string() + chars.as_str(),
                None => String::new(),
            }
        })
        .collect()
}

/// Comprehensive component export discovery.
///
/// Handles all React component patterns:
///   - `export default function Foo(`
///   - `export default class Foo extends Component`
///   - `export function Foo(`
///   - `export const Foo = () =>`
///   - `export const Foo = function(`
///   - `export const Foo = React.memo(...)`
///   - `export const Foo = memo(function Bar(`
///   - `export const Foo = forwardRef<...>((`
///   - `export class Foo extends React.Component`
///   - `export let Foo =`
///   - `export default Foo` (separate declaration + export)
///   - `export default memo(Foo)`
///   - `export default React.forwardRef(...)`
///   - `export { Foo, Bar }`
///   - `export { Foo as default }`
///   - Anonymous default export with file-derived name
fn find_exported_components(source: &str, fallback_name: &str) -> Vec<(String, String, bool)> {
    let mut results: Vec<(String, String, bool)> = Vec::new();

    // Pass 1: Collect all top-level PascalCase declarations (function, const, class, let)
    let mut declarations: Vec<String> = Vec::new();
    for line in source.lines() {
        let trimmed = line.trim();
        // Skip lines inside blocks (rough heuristic: check indentation or leading whitespace)
        // We only care about top-level declarations
        if let Some(name) = extract_declaration_name(trimmed) {
            if is_pascal_case(&name) {
                declarations.push(name);
            }
        }
    }

    // Pass 2: Find all export statements
    let mut has_default = false;
    for line in source.lines() {
        let trimmed = line.trim();

        if !trimmed.starts_with("export ") {
            continue;
        }

        // --- Inline default exports with declarations ---
        // export default function Foo(  |  export default async function Foo(
        if trimmed.starts_with("export default function ")
            || trimmed.starts_with("export default async function ")
        {
            if let Some(name) = extract_identifier_after_keyword(trimmed, "function") {
                if is_pascal_case(&name) {
                    results.push((name, "default".to_string(), true));
                    has_default = true;
                    continue;
                }
            }
            // Anonymous: export default function() { ... }
            if !has_default {
                let fb = fallback_name.to_string();
                if is_pascal_case(&fb) {
                    results.push((fb, "default".to_string(), true));
                    has_default = true;
                }
            }
            continue;
        }

        // export default class Foo extends Component
        if trimmed.starts_with("export default class ") {
            if let Some(name) = extract_identifier_after_keyword(trimmed, "class") {
                if is_pascal_case(&name) {
                    results.push((name, "default".to_string(), true));
                    has_default = true;
                    continue;
                }
            }
            continue;
        }

        // --- Inline default exports wrapping HOCs ---
        // export default memo(function Foo(  |  export default React.memo(Foo)
        // export default forwardRef(  |  export default React.forwardRef(
        // export default observer(Foo)
        if trimmed.starts_with("export default memo(")
            || trimmed.starts_with("export default React.memo(")
            || trimmed.starts_with("export default forwardRef(")
            || trimmed.starts_with("export default React.forwardRef(")
            || trimmed.starts_with("export default observer(")
        {
            // Try to find a PascalCase name inside the parens
            if let Some(name) = extract_pascal_from_hoc(trimmed) {
                results.push((name, "default".to_string(), true));
            } else if is_pascal_case(fallback_name) {
                results.push((fallback_name.to_string(), "default".to_string(), true));
            }
            has_default = true;
            continue;
        }

        // --- Bare default export referencing a name ---
        // export default Foo
        // export default Foo;
        if trimmed.starts_with("export default ") && !has_default {
            let rest = trimmed["export default ".len()..].trim().trim_end_matches(';').trim();
            // Must be a simple identifier (not a function call, object, etc.)
            if !rest.is_empty()
                && !rest.contains('(')
                && !rest.contains('{')
                && !rest.contains('<')
                && is_pascal_case(rest)
            {
                results.push((rest.to_string(), "default".to_string(), true));
                has_default = true;
                continue;
            }
            // Anonymous or expression default — use fallback
            if !has_default && is_pascal_case(fallback_name) {
                results.push((fallback_name.to_string(), "default".to_string(), true));
                has_default = true;
            }
            continue;
        }

        // --- Named exports with declarations ---
        // export function Foo(  |  export async function Foo(
        if trimmed.starts_with("export function ")
            || trimmed.starts_with("export async function ")
        {
            if let Some(name) = extract_identifier_after_keyword(trimmed, "function") {
                if is_pascal_case(&name) {
                    results.push((name.clone(), name, false));
                }
            }
            continue;
        }

        // export const Foo = ...  |  export let Foo = ...
        if trimmed.starts_with("export const ") || trimmed.starts_with("export let ") {
            if let Some(name) = extract_identifier_after_keyword(trimmed, "const")
                .or_else(|| extract_identifier_after_keyword(trimmed, "let"))
            {
                if is_pascal_case(&name) {
                    results.push((name.clone(), name, false));
                }
            }
            continue;
        }

        // export class Foo extends ...
        if trimmed.starts_with("export class ") {
            if let Some(name) = extract_identifier_after_keyword(trimmed, "class") {
                if is_pascal_case(&name) {
                    results.push((name.clone(), name, false));
                }
            }
            continue;
        }

        // --- Re-export destructured ---
        // export { Foo, Bar }  |  export { Foo as default }
        if trimmed.starts_with("export {") || trimmed.starts_with("export{") {
            // Skip re-exports from other files: export { Foo } from './foo'
            if trimmed.contains(" from ") {
                continue;
            }
            if let Some(brace_start) = trimmed.find('{') {
                if let Some(brace_end) = trimmed.find('}') {
                    let inner = &trimmed[brace_start + 1..brace_end];
                    for item in inner.split(',') {
                        let item = item.trim();
                        if item.is_empty() {
                            continue;
                        }
                        // Handle "Foo as default"
                        if item.contains(" as default") {
                            let name = item.split(" as ").next().unwrap_or("").trim();
                            if is_pascal_case(name) && declarations.contains(&name.to_string()) {
                                results.push((name.to_string(), "default".to_string(), true));
                                has_default = true;
                            }
                        } else if item.contains(" as ") {
                            let parts: Vec<&str> = item.split(" as ").collect();
                            let alias = parts.get(1).unwrap_or(&"").trim();
                            let original = parts.first().unwrap_or(&"").trim();
                            if is_pascal_case(alias) && declarations.contains(&original.to_string()) {
                                results.push((alias.to_string(), alias.to_string(), false));
                            }
                        } else if is_pascal_case(item) && declarations.contains(&item.to_string()) {
                            results.push((item.to_string(), item.to_string(), false));
                        }
                    }
                }
            }
            continue;
        }
    }

    // Deduplicate by name
    let mut seen = std::collections::HashSet::new();
    results.retain(|(name, _, _)| seen.insert(name.clone()));

    results
}

/// Check if a string is PascalCase (starts with uppercase, contains no hyphens/underscores).
fn is_pascal_case(s: &str) -> bool {
    !s.is_empty() && s.chars().next().map_or(false, |c| c.is_uppercase())
        && s.chars().all(|c| c.is_alphanumeric() || c == '_')
}

/// Extract the identifier following a keyword (function, const, class, let, async).
/// "export const Foo = ..." → keyword="const" → "Foo"
/// "export default function Foo(" → keyword="function" → "Foo"
fn extract_identifier_after_keyword(line: &str, keyword: &str) -> Option<String> {
    let parts: Vec<&str> = line.split_whitespace().collect();
    for (i, part) in parts.iter().enumerate() {
        if *part == keyword {
            if let Some(next) = parts.get(i + 1) {
                let name = next.trim_matches(|c: char| !c.is_alphanumeric() && c != '_');
                if !name.is_empty()
                    && name != "("
                    && name != "{"
                    && name != "="
                    && name != "<"
                {
                    return Some(name.to_string());
                }
            }
        }
    }
    None
}

/// Try to extract a PascalCase name from inside an HOC call.
/// "export default memo(function Foo(" → "Foo"
/// "export default React.memo(Foo)" → "Foo"
/// "export default forwardRef<Props>((props, ref) =>" → None (use fallback)
fn extract_pascal_from_hoc(line: &str) -> Option<String> {
    // Look for "function Name" inside the HOC call
    if let Some(fn_pos) = line.find("function ") {
        let after = &line[fn_pos + 9..];
        let name: String = after.chars().take_while(|c| c.is_alphanumeric() || *c == '_').collect();
        if is_pascal_case(&name) {
            return Some(name);
        }
    }

    // Look for a PascalCase identifier right after the opening paren
    // e.g. "memo(Foo)" or "React.memo(Foo)"
    if let Some(paren_pos) = line.rfind('(') {
        let after = &line[paren_pos + 1..];
        let name: String = after.chars().take_while(|c| c.is_alphanumeric() || *c == '_').collect();
        if is_pascal_case(&name) {
            return Some(name);
        }
    }

    None
}

/// Extract a top-level declaration name (function, const, class, let).
/// Returns the identifier if the line starts a declaration.
fn extract_declaration_name(line: &str) -> Option<String> {
    // Skip exports (we handle those separately) and blank/comment lines
    if line.starts_with("export ")
        || line.starts_with("//")
        || line.starts_with("/*")
        || line.starts_with("*")
        || line.starts_with("import ")
        || line.is_empty()
    {
        // For exports, also collect the declared name
        if line.starts_with("export ") {
            // "export function Foo" / "export const Foo" / "export class Foo"
            for kw in &["function", "const", "let", "class"] {
                if let Some(name) = extract_identifier_after_keyword(line, kw) {
                    return Some(name);
                }
            }
        }
        return None;
    }

    for kw in &["function", "const", "let", "class", "async"] {
        if line.starts_with(&format!("{kw} ")) || line.starts_with(&format!("{kw}\t")) {
            // "async function" needs another hop
            if *kw == "async" {
                return extract_identifier_after_keyword(line, "function");
            }
            return extract_identifier_after_keyword(line, kw);
        }
    }

    None
}

/// Count props by looking for destructured parameters in any component function.
///
/// Handles:
///   - export default function Foo({ a, b, c }: Props)
///   - export function Foo({ a, b }: Props)
///   - export const Foo = ({ a, b }: Props) =>
///   - function Foo({ a, b })
///   - const Foo: React.FC<Props> = ({ a, b }) =>
///   - class Foo ... (returns 0 — class props are harder to detect)
fn count_component_props(source: &str) -> usize {
    // Strategy: find the first `({` pattern after a PascalCase name or arrow,
    // and count the destructured params inside it.
    for line in source.lines() {
        let trimmed = line.trim();

        // Look for destructured props pattern: `({ ... }` on lines that look like components
        let is_component_sig = trimmed.contains("function ")
            || trimmed.contains("=> ")
            || trimmed.contains("=>(")
            || (trimmed.contains("= (") && trimmed.contains("=>"));

        if !is_component_sig {
            continue;
        }

        // Find `({` ... `}` pattern for destructured props
        if let Some(start) = trimmed.find("({") {
            if let Some(end) = trimmed[start..].find('}') {
                let inner = &trimmed[start + 2..start + end];
                let count = inner
                    .split(',')
                    .map(|s| s.split(':').next().unwrap_or("").trim())
                    .filter(|s| !s.is_empty() && !s.starts_with("..."))
                    .count();
                if count > 0 {
                    return count;
                }
            }
        }

        // For multi-line destructuring, just check if there's a `{` after `(`
        // We'll get at least a rough count from the first line
        if let Some(paren_pos) = trimmed.find('(') {
            let after_paren = &trimmed[paren_pos + 1..];
            if after_paren.trim_start().starts_with('{') {
                if let Some(brace_end) = after_paren.find('}') {
                    let inner = &after_paren[after_paren.find('{').unwrap() + 1..brace_end];
                    let count = inner
                        .split(',')
                        .map(|s| s.split(':').next().unwrap_or("").trim())
                        .filter(|s| !s.is_empty() && !s.starts_with("..."))
                        .count();
                    if count > 0 {
                        return count;
                    }
                }
            }
        }
    }
    0
}

/// Clean up any leftover __retune_preview directories from previous sessions.
fn cleanup_preview_wrappers(root: &Path) {
    for dir_name in ["app", "src/app"] {
        let preview_dir = root.join(dir_name).join("__retune_preview");
        if preview_dir.exists() {
            let _ = std::fs::remove_dir_all(&preview_dir);
            tracing::info!("Cleaned up leftover preview wrappers in {}", dir_name);
        }
    }
}

fn detect_router_and_scan(root: &Path) -> (String, Vec<PageRoute>) {
    let app_dir = if root.join("app").is_dir() {
        Some(root.join("app"))
    } else if root.join("src").join("app").is_dir() {
        Some(root.join("src").join("app"))
    } else {
        None
    };

    if let Some(ref app_dir) = app_dir {
        let routes = scan_app_router(app_dir, "/", root);
        if !routes.is_empty() {
            return ("app".to_string(), routes);
        }
    }

    let pages_dir = if root.join("pages").is_dir() {
        Some(root.join("pages"))
    } else if root.join("src").join("pages").is_dir() {
        Some(root.join("src").join("pages"))
    } else {
        None
    };

    if let Some(ref pages_dir) = pages_dir {
        let routes = scan_pages_router(pages_dir, "/", root);
        if !routes.is_empty() {
            return ("pages".to_string(), routes);
        }
    }

    if app_dir.is_some() {
        return ("app".to_string(), vec![]);
    }

    ("app".to_string(), vec![])
}

fn scan_app_router(dir: &Path, route_prefix: &str, project_root: &Path) -> Vec<PageRoute> {
    let mut routes = Vec::new();
    let Ok(entries) = std::fs::read_dir(dir) else {
        return routes;
    };

    let page_extensions = ["tsx", "jsx", "js", "ts"];
    for ext in &page_extensions {
        let page_file = dir.join(format!("page.{ext}"));
        if page_file.exists() {
            let rel_path = page_file
                .strip_prefix(project_root)
                .unwrap_or(&page_file)
                .to_string_lossy()
                .to_string();

            routes.push(PageRoute {
                path: route_prefix.to_string(),
                file_path: rel_path,
                is_dynamic: route_prefix.contains('['),
                is_layout: false,
                children: vec![],
            });
            break;
        }
    }

    for ext in &page_extensions {
        let layout_file = dir.join(format!("layout.{ext}"));
        if layout_file.exists() {
            let rel_path = layout_file
                .strip_prefix(project_root)
                .unwrap_or(&layout_file)
                .to_string_lossy()
                .to_string();

            routes.push(PageRoute {
                path: route_prefix.to_string(),
                file_path: rel_path,
                is_dynamic: false,
                is_layout: true,
                children: vec![],
            });
            break;
        }
    }

    let mut subdirs: Vec<PathBuf> = entries
        .filter_map(|e| e.ok())
        .filter(|e| e.path().is_dir())
        .map(|e| e.path())
        .collect();
    subdirs.sort();

    for subdir in subdirs {
        let dir_name = subdir
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("");

        if dir_name.starts_with('.') || dir_name.starts_with('_') || dir_name == "node_modules" {
            continue;
        }

        let child_prefix = if dir_name.starts_with('(') && dir_name.ends_with(')') {
            route_prefix.to_string()
        } else {
            let trimmed = route_prefix.trim_end_matches('/');
            format!("{trimmed}/{dir_name}")
        };

        let child_routes = scan_app_router(&subdir, &child_prefix, project_root);
        routes.extend(child_routes);
    }

    routes
}

fn scan_pages_router(dir: &Path, route_prefix: &str, project_root: &Path) -> Vec<PageRoute> {
    let mut routes = Vec::new();
    let Ok(entries) = std::fs::read_dir(dir) else {
        return routes;
    };

    let mut items: Vec<_> = entries.filter_map(|e| e.ok()).collect();
    items.sort_by_key(|e| e.path());

    for entry in items {
        let path = entry.path();
        let name = path
            .file_stem()
            .and_then(|n| n.to_str())
            .unwrap_or("");
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("");

        if name.starts_with('_') || name.starts_with('.') {
            continue;
        }

        if path.is_dir() {
            if name == "node_modules" || name == "api" {
                continue;
            }
            let child_prefix = format!(
                "{}/{}",
                route_prefix.trim_end_matches('/'),
                name
            );
            let child_routes = scan_pages_router(&path, &child_prefix, project_root);
            routes.extend(child_routes);
        } else if matches!(ext, "tsx" | "jsx" | "js" | "ts") {
            let rel_path = path
                .strip_prefix(project_root)
                .unwrap_or(&path)
                .to_string_lossy()
                .to_string();

            let route_path = if name == "index" {
                route_prefix.to_string()
            } else {
                format!(
                    "{}/{}",
                    route_prefix.trim_end_matches('/'),
                    name
                )
            };

            routes.push(PageRoute {
                path: route_path.clone(),
                file_path: rel_path,
                is_dynamic: route_path.contains('['),
                is_layout: false,
                children: vec![],
            });
        }
    }

    routes
}

#[command]
pub async fn open_project(
    cmd: OpenProjectCmd,
    state: State<'_, AppState>,
) -> Result<OpenProjectResult, String> {
    tracing::info!("Opening project at: {}", cmd.project_path);

    let root = Path::new(&cmd.project_path);
    if !root.is_dir() {
        return Err(format!("Not a directory: {}", cmd.project_path));
    }

    let has_next_config = root.join("next.config.js").exists()
        || root.join("next.config.mjs").exists()
        || root.join("next.config.ts").exists();
    let has_next_dep = {
        let pkg_path = root.join("package.json");
        if let Ok(content) = std::fs::read_to_string(&pkg_path) {
            content.contains("\"next\"")
        } else {
            false
        }
    };

    if !has_next_config && !has_next_dep {
        return Err("Not a Next.js project: no next.config or next dependency found".to_string());
    }

    let name = detect_project_name(root);
    let package_manager = detect_package_manager(root);
    let typescript = detect_typescript(root);
    let (router_type, routes) = detect_router_and_scan(root);
    let components = scan_components(root);
    let component_count = routes.iter().filter(|r| !r.is_layout).count();

    // Clean up any leftover preview wrappers from previous sessions
    cleanup_preview_wrappers(root);
    tracing::info!("Discovered {} components", components.len());

    // Store project config in shared state
    let model_config = crate::models::ProjectConfig {
        root_path: cmd.project_path.clone(),
        name: name.clone(),
        router_type: match router_type.as_str() {
            "pages" => crate::models::RouterType::Pages,
            _ => crate::models::RouterType::App,
        },
        next_version: "15.0.0".to_string(),
        typescript,
        package_manager: match package_manager.as_str() {
            "bun" => crate::models::PackageManager::Bun,
            "pnpm" => crate::models::PackageManager::Pnpm,
            "yarn" => crate::models::PackageManager::Yarn,
            _ => crate::models::PackageManager::Npm,
        },
    };

    *state.project.lock().unwrap() = Some(model_config);

    // Set AI shell project root
    state.ai_shell.lock().await.set_project_root(&cmd.project_path);

    tracing::info!(
        "Project '{}' opened: {} routes ({} router)",
        name,
        routes.len(),
        router_type
    );

    Ok(OpenProjectResult {
        config: ProjectConfig {
            root_path: cmd.project_path,
            name,
            router_type,
            next_version: "15.0.0".to_string(),
            typescript,
            package_manager,
        },
        routes,
        components,
        component_count,
    })
}

#[command]
pub async fn close_project(state: State<'_, AppState>) -> Result<(), String> {
    tracing::info!("Closing project");

    // Clean up generated preview wrappers
    if let Some(ref config) = *state.project.lock().unwrap() {
        cleanup_preview_wrappers(Path::new(&config.root_path));
    }

    // Stop file watcher
    *state.watcher.lock().unwrap() = None;

    // Stop dev server (tokio mutex)
    state.dev_server.lock().await.stop().await;

    // Clear source map
    state.source_map.lock().unwrap().clear();

    // Clear variants
    state.variant_engine.lock().unwrap().clear();

    // Clear AI shell (tokio mutex)
    state.ai_shell.lock().await.clear();

    // Clear plugins
    state.plugin_manager.lock().unwrap().clear();

    // Clear parsed files
    state.parsed_files.lock().unwrap().clear();

    // Clear project
    *state.project.lock().unwrap() = None;

    Ok(())
}

