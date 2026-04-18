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
import { alphaVantageConnector } from "./alpha-vantage/alpha-vantage-connector.js";
import { seatsAeroConnector } from "./seats-aero/seats-aero-connector.js";
import { frankfurterConnector } from "./frankfurter/frankfurter-connector.js";
import { openMeteoConnector } from "./open-meteo/open-meteo-connector.js";
import { airnowConnector } from "./airnow/airnow-connector.js";
import { ouraConnector } from "./oura/oura-connector.js";
import { appleHealthDriveConnector } from "./apple-health-drive/apple-health-drive-connector.js";
import { hevyConnector } from "./hevy/hevy-connector.js";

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
  connectorRegistry.register(alphaVantageConnector);
  connectorRegistry.register(seatsAeroConnector);
  connectorRegistry.register(frankfurterConnector);
  connectorRegistry.register(openMeteoConnector);
  connectorRegistry.register(airnowConnector);
  connectorRegistry.register(ouraConnector);
  connectorRegistry.register(appleHealthDriveConnector);
  connectorRegistry.register(hevyConnector);
}
