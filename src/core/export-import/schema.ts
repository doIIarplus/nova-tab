import { z } from "zod";

const widgetDataSourceSchema = z.object({
  connectorInstanceId: z.string(),
  alias: z.string().optional(),
});

const widgetLayoutSchema = z.object({
  x: z.number(),
  y: z.number(),
  w: z.number(),
  h: z.number(),
  minW: z.number().optional(),
  minH: z.number().optional(),
  maxW: z.number().optional(),
  maxH: z.number().optional(),
});

const widgetStyleSchema = z.object({
  backgroundColor: z.string().optional(),
  headerColor: z.string().optional(),
  borderRadius: z.number().optional(),
  padding: z.number().optional(),
  showHeader: z.boolean().optional(),
  showLastUpdated: z.boolean().optional(),
  opacity: z.number().optional(),
  fontSize: z.number().optional(),
}).optional();

const exportedWidgetSchema = z.object({
  _origId: z.string(),
  title: z.string(),
  displayTypeId: z.string(),
  layout: widgetLayoutSchema,
  dataSources: z.array(widgetDataSourceSchema),
  pipeline: z.object({ steps: z.array(z.record(z.string(), z.unknown())) }),
  displayOptions: z.record(z.string(), z.unknown()),
  hasInteractiveState: z.boolean(),
  style: widgetStyleSchema,
});

const fieldDescriptorSchema = z.object({
  type: z.enum(["string", "number", "boolean", "datetime", "currency", "url", "richtext", "array", "object"]),
  label: z.string(),
  description: z.string().optional(),
  currencyCode: z.string().optional(),
});

const manualDatasetSchema = z.object({
  _originalId: z.string(),
  displayName: z.string(),
  description: z.string().optional(),
  fields: z.record(z.string(), fieldDescriptorSchema),
  records: z.array(z.record(z.string(), z.unknown())),
});

const derivedDatasetSchema = z.object({
  _originalId: z.string(),
  displayName: z.string(),
  description: z.string().optional(),
  mode: z.enum(["pipeline", "sql"]),
  sources: z.array(z.object({
    connectorInstanceId: z.string(),
    alias: z.string(),
  })),
  pipeline: z.object({ steps: z.array(z.record(z.string(), z.unknown())) }).optional(),
  sql: z.string().optional(),
  outputSchema: z.record(z.string(), fieldDescriptorSchema).optional(),
});

export const novaTabExportSchema = z.object({
  _novaTab: z.literal(true),
  version: z.number().int().positive(),
  exportedAt: z.number(),
  page: z.object({ name: z.string() }),
  widgets: z.array(exportedWidgetSchema),
  manualDatasets: z.array(manualDatasetSchema),
  derivedDatasets: z.array(derivedDatasetSchema),
  interactiveState: z.record(z.string(), z.unknown()).optional(),
});

export type NovaTabExport = z.infer<typeof novaTabExportSchema>;
export type ExportedWidget = z.infer<typeof exportedWidgetSchema>;
export type ExportedManualDataset = z.infer<typeof manualDatasetSchema>;
export type ExportedDerivedDataset = z.infer<typeof derivedDatasetSchema>;
