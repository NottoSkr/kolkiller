import "./polyfills";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import "@solana/wallet-adapter-react-ui/styles.css";
import App from "./App";
import KolPage from "./KolPage";
import { SessionProvider } from "./session";
import "./index.css";
import { Component, type ReactNode } from "react";

/** Shows the error on screen (with the browser name) instead of a blank page. */
class Boundary extends Component<{ children: ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) {
    return { err };
  }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div style={{ padding: 16, fontSize: 14 }}>
        <b>KOL Killer hit an error.</b> Screenshot this and send it over:
        <pre style={{ whiteSpace: "pre-wrap", fontSize: 12, marginTop: 8, color: "#ff9aae" }}>
          {String(this.state.err.stack || this.state.err.message)}
          {"\n\n" + navigator.userAgent}
        </pre>
      </div>
    );
  }
}

// Wallets (Phantom, Solflare, Seeker's built-in wallet, etc.) are auto-detected.
// The app never reads chain data from the browser; the server does that.
const PUBLIC_RPC = "https://api.mainnet-beta.solana.com";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Boundary>
    <ConnectionProvider endpoint={PUBLIC_RPC}>
      <WalletProvider wallets={[]} autoConnect>
        <WalletModalProvider>
          <SessionProvider>
            {window.location.pathname.startsWith("/kol/") ? (
              <KolPage handle={((s) => (s.length >= 32 ? s : s.toLowerCase()))(decodeURIComponent(window.location.pathname.slice(5)).replace(/^@/, ""))} />
            ) : (
              <App />
            )}
          </SessionProvider>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
    </Boundary>
  </StrictMode>,
);
