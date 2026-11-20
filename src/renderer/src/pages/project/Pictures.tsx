// The pictures the learner's own code drew, kept when each step was done (src/core/pictures.ts). One big picture with
// what to look for under it, and, when the same file was drawn by more than one run, each run beside it to compare.
import { useState } from "react";
import type { Picture } from "../../../../shared/ipc.ts";
import { cx, Group, inline } from "../../ui.tsx";

/** The pictures of each file, in the order the files were first drawn. */
function byFile(pictures: Picture[]): Picture[][] {
  const groups = new Map<string, Picture[]>();
  for (const p of pictures) groups.set(p.file, [...(groups.get(p.file) ?? []), p]);
  return [...groups.values()];
}

/** `latest`: only the file drawn last (the Now tab). Without it, every file (the Finish tab). */
export default function Pictures({ pictures, latest = false }: { pictures: Picture[]; latest?: boolean }) {
  if (!pictures.length) return null;
  const groups = byFile(pictures);
  const last = pictures.at(-1)!.file;
  const shown = latest ? groups.filter((g) => g[0]!.file === last) : groups;
  return (
    <div className="flex flex-col gap-7">
      {shown.map((g) => (
        <FilePictures key={g[0]!.file} runs={g} />
      ))}
    </div>
  );
}

function FilePictures({ runs }: { runs: Picture[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const cur = runs.find((r) => r.stepId === picked) ?? runs.at(-1)!;
  const file = cur.file;
  const many = runs.length > 1;
  return (
    <Group
      title={many ? "Your Runs, Side by Side" : "What Your Code Drew"}
      footer={
        many
          ? `Gaide kept a copy each time your code drew ${file}, so a new run doesn’t lose the old one. Click a run to see it big.`
          : `Gaide kept a copy of ${file}. It’s also in your project folder.`
      }
    >
      <figure className="m-0 flex flex-col gap-2.5 p-3">
        {/* Plots from matplotlib have a white background: a white frame keeps them readable in dark mode. */}
        <div className="flex justify-center rounded-[6px] bg-white p-2">
          <img src={cur.src} alt={`${file}, drawn by the step “${cur.title}”`} className="max-h-[340px] max-w-full object-contain" />
        </div>
        <figcaption className="selectable text-[13px] leading-relaxed">
          <span className="font-semibold">{cur.title}</span> <span className="text-label-2">({file})</span>. {inline(cur.look)}
        </figcaption>
      </figure>
      {many && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-2 p-3">
          {runs.map((r) => (
            <button
              key={r.stepId}
              type="button"
              onClick={() => setPicked(r.stepId)}
              aria-pressed={r.stepId === cur.stepId}
              className={cx(
                "flex min-w-0 flex-col gap-1 rounded-[7px] p-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-accent",
                r.stepId === cur.stepId ? "bg-accent-soft ring-1 ring-accent" : "hover:bg-fill",
              )}
            >
              <span className="flex h-[72px] items-center justify-center rounded-[4px] bg-white p-1">
                <img src={r.src} alt="" className="max-h-full max-w-full object-contain" />
              </span>
              <span className="line-clamp-2 text-[11.5px] leading-snug text-label-2">{r.title}</span>
            </button>
          ))}
        </div>
      )}
    </Group>
  );
}
