export interface GridConfig {
  columns: number;
  rows: number;
  rowHeight: number;
  margin: [number, number];
  containerPadding: [number, number];
  compactType: "vertical" | "horizontal" | null;
}

export const DEFAULT_GRID_CONFIG: GridConfig = {
  columns: 12,
  rows: 8,
  rowHeight: 80,
  margin: [12, 12],
  containerPadding: [16, 16],
  compactType: null,
};
