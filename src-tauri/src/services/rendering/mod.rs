//! Rendering service — Next.js dev server management and page capture.
//!
//! Manages the child process running `next dev`, captures stdout/stderr,
//! and renders pages by fetching them from the running dev server.

use std::process::Stdio;
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};

use crate::utils;

/// Log event emitted to the frontend from dev server output.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DevServerLogEvent {
    pub level: &'static str,
    pub message: String,
    pub timestamp: i64,
    pub parsed_error: Option<ParsedError>,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ParsedError {
    #[serde(rename = "type")]
    pub error_type: String,
    pub file: Option<String>,
    pub line: Option<usize>,
    pub suggestion: Option<String>,
}

/// Hot reload event emitted when the dev server detects changes.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HotReloadEvent {
    pub affected_routes: Vec<String>,
}

/// Manages a Next.js dev server child process.
pub struct DevServerManager {
    child: Option<Child>,
    port: u16,
    project_path: String,
}

impl DevServerManager {
    pub fn new() -> Self {
        Self {
            child: None,
            port: 3000,
            project_path: String::new(),
        }
    }

    /// Start the Next.js dev server.
    ///
    /// Spawns the appropriate command based on package manager,
    /// streams stdout/stderr to the frontend as events.
    pub async fn start(
        &mut self,
        project_path: &str,
        preferred_port: Option<u16>,
        package_manager: &str,
        app_handle: AppHandle,
    ) -> Result<u16, String> {
        // Stop existing server if running
        self.stop().await;

        let port = preferred_port.unwrap_or(3000);
        let actual_port = utils::find_available_port(port);

        let (cmd, base_args) = utils::dev_server_command(package_manager);

        let mut command = Command::new(cmd);
        command
            .args(&base_args)
            .arg("--")
            .arg("--port")
            .arg(actual_port.to_string())
            .current_dir(project_path)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true);

        let mut child = command
            .spawn()
            .map_err(|e| format!("Failed to start dev server: {e}"))?;

        let pid = child.id();
        tracing::info!(
            "Dev server started (pid={:?}) on port {} at {}",
            pid,
            actual_port,
            project_path
        );

        // Stream stdout
        if let Some(stdout) = child.stdout.take() {
            let handle = app_handle.clone();
            tokio::spawn(async move {
                let reader = BufReader::new(stdout);
                let mut lines = reader.lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let (level, parsed) = classify_log_line(&line);
                    let event = DevServerLogEvent {
                        level,
                        message: line,
                        timestamp: chrono::Utc::now().timestamp_millis(),
                        parsed_error: parsed,
                    };
                    let _ = handle.emit("dev-server-log", &event);
                }
            });
        }

        // Stream stderr
        if let Some(stderr) = child.stderr.take() {
            let handle = app_handle.clone();
            tokio::spawn(async move {
                let reader = BufReader::new(stderr);
                let mut lines = reader.lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let (level, parsed) = classify_log_line(&line);
                    let event = DevServerLogEvent {
                        level,
                        message: line,
                        timestamp: chrono::Utc::now().timestamp_millis(),
                        parsed_error: parsed,
                    };
                    let _ = handle.emit("dev-server-log", &event);
                }
            });
        }

        self.child = Some(child);
        self.port = actual_port;
        self.project_path = project_path.to_string();

        Ok(actual_port)
    }

    /// Stop the running dev server.
    pub async fn stop(&mut self) {
        if let Some(mut child) = self.child.take() {
            tracing::info!("Stopping dev server");
            let _ = child.kill().await;
            let _ = child.wait().await;
        }
    }

    /// Get the port the dev server is running on.
    pub fn port(&self) -> u16 {
        self.port
    }

    /// Check if the dev server is running.
    pub fn is_running(&self) -> bool {
        self.child.is_some()
    }

    /// Fetch the rendered HTML of a page from the running dev server.
    ///
    /// Makes an HTTP request to the dev server and returns the HTML response.
    pub async fn render_page(&self, route_path: &str) -> Result<String, String> {
        if !self.is_running() {
            return Err("Dev server is not running".to_string());
        }

        let url = format!("http://localhost:{}{}", self.port, route_path);
        tracing::info!("Rendering page: {}", url);

        // Use a simple HTTP client (reqwest is heavy; use tokio TCP for minimal dep)
        let response = tokio::time::timeout(
            std::time::Duration::from_secs(15),
            fetch_html(&url),
        )
        .await
        .map_err(|_| "Page render timed out after 15s".to_string())?
        .map_err(|e| format!("Failed to fetch page: {e}"))?;

        Ok(response)
    }
}

