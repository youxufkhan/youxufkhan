import test from 'node:test';
import assert from 'node:assert/strict';
import { load, shape, streak, ME } from './build.mjs';

// a made-up account: `n(i)` is the count for day i, `weeks` columns ending on `end`
export function fixture({ weeks = 53, end = '2027-01-01', n = () => 1, prs, stars = 5 } = {}) {
  const last = Date.parse(end), lastWeekday = new Date(last).getUTCDay(), count = (weeks - 1) * 7 + lastWeekday + 1;
  const days = Array.from({ length: count }, (_, i) => ({ date: new Date(last - (count - 1 - i) * 864e5).toISOString().slice(0, 10), contributionCount: n(count - 1 - i) }));
  const cols = []; for (let i = 0; i < days.length; i += 7) cols.push({ firstDay: days[i].date, contributionDays: days.slice(i, i + 7) });
  const repo = (name, k) => ({ name, url: `https://github.com/youxufkhan/${name}`, pushedAt: `2026-12-${30 - k}T10:00:00Z`, stargazerCount: stars, forkCount: 2, primaryLanguage: { name: 'Go' }, latestRelease: k % 2 ? null : { tagName: 'v1.2.3' }, languages: { edges: [{ size: 900, node: { name: 'HTML' } }, { size: 300, node: { name: 'Go' } }, { size: 100, node: { name: 'PHP' } }] } });
  return {
    user: { contributionsCollection: { contributionCalendar: { totalContributions: days.reduce((t, d) => t + d.contributionCount, 0), weeks: cols } }, repositories: { nodes: [repo('youxufkhan', 0), ...ME.projects.map((p, i) => repo(p.repo, i + 1))] } },
    prs: prs ?? [pr(1)],
  };
}
export const pr = (number, over = {}, repo = {}) => ({ number, title: `Fix thing ${number}`, url: `https://github.com/acme/tool/pull/${number}`, mergedAt: '2026-11-30T09:00:00Z', ...over, repository: { name: 'tool', nameWithOwner: 'acme/tool', stargazerCount: 1000 - number, isPrivate: false, ...repo } });
export const answer = ({ user, prs }, over = {}) => async () => new Response(JSON.stringify({ data: { user, search: { issueCount: prs.length, pageInfo: { hasNextPage: false }, nodes: prs } }, ...over }));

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
  const d = shape(fixture());
  assert.deepEqual(d.languages, [{ name: 'Go', share: .75 }, { name: 'PHP', share: .25 }]);
  assert.equal(d.latest.name, ME.projects[0].repo);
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
