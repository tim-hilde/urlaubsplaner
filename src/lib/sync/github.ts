import { base64ToBytes, bytesToBase64 } from './base64';

export const SYNC_FILE_PATH = 'urlaubsplaner.enc.json';

export type GitHubErrorKind = 'unauthorized' | 'repo-not-found' | 'conflict' | 'http';

export class GitHubError extends Error {
  kind: GitHubErrorKind;
  status: number;

  constructor(kind: GitHubErrorKind, status: number) {
    super(`GitHub ${kind} (${status})`);
    this.name = 'GitHubError';
    this.kind = kind;
    this.status = status;
  }
}

export interface RemoteFile {
  sha: string;
  content: unknown;
}

const API = 'https://api.github.com/repos/';

function headers(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

function commonError(response: Response): GitHubError | null {
  const { status } = response;
  if (status === 401) return new GitHubError('unauthorized', status);
  if (status === 403) {
    const rateLimited = response.headers.get('x-ratelimit-remaining') === '0';
    return new GitHubError(rateLimited ? 'http' : 'unauthorized', status);
  }
  return null;
}

export async function getSyncFile(repo: string, token: string): Promise<RemoteFile | null> {
  const response = await fetch(`${API}${repo}/contents/${SYNC_FILE_PATH}?_=${Date.now()}`, {
    headers: headers(token),
  });
  if (response.ok) {
    const body = await response.json();
    return { sha: body.sha, content: JSON.parse(new TextDecoder().decode(base64ToBytes(body.content.replace(/\s/g, '')))) };
  }
  const error = commonError(response);
  if (error) throw error;
  if (response.status === 404) {
    const repoResponse = await fetch(`${API}${repo}?_=${Date.now()}`, { headers: headers(token) });
    if (repoResponse.ok) return null;
    throw commonError(repoResponse) ?? new GitHubError(repoResponse.status === 404 ? 'repo-not-found' : 'http', repoResponse.status);
  }
  throw new GitHubError('http', response.status);
}

export async function putSyncFile(
  repo: string,
  token: string,
  content: unknown,
  sha: string | null,
): Promise<string> {
  const body: Record<string, string> = {
    message: 'Urlaubsplaner-Sync',
    content: bytesToBase64(new TextEncoder().encode(JSON.stringify(content))),
  };
  if (sha !== null) body.sha = sha;
  const response = await fetch(`${API}${repo}/contents/${SYNC_FILE_PATH}`, {
    method: 'PUT',
    headers: headers(token),
    body: JSON.stringify(body),
  });
  if (response.ok) {
    const result = await response.json();
    return result.content.sha;
  }
  const error = commonError(response);
  if (error) throw error;
  if (response.status === 404) throw new GitHubError('repo-not-found', 404);
  if (response.status === 409 || response.status === 422) throw new GitHubError('conflict', response.status);
  throw new GitHubError('http', response.status);
}
