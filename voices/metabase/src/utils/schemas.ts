import { z } from "zod";

/**
 * The parts of Metabase's answers the voice reads. Every object passes unknown keys through and
 * most fields are optional, because the shapes vary across Metabase versions and the voice must
 * keep working when a field it does not read appears or disappears.
 */

const DatabaseSchema = z.object({ id: z.number().int(), name: z.string(), engine: z.string().nullish() }).passthrough();

/** GET /api/database: a bare array in older versions, `{ data: [...] }` in newer ones. */
export const DatabaseListSchema = z
  .union([z.array(DatabaseSchema), z.object({ data: z.array(DatabaseSchema) }).passthrough()])
  .transform((answer) => (Array.isArray(answer) ? answer : answer.data));

const TableSchema = z
  .object({
    id: z.number().int(),
    name: z.string(),
    schema: z.string().nullish(),
    display_name: z.string().nullish(),
    description: z.string().nullish(),
    active: z.boolean().nullish(),
    visibility_type: z.string().nullish(),
  })
  .passthrough();

/** One table, as the database listing gives it. */
export type MetabaseTable = z.infer<typeof TableSchema>;

/** GET /api/database/:id?include=tables. */
export const DatabaseTablesSchema = z.object({ id: z.number().int(), name: z.string(), tables: z.array(TableSchema) }).passthrough();

const FieldTargetSchema = z
  .object({
    name: z.string(),
    table_id: z.number().int().nullish(),
    table: z.object({ name: z.string(), schema: z.string().nullish() }).passthrough().nullish(),
  })
  .passthrough();

const FieldSchema = z
  .object({
    name: z.string(),
    display_name: z.string().nullish(),
    base_type: z.string().nullish(),
    database_type: z.string().nullish(),
    semantic_type: z.string().nullish(),
    description: z.string().nullish(),
    fk_target_field_id: z.number().int().nullish(),
    target: FieldTargetSchema.nullish(),
  })
  .passthrough();

/** One column of a table, as its metadata gives it. */
export type MetabaseField = z.infer<typeof FieldSchema>;

/** GET /api/table/:id/query_metadata. */
export const TableMetadataSchema = TableSchema.extend({ db_id: z.number().int(), fields: z.array(FieldSchema) });

const SearchItemSchema = z
  .object({
    model: z.string(),
    id: z.number().int(),
    name: z.string(),
    description: z.string().nullish(),
    database_id: z.number().int().nullish(),
    table_db_id: z.number().int().nullish(),
    table_schema: z.string().nullish(),
    table_name: z.string().nullish(),
  })
  .passthrough();

/** One search hit. */
export type SearchItem = z.infer<typeof SearchItemSchema>;

/** GET /api/search. */
export const SearchSchema = z.object({ data: z.array(SearchItemSchema) }).passthrough();

const ParameterSchema = z
  .object({ id: z.string(), type: z.string(), slug: z.string().nullish(), name: z.string().nullish(), target: z.unknown().optional() })
  .passthrough();

/** One parameter a saved question takes. */
export type CardParameter = z.infer<typeof ParameterSchema>;

/** GET /api/card/:id. */
export const CardSchema = z
  .object({
    id: z.number().int(),
    name: z.string(),
    archived: z.boolean().nullish(),
    database_id: z.number().int().nullish(),
    query_type: z.string().nullish(),
    dataset_query: z.unknown().optional(),
    parameters: z.array(ParameterSchema).nullish(),
  })
  .passthrough();

/** A saved question, as the voice reads it. */
export type Card = z.infer<typeof CardSchema>;

const ColumnSchema = z.object({ name: z.string(), display_name: z.string().nullish() }).passthrough();

/** POST /api/dataset and POST /api/card/:id/query: a finished or failed query. */
export const DatasetSchema = z
  .object({
    status: z.string().nullish(),
    error: z.unknown().optional(),
    data: z.object({ rows: z.array(z.array(z.unknown())), cols: z.array(ColumnSchema) }).passthrough().nullish(),
  })
  .passthrough();

/** A query's answer, as the voice reads it. */
export type Dataset = z.infer<typeof DatasetSchema>;
