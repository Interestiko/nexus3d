import { createGameShell } from '../docs/examples/game-shell.js';
import type { GameShell } from '../docs/examples/game-shell.js';

interface GameShellFixtureHandle {
  ready: boolean;
  error: string | null;
  shell: GameShell | null;
}

declare global {
  interface Window {
    __gameShellFixture?: GameShellFixtureHandle;
  }
}

const params = new URLSearchParams(window.location.search);
const backend = params.get('backend') === 'webgl2' ? 'webgl2' : 'auto';
const handle: GameShellFixtureHandle = { ready: false, error: null, shell: null };
window.__gameShellFixture = handle;

void createGameShell({ canvas: '#stage', backend, physics: true })
  .then((shell) => {
    handle.shell = shell;
    handle.ready = true;
  })
  .catch((error: unknown) => {
    handle.error = error instanceof Error ? error.message : String(error);
    console.error(error);
  });
