import type {
  ConnectorInstanceId,
  DisplayTypeId,
  WidgetInstanceId,
  DataTable,
} from "./common.js";
import type { TransformPipeline } from "./transform.js";

export type DisplayType =
  | "number-card"
  | "table"
  | "bar-chart"
  | "line-chart"
  | "pie-chart"
  | "list"
  | "calendar-view"
  | "timeline"
  | "markdown"
  | "chat"
  | "notes"
  | "clock"
  | "greeting"
  | "quick-links"
  | "custom"
  | (string & {});

export interface WidgetDataSource {
  connectorInstanceId: ConnectorInstanceId;
  alias?: string;
}

export interface WidgetStyle {
  backgroundColor?: string;
  headerColor?: string;
  borderRadius?: number;
  padding?: number;
  showHeader?: boolean;
  showLastUpdated?: boolean;
  opacity?: number;
  fontSize?: number;
}

export interface WidgetLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  minW?: number;
  minH?: number;
  maxW?: number;
  maxH?: number;
}

export interface WidgetConfig {
  instanceId: WidgetInstanceId;
  pageId: string;
  title: string;
  displayTypeId: DisplayType;
  layout: WidgetLayout;
  dataSources: WidgetDataSource[];
  pipeline: TransformPipeline;
  displayOptions: Record<string, unknown>;
  hasInteractiveState: boolean;
  style?: WidgetStyle;
  createdAt: number;
  updatedAt: number;
}

export interface WidgetRenderProps {
  config: WidgetConfig;
  data: DataTable | null;
  options: Record<string, unknown>;
  dataStatus: "loading" | "fresh" | "stale" | "error";
  error?: { message: string; connectorInstanceId?: ConnectorInstanceId };
  dimensions: { width: number; height: number };
  isEditing: boolean;
  onRequestRefresh: () => void;
  onUpdateOption?: (key: string, value: unknown) => void;
  interactiveState?: Record<string, unknown>;
  onUpdateInteractiveState?: (patch: Record<string, unknown>) => void;
}

export interface DisplayTypeManifest {
  typeId: DisplayType;
  displayName: string;
  description: string;
  icon: string;
  category: "data-display" | "interactive" | "static";
  expectedDataShape: "single-value" | "single-row" | "multi-row" | "time-series" | "none";
  defaultSize: { w: number; h: number };
  minSize: { w: number; h: number };
  maxSize?: { w: number; h: number };
}

export interface DisplayTypeRegistration {
  manifest: DisplayTypeManifest;
  component: React.ComponentType<WidgetRenderProps>;
}
