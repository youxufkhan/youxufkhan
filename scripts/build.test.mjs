import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { load, main, readme, render, shape, streak, ME } from './build.mjs';

// a made-up account: `n(i)` is the count for day i, `weeks` columns ending on `end`
function fixture({ weeks = 53, end = '2027-01-01', n = () => 1, prs, stars = 5 } = {}) {
  const last = Date.parse(end), lastWeekday = new Date(last).getUTCDay(), count = (weeks - 1) * 7 + lastWeekday + 1;
  const days = Array.from({ length: count }, (_, i) => ({ date: new Date(last - (count - 1 - i) * 864e5).toISOString().slice(0, 10), contributionCount: n(count - 1 - i) }));
  const cols = []; for (let i = 0; i < days.length; i += 7) cols.push({ firstDay: days[i].date, contributionDays: days.slice(i, i + 7) });
  const repo = (name, k) => ({ name, url: `https://github.com/youxufkhan/${name}`, pushedAt: `2026-12-${30 - k}T10:00:00Z`, stargazerCount: stars, forkCount: 2, primaryLanguage: { name: 'Go' }, latestRelease: k % 2 ? null : { tagName: 'v1.2.3' }, languages: { edges: [{ size: 900, node: { name: 'HTML' } }, { size: 300, node: { name: 'Go' } }, { size: 100, node: { name: 'PHP' } }] } });
  return {
    user: { contributionsCollection: { contributionCalendar: { totalContributions: days.reduce((t, d) => t + d.contributionCount, 0), weeks: cols } }, repositories: { nodes: [repo('youxufkhan', 0), ...ME.projects.map((p, i) => repo(p.repo, i + 1))] } },
    prs: prs ?? [pr(1)],
  };
}
const pr = (number, over = {}, repo = {}) => ({ number, title: `Fix thing ${number}`, url: `https://github.com/acme/tool/pull/${number}`, mergedAt: '2026-11-30T09:00:00Z', ...over, repository: { name: 'tool', nameWithOwner: 'acme/tool', stargazerCount: 1000 - number, isPrivate: false, ...repo } });
const answer = ({ user, prs }, over = {}) => async () => new Response(JSON.stringify({ data: { user, search: { issueCount: prs.length, pageInfo: { hasNextPage: false }, nodes: prs } }, ...over }));

test('bars add up to the number on the display, with 53 or 54 columns', () => {
  for (const weeks of [53, 54]) {
    const d = shape(fixture({ weeks, n: i => i % 5 }));
    assert.equal(d.weeks.length, weeks);
    assert.equal(d.weeks.reduce((t, w) => t + w.n, 0), d.total);
    assert.equal(d.best.n, Math.max(...d.weeks.map(w => w.n)));
  }
});

test('a quiet week and a new year do not break it', () => {
  const d = shape(fixture({ end: '2027-01-02', n: i => i < 7 ? 0 : 3 }));
  assert.equal(d.weeks.at(-1).n, 0); assert.equal(d.streak, 0);
});

test('streak', () => {
  const s = (...a) => streak(a.map(n => ({ n })));
  assert.equal(s(0, 2, 1, 4), 3); assert.equal(s(0, 2, 1, 0), 2); assert.equal(s(3, 0, 0), 0); assert.equal(s(1, 1), 2); assert.equal(s(), 0);
});

test('merged pull requests: public, 100+ stars, no beginner repos, best known first, six at most', () => {
  const keep = Array.from({ length: 8 }, (_, i) => pr(i + 1));
  const d = shape(fixture({ prs: [...keep, pr(90, {}, { stargazerCount: 99 }), pr(91, {}, { isPrivate: true, stargazerCount: 9999 }), pr(92, {}, { nameWithOwner: 'firstcontributions/first-contributions', stargazerCount: 50000 }), pr(93, { mergedAt: null })] }));
  assert.deepEqual(d.merged.map(p => p.number), [1, 2, 3, 4, 5, 6]);
});

test('languages leave out HTML and CSS; latest work leaves out this repository', () => {
  const d = shape(fixture(), new Date('2027-01-01'));
  assert.deepEqual(d.languages, [{ name: 'Go', share: .75 }, { name: 'PHP', share: .25 }]);
  assert.equal(d.latest.name, ME.projects[0].repo);
});

