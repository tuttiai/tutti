// Errors
export {
  TuttiError,
  ScoreValidationError,
  AgentNotFoundError,
  PermissionError,
  BudgetExceededError,
  ToolTimeoutError,
  ProviderError,
  AuthenticationError,
  RateLimitError,
  ContextWindowError,
  GuardrailError,
  StructuredOutputError,
  VoiceError,
  PathTraversalError,
  UrlValidationError,
  InterruptDeniedError,
  RunAbortedError,
} from "./errors.js";

// Hooks
export {
  createLoggingHook,
  createCacheHook,
  createBlocklistHook,
  createMaxCostHook,
} from "./hooks/index.js";

// Eval
export {
  EvalRunner,
  printTable as printEvalTable,
  toJSON as evalToJSON,
  toMarkdown as evalToMarkdown,
} from "./eval/index.js";
export type {
  EvalAssertion,
  EvalCase,
  EvalSuite,
  EvalResult,
  EvalReport,
  EvalSummary,
} from "./eval/index.js";

// Golden dataset storage (eval v2 regression layer)
export {
  DEFAULT_GOLDEN_BASE_PATH,
  JsonFileGoldenStore,
  GoldenRunner,
  computeDiff,
  runGoldenCase,
  ExactScorer,
  SimilarityScorer,
  ToolSequenceScorer,
  CustomScorer,
  resolveScorer,
  normalizeForExactMatch,
  cosineSimilarity,
  countOrderedMatches,
  DEFAULT_SIMILARITY_THRESHOLD,
  DEFAULT_EMBEDDING_MODEL,
} from "./eval/index.js";
export type {
  GoldenCase,
  GoldenRun,
  ScorerRef,
  ScoreResult,
  GoldenStore,
  GoldenRunnerOptions,
  Scorer,
  ScorerInput,
  SimilarityScorerOptions,
  EmbeddingsClient,
  CustomScorerFn,
  ScorerRegistryOptions,
} from "./eval/index.js";

// Logger
export { createLogger, logger } from "./logger.js";

// Telemetry
export { getTuttiTracer, getCurrentTraceId, getCurrentSpanId } from "./telemetry.js";
export {
  TuttiTracer,
  MODEL_PRICES,
  JsonFileExporter,
  OTLPExporter,
  InMemoryRunCostStore,
  buildTraceSummaries,
  configureExporter,
  estimateCost,
  getActiveExporter,
  getDailyCost,
  getMonthlyCost,
  getRunCost,
  registerModelPrice,
} from "@tuttiai/telemetry";
export type {
  TuttiSpan,
  TuttiSpanAttributes,
  TuttiSpanError,
  SpanKind,
  SpanStatus,
  SpanSubscriber,
  GuardrailAction,
  JsonFileExporterOptions,
  ModelPrice,
  OTLPExporterOptions,
  RunCost,
  RunCostRecord,
  RunCostStore,
  SpanExporter,
  TraceSummary,
} from "@tuttiai/telemetry";
export {
  PostgresRunCostStore,
  type PostgresRunCostStoreOptions,
} from "./run-cost/index.js";
export { initTelemetry, shutdownTelemetry } from "./telemetry-setup.js";

