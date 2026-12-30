import { z } from "zod";

/** One log entry, with only the fields the voice shows. Anything else Google sends is dropped. */
export const LogEntrySchema = z.object({
  timestamp: z.string().optional(),
  severity: z.string().optional(),
  logName: z.string().optional(),
  resource: z.object({ type: z.string().optional(), labels: z.record(z.string(), z.unknown()).optional() }).optional(),
  httpRequest: z
    .object({
      requestMethod: z.string().optional(),
      status: z.number().optional(),
      requestUrl: z.string().optional(),
      remoteIp: z.string().optional(),
      userAgent: z.string().optional(),
    })
    .optional(),
  jsonPayload: z.unknown().optional(),
  protoPayload: z.unknown().optional(),
  textPayload: z.string().optional(),
});

/** One log entry. */
export type LogEntry = z.infer<typeof LogEntrySchema>;

/** The answer to `entries:list`. */
export const EntriesAnswerSchema = z.object({
  entries: z.array(LogEntrySchema).optional(),
  nextPageToken: z.string().optional(),
});

const TableRefSchema = z.object({ projectId: z.string().optional(), datasetId: z.string().optional() });

/** The answer to a dry-run query job. */
export const DryRunAnswerSchema = z.object({
  jobReference: z.object({ location: z.string().optional() }).optional(),
  statistics: z
    .object({
      query: z
        .object({
          statementType: z.string().optional(),
          referencedTables: z.array(TableRefSchema).optional(),
          totalBytesProcessed: z.string().optional(),
        })
        .optional(),
    })
    .optional(),
});

/** The answer to `queries`. */
export const QueryAnswerSchema = z.object({
  jobComplete: z.boolean(),
  schema: z.object({ fields: z.array(z.object({ name: z.string() })) }).optional(),
  rows: z.array(z.object({ f: z.array(z.object({ v: z.unknown() })) })).optional(),
  totalRows: z.string().optional(),
  totalBytesProcessed: z.string().optional(),
});
