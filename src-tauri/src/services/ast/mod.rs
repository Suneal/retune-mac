//! AST service — React/Next.js file parser and component tree builder.
//!
//! Uses regex-based extraction to parse JSX/TSX files and build
//! a component tree with prop definitions, style references, and
//! source location mappings. A full SWC integration can replace
//! the regex layer when the swc_core dependency is un-commented.

use std::path::Path;

use crate::models::{
    ASTNodeRef, BoundingBox, ComponentNode, ComponentType, ExportInfo,
    ImportDeclaration, ParsedFile, PropDefinition, PropType, SourceLocation,
    StyleDefinition, StyleSource,
};

/// Parse a JSX/TSX file and return a structured representation.
pub fn parse_file(file_path: &str, project_root: &str) -> Result<ParsedFile, String> {
    let source = std::fs::read_to_string(file_path)
        .map_err(|e| format!("Failed to read {file_path}: {e}"))?;

    let relative_path = Path::new(file_path)
        .strip_prefix(project_root)
        .unwrap_or(Path::new(file_path))
        .to_string_lossy()
        .to_string();

    let is_client = detect_client_component(&source);
    let imports = extract_imports(&source);
    let exports = extract_exports(&source);
    let (root_node, source_map) =
        extract_component_tree(&source, &relative_path, is_client);

    Ok(ParsedFile {
        file_path: relative_path,
        root_node,
        source_map,
        imports,
        is_client_component: is_client,
        exports,
    })
}

/// Detect the "use client" directive at the top of a file.
fn detect_client_component(source: &str) -> bool {
    let trimmed = source.trim_start();
    trimmed.starts_with("\"use client\"")
        || trimmed.starts_with("'use client'")
        || trimmed.starts_with("/* use client */")
}

/// Extract import declarations from source code.
fn extract_imports(source: &str) -> Vec<ImportDeclaration> {
    let mut imports = Vec::new();

    for (line_idx, line) in source.lines().enumerate() {
        let trimmed = line.trim();

        // Match: import Foo from "bar"
        // Match: import { Foo, Bar } from "bar"
        // Match: import * as Foo from "bar"
        // Match: import type { Foo } from "bar"
        if !trimmed.starts_with("import ") {
            continue;
        }

        // Skip "import type" for now (they're type-only)
        let is_type_import = trimmed.starts_with("import type ");

        // Extract the source module
        let source_module = extract_string_literal(trimmed);
        let Some(source_module) = source_module else {
            continue;
        };

        // Extract specifiers
        let (specifiers, is_default) = extract_import_specifiers(trimmed);

        if !is_type_import {
            imports.push(ImportDeclaration {
                source: source_module,
                specifiers,
                is_default,
                line: line_idx + 1,
            });
        }
    }

    imports
}

/// Extract a string literal from a line (single or double quotes).
fn extract_string_literal(line: &str) -> Option<String> {
    // Find "..." or '...'
    for quote in ['"', '\''] {
        if let Some(start) = line.rfind(|c: char| c == quote) {
            let before = &line[..start];
            if let Some(end) = before.rfind(quote) {
                return Some(line[end + 1..start].to_string());
            }
        }
    }
    None
}

/// Extract import specifiers (named or default).
fn extract_import_specifiers(line: &str) -> (Vec<String>, bool) {
    let mut specifiers = Vec::new();
    let is_default;

    if let Some(brace_start) = line.find('{') {
        if let Some(brace_end) = line.find('}') {
            let inner = &line[brace_start + 1..brace_end];
            specifiers = inner
                .split(',')
                .map(|s| {
                    let s = s.trim();
                    // Handle "Foo as Bar"
                    if let Some(pos) = s.find(" as ") {
                        s[pos + 4..].trim().to_string()
                    } else {
                        s.to_string()
                    }
                })
                .filter(|s| !s.is_empty())
                .collect();
            is_default = false;
        } else {
            is_default = false;
        }
    } else if line.contains("* as ") {
        // import * as Foo from ...
        let parts: Vec<&str> = line.split_whitespace().collect();
        if let Some(pos) = parts.iter().position(|&s| s == "as") {
            if let Some(name) = parts.get(pos + 1) {
                specifiers.push(name.to_string());
            }
        }
        is_default = false;
    } else {
        // import Foo from ...
        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.len() >= 2 {
            let name = parts[1].trim_end_matches(',');
            if name != "type" && name != "{" {
                specifiers.push(name.to_string());
            }
        }
        is_default = true;
    }

    (specifiers, is_default)
}

