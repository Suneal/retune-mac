//! Proxy server — serves Next.js dev server pages with an injected bridge script.
//!
//! Runs a lightweight HTTP proxy on a fixed port. Every HTML response gets
//! the retune bridge script injected before </body>, enabling element
//! selection, hover highlighting, and postMessage communication.

use std::sync::Arc;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

/// The bridge script injected into every HTML page.
/// It handles: hover highlighting, click selection, element info extraction,
/// and postMessage communication with the Retune parent window.
const BRIDGE_SCRIPT: &str = r#"
<script data-retune-bridge>
(function() {
  if (window.__retuneBridge) return;
  window.__retuneBridge = true;

  let hoveredEl = null;
  let selectedEl = null;
  let highlightOverlay = null;
  let selectionOverlay = null;

  function createOverlay(color, zIndex) {
    const el = document.createElement('div');
    el.style.cssText = `position:fixed;pointer-events:none;z-index:${zIndex};border:2px solid ${color};background:${color}20;transition:all 0.1s ease;display:none;`;
    document.body.appendChild(el);
    return el;
  }

  function positionOverlay(overlay, rect) {
    if (!rect) { overlay.style.display = 'none'; return; }
    overlay.style.display = 'block';
    overlay.style.left = rect.left + 'px';
    overlay.style.top = rect.top + 'px';
    overlay.style.width = rect.width + 'px';
    overlay.style.height = rect.height + 'px';
  }

  function getElementInfo(el) {
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const computed = window.getComputedStyle(el);
    const attrs = {};
    for (const attr of el.attributes) {
      attrs[attr.name] = attr.value;
    }
    return {
      tag: el.tagName.toLowerCase(),
      id: el.id || null,
      className: el.className || null,
      textContent: (el.textContent || '').slice(0, 100),
      attributes: attrs,
      rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      styles: {
        color: computed.color,
        backgroundColor: computed.backgroundColor,
        fontSize: computed.fontSize,
        fontWeight: computed.fontWeight,
        fontFamily: computed.fontFamily,
        padding: computed.padding,
        margin: computed.margin,
        border: computed.border,
        borderRadius: computed.borderRadius,
        display: computed.display,
        position: computed.position,
        width: computed.width,
        height: computed.height,
        gap: computed.gap,
        flexDirection: computed.flexDirection,
        alignItems: computed.alignItems,
        justifyContent: computed.justifyContent,
      },
      path: getElementPath(el),
      childCount: el.children.length,
      innerHTML: el.children.length === 0 ? el.innerHTML : null,
    };
  }

  function getElementPath(el) {
    const parts = [];
    let current = el;
    while (current && current !== document.body) {
      let selector = current.tagName.toLowerCase();
      if (current.id) { selector += '#' + current.id; }
      else if (current.className && typeof current.className === 'string') {
        const cls = current.className.trim().split(/\s+/).slice(0, 2).join('.');
        if (cls) selector += '.' + cls;
      }
      parts.unshift(selector);
      current = current.parentElement;
    }
    return parts.join(' > ');
  }

  function init() {
    highlightOverlay = createOverlay('#3b82f6', 99998);
    selectionOverlay = createOverlay('#8b5cf6', 99999);

    document.addEventListener('mousemove', function(e) {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (!el || el === hoveredEl || el.hasAttribute('data-retune-bridge')) return;
      if (el === highlightOverlay || el === selectionOverlay) return;
      hoveredEl = el;
      positionOverlay(highlightOverlay, el.getBoundingClientRect());
      window.parent.postMessage({ type: 'retune:hover', element: getElementInfo(el) }, '*');
    }, true);

    document.addEventListener('click', function(e) {
      e.preventDefault();
      e.stopPropagation();
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (!el || el === highlightOverlay || el === selectionOverlay) return;
      selectedEl = el;
      positionOverlay(selectionOverlay, el.getBoundingClientRect());
      window.parent.postMessage({ type: 'retune:select', element: getElementInfo(el) }, '*');
    }, true);

    // Listen for edit commands from parent
    window.addEventListener('message', function(e) {
      if (!e.data || !e.data.type) return;
      if (e.data.type === 'retune:set-style' && selectedEl) {
        selectedEl.style[e.data.property] = e.data.value;
        positionOverlay(selectionOverlay, selectedEl.getBoundingClientRect());
        window.parent.postMessage({ type: 'retune:updated', element: getElementInfo(selectedEl) }, '*');
      }
      if (e.data.type === 'retune:set-attribute' && selectedEl) {
        selectedEl.setAttribute(e.data.name, e.data.value);
        window.parent.postMessage({ type: 'retune:updated', element: getElementInfo(selectedEl) }, '*');
      }
      if (e.data.type === 'retune:set-text' && selectedEl) {
        selectedEl.textContent = e.data.value;
        window.parent.postMessage({ type: 'retune:updated', element: getElementInfo(selectedEl) }, '*');
      }
      if (e.data.type === 'retune:deselect') {
        selectedEl = null;
        selectionOverlay.style.display = 'none';
        highlightOverlay.style.display = 'none';
      }
    });

    window.parent.postMessage({ type: 'retune:ready' }, '*');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
</script>
"#;

/// Start the proxy server on the given port, forwarding to the target dev server.
pub async fn start_proxy(
    proxy_port: u16,
    target_port: u16,
) -> Result<(), String> {
    let listener = TcpListener::bind(format!("127.0.0.1:{proxy_port}"))
        .await
        .map_err(|e| format!("Failed to bind proxy on port {proxy_port}: {e}"))?;

    tracing::info!("Proxy server started on :{proxy_port} → :{target_port}");

    let target_port = Arc::new(target_port);

    tokio::spawn(async move {
        loop {
            let Ok((mut client, _)) = listener.accept().await else { continue };
            let target_port = Arc::clone(&target_port);

            tokio::spawn(async move {
                if let Err(e) = handle_proxy_request(&mut client, *target_port).await {
                    tracing::debug!("Proxy request error: {e}");
                }
            });
        }
    });

    Ok(())
}

async fn handle_proxy_request(
    client: &mut tokio::net::TcpStream,
    target_port: u16,
) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    // Read the request from the client
    let mut buf = vec![0u8; 8192];
    let n = client.read(&mut buf).await?;
    if n == 0 { return Ok(()); }
    let request = &buf[..n];

    // Forward to the target dev server
    let mut target = tokio::net::TcpStream::connect(format!("127.0.0.1:{target_port}")).await?;
    target.write_all(request).await?;

    // Read the full response
    let mut response = Vec::new();
    let mut tmp = vec![0u8; 16384];
    loop {
        match tokio::time::timeout(std::time::Duration::from_secs(10), target.read(&mut tmp)).await {
            Ok(Ok(0)) => break,
            Ok(Ok(n)) => response.extend_from_slice(&tmp[..n]),
            Ok(Err(_)) => break,
            Err(_) => break, // timeout
        }
        // Check if we've read enough (content-length or chunked transfer)
        if response.len() > 100 && response.windows(4).any(|w| w == b"\r\n\r\n") {
            // Give a small window for more data
            match tokio::time::timeout(std::time::Duration::from_millis(200), target.read(&mut tmp)).await {
                Ok(Ok(0)) => break,
                Ok(Ok(n)) => response.extend_from_slice(&tmp[..n]),
                _ => break,
            }
        }
    }

    if response.is_empty() {
        return Ok(());
    }

    // Check if this is an HTML response by looking at Content-Type header
    let response_str = String::from_utf8_lossy(&response);
    let is_html = response_str.contains("Content-Type: text/html")
        || response_str.contains("content-type: text/html");

    if is_html {
        // Inject bridge script before </body> or at end of HTML
        let inject_point = response_str.find("</body>")
            .or_else(|| response_str.find("</html>"))
            .or_else(|| response_str.find("</Body>"))
            .or_else(|| response_str.find("</HTML>"));

        if let Some(pos) = inject_point {
            let mut modified = String::new();
            modified.push_str(&response_str[..pos]);
            modified.push_str(BRIDGE_SCRIPT);
            modified.push_str(&response_str[pos..]);

            // Fix Content-Length header if present
            let modified_bytes = modified.as_bytes();
            if let Some(cl_start) = modified.find("Content-Length:").or_else(|| modified.find("content-length:")) {
                if let Some(cl_end) = modified[cl_start..].find("\r\n") {
                    // Recalculate content length
                    let header_end = modified.find("\r\n\r\n").unwrap_or(0) + 4;
                    let body_len = modified_bytes.len() - header_end;
                    let new_header = format!("Content-Length: {body_len}");
                    let old_header = &modified[cl_start..cl_start + cl_end];
                    let final_response = modified.replacen(old_header, &new_header, 1);
                    client.write_all(final_response.as_bytes()).await?;
                    return Ok(());
                }
            }

            client.write_all(modified_bytes).await?;
        } else {
            client.write_all(&response).await?;
        }
    } else {
        // Non-HTML: pass through as-is
        client.write_all(&response).await?;
    }

    Ok(())
}
