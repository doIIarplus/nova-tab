import { useEffect, useState } from "react";
import { QB_SELECT } from "../shared/FieldPicker.js";

interface LimitStepEditorProps {
  count: number;
  offset: number;
  onChange: (count: number, offset: number) => void;
}

/** Number box that commits on blur/Enter. Committing on every keystroke
 *  snapped an emptied box to 1, so retyping "25" produced "125". */
function CommitNumber({
  value,
  min,
  max,
  label,
  onCommit,
}: {
  value: number;
  min: number;
  max: number;
  label: string;
  onCommit: (n: number) => void;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const n = Math.round(Number(text));
    if (text.trim() !== "" && Number.isFinite(n)) {
      const clamped = Math.min(max, Math.max(min, n));
      onCommit(clamped);
      setText(String(clamped));
    } else {
      setText(String(value));
    }
  };
  return (
    <input
      type="number"
      min={min}
      max={max}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") commit(); }}
      aria-label={label}
      className={`w-[84px] tabular-nums ${QB_SELECT}`}
    />
  );
}

export function LimitStepEditor({ count, offset, onChange }: LimitStepEditorProps) {
  return (
    <div className="flex items-center gap-3 flex-wrap">
      <div className="flex items-center gap-1.5">
        <span className="text-xs text-surface-400 whitespace-nowrap">Show</span>
        <CommitNumber value={count} min={1} max={10000} label="Rows to show" onCommit={(c) => onChange(c, offset)} />
        <span className="text-xs text-surface-400">rows</span>
      </div>

      <div className="flex items-center gap-1.5">
        <span className="text-xs text-surface-400 whitespace-nowrap">skipping the first</span>
        <CommitNumber value={offset} min={0} max={10000} label="Rows to skip" onCommit={(o) => onChange(count, o)} />
      </div>
    </div>
  );
}