/// Extract export information from source.
fn extract_exports(source: &str) -> Vec<ExportInfo> {
    let mut exports = Vec::new();

    for (line_idx, line) in source.lines().enumerate() {
        let trimmed = line.trim();

        if trimmed.starts_with("export default function ")
            || trimmed.starts_with("export default class ")
        {
            let name = extract_function_name(trimmed)
                .unwrap_or_else(|| "default".to_string());
            exports.push(ExportInfo {
                name,
                is_default: true,
                line: line_idx + 1,
            });
        } else if trimmed.starts_with("export default ") {
            exports.push(ExportInfo {
                name: "default".to_string(),
                is_default: true,
                line: line_idx + 1,
            });
        } else if trimmed.starts_with("export function ")
            || trimmed.starts_with("export const ")
            || trimmed.starts_with("export class ")
        {
            if let Some(name) = extract_function_name(trimmed) {
                exports.push(ExportInfo {
                    name,
                    is_default: false,
                    line: line_idx + 1,
                });
            }
        }
    }

    exports
}

/// Extract a function/const/class name from an export line.
fn extract_function_name(line: &str) -> Option<String> {
    let keywords = ["function", "const", "class", "async"];
    let parts: Vec<&str> = line.split_whitespace().collect();

    for (i, part) in parts.iter().enumerate() {
        if keywords.contains(part) {
            if let Some(next) = parts.get(i + 1) {
                let name = next.trim_matches(|c: char| !c.is_alphanumeric() && c != '_');
                if !name.is_empty() {
                    return Some(name.to_string());
                }
            }
        }
    }

    None
}

/// Extract a component tree from JSX/TSX source.
///
/// Identifies React components (PascalCase function exports that return JSX),
/// extracts their props interface, and builds a tree of JSX elements.
fn extract_component_tree(
    source: &str,
    file_path: &str,
    is_client: bool,
) -> (Option<ComponentNode>, Vec<ASTNodeRef>) {
    let mut source_map = Vec::new();
    let lines: Vec<&str> = source.lines().collect();

    // Find the main component export
    let component = find_main_component(&lines, file_path, is_client);

    if let Some(ref comp) = component {
        // Build source map entries for each node
        build_source_map(comp, &mut source_map);
    }

    (component, source_map)
}

/// Find the main (first exported) React component in a file.
fn find_main_component(
    lines: &[&str],
    file_path: &str,
    is_client: bool,
) -> Option<ComponentNode> {
    let mut component_start = None;
    let mut component_name = None;

    for (i, line) in lines.iter().enumerate() {
        let trimmed = line.trim();

        // Match export function/const declarations that look like components
        let is_component_export = trimmed.starts_with("export function ")
            || trimmed.starts_with("export default function ")
            || trimmed.starts_with("export const ");

        if is_component_export {
            if let Some(name) = extract_function_name(trimmed) {
                // PascalCase check — components start with uppercase
                if name.chars().next().map_or(false, |c| c.is_uppercase()) {
                    component_name = Some(name);
                    component_start = Some(i);
                    break;
                }
            }
        }
    }

    let name = component_name?;
    let start_line = component_start?;

    // Find the return statement and extract JSX children
    let children = extract_jsx_children(lines, start_line, file_path, is_client);

    // Extract props from the function signature
    let props = extract_component_props(lines, start_line);

    // Extract style references (className, style={...})
    let styles = extract_style_references(lines, start_line);

    let node_id = uuid::Uuid::new_v4().to_string();

    Some(ComponentNode {
        id: node_id,
        name,
        component_type: if is_client {
            ComponentType::Client
        } else {
            ComponentType::Server
        },
        file_path: file_path.to_string(),
        line: start_line + 1,
        column: 0,
        props,
        styles,
        children,
        parent_id: None,
        bounds: BoundingBox::default(),
    })
}

