import { isDateMacro, resolveDateMacro } from "@/core/pipeline/date-macros.js";
import type { ConnectorConfigField } from "@/core/types/connector.js";

/** Resolve date-macro strings in an options object against the connector's
 *  configSchema. Macro values (e.g. `{{today}}`, `{{now-7d}}`) are replaced
 *  with ISO datetime strings. Non-macro values pass through unchanged.
 *
 *  Called right before `connector.fetch()` in both the workbench live-fetch
 *  path and the service worker scheduled fetch, so stored macros work the
 *  same way in both contexts. */
export function resolveConfigMacros(
  options: Record<string, unknown>,
  schema: ConnectorConfigField[],
): Record<string, unknown> {
  const resolved: Record<string, unknown> = { ...options };
  for (const field of schema) {
    if (field.type !== "date") continue;
    const value = resolved[field.key];
    if (typeof value !== "string" || !isDateMacro(value)) continue;
    const out = resolveDateMacro(value);
    resolved[field.key] = out;
  }
  return resolved;
}
