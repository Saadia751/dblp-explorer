import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/ibm-plex-sans/400.css'
import '@fontsource/ibm-plex-sans/500.css'
import '@fontsource/ibm-plex-sans/600.css'
import '@fontsource/ibm-plex-serif/400.css'
import '@fontsource/ibm-plex-mono/400.css'
import './styles/tokens.css'
import './styles/app.css'
import App from './App'

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('Dashboard render failed', error, info) }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <main className="error-screen">
        <h1>This page stopped working</h1>
        <p>{this.state.error.message}</p>
        <button className="primary" type="button" onClick={() => location.reload()}>Reload</button>
      </main>
    )
  }
}

createRoot(document.getElementById('root')!).render(<StrictMode><ErrorBoundary><App /></ErrorBoundary></StrictMode>)
