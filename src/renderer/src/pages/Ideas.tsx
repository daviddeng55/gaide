import { useEffect } from "react";
// Ideas: every interactive picture in one place (shared/concepts.ts), to come back to any time. Steps that teach one
// of these ideas show its picture too, under the step.
import { CONCEPTS, LEARNING_ORDER } from "../../../shared/concepts.ts";
import { Explore } from "../explore/Explore.tsx";
import { useHome } from "../hooks.ts";
import { Group, Lead, Page, Toolbar, Where } from "../ui.tsx";

/** `idea`: the one to scroll to (the card's "Try It" opens the window here). */
export default function Ideas({ idea }: { idea?: string }) {
  const home = useHome();
  useEffect(() => {
    if (idea) document.getElementById(`idea-${idea}`)?.scrollIntoView({ block: "start" });
  }, [idea]);
  return (
    <>
      <Toolbar title="Ideas" />
      <Where trail={[{ label: "Ideas" }]}>Play with the hard ideas of ML here, any time.{home?.projects.length ? " Your project waits where you left it." : ""}</Where>
      <Page className="max-w-[720px]">
        <Lead>Hard ideas in ML, as pictures you can play with. Move a slider or click, and watch the idea happen.</Lead>
        <div className="flex flex-col gap-6">
          {LEARNING_ORDER.map((id) => CONCEPTS.find((c) => c.id === id)!).map((c) => (
            <Group key={c.id} title={c.label[0]!.toUpperCase() + c.label.slice(1)}>
              <div id={`idea-${c.id}`} className="scroll-mt-24 px-4 py-3.5">
                <Explore id={c.id} />
              </div>
            </Group>
          ))}
        </div>
      </Page>
    </>
  );
}
