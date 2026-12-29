/**
 * The GraphQL documents the voice sends. Every field and argument here is in Linear's public
 * schema (github.com/linear/linear, packages/sdk/src/schema.graphql).
 */

const CARD = "identifier title url updatedAt state { name type } labels { nodes { name } }";

/** Keyword search, ranked by relevance; `searchIssues` requires a term. */
export const SEARCH_ISSUES = `query SearchIssues($term: String!, $first: Int!, $filter: IssueFilter) {
  searchIssues(term: $term, first: $first, filter: $filter) { nodes { ${CARD} } }
}`;

/** Filter-only listing, newest update first, for a search with no keyword. */
export const LIST_ISSUES = `query ListIssues($first: Int!, $filter: IssueFilter) {
  issues(first: $first, filter: $filter, orderBy: updatedAt) { nodes { ${CARD} } }
}`;

/** One issue in full. `id` is a UUID or an identifier such as PAT-123. */
export const GET_ISSUE = `query GetIssue($id: String!, $comments: Int!) {
  issue(id: $id) {
    identifier title description url createdAt updatedAt priority
    state { name type }
    labels { nodes { name } }
    assignee { name displayName }
    team { key name }
    attachments(first: 20) { nodes { title subtitle url } }
    comments(first: $comments, orderBy: createdAt) { nodes { body createdAt user { name } } }
  }
}`;

/** An issue's UUID and team key, from either form of reference. */
export const RESOLVE_ISSUE = `query ResolveIssue($id: String!) { issue(id: $id) { id identifier team { key } } }`;

/** A team's UUID from its key. */
export const RESOLVE_TEAM = `query ResolveTeam($key: String!) {
  teams(first: 1, filter: { key: { eqIgnoreCase: $key } }) { nodes { id key } }
}`;

/** The labels a team can use: its own and the workspace's. */
export const TEAM_LABELS = `query TeamLabels($key: String!) {
  issueLabels(first: 250, filter: { or: [{ team: { key: { eqIgnoreCase: $key } } }, { team: { null: true } }] }) {
    nodes { id name team { key } }
  }
}`;

/** Every label in the workspace, team labels included. */
export const ALL_LABELS = `query AllLabels { issueLabels(first: 250) { nodes { id name team { key } } } }`;

/** A team's workflow states. */
export const TEAM_STATES = `query TeamStates($key: String!) {
  workflowStates(first: 100, filter: { team: { key: { eqIgnoreCase: $key } } }) { nodes { id name type position } }
}`;

/** A user by email, name or display name. */
export const FIND_USER = `query FindUser($ref: String!) {
  users(first: 5, filter: { or: [{ email: { eqIgnoreCase: $ref } }, { name: { eqIgnoreCase: $ref } }, { displayName: { eqIgnoreCase: $ref } }] }) {
    nodes { id name }
  }
}`;

/** A project by name. */
export const FIND_PROJECT = `query FindProject($name: String!) {
  projects(first: 5, filter: { name: { eqIgnoreCase: $name } }) { nodes { id name } }
}`;

/** File a new issue. */
export const CREATE_ISSUE = `mutation CreateIssue($input: IssueCreateInput!) {
  issueCreate(input: $input) { success issue { identifier url } }
}`;

/** Change an issue. */
export const UPDATE_ISSUE = `mutation UpdateIssue($id: String!, $input: IssueUpdateInput!) {
  issueUpdate(id: $id, input: $input) { success issue { identifier url } }
}`;

/** Comment on an issue. */
export const CREATE_COMMENT = `mutation CreateComment($input: CommentCreateInput!) {
  commentCreate(input: $input) { success comment { id url } }
}`;

/** Link a URL to an issue. */
export const CREATE_ATTACHMENT = `mutation CreateAttachment($input: AttachmentCreateInput!) {
  attachmentCreate(input: $input) { success attachment { id title url } }
}`;

/** Ask for a signed upload URL. */
export const FILE_UPLOAD = `mutation FileUpload($contentType: String!, $filename: String!, $size: Int!) {
  fileUpload(contentType: $contentType, filename: $filename, size: $size) {
    success
    uploadFile { uploadUrl assetUrl headers { key value } }
  }
}`;
