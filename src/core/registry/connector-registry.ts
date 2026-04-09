import type {
  DataConnector,
  ConnectorManifest,
  ConnectorInstanceConfig,
} from "@/core/types/connector.js";
import type { ConnectorTypeId, ConnectorInstanceId } from "@/core/types/common.js";

class ConnectorRegistry {
  private definitions = new Map<ConnectorTypeId, DataConnector>();
  private instances = new Map<ConnectorInstanceId, ConnectorInstanceConfig>();

  register(connector: DataConnector): void {
    if (this.definitions.has(connector.manifest.typeId)) {
      console.warn(
        `[ConnectorRegistry] Overwriting connector: ${connector.manifest.typeId}`,
      );
    }
    this.definitions.set(connector.manifest.typeId, connector);
  }

  getConnector(typeId: ConnectorTypeId): DataConnector | undefined {
    return this.definitions.get(typeId);
  }

  getAllManifests(): ConnectorManifest[] {
    return Array.from(this.definitions.values()).map((c) => c.manifest);
  }

  getAllConnectors(): DataConnector[] {
    return Array.from(this.definitions.values());
  }

  setInstance(config: ConnectorInstanceConfig): void {
    this.instances.set(config.instanceId, config);
  }

  getInstance(
    instanceId: ConnectorInstanceId,
  ): ConnectorInstanceConfig | undefined {
    return this.instances.get(instanceId);
  }

  removeInstance(instanceId: ConnectorInstanceId): void {
    this.instances.delete(instanceId);
  }

  getAllInstances(): ConnectorInstanceConfig[] {
    return Array.from(this.instances.values());
  }
}

export const connectorRegistry = new ConnectorRegistry();
