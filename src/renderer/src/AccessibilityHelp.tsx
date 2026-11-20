// "Let Gaide point at things": the Accessibility permission in three short steps, with a Fix It for the old switch an
// update leaves behind. While it shows, Gaide asks macOS every 2 s, so it says "Done" by itself once the switch is on.
import { useEffect, useRef, useState } from "react";
import { Button } from "./ui.tsx";

export default function AccessibilityHelp({ allowed }: { allowed: boolean }) {
  const [fixed, setFixed] = useState<null | "reset" | "dev">(null);
  // "Done" only when it went from not allowed to allowed while this was open (not on a page that just loaded).
  const wasMissing = useRef(!allowed);
  if (!allowed) wasMissing.current = true;

  useEffect(() => {
    if (allowed) return;
    const t = setInterval(() => void window.api.guide.checkAccessibility(), 2000);
    return () => clearInterval(t);
  }, [allowed]);

  if (allowed)
    return wasMissing.current ? (
      <div role="status" className="rounded-[8px] bg-green-soft px-3 py-2 text-[12.5px]">
        Done: Gaide can point at things now.
      </div>
    ) : null;

  return (
    <div role="alert" className="flex flex-col gap-2.5 rounded-[8px] bg-orange-soft px-3.5 py-3 text-[12.5px] leading-snug">
      <p className="font-semibold">Let Gaide point at things</p>
      <p>Gaide needs your Mac’s Accessibility permission to point at buttons and read errors on your screen. Until then, you see the card without the arrow.</p>
      <ol className="ml-4 flex list-decimal flex-col gap-1">
        <li>
          Click <b>Open System Settings</b>. It opens at Privacy &amp; Security → Accessibility.
        </li>
        <li>
          Find <b>Gaide</b> in the list and turn its switch on. Your Mac asks for your password or Touch ID.
        </li>
        <li>Come back here. Gaide sees the change by itself.</li>
      </ol>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="small" variant="primary" onClick={() => void window.api.guide.openAccessibilitySettings()}>
          Open System Settings
        </Button>
      </div>
      <p className="text-label-2">
        Gaide isn’t in the list, or its switch is on and this still shows? After an update, your Mac can keep an old switch that doesn’t work any more.{" "}
        <Button size="small" onClick={() => void window.api.guide.fixAccessibility().then((reset) => setFixed(reset ? "reset" : "dev"))}>
          Fix It
        </Button>
      </p>
      {fixed === "reset" && <p>Gaide took away its old switch and added a new one. In System Settings, turn the new Gaide switch on.</p>}
      {fixed === "dev" && <p>This is a development run: the switch to turn on is for the app that started Gaide (like Terminal), not Gaide.</p>}
    </div>
  );
}
