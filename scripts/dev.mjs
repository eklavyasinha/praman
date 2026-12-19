import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const backendDir = resolve(rootDir, 'backend');
const frontendDir = resolve(rootDir, 'frontend');
const backendOnly = process.argv.includes('--backend-only');

const isWin = process.platform === 'win32';
const venvPython = resolve(
  backendDir,
  '.venv',
  isWin ? 'Scripts' : 'bin',
  isWin ? 'python.exe' : 'python'
);
const pythonCmd = existsSync(venvPython) ? venvPython : isWin ? 'python' : 'python3';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const children = [];
let shuttingDown = false;

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) {
      try {
        child.kill('SIGTERM');
      } catch {
        // Ignore already-exited process errors
      }
    }
  }
  setTimeout(() => process.exit(exitCode), 300).unref();
}

function prefixStream(stream, label, color) {
  let buffer = '';
  stream.on('data', (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (line.length > 0) {
        process.stdout.write(`${color}[${label}]\x1b[0m ${line}\n`);
      }
    }
  });
  stream.on('end', () => {
    if (buffer.length > 0) {
      process.stdout.write(`${color}[${label}]\x1b[0m ${buffer}\n`);
    }
  });
}

function launch(label, command, args, cwd, color) {
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, PYTHONUNBUFFERED: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  prefixStream(child.stdout, label, color);
  prefixStream(child.stderr, label, color);
  child.on('exit', (code) => {
    if (!shuttingDown) {
      console.error(`[${label}] exited with code ${code ?? 1}`);
      shutdown(code ?? 1);
    }
  });
  children.push(child);
  return child;
}

console.log('Starting Praman (independent portfolio prototype — Demo mode)...');
console.log('Backend API : http://127.0.0.1:8000');
if (!backendOnly) {
  console.log('Frontend UI : http://127.0.0.1:5173');
}

launch(
  'api',
  pythonCmd,
  ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8000', '--reload'],
  backendDir,
  '\x1b[36m'
);

if (!backendOnly) {
  launch('web', npmCmd, ['run', 'dev'], frontendDir, '\x1b[34m');
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
