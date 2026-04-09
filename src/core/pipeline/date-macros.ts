const MACRO_PATTERN = /^\{\{(.+)\}\}$/;
const OFFSET_PATTERN = /^now([+-]\d+)([dhm])$/;

export function resolveDateMacro(value: string): string | number | boolean | null {
  const match = value.match(MACRO_PATTERN);
  if (!match) return value;

  const macro = match[1]!.trim();
  const now = new Date();

  switch (macro) {
    case "now":
      return now.toISOString();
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
    case "week_start": {
      const d = new Date(now);
      d.setDate(d.getDate() - d.getDay());
      d.setHours(0, 0, 0, 0);
      return d.toISOString();
    }
    case "month_start": {
      const d = new Date(now.getFullYear(), now.getMonth(), 1);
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
