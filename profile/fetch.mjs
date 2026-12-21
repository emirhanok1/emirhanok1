// Reads public GitHub data into profile/data/github.json. Needs GITHUB_TOKEN.
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const dir = new URL('./', import.meta.url);
const config = JSON.parse(await readFile(new URL('config.json', dir), 'utf8'));

if (!process.env.GITHUB_TOKEN) {
  console.log('GITHUB_TOKEN is not set: skipping, cards will use sample data.');
} else {
  const query = `query($login: String!) {
    user(login: $login) {
      contributionsCollection {
        contributionCalendar { totalContributions weeks { contributionDays { date contributionCount weekday } } }
      }
      repositories(first: 100, ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false) {
        totalCount
        nodes { name languages(first: 20) { edges { size node { name } } } }
      }
    }
  }`;
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `bearer ${process.env.GITHUB_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables: { login: config.username } }),
  });
  const body = await res.json();
  if (!res.ok || body.errors) throw new Error(`GitHub API: ${res.status} ${JSON.stringify(body.errors ?? body)}`);

  const { contributionsCollection, repositories } = body.data.user;
  const languages = {};
  for (const repo of repositories.nodes) {
    if (config.ignoreRepos.includes(repo.name)) continue;
    for (const { size, node } of repo.languages.edges) {
      if (!config.ignoreLanguages.includes(node.name)) languages[node.name] = (languages[node.name] ?? 0) + size;
    }
  }
  const calendar = contributionsCollection.contributionCalendar;
  const data = {
    total: calendar.totalContributions,
    repos: repositories.totalCount,
    languages,
    weeks: calendar.weeks.map((w) => w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount, weekday: d.weekday }))),
  };
  await mkdir(new URL('data/', dir), { recursive: true });
  await writeFile(new URL('data/github.json', dir), JSON.stringify(data));
  console.log(`Fetched: ${data.total} contributions, ${data.repos} public repos.`);
}
