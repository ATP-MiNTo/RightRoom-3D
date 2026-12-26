// Production start (see docs/features/start.md): checks Node and pnpm, installs and builds only
// when the source changed, then serves apps/web/dist with `vite preview` on 127.0.0.1.
// HomeBase runs it through homebase.json with `--port N --no-browser`.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const web = join(root, 'apps', 'web');
const cacheDir = join(root, '.start-cache');
const hashFile = join(cacheDir, 'source-hash');
export const DEFAULT_PORT = 4173;

const SOURCE_ROOTS = ['apps/web', 'packages'];
const SOURCE_FILES = ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'VERSION', '.nvmrc'];
const SKIP = new Set(['node_modules', 'dist', 'dist-pwa', 'coverage', '.vite']);

function fail(message) {
  console.error(`RightRoom-3D: ${message}`);
  process.exit(1);
}

/** Reads `--port N` and `--no-browser`. Returns `{ port, browser }` or `{ error }`. */
export function parseArgs(argv) {
  const options = { port: DEFAULT_PORT, browser: true };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--no-browser') {
      options.browser = false;
    } else if (arg === '--port') {
      const value = Number(argv[i + 1]);
      if (!Number.isInteger(value) || value < 1 || value > 65535) {
        return { error: '--port needs a whole number from 1 to 65535.' };
      }
      options.port = value;
      i += 1;
    } else if (arg !== '--') {
      return { error: `unknown option ${arg}. Options: --port N, --no-browser.` };
    }
  }
  return options;
}

function listFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    if (SKIP.has(name) || name.endsWith('.tsbuildinfo')) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...listFiles(path));
    else out.push(path);
  }
  return out;
}

/** A hash of everything that goes into the build, so it rebuilds only when something changed. */
function sourceHash() {
  const hash = createHash('sha256');
  const files = [
    ...SOURCE_FILES.map((f) => join(root, f)).filter((f) => existsSync(f)),
    ...SOURCE_ROOTS.flatMap((d) => listFiles(join(root, d))),
  ];
  for (const file of files) {
    hash.update(relative(root, file).replaceAll('\\', '/'));
    hash.update(readFileSync(file));
  }
  return hash.digest('hex');
}

/**
 * How to run pnpm without a shell. Run through `pnpm start`, npm_execpath is pnpm's own script,
 * started by this Node. Otherwise `pnpm`, which is `pnpm.cmd` on Windows: that goes through
 * `cmd.exe /d /s /c` with fixed arguments, since Node does not start a .cmd file directly.
 */
function pnpmCommand(args) {
  const script = process.env.npm_execpath;
  if (script && /\.[cm]?js$/.test(script)) return [process.execPath, [script, ...args]];
  if (process.platform === 'win32') return ['cmd.exe', ['/d', '/s', '/c', 'pnpm', ...args]];
  return ['pnpm', args];
}

function runPnpm(args, stdio) {
  const [command, list] = pnpmCommand(args);
  return spawnSync(command, list, { cwd: root, stdio });
}

function pnpm(args) {
  if (runPnpm(args, 'inherit').status !== 0) fail(`pnpm ${args.join(' ')} failed.`);
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.error) fail(options.error);

  const want = Number(
    readFileSync(join(root, '.nvmrc'), 'utf8').trim().replace(/^v/, '').split('.')[0],
  );
  const major = Number(process.versions.node.split('.')[0]);
  if (major < want) fail(`Node ${want} or newer is needed. This is ${process.version}.`);
  if (runPnpm(['--version'], 'ignore').status !== 0) {
    fail('pnpm is not installed. Run "corepack enable" or see https://pnpm.io/installation.');
  }

  const hash = sourceHash();
  const previous = existsSync(hashFile) ? readFileSync(hashFile, 'utf8').trim() : '';
  if (hash !== previous || !existsSync(join(web, 'dist', 'index.html'))) {
    console.log('==> source changed: pnpm install and pnpm build');
    pnpm(['install', '--frozen-lockfile']);
    pnpm(['build']);
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(hashFile, `${hash}\n`);
  } else {
    console.log('==> build is up to date');
  }

  // Vite's own entry, run by this Node: no shell, and a stop reaches the server directly.
  const vite = join(web, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!existsSync(vite)) fail('vite is missing from apps/web. Run "pnpm install".');
  const args = [vite, 'preview', '--host', '127.0.0.1', '--port', String(options.port)];
  args.push('--strictPort');
  if (options.browser) args.push('--open');
  const child = spawn(process.execPath, args, { cwd: web, stdio: 'inherit' });
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
  child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
