// The project's settings and the learner's record, on the Plan tab: who writes the code, the coding AI, and the skills
// practised. They were beside the step on Now; there they competed with the one thing to do.
import type { CoachView } from "../../../../shared/ipc.ts";
import { CODING_AI_IDS, CODING_AIS, plansCodingAi, type CodingAiId } from "../../../../shared/codingAi.ts";
import type { Plan } from "../../../../shared/plan.ts";
import { MODE_WORDS, type Mode } from "../../../../shared/mode.ts";
import { useGuide, usePlan } from "../../hooks.ts";
import { Dot, Group, Row, Segmented } from "../../ui.tsx";

export default function ProjectSettings({ plan }: { plan: Plan }) {
  const guide = useGuide();
  const planView = usePlan();
  const mode = planView?.plan?.id === plan.id ? planView.mode : null;
  const ai = CODING_AIS[plan.codingAi];
  const skills = guide?.run?.projectId === plan.id ? guide.coach.skills : [];
  if (!mode && !plansCodingAi(plan) && !skills.length) return null;
  return (
    <div className="grid grid-cols-2 items-start gap-x-6 gap-y-5 max-[760px]:grid-cols-1">
      {mode && <WhoWrites value={mode} />}
      {/* The starter has no coding AI: the learner types every line. */}
      {plansCodingAi(plan) && (
        <div className="flex flex-col gap-2">
          <CodingAi value={plan.codingAi} />
          {guide?.started && (
            <p className="flex items-center gap-2 px-1 text-[11.5px] text-label-2">
              <Dot state={guide.aiConnected ? "good" : "off"} />
              {guide.aiConnected ? `Watching what ${ai.name} changes in this project` : `${ai.name} connects once the folder is a Git repo`}
            </p>
          )}
        </div>
      )}
      <Skills skills={skills} />
    </div>
  );
}

/** Who writes the code from now on. Switching makes the steps still to do again; done ones stay. */
function WhoWrites({ value }: { value: Mode }) {
  return (
    <Group title="Who Writes the Code" footer={`${MODE_WORDS[value]} Switching changes only the steps still to do.`}>
      <Row>
        <Segmented
          label="Who writes the code"
          value={value}
          onChange={(m) => void window.api.plan.setMode(m)}
          options={[
            { value: "hand", label: "By Hand" },
            { value: "claude", label: "With Claude Code" },
          ]}
        />
      </Row>
    </Group>
  );
}

/** The AI tool this project builds with. Switching changes the setup steps that install it and sign in. */
function CodingAi({ value }: { value: CodingAiId }) {
  const a = CODING_AIS[value];
  return (
    <Group title="Coding AI" footer={`${a.name} needs ${a.account}. Switching changes the install and sign-in steps.`}>
      <Row>
        <Segmented
          label="Coding AI"
          value={value}
          onChange={(id) => void window.api.plan.setCodingAi(id)}
          options={CODING_AI_IDS.map((id) => ({ value: id, label: CODING_AIS[id].name }))}
        />
      </Row>
    </Group>
  );
}

const LEVEL_WORDS = { show: "With every step", type: "You type it", recall: "From memory" } as const;

/** The learner's record: each skill they practised in this project's steps, and how much help it gets now. */
function Skills({ skills }: { skills: CoachView["skills"] }) {
  if (!skills.length) return null;
  return (
    <Group title="What You Can Do" footer="Gaide gives less help with a skill each time you do it yourself.">
      {skills.map((k) => (
        <Row key={k.label} className="min-h-[32px] gap-2.5 py-1.5 text-[12.5px]">
          <span className="min-w-0 flex-1 truncate" title={`${k.label}: ${k.solo} by yourself, ${k.helped} with help`}>
            {k.label}
          </span>
          <span className={k.level === "recall" ? "shrink-0 font-semibold" : "shrink-0 text-label-2"}>{LEVEL_WORDS[k.level]}</span>
        </Row>
      ))}
    </Group>
  );
}