/// Extract JSX child elements from a component's return statement.
fn extract_jsx_children(
    lines: &[&str],
    start_line: usize,
    file_path: &str,
    is_client: bool,
) -> Vec<ComponentNode> {
    let mut children = Vec::new();
    let mut in_return = false;
    let mut depth = 0;

    for i in start_line..lines.len().min(start_line + 200) {
        let trimmed = lines[i].trim();

        if trimmed.contains("return") && (trimmed.contains('(') || trimmed.contains('<')) {
            in_return = true;
        }

        if !in_return {
            continue;
        }

        // Find custom component references (PascalCase tags)
        // Pattern: <ComponentName or <ComponentName>
        let mut pos = 0;
        let chars: Vec<char> = trimmed.chars().collect();
        while pos < chars.len() {
            if chars[pos] == '<' && pos + 1 < chars.len() && chars[pos + 1].is_uppercase() {
                // Extract component name
                let name_start = pos + 1;
                let mut name_end = name_start;
                while name_end < chars.len()
                    && (chars[name_end].is_alphanumeric() || chars[name_end] == '.' || chars[name_end] == '_')
                {
                    name_end += 1;
                }

                let child_name: String = chars[name_start..name_end].iter().collect();

                // Skip self — don't add the root element as a child of itself
                if !child_name.is_empty() && child_name != "Fragment" {
                    let child_id = uuid::Uuid::new_v4().to_string();
                    children.push(ComponentNode {
                        id: child_id,
                        name: child_name,
                        component_type: if is_client {
                            ComponentType::Client
                        } else {
                            ComponentType::Server
                        },
                        file_path: file_path.to_string(),
                        line: i + 1,
                        column: pos,
                        props: vec![],
                        styles: vec![],
                        children: vec![],
                        parent_id: None,
                        bounds: BoundingBox::default(),
                    });
                }
            }
            pos += 1;
        }

        // Track braces for scope
        for c in trimmed.chars() {
            match c {
                '{' | '(' => depth += 1,
                '}' | ')' => {
                    depth -= 1;
                    if depth < 0 {
                        return children;
                    }
                }
                _ => {}
            }
        }
    }

    children
}

/// Extract props from a component function signature.
///
/// Looks for destructured props: `function Foo({ bar, baz }: Props)`
fn extract_component_props(lines: &[&str], start_line: usize) -> Vec<PropDefinition> {
    let mut props = Vec::new();

    // Look at the function signature (may span multiple lines)
    let mut signature = String::new();
    for i in start_line..lines.len().min(start_line + 5) {
        signature.push_str(lines[i]);
        if lines[i].contains(')') || lines[i].contains('{') {
            break;
        }
    }

    // Extract destructured props: { foo, bar, baz }
    if let Some(brace_start) = signature.find('{') {
        if let Some(brace_end) = signature[brace_start..].find('}') {
            let inner = &signature[brace_start + 1..brace_start + brace_end];
            for prop_str in inner.split(',') {
                let prop_str = prop_str.trim();
                if prop_str.is_empty() {
                    continue;
                }

                // Handle default values: foo = "bar"
                let (name, default_val) = if let Some(eq_pos) = prop_str.find('=') {
                    let name = prop_str[..eq_pos].trim();
                    let val = prop_str[eq_pos + 1..].trim().trim_matches(|c: char| c == '"' || c == '\'');
                    (name.to_string(), Some(serde_json::Value::String(val.to_string())))
                } else {
                    // Handle type annotations: foo: string
                    let name = prop_str.split(':').next().unwrap_or(prop_str).trim();
                    (name.to_string(), None)
                };

                if name.is_empty() || name.starts_with("...") {
                    continue;
                }

                // Infer type from name patterns
                let prop_type = infer_prop_type(&name);

                props.push(PropDefinition {
                    name,
                    prop_type,
                    value: serde_json::Value::Null,
                    default_value: default_val,
                    required: true,
                });
            }
        }
    }

    props
}

