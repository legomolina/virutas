#!/usr/bin/env node
// Prints the inline review comments of a pull request, so an agent can read
// and address the automatic review (`claude-code-review.yml` posts its
// findings as inline comments, which `gh pr view --comments` does not show).
// Read-only: the agent on GitHub may run `pnpm pr:review-comments <n>`, but
// not `gh api`, which could also write.
//
// Usage: pnpm pr:review-comments <pr number>
// Runs `gh api` against the repository of the current checkout and prints
// each comment as a header line (`#<id> <path>:<line> (<author>, <date>)`,
// plus `reply to #<id>` or `outdated` when they apply) followed by its body,
// with a blank line between comments.

import { spawnSync } from 'node:child_process';

function fail(message) {
  console.error(`review-comments: ${message}`);
  process.exit(1);
}

const args = process.argv.slice(2);
if (args.length !== 1 || !/^[1-9]\d*$/.test(args[0])) {
  fail('usage: pnpm pr:review-comments <pr number>');
}
const pr = args[0];

const gh = spawnSync(
  'gh',
  ['api', '--paginate', `repos/{owner}/{repo}/pulls/${pr}/comments`, '--jq', '.[]'],
  { encoding: 'utf8' },
);
if (gh.error || gh.status !== 0) {
  fail(`gh could not read the review comments of PR #${pr}.\n${gh.stderr ?? gh.error.message}`);
}

const comments = gh.stdout
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line));

if (comments.length === 0) {
  console.log(`PR #${pr} has no inline review comments.`);
  process.exit(0);
}

const header = (comment) => {
  const outdated = comment.line == null;
  const notes = [
    comment.in_reply_to_id ? `reply to #${comment.in_reply_to_id}` : '',
    outdated ? 'outdated' : '',
  ].filter(Boolean);
  const line = outdated ? comment.original_line : comment.line;
  return (
    `#${comment.id} ${comment.path}:${line} (${comment.user.login}, ${comment.created_at})` +
    notes.map((note) => `, ${note}`).join('')
  );
};

console.log(comments.map((comment) => `${header(comment)}\n${comment.body}`).join('\n\n'));
