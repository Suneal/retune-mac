/**
 * PropsEditor — Type-aware prop editing controls
 *
 * Renders appropriate input controls based on each prop's type:
 * - string → text input
 * - number → number input with stepper
 * - boolean → toggle switch
 * - color → color picker
 * - enum → dropdown select
 * - node/function/object/array → readonly display
 */

import { useState, useCallback } from "react";
import { useProjectStore, useEditorStore } from "@/stores";
import * as ipc from "@/lib/ipc";
import { nanoid } from "nanoid";
import type { PropDefinition, PropType } from "@/types";

interface PropsEditorProps {
  componentId: string;
}

export function PropsEditor({ componentId }: PropsEditorProps) {
  const componentGraph = useProjectStore((s) => s.componentGraph);
  const pushEdit = useEditorStore((s) => s.pushEdit);

  // Find the component in the graph
  const component = Object.values(componentGraph)
    .flatMap(function collectNodes(node): typeof node[] {
      return [node, ...node.children.flatMap(collectNodes)];
    })
    .find((n) => n.id === componentId);

  const props = component?.props ?? [];

  const handlePropChange = useCallback(
    async (prop: PropDefinition, newValue: unknown) => {
      pushEdit({
        type: "prop",
        id: nanoid(),
        timestamp: Date.now(),
        targetComponentId: componentId,
        propName: prop.name,
        oldValue: prop.value,
        newValue,
      });

      try {
        await ipc.applyEdit({
          operation: {
            type: "prop",
            id: nanoid(),
            timestamp: Date.now(),
            targetComponentId: componentId,
            propName: prop.name,
            oldValue: prop.value,
            newValue,
          },
        });
      } catch (err) {
        console.error("Failed to apply prop edit:", err);
      }
    },
    [componentId, pushEdit]
  );

  if (props.length === 0) {
    return (
      <div className="p-3">
        <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-2">
          Props
        </h3>
        <div className="text-xs text-zinc-600">
          {component
            ? "No editable props detected"
            : "Select a component to edit props"}
        </div>
      </div>
    );
  }

  return (
    <div className="p-3">
      <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-3">
        Props
      </h3>
      <div className="space-y-2">
        {props.map((prop) => (
          <PropField
            key={prop.name}
            prop={prop}
            onChange={(val) => handlePropChange(prop, val)}
          />
        ))}
      </div>
    </div>
  );
}

interface PropFieldProps {
  prop: PropDefinition;
  onChange: (value: unknown) => void;
}

function PropField({ prop, onChange }: PropFieldProps) {
  return (
    <div className="flex items-center gap-2">
      <label className="text-xs text-zinc-400 w-24 shrink-0 truncate" title={prop.name}>
        {prop.name}
        {prop.required && <span className="text-red-400 ml-0.5">*</span>}
      </label>
      <div className="flex-1 min-w-0">
        <PropInput propType={prop.type} value={prop.value} onChange={onChange} />
      </div>
    </div>
  );
}

interface PropInputProps {
  propType: PropType;
  value: unknown;
  onChange: (value: unknown) => void;
}

function PropInput({ propType, value, onChange }: PropInputProps) {
  switch (propType) {
    case "string":
      return <StringInput value={value as string} onChange={onChange} />;
    case "number":
      return <NumberInput value={value as number} onChange={onChange} />;
    case "boolean":
      return <BooleanInput value={value as boolean} onChange={onChange} />;
    case "color":
      return <ColorInput value={value as string} onChange={onChange} />;
    case "enum":
      return <StringInput value={value as string} onChange={onChange} />;
    default:
      return (
        <span className="text-[10px] text-zinc-600 font-mono truncate block">
          {typeof value === "object" ? JSON.stringify(value) : String(value ?? "—")}
        </span>
      );
  }
}

function StringInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const [local, setLocal] = useState(value ?? "");

  return (
    <input
      type="text"
      value={local}
      onChange={(e) => setLocal(e.target.value)}
      onBlur={() => onChange(local)}
      onKeyDown={(e) => e.key === "Enter" && onChange(local)}
      className="w-full bg-zinc-800 text-xs text-zinc-200 px-2 py-1 rounded border border-zinc-700 focus:border-indigo-500 focus:outline-none"
    />
  );
}

function NumberInput({
  value,
  onChange,
}: {
  value: number;
  onChange: (v: number) => void;
}) {
  const [local, setLocal] = useState(String(value ?? 0));

  const commit = () => {
    const num = parseFloat(local);
    if (!isNaN(num)) onChange(num);
  };

  return (
    <input
      type="number"
      value={local}
      onChange={(e) => setLocal(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
      className="w-full bg-zinc-800 text-xs text-zinc-200 px-2 py-1 rounded border border-zinc-700 focus:border-indigo-500 focus:outline-none"
    />
  );
}

function BooleanInput({
  value,
  onChange,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      onClick={() => onChange(!value)}
      className={`w-8 h-4 rounded-full relative transition-colors ${
        value ? "bg-indigo-600" : "bg-zinc-700"
      }`}
    >
      <span
        className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-transform ${
          value ? "left-4" : "left-0.5"
        }`}
      />
    </button>
  );
}

function ColorInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const [local, setLocal] = useState(value ?? "#000000");

  return (
    <div className="flex items-center gap-1.5">
      <input
        type="color"
        value={local}
        onChange={(e) => {
          setLocal(e.target.value);
          onChange(e.target.value);
        }}
        className="w-6 h-6 rounded border border-zinc-700 cursor-pointer bg-transparent"
      />
      <input
        type="text"
        value={local}
        onChange={(e) => setLocal(e.target.value)}
        onBlur={() => onChange(local)}
        className="flex-1 bg-zinc-800 text-xs text-zinc-200 px-2 py-1 rounded border border-zinc-700 focus:border-indigo-500 focus:outline-none font-mono"
      />
    </div>
  );
}
