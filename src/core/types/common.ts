export type ConnectorTypeId = string;
export type ConnectorInstanceId = string;
export type WidgetInstanceId = string;
export type DisplayTypeId = string;

export interface DataFieldDescriptor {
  type:
    | "string"
    | "number"
    | "boolean"
    | "datetime"
    | "currency"
    | "url"
    | "richtext"
    | "array"
    | "object";
  label: string;
  description?: string;
  currencyCode?: string;
}

export type NormalizedRecord = Record<string, string | number | boolean | null>;

export interface DataTable {
  fields: Record<string, DataFieldDescriptor>;
  rows: NormalizedRecord[];
}
