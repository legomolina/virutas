import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('review-comments.mjs', import.meta.url));

const dirs = [];
after(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

/**
 * A fake `gh` on PATH that records its arguments and prints `output` (one
 * comment per line, as `gh api --paginate --jq '.[]'` does) with `status`.
 */
function fakeGh({ output = '', status = 0 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'review-comments-'));
  dirs.push(dir);
  writeFileSync(join(dir, 'output'), output);
  const gh = join(dir, 'gh');
  writeFileSync(
    gh,
    `#!/bin/sh\nprintf '%s\\n' "$@" > "${dir}/args"\ncat "${dir}/output"\nexit ${status}\n`,
  );
  chmodSync(gh, 0o755);
  return { dir, args: () => readFileSync(join(dir, 'args'), 'utf8').split('\n').filter(Boolean) };
}

function run(args, gh) {
  return spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: 'utf8',
    env: { PATH: `${gh.dir}:${process.env.PATH}` },
  });
}

/** An inline review comment as the GitHub API returns it, with any field overridden. */
const comment = (overrides = {}) => ({
  id: 2600001,
  user: { login: 'claude[bot]' },
  path: 'src/app/shared/ui/nav-link/nav-link.spec.ts',
  line: 147,
  original_line: 147,
  in_reply_to_id: undefined,
  body: 'Nothing drives the button with the keyboard.',
  created_at: '2026-12-02T19:30:42Z',
  ...overrides,
});

const lines = (...comments) => comments.map((c) => JSON.stringify(c)).join('\n') + '\n';

describe('review-comments', () => {
  it("asks gh for every page of the PR's inline review comments", () => {
    const gh = fakeGh();

    run(['227'], gh);

    assert.deepEqual(gh.args(), [
      'api',
      '--paginate',
      'repos/{owner}/{repo}/pulls/227/comments',
      '--jq',
      '.[]',
    ]);
  });

  it('prints each comment with its id, file, line, author, date and body', () => {
    const result = run(['227'], fakeGh({ output: lines(comment()) }));

    assert.equal(result.status, 0);
    assert.equal(
      result.stdout,
      '#2600001 src/app/shared/ui/nav-link/nav-link.spec.ts:147 (claude[bot], 2026-12-02T19:30:42Z)\n' +
        'Nothing drives the button with the keyboard.\n',
    );
  });

  it('separates comments with a blank line, in the order GitHub returns them', () => {
    const result = run(
      ['227'],
      fakeGh({
        output: lines(
          comment({ id: 2, body: 'First.' }),
          comment({ id: 1, path: 'a.css', line: 3, body: 'Second.' }),
        ),
      }),
    );

    assert.equal(
      result.stdout,
      '#2 src/app/shared/ui/nav-link/nav-link.spec.ts:147 (claude[bot], 2026-12-02T19:30:42Z)\nFirst.\n\n' +
        '#1 a.css:3 (claude[bot], 2026-12-02T19:30:42Z)\nSecond.\n',
    );
  });

  it('marks a reply with the comment it answers', () => {
    const result = run(
      ['227'],
      fakeGh({ output: lines(comment({ id: 2, in_reply_to_id: 1, body: 'Fixed.' })) }),
    );

    assert.match(result.stdout, /^#2 \S+:147 \(claude\[bot\], \S+\), reply to #1\n/);
  });

  it('marks a comment whose line the branch has since changed as outdated, at its original line', () => {
    const result = run(
      ['227'],
      fakeGh({ output: lines(comment({ line: null, original_line: 140 })) }),
    );

    assert.match(
      result.stdout,
      /^#2600001 \S+nav-link\.spec\.ts:140 \(claude\[bot\], \S+\), outdated\n/,
    );
  });

  it('prints a body over several lines, blank lines included, as it is', () => {
    const result = run(
      ['227'],
      fakeGh({ output: lines(comment({ body: 'Gaps:\n\n- keyboard\n- ARIA' })) }),
    );

    assert.match(result.stdout, /\)\nGaps:\n\n- keyboard\n- ARIA\n$/);
  });

  it('notes both when a reply is also outdated, reply first', () => {
    const result = run(
      ['227'],
      fakeGh({ output: lines(comment({ id: 2, in_reply_to_id: 1, line: null })) }),
    );

    assert.match(result.stdout, /^#2 \S+:147 \(claude\[bot\], \S+\), reply to #1, outdated\n/);
  });

  it('prints only the path of a comment on a whole file', () => {
    const result = run(
      ['227'],
      fakeGh({ output: lines(comment({ line: null, original_line: null })) }),
    );

    assert.match(result.stdout, /^#2600001 src\/app\/shared\/ui\/nav-link\/nav-link\.spec\.ts \(/);
  });

  it('names the author of a deleted account as a ghost, as GitHub does', () => {
    const result = run(['227'], fakeGh({ output: lines(comment({ user: null })) }));

    assert.equal(result.status, 0);
    assert.match(result.stdout, /^#2600001 \S+:147 \(ghost, /);
  });

  it('says so when the PR has no inline review comments', () => {
    const result = run(['227'], fakeGh());

    assert.equal(result.status, 0);
    assert.equal(result.stdout, 'PR #227 has no inline review comments.\n');
  });

  it('fails without calling gh unless given exactly one PR number', () => {
    for (const args of [[], ['227', '228'], ['abc'], ['0'], ['227 -X POST'], ['-X']]) {
      const gh = fakeGh();
      const result = run(args, gh);

      assert.equal(result.status, 1, JSON.stringify(args));
      assert.match(result.stderr, /review-comments: usage/);
      assert.throws(() => gh.args(), JSON.stringify(args));
    }
  });

  it("fails when gh fails, passing on gh's error", () => {
    const gh = fakeGh({ status: 1 });
    writeFileSync(join(gh.dir, 'gh'), '#!/bin/sh\necho "HTTP 404: Not Found" >&2\nexit 1\n');

    const result = run(['227'], gh);

    assert.equal(result.status, 1);
    assert.match(result.stderr, /review-comments: gh .*\n.*HTTP 404: Not Found/);
  });

  it('fails with a message when gh is not installed', () => {
    const result = spawnSync(process.execPath, [SCRIPT, '227'], {
      encoding: 'utf8',
      env: { PATH: '/nonexistent' },
    });

    assert.equal(result.status, 1);
    assert.match(result.stderr, /review-comments: gh .*\n.*ENOENT/);
  });

  it('fails with a message when gh prints something that is not a comment', () => {
    const result = run(['227'], fakeGh({ output: 'not json\n' }));

    assert.equal(result.status, 1);
    assert.match(result.stderr, /review-comments: gh printed something that is not JSON/);
  });
});
