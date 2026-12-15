import { z } from "zod";

const NamedSchema = z.object({ name: z.string() });
const StateSchema = z.object({ name: z.string(), type: z.string() });
const LabelsSchema = z.object({ nodes: z.array(NamedSchema) });
const nodes = <T extends z.ZodTypeAny>(item: T): z.ZodObject<{ nodes: z.ZodArray<T> }> => z.object({ nodes: z.array(item) });

/** An issue as the search and list queries answer it. */
export const IssueCardSchema = z.object({
  identifier: z.string(),
  title: z.string(),
  url: z.string(),
  updatedAt: z.string(),
  state: StateSchema,
  labels: LabelsSchema,
});
export type IssueCard = z.infer<typeof IssueCardSchema>;

/** The answer to `searchIssues` and to `issues`: both are a page of cards. */
export const SearchAnswerSchema = z.union([
  z.object({ searchIssues: nodes(IssueCardSchema) }).transform((a) => a.searchIssues.nodes),
  z.object({ issues: nodes(IssueCardSchema) }).transform((a) => a.issues.nodes),
]);

/** One issue in full. */
export const IssueDetailSchema = z.object({
  issue: z.object({
    identifier: z.string(),
    title: z.string(),
    description: z.string().nullable(),
    url: z.string(),
    createdAt: z.string(),
    updatedAt: z.string(),
    priority: z.number(),
    state: StateSchema,
    labels: LabelsSchema,
    assignee: z.object({ name: z.string(), displayName: z.string() }).nullable(),
    team: z.object({ key: z.string(), name: z.string() }),
    attachments: nodes(z.object({ title: z.string(), subtitle: z.string().nullable(), url: z.string() })),
    comments: nodes(z.object({ body: z.string(), createdAt: z.string(), user: NamedSchema.nullable() })),
  }),
});

/** The UUID and team key behind an issue reference. */
export const ResolvedIssueSchema = z.object({ issue: z.object({ id: z.string(), identifier: z.string(), team: z.object({ key: z.string() }) }) });

/** Teams matching a key. */
export const TeamsSchema = z.object({ teams: nodes(z.object({ id: z.string(), key: z.string() })) });

/** Labels with their ids and owning team (null for a workspace label). */
export const LabelsAnswerSchema = z.object({
  issueLabels: nodes(z.object({ id: z.string(), name: z.string(), team: z.object({ key: z.string() }).nullable() })),
});

/** A team's workflow states. */
export const StatesSchema = z.object({
  workflowStates: nodes(z.object({ id: z.string(), name: z.string(), type: z.string(), position: z.number() })),
});

/** Users matching a reference. */
export const UsersSchema = z.object({ users: nodes(z.object({ id: z.string(), name: z.string() })) });

/** Projects matching a name. */
export const ProjectsSchema = z.object({ projects: nodes(z.object({ id: z.string(), name: z.string() })) });

/** The answer to `issueCreate` and `issueUpdate`. */
export const IssueMutationSchema = z.union([
  z.object({ issueCreate: z.object({ success: z.boolean(), issue: z.object({ identifier: z.string(), url: z.string() }).nullable() }) }).transform((a) => a.issueCreate),
  z.object({ issueUpdate: z.object({ success: z.boolean(), issue: z.object({ identifier: z.string(), url: z.string() }).nullable() }) }).transform((a) => a.issueUpdate),
]);

/** The answer to `commentCreate`. */
export const CommentMutationSchema = z.object({
  commentCreate: z.object({ success: z.boolean(), comment: z.object({ id: z.string(), url: z.string() }).nullable() }),
});

/** The answer to `attachmentCreate`. */
export const AttachmentMutationSchema = z.object({
  attachmentCreate: z.object({ success: z.boolean(), attachment: z.object({ id: z.string(), title: z.string(), url: z.string() }).nullable() }),
});

/** The answer to `fileUpload`. */
export const FileUploadSchema = z.object({
  fileUpload: z.object({
    success: z.boolean(),
    uploadFile: z.object({ uploadUrl: z.string(), assetUrl: z.string(), headers: z.array(z.object({ key: z.string(), value: z.string() })) }).nullable(),
  }),
});
