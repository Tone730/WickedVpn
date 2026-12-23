import React from "react";
import ReactDOM from "react-dom/client";
import App from "./app/App";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/inter";
import "./styles/global.css";
import { redactLog } from "./lib/enhance";

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) {
    try {
      const logs = JSON.parse(localStorage.getItem("wicked.logs") || "[]");
      logs.push({ at: new Date().toISOString(), level: "error", message: redactLog("Crash: " + error.message) });
      localStorage.setItem("wicked.logs", JSON.stringify(logs.slice(-200)));
    } catch {}
  }
  render() {
    if (!this.state.error) return this.props.children;
    return <div role="alert" style={{ padding: 40, fontFamily: "sans-serif", color: "#edf2ee", background: "#101411", minHeight: "100vh" }}>
      <h1>Wicked VPN hit an error</h1>
      <p>Not a black screen — something crashed. Your settings are saved. Reloading usually fixes it.</p>
      <pre style={{ whiteSpace: "pre-wrap", fontSize: 12 }}>{redactLog(this.state.error.message)}</pre>
      <button onClick={() => location.reload()} style={{ padding: "10px 18px", fontWeight: 700 }}>Reload Wicked VPN</button>
      <button onClick={() => this.setState({ error: null })} style={{ padding: "10px 18px", marginLeft: 8 }}>Try again without reload</button>
    </div>;
  }
}
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode><ErrorBoundary><App /></ErrorBoundary></React.StrictMode>);
