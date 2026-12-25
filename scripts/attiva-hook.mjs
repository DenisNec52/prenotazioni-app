// Attiva i controlli automatici di .githooks a ogni "npm install".
// Su Render (niente cartella .git) non fa nulla e non blocca la build.
import { execFileSync } from 'node:child_process';
try {
  execFileSync('git', ['rev-parse', '--git-dir'], { stdio: 'ignore' });
  execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { stdio: 'ignore' });
} catch {
  // nessun repository git: niente da fare
}
