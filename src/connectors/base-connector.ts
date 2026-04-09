import type {
  DataConnector,
  ConnectorManifest,
  FetchResult,
  ValidationResult,
  StoredCredential,
} from "@/core/types/connector.js";

export abstract class BaseConnector implements DataConnector {
  abstract readonly manifest: ConnectorManifest;

  abstract fetch(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<FetchResult>;

  async validateConfig(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<ValidationResult> {
    try {
      const result = await this.fetch(options, credential);
      return result.success
        ? { valid: true }
        : { valid: false, error: result.error?.message ?? "Fetch failed" };
    } catch (e) {
      return {
        valid: false,
        error: e instanceof Error ? e.message : "Unknown error",
      };
    }
  }
}
