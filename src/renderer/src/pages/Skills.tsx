// Your skills: what you can do now, found in the code of the steps you finished, in every project (core/skills.ts).
// Each one says where you first learned it, with a way back there. The ones still ahead are greyed.
import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import type { SkillView } from "../../../core/skills.ts";
import { useHome, type Route } from "../hooks.ts";
import { cx, Group, Lead, Page, Toolbar } from "../ui.tsx";

export default function Skills({ go }: { go: (r: Route | string) => void }) {
  const [skills, setSkills] = useState<SkillView[] | null>(null);
  // A step done in a project changes the home view: read the skills again then.
  const home = useHome();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    window.api.projects
      .skills()
      .then((s) => (setSkills(s), setFailed(false)))
      .catch(() => setFailed(true));
  }, [home]);
  const have = skills?.filter((s) => s.first).length ?? 0;
  return (
    <>
      <Toolbar title="Skills" />
      <Page className="max-w-[720px]">
        <Lead>
          {skills === null
            ? failed
              ? "Gaide couldn’t read your projects. Open this page again to try once more."
              : "Reading your projects…"
            : have === 0
              ? "Every ML project uses the same skills. Finish steps in a course and they show up here, with where you learned each one."
              : `You have ${have} of the ${skills.length} skills every ML project uses. Each one shows where you learned it: go back any time.`}
        </Lead>
        {skills && (
          <Group>
            {skills.map((s) => (
              <div key={s.id} className={cx("flex items-start gap-3 px-4 py-3", !s.first && "text-label-2")}>
                <span
                  className={cx("mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full", s.first ? "bg-green text-black" : "border-[1.5px] border-field-border")}
                  aria-label={s.first ? "Done" : "Not yet"}
                >
                  {s.first && <Check size={12} strokeWidth={3} />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold">{s.label}</p>
                  <p className="text-[13px] leading-snug text-label-2">{s.means}</p>
                  {s.first && (
                    <p className="mt-1 text-[13px] leading-snug">
                      Learned in{" "}
                      <button type="button" className="text-accent underline underline-offset-2" onClick={() => go({ page: "project", id: s.first!.projectId, tab: "plan" })}>
                        {s.first.project}: {s.first.step}
                      </button>
                      {s.times > 1 && <span className="text-label-2"> · practised {s.times} times</span>}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </Group>
        )}
      </Page>
    </>
  );
}
