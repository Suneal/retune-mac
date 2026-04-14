/**
 * StyleEditor — Visual style editing controls
 *
 * Displays detected styles (Tailwind classes, CSS modules, inline)
 * and provides controls for common visual properties:
 * - Spacing (padding, margin)
 * - Typography (size, weight, color)
 * - Layout (display, flex direction, gap)
 * - Borders & Shadows
 * - Colors (background, text)
 */

import { useState, useCallback } from "react";
import { useProjectStore, useEditorStore } from "@/stores";
import * as ipc from "@/lib/ipc";
import { nanoid } from "nanoid";
import type { StyleDefinition } from "@/types";

interface StyleEditorProps {
  componentId: string;
}

export function StyleEditor({ componentId }: StyleEditorProps) {
  const componentGraph = useProjectStore((s) => s.componentGraph);
  const pushEdit = useEditorStore((s) => s.pushEdit);

  // Find the component in the graph
  const component = Object.values(componentGraph)
    .flatMap(function collectNodes(node): typeof node[] {
      return [node, ...node.children.flatMap(collectNodes)];
    })
    .find((n) => n.id === componentId);

  const styles = component?.styles ?? [];

  const handleStyleChange = useCallback(
    async (style: StyleDefinition, newValue: string) => {
      pushEdit({
        type: "style",
        id: nanoid(),
        timestamp: Date.now(),
        targetComponentId: componentId,
        property: style.property,
        oldValue: style.value,
        newValue,
      });

      try {
        await ipc.applyEdit({
          operation: {
            type: "style",
            id: nanoid(),
            timestamp: Date.now(),
            targetComponentId: componentId,
            property: style.property,
            oldValue: style.value,
            newValue,
          },
        });
      } catch (err) {
        console.error("Failed to apply style edit:", err);
      }
    },
    [componentId, pushEdit]
  );

  if (styles.length === 0) {
    return (
      <div className="p-3">
        <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-2">
          Styles
        </h3>
        <div className="text-xs text-zinc-600">
          {component
            ? "No styles detected"
            : "Select a component to edit styles"}
        </div>
      </div>
    );
  }

  // Separate Tailwind classes from other styles
  const tailwindStyles = styles.filter((s) => s.source === "tailwind");
  const otherStyles = styles.filter((s) => s.source !== "tailwind");

  return (
    <div className="p-3">
      <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-3">
        Styles
      </h3>

      {/* Tailwind classes */}
      {tailwindStyles.length > 0 && (
        <div className="mb-4">
          <div className="text-[10px] text-zinc-500 uppercase tracking-wider mb-1.5">
            Tailwind
          </div>
          {tailwindStyles.map((style, i) => (
            <TailwindClassEditor
              key={`${style.property}-${i}`}
              style={style}
              onChange={(newVal) => handleStyleChange(style, newVal)}
            />
          ))}
        </div>
      )}

      {/* Other style sources */}
      {otherStyles.length > 0 && (
        <div>
          <div className="text-[10px] text-zinc-500 uppercase tracking-wider mb-1.5">
            {otherStyles[0]?.source ?? "CSS"}
          </div>
          {otherStyles.map((style, i) => (
            <StyleRow
              key={`${style.property}-${i}`}
              style={style}
              onChange={(newVal) => handleStyleChange(style, newVal)}
            />
          ))}
        </div>
      )}

      {/* Quick add section */}
      <QuickStyleAdd componentId={componentId} />
    </div>
  );
}

interface TailwindClassEditorProps {
  style: StyleDefinition;
  onChange: (value: string) => void;
}

function TailwindClassEditor({ style, onChange }: TailwindClassEditorProps) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(style.value);

  const commit = () => {
    setEditing(false);
    if (value !== style.value) {
      onChange(value);
    }
  };

  if (!editing) {
    return (
      <div
        onClick={() => setEditing(true)}
        className="flex flex-wrap gap-1 p-2 bg-zinc-800 rounded border border-zinc-700 cursor-text mb-2"
      >
        {style.value.split(/\s+/).map((cls, i) => (
          <span
            key={i}
            className="text-[10px] px-1.5 py-0.5 bg-zinc-700 text-zinc-300 rounded font-mono"
          >
            {cls}
          </span>
        ))}
      </div>
    );
  }

  return (
    <textarea
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          commit();
        }
      }}
      autoFocus
      rows={3}
      className="w-full bg-zinc-800 text-[10px] text-zinc-200 px-2 py-1.5 rounded border border-indigo-500 focus:outline-none font-mono resize-none mb-2"
    />
  );
}

interface StyleRowProps {
  style: StyleDefinition;
  onChange: (value: string) => void;
}

function StyleRow({ style, onChange }: StyleRowProps) {
  const [value, setValue] = useState(style.value);

  const commit = () => {
    if (value !== style.value) {
      onChange(value);
    }
  };

  return (
    <div className="flex items-center gap-2 mb-1.5">
      <span className="text-xs text-zinc-500 w-20 shrink-0 truncate font-mono">
        {style.property}
      </span>
      <input
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
        className="flex-1 bg-zinc-800 text-xs text-zinc-200 px-2 py-1 rounded border border-zinc-700 focus:border-indigo-500 focus:outline-none font-mono"
      />
    </div>
  );
}

function QuickStyleAdd({}: { componentId: string }) {
  const [isOpen, setIsOpen] = useState(false);

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="mt-3 w-full text-xs text-zinc-500 hover:text-zinc-300 py-1.5 border border-dashed border-zinc-700 rounded hover:border-zinc-500 transition-colors"
      >
        + Add style
      </button>
    );
  }

  const presets = [
    { label: "Padding", classes: "p-4" },
    { label: "Margin", classes: "m-4" },
    { label: "Flex Row", classes: "flex flex-row gap-4" },
    { label: "Flex Col", classes: "flex flex-col gap-4" },
    { label: "Grid", classes: "grid grid-cols-2 gap-4" },
    { label: "Center", classes: "flex items-center justify-center" },
    { label: "Hidden", classes: "hidden" },
    { label: "Rounded", classes: "rounded-lg" },
    { label: "Shadow", classes: "shadow-md" },
    { label: "Border", classes: "border border-zinc-200" },
  ];

  return (
    <div className="mt-3 p-2 bg-zinc-800 rounded border border-zinc-700">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[10px] text-zinc-400 uppercase">Quick Add</span>
        <button
          onClick={() => setIsOpen(false)}
          className="text-xs text-zinc-500 hover:text-zinc-300"
        >
          ×
        </button>
      </div>
      <div className="flex flex-wrap gap-1">
        {presets.map((preset) => (
          <button
            key={preset.label}
            className="text-[10px] px-2 py-1 bg-zinc-700 text-zinc-300 rounded hover:bg-zinc-600 transition-colors"
            title={preset.classes}
          >
            {preset.label}
          </button>
        ))}
      </div>
    </div>
  );
}
