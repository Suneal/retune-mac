/**
 * InspectorPanel — routes to the PropertyPanel for both live elements and variants.
 */

import { useCallback } from "react";
import { useEditorStore, useCanvasStore } from "@/stores";
import type { SelectedElementInfo, ComponentVariant } from "@/stores/editor-store";
import { PropertyPanel } from "./property-panel";
import type { PropertyTarget, PropertyCallbacks } from "./property-panel";

function getIframe(pageId: string): HTMLIFrameElement | null {
  return document.querySelector(`iframe[title="${pageId}"]`) as HTMLIFrameElement | null;
}

function sendToIframe(pageId: string, message: Record<string, unknown>) {
  getIframe(pageId)?.contentWindow?.postMessage(message, "*");
}

export function InspectorPanel() {
  const selectedElement = useEditorStore((s) => s.selectedElement);
  const activeVariantId = useEditorStore((s) => s.activeVariantId);
  const variants = useEditorStore((s) => s.variants);
  const activeVariant = activeVariantId ? variants[activeVariantId] : null;

  if (activeVariant) {
    return <VariantPropertyPanel variant={activeVariant} />;
  }

  if (selectedElement) {
    return <LiveElementPanel el={selectedElement} />;
  }

  return (
    <div style={{ padding: 16, fontSize: 13, color: "#71717a" }}>
      Click an element in a page or component preview to inspect it.
    </div>
  );
}

// ── Live Element Panel (sends changes to iframe via postMessage) ──

