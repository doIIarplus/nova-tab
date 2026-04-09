import type {
  DisplayTypeManifest,
  DisplayTypeRegistration,
} from "@/core/types/widget.js";
import type { DisplayType } from "@/core/types/widget.js";

class DisplayRegistry {
  private registrations = new Map<string, DisplayTypeRegistration>();

  register(registration: DisplayTypeRegistration): void {
    this.registrations.set(registration.manifest.typeId, registration);
  }

  get(typeId: string): DisplayTypeRegistration | undefined {
    return this.registrations.get(typeId);
  }

  getAllManifests(): DisplayTypeManifest[] {
    return Array.from(this.registrations.values()).map((r) => r.manifest);
  }

  getByCategory(
    category: DisplayTypeManifest["category"],
  ): DisplayTypeManifest[] {
    return this.getAllManifests().filter((m) => m.category === category);
  }
}

export const displayRegistry = new DisplayRegistry();