/// Infer a prop type from its name using common conventions.
fn infer_prop_type(name: &str) -> PropType {
    let lower = name.to_lowercase();

    if lower.starts_with("on") && name.chars().nth(2).map_or(false, |c| c.is_uppercase()) {
        return PropType::Function;
    }
    if lower.starts_with("is") || lower.starts_with("has") || lower.starts_with("show") || lower == "disabled" || lower == "checked" || lower == "open" || lower == "active" {
        return PropType::Boolean;
    }
    if lower.contains("color") || lower.contains("bg") {
        return PropType::Color;
    }
    if lower.contains("count") || lower.contains("size") || lower.contains("width") || lower.contains("height") || lower.contains("index") || lower.contains("port") || lower.contains("max") || lower.contains("min") {
        return PropType::Number;
    }
    if lower.contains("children") || lower.contains("icon") || lower.contains("content") {
        return PropType::Node;
    }
    if lower.contains("items") || lower.contains("data") || lower.contains("list") || lower.contains("options") {
        return PropType::Array;
    }
    if lower.contains("config") || lower.contains("style") || lower.contains("props") {
        return PropType::Object;
    }

    PropType::String
}

/// Extract style references from JSX (className attributes and style props).
fn extract_style_references(lines: &[&str], start_line: usize) -> Vec<StyleDefinition> {
    let mut styles = Vec::new();
    let mut in_return = false;

    for i in start_line..lines.len().min(start_line + 200) {
        let trimmed = lines[i].trim();

        if trimmed.contains("return") {
            in_return = true;
        }
        if !in_return {
            continue;
        }

        // Extract className="..." or className={`...`}
        if let Some(pos) = trimmed.find("className=") {
            let after = &trimmed[pos + 10..];
            let class_value = if after.starts_with('"') {
                extract_quoted_string(after, '"')
            } else if after.starts_with('{') {
                // Template literal or expression
                extract_brace_content(after)
            } else {
                None
            };

            if let Some(classes) = class_value {
                // Detect source — Tailwind classes are space-separated utility names
                let source = if looks_like_tailwind(&classes) {
                    StyleSource::Tailwind
                } else if classes.contains("module.") || classes.contains("styles.") {
                    StyleSource::CssModule
                } else {
                    StyleSource::Vanilla
                };

                styles.push(StyleDefinition {
                    property: "className".to_string(),
                    value: classes.clone(),
                    source,
                    class_name: Some(classes),
                });
            }
        }
    }

    styles
}

/// Extract a quoted string value.
fn extract_quoted_string(s: &str, quote: char) -> Option<String> {
    let start = s.find(quote)? + 1;
    let end = s[start..].find(quote)?;
    Some(s[start..start + end].to_string())
}

/// Extract content within braces (first level).
fn extract_brace_content(s: &str) -> Option<String> {
    let start = s.find('{')? + 1;
    let mut depth = 1;
    for (i, c) in s[start..].chars().enumerate() {
        match c {
            '{' => depth += 1,
            '}' => {
                depth -= 1;
                if depth == 0 {
                    let content = s[start..start + i].trim();
                    // Strip template literal backticks
                    let content = content.trim_matches('`');
                    return Some(content.to_string());
                }
            }
            _ => {}
        }
    }
    None
}

/// Heuristic: does a className value look like Tailwind utility classes?
fn looks_like_tailwind(classes: &str) -> bool {
    let tailwind_prefixes = [
        "flex", "grid", "block", "inline", "hidden",
        "w-", "h-", "p-", "m-", "px-", "py-", "mx-", "my-",
        "text-", "bg-", "border-", "rounded", "shadow",
        "font-", "leading-", "tracking-",
        "absolute", "relative", "fixed", "sticky",
        "top-", "right-", "bottom-", "left-",
        "z-", "overflow-", "cursor-",
        "transition", "duration-", "ease-",
        "hover:", "focus:", "active:", "dark:",
        "sm:", "md:", "lg:", "xl:", "2xl:",
        "gap-", "space-", "items-", "justify-",
        "col-", "row-",
    ];

    let words: Vec<&str> = classes.split_whitespace().collect();
    if words.is_empty() {
        return false;
    }

    let matching = words
        .iter()
        .filter(|w| tailwind_prefixes.iter().any(|p| w.starts_with(p)))
        .count();

    // If more than 40% of classes match Tailwind patterns, it's Tailwind
    matching * 100 / words.len() > 40
}

