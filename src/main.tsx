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

// Wallets (Phantom, Solflare, Seeker's built-in wallet, etc.) are auto-detected.
// The app never reads chain data from the browser; the server does that.
const PUBLIC_RPC = "https://api.mainnet-beta.solana.com";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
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
  </StrictMode>,
);
