// Ideas: every interactive picture in one place (shared/concepts.ts), to come back to any time. Steps that teach one
// of these ideas show its picture too, under the step.
import { CONCEPTS } from "../../../shared/concepts.ts";
import { Explore } from "../explore/Explore.tsx";
import { Group, Lead, Page, Toolbar } from "../ui.tsx";

export default function Ideas() {
  return (
    <>
      <Toolbar title="Ideas" />
      <Page className="max-w-[720px]">
        <Lead>Hard ideas in ML, as pictures you can play with. Move a slider or click, and watch the idea happen.</Lead>
        <div className="flex flex-col gap-6">
          {CONCEPTS.map((c) => (
            <Group key={c.id} title={c.label[0]!.toUpperCase() + c.label.slice(1)}>
              <div className="px-4 py-3.5">
                <Explore id={c.id} />
              </div>
            </Group>
          ))}
        </div>
      </Page>
    </>
  );
}
