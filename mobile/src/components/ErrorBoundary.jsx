import React from 'react';

// Fängt Fehler beim Zeichnen ab. Ohne sie bleibt der Bildschirm nach einem Fehler komplett leer (schwarz).
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Oberfläche abgestürzt:', error, info?.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="screen conn-screen">
        <h1>Da ist etwas schiefgelaufen</h1>
        <p className="hint-box" style={{ textAlign: 'left', wordBreak: 'break-word' }}>
          {String(this.state.error?.message || this.state.error)}
        </p>
        <button className="btn-primary wide" style={{ marginTop: 16, maxWidth: 320 }} onClick={() => location.reload()}>
          Seite neu laden
        </button>
      </div>
    );
  }
}