function LiveElementPanel({ el }: { el: SelectedElementInfo }) {
  const componentCards = useCanvasStore.getState().componentCards;
  const sourceComponent = componentCards[el.pageId] ?? null;
  const clipboard = useEditorStore((s) => s.clipboard);

  const target: PropertyTarget = {
    styles: el.styles,
    attributes: el.attributes,
    textContent: el.textContent,
    tag: el.tag,
    childCount: el.childCount,
  };

  const callbacks: PropertyCallbacks = {
    onStyleChange: useCallback((property: string, value: string) => {
      sendToIframe(el.pageId, { type: "retune:set-style", property, value });
    }, [el.pageId]),
    onAttributeChange: useCallback((name: string, value: string) => {
      sendToIframe(el.pageId, { type: "retune:set-attribute", name, value });
    }, [el.pageId]),
    onAttributeRemove: useCallback((name: string) => {
      sendToIframe(el.pageId, { type: "retune:remove-attribute", name });
    }, [el.pageId]),
    onTextChange: useCallback((text: string) => {
      sendToIframe(el.pageId, { type: "retune:set-text", value: text });
    }, [el.pageId]),
  };

  const smallBtn: React.CSSProperties = {
    fontSize: 10, padding: "2px 8px", background: "#27272a", color: "#a1a1aa",
    border: "1px solid #3f3f46", borderRadius: 3, cursor: "pointer",
  };

  const elKey = el.path + "|" + el.pageId;

  return (
    <div style={{ overflowY: "auto", height: "100%", fontSize: 12 }} key={elKey}>
      {/* Component context header */}
      {sourceComponent && (
        <div style={{ padding: "8px 12px", borderBottom: "1px solid #27272a", background: "#1a1a2e" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: "#c4b5fd", background: "#2e1065", padding: "2px 6px", borderRadius: 3 }}>
              Component
            </span>
            <span style={{ fontSize: 12, color: "#e4e4e7", fontWeight: 600 }}>{sourceComponent.name}</span>
          </div>
          <div style={{ fontSize: 10, color: "#52525b", fontFamily: "monospace", marginTop: 2 }}>{sourceComponent.filePath}</div>
        </div>
      )}

      {/* Element header with copy/paste */}
      <div style={{ padding: "8px 12px", borderBottom: "1px solid #27272a" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
          <span style={{ fontSize: 11, fontWeight: 600, color: "#818cf8", background: "#1e1b4b", padding: "2px 6px", borderRadius: 3 }}>
            &lt;{el.tag}&gt;
          </span>
          {el.id && <span style={{ fontSize: 10, color: "#a1a1aa" }}>#{el.id}</span>}
          <div style={{ marginLeft: "auto", display: "flex", gap: 4 }}>
            <button onClick={() => useEditorStore.getState().copySelected()} style={smallBtn}>Copy</button>
            {clipboard && (
              <button
                onClick={() => useEditorStore.getState().pasteClipboard()}
                style={{ ...smallBtn, background: "#2e1065", color: "#c4b5fd", borderColor: "#581c87" }}
              >
                Paste
              </button>
            )}
          </div>
        </div>
        {el.className && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 3 }}>
            {String(el.className).split(/\s+/).filter(Boolean).slice(0, 8).map((cls, i) => (
              <span key={i} style={{ fontSize: 10, padding: "1px 5px", background: "#27272a", color: "#a1a1aa", borderRadius: 3, fontFamily: "monospace" }}>
                .{cls}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Quick variant creation */}
      <QuickVariantBar el={el} />

      {/* Full property panel */}
      <PropertyPanel target={target} callbacks={callbacks} />
    </div>
  );
}

// ── Variant Property Panel (stores overrides in the editor store) ──

function VariantPropertyPanel({ variant }: { variant: ComponentVariant }) {
  // Merge original styles with overrides so the panel shows current values
  const mergedStyles = { ...variant.originalStyles, ...variant.styleOverrides };

  const target: PropertyTarget = {
    styles: mergedStyles,
    attributes: variant.attributeOverrides,
    textContent: variant.textOverride ?? "",
    tag: variant.elementPath.split(" > ").pop()?.split(/[.#]/)[0] ?? "div",
    childCount: 0,
  };

  const callbacks: PropertyCallbacks = {
    onStyleChange: useCallback((property: string, value: string) => {
      useEditorStore.getState().updateVariantStyle(variant.id, property, value);
    }, [variant.id]),
    onAttributeChange: useCallback((name: string, value: string) => {
      useEditorStore.getState().updateVariantAttribute(variant.id, name, value);
    }, [variant.id]),
    onAttributeRemove: useCallback((name: string) => {
      useEditorStore.getState().removeVariantAttribute(variant.id, name);
    }, [variant.id]),
    onTextChange: useCallback((text: string) => {
      useEditorStore.getState().updateVariantText(variant.id, text);
    }, [variant.id]),
  };

  const overrideCount = Object.keys(variant.styleOverrides).length
    + Object.keys(variant.attributeOverrides).length
    + (variant.textOverride !== null ? 1 : 0);

  return (
    <div style={{ overflowY: "auto", height: "100%", fontSize: 12 }}>
      {/* Variant header */}
      <div style={{ padding: "8px 12px", borderBottom: "1px solid #27272a" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
          <span style={{ fontSize: 11, fontWeight: 600, color: "#a78bfa", background: "#2e1065", padding: "2px 6px", borderRadius: 3 }}>
            Variant
          </span>
          <span style={{ fontSize: 12, color: "#d4d4d8", fontWeight: 500, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {variant.name}
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
          <button
            onClick={() => useEditorStore.getState().setActiveVariant(null)}
            style={{
              fontSize: 10, padding: "2px 8px", background: "#27272a", color: "#a1a1aa",
              border: "1px solid #3f3f46", borderRadius: 3, cursor: "pointer",
            }}
          >
            Deselect
          </button>
          <button
            onClick={() => useEditorStore.getState().duplicateVariant(variant.id)}
            style={{
              fontSize: 10, padding: "2px 8px", background: "#2e1065", color: "#c4b5fd",
              border: "1px solid #581c87", borderRadius: 3, cursor: "pointer",
            }}
          >
            Duplicate
          </button>
          <button
            onClick={() => useEditorStore.getState().removeVariant(variant.id)}
            style={{
              fontSize: 10, padding: "2px 8px", background: "#27272a", color: "#f87171",
              border: "1px solid #3f3f46", borderRadius: 3, cursor: "pointer",
            }}
          >
            Delete
          </button>
        </div>
      </div>

      {/* Changes summary badge */}
      {overrideCount > 0 && (
        <div style={{ padding: "6px 12px", borderBottom: "1px solid #27272a", display: "flex", gap: 4 }}>
          <span style={{ fontSize: 10, color: "#8b5cf6" }}>
            {overrideCount} override{overrideCount !== 1 ? "s" : ""}
          </span>
          {Object.entries(variant.styleOverrides).slice(0, 3).map(([prop, val]) => (
            <span key={prop} style={{ fontSize: 9, color: "#52525b", fontFamily: "monospace" }}>
              {prop.replace(/([A-Z])/g, "-$1").toLowerCase()}: {val.length > 12 ? val.slice(0, 12) + "..." : val}
            </span>
          ))}
        </div>
      )}

      {/* Full property panel */}
      <PropertyPanel target={target} callbacks={callbacks} />
    </div>
  );
}

// ── Quick Variant Bar ──

function QuickVariantBar({ el }: { el: SelectedElementInfo }) {
  function handleCreate(presetName: string, overrides: Record<string, string>) {
    const iframe = getIframe(el.pageId);
    let outerHtml = `<${el.tag}>${el.textContent}</${el.tag}>`;
    if (iframe?.contentDocument) {
      try {
        const pathParts = el.path.split(" > ");
        let target: Element | null = iframe.contentDocument.body;
        for (const part of pathParts) {
          if (!target) break;
          const tag = part.split(/[.#]/)[0]!;
          const candidates: NodeListOf<Element> = target.querySelectorAll(`:scope > ${tag}`);
          target = candidates[0] ?? target.querySelector(tag);
        }
        if (target) outerHtml = target.outerHTML;
      } catch { /* fallback */ }
    }

    const id = useEditorStore.getState().createVariant(presetName, el, outerHtml);
    for (const [prop, val] of Object.entries(overrides)) {
      useEditorStore.getState().updateVariantStyle(id, prop, val);
    }
  }

  const presets: { label: string; overrides: Record<string, string> }[] = [
    { label: "Dark", overrides: { backgroundColor: "#1e1e2e", color: "#e4e4e7" } },
    { label: "Rounded", overrides: { borderRadius: "16px" } },
    { label: "Large", overrides: { fontSize: "120%", fontWeight: "700" } },
    { label: "Compact", overrides: { padding: "4px 8px", fontSize: "85%" } },
    { label: "Custom", overrides: {} },
  ];

  return (
    <div style={{ padding: "6px 12px", borderBottom: "1px solid #27272a", display: "flex", flexWrap: "wrap", gap: 3 }}>
      {presets.map((p) => (
        <button
          key={p.label}
          onClick={() => handleCreate(p.label, p.overrides)}
          style={{
            fontSize: 9, padding: "3px 8px", background: "#2e1065", color: "#c4b5fd",
            border: "1px solid #581c87", borderRadius: 3, cursor: "pointer",
          }}
        >
          + {p.label}
        </button>
      ))}
    </div>
  );
}
