/**
 * The words the read-only guard refuses. A list cannot name every function that writes in every
 * database and extension, which is why the guard is not the boundary: a read-only database user
 * behind each of Metabase's connections is.
 */

/** Words a single read-only statement may begin with. */
export const STARTERS: ReadonlySet<string> = new Set(["SELECT", "WITH"]);

/**
 * Write, schema, permission, lock and session keywords. Most cannot appear inside a SELECT at all
 * and are here so the refusal names them; INSERT, UPDATE, DELETE and MERGE can, inside a WITH,
 * INTO turns a SELECT into a table write or a file write, and the SQL Server table hints take locks.
 */
export const WRITE_KEYWORDS: ReadonlySet<string> = new Set([
  "INSERT", "UPDATE", "DELETE", "MERGE", "UPSERT", "TRUNCATE", "INTO", "OUTFILE", "DUMPFILE",
  "CREATE", "ALTER", "DROP", "RENAME", "COMMENT", "GRANT", "REVOKE",
  "COPY", "LOAD", "IMPORT", "ATTACH", "DETACH", "PRAGMA",
  "SET", "RESET", "DISCARD", "LOCK", "CALL", "EXEC", "EXECUTE", "DO", "PREPARE", "DEALLOCATE",
  "LISTEN", "UNLISTEN", "NOTIFY", "VACUUM", "ANALYZE", "ANALYSE", "CLUSTER", "REINDEX", "REFRESH",
  "BEGIN", "COMMIT", "ROLLBACK", "SAVEPOINT", "RELEASE", "TRANSACTION",
  "TABLOCK", "TABLOCKX", "HOLDLOCK", "UPDLOCK", "XLOCK", "PAGLOCK", "ROWLOCK", "SERIALIZABLE", "REPEATABLEREAD",
  "READCOMMITTEDLOCK", "UESCAPE",
]);

/** Words that, after FOR, make a locking clause: FOR SHARE, FOR KEY SHARE, FOR NO KEY UPDATE. */
export const LOCKING_AFTER_FOR: ReadonlySet<string> = new Set(["SHARE", "KEY", "NO", "UPDATE"]);

/** Other pairs of words refused side by side, keyed by the two words in capitals, with the reason. */
export const REFUSED_WORD_PAIRS: ReadonlyMap<string, string> = new Map([
  ["NEXT VALUE", "NEXT VALUE FOR is refused, because it advances a sequence, which is a write."],
]);

/** Functions that write, sleep, wait, lock, signal, reach files or other servers, or run SQL from a string. */
export const BLOCKED_FUNCTIONS: ReadonlySet<string> = new Set([
  // Postgres
  "set_config", "nextval", "setval", "setseed", "lowrite", "txid_current", "pg_current_xact_id",
  "pg_terminate_backend", "pg_cancel_backend", "pg_reload_conf", "pg_rotate_logfile", "pg_switch_wal",
  "pg_logical_emit_message", "pg_notify", "pg_promote", "pg_import_system_collations",
  "pg_start_backup", "pg_stop_backup", "pg_switch_xlog", "query_export_to_s3",
  "unschedule", "schedule_in_database", "alter_job", "add_job", "delete_job", "run_job",
  "add_retention_policy", "remove_retention_policy", "add_compression_policy", "compress_chunk", "decompress_chunk", "drop_chunks",
  "addgeometrycolumn", "dropgeometrycolumn", "dropgeometrytable", "updategeometrysrid", "populate_geometry_columns",
  "http_get", "http_post", "http_delete",
  // MySQL and MariaDB
  "sleep", "benchmark", "load_file", "get_lock", "release_lock", "release_all_locks", "sys_exec", "sys_eval",
  "master_pos_wait", "source_pos_wait", "wait_for_executed_gtid_set", "wait_until_sql_thread_after_gtids",
  // SQL Server, H2, BigQuery
  "openquery", "openrowset", "opendatasource",
  "csvwrite", "csvread", "file_read", "file_write", "link_schema", "cancel_session", "abort_session", "external_query",
  // Oracle
  "httpuritype",
]);

/** Families of such functions, by prefix. `dbms_` and `utl_` are Oracle's packages. */
export const BLOCKED_PREFIXES: readonly string[] = [
  "pg_sleep", "pg_advisory", "pg_try_advisory", "lo_", "dblink", "pg_read_", "pg_ls_", "pg_stat_file", "pg_file_",
  "pg_create_", "pg_drop_", "pg_copy_", "pg_replication_", "pg_logical_slot_", "pg_wal_replay_", "pg_xlog_replay_", "pg_stat_reset",
  "pg_stat_statements_reset", "pg_backup_", "pg_background", "crosstab", "query_to_xml", "cursor_to_xml",
  "dbms_", "utl_",
];

/** Schemas whose functions run SQL or reach other services, refused when a name is qualified by one. */
export const BLOCKED_SCHEMAS: ReadonlySet<string> = new Set(["cron", "aws_s3", "aws_lambda", "aws_commons"]);

/** Text refused anywhere, quotes included, because something rewrites it after the check. */
export const REFUSED_ANYWHERE: ReadonlyMap<string, string> = new Map([
  ["{{", "{{ is refused, because Metabase replaces a {{tag}} with SQL this check never sees."],
  ["[[", "[[ is refused, even in quotes, because Metabase keeps or drops an optional [[ ]] clause after this check. Put a space between the brackets, or write a regex class as [A-Za-z]."],
  ["]]", "]] is refused, even in quotes, because Metabase reads it as the end of an optional clause and SQL Server as an escaped ]. Put a space between the brackets."],
  ["'''", "''' is refused, because BigQuery reads it as a triple-quoted string."],
  ['"""', '""" is refused, because BigQuery reads it as a triple-quoted string.'],
]);