/// Recursively build source map entries from a component tree.
fn build_source_map(node: &ComponentNode, map: &mut Vec<ASTNodeRef>) {
    let canvas_id = uuid::Uuid::new_v4().to_string();
    map.push(ASTNodeRef {
        node_id: node.id.clone(),
        source_location: SourceLocation {
            file_path: node.file_path.clone(),
            line: node.line,
            column: node.column,
            end_line: None,
            end_column: None,
        },
        canvas_element_id: canvas_id,
        component_node_id: node.id.clone(),
    });

    for child in &node.children {
        build_source_map(child, map);
    }
}

/// Apply a style edit to a source file in-memory.
///
/// For Tailwind classes, this modifies the className attribute.
/// Returns the modified source code.
pub fn apply_style_edit(
    source: &str,
    target_line: usize,
    property: &str,
    old_value: &str,
    new_value: &str,
) -> Result<String, String> {
    let mut lines: Vec<String> = source.lines().map(String::from).collect();

    if target_line == 0 || target_line > lines.len() {
        return Err(format!("Line {} out of range", target_line));
    }

    let line = &mut lines[target_line - 1];

    if property == "className" {
        // Replace old class with new class in className attribute
        if line.contains(old_value) {
            *line = line.replace(old_value, new_value);
        } else {
            return Err(format!(
                "Could not find '{}' on line {}",
                old_value, target_line
            ));
        }
    } else {
        // For inline style changes
        if line.contains(old_value) {
            *line = line.replace(old_value, new_value);
        } else {
            return Err(format!(
                "Could not find '{}' on line {}",
                old_value, target_line
            ));
        }
    }

    Ok(lines.join("\n"))
}

/// Apply a prop edit to a source file in-memory.
pub fn apply_prop_edit(
    source: &str,
    target_line: usize,
    prop_name: &str,
    new_value: &str,
) -> Result<String, String> {
    let mut lines: Vec<String> = source.lines().map(String::from).collect();

    if target_line == 0 || target_line > lines.len() {
        return Err(format!("Line {} out of range", target_line));
    }

    let line = &mut lines[target_line - 1];

    // Try to find prop_name="..." or prop_name={...}
    let patterns = [
        format!("{}=\"", prop_name),
        format!("{}={{", prop_name),
        format!("{}='", prop_name),
    ];

    let mut found = false;
    for pattern in &patterns {
        if let Some(start) = line.find(pattern.as_str()) {
            let value_start = start + pattern.len();
            let end_char = if pattern.ends_with('"') {
                '"'
            } else if pattern.ends_with('\'') {
                '\''
            } else {
                '}'
            };

            if let Some(end) = line[value_start..].find(end_char) {
                let before = &line[..value_start];
                let after = &line[value_start + end..];
                *line = format!("{before}{new_value}{after}");
                found = true;
                break;
            }
        }
    }

    if !found {
        return Err(format!(
            "Could not find prop '{}' on line {}",
            prop_name, target_line
        ));
    }

    Ok(lines.join("\n"))
}

/// Write modified source code back to a file, optionally running
/// the project's formatter.
pub async fn write_back(
    file_path: &str,
    content: &str,
    project_root: &str,
) -> Result<(), String> {
    // Write the content
    tokio::fs::write(file_path, content)
        .await
        .map_err(|e| format!("Failed to write {file_path}: {e}"))?;

    // Try to format with prettier if available
    let prettier = std::path::Path::new(project_root)
        .join("node_modules")
        .join(".bin")
        .join("prettier");

    if prettier.exists() {
        let output = tokio::process::Command::new(prettier.to_string_lossy().as_ref())
            .arg("--write")
            .arg(file_path)
            .output()
            .await;

        match output {
            Ok(o) if !o.status.success() => {
                tracing::warn!(
                    "Prettier failed: {}",
                    String::from_utf8_lossy(&o.stderr)
                );
            }
            Err(e) => {
                tracing::warn!("Could not run prettier: {e}");
            }
            _ => {}
        }
    }

    Ok(())
}
