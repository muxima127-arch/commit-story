import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';

// Keep the tests independent from the machine's git configuration and from any
// repository the test runner happens to be started inside (for example a git hook).
for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY']) {
  delete process.env[name];
}
process.env.GIT_CONFIG_GLOBAL = '/dev/null';
process.env.GIT_CONFIG_NOSYSTEM = '1';
// Never let git search for a repository above the temp directory.
process.env.GIT_CEILING_DIRECTORIES = realpathSync(tmpdir());
