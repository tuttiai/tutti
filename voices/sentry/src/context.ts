import type { SentryClient } from "./client.js";
import { ProjectListSchema } from "./utils/schemas.js";

/** Which Sentry projects the voice may touch. */
export interface ProjectScope {
  /** Whether a project may be read. An unknown project is refused when a list is set. */
  allows(slug: string): boolean;
  /** The sentence for a project outside the list. */
  refusal(slug: string): string;
  /** The allowed slugs, or undefined when every project is reachable. */
  readonly list: readonly string[] | undefined;
}

/** What every tool shares: the client, the organisation, the scope and the caps. */
export interface SentryContext {
  readonly client: SentryClient;
  readonly org: string;
  readonly scope: ProjectScope;
  /** The default environment for `search_issues`. */
  readonly environment: string | undefined;
  /** The most characters one result holds. */
  readonly maxChars: number;
  /** Turn project slugs into the numeric ids Sentry's `project` filter takes. */
  resolveProjects(slugs: readonly string[]): Promise<ProjectIdsResult>;
}

/** Project ids for some slugs, or the sentence to hand the model instead. */
export type ProjectIdsResult = { readonly ok: true; readonly ids: readonly string[] } | { readonly ok: false; readonly message: string };

/**
 * The scope for an optional list of project slugs.
 *
 * @param projects - The `projects` option. Undefined means every project the token can see.
 * @returns The scope.
 *
 * @example
 * createScope(["es-api"]).allows("storefront"); // false
 */
export function createScope(projects: readonly string[] | undefined): ProjectScope {
  if (projects === undefined) {
    return { allows: () => true, refusal: () => "", list: undefined };
  }
  const allowed = new Set(projects.map((slug) => slug.toLowerCase()));
  const list = projects.join(", ");
  return {
    allows: (slug) => allowed.has(slug.toLowerCase()),
    refusal: (slug) => `This voice is limited to the Sentry project${projects.length === 1 ? "" : "s"} ${list}, so project ${slug} is refused.`,
    list: projects,
  };
}

/**
 * A resolver from project slugs to numeric ids that asks Sentry once and remembers the answer
 * for the life of the voice. Sentry's `project` filter takes ids, not slugs.
 *
 * @param client - The Sentry client.
 * @param org - The organisation slug.
 * @returns The resolver.
 */
export function createProjectResolver(client: SentryClient, org: string): SentryContext["resolveProjects"] {
  let known: Map<string, string> | undefined;

  async function load(): Promise<string | undefined> {
    const params = new URLSearchParams({ per_page: "100" });
    const answer = await client.get({ path: `/organizations/${encodeURIComponent(org)}/projects/`, query: params, what: "the project list" }, ProjectListSchema);
    if (!answer.ok) return answer.message;
    known = new Map(answer.data.map((project) => [project.slug.toLowerCase(), project.id]));
    return undefined;
  }

  return async (slugs) => {
    if (known === undefined) {
      const failed = await load();
      if (failed !== undefined) return { ok: false, message: failed };
    }
    const ids: string[] = [];
    for (const slug of slugs) {
      const id = known?.get(slug.toLowerCase());
      if (id === undefined) return { ok: false, message: `Sentry has no project ${slug} that this token can see. Check the slug, which is the lowercase name in the project's URL.` };
      ids.push(id);
    }
    return { ok: true, ids };
  };
}
