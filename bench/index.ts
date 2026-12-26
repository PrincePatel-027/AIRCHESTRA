import { startCapture } from './collector';

/** CONTRACTS.md module entry: `startBench(ctx: AudioContext): void` (only with ?bench; src/main.ts calls it).
 *  Collection starts now; a small button stops it and downloads the CSV. */
export function startBench(ctx: AudioContext): void {
  const finish = startCapture(ctx);
  const button = document.createElement('button');
  button.textContent = 'Stop bench and download CSV';
  button.style.cssText = 'position:fixed;bottom:8px;right:8px;z-index:9999';
  button.addEventListener('click', () => {
    finish();
    button.remove();
  });
  document.body.append(button);
}
