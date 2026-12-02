#!/usr/bin/env node
// Manual foreground companion. No listener, installation, or automatic startup.
import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdir, open, readFile, rename, rm, lstat} from 'node:fs/promises';
import {homedir} from 'node:os';
import {dirname, isAbsolute, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const SITE = 'https://weather-line-recreated.ryan-jones-3545.chatgpt.site';
export function queueArguments(thread, text) {
  if (!UUID.test(thread) || typeof text !== 'string' || !text.trim() || text.length > 2000 || text.includes('\0')) throw Error('Invalid fixed thread or message.');
  return ['queue', '--thread', thread, '--message', text, '--resume'];
}
export async function dispatchJob(job, context) {
  if (!job || !UUID.test(job.id) || !TOKEN.test(job.claimToken)) throw Error('Invalid claimed message.');
  queueArguments(context.thread, job.text);
  const previous = context.journal[job.id];
  if (previous) {
    const status = previous.status === 'sent' ? 'sent' : 'needs-review';
    await context.ack({action: 'ack', id: job.id, claimToken: job.claimToken, status, ...(status === 'needs-review' ? {error: 'DISPATCH_UNCERTAIN'} : {})});
    return status;
  }
  // Durable pre-dispatch record: a crash must never cause automatic replay.
  context.journal[job.id] = {status: 'dispatching', at: Date.now(), claimToken: job.claimToken};
  await context.persist(context.journal);
  let status = 'sent';
  try {await context.run(context.thread, job.text);} catch {status = 'needs-review';}
  context.journal[job.id] = {status, at: Date.now(), claimToken: job.claimToken};
  await context.persist(context.journal);
  await context.ack({action: 'ack', id: job.id, claimToken: job.claimToken, status, ...(status === 'needs-review' ? {error: 'QUEUE_FAILED'} : {})});
  return status;
}
function options(argv) {
  const result = {site: SITE, codex: '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex', journal: join(homedir(), '.local/state/weather-line-codex/dispatch.json'), pair: false};
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--pair') result.pair = true;
    else if (['--site', '--thread', '--codex', '--journal'].includes(flag) && argv[i + 1]) result[flag.slice(2)] = argv[++i];
    else throw Error('Use --thread UUID [--pair] [--site HTTPS_ORIGIN] [--codex ABSOLUTE_PATH] [--journal ABSOLUTE_PATH].');
  }
  if (!UUID.test(result.thread || '') || result.site !== SITE || !isAbsolute(result.codex) || !isAbsolute(result.journal)) throw Error('Supply a fixed --thread UUID and the Weather Line HTTPS origin; paths must be absolute.');
  return result;
}
async function secretInput() {
  process.stdout.write('Companion key (hidden): ');
  let value = '';
  const raw = process.stdin.isTTY;
  if (raw) process.stdin.setRawMode(true);
  process.stdin.setEncoding('utf8'); process.stdin.resume();
  try {
    await new Promise((accept, reject) => {
      const read = chunk => {
        for (const char of chunk) {
          if (char === '\u0003') {cleanup(); reject(Error('Cancelled.')); return;}
          if (char === '\n' || char === '\r') {cleanup(); accept(); return;}
          if (char === '\u007f' || char === '\b') value = value.slice(0, -1); else value += char;
          if (value.length > 200) {cleanup(); reject(Error('Invalid companion key.')); return;}
        }
      };
      const cleanup = () => {process.stdin.off('data', read); process.stdin.pause();};
      process.stdin.on('data', read);
    });
  } finally {if (raw) process.stdin.setRawMode(false); process.stdout.write('\n');}
  if (!TOKEN.test(value)) throw Error('Invalid companion key.'); return value;
}
export async function main(argv = process.argv.slice(2)) {
  const config = options(argv), token = await secretInput();
  const folder = dirname(config.journal); await mkdir(folder, {recursive: true, mode: 0o700});
  if ((await lstat(folder)).isSymbolicLink()) throw Error('Journal directory cannot be a symlink.');
  const lockPath = config.journal + '.lock';
  const lock = await open(lockPath, 'wx', 0o600).catch(() => {throw Error('Another companion may be running. Inspect the journal lock before restarting.');});
  await lock.writeFile(String(process.pid));
  let stopped = false; const stop = () => {stopped = true;}; process.on('SIGINT', stop); process.on('SIGTERM', stop);
  const api = async input => {
    const response = await fetch(config.site + '/api/codex/companion', {method: 'POST', headers: {'content-type': 'application/json', authorization: `Bearer ${token}`}, body: JSON.stringify(input), signal: AbortSignal.timeout(15000), redirect: 'error'});
    if (!response.ok) {const error = Error(`Relay returned HTTP ${response.status}.`); error.status = response.status; throw error;}
    return response.json();
  };
  const persist = async jobs => {
    const temporary = config.journal + '.tmp-' + randomUUID();
    const handle = await open(temporary, 'wx', 0o600);
    try {await handle.writeFile(JSON.stringify({site: config.site, thread: config.thread, jobs})); await handle.sync();} finally {await handle.close();}
    await rename(temporary, config.journal);
    const directory = await open(folder, 'r'); try {await directory.sync();} finally {await directory.close();}
  };
  try {
    let journal = {};
    try {
      const stat = await lstat(config.journal); if (stat.isSymbolicLink() || stat.size > 2_000_000) throw Error('Invalid companion journal.');
      const saved = JSON.parse(await readFile(config.journal, 'utf8'));
      if (saved.site !== config.site || saved.thread !== config.thread || !saved.jobs || typeof saved.jobs !== 'object') throw Error('Journal belongs to a different fixed thread.');
      journal = saved.jobs;
    } catch (error) {if (error.code !== 'ENOENT') throw error;}
    await persist(journal);
    if (config.pair) {const pairing = await api({action: 'pair'}); console.log(`Pair this browser in Weather Line: ${pairing.code} (valid for 5 minutes).`);}
    console.log('Weather Line companion is running in the foreground. Control-C stops it.');
    const run = (thread, text) => new Promise((accept, reject) => execFile(config.codex, queueArguments(thread, text), {shell: false, timeout: 45000, maxBuffer: 256000}, error => error ? reject(error) : accept()));
    while (!stopped) {
      try {
        // Recover a lost acknowledgement without repeating a Codex invocation.
        for (const [id, value] of Object.entries(journal)) {
          if (value.acknowledged || !value.claimToken) continue;
          const status = value.status === 'sent' ? 'sent' : 'needs-review';
          try {await api({action: 'ack', id, claimToken: value.claimToken, status, ...(status === 'needs-review' ? {error: 'DISPATCH_UNCERTAIN'} : {})});}
          catch (error) {if (error.status !== 409) throw error;}
          value.acknowledged = true; await persist(journal);
        }
        const {job} = await api({action: 'claim'});
        if (job && !stopped) {
          const status = await dispatchJob(job, {thread: config.thread, journal, persist, run, ack: api});
          journal[job.id].acknowledged = true; await persist(journal);
          console.log(status === 'sent' ? 'Sent one message to Codex.' : 'A message needs review; it will not be retried automatically.');
        }
      } catch (error) {console.error(error.message === 'Invalid claimed message.' ? error.message : 'Relay or Codex unavailable. Pending work remains queued or needs review.');}
      // Keep a bounded journal beyond the server retention period.
      for (const [id, value] of Object.entries(journal)) if (value.acknowledged && value.at < Date.now() - 7 * 86400000) delete journal[id];
      await new Promise(accept => setTimeout(accept, 3000));
    }
  } finally {process.off('SIGINT', stop); process.off('SIGTERM', stop); await lock.close(); await rm(lockPath, {force: true});}
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(error => {console.error(error.message); process.exitCode = 1;});
