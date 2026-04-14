/**
 * PropertyControls — reusable UI inputs for the property panel.
 *
 * ColorInput, NumericInput, SelectInput, TextInput, SectionHeader
 */

import { useState, useRef, useCallback } from "react";

// ── Shared Styles ──

const INPUT_BASE: React.CSSProperties = {
  background: "#18181b", color: "#e4e4e7", fontSize: 11,
  border: "1px solid #3f3f46", borderRadius: 3, padding: "3px 6px",
  fontFamily: "monospace", outline: "none", width: "100%",
};

const LABEL: React.CSSProperties = {
  fontSize: 10, color: "#71717a", width: 70, flexShrink: 0,
  overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
};

// ── Section Header (collapsible) ──

export function SectionHeader({ title, open, onToggle, badge }: {
  title: string; open: boolean; onToggle: () => void; badge?: string;
}) {
  return (
    <button
      onClick={onToggle}
      style={{
        display: "flex", alignItems: "center", width: "100%",
        padding: "7px 12px", background: "none", border: "none",
        borderBottom: "1px solid #27272a", cursor: "pointer", gap: 6,
      }}
    >
      <span style={{ fontSize: 9, color: "#52525b", transition: "transform 0.15s", transform: open ? "rotate(90deg)" : "none" }}>
        ▶
      </span>
      <span style={{ fontSize: 10, fontWeight: 600, color: "#a1a1aa", textTransform: "uppercase", letterSpacing: 0.8, flex: 1, textAlign: "left" }}>
        {title}
      </span>
      {badge && <span style={{ fontSize: 9, color: "#8b5cf6" }}>{badge}</span>}
    </button>
  );
}

// ── Property Row (label + input wrapper) ──

export function PropRow({ label, children, title }: {
  label: string; children: React.ReactNode; title?: string;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 3, padding: "0 12px" }}>
      <span style={LABEL} title={title ?? label}>{label}</span>
      <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
    </div>
  );
}

// ── Two-Column Row ──

export function PropRow2({ label, left, right }: {
  label: string; left: React.ReactNode; right: React.ReactNode;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4, marginBottom: 3, padding: "0 12px" }}>
      <span style={LABEL}>{label}</span>
      <div style={{ flex: 1, minWidth: 0 }}>{left}</div>
      <div style={{ flex: 1, minWidth: 0 }}>{right}</div>
    </div>
  );
}

// ── Color Input (swatch + text) ──

