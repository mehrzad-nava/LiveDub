import { AppError } from '../../../shared/errors';
import type { Language } from '../../../shared/types';
export function getVoice(language: Language): SpeechSynthesisVoice | undefined {
  if (!window.speechSynthesis) return undefined;
  const voices = speechSynthesis.getVoices().filter(v => v.lang.replace('_', '-').toLowerCase().split('-')[0] === language);
  return voices.find(v => v.localService) || voices[0];
}
export function speak(text: string, language: Language, volume: number, signal?: AbortSignal, onStart?: () => void): Promise<void> {
  const voice = getVoice(language); if (!voice) return Promise.reject(new AppError('VOICE_MISSING'));
  if (signal?.aborted) return Promise.reject(new AppError('ABORTED'));
  return new Promise((resolve, reject) => {
    const utterance = new SpeechSynthesisUtterance(text); utterance.voice = voice; utterance.lang = voice.lang; utterance.volume = volume;
    const cleanup = () => { clearTimeout(timeout); signal?.removeEventListener('abort', abort); utterance.onend = null; utterance.onerror = null; utterance.onstart = null; };
    const abort = () => { cleanup(); speechSynthesis.cancel(); reject(new AppError('ABORTED')); };
    const timeout = setTimeout(() => { cleanup(); speechSynthesis.cancel(); reject(new AppError('AUDIO_OUTPUT')); }, 20000);
    utterance.onstart = () => onStart?.(); utterance.onend = () => { cleanup(); resolve(); }; utterance.onerror = () => { cleanup(); reject(new AppError('AUDIO_OUTPUT')); };
    signal?.addEventListener('abort', abort, { once: true }); speechSynthesis.speak(utterance);
  });
}
