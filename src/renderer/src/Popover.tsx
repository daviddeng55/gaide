// The menu bar popover. For now it only says the app is running; later steps add setup and the plan.
import { useEffect, useState } from "react";
import type { AppStatus } from "../../shared/ipc.ts";

export default function Popover() {
  const [status, setStatus] = useState<AppStatus | null>(null);

  useEffect(() => {
    void window.api.getStatus().then(setStatus);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") void window.api.closeWindow();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex h-screen flex-col gap-3 p-4 text-ink">
      <div className="flex items-center gap-2">
        <span className="h-2 w-2 rounded-full bg-good" aria-hidden />
        <span className="text-[13px] font-semibold">{status?.appName ?? "…"}</span>
        <span className="text-[11px] text-muted">{status ? `v${status.version}` : ""}</span>
      </div>
      <p className="text-[13px] leading-snug text-muted">Running in the menu bar. Setup and your plan will show up here.</p>
      <div className="mt-auto flex items-center justify-between text-[11px] text-muted">
        <span>Model: {status?.model ?? "…"}</span>
        <button className="btn-ghost" onClick={() => void window.api.quit()}>
          Quit
        </button>
      </div>
    </div>
  );
}
