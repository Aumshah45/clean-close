import api from '@forge/api';
import { unlessAuth } from './jira.js';

/**
 * Teamwork Graph reads. The graph only answers as the signed-in user (there is
 * no asApp), so these run inside user-triggered resolvers. A scope the admin
 * hasn't granted returns an empty result rather than an error.
 *
 * Operation names must look like `company_operation`.
 */

const DEPLOYMENTS = `query cleanclose_workItemDeployments($id: ID!) {
  jiraWorkItemLinkedExternalDeployments(id: $id, first: 25) {
    edges { node { ... on ExternalDeployment {
      id displayName state createdAt lastUpdatedAt url
      environment { displayName type }
      author { id name }
    } } }
  }
}`;

const PULL_REQUESTS = `query cleanclose_workItemPullRequests($id: ID!) {
  jiraWorkItemLinkedExternalPullRequests(id: $id, first: 25) {
    edges { node { ... on ExternalPullRequest {
      id title status createdAt lastUpdatedAt url
      author { id name }
      reviewers { approvalStatus user { id name } }
    } } }
  }
}`;

// Builds come only through the general development-artifacts field.
const BUILDS = `query cleanclose_workItemBuilds($id: ID!) {
  jiraWorkItemDevelopmentArtifacts(id: $id, first: 25) {
    edges { node { __typename ... on ExternalBuild {
      id displayName state createdAt lastUpdatedAt url
    } } }
  }
}`;

/** Jira work item ARI, the ID format the graph expects. */
export const workItemAri = (cloudId, issueId) => `ari:cloud:jira:${cloudId}:issue/${issueId}`;

// The graph intermittently rejects reads with this error on some sites; retrying succeeds.
const TRANSIENT = /not permitted to query this organization|temporarily unavailable/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function query(cloudId, gql, variables, operationName, attempts = 4) {
  for (let attempt = 1; ; attempt += 1) {
    const response = await api
      .asUser()
      .requestTeamworkGraph(gql, variables, operationName, undefined, {
        'X-Query-Context': `ari:cloud:platform::site/${cloudId}`,
      });
    const body = await response.json();
    if (!body.errors?.length) return body.data;
    const message = body.errors.map((e) => e.message).join('; ');
    if (attempt < attempts && TRANSIENT.test(message)) {
      await sleep(250 * 2 ** (attempt - 1));
      continue;
    }
    throw new Error(`Teamwork Graph: ${message}`);
  }
}

const nodes = (connection) => (connection?.edges ?? []).map((e) => e.node).filter(Boolean);

/** Deployments, pull requests and builds linked to one work item. */
export async function engineeringForWorkItem(cloudId, issueId) {
  const id = workItemAri(cloudId, issueId);
  const [deps, prs, arts] = await Promise.all([
    query(cloudId, DEPLOYMENTS, { id }, 'cleanclose_workItemDeployments'),
    query(cloudId, PULL_REQUESTS, { id }, 'cleanclose_workItemPullRequests'),
    query(cloudId, BUILDS, { id }, 'cleanclose_workItemBuilds').catch(unlessAuth(null)), // builds are optional evidence
  ]);
  return {
    deployments: nodes(deps?.jiraWorkItemLinkedExternalDeployments),
    pullRequests: nodes(prs?.jiraWorkItemLinkedExternalPullRequests),
    builds: nodes(arts?.jiraWorkItemDevelopmentArtifacts).filter((n) => n.__typename === 'ExternalBuild'),
  };
}
