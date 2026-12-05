import type { AgentResult, ScoreConfig, Session, SessionStore, TelemetryConfig } from "@tuttiai/types";
import {
  JsonFileExporter,
  OTLPExporter,
  configureExporter,
  type RunCostStore,
  type SpanExporter,
} from "@tuttiai/telemetry";
import type { SkillStore } from "@tuttiai/skills";
import { AgentRunner } from "./agent-runner.js";
import { TrajectoryObserver } from "./skills/observer.js";
import { SkillProposer } from "./skills/proposer.js";
import { SkillExecutor } from "./skills/executor.js";
import { TuttiGraph } from "./graph/index.js";
import type { GraphConfig } from "./graph/types.js";
import type {
  AgentRunOptions,
  UserMemoryStore,
} from "./memory/user/types.js";
import type { UserModelStore } from "./memory/user-model.js";
import type { CheckpointStore } from "./checkpoint/index.js";
import type { InterruptRequest, InterruptStore } from "./interrupt/index.js";
import { hasWaiter } from "./interrupt/live-waiters.js";
import { resumePausedRun, scoreArgsParser } from "./interrupt/resume.js";
import { EventBus } from "./event-bus.js";
import { InMemorySessionStore } from "./session-store.js";
import { PostgresSessionStore } from "./memory/postgres.js";
import { InMemorySemanticStore } from "./memory/in-memory-semantic.js";
import type { SemanticMemoryStore } from "./memory/semantic.js";
import type { ToolCache } from "./cache/tool-cache.js";
import { InMemoryToolCache } from "./cache/in-memory-cache.js";
import { PermissionGuard } from "./permission-guard.js";
import { SecretsManager } from "./secrets.js";
import { logger } from "./logger.js";
import { AgentNotFoundError, ScoreValidationError } from "./errors.js";
import { initTelemetry } from "./telemetry-setup.js";

/**
 * Resolve the exporter pipeline from (in order of precedence):
 *   1. `TUTTI_OTLP_ENDPOINT` / `TUTTI_TRACE_FILE` environment variables
 *   2. `score.telemetry.otlp` / `score.telemetry.jsonFile`
 *
 * Both sources may produce up to one OTLP exporter and one JSON-file
 * exporter. When both are present we prefer OTLP (single exporter slot;
 * users wanting both can subscribe a second listener directly).
 *
 * `score.telemetry.disabled` short-circuits the whole resolution.
 */
function resolveExporter(score: TelemetryConfig | undefined): SpanExporter | undefined {
  if (score?.disabled) return undefined;

  // Env vars win — they're the operator's "override the score" lever.
  const envOtlpEndpoint = SecretsManager.optional("TUTTI_OTLP_ENDPOINT");
  const envTraceFile = SecretsManager.optional("TUTTI_TRACE_FILE");

  const otlpEndpoint = envOtlpEndpoint ?? score?.otlp?.endpoint;
  const jsonFilePath = envTraceFile ?? score?.jsonFile;

  if (otlpEndpoint) {
    return new OTLPExporter({
      endpoint: otlpEndpoint,
      // Headers can only come from the score — env-var-encoded headers
      // would be an injection footgun.
      ...(score?.otlp?.headers ? { headers: score.otlp.headers } : {}),
      onError: (err) => {
        logger.warn(
          { error: err instanceof Error ? err.message : String(err) },
          "OTLP export failed",
        );
      },
    });
  }
  if (jsonFilePath) {
    return new JsonFileExporter({
      path: jsonFilePath,
      onError: (err) => {
        logger.warn(
          { error: err instanceof Error ? err.message : String(err) },
          "JSON file export failed",
        );
      },
    });
  }
  return undefined;
}

/** Optional runtime overrides that don't belong in the score. */
export interface TuttiRuntimeOptions {
  /**
   * Attach a durable checkpoint store so agents with `durable: true` can
   * save turn boundaries and resume after a crash.
   */
  checkpointStore?: CheckpointStore;
  /**
   * Reuse an existing session store across runtime instances. Used by the
   * CLI's `--watch` mode so hot-reloading the score doesn't drop the
   * conversation history that lives in an `InMemorySessionStore`.
   * Overrides the score's `memory` config when supplied.
   */
  sessionStore?: SessionStore;
  /**
   * Attach an {@link InterruptStore} so agents with `requireApproval`
   * configured can pause tool calls for human review. Required whenever
   * any agent in the score sets `requireApproval`.
   */
  interruptStore?: InterruptStore;
  /**
   * Attach a {@link RunCostStore} so the runtime can enforce
   * `max_cost_usd_per_day` / `max_cost_usd_per_month` budgets. Each
   * run records its aggregate cost on completion; the start of every
   * subsequent run reads daily/monthly totals from the same store.
   * For multi-process deployments use `PostgresRunCostStore` so every
   * worker sees a consistent total.
   */
  runCostStore?: RunCostStore;
  /**
   * Backing {@link SkillStore} for the runtime's `TrajectoryObserver`.
   * Honoured only when `score.skills?.enabled` is true; ignored
   * otherwise. When the score enables skills but no store is supplied,
   * the runtime imports `@tuttiai/skills` lazily and constructs an
   * `InMemorySkillStore` itself. Pass a custom store here for
   * persistent or multi-process deployments.
   */
  skillStore?: SkillStore;
}

