import { z } from "zod";

/**
 * The parts of Sentry's answers the voice reads. Every object passes unknown keys through and
 * most fields are optional or nullable, because the shapes vary across Sentry versions and the
 * voice must keep working when a field it does not read appears or disappears. Nothing here is
 * shown as it arrives: the tools pick fields and shorten them.
 */

const ProjectRefSchema = z.object({ id: z.union([z.string(), z.number()]).transform(String), slug: z.string(), name: z.string().nullish() }).passthrough();

/** GET /api/0/organizations/{org}/projects/ */
export const ProjectListSchema = z.array(ProjectRefSchema);

const ReleaseRefSchema = z.object({ version: z.string() }).passthrough();

/** One issue, as the list and the detail endpoints give it. */
export const IssueSchema = z
  .object({
    id: z.union([z.string(), z.number()]).transform(String),
    shortId: z.string().nullish(),
    title: z.string().nullish(),
    culprit: z.string().nullish(),
    permalink: z.string().nullish(),
    level: z.string().nullish(),
    status: z.string().nullish(),
    substatus: z.string().nullish(),
    priority: z.string().nullish(),
    count: z.union([z.string(), z.number()]).nullish(),
    userCount: z.number().nullish(),
    firstSeen: z.string().nullish(),
    lastSeen: z.string().nullish(),
    project: ProjectRefSchema,
    firstRelease: ReleaseRefSchema.nullish(),
    lastRelease: ReleaseRefSchema.nullish(),
    stats: z.record(z.string(), z.array(z.tuple([z.number(), z.number()]).rest(z.unknown()))).nullish(),
  })
  .passthrough();

/** One issue. */
export type SentryIssue = z.infer<typeof IssueSchema>;

/** GET /api/0/organizations/{org}/issues/ */
export const IssueListSchema = z.array(IssueSchema);

/** GET /api/0/organizations/{org}/shortids/{short_id}/ */
export const ShortIdSchema = z.object({ groupId: z.union([z.string(), z.number()]).transform(String) }).passthrough();

const TagValueSchema = z.object({ value: z.string().nullish(), name: z.string().nullish(), count: z.number().nullish(), lastSeen: z.string().nullish() }).passthrough();

/** GET /api/0/organizations/{org}/issues/{id}/tags/{key}/values/ */
export const TagValueListSchema = z.array(TagValueSchema);

/** GET /api/0/organizations/{org}/issues/{id}/tags/ */
export const TagSummaryListSchema = z.array(z.object({ key: z.string(), topValues: z.array(TagValueSchema).nullish() }).passthrough());

const EventTagSchema = z.object({ key: z.string(), value: z.string().nullish() }).passthrough();

/** One event in an issue's event list. */
const EventListItemSchema = z
  .object({
    id: z.string(),
    eventID: z.string().nullish(),
    message: z.string().nullish(),
    title: z.string().nullish(),
    dateCreated: z.string().nullish(),
    tags: z.array(EventTagSchema).nullish(),
  })
  .passthrough();

/** GET /api/0/organizations/{org}/issues/{id}/events/ */
export const EventListSchema = z.array(EventListItemSchema);

/** One event from the list. */
export type SentryEventListItem = z.infer<typeof EventListItemSchema>;

/** GET /api/0/organizations/{org}/issues/{id}/events/{event}/ */
export const EventSchema = z
  .object({
    id: z.string(),
    dateCreated: z.string().nullish(),
    message: z.string().nullish(),
    title: z.string().nullish(),
    tags: z.array(EventTagSchema).nullish(),
    entries: z.array(z.object({ type: z.string(), data: z.unknown() }).passthrough()).nullish(),
  })
  .passthrough();

/** One full event. */
export type SentryEvent = z.infer<typeof EventSchema>;

/** A stack frame, the parts the voice shows. */
export const FrameSchema = z
  .object({
    filename: z.string().nullish(),
    absPath: z.string().nullish(),
    module: z.string().nullish(),
    function: z.string().nullish(),
    lineNo: z.number().nullish(),
    inApp: z.boolean().nullish(),
    context: z.array(z.tuple([z.number(), z.string()]).rest(z.unknown())).nullish(),
  })
  .passthrough();

/** One stack frame. */
export type SentryFrame = z.infer<typeof FrameSchema>;

/** The `data` of an `exception` entry. */
export const ExceptionDataSchema = z.object({
  values: z.array(
    z
      .object({
        type: z.string().nullish(),
        value: z.string().nullish(),
        stacktrace: z.object({ frames: z.array(FrameSchema).nullish() }).passthrough().nullish(),
      })
      .passthrough(),
  ),
});

/** The `data` of a `breadcrumbs` entry. */
export const BreadcrumbsDataSchema = z.object({
  values: z.array(
    z
      .object({
        timestamp: z.string().nullish(),
        category: z.string().nullish(),
        level: z.string().nullish(),
        message: z.string().nullish(),
        data: z.record(z.string(), z.unknown()).nullish(),
      })
      .passthrough(),
  ),
});

/** The `data` of a `request` entry. */
export const RequestDataSchema = z.object({ url: z.string().nullish(), method: z.string().nullish() }).passthrough();

const DeployRefSchema = z.object({ environment: z.string().nullish(), dateFinished: z.string().nullish(), dateStarted: z.string().nullish() }).passthrough();

const ReleaseSchema = z
  .object({
    version: z.string(),
    dateCreated: z.string().nullish(),
    newGroups: z.number().nullish(),
    commitCount: z.number().nullish(),
    lastDeploy: DeployRefSchema.nullish(),
  })
  .passthrough();

/** One release. */
export type SentryRelease = z.infer<typeof ReleaseSchema>;

/** GET /api/0/organizations/{org}/releases/ */
export const ReleaseListSchema = z.array(ReleaseSchema);
