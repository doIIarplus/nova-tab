import { BaseConnector } from "@/connectors/base-connector.js";
import type {
  ConnectorManifest,
  FetchResult,
  StoredCredential,
  NormalizedDataSet,
} from "@/core/types/connector.js";

export class TasksConnector extends BaseConnector {
  readonly manifest: ConnectorManifest = {
    typeId: "google-tasks",
    displayName: "Google Tasks",
    description: "Tasks and task lists",
    icon: "check-square",
    auth: {
      kind: "oauth2",
      provider: "google",
      scopes: ["https://www.googleapis.com/auth/tasks"],
    },
    configSchema: [
      { key: "taskListId", label: "Task List ID", type: "text", default: "@default" },
      { key: "showCompleted", label: "Show Completed", type: "toggle", default: false },
    ],
    provides: ["task"],
    outputSchema: {
      id: { type: "string", label: "Task ID" },
      title: { type: "string", label: "Title" },
      notes: { type: "string", label: "Notes" },
      due: { type: "datetime", label: "Due Date" },
      status: { type: "string", label: "Status" },
      completed: { type: "datetime", label: "Completed At" },
      position: { type: "string", label: "Position" },
    },
    defaultRefreshIntervalMs: 600_000,
    minRefreshIntervalMs: 120_000,
  };

  async fetch(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<FetchResult> {
    const taskListId =
      typeof options.taskListId === "string" && options.taskListId.trim()
        ? options.taskListId.trim()
        : "@default";
    const showCompleted = options.showCompleted === true || options.showCompleted === "true";

    try {
      const items: any[] = [];
      let pageToken: string | undefined;
      let pages = 0;
      do {
        const params = new URLSearchParams({
          showCompleted: String(showCompleted),
          // Tasks completed in Google's own apps are marked *hidden*, so
          // "show completed" without showHidden returned almost none of them.
          showHidden: String(showCompleted),
          maxResults: "100",
        });
        if (pageToken) params.set("pageToken", pageToken);
        const res = await this.fetchJson<{ items?: any[]; nextPageToken?: string }>(
          `https://www.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks?${params}`,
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
        // Lists with more than 100 open tasks used to be cut off silently.
      } while (pageToken && pages < 10);

      const records = items.map((task: any) => ({
        id: task.id ?? "",
        title: task.title ?? "",
        notes: task.notes ?? "",
        due: task.due ?? null,
        status: task.status ?? "needsAction",
        completed: task.completed ?? null,
        position: task.position ?? "",
      }));

      return {
        success: true,
        data: {
          schemaVersion: 1,
          connectorTypeId: "google-tasks",
          connectorInstanceId: "",
          fields: this.manifest.outputSchema,
          records,
        },
        metadata: {
          fetchedAt: Date.now(),
          recordCount: records.length,
          truncated: false,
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
      connectorTypeId: "google-tasks",
      connectorInstanceId: "",
      fields: this.manifest.outputSchema,
      records: [],
    };
  }
}

export const tasksConnector = new TasksConnector();
