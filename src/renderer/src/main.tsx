import { Component, StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import Ask from "./Ask.tsx";
import Overlay from "./Overlay.tsx";
import { Button, EmptyState } from "./ui.tsx";
import "@fontsource/syne/latin-700.css";
import "@fontsource/pixelify-sans/latin-400.css";
import "./index.css";
import "./looks.css";
import "./look.ts";

// Three kinds of window share this page, picked by the hash: #/overlay (the arrow and bubble on screen),
// #/ask (the ⌥G panel), and everything else is the app window (#/home, #/new, #/project/…, #/settings).
const route = location.hash.replace(/^#\/?/, "").split("/")[0];

/** If the app window can't draw a page, it says so with a way out (without this, the window goes white). */
class Crash extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    const start = () => {
      location.hash = "#/pick";
      location.reload();
    };
    return (
      <div className="app h-screen">
        <EmptyState title="Gaide couldn’t show this page" actions={<Button variant="primary" onClick={start}>Go to the Start Page</Button>}>
          Your projects and your code are safe. Go to the start page, then open your project again.
        </EmptyState>
      </div>
    );
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>{route === "overlay" ? <Overlay /> : route === "ask" ? <Ask /> : <Crash><App /></Crash>}</StrictMode>,
);