test('languages count only repos pushed in the 12 months before the run', () => {
  const now = new Date('2027-01-01T00:17:00Z'), langs = (name, size) => ({ edges: [{ size, node: { name } }] }), raw = fixture(), [me, a, b, c, ...rest] = raw.user.repositories.nodes;
  for (const r of [me, ...rest]) r.languages = { edges: [] };
  Object.assign(a, { pushedAt: '2026-12-31T10:00:00Z', languages: langs('Go', 300) }); Object.assign(b, { pushedAt: '2026-01-01T00:17:00Z', languages: langs('Kotlin', 100) }); Object.assign(c, { pushedAt: '2026-01-01T00:16:59Z', languages: langs('PHP', 9e6) });
  assert.deepEqual(shape(raw, now).languages, [{ name: 'Go', share: .75 }, { name: 'Kotlin', share: .25 }]);
  assert.match(readme(shape(raw, now)), /active in the last 12 months, by size: Go 75% and Kotlin 25%\./);
  const quiet = shape(raw, new Date('2029-01-01')); assert.deepEqual(quiet.languages, []);
  assert.match(readme(quiet), /No code in my public repos in the last 12 months\./);
  for (const [f, d] of Object.entries(render(quiet))) { assert.deepEqual(d.bad, [], f); assert.doesNotMatch(d.out(), /NaN|undefined/, f); }
});

test('empty or odd answers are refused', async () => {
  assert.throws(() => shape(fixture({ n: () => 0 })), /yearly total is empty/);
  assert.throws(() => shape(fixture({ weeks: 20 })), /calendar/);
  assert.throws(() => shape(fixture({ prs: [] })), /merged/);
  const off = fixture(); off.user.contributionsCollection.contributionCalendar.totalContributions++;
  assert.throws(() => shape(off), /add up/);
  const gone = fixture(); gone.user.repositories.nodes.pop();
  assert.throws(() => shape(gone), /not found/);
  await assert.rejects(load('', answer(fixture())), /GITHUB_TOKEN/);
  await assert.rejects(load('x', async () => new Response('Bad credentials', { status: 401 })), /401/);
  await assert.rejects(load('x', answer(fixture(), { data: null })), /without data/);
  await assert.rejects(load('x', answer(fixture(), { errors: [{ message: 'rate limited' }] })), /rate limited/);
});

test('every link is a picture with its own name; the two site keys and the Patreon words are there', () => {
  const data = shape(fixture()), page = readme(data), links = [...page.matchAll(/<a href="([^"]+)">(.*?)<\/a>/g)].map(([, url, inner]) => [url, inner.match(/alt="([^"]*)"/)?.[1], inner]), named = Object.fromEntries(links.map(([u, alt]) => [u, alt]));
  assert.doesNotMatch(page, /\]\(|(^|\s)https?:\/\//m, 'a plain text link is on the page');
  for (const [url, alt, inner] of links) { assert.ok(alt, `${url} has no name`); assert.match(inner, /^<(picture|img)\b[^]*>$/, `${url} is not a picture`); }
  for (const p of ME.projects.slice(0, 2)) {
    assert.equal(links.filter(l => l[0] === p.site).length, 1); assert.equal(named[p.site], p.siteAlt); assert.ok(page.includes(`assets/site-${p.repo}-phone-dark.svg`));
    assert.equal(links.filter(l => l[0] === `https://github.com/youxufkhan/${p.repo}`).length, 3, 'top key, display, bottom row');
  }
  assert.deepEqual([ME.projects[0].site, ME.projects[1].site], ['https://carozerra.yousufkhan.uk/', 'https://preen.yousufkhan.uk/']);
  const words = links.find(l => l[2].includes('assets/patreon-'))[1];
  for (const s of [ME.patreon.title, ME.patreon.text, '$3/month: Ongoing supporter. Helps fund development time.', '$5 one-time: Buy me a coffee. No commitment.', ME.patreon.thanks]) { assert.ok(words.includes(s), s); assert.equal(page.split(s).length, 2, `"${s}" is on the page twice`); }
  // every social key has its icon, and all names are the same size
  const icons = { ...JSON.parse(readFileSync(new URL('data/brands.json', import.meta.url))), globe: { d: JSON.parse(readFileSync(new URL('data/octicons.json', import.meta.url))).globe } }, files = render(data);
  for (const [name, , icon] of ME.socials) for (const size of ['desktop', 'phone']) for (const theme of ['dark', 'light']) { const d = files[`social-${name.toLowerCase().replace(' ', '-')}-${size}-${theme}.svg`]; assert.ok(d.out().includes(icons[icon].d), name); assert.equal(d.min, 16, name); }
});

