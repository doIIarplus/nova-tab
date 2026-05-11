import { BaseConnector } from "@/connectors/base-connector.js";
import type {
  ConnectorManifest,
  FetchResult,
  StoredCredential,
  NormalizedDataSet,
} from "@/core/types/connector.js";

export class CalendarConnector extends BaseConnector {
  readonly manifest: ConnectorManifest = {
    typeId: "google-calendar",
    displayName: "Google Calendar",
    description: "Upcoming events from your calendars",
    icon: "calendar",
    auth: {
      kind: "oauth2",
      provider: "google",
      scopes: ["https://www.googleapis.com/auth/calendar"],
    },
    configSchema: [
      { key: "calendarId", label: "Calendar ID", type: "text", default: "primary" },
      { key: "daysAhead", label: "Days Ahead", type: "number", default: 7 },
      { key: "daysBack", label: "Days Back", type: "number", default: 0 },
      { key: "maxResults", label: "Max Results", type: "number", default: 50 },
    ],
    provides: ["event"],
    outputSchema: {
      id: { type: "string", label: "Event ID" },
      title: { type: "string", label: "Title" },
      description: { type: "string", label: "Description" },
      location: { type: "string", label: "Location" },
      startTime: { type: "datetime", label: "Start Time" },
      endTime: { type: "datetime", label: "End Time" },
      isAllDay: { type: "boolean", label: "All Day" },
      status: { type: "string", label: "Status" },
      organizer: { type: "string", label: "Organizer" },
      meetLink: { type: "url", label: "Meet Link" },
    },
    defaultRefreshIntervalMs: 600_000,
    minRefreshIntervalMs: 60_000,
  };

  async fetch(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<FetchResult> {
    const calendarId = (options.calendarId as string) ?? "primary";
    const daysAhead = (options.daysAhead as number) ?? 7;
    const daysBack = (options.daysBack as number) ?? 0;
    const maxResults = (options.maxResults as number) ?? 50;

    const now = new Date();
    const past = new Date(now.getTime() - Math.max(0, daysBack) * 86400000);
    const future = new Date(now.getTime() + daysAhead * 86400000);

    try {
      const url =
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events` +
        `?timeMin=${past.toISOString()}&timeMax=${future.toISOString()}` +
        `&singleEvents=true&orderBy=startTime&maxResults=${maxResults}`;

      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${credential.accessToken}` },
      });

      if (!res.ok) {
        return {
          success: false,
          data: this.emptyDataset(),
          error: {
            code: res.status === 401 ? "AUTH_EXPIRED" : "API_ERROR",
            message: `HTTP ${res.status}: ${res.statusText}`,
          },
          metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
        };
      }

      const data = (await res.json()) as { items?: any[] };
      const records = (data.items ?? []).map((event: any) => ({
        id: event.id ?? "",
        title: event.summary ?? "",
        description: event.description ?? "",
        location: event.location ?? "",
        startTime: event.start?.dateTime ?? event.start?.date ?? "",
        endTime: event.end?.dateTime ?? event.end?.date ?? "",
        isAllDay: !event.start?.dateTime,
        status: event.status ?? "",
        organizer: event.organizer?.displayName ?? event.organizer?.email ?? "",
        meetLink: event.hangoutLink ?? "",
      }));

      return {
        success: true,
        data: {
          schemaVersion: 1,
          connectorTypeId: "google-calendar",
          connectorInstanceId: "",
          fields: this.manifest.outputSchema,
          records,
        },
        metadata: {
          fetchedAt: Date.now(),
          recordCount: records.length,
          truncated: records.length >= maxResults,
        },
      };
    } catch (e) {
      return {
        success: false,
        data: this.emptyDataset(),
        error: {
          code: "NETWORK_ERROR",
          message: e instanceof Error ? e.message : "Network error",
        },
        metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
      };
    }
  }

  private emptyDataset(): NormalizedDataSet {
    return {
      schemaVersion: 1,
      connectorTypeId: "google-calendar",
      connectorInstanceId: "",
      fields: this.manifest.outputSchema,
      records: [],
    };
  }
}

export const calendarConnector = new CalendarConnector();
