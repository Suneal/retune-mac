import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";

const host = process.env.TAURI_DEV_HOST;
const NEXTJS_DEV_PORT = 3456;

/**
 * Vite plugin that serves /preview/* routes by:
 * 1. Fetching the page from the Next.js dev server
 * 2. Stripping all <script> tags (no hydration/HMR in the iframe)
 * 3. Keeping CSS <link> tags but rewriting them to proxy through Vite
 * 4. Injecting the retune bridge script for element selection
 */
function previewProxyPlugin(): Plugin {
  return {
    name: "retune-preview-proxy",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith("/preview")) return next();

        const route = req.url.replace(/^\/preview/, "") || "/";
        const target = `http://localhost:${NEXTJS_DEV_PORT}${route}`;

        try {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 8000);
          let response: Response;
          try {
            response = await fetch(target, { signal: controller.signal });
          } finally {
            clearTimeout(timeout);
          }
          if (!response.ok) {
            res.statusCode = response.status;
            res.end(`Upstream error: ${response.status}`);
            return;
          }

          const contentType = response.headers.get("content-type") || "";
          if (!contentType.includes("text/html")) {
            // Non-HTML (CSS, JS, images) — pass through as-is
            res.setHeader("content-type", contentType);
            const body = Buffer.from(await response.arrayBuffer());
            res.end(body);
            return;
          }

          let html = await response.text();

          // Strip ALL <script> tags — we don't want Next.js hydration/HMR
          html = html.replace(/<script[\s\S]*?<\/script>/gi, "");

          // Rewrite CSS/asset hrefs to go through /_next proxy
          // (they already point to /_next/... which Vite proxies)

          // Rewrite image src that are relative (e.g. /favicon.ico)
          // to point at the Next.js dev server
          html = html.replace(
            /src="\/(?!_next\/)/g,
            `src="http://localhost:${NEXTJS_DEV_PORT}/`
          );
          html = html.replace(
            /href="\/(?!_next\/)/g,
            `href="http://localhost:${NEXTJS_DEV_PORT}/`
          );

          // Inject bridge script for element selection
          const bridge = getBridgeScript();
          const bodyClose = html.lastIndexOf("</body>");
          if (bodyClose !== -1) {
            html = html.slice(0, bodyClose) + bridge + html.slice(bodyClose);
          } else {
            html += bridge;
          }

          res.setHeader("content-type", "text/html; charset=utf-8");
          res.end(html);
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          const isTimeout = msg.includes("abort");
          res.statusCode = 504;
          res.setHeader("content-type", "text/html");
          res.end(`<!DOCTYPE html><html><body style="font-family:system-ui;padding:40px;color:#666">
            <h2 style="color:#e11d48">${isTimeout ? "Dev server timeout" : "Dev server unreachable"}</h2>
            <p>${isTimeout ? "The Next.js dev server did not respond within 8 seconds." : msg}</p>
            <p>Make sure the project's dev server is running on port ${NEXTJS_DEV_PORT}.</p>
            <button onclick="location.reload()" style="margin-top:16px;padding:8px 16px;cursor:pointer">Retry</button>
          </body></html>`);
        }
      });
    },
  };
}