const LONG = 'Resolve <relative> "paths" & `configs` in Husky hooks, workspaces and monorepos from the repository root instead of the current directory 🚀';
const CASES = {
  'nothing this week': fixture({ n: i => i < 7 ? 0 : 4 }),
  'one contribution all year': fixture({ n: i => i === 200 ? 1 : 0 }),
  'very busy, 54 columns, big star counts': fixture({ weeks: 54, n: i => 90 + i % 400, stars: 98765 }),
  'new year': fixture({ end: '2027-01-01' }), 'end of year': fixture({ end: '2026-12-31' }), 'middle of a month': fixture({ end: '2027-06-16' }),
  ...Object.fromEntries([1, 2, 3, 4, 5, 6].map(k => [`${k} merged, long titles`, fixture({ prs: Array.from({ length: k }, (_, i) => pr(12345 + i, { title: LONG }, { name: 'a-very-long-repository-name-indeed', stargazerCount: 234567 })) })])),
};
for (const [name, raw] of Object.entries(CASES)) test(`draws: ${name}`, () => {
  const data = shape(raw, new Date('2027-01-01')), files = render(data), page = readme(data);
  for (const [f, d] of Object.entries(files)) {
    const svg = d.out();
    assert.deepEqual(d.bad, [], f); assert.ok(d.min >= 13, `${f} has ${d.min} text`);
    assert.doesNotMatch(svg, /NaN|undefined|Infinity|null/, f);
    assert.ok(page.includes(`assets/${f}`), `${f} is not on the page`);
  }
  for (const [, f] of page.matchAll(/"assets\/([^"]+)"/g)) assert.ok(files[f], `${f} is missing`);
  // pictures that touch fill whole rows, never more
  for (const [block] of page.matchAll(/^<p>.*<\/p>$/gm)) for (const at of [/max-width: 900px\)" srcset="[^"]+" width="([\d.]+)%/g, /<img src="[^"]+" width="([\d.]+)%/g]) {
    let row = 0; for (const [, w] of block.matchAll(at)) { row += +w; assert.ok(row < 100.001, 'a row is too wide'); if (row > 99.99) row = 0; } assert.equal(row, 0, 'a row is not full');
  }
  assert.doesNotMatch(page, /<relative>|🚀.*<\/relative>/);
});

test('bars are drawn to scale and the best week is the tallest', () => {
  const d = shape(fixture({ n: i => i < 200 ? 1 : 3 })), svg = render(d)['hero-desktop-dark.svg'].out(), segments = svg.match(/h10\.01v/g).length;
  assert.equal(segments, d.weeks.reduce((t, w) => t + Math.max(1, Math.round(22 * w.n / d.best.n)), 0));
});

test('a failed run changes nothing; a good run clears old pull requests', async () => {
  const dir = mkdtempSync(`${tmpdir()}/profile-`), root = pathToFileURL(`${dir}/`); mkdirSync(`${dir}/assets`);
  writeFileSync(`${dir}/assets/merged-6-desktop-dark.svg`, 'old'); writeFileSync(`${dir}/assets/photo.jpeg`, 'mine'); writeFileSync(`${dir}/README.md`, 'old');
  for (const post of [async () => new Response('', { status: 401 }), answer(fixture(), { data: null }), answer(fixture({ n: () => 0 }))]) await assert.rejects(main({ token: 'x', post, root }));
  assert.deepEqual(readdirSync(`${dir}/assets`), ['merged-6-desktop-dark.svg', 'photo.jpeg']); assert.equal(readFileSync(`${dir}/README.md`, 'utf8'), 'old');
  await main({ token: 'x', post: answer(fixture()), root });
  const now = readdirSync(`${dir}/assets`); assert.ok(!now.includes('merged-6-desktop-dark.svg')); assert.ok(now.includes('photo.jpeg')); assert.ok(now.includes('merged-1-desktop-dark.svg'));
});