/** Model an agent runs on when neither it nor the score sets one. */
const DEFAULT_MODEL = "claude-sonnet-5-5";

export class TuttiRuntime {
  readonly events: EventBus;
  readonly semanticMemory: SemanticMemoryStore;
  readonly toolCache: ToolCache;
  /**
   * The interrupt store injected via {@link TuttiRuntimeOptions.interruptStore},
   * exposed so consumers (HTTP routes, dashboards, CLI tools) can list
   * and inspect interrupts without reaching into the runner. Undefined
   * when no store was configured.
   */
  readonly interruptStore: InterruptStore | undefined;
  /**
   * The run-cost store injected via {@link TuttiRuntimeOptions.runCostStore},
   * exposed so the HTTP server's `/cost/*` routes (and any custom
   * dashboards) can query daily/monthly totals and the per-run history
   * without reaching into the runner. Undefined when no store was
   * configured — daily/monthly enforcement and the analyze/report CLI
   * commands degrade to empty results in that case.
   */
  readonly runCostStore: RunCostStore | undefined;
  private _sessions: SessionStore;
  private _checkpoints: CheckpointStore | undefined;
  private _runner: AgentRunner;
  private _score: ScoreConfig;
  /** Teardown for any exporter installed during construction. */
  private _stopExporter: (() => Promise<void>) | undefined;

  constructor(score: ScoreConfig, options: TuttiRuntimeOptions = {}) {
    this._score = score;
    this.events = new EventBus();
    this._sessions = options.sessionStore ?? TuttiRuntime.createStore(score);
    this.semanticMemory = new InMemorySemanticStore();
    this.toolCache = new InMemoryToolCache();
    this.interruptStore = options.interruptStore;
    this._checkpoints = options.checkpointStore;
    this.runCostStore = options.runCostStore;
    const trajectoryObserver = TuttiRuntime.createTrajectoryObserver(
      score,
      options,
      this.events,
    );
    const skillExecutor = TuttiRuntime.createSkillExecutor(
      score,
      options,
      this.events,
    );
    this._runner = new AgentRunner(
      score.provider,
      this.events,
      this._sessions,
      this.semanticMemory,
      score.hooks,
      this.toolCache,
      options.checkpointStore,
      options.interruptStore,
      options.runCostStore,
      trajectoryObserver,
      skillExecutor,
    );

    if (score.telemetry) {
      initTelemetry(score.telemetry);
    }

    // Install a TuttiSpan exporter from env vars or score config, so all
    // spans the runtime emits get forwarded to the configured sink.
    const exporter = resolveExporter(score.telemetry);
    if (exporter) {
      this._stopExporter = configureExporter(exporter);
      logger.info(
        { exporter: exporter.constructor.name },
        "Span exporter configured",
      );
    }

    logger.info({ score: score.name, agents: Object.keys(score.agents) }, "Runtime initialized");
  }

  /**
   * Construct a {@link TuttiGraph} bound to this runtime's
   * {@link AgentRunner}. Use this when a score-author writes a
   * {@link GraphConfig} (via `defineGraph(...).build()`) but doesn't
   * have access to the runtime's private runner.
   *
   * The returned graph shares the runtime's EventBus indirectly
   * (each node executes through the same `AgentRunner` so `agent:start`,
   * `tool:start`, etc. still appear on `runtime.events`). Subscribe to
   * the graph itself via {@link TuttiGraph.subscribe} for graph-shaped
   * events (`node:start`, `node:end`, `node:error`, etc.).
   */
  createGraph(config: GraphConfig): TuttiGraph {
    return new TuttiGraph(config, this._runner);
  }

  /**
   * Detach and shut down any installed span exporter. Idempotent. Call
   * this from long-running processes (servers, schedulers) before exit
   * so buffered spans get flushed.
   */
  async shutdown(): Promise<void> {
    if (this._stopExporter) {
      const stop = this._stopExporter;
      this._stopExporter = undefined;
      await stop();
    }
  }

