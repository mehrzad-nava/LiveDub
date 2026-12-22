import { Component, type ReactNode } from 'react';
import { errorText } from '../i18n/dictionary';
export class ErrorBoundary extends Component<{ children: ReactNode; onFailure?: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure?.(); }
  render() { if (!this.state.failed) return this.props.children; const language = document.documentElement.lang === 'en' ? 'en' : 'fa'; const text = errorText[language].RENDER; return <main className="fatal"><h1>{text[0]}</h1><p>{text[1]}</p><button onClick={() => location.reload()}>{text[2]}</button></main>; }
}
