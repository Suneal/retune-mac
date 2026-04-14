/**
 * PropertyPanel — Figma-style property panel for editing any UI element.
 *
 * Works in two modes:
 * - Live mode: sends changes to the iframe via postMessage (page elements)
 * - Variant mode: stores overrides in the editor store (variant cards)
 *
 * Sections: Layout, Size, Spacing, Typography, Fill, Border, Effects, Attributes, Text
 */

import { useState } from "react";
import {
  SectionHeader, PropRow, PropRow2, ColorInput, NumericInput,
  SelectInput, TextInput, TextAreaInput, BoxInput,
} from "./PropertyControls";

// ── Types ──

export interface PropertyTarget {
  /** Current CSS styles (computed or from overrides) */
  styles: Record<string, string>;
  /** HTML attributes */
  attributes: Record<string, string>;
  /** Text content */
  textContent: string;
  /** Element tag */
  tag: string;
  /** Has children? */
  childCount: number;
}

export interface PropertyCallbacks {
  onStyleChange: (property: string, value: string) => void;
  onAttributeChange: (name: string, value: string) => void;
  onAttributeRemove: (name: string) => void;
  onTextChange: (text: string) => void;
}

// ── Main Panel ──

export function PropertyPanel({ target, callbacks }: {
  target: PropertyTarget; callbacks: PropertyCallbacks;
}) {
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    layout: true, size: true, spacing: false, typography: true,
    fill: true, border: false, effects: false, attributes: false, text: true,
  });

  const toggle = (key: string) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));

  const s = target.styles;
  const onStyle = callbacks.onStyleChange;

  return (
    <div style={{ fontSize: 11 }}>
      {/* ── Layout ── */}
      <SectionHeader title="Layout" open={!!openSections.layout} onToggle={() => toggle("layout")} />
      {openSections.layout && (
        <div style={{ padding: "6px 0" }}>
          <PropRow label="Display">
            <SelectInput value={s.display || "block"} options={[
              "block", "flex", "inline-flex", "grid", "inline", "inline-block", "none",
            ]} onChange={(v) => onStyle("display", v)} />
          </PropRow>
          {(s.display === "flex" || s.display === "inline-flex") && (
            <>
              <PropRow label="Direction">
                <SelectInput value={s.flexDirection || "row"} options={[
                  "row", "column", "row-reverse", "column-reverse",
                ]} onChange={(v) => onStyle("flexDirection", v)} />
              </PropRow>
              <PropRow label="Align">
                <SelectInput value={s.alignItems || "stretch"} options={[
                  "stretch", "flex-start", "center", "flex-end", "baseline",
                ]} onChange={(v) => onStyle("alignItems", v)} />
              </PropRow>
              <PropRow label="Justify">
                <SelectInput value={s.justifyContent || "flex-start"} options={[
                  "flex-start", "center", "flex-end", "space-between", "space-around", "space-evenly",
                ]} onChange={(v) => onStyle("justifyContent", v)} />
              </PropRow>
              <PropRow label="Gap">
                <NumericInput value={s.gap || "0px"} onChange={(v) => onStyle("gap", v)} min={0} />
              </PropRow>
            </>
          )}
          <PropRow label="Position">
            <SelectInput value={s.position || "static"} options={[
              "static", "relative", "absolute", "fixed", "sticky",
            ]} onChange={(v) => onStyle("position", v)} />
          </PropRow>
          <PropRow label="Overflow">
            <SelectInput value={s.overflow || "visible"} options={[
              "visible", "hidden", "scroll", "auto",
            ]} onChange={(v) => onStyle("overflow", v)} />
          </PropRow>
        </div>
      )}

      {/* ── Size ── */}
      <SectionHeader title="Size" open={!!openSections.size} onToggle={() => toggle("size")} />
      {openSections.size && (
        <div style={{ padding: "6px 0" }}>
          <PropRow2
            label="W / H"
            left={<NumericInput value={s.width || "auto"} onChange={(v) => onStyle("width", v)} />}
            right={<NumericInput value={s.height || "auto"} onChange={(v) => onStyle("height", v)} />}
          />
        </div>
      )}

      {/* ── Spacing ── */}
      <SectionHeader title="Spacing" open={!!openSections.spacing} onToggle={() => toggle("spacing")} />
      {openSections.spacing && (
        <div style={{ padding: "6px 0" }}>
          <div style={{ padding: "0 12px", marginBottom: 6 }}>
            <span style={{ fontSize: 9, color: "#52525b" }}>Padding</span>
          </div>
          <SpacingBox
            property="padding"
            top={s.paddingTop ?? parseSide(s.padding, "top")}
            right={s.paddingRight ?? parseSide(s.padding, "right")}
            bottom={s.paddingBottom ?? parseSide(s.padding, "bottom")}
            left={s.paddingLeft ?? parseSide(s.padding, "left")}
            onChange={onStyle}
          />
          <div style={{ padding: "0 12px", margin: "6px 0" }}>
            <span style={{ fontSize: 9, color: "#52525b" }}>Margin</span>
          </div>
          <SpacingBox
            property="margin"
            top={s.marginTop ?? parseSide(s.margin, "top")}
            right={s.marginRight ?? parseSide(s.margin, "right")}
            bottom={s.marginBottom ?? parseSide(s.margin, "bottom")}
            left={s.marginLeft ?? parseSide(s.margin, "left")}
            onChange={onStyle}
          />
        </div>
      )}

      {/* ── Typography ── */}
      <SectionHeader title="Typography" open={!!openSections.typography} onToggle={() => toggle("typography")} />
      {openSections.typography && (
        <div style={{ padding: "6px 0" }}>
          <PropRow label="Font">
            <TextInput value={s.fontFamily || ""} onChange={(v) => onStyle("fontFamily", v)} />
          </PropRow>
          <PropRow2
            label="Size / Wt"
            left={<NumericInput value={s.fontSize || "16px"} onChange={(v) => onStyle("fontSize", v)} min={0} />}
            right={
              <SelectInput value={s.fontWeight || "400"} options={[
                "100", "200", "300", "400", "500", "600", "700", "800", "900",
              ]} onChange={(v) => onStyle("fontWeight", v)} />
            }
          />
          <PropRow label="Line H.">
            <NumericInput value={s.lineHeight || "normal"} onChange={(v) => onStyle("lineHeight", v)} />
          </PropRow>
          <PropRow label="Spacing">
            <NumericInput value={s.letterSpacing || "0px"} onChange={(v) => onStyle("letterSpacing", v)} />
          </PropRow>
          <PropRow label="Align">
            <SelectInput value={s.textAlign || "left"} options={[
              "left", "center", "right", "justify",
            ]} onChange={(v) => onStyle("textAlign", v)} />
          </PropRow>
          <PropRow label="Color">
            <ColorInput value={s.color || "#000000"} onChange={(v) => onStyle("color", v)} />
          </PropRow>
        </div>
      )}

      {/* ── Fill ── */}
      <SectionHeader title="Fill" open={!!openSections.fill} onToggle={() => toggle("fill")} />
      {openSections.fill && (
        <div style={{ padding: "6px 0" }}>
          <PropRow label="Background">
            <ColorInput value={s.backgroundColor || "transparent"} onChange={(v) => onStyle("backgroundColor", v)} />
          </PropRow>
          <PropRow label="Opacity">
            <NumericInput value={s.opacity || "1"} onChange={(v) => onStyle("opacity", v)} min={0} max={1} step={0.05} unit="" />
          </PropRow>
        </div>
      )}

      {/* ── Border ── */}
      <SectionHeader title="Border" open={!!openSections.border} onToggle={() => toggle("border")} />
      {openSections.border && (
        <div style={{ padding: "6px 0" }}>
          <PropRow label="Width">
            <NumericInput value={extractBorderPart(s.border, "width")} onChange={(v) => onStyle("borderWidth", v)} min={0} />
          </PropRow>
          <PropRow label="Style">
            <SelectInput value={extractBorderPart(s.border, "style")} options={[
              "none", "solid", "dashed", "dotted", "double",
            ]} onChange={(v) => onStyle("borderStyle", v)} />
          </PropRow>
          <PropRow label="Color">
            <ColorInput value={extractBorderPart(s.border, "color")} onChange={(v) => onStyle("borderColor", v)} />
          </PropRow>
          <PropRow label="Radius">
            <NumericInput value={s.borderRadius || "0px"} onChange={(v) => onStyle("borderRadius", v)} min={0} />
          </PropRow>
        </div>
      )}

      {/* ── Effects ── */}
      <SectionHeader title="Effects" open={!!openSections.effects} onToggle={() => toggle("effects")} />
      {openSections.effects && (
        <div style={{ padding: "6px 0" }}>
          <PropRow label="Shadow">
            <TextInput value={s.boxShadow || "none"} onChange={(v) => onStyle("boxShadow", v)} mono />
          </PropRow>
        </div>
      )}

      {/* ── Attributes ── */}
      <SectionHeader
        title="Attributes"
        open={!!openSections.attributes}
        onToggle={() => toggle("attributes")}
        badge={`${Object.keys(target.attributes).length}`}
      />
      {openSections.attributes && (
        <AttributesSection attributes={target.attributes} callbacks={callbacks} />
      )}

      {/* ── Text Content ── */}
      {target.childCount === 0 && (
        <>
          <SectionHeader title="Text" open={!!openSections.text} onToggle={() => toggle("text")} />
          {openSections.text && (
            <div style={{ padding: "6px 12px" }}>
              <TextAreaInput
                value={target.textContent}
                onChange={callbacks.onTextChange}
                placeholder="Text content..."
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ── Spacing Box (4-value input for padding/margin) ──

function SpacingBox({ property, top, right, bottom, left, onChange }: {
  property: string;
  top: string; right: string; bottom: string; left: string;
  onChange: (prop: string, val: string) => void;
}) {
  const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

  return (
    <BoxInput
      top={top} right={right} bottom={bottom} left={left}
      onChange={(side, val) => onChange(`${property}${capitalize(side)}`, val)}
    />
  );
}

// ── Attributes Section ──

function AttributesSection({ attributes, callbacks }: {
  attributes: Record<string, string>; callbacks: PropertyCallbacks;
}) {
  const [newName, setNewName] = useState("");
  const [newVal, setNewVal] = useState("");

  // Filter out retune internal attributes
  const entries = Object.entries(attributes).filter(([k]) => !k.startsWith("data-retune"));

  return (
    <div style={{ padding: "6px 0" }}>
      {entries.map(([name, val]) => (
        <div key={name} style={{ display: "flex", alignItems: "center", gap: 4, marginBottom: 3, padding: "0 12px" }}>
          <span style={{
            fontSize: 10, color: "#a78bfa", fontFamily: "monospace",
            width: 60, flexShrink: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
          }} title={name}>
            {name}
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <TextInput value={val} onChange={(v) => callbacks.onAttributeChange(name, v)} mono />
          </div>
          <button
            onClick={() => callbacks.onAttributeRemove(name)}
            style={{
              background: "none", border: "none", color: "#52525b", cursor: "pointer",
              fontSize: 12, padding: "0 2px", lineHeight: 1, flexShrink: 0,
            }}
            title="Remove attribute"
          >
            x
          </button>
        </div>
      ))}
      {/* Add new attribute */}
      <div style={{ display: "flex", gap: 3, padding: "4px 12px" }}>
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="attr"
          style={{
            flex: 1, background: "#18181b", color: "#e4e4e7", fontSize: 10,
            border: "1px solid #3f3f46", borderRadius: 3, padding: "2px 4px",
            fontFamily: "monospace", outline: "none",
          }}
        />
        <input
          value={newVal}
          onChange={(e) => setNewVal(e.target.value)}
          placeholder="value"
          style={{
            flex: 1, background: "#18181b", color: "#e4e4e7", fontSize: 10,
            border: "1px solid #3f3f46", borderRadius: 3, padding: "2px 4px",
            fontFamily: "monospace", outline: "none",
          }}
        />
        <button
          onClick={() => {
            if (newName) {
              callbacks.onAttributeChange(newName, newVal);
              setNewName(""); setNewVal("");
            }
          }}
          style={{
            fontSize: 10, padding: "2px 6px", background: "#2e1065", color: "#c4b5fd",
            border: "1px solid #581c87", borderRadius: 3, cursor: "pointer", flexShrink: 0,
          }}
        >
          +
        </button>
      </div>
    </div>
  );
}

// ── Helpers ──

function parseSide(shorthand: string | undefined, side: "top" | "right" | "bottom" | "left"): string {
  if (!shorthand) return "0px";
  const parts = shorthand.trim().split(/\s+/);
  const idx = { top: 0, right: 1, bottom: 2, left: 3 };
  if (parts.length === 1) return parts[0]!;
  if (parts.length === 2) return side === "top" || side === "bottom" ? parts[0]! : parts[1]!;
  if (parts.length === 3) {
    if (side === "top") return parts[0]!;
    if (side === "bottom") return parts[2]!;
    return parts[1]!;
  }
  return parts[idx[side]] ?? "0px";
}

function extractBorderPart(border: string | undefined, part: "width" | "style" | "color"): string {
  if (!border || border === "none") {
    return part === "width" ? "0px" : part === "style" ? "none" : "#000000";
  }
  const parts = border.split(/\s+/);
  if (part === "width") return parts.find((p) => /^\d/.test(p)) ?? "1px";
  if (part === "style") return parts.find((p) => ["solid", "dashed", "dotted", "double", "none"].includes(p)) ?? "solid";
  // Color is usually the last part
  return parts.find((p) => p.startsWith("#") || p.startsWith("rgb")) ?? parts[parts.length - 1] ?? "#000000";
}
