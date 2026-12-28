import axios from 'axios';
import type { GitHubAuditCheck, GitHubRepoAuditResult } from './types';

export function parseGitHubRepoUrl(rawUrl: string): { owner: string; repo: string } | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.hostname !== 'github.com' && parsed.hostname !== 'www.github.com') return null;
    if (parsed.username || parsed.password) return null;
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length < 2) return null;
    const owner = segments[0];
    const repo = segments[1].replace(/\.git$/i, '');
    if (!/^[a-zA-Z0-9._-]+$/.test(owner) || !/^[a-zA-Z0-9._-]+$/.test(repo)) return null;
    return { owner, repo };
  } catch {
    return null;
  }
}

export async function auditGitHubRepository(rawUrl: string): Promise<GitHubRepoAuditResult> {
  const parsed = parseGitHubRepoUrl(rawUrl);
  if (!parsed) {
    return {
      repositoryUrl: rawUrl,
      owner: '',
      repo: '',
      accessible: false,
      checks: [
        {
          check: 'Valid GitHub Repository URL',
          status: 'failed',
          details: 'Only public https://github.com/<owner>/<repo> URLs are supported.',
        },
      ],
    };
  }

  const { owner, repo } = parsed;
  const normalizedUrl = `https://github.com/${owner}/${repo}`;
  const token = process.env.GITHUB_TOKEN?.trim();
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'HackRadar-Submission-Auditor',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const checks: GitHubAuditCheck[] = [];

  try {
    const repoRes = await axios.get<{
      private: boolean;
      description: string | null;
      license: { spdx_id?: string; name?: string } | null;
      default_branch: string;
    }>(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, {
      headers,
      timeout: 8000,
    });

    checks.push({
      check: 'Repository Accessibility',
      status: 'passed',
      details: `Public repository ${owner}/${repo} is accessible (default branch: ${repoRes.data.default_branch}).`,
    });

    checks.push({
      check: 'Project Description',
      status: repoRes.data.description ? 'passed' : 'failed',
      details: repoRes.data.description
        ? `Description present: "${repoRes.data.description.slice(0, 120)}"`
        : 'Repository is missing a short description.',
    });

    checks.push({
      check: 'License File',
      status: repoRes.data.license?.spdx_id ? 'passed' : 'unverified',
      details: repoRes.data.license?.spdx_id
        ? `Detected license: ${repoRes.data.license.spdx_id}.`
        : 'No license detected by GitHub metadata.',
    });

    try {
      await axios.get(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/readme`, {
        headers,
        timeout: 8000,
      });
      checks.push({
        check: 'README Existence',
        status: 'passed',
        details: 'README file is present in the repository.',
      });
    } catch {
      checks.push({
        check: 'README Existence',
        status: 'failed',
        details: 'No README file found at the repository root.',
      });
    }

    return { repositoryUrl: normalizedUrl, owner, repo, accessible: true, checks };
  } catch (err: unknown) {
    const status = axios.isAxiosError(err) ? err.response?.status : undefined;
    if (status === 404) {
      checks.push({
        check: 'Repository Accessibility',
        status: 'failed',
        details: `Repository ${owner}/${repo} was not found or is private.`,
      });
    } else if (status === 403 || status === 429) {
      checks.push({
        check: 'Repository Accessibility',
        status: 'unverified',
        details: 'GitHub API rate limit reached. Please retry later.',
      });
    } else {
      checks.push({
        check: 'Repository Accessibility',
        status: 'unverified',
        details: 'Unable to reach GitHub API right now.',
      });
    }
    return { repositoryUrl: normalizedUrl, owner, repo, accessible: false, checks };
  }
}
