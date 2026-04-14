import { Component } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import "./styles/globals.css";

interface ErrorState { hasError: boolean; error: string }

class ErrorBoundary extends Component<{ children: ReactNode }, ErrorState> {
  state: ErrorState = { hasError: false, error: "" };
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message + "\n" + (error.stack ?? "") };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 40, color: "#ff6b6b", background: "#1a1a2e", height: "100vh", fontFamily: "monospace" }}>
          <h1 style={{ fontSize: 24, marginBottom: 16 }}>Retune crashed</h1>
          <pre style={{ fontSize: 12, whiteSpace: "pre-wrap", color: "#ffa8a8" }}>
            {this.state.error}
          </pre>
        </div>
      );
    }
    return this.props.children;
  }
}

const rootEl = document.getElementById("root");
if (rootEl) {
  // No StrictMode — it double-fires effects in React 19 and triggers infinite loops
  createRoot(rootEl).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
}
