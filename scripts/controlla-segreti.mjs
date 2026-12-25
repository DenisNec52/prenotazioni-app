#!/usr/bin/env node
// Blocca il commit se nei file preparati (git add) c'è una chiave, una password o un file .env.
// Uso: node scripts/controlla-segreti.mjs          (controlla le righe aggiunte nel commit)
//      node scripts/controlla-segreti.mjs --tutto  (controlla tutti i file del repository)
// Una riga che è davvero sicura si può segnare con il commento "segreti-ok".

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

// File che non devono mai finire nel repository, qualunque sia il contenuto.
const FILE_VIETATI = [/(^|\/)\.env(\.(?!example$)[^/]*)?$/, /\.(pem|key|p12|pfx)$/, /(^|\/)id_(rsa|ed25519|ecdsa)$/];

// Formati riconoscibili delle chiavi dei servizi usati (o usabili) nei progetti.
const SEGRETI = [
  ['chiave Anthropic', /sk-ant-[A-Za-z0-9_-]{20,}/],
  ['chiave Google', /AIza[0-9A-Za-z_-]{35}/],
  ['chiave AWS', /AKIA[0-9A-Z]{16}/],
  ['token GitHub', /\b(ghp|gho|ghs|ghu)_[A-Za-z0-9]{36}\b|github_pat_[A-Za-z0-9_]{50,}/],
  ['chiave Stripe', /\b(sk|rk)_live_[0-9a-zA-Z]{24,}/],
  ['chiave privata', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['password in un indirizzo MongoDB/Cloudinary', /(mongodb(\+srv)?|cloudinary):\/\/[^:\s/'"`]+:[^@\s'"`]+@/],
  ['segreto scritto nel codice', /(api[_-]?key|secret|token|password|passwd)["']?\s*[:=]\s*["'`][A-Za-z0-9_\-+/=.]{24,}["'`]/i],
];
// Segnaposto nei file di esempio e nei test: non sono segreti veri.
const SEGNAPOSTO = /<[^>]+>|\$\{|CHANGE_ME|example|localhost|127\.0\.0\.1|segreti-ok|test|prova|dummy|fake|API_KEY:API_SECRET/i;

const tutto = process.argv.includes('--tutto');
const problemi = [];

const files = tutto
  ? git('ls-files').split('\n').filter(Boolean)
  : git('diff', '--cached', '--name-only', '--diff-filter=ACMR').split('\n').filter(Boolean);

for (const f of files) {
  if (FILE_VIETATI.some((re) => re.test(f))) problemi.push(`${f}: questo file non va mai salvato su git`);
}

// Righe da controllare: in modalità normale solo quelle aggiunte nel commit.
const righe = [];
if (tutto) {
  for (const f of files) {
    if (/\.(png|jpe?g|gif|webp|ico|woff2?|ttf|pdf|zip|gz)$|package-lock\.json$/i.test(f)) continue;
    let testo;
    try { testo = readFileSync(f, 'utf8'); } catch { continue; }
    testo.split('\n').forEach((r, i) => righe.push([f, i + 1, r]));
  }
} else {
  let file = '';
  let n = 0;
  for (const r of git('diff', '--cached', '-U0', '--no-color').split('\n')) {
    if (r.startsWith('+++ ')) file = r.slice(6);
    else if (r.startsWith('@@')) n = Number(r.match(/\+(\d+)/)?.[1] ?? 0);
    else if (r.startsWith('+')) righe.push([file, n++, r.slice(1)]);
  }
}

// Nei test le password e gli indirizzi finti sono normali: lì si cercano solo le chiavi dei servizi.
const DI_TEST = /(^|\/)tests?\/|\.test\.|vitest\.config/;
const SOLO_CHIAVI = SEGRETI.slice(0, 6);

for (const [f, n, r] of righe) {
  for (const [nome, re] of DI_TEST.test(f) ? SOLO_CHIAVI : SEGRETI) {
    const m = r.match(re);
    if (m && !SEGNAPOSTO.test(m[0]) && !r.includes('segreti-ok')) problemi.push(`${f}:${n}: sembra una ${nome}`);
  }
}

if (problemi.length) {
  console.error('\n✗ Commit bloccato: possibili segreti\n' + problemi.map((p) => '  - ' + p).join('\n'));
  console.error('\nToglili e mettili nelle variabili d\'ambiente (.env, Render, GitHub Secrets).');
  console.error('Se è un falso allarme, aggiungi il commento "segreti-ok" su quella riga.\n');
  process.exit(1);
}
console.log(`✓ Nessun segreto (${tutto ? files.length + ' file' : righe.length + ' righe nuove'} controllati)`);
