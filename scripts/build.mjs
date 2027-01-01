// Builds the whole profile: fetches from GitHub, draws assets/*.svg and writes README.md.
// Run: GITHUB_TOKEN=... node scripts/build.mjs   (Node built-ins only)
import { readdirSync, readFileSync, rmSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// ---------- fixed text, edit by hand ----------
export const ME = {
  login: 'youxufkhan',
  name: 'Yousuf Khan',
  headline: 'I make open-source tools for Linux, old car stereos and AI coding.',
  country: 'Pakistan',
  years: 9,
  // the first two get the large unit
  projects: [
    { repo: 'carozerra', name: 'Carozerra', url: 'https://carozerra.yousufkhan.uk/', urlText: 'Open it in your browser', text: 'Brings old Pioneer car-stereo animations back to life, in your browser or on a Linux desktop.' },
    { repo: 'preen', name: 'Preen', url: 'https://preen.yousufkhan.uk/', urlText: 'Read the guide', text: 'Cleans Linux and uninstalls apps with their leftovers. Shows everything before it removes anything.' },
    { repo: 'tokenplan', name: 'TokenPlan', text: 'Compares the prices of AI coding plans and APIs in four currencies.' },
    { repo: 'awesome-ai-coding', name: 'awesome-ai-coding', text: 'A curated list of AI coding tools, plugins and skills.' },
    { repo: 'always-pnpm', name: 'always-pnpm', text: 'Stops AI coding agents running npm in your pnpm repo.' },
    { repo: 'orca-agency-bots', name: 'Orca agency bots', text: 'Free Orca bots for 20 agency departments. They draft, you sign off.' },
  ],
  // copied from the "Clean" screenshot in Preen's own README (assets/screenshots/02-clean.png)
  preenExample: { total: '3.9 GB', rows: [['Chrome cache', 1100, '1.1 GB'], ['Gradle caches', 765.5, '765.5 MB'], ['Go build cache', 639.6, '639.6 MB'], ['Trash', 566.2, '566.2 MB'], ['pip cache', 440.4, '440.4 MB']] },
  stack: [
    ['Main', ['Node.js', 'TypeScript', 'NestJS', 'Express', 'Fastify', 'Go', 'Laravel', 'Angular']],
    ['Data', ['PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'Elasticsearch', 'RabbitMQ']],
    ['Running it', ['AWS', 'Azure', 'Docker', 'Linux', 'GitHub Actions', 'Grafana', 'Sentry']],
    ['Also building with', ['AI agents', 'Python', 'Kotlin', 'Rust', 'Terraform']],
  ],
  patreon: {
    url: 'https://www.patreon.com/c/youxufkhan',
    text: `I build open-source tools and share what I learn along the way. If any of my projects or guides have saved you time, consider supporting me on [Patreon](https://www.patreon.com/c/youxufkhan). It helps me spend more time writing code, maintaining projects, and putting out tutorials instead of chasing freelance hours.

- **\\$3/month:** Ongoing supporter. Helps fund development time.
- **\\$5 one-time:** Buy me a coffee. No commitment.

Every bit counts. Thanks for being here.`,
  },
  socials: [
    ['Website', 'https://yousufkhan.uk'],
    ['Gmail', 'mailto:m.youxuf@gmail.com'],
    ['LinkedIn', 'https://www.linkedin.com/in/yousufiqbalkhan/'],
    ['GitHub', 'https://www.github.com/youxufkhan'],
    ['Stack Overflow', 'https://www.stackoverflow.com/users/9066939/yousuf-khan'],
    ['Patreon', 'https://www.patreon.com/c/youxufkhan'],
  ],
  // merged pull requests: repos with at least this many stars, never these
  prMinStars: 100,
  prSkip: ['firstcontributions/first-contributions'],
  prMax: 6,
  languageSkip: ['HTML', 'CSS'],
};

// ---------- data ----------
const QUERY = `query($login:String!,$prs:String!,$after:String){
  user(login:$login){
    contributionsCollection{contributionCalendar{totalContributions weeks{firstDay contributionDays{date contributionCount}}}}
    repositories(first:100,ownerAffiliations:OWNER,isFork:false,privacy:PUBLIC,orderBy:{field:PUSHED_AT,direction:DESC}){
      nodes{name url pushedAt stargazerCount forkCount primaryLanguage{name} latestRelease{tagName} languages(first:20,orderBy:{field:SIZE,direction:DESC}){edges{size node{name}}}}
    }
  }
  search(type:ISSUE,query:$prs,first:100,after:$after){
    issueCount pageInfo{hasNextPage endCursor}
    nodes{...on PullRequest{number title url mergedAt repository{name nameWithOwner stargazerCount isPrivate}}}
  }
}`;

export async function request(token, variables, post = fetch) {
  const res = await post('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `bearer ${token}`, 'content-type': 'application/json', 'user-agent': 'profile-build' },
    body: JSON.stringify({ query: QUERY, variables }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw Error(`GitHub answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const body = await res.json();
  if (body.errors?.length) throw Error(`GitHub answered with errors: ${body.errors.map(e => e.message).join('; ')}`);
  if (!body.data?.user || !body.data.search) throw Error('GitHub answered without data');
  return body.data;
}

export async function load(token, post) {
  if (!token) throw Error('GITHUB_TOKEN is not set');
  const vars = { login: ME.login, prs: `is:pr is:merged is:public author:${ME.login} -user:${ME.login}` };
  const first = await request(token, vars, post), prs = [...first.search.nodes], count = first.search.issueCount;
  for (let page = first.search.pageInfo; page.hasNextPage;) {
    const next = (await request(token, { ...vars, after: page.endCursor }, post)).search;
    prs.push(...next.nodes); page = next.pageInfo;
  }
  if (prs.length < Math.min(count, 1000)) throw Error(`GitHub sent ${prs.length} of ${count} pull requests`);
  return { user: first.user, prs };
}

const need = (ok, why) => { if (!ok) throw Error(`Refusing to draw: ${why}`); };

// turns the raw answer into exactly what the drawing needs, or throws
export function shape({ user, prs }) {
  const cal = user.contributionsCollection?.contributionCalendar;
  need(cal?.weeks?.length >= 52, 'the contribution calendar is missing or short');
  const days = cal.weeks.flatMap(w => w.contributionDays.map(d => ({ date: d.date, n: d.contributionCount })));
  const sum = a => a.reduce((t, x) => t + x, 0), total = cal.totalContributions;
  need(total > 0, 'the yearly total is empty');
  // every column GitHub counts is drawn, so the bars always add up to the number on the display
  const weeks = cal.weeks.map(w => ({ start: w.firstDay, n: sum(w.contributionDays.map(d => d.contributionCount)) }));
  need(sum(weeks.map(w => w.n)) === total, `the days do not add up to the yearly total (${total})`);
  const best = weeks.reduce((a, w) => w.n > a.n ? w : a);
  const repos = user.repositories?.nodes ?? [];
  const projects = ME.projects.map(p => {
    const r = repos.find(x => x.name.toLowerCase() === p.repo);
    need(r, `the project ${p.repo} was not found`);
    return { ...p, repoUrl: r.url, full: `${ME.login}/${r.name}`, stars: r.stargazerCount, forks: r.forkCount, language: r.primaryLanguage?.name ?? '', version: r.latestRelease?.tagName ?? '' };
  });
  const size = new Map();
  for (const r of repos) for (const e of r.languages?.edges ?? []) if (!ME.languageSkip.includes(e.node.name)) size.set(e.node.name, (size.get(e.node.name) ?? 0) + e.size);
  const all = sum([...size.values()]), languages = [...size].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([name, n]) => ({ name, share: n / all }));
  need(languages.length, 'no languages came back');
  const merged = prs.filter(p => p?.mergedAt && !p.repository.isPrivate && p.repository.stargazerCount >= ME.prMinStars && !ME.prSkip.includes(p.repository.nameWithOwner.toLowerCase()))
    .sort((a, b) => b.repository.stargazerCount - a.repository.stargazerCount || b.mergedAt.localeCompare(a.mergedAt)).slice(0, ME.prMax)
    .map(p => ({ number: p.number, title: p.title, url: p.url, date: p.mergedAt.slice(0, 10), repo: p.repository.name, full: p.repository.nameWithOwner, stars: p.repository.stargazerCount }));
  need(merged.length, 'no merged pull requests came back');
  // the daily commit to this repository would always win, so it does not count as latest work
  const latest = repos.find(r => r.name !== ME.login);
  return { total, weeks, best, streak: streak(days), projects, languages, merged, latest: { name: latest.name, date: latest.pushedAt.slice(0, 10) } };
}

// days in a row up to today; a day that is not over yet does not break it
export function streak(days) {
  let i = days.length - 1, n = 0;
  if (i >= 0 && !days[i].n) i--;
  while (i >= 0 && days[i].n) { n++; i--; }
  return n;
}

export async function main(token = process.env.GITHUB_TOKEN, post = fetch) {
  const data = shape(await load(token, post));
  console.log(`total ${data.total} over ${data.weeks.length} weeks, streak ${data.streak}, merged: ${data.merged.map(p => `${p.full}#${p.number}`).join(', ')}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