  /**
   * Create a runtime with async initialization (required for Postgres).
   * Prefer this over `new TuttiRuntime()` when using a database-backed store.
   */
  static async create(
    score: ScoreConfig,
    options: TuttiRuntimeOptions = {},
  ): Promise<TuttiRuntime> {
    const runtime = new TuttiRuntime(score, options);
    if (runtime._sessions instanceof PostgresSessionStore) {
      await runtime._sessions.initialize();
    }
    return runtime;
  }

  /** Underlying session store — exposed so CLI flows like `resume` can seed
   *  a session by the id stored in a checkpoint before calling `run()`. */
  get sessions(): SessionStore {
    return this._sessions;
  }

  /**
   * Build the runtime's {@link TrajectoryObserver}, when the score
   * opts in via `skills.enabled`. Returns `undefined` when skills are
   * disabled OR when enabled but no `skillStore` was supplied — the
   * latter is logged at info level so operators see why observation
   * is silently skipped. A future iteration may lazy-import
   * `@tuttiai/skills` to construct an `InMemorySkillStore` here, but
   * @tuttiai/types staying zero-runtime-dep means the import has to
   * stay out of `runtime.ts`'s eager path.
   */
  private static createTrajectoryObserver(
    score: ScoreConfig,
    options: TuttiRuntimeOptions,
    events: EventBus,
  ): TrajectoryObserver | undefined {
    if (!score.skills?.enabled) return undefined;
    if (!options.skillStore) {
      logger.info(
        { agents: Object.keys(score.agents) },
        "score.skills.enabled is true but no skillStore was supplied — trajectory observation skipped. Pass an InMemorySkillStore (or persistent store) via TuttiRuntimeOptions.skillStore.",
      );
      return undefined;
    }
    const proposer = new SkillProposer({
      store: options.skillStore,
      llm: score.provider,
      ...(score.skills.auto_propose_threshold !== undefined
        ? { autoProposeThreshold: score.skills.auto_propose_threshold }
        : {}),
      events,
    });
    return new TrajectoryObserver({
      store: options.skillStore,
      events,
      proposer,
    });
  }

  /**
   * Build the runtime's {@link SkillExecutor}, when the score opts in
   * via `skills.enabled`. Pairs with
   * {@link TuttiRuntime.createTrajectoryObserver} — same gate, same
   * lazy-import constraint. Returns `undefined` when skills are
   * disabled or no `skillStore` was supplied; the runner then skips
   * skill-tool aggregation entirely.
   */
  private static createSkillExecutor(
    score: ScoreConfig,
    options: TuttiRuntimeOptions,
    events: EventBus,
  ): SkillExecutor | undefined {
    if (!score.skills?.enabled) return undefined;
    if (!options.skillStore) return undefined;
    return new SkillExecutor({
      store: options.skillStore,
      llm: score.provider,
      events,
    });
  }

  private static createStore(score: ScoreConfig): SessionStore {
    const memory = score.memory;
    if (!memory || memory.provider === "in-memory") {
      return new InMemorySessionStore();
    }
    if (memory.provider === "postgres") {
      const url = memory.url ?? SecretsManager.optional("DATABASE_URL");
      if (!url) {
        throw new ScoreValidationError(
          "PostgreSQL session store requires a connection URL.\n" +
          "Set memory.url in your score, or DATABASE_URL in your .env file.",
          { field: "memory.url" },
        );
      }
      return new PostgresSessionStore(url);
    }
    throw new ScoreValidationError(
      `Unsupported memory provider: "${memory.provider}".\n` +
      `Supported: "in-memory", "postgres"`,
      { field: "memory.provider", value: memory.provider },
    );
  }

  /** The score configuration this runtime was created with. */
  get score(): ScoreConfig {
    return this._score;
  }

  /**
   * Run an agent by name with the given user input.
   *
   * @param agent_name - Agent key from the score's `agents` map.
   * @param input - End-user message / prompt.
   * @param session_id - Optional session to continue. Same semantics as
   *   `options.session_id` (positional arg wins on conflict, kept for
   *   back-compat).
   * @param options - Additional run-level options, including `user_id`
   *   which triggers user-memory fetch + inject at run start.
   */
  async run(
    agent_name: string,
    input: string,
    session_id?: string,
    options?: AgentRunOptions,
  ): Promise<AgentResult> {
    const agentMap = new Map(Object.entries(this._score.agents));
    const agent = agentMap.get(agent_name);
    if (!agent) {
      throw new AgentNotFoundError(agent_name, Object.keys(this._score.agents));
    }

    // Enforce voice permissions
    const granted = agent.permissions ?? [];
    for (const voice of agent.voices) {
      PermissionGuard.check(voice, granted);
      PermissionGuard.warn(voice);
    }

    // Apply default model if agent doesn't specify one
    const resolvedAgent = agent.model
      ? agent
      : { ...agent, model: this._score.default_model ?? DEFAULT_MODEL };

    return this._runner.run(resolvedAgent, input, session_id, options);
  }

