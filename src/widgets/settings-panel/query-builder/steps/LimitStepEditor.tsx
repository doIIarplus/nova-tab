interface LimitStepEditorProps {
  count: number;
  offset: number;
  onChange: (count: number, offset: number) => void;
}

export function LimitStepEditor({ count, offset, onChange }: LimitStepEditorProps) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex items-center gap-1.5">
        <label className="text-[10px] text-surface-500 whitespace-nowrap">Show</label>
        <input
          type="number"
          min={1}
          max={10000}
          value={count}
          onChange={(e) => onChange(Math.max(1, Number(e.target.value) || 1), offset)}
          className="w-[60px] bg-surface-850 border border-surface-700/50 rounded-lg px-2 py-1.5 text-xs text-surface-200 outline-none"
        />
        <span className="text-[10px] text-surface-500">rows</span>
      </div>

      <div className="flex items-center gap-1.5">
        <label className="text-[10px] text-surface-500 whitespace-nowrap">skip</label>
        <input
          type="number"
          min={0}
          max={10000}
          value={offset}
          onChange={(e) => onChange(count, Math.max(0, Number(e.target.value) || 0))}
          className="w-[60px] bg-surface-850 border border-surface-700/50 rounded-lg px-2 py-1.5 text-xs text-surface-200 outline-none"
        />
      </div>
    </div>
  );
}
