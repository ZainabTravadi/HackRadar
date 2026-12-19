import axios from 'axios';
import type { GitHubAnalysisPreview } from './types';
import { extractGitHubUsername } from './validation';

const GITHUB_API_BASE = 'https://api.github.com';

interface GitHubUserResponse {
  login: string;
  html_url: string;
  name: string | null;
  avatar_url: string | null;
  bio: string | null;
  public_repos: number;
}

interface GitHubRepoResponse {
  name: string;
  description: string | null;
  language: string | null;
  stargazers_count: number;
  html_url: string;
  topics?: string[];
  fork: boolean;
}

export class GitHubIntegrationError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 502) {
    super(message);
    this.name = 'GitHubIntegrationError';
    this.statusCode = statusCode;
  }
}

export async function analyzeGitHubProfile(input: string): Promise<GitHubAnalysisPreview> {
  const username = extractGitHubUsername(input);
  if (!username) {
    throw new GitHubIntegrationError('Invalid GitHub username or profile URL.', 400);
  }

  const token = process.env.GITHUB_TOKEN?.trim();
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'HackRadar-Team-Compatibility-Engine',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const [userRes, reposRes] = await Promise.all([
      axios.get<GitHubUserResponse>(`${GITHUB_API_BASE}/users/${encodeURIComponent(username)}`, {
        headers,
        timeout: 8000,
      }),
      axios.get<GitHubRepoResponse[]>(
        `${GITHUB_API_BASE}/users/${encodeURIComponent(username)}/repos?sort=updated&per_page=30`,
        { headers, timeout: 8000 }
      ),
    ]);

    const user = userRes.data;
    const repos = Array.isArray(reposRes.data) ? reposRes.data.filter((r) => !r.fork) : [];

    const languageCounts = new Map<string, number>();
    const topicCounts = new Map<string, number>();

    for (const repo of repos) {
      if (repo.language) {
        languageCounts.set(repo.language, (languageCounts.get(repo.language) ?? 0) + 1);
      }
      if (Array.isArray(repo.topics)) {
        for (const topic of repo.topics) {
          topicCounts.set(topic, (topicCounts.get(topic) ?? 0) + 1);
        }
      }
    }

    const suggestedLanguages = [...languageCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([lang]) => lang);

    const suggestedTopics = [...topicCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([topic]) => topic);

    const notableProjects = repos
      .slice()
      .sort((a, b) => (b.stargazers_count || 0) - (a.stargazers_count || 0))
      .slice(0, 5)
      .map((repo) => ({
        name: repo.name,
        description: repo.description,
        language: repo.language,
        stars: repo.stargazers_count || 0,
        url: repo.html_url,
        topics: Array.isArray(repo.topics) ? repo.topics.slice(0, 6) : [],
      }));

    const summaryParts: string[] = [];
    summaryParts.push(`${user.login} has ${user.public_repos} public repositories on GitHub.`);
    if (suggestedLanguages.length > 0) {
      summaryParts.push(`Frequently used languages in recent non-fork repos: ${suggestedLanguages.slice(0, 5).join(', ')}.`);
    }
    if (suggestedTopics.length > 0) {
      summaryParts.push(`Common repository topics: ${suggestedTopics.slice(0, 5).join(', ')}.`);
    }

    return {
      username: user.login,
      profileUrl: user.html_url,
      displayName: user.name,
      avatarUrl: user.avatar_url,
      bio: user.bio,
      publicReposCount: user.public_repos,
      suggestedLanguages,
      suggestedTopics,
      notableProjects,
      summary: summaryParts.join(' '),
      note: 'Review and confirm imported skills before saving. Repository language counts are only a signal and do not represent complete expertise.',
    };
  } catch (err: unknown) {
    if (axios.isAxiosError(err)) {
      const status = err.response?.status;
      if (status === 404) {
        throw new GitHubIntegrationError(`GitHub user "${username}" was not found.`, 404);
      }
      if (status === 403 || status === 429) {
        throw new GitHubIntegrationError('GitHub API rate limit reached. Please try again later or enter skills manually.', 429);
      }
      throw new GitHubIntegrationError('Unable to reach GitHub API right now. Please try again later.', 502);
    }
    throw new GitHubIntegrationError('Unexpected error while analyzing GitHub profile.', 502);
  }
}