  /**
   * Pre-register a user-memory store for an agent so callers can inject
   * a custom store (e.g. a wrapper that adds metrics) without going
   * through the per-agent `createUserMemoryStore` factory. Forwards to
   * the underlying {@link AgentRunner.setUserMemoryStore}.
   */
  setUserMemoryStore(agent_name: string, store: UserMemoryStore): void {
    this._runner.setUserMemoryStore(agent_name, store);
  }

  /**
   * Pre-register a {@link UserModelStore} for an agent so callers can
   * inject a custom store (e.g. a Postgres-backed implementation) for
   * the dialectic user-model. Forwards to the underlying
   * {@link AgentRunner.setUserModelStore}.
   */
  setUserModelStore(agent_name: string, store: UserModelStore): void {
    this._runner.setUserModelStore(agent_name, store);
  }

  /**
   * Approve or deny a pending interrupt. Forwards to the underlying
   * {@link AgentRunner.resolveInterrupt}. Requires that the runtime was
   * constructed with `options.interruptStore`.
   *
   * Idempotent: resolving an already-resolved interrupt returns the
   * existing record without side-effects.
   *
   * When no run in this process waits on the interrupt (the process that
   * paused it was restarted, or the run's caller went away while the stores
   * are durable), resolving it moves it out of `"pending"` and then resumes
   * the run in the background from its pause checkpoint, if the runtime has
   * a `checkpointStore`: approved calls run, a denial ends the run with
   * {@link InterruptDeniedError}, and calls that had already finished are not
   * run again. The resumed run's output lands in its session. A session is
   * resumed at most once at a time in a process. When several runtimes share
   * the stores, only the one that wins the store's `claimResume` acts on a
   * resolution (a live run goes on, or the paused run is resumed); the others
   * stand down, so a tool is never run twice for one approval. A live run
   * that stands down rejects with {@link RunAbortedError}, and its pause is kept.
   *
   * @param interrupt_id - Id from the `interrupt:requested` event payload.
   * @param status - `"approved"` resumes the tool call; `"denied"`
   *   throws {@link InterruptDeniedError} into the run.
   * @param options - Optional metadata: `resolved_by` (reviewer id),
   *   `denial_reason` (free-text, appears in the thrown error message).
   */
  async resolveInterrupt(
    interrupt_id: string,
    status: "approved" | "denied",
    options?: { resolved_by?: string; denial_reason?: string },
  ): Promise<InterruptRequest> {
    const live = hasWaiter(this._runner, interrupt_id);
    const before = live || !this.interruptStore ? null : await this.interruptStore.get(interrupt_id);
    const resolved = await this._runner.resolveInterrupt(interrupt_id, status, options);
    if (before?.status === "pending" && this.interruptStore) {
      void resumePausedRun(
        {
          owner: this._runner,
          sessions: this._sessions,
          checkpoints: this._checkpoints,
          interrupts: this.interruptStore,
          agents: Object.keys(this._score.agents),
          run: (agent, session_id) => this.run(agent, "", session_id),
          parseArgs: scoreArgsParser(this._score),
        },
        resolved,
      );
    }
    return resolved;
  }

  /**
   * Provide an answer to a pending human-in-the-loop request.
   * Call this when a `hitl:requested` event fires to resume the agent.
   */
  answer(sessionId: string, answer: string): void {
    this._runner.answer(sessionId, answer);
  }

  /** Retrieve an existing session. */
  getSession(id: string): Session | undefined {
    return this._sessions.get(id);
  }

  /**
   * Retrieve an existing session the way a run resolves one: from the
   * store's `get`, or else from its `load` when it has one, so a session a
   * durable store kept across a restart is found.
   *
   * @param id - The session id.
   * @returns The session, or `undefined` when the store holds none by that id.
   *
   * @example
   * const session = await runtime.loadSession(session_id);
   */
  async loadSession(id: string): Promise<Session | undefined> {
    return this._sessions.get(id) ?? (await this._sessions.load?.(id));
  }
}
