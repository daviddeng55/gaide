import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import Ask from "./Ask.tsx";
import Overlay from "./Overlay.tsx";
import "@fontsource/syne/latin-700.css";
import "@fontsource/manrope/latin-400.css";
import "@fontsource/manrope/latin-500.css";
import "./index.css";

// Three kinds of window share this page, picked by the hash: #/overlay (the arrow and bubble on screen),
// #/ask (the ⌥G panel), and everything else is the app window (#/home, #/new, #/project/…, #/settings).
const route = location.hash.replace(/^#\/?/, "").split("/")[0];

createRoot(document.getElementById("root")!).render(
  <StrictMode>{route === "overlay" ? <Overlay /> : route === "ask" ? <Ask /> : <App />}</StrictMode>,
);
