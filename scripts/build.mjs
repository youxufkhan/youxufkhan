// Builds the whole profile: fetches from GitHub, draws assets/*.svg and writes README.md.
// Run: GITHUB_TOKEN=... node scripts/build.mjs   (Node built-ins only)
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import * as draw from './draw.mjs';

// ---------- fixed text, edit by hand ----------
export const ME = {
  login: 'youxufkhan',
  name: 'Yousuf Khan',
  headline: 'I got tired of waiting for someone else to build it',
  country: 'Pakistan',
  years: 9,
  // the first two get the large unit, with a key to their own site
  projects: [
    { repo: 'carozerra', name: 'Carozerra', site: 'https://carozerra.yousufkhan.uk/', siteText: 'Open in your browser', siteIcon: 'browser', siteAlt: 'Open Carozerra in your browser', text: 'Brings old Pioneer car-stereo animations back to life, in your browser or on a Linux desktop.' },
    { repo: 'preen', name: 'Preen', site: 'https://preen.yousufkhan.uk/', siteText: 'Read the guide', siteIcon: 'book', siteAlt: 'Read the Preen guide', text: 'Cleans Linux and uninstalls apps with their leftovers. Shows everything before it removes anything.' },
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
    title: 'Support my open-source work',
    text: 'I build open-source tools and share what I learn along the way. If any of my projects or guides have saved you time, consider supporting me on Patreon. It helps me spend more time writing code, maintaining projects, and putting out tutorials instead of chasing freelance hours.',
    // icon, price, what it is
    options: [['heart', '$3/month', 'Ongoing supporter. Helps fund development time.'], ['cup', '$5 one-time', 'Buy me a coffee. No commitment.']],
    thanks: 'Every bit counts. Thanks for being here.',
  },
  socials: [
    ['Website', 'https://yousufkhan.uk', 'globe'],
    ['Gmail', 'mailto:m.youxuf@gmail.com', 'gmail'],
    ['LinkedIn', 'https://www.linkedin.com/in/yousufiqbalkhan/', 'linkedin'],
    ['GitHub', 'https://www.github.com/youxufkhan', 'mark-github'],
    ['Stack Overflow', 'https://www.stackoverflow.com/users/9066939/yousuf-khan', 'stack-overflow'],
    ['Patreon', 'https://www.patreon.com/c/youxufkhan', 'patreon'],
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

const PAGE = 'pageInfo{hasNextPage endCursor}', FILES = `${PAGE} nodes{name downloadCount}`;
const RELEASES = `query($login:String!,$name:String!,$after:String){repository(owner:$login,name:$name){releases(first:50,after:$after){${PAGE} nodes{id isDraft releaseAssets(first:100){${FILES}}}}}}`;
const MORE_FILES = `query($id:ID!,$after:String){node(id:$id){...on Release{releaseAssets(first:100,after:$after){${FILES}}}}}`;
const CHECKSUM = /(sha\d+|md5|check)[-_]?sums?(\.txt)?$|\.(sha\d+|md5|sig|minisig|asc)$/i;

export async function request(token, variables, post = fetch, query = QUERY) {
  const res = await post('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `bearer ${token}`, 'content-type': 'application/json', 'user-agent': 'profile-build' },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw Error(`GitHub answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const body = await res.json();
  if (body.errors?.length) throw Error(`GitHub answered with errors: ${body.errors.map(e => e.message).join('; ')}`);
  if (!body.data || Object.values(body.data).some(v => !v)) throw Error('GitHub answered without data');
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
  const downloads = Object.fromEntries(await Promise.all(ME.projects.map(async ({ repo }) => [repo, await countDownloads(token, repo, post)])));
  return { user: first.user, prs, downloads };
}

// all files of all published releases, betas too; checksum files are not downloads of the app
async function countDownloads(token, name, post) {
  const rest = async (list, next) => { const all = [...list.nodes]; while (list.pageInfo.hasNextPage) { list = await next(list.pageInfo.endCursor); all.push(...list.nodes); } return all; };
  const page = async after => (await request(token, { login: ME.login, name, after }, post, RELEASES)).repository.releases; let sum = 0;
  for (const r of await rest(await page(null), page)) {
    if (r.isDraft) continue;
    for (const f of await rest(r.releaseAssets, async after => (await request(token, { id: r.id, after }, post, MORE_FILES)).node.releaseAssets)) if (!CHECKSUM.test(f.name)) sum += f.downloadCount;
  }
  return sum;
}

const need = (ok, why) => { if (!ok) throw Error(`Refusing to draw: ${why}`); };

// turns the raw answer into exactly what the drawing needs, or throws
export function shape({ user, prs, downloads }, now = new Date()) {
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
    need(Number.isInteger(downloads[p.repo]), `the downloads of ${p.repo} are missing`);
    return { ...p, downloads: downloads[p.repo], repoUrl: r.url, full: `${ME.login}/${r.name}`, stars: r.stargazerCount, forks: r.forkCount, language: r.primaryLanguage?.name ?? '', version: r.latestRelease?.tagName ?? '' };
  });
  // only repos pushed in the last 12 months, so old experiments do not speak for today. None is fine, the unit says so
  const since = new Date(now), size = new Map(); since.setUTCFullYear(since.getUTCFullYear() - 1);
  for (const r of repos) if (new Date(r.pushedAt) >= since) for (const e of r.languages?.edges ?? []) if (!ME.languageSkip.includes(e.node.name)) size.set(e.node.name, (size.get(e.node.name) ?? 0) + e.size);
  const all = sum([...size.values()]), languages = [...size].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([name, n]) => ({ name, share: n / all }));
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

// ---------- page ----------
// name -> how to draw it, for every image on the page
export function pieces(data) {
  const all = { hero: draw.hero, 'hero-years': draw.heroKnob }, each = (list, name, fn) => list.forEach((_, i) => { all[name(i)] = (...a) => fn(...a, i); });
  const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  each(ME.projects, i => `key-${ME.projects[i].repo}`, draw.heroKey);
  each(ME.projects, i => `project-${ME.projects[i].repo}`, (...a) => (a[4] < 2 ? draw.featured : draw.small)(...a));
  each(ME.projects.slice(0, 2), i => `repo-${ME.projects[i].repo}`, draw.featuredRepo); each(ME.projects.slice(0, 2), i => `site-${ME.projects[i].repo}`, draw.featuredSite);
  all['merged-top'] = draw.mergedTop; each(data.merged, i => `merged-${i + 1}`, draw.mergedPlate); all['merged-end'] = draw.mergedEnd;
  Object.assign(all, { patreon: draw.patreon, activity: draw.activity, stack: draw.stack });
  each(ME.socials, i => `social-${slug(ME.socials[i][0])}`, draw.social);
  return all;
}
export function render(data) {
  const files = {};
  for (const [name, fn] of Object.entries(pieces(data))) for (const phone of [false, true]) for (const theme of ['dark', 'light']) files[`${name}-${phone ? 'phone' : 'desktop'}-${theme}.svg`] = fn(data, ME, theme, phone);
  return files;
}

// one image for each width and theme; `wide` and `narrow` are the share of the page width it takes
function picture(name, alt, url, wide = 100, narrow = 100) {
  const src = (size, theme) => `assets/${name}-${size}-${theme}.svg`, pc = n => `${+n.toFixed(4)}%`, small = '(max-width: 900px)', dark = '(prefers-color-scheme: dark)';
  // GitHub swaps any rule spelled "prefers-color-scheme: dark" for the reader's GitHub theme and loses the width part with it,
  // so the phone rule is spelled without the space: a desktop reader never gets phone pictures.
  // shortcut: phones then follow the system theme, not a different GitHub theme; GitHub offers no rule that carries both
  const img = `<picture><source media="${small} and ${dark.replace(' ', '')}" srcset="${src('phone', 'dark')}" width="${pc(narrow)}"><source media="${small}" srcset="${src('phone', 'light')}" width="${pc(narrow)}"><source media="${dark}" srcset="${src('desktop', 'dark')}" width="${pc(wide)}"><img src="${src('desktop', 'light')}" width="${pc(wide)}" align="top" alt="${draw.esc(alt)}"></picture>`;
  return url ? `<a href="${draw.esc(url)}">${img}</a>` : img;
}
const list = a => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`;
export function readme(data) {
  const { fmt, count, day } = draw, desk = draw.heroLayout(data, ME, false), tel = draw.heroLayout(data, ME, true), slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const facts = p => [p.language, count(p.stars, 'star'), count(p.forks, 'fork'), p.downloads && count(p.downloads, 'download'), p.version && `version ${p.version.replace(/^v(?=\d)/, '')}`].filter(Boolean).join(', ');
  const view = p => `${facts(p)}. View ${p.full} on GitHub.`, small = p => picture(`project-${p.repo}`, `${p.name}. ${p.text} ${view(p)}`, p.repoUrl, 50);
  const featured = p => [picture(`project-${p.repo}`, `Featured project: ${p.name}. ${p.text}`, p.repoUrl), picture(`repo-${p.repo}`, view(p), p.repoUrl, draw.featuredWide.repo), picture(`site-${p.repo}`, p.siteAlt, p.site, draw.featuredWide.site)];
  const { title, text, options, thanks } = ME.patreon, cuts = draw.socialCuts(ME, false);
  // pictures that touch have nothing between them, not even a line break
  const block = (...a) => `<p>${a.join('')}</p>`;
  return `<!-- Written by scripts/build.mjs every day. Edit the fixed text at the top of that file, not here. -->

${block(
    picture('hero', `${ME.name}. ${ME.headline}. ${ME.country}. ${count(data.total, 'contribution')} in the last year, one bar a week. Best week: ${fmt(data.best.n)}, from ${day(data.best.start)}.`),
    picture('hero-years', `${ME.years}+ years of experience`, '', desk.knob, tel.knob),
    ...data.projects.map((p, i) => picture(`key-${p.repo}`, `${p.name} on GitHub`, p.repoUrl, desk.keys[i], tel.keys[i])))}

${data.projects.slice(0, 2).map(p => block(...featured(p))).join('\n\n')}

${block(...data.projects.slice(2).map(small))}

${block(picture('merged-top', 'Merged into other projects'),
    ...data.merged.map((p, i) => picture(`merged-${i + 1}`, `${p.full} #${p.number}: ${p.title}. Merged ${day(p.date)}. The project has ${count(p.stars, 'star')}.`, p.url, draw.mergedWide(data, false, i) ? 100 : 50)),
    picture('merged-end', ''))}

${block(picture('patreon', `${title}. ${text} ${options.map(([, price, what]) => `${price}: ${what}`).join(' ')} ${thanks} Open Patreon.`, ME.patreon.url))}

${block(picture('activity', `Activity. ${count(data.total, 'contribution')} in the last year. Best week: ${fmt(data.best.n)}, from ${day(data.best.start)}. Current streak: ${count(data.streak, 'day')}. ${data.languages.length ? `Languages in my public repos active in the last 12 months, by size: ${list(data.languages.map(l => `${l.name} ${l.share < .01 ? 'under 1' : Math.round(l.share * 100)}%`))}` : 'No code in my public repos in the last 12 months'}. Latest public work: ${data.latest.name}, ${day(data.latest.date)}.`, `https://github.com/${ME.login}?tab=repositories`))}

${block(picture('stack', `Tech stack. ${ME.stack.map(([k, v]) => `${k}: ${list(v)}.`).join(' ')}`))}

${block(...ME.socials.map(([name, url], i) => picture(`social-${slug(name)}`, name, url, (cuts[i + 1] - cuts[i]) / 8.3, 50)))}

${ME.country}, ${ME.years}+ years, open to work.

<img src="https://komarev.com/ghpvc/?username=youxufkhan&style=for-the-badge&color=00D9FF&label=Profile+Views" alt="Profile views">

<a href="https://u8views.com/github/youxufkhan"><img src="https://u8views.com/api/v1/github/profiles/32437099/views/day-week-month-total-count.svg" alt="Profile views by day, week, month and in total"></a>
`;
}

const ROOT = new URL('../', import.meta.url);
export async function main({ token = process.env.GITHUB_TOKEN, post = fetch, root = ROOT } = {}) {
  const data = shape(await load(token, post));
  // everything is drawn before anything is written, so a failure leaves the last good page alone
  const files = Object.entries(render(data)).map(([name, d]) => [name, d.out()]), page = readme(data), assets = new URL('assets/', root);
  mkdirSync(assets, { recursive: true });
  for (const [name, svg] of files) writeFileSync(new URL(name, assets), svg);
  const now = new Set(files.map(f => f[0]));
  for (const f of readdirSync(assets)) if (/^merged-\d+-/.test(f) && !now.has(f)) rmSync(new URL(f, assets));
  writeFileSync(new URL('README.md', root), page);
  console.log(`total ${data.total} over ${data.weeks.length} weeks, streak ${data.streak}, merged: ${data.merged.map(p => `${p.full}#${p.number}`).join(', ')}, ${files.length} images`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