function getBridgeScript(): string {
  return `<script data-retune-bridge>
(function() {
  if (window.__retuneBridge) return;
  window.__retuneBridge = true;
  var hovEl = null, selEl = null;
  var hlBox = mk('#3b82f6', 99998);
  var selBox = mk('#8b5cf6', 99999);
  function mk(c, z) {
    var d = document.createElement('div');
    d.setAttribute('data-retune', '1');
    d.style.cssText = 'position:fixed;pointer-events:none;z-index:'+z+';border:2px solid '+c+';background:'+c+'20;display:none;transition:all 80ms;';
    document.body.appendChild(d);
    return d;
  }
  function pos(b, r) {
    if (!r) { b.style.display='none'; return; }
    b.style.display='block';
    b.style.left=r.left+'px'; b.style.top=r.top+'px';
    b.style.width=r.width+'px'; b.style.height=r.height+'px';
  }
  function info(el) {
    if (!el) return null;
    var r = el.getBoundingClientRect(), cs = getComputedStyle(el), attrs = {};
    for (var i = 0; i < el.attributes.length; i++) attrs[el.attributes[i].name] = el.attributes[i].value;
    return {
      tag: el.tagName.toLowerCase(), id: el.id || null,
      className: (typeof el.className === 'string') ? el.className : null,
      textContent: (el.textContent || '').slice(0, 200), attributes: attrs,
      rect: { x: r.x, y: r.y, width: r.width, height: r.height },
      styles: {
        color: cs.color, backgroundColor: cs.backgroundColor,
        fontSize: cs.fontSize, fontWeight: cs.fontWeight, fontFamily: cs.fontFamily,
        padding: cs.padding, margin: cs.margin, border: cs.border,
        borderRadius: cs.borderRadius, display: cs.display, position: cs.position,
        width: cs.width, height: cs.height, gap: cs.gap,
        flexDirection: cs.flexDirection, alignItems: cs.alignItems,
        justifyContent: cs.justifyContent, textAlign: cs.textAlign,
        lineHeight: cs.lineHeight, letterSpacing: cs.letterSpacing,
        boxShadow: cs.boxShadow, opacity: cs.opacity, overflow: cs.overflow,
      },
      path: elPath(el), childCount: el.children.length,
      innerHTML: el.children.length === 0 ? el.innerHTML : null,
      outerHtml: el.outerHTML ? el.outerHTML.slice(0, 50000) : null,
    };
  }
  function elPath(el) {
    var p = [], c = el;
    while (c && c !== document.body && c !== document.documentElement) {
      var s = c.tagName.toLowerCase();
      if (c.id) s += '#' + c.id;
      else if (typeof c.className === 'string' && c.className.trim())
        s += '.' + c.className.trim().split(/\\s+/).slice(0,2).join('.');
      p.unshift(s); c = c.parentElement;
    }
    return p.join(' > ');
  }
  document.addEventListener('mousemove', function(e) {
    var el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el || el.hasAttribute('data-retune') || el === hovEl) return;
    hovEl = el; pos(hlBox, el.getBoundingClientRect());
    window.parent.postMessage({ type: 'retune:hover', element: info(el) }, '*');
  }, true);
  document.addEventListener('click', function(e) {
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    var el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el || el.hasAttribute('data-retune')) return;
    selEl = el; pos(selBox, el.getBoundingClientRect());
    window.parent.postMessage({ type: 'retune:select', element: info(el) }, '*');
    return false;
  }, true);
  window.addEventListener('message', function(e) {
    if (!e.data || !e.data.type) return;
    if (e.data.type === 'retune:set-style' && selEl) {
      selEl.style[e.data.property] = e.data.value;
      pos(selBox, selEl.getBoundingClientRect());
      window.parent.postMessage({ type: 'retune:updated', element: info(selEl) }, '*');
    }
    if (e.data.type === 'retune:set-text' && selEl) {
      selEl.textContent = e.data.value;
      window.parent.postMessage({ type: 'retune:updated', element: info(selEl) }, '*');
    }
    if (e.data.type === 'retune:set-attribute' && selEl) {
      selEl.setAttribute(e.data.name, e.data.value);
      window.parent.postMessage({ type: 'retune:updated', element: info(selEl) }, '*');
    }
    if (e.data.type === 'retune:remove-attribute' && selEl) {
      selEl.removeAttribute(e.data.name);
      window.parent.postMessage({ type: 'retune:updated', element: info(selEl) }, '*');
    }
  });
  document.addEventListener('click', function(e) {
    var a = e.target && e.target.closest && e.target.closest('a');
    if (a && a.href) e.preventDefault();
  }, false);
  // Forward keyboard shortcuts to parent (Cmd+C, Cmd+V, Escape, Delete)
  document.addEventListener('keydown', function(e) {
    var mod = e.metaKey || e.ctrlKey;
    if (mod && e.key === 'c' && selEl) {
      e.preventDefault();
      window.parent.postMessage({ type: 'retune:copy', element: info(selEl) }, '*');
    }
    if (mod && e.key === 'v') {
      e.preventDefault();
      window.parent.postMessage({ type: 'retune:paste' }, '*');
    }
    if (e.key === 'Escape') {
      selEl = null; selBox.style.display = 'none'; hlBox.style.display = 'none';
      window.parent.postMessage({ type: 'retune:deselect' }, '*');
    }
  }, true);
  window.parent.postMessage({ type: 'retune:ready' }, '*');
})();
</script>`;
}

export default defineConfig({
  plugins: [react(), previewProxyPlugin()],

  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "@components": fileURLToPath(new URL("./src/components", import.meta.url)),
      "@stores": fileURLToPath(new URL("./src/stores", import.meta.url)),
      "@hooks": fileURLToPath(new URL("./src/hooks", import.meta.url)),
      "@lib": fileURLToPath(new URL("./src/lib", import.meta.url)),
      "@types": fileURLToPath(new URL("./src/types", import.meta.url)),
    },
  },

  clearScreen: false,

  server: {
    strictPort: true,
    host: host || false,
    port: 1420,
    proxy: {
      // Proxy /_next/* asset requests to the Next.js dev server
      "/_next": {
        target: `http://localhost:${NEXTJS_DEV_PORT}`,
        changeOrigin: true,
      },
    },
  },

  envPrefix: ["VITE_", "TAURI_ENV_*"],

  build: {
    target: process.env.TAURI_ENV_PLATFORM === "windows" ? "chrome105" : "safari14",
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
    minify: !process.env.TAURI_ENV_DEBUG ? "esbuild" : false,
    rollupOptions: {
      output: {
        manualChunks: {
          "vendor-react": ["react", "react-dom"],
          "vendor-pixi": ["pixi.js"],
          "vendor-monaco": ["@monaco-editor/react"],
          "vendor-state": ["zustand", "immer"],
        },
      },
    },
  },
});