export function ColorInput({ value, onChange }: {
  value: string; onChange: (v: string) => void;
}) {
  const [local, setLocal] = useState(value);
  const pickerRef = useRef<HTMLInputElement>(null);

  const commit = useCallback(() => {
    if (local !== value) onChange(local);
  }, [local, value, onChange]);

  // Parse color for the swatch — handle rgb(), #hex, named
  const swatchColor = local || "transparent";

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
      <div
        onClick={() => pickerRef.current?.click()}
        style={{
          width: 20, height: 20, borderRadius: 3, flexShrink: 0,
          background: swatchColor, border: "1px solid #3f3f46", cursor: "pointer",
        }}
      />
      <input
        ref={pickerRef}
        type="color"
        value={toHexColor(local)}
        onChange={(e) => { setLocal(e.target.value); onChange(e.target.value); }}
        style={{ position: "absolute", opacity: 0, width: 0, height: 0, pointerEvents: "none" }}
      />
      <input
        value={local}
        onChange={(e) => setLocal(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
        style={{ ...INPUT_BASE, flex: 1 }}
      />
    </div>
  );
}

/** Try to convert any CSS color string to hex for the native picker. */
function toHexColor(color: string): string {
  if (color.startsWith("#") && (color.length === 4 || color.length === 7)) return color;
  // For rgb(r, g, b), parse manually
  const rgbMatch = color.match(/rgb\(\s*(\d+),\s*(\d+),\s*(\d+)/);
  if (rgbMatch) {
    const r = parseInt(rgbMatch[1]!, 10);
    const g = parseInt(rgbMatch[2]!, 10);
    const b = parseInt(rgbMatch[3]!, 10);
    return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
  }
  return "#000000";
}

// ── Numeric Input (with drag-to-adjust) ──

export function NumericInput({ value, onChange, unit, min, max, step }: {
  value: string; onChange: (v: string) => void;
  unit?: string; min?: number; max?: number; step?: number;
}) {
  const [local, setLocal] = useState(value);
  const dragRef = useRef<{ startY: number; startVal: number } | null>(null);

  const parseNum = (s: string): number => parseFloat(s) || 0;
  const currentUnit = unit ?? extractUnit(value);
  const stepVal = step ?? 1;

  const commit = useCallback(() => {
    if (local !== value) onChange(local);
  }, [local, value, onChange]);

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const numVal = parseNum(local);
    dragRef.current = { startY: e.clientY, startVal: numVal };

    const onMove = (ev: MouseEvent) => {
      if (!dragRef.current) return;
      const delta = (dragRef.current.startY - ev.clientY) * stepVal;
      let newVal = dragRef.current.startVal + delta;
      if (min !== undefined) newVal = Math.max(min, newVal);
      if (max !== undefined) newVal = Math.min(max, newVal);
      const rounded = Math.round(newVal * 100) / 100;
      const result = `${rounded}${currentUnit}`;
      setLocal(result);
      onChange(result);
    };

    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  return (
    <div style={{ display: "flex", alignItems: "center", position: "relative" }}>
      <input
        value={local}
        onChange={(e) => setLocal(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "ArrowUp") {
            e.preventDefault();
            const n = parseNum(local) + stepVal;
            const v = `${n}${currentUnit}`;
            setLocal(v); onChange(v);
          }
          if (e.key === "ArrowDown") {
            e.preventDefault();
            const n = parseNum(local) - stepVal;
            const v = `${Math.max(min ?? -Infinity, n)}${currentUnit}`;
            setLocal(v); onChange(v);
          }
        }}
        style={{ ...INPUT_BASE, paddingRight: currentUnit ? 24 : 6 }}
      />
      {currentUnit && (
        <span
          onMouseDown={handleMouseDown}
          style={{
            position: "absolute", right: 6, fontSize: 9, color: "#52525b",
            cursor: "ns-resize", userSelect: "none",
          }}
        >
          {currentUnit}
        </span>
      )}
    </div>
  );
}

function extractUnit(value: string): string {
  const match = value.match(/(px|%|em|rem|vh|vw|pt|ch|ex|vmin|vmax)$/);
  return match ? match[1]! : "px";
}

// ── Select Input (dropdown) ──

export function SelectInput({ value, options, onChange }: {
  value: string; options: string[]; onChange: (v: string) => void;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      style={{
        ...INPUT_BASE, cursor: "pointer", appearance: "none",
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='8'%3E%3Cpath d='M0 2l4 4 4-4' fill='%2371717a'/%3E%3C/svg%3E")`,
        backgroundRepeat: "no-repeat", backgroundPosition: "right 6px center",
        paddingRight: 20,
      }}
    >
      {options.map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  );
}

// ── Text Input ──

export function TextInput({ value, onChange, placeholder, mono }: {
  value: string; onChange: (v: string) => void; placeholder?: string; mono?: boolean;
}) {
  const [local, setLocal] = useState(value);
  const commit = () => { if (local !== value) onChange(local); };

  return (
    <input
      value={local}
      onChange={(e) => setLocal(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
      placeholder={placeholder}
      style={{ ...INPUT_BASE, fontFamily: mono ? "monospace" : "inherit" }}
    />
  );
}

// ── Multi-line Text Input ──

export function TextAreaInput({ value, onChange, placeholder, rows }: {
  value: string; onChange: (v: string) => void; placeholder?: string; rows?: number;
}) {
  const [local, setLocal] = useState(value);
  const commit = () => { if (local !== value) onChange(local); };

  return (
    <textarea
      value={local}
      onChange={(e) => setLocal(e.target.value)}
      onBlur={commit}
      placeholder={placeholder}
      rows={rows ?? 2}
      style={{
        ...INPUT_BASE, resize: "vertical", minHeight: 32,
      }}
    />
  );
}

// ── Four-Value Input (padding/margin shorthand) ──

export function BoxInput({ top, right, bottom, left, onChange }: {
  top: string; right: string; bottom: string; left: string;
  onChange: (side: "top" | "right" | "bottom" | "left", val: string) => void;
}) {
  const sideInput = (side: "top" | "right" | "bottom" | "left", val: string) => (
    <NumericInput
      value={val}
      onChange={(v) => onChange(side, v)}
      min={0}
    />
  );

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 3, padding: "0 12px" }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: 8, color: "#52525b", marginBottom: 2 }}>T</div>
        {sideInput("top", top)}
      </div>
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: 8, color: "#52525b", marginBottom: 2 }}>R</div>
        {sideInput("right", right)}
      </div>
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: 8, color: "#52525b", marginBottom: 2 }}>B</div>
        {sideInput("bottom", bottom)}
      </div>
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: 8, color: "#52525b", marginBottom: 2 }}>L</div>
        {sideInput("left", left)}
      </div>
    </div>
  );
}
