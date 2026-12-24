import { z } from "zod";

export const filterValueSchema = z.string().max(500);
export const filterValuesSchema = z.record(z.string().max(100), filterValueSchema);

export const backupSchema = z.object({
  app: z.string().max(120),
  schemaVersion: z.literal(1),
  kind: z.enum(["full", "dashboard"]).optional(),
  folders: z.array(z.unknown()).max(50),
  dashboards: z.array(z.unknown()).max(100),
  activeDashboardId: z.string().max(120),
  filterValues: z.record(z.string().max(120), filterValuesSchema).optional(),
  collapsedFolderIds: z.array(z.string().max(120)).max(50).optional(),
  refreshIntervalMs: z.number().int().nonnegative().optional(),
  defaultQueryConnectionId: z.string().max(120).optional(),
  connections: z.array(z.object({
    id: z.string().max(200),
    name: z.string().max(200),
    dialect: z.string().max(60).optional(),
  })).max(500).optional().catch(undefined),
}).passthrough();

export const queryResultSchema = z.object({
  columns: z.array(z.object({ name: z.string().optional(), dataType: z.string().optional() }).passthrough()).default([]),
  rows: z.array(z.array(z.unknown())).default([]),
  databases: z.array(z.string()).optional(),
  truncated: z.boolean().optional(),
  elapsedMs: z.number().optional(),
}).passthrough();
