import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import Overlay from "./Overlay.tsx";
import Plan from "./Plan.tsx";
import Popover from "./Popover.tsx";
import "./index.css";

// One page, several screens, picked by the hash: #/popover (menu bar), #/overlay (arrow + bubble), #/plan (picker + editor).
const [route] = location.hash.replace(/^#\/?/, "").split("/");
// A window reused for another screen only changes the hash, which doesn't reload the page: reload so it shows.
window.addEventListener("hashchange", () => location.reload());
document.body.className = ["popover", "overlay"].includes(route) ? "bg-transparent" : "bg-surface";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {route === "overlay" ? <Overlay /> : route === "plan" ? <Plan /> : <Popover />}
  </StrictMode>,
);
