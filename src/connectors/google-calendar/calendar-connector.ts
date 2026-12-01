import { BaseConnector, intOption } from "@/connectors/base-connector.js";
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
      htmlLink: { type: "url", label: "Event Link" },
      attendees: { type: "string", label: "Attendees" },
      calendarId: { type: "string", label: "Calendar ID" },
    },
    defaultRefreshIntervalMs: 600_000,
    minRefreshIntervalMs: 60_000,
  };

  async fetch(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<FetchResult> {
    // A cleared text field arrives as "" — fall back instead of requesting
    // /calendars//events (404).
    const calendarId =
      typeof options.calendarId === "string" && options.calendarId.trim()
        ? options.calendarId.trim()
        : "primary";
    const daysAhead = intOption(options.daysAhead, 7, 0, 366);
    const daysBack = intOption(options.daysBack, 0, 0, 366);
    const maxResults = intOption(options.maxResults, 50, 1, 2500);

    // Window edges snap to local midnight so "Days back: 0" includes events
    // from earlier today and "Days ahead: 7" covers all of the 7th day.
    const now = new Date();
    const past = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysBack);
    const future = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysAhead + 1);

    try {
      const items: any[] = [];
      let pageToken: string | undefined;
      let pages = 0;
      do {
        const params = new URLSearchParams({
          timeMin: past.toISOString(),
          timeMax: future.toISOString(),
          singleEvents: "true",
          orderBy: "startTime",
          maxResults: String(Math.min(250, maxResults - items.length)),
        });
        if (pageToken) params.set("pageToken", pageToken);
        const res = await this.fetchJson<{ items?: any[]; nextPageToken?: string }>(
          `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?${params}`,
          { headers: { Authorization: `Bearer ${credential.accessToken}` } },
        );
        if (!res.ok) {
          return {
            success: false,
            data: this.emptyDataset(),
            error: {
              code: res.code,
              message: res.message,
              ...(res.retryAfterMs ? { retryAfterMs: res.retryAfterMs } : {}),
            },
            metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
          };
        }
        items.push(...(res.json.items ?? []));
        pageToken = res.json.nextPageToken;
        pages++;
      } while (pageToken && items.length < maxResults && pages < 20);

      const records = items
        // Cancelled instances of recurring events show up with singleEvents
        .filter((event: any) => event?.status !== "cancelled")
        .map((event: any) => ({
        id: event.id ?? "",
        title: event.summary ?? "",
        description: event.description ?? "",
        location: event.location ?? "",
        startTime: event.start?.dateTime ?? event.start?.date ?? "",
        endTime: event.end?.dateTime ?? event.end?.date ?? "",
        isAllDay: !event.start?.dateTime,
        status: event.status ?? "",
        organizer: event.organizer?.displayName ?? event.organizer?.email ?? "",
        meetLink:
          event.hangoutLink ??
          event.conferenceData?.entryPoints?.find((p: any) => p?.entryPointType === "video")?.uri ??
          "",
        // Deep link for "Open in Google Calendar"
        htmlLink: event.htmlLink ?? "",
        // Names (falling back to emails), excluding resources like rooms
        attendees: Array.isArray(event.attendees)
          ? event.attendees
              .filter((a: any) => a && !a.resource)
              .map((a: any) => a.displayName || a.email || "")
              .filter(Boolean)
              .join(", ")
          : "",
        // Lets write actions (delete) target the right calendar
        calendarId,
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