/// Simple HTTP GET that returns the response body as a string.
async fn fetch_html(url: &str) -> Result<String, String> {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpStream;

    let url_parsed = url
        .strip_prefix("http://")
        .ok_or("URL must start with http://")?;

    let (host_port, path) = url_parsed
        .split_once('/')
        .map(|(h, p)| (h, format!("/{p}")))
        .unwrap_or((url_parsed, "/".to_string()));

    let mut stream = TcpStream::connect(host_port)
        .await
        .map_err(|e| format!("Connection failed: {e}"))?;

    let request = format!(
        "GET {} HTTP/1.1\r\nHost: {}\r\nAccept: text/html\r\nConnection: close\r\n\r\n",
        path, host_port
    );
    stream.write_all(request.as_bytes()).await.map_err(|e| e.to_string())?;

    let mut response = Vec::new();
    stream.read_to_end(&mut response).await.map_err(|e| e.to_string())?;

    let response_str = String::from_utf8_lossy(&response).to_string();

    // Extract body after headers
    if let Some(pos) = response_str.find("\r\n\r\n") {
        Ok(response_str[pos + 4..].to_string())
    } else {
        Ok(response_str)
    }
}

/// Classify a dev server log line into a severity level and optionally
/// extract structured error information.
fn classify_log_line(line: &str) -> (&'static str, Option<ParsedError>) {
    let lower = line.to_lowercase();

    if lower.contains("error") || lower.contains("failed") || lower.contains("cannot find") {
        let parsed = parse_error_line(line);
        return ("error", parsed);
    }

    if lower.contains("warning") || lower.contains("warn") {
        return ("warn", None);
    }

    ("info", None)
}

/// Try to extract structured error info from a Next.js error message.
fn parse_error_line(line: &str) -> Option<ParsedError> {
    // Pattern: "./src/components/Button.tsx:42:5"
    // Pattern: "Error: Cannot find module 'foo'"
    // Pattern: "Type error: ..."

    if let Some(pos) = line.find("Type error:") {
        return Some(ParsedError {
            error_type: "type_error".to_string(),
            file: extract_file_path(line),
            line: extract_line_number(line),
            suggestion: Some(line[pos + 12..].trim().to_string()),
        });
    }

    if line.contains("Cannot find module") || line.contains("Module not found") {
        return Some(ParsedError {
            error_type: "module_not_found".to_string(),
            file: extract_file_path(line),
            line: None,
            suggestion: Some("Check the import path and ensure the module is installed".to_string()),
        });
    }

    if line.contains("SyntaxError") {
        return Some(ParsedError {
            error_type: "syntax_error".to_string(),
            file: extract_file_path(line),
            line: extract_line_number(line),
            suggestion: None,
        });
    }

    None
}

/// Extract a file path from an error line.
fn extract_file_path(line: &str) -> Option<String> {
    // Look for patterns like ./src/foo.tsx or src/foo.tsx
    for word in line.split_whitespace() {
        let cleaned = word.trim_matches(|c: char| !c.is_alphanumeric() && c != '/' && c != '.' && c != '-' && c != '_');
        if (cleaned.ends_with(".tsx")
            || cleaned.ends_with(".ts")
            || cleaned.ends_with(".jsx")
            || cleaned.ends_with(".js"))
            && cleaned.contains('/')
        {
            return Some(cleaned.to_string());
        }
    }
    None
}

/// Extract a line number from a file:line:col pattern.
fn extract_line_number(line: &str) -> Option<usize> {
    for word in line.split_whitespace() {
        // Match patterns like "file.tsx:42:5" or "file.tsx:42"
        let parts: Vec<&str> = word.split(':').collect();
        if parts.len() >= 2 {
            if let Ok(num) = parts[1].parse::<usize>() {
                if num > 0 && num < 100_000 {
                    return Some(num);
                }
            }
        }
    }
    None
}

/// Thread-safe shared dev server manager (tokio Mutex for async methods).
pub type SharedDevServer = Arc<tokio::sync::Mutex<DevServerManager>>;

/// Create a new shared dev server manager.
pub fn new_shared_dev_server() -> SharedDevServer {
    Arc::new(tokio::sync::Mutex::new(DevServerManager::new()))
}
