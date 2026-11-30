import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './app/AuthContext';
import App from './app/App';
import { Toaster } from './app/toast';
import './styles.css';
import './storefront/store.css';
import './baguette.css';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, info) {
    console.error('Unhandled React Error:', error, info);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 32, fontFamily: 'sans-serif', maxWidth: 600, margin: '60px auto', background: '#fff', border: '1px solid #e0d8ce', borderRadius: 12, boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }}>
          <h2 style={{ color: '#a62822', marginTop: 0 }}>Something went wrong loading this view</h2>
          <p style={{ color: '#555', fontSize: 14 }}>{this.state.error?.message || 'An unexpected rendering error occurred.'}</p>
          <div style={{ display: 'flex', gap: 12, marginTop: 20 }}>
            <button onClick={() => window.location.reload()} style={{ padding: '8px 16px', background: '#1d1916', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 600 }}>Reload Page</button>
            <a href="/" style={{ padding: '8px 16px', background: '#eee', color: '#333', textDecoration: 'none', borderRadius: 6, display: 'inline-block', fontWeight: 600 }}>Return Home</a>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <App />
          <Toaster />
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </React.StrictMode>,
);