// Runtime
export { TuttiRuntime, type TuttiRuntimeOptions } from "./runtime.js";
export { AgentRunner } from "./agent-runner.js";
export { AgentRouter } from "./agent-router.js";
export { EventBus } from "./event-bus.js";
export { InMemorySessionStore, type InMemorySessionStoreOptions } from "./session-store.js";
export {
  FileSessionStore,
  SESSION_ID_PATTERN,
  type FileSessionStoreOptions,
} from "./file-session-store.js";
export {
  DEFAULT_MAX_SESSIONS,
  DEFAULT_SESSION_IDLE_TTL_MS,
  type SessionStoreBounds,
} from "./session-lru.js";
export { PostgresSessionStore } from "./memory/postgres.js";
export { InMemorySemanticStore } from "./memory/in-memory-semantic.js";
export type {
  MemoryEntry,
  SemanticMemoryStore,
  SemanticSearchOptions,
} from "./memory/semantic.js";
export {
  MemoryEnforcer,
  createMemoryHelpers,
  createMemoryTools,
  DEFAULT_MAX_ENTRIES_PER_AGENT,
  type CuratedMemoryOptions,
} from "./memory/curated.js";
export {
  DEFAULT_MAX_MEMORIES_PER_USER,
  MemoryUserMemoryStore,
  PostgresUserMemoryStore,
  createUserMemoryStore,
} from "./memory/user/index.js";
export {
  InMemoryUserModelStore,
  MAX_SUMMARY_CHARS,
  UserProfileWritableSchema,
  emptyProfile,
} from "./memory/user-model.js";
export type {
  UserProfile,
  UserProfileWritable,
  UserModelStore,
} from "./memory/user-model.js";
export { PostgresUserModelStore } from "./memory/user-model-postgres.js";
export type { PostgresUserModelStoreOptions } from "./memory/user-model-postgres.js";
export {
  DEFAULT_EVERY_N_TURNS,
  DEFAULT_RECENT_MEMORY_LIMIT,
  UserModelConsolidator,
} from "./memory/consolidator.js";
export type { UserModelConsolidatorOptions } from "./memory/consolidator.js";

// Skill trajectory observation
export {
  DEFAULT_MAX_TOOL_CALLS_PER_RUN,
  DEFAULT_MIN_DURATION_MS,
  DEFAULT_PROPOSE_EVERY_N,
  TrajectoryObserver,
  hashToolInput,
} from "./skills/observer.js";
export type {
  SkillProposerLike,
  TrajectoryObservationInput,
  TrajectoryObserverOptions,
} from "./skills/observer.js";
export {
  DEFAULT_AUTO_PROPOSE_THRESHOLD,
  DEFAULT_PROPOSER_MODEL,
  DEFAULT_TRAJECTORY_WINDOW_DAYS,
  SkillCandidateProposalSchema,
  SkillProposer,
} from "./skills/proposer.js";
export type {
  SkillCandidateProposal,
  SkillProposerOptions,
} from "./skills/proposer.js";
export {
  DEFAULT_SKILL_EXECUTOR_MAX_TURNS,
  DEFAULT_SKILL_EXECUTOR_MODEL,
  SkillExecutor,
} from "./skills/executor.js";
export type {
  SkillExecutorOptions,
  SkillToolsContext,
} from "./skills/executor.js";

// Human-in-the-loop interrupts
export {
  MemoryInterruptStore,
  PostgresInterruptStore,
  globMatch,
  matchesAny,
  needsApproval,
  type InterruptCreateInput,
  type InterruptRequest,
  type InterruptStatus,
  type InterruptStore,
  type PostgresInterruptStoreOptions,
  type ResolveOptions,
} from "./interrupt/index.js";
export type {
  AgentRunOptions,
  MemoryUserMemoryStoreOptions,
  PostgresUserMemoryStoreOptions,
  StoreOptions,
  UserMemory,
  UserMemoryImportance,
  UserMemorySource,
  UserMemoryStore,
} from "./memory/user/index.js";
export { ScoreLoader } from "./score-loader.js";
export { defineScore } from "./define-score.js";
export { SecretsManager } from "./secrets.js";
export { PermissionGuard } from "./permission-guard.js";
export { PromptGuard } from "./prompt-guard.js";
export { TokenBudget, PRICING } from "./token-budget.js";
export { validateScore } from "./score-schema.js";
export { toolInputSchema } from "./tool-schema.js";

// Checkpoint persistence
export type {
  Checkpoint,
  SessionState,
  CheckpointStore,
  RedisCheckpointStoreOptions,
  PostgresCheckpointStoreOptions,
} from "./checkpoint/index.js";
export {
  MemoryCheckpointStore,
  RedisCheckpointStore,
  PostgresCheckpointStore,
  createCheckpointStore,
  DEFAULT_CHECKPOINT_TTL_SECONDS,
} from "./checkpoint/index.js";

