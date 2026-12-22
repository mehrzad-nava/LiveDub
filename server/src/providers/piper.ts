import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { resolve } from 'node:path';
import { AppError } from '../../../shared/errors.js';
import type { Language } from '../../../shared/types.js';
import type { Config } from '../config/env.js';
export class Piper {
  private child?: ChildProcessWithoutNullStreams;
  private pending?: { resolve: (v: string) => void; reject: (e: AppError) => void };
  private buffer = '';
  constructor(private config: Config) {}
  synthesize(text: string, target: Language, signal: AbortSignal): Promise<string> {
    if (this.pending || signal.aborted) return Promise.reject(new AppError(signal.aborted ? 'ABORTED' : 'BACKLOG'));
    if (!this.child) {
      const child = spawn(this.config.python, ['-u', resolve('scripts/piper_worker.py'), JSON.stringify(this.config.models)], { windowsHide: true, stdio: 'pipe' }); this.child = child;
      this.child.stdout.setEncoding('utf8');
      this.child.stdout.on('data', (data: string) => { if (this.child !== child) return; this.buffer += data; if (this.buffer.length > 8 * 1024 * 1024) { this.stop(); return; } let i; while ((i = this.buffer.indexOf('\n')) >= 0) { const line = this.buffer.slice(0, i); this.buffer = this.buffer.slice(i + 1); try { const result = JSON.parse(line) as { audio?: string; error?: boolean }; if (result.error || !result.audio) this.pending?.reject(new AppError('PIPER')); else this.pending?.resolve(result.audio); } catch { this.pending?.reject(new AppError('PIPER')); } } });
      this.child.stderr.on('data', () => {});
      child.on('error', () => { if (this.child === child) this.stop(); }); child.on('exit', () => { if (this.child === child) { this.child = undefined; this.pending?.reject(new AppError('PIPER')); } });
    }
    return new Promise<string>((resolveAudio, reject) => {
      const timeout = setTimeout(() => this.stop(), 45000);
      const abort = () => this.stop('ABORTED');
      const finish = () => { clearTimeout(timeout); signal.removeEventListener('abort', abort); this.pending = undefined; };
      this.pending = { resolve: v => { finish(); resolveAudio(v); }, reject: e => { finish(); reject(e); } };
      signal.addEventListener('abort', abort, { once: true });
      this.child!.stdin.write(JSON.stringify({ text, target }) + '\n', e => { if (e) this.stop(); });
    });
  }
  stop(code: 'PIPER' | 'ABORTED' = 'PIPER') { const child = this.child; this.child = undefined; this.buffer = ''; this.pending?.reject(new AppError(code)); child?.kill(); }
}
