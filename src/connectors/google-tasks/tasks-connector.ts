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
    const taskListId = (options.taskListId as string) ?? "@default";
    const showCompleted = (options.showCompleted as boolean) ?? false;

    try {
      const url =
        `https://www.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks` +
        `?showCompleted=${showCompleted}&showHidden=false&maxResults=100`;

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
      const records = (data.items ?? []).map((task: any) => ({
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