// Tool result cache
export type { ToolCache } from "./cache/tool-cache.js";
export {
  InMemoryToolCache,
  DEFAULT_CACHE_TTL_MS,
  DEFAULT_CACHE_MAX_ENTRIES,
} from "./cache/in-memory-cache.js";
export type { InMemoryToolCacheOptions } from "./cache/in-memory-cache.js";
export { DEFAULT_WRITE_TOOLS } from "./cache/index.js";
export {
  compactContext,
  capText,
  capToolResults,
  estimateTokens,
  trimToolResults,
  summariseHistory,
  summaryCut,
  SUMMARY_HEADING,
} from "./context/index.js";
export type { CompactDeps } from "./context/index.js";
export { addUsage } from "./usage.js";

// Scheduler
export {
  SchedulerEngine,
  MemoryScheduleStore,
  PostgresScheduleStore,
  parseInterval,
  validateCron,
} from "./scheduler/index.js";
export type {
  ScheduleConfig,
  ScheduledRun,
  ScheduleRecord,
  ScheduleStore,
  PostgresScheduleStoreOptions,
} from "./scheduler/index.js";

// Guardrails
export {
  profanityFilter,
  piiDetector,
  topicBlocker,
} from "./guardrails/index.js";
export type {
  ProfanityFilterOptions,
  TopicBlockerOptions,
} from "./guardrails/index.js";

// Graph execution engine
export { TuttiGraph, END, defineGraph, GraphBuilder } from "./graph/index.js";
export {
  GraphValidationError,
  GraphCycleError,
  GraphDeadEndError,
  GraphStateError,
} from "./graph/index.js";
export { renderGraph, graphToJSON } from "./graph/index.js";
export type {
  GraphConfig,
  GraphEdge,
  GraphEvent,
  GraphEventHandler,
  GraphNode,
  GraphRunResult,
  NodeResult,
  RunOptions as GraphRunOptions,
  EdgeOptions,
  NodeOptions,
  WaitMatch,
  WaitNode,
  WaitOptions,
  WaitTimeout,
} from "./graph/index.js";

// Providers
export { AnthropicProvider } from "./providers/anthropic.js";
export type { AnthropicProviderOptions } from "./providers/anthropic.js";
export { OpenAIProvider } from "./providers/openai.js";
export type { OpenAIProviderOptions } from "./providers/openai.js";
export { GeminiProvider } from "./providers/gemini.js";
export type { GeminiProviderOptions } from "./providers/gemini.js";
export { OpenRouterProvider } from "./providers/openrouter.js";
export type { OpenRouterProviderOptions } from "./providers/openrouter.js";
export { ClaudeCodeProvider } from "./providers/claude-code.js";
export type { ClaudeCodeProviderOptions } from "./providers/claude-code.js";
export type {
  ClaudeCodeRunner,
  ClaudeCodeInvocation,
  ClaudeCodeRunResult,
} from "./providers/claude-code-process.js";
export { CodexCliProvider } from "./providers/codex-cli.js";
export type { CodexCliProviderOptions } from "./providers/codex-cli.js";
export { GeminiCliProvider } from "./providers/gemini-cli.js";
export type { GeminiCliProviderOptions } from "./providers/gemini-cli.js";
export type { CliRunner, CliInvocation, CliRunResult } from "./providers/cli-process.js";

// Re-export all types for convenience
export type {
  // LLM
  TextBlock,
  ToolUseBlock,
  ToolResultBlock,
  ContentBlock,
  ChatMessage,
  StopReason,
  ToolDefinition,
  ChatRequest,
  ChatResponse,
  TokenUsage,
  StreamChunk,
  LLMProvider,
  // Voice
  Permission,
  ToolResult,
  ToolMemoryHelpers,
  ToolContext,
  Tool,
  VoiceContext,
  Voice,
  // Agent
  BudgetConfig,
  AgentMemoryConfig,
  AgentCacheConfig,
  AgentScheduleConfig,
  DeployTarget,
  DeployConfig,
  RunContext,
  GuardrailHook,
  AgentConfig,
  AgentResult,
  ParallelAgentResult,
  // Score
  MemoryConfig,
  TelemetryConfig,
  ScoreConfig,
  SkillsConfig,
  ParallelEntryConfig,
  // Session
  Session,
  SessionStore,
  // Events
  TuttiEvent,
  TuttiEventType,
  TuttiEventHandler,
  // Hooks
  HookContext,
  TuttiHooks,
} from "@tuttiai/types";
