import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const backendDir = path.join(rootDir, 'backend');
const frontendDir = path.join(rootDir, 'frontend');

function resolveFrontendPort() {
  const args = process.argv.slice(2);
  const idx = args.indexOf('--port');
  if (idx !== -1 && args[idx + 1]) {
    const parsed = Number(args[idx + 1]);
    if (Number.isInteger(parsed) && parsed > 0) return String(parsed);
  }
  const envPort = Number(process.env.PORT || 0);
  if (Number.isInteger(envPort) && envPort > 0) return String(envPort);
  return '3000';
}

function ensureInstalled(dir, markerRelativePath, label) {
  const marker = path.join(dir, markerRelativePath);
  if (fs.existsSync(marker)) return;
  console.log(`[CodePilot Dev] Installing ${label} dependencies...`);
  const res = spawnSync('npm', ['install'], {
    cwd: dir,
    env: process.env,
    stdio: 'inherit',
  });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

ensureInstalled(backendDir, path.join('node_modules', '.bin', 'tsx'), 'backend');
ensureInstalled(frontendDir, path.join('node_modules', '.bin', 'vite'), 'frontend');

const frontendPort = resolveFrontendPort();
const backendPort = frontendPort === '3001' ? '3002' : '3001';

const backendProc = spawn('npm', ['run', 'dev'], {
  cwd: backendDir,
  env: {
    ...process.env,
    PORT: backendPort,
    NODE_ENV: process.env.NODE_ENV === 'production' ? 'development' : (process.env.NODE_ENV || 'development'),
  },
  stdio: 'inherit',
});

const frontendEnv = {
  ...process.env,
  VITE_DEV_API_PROXY: `http://127.0.0.1:${backendPort}`,
};
delete frontendEnv.PORT;

const frontendProc = spawn(
  'npx',
  ['vite', '--port', frontendPort, '--host', '0.0.0.0'],
  {
    cwd: frontendDir,
    env: frontendEnv,
    stdio: 'inherit',
  }
);

let shuttingDown = false;
function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (!backendProc.killed) backendProc.kill('SIGTERM');
  if (!frontendProc.killed) frontendProc.kill('SIGTERM');
  setTimeout(() => process.exit(exitCode), 150);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

backendProc.on('exit', (code) => {
  if (!shuttingDown) {
    console.error(`[CodePilot Dev] Backend process exited with code ${code ?? 1}`);
    shutdown(code ?? 1);
  }
});

frontendProc.on('exit', (code) => {
  if (!shuttingDown) {
    console.error(`[CodePilot Dev] Frontend process exited with code ${code ?? 1}`);
    shutdown(code ?? 1);
  }
});
