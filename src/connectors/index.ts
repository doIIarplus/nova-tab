import { connectorRegistry } from "@/core/registry/connector-registry.js";
import { customApiConnector } from "./custom-api/custom-api-connector.js";
import { gmailConnector } from "./gmail/gmail-connector.js";
import { calendarConnector } from "./google-calendar/calendar-connector.js";
import { tasksConnector } from "./google-tasks/tasks-connector.js";
import { claudeConnector } from "./claude/claude-connector.js";
import { notionConnector } from "./notion/notion-connector.js";
import { simplefinConnector } from "./simplefin/simplefin-connector.js";
import { plaidConnector } from "./plaid/plaid-connector.js";
import { plaidCostConnector } from "./plaid/plaid-cost-connector.js";

export function registerAllConnectors(): void {
  connectorRegistry.register(customApiConnector);
  connectorRegistry.register(gmailConnector);
  connectorRegistry.register(calendarConnector);
  connectorRegistry.register(tasksConnector);
  connectorRegistry.register(claudeConnector);
  connectorRegistry.register(notionConnector);
  connectorRegistry.register(simplefinConnector);
  connectorRegistry.register(plaidConnector);
  connectorRegistry.register(plaidCostConnector);
}
