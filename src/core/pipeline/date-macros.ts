const MACRO_PATTERN = /^\{\{(.+)\}\}$/;
const OFFSET_PATTERN = /^now([+-]\d+)([dhm])$/;

export function isDateMacro(value: string): boolean {
  return MACRO_PATTERN.test(value);
}

export function resolveDateMacro(value: string): string | number | boolean | null {
  const match = value.match(MACRO_PATTERN);
  if (!match) return value;

  const macro = match[1]!.trim();
  const now = new Date();

  switch (macro) {
    case "now":
      return now.toISOString();
    case "today":
    case "today_start": {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      return d.toISOString();
    }
    case "today_end": {
      const d = new Date(now);
      d.setHours(23, 59, 59, 999);
      return d.toISOString();
    }
    case "yesterday": {
      const d = new Date(now);
      d.setDate(d.getDate() - 1);
      d.setHours(0, 0, 0, 0);
      return d.toISOString();
    }
    case "tomorrow": {
      const d = new Date(now);
      d.setDate(d.getDate() + 1);
      d.setHours(0, 0, 0, 0);
      return d.toISOString();
    }
    case "week_start": {
      const d = new Date(now);
      d.setDate(d.getDate() - d.getDay());
      d.setHours(0, 0, 0, 0);
      return d.toISOString();
    }
    case "week_end": {
      const d = new Date(now);
      d.setDate(d.getDate() + (6 - d.getDay()));
      d.setHours(23, 59, 59, 999);
      return d.toISOString();
    }
    case "month_start": {
      const d = new Date(now.getFullYear(), now.getMonth(), 1);
      return d.toISOString();
    }
    case "month_end": {
      const d = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
      return d.toISOString();
    }
    default: {
      const offsetMatch = macro.match(OFFSET_PATTERN);
      if (offsetMatch) {
        const amount = parseInt(offsetMatch[1]!, 10);
        const unit = offsetMatch[2];
        const d = new Date(now);
        switch (unit) {
          case "d":
            d.setDate(d.getDate() + amount);
            break;
          case "h":
            d.setHours(d.getHours() + amount);
            break;
          case "m":
            d.setMinutes(d.getMinutes() + amount);
            break;
        }
        return d.toISOString();
      }
      return value;
    }
  }
}

/** Curated list of date macros exposed in connector config pickers.
 *  Single source of truth for the UI dropdown. */
export interface DateMacroOption {
  value: string;
  label: string;
  group: "relative" | "boundary" | "offset";
}

export const KNOWN_MACROS: DateMacroOption[] = [
  { value: "{{now}}", label: "Now", group: "relative" },
  { value: "{{today}}", label: "Today", group: "relative" },
  { value: "{{yesterday}}", label: "Yesterday", group: "relative" },
  { value: "{{tomorrow}}", label: "Tomorrow", group: "relative" },
  { value: "{{today_end}}", label: "End of today", group: "boundary" },
  { value: "{{week_start}}", label: "Start of this week", group: "boundary" },
  { value: "{{week_end}}", label: "End of this week", group: "boundary" },
  { value: "{{month_start}}", label: "Start of this month", group: "boundary" },
  { value: "{{month_end}}", label: "End of this month", group: "boundary" },
  { value: "{{now-7d}}", label: "7 days ago", group: "offset" },
  { value: "{{now-14d}}", label: "14 days ago", group: "offset" },
  { value: "{{now-30d}}", label: "30 days ago", group: "offset" },
  { value: "{{now-90d}}", label: "90 days ago", group: "offset" },
  { value: "{{now+7d}}", label: "In 7 days", group: "offset" },
  { value: "{{now+30d}}", label: "In 30 days", group: "offset" },
];
