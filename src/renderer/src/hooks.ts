// Live views from the main process (fetched once, then kept up to date by its pushes) and the page router.
import { useCallback, useEffect, useState } from "react";
import type { AiView, AppStatus, GuideView, HomeView, PlanView, TeachView } from "../../shared/ipc.ts";

function useLive<T>(get: () => Promise<T>, subscribe: (cb: (v: T) => void) => () => void): T | null {
  const [v, setV] = useState<T | null>(null);
  useEffect(() => {
    let alive = true;
    void get().then((x) => alive && setV(x));
    const off = subscribe((x) => alive && setV(x));
    return () => {
      alive = false;
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return v;
}

export const useHome = () => useLive<HomeView>(window.api.projects.home, window.api.projects.onChange);
export const useGuide = () => useLive<GuideView>(window.api.guide.view, window.api.guide.onView);
export const usePlan = () => useLive<PlanView>(window.api.plan.view, window.api.plan.onView);
export const useTeach = () => useLive<TeachView>(window.api.teach.view, window.api.teach.onView);
export const useAi = () => useLive<AiView>(window.api.ai.view, window.api.ai.onView);

/** Controls take the accent colour chosen in System Settings, like every other Mac app. */
export function useSystemAccent() {
  useEffect(() => {
    const set = (hex: string) => {
      if (hex) document.documentElement.style.setProperty("--accent", hex);
    };
    void window.api.getAccent().then(set);
    return window.api.onAccent(set);
  }, []);
}

export function useStatus(): AppStatus | null {
  const [s, setS] = useState<AppStatus | null>(null);
  useEffect(() => void window.api.getStatus().then(setS), []);
  return s;
}

// ---------- routing: #/home, #/new, #/project/<id>[/plan|finish], #/settings ----------

export type Route =
  | { page: "home" }
  /** course: a course picked on a card, so its pages show (Pick.tsx). */
  | { page: "pick"; course?: string }
  | { page: "new" }
  | { page: "project"; id: string; tab: "now" | "plan" | "finish" }
  | { page: "settings" }
  | { page: "ideas"; idea?: string }
  | { page: "skills" };

export function parseRoute(hash: string): Route {
  const [page, id, tab] = hash.replace(/^#\/?/, "").split("/");
  if (page === "pick") return id ? { page: "pick", course: id } : { page: "pick" };
  if (page === "new") return { page: "new" };
  if (page === "settings") return { page: "settings" };
  if (page === "ideas") return id ? { page: "ideas", idea: id } : { page: "ideas" };
  if (page === "skills") return { page: "skills" };
  if (page === "project" && id) return { page: "project", id, tab: tab === "plan" || tab === "finish" ? tab : "now" };
  return { page: "home" };
}

export function routeHash(r: Route): string {
  if (r.page === "pick" && r.course) return `#/pick/${r.course}`;
  if (r.page === "project") return `#/project/${r.id}${r.tab === "now" ? "" : `/${r.tab}`}`;
  return `#/${r.page}`;
}

export function useRoute(): [Route, (r: Route | string) => void] {
  const [route, setRoute] = useState(() => parseRoute(location.hash));
  useEffect(() => {
    const onHash = () => setRoute(parseRoute(location.hash));
    window.addEventListener("hashchange", onHash);
    // The app menu (⌘N, ⌘,) asks for pages by name.
    const off = window.api.onNavigate((to) => (location.hash = `#/${to}`));
    return () => {
      window.removeEventListener("hashchange", onHash);
      off();
    };
  }, []);
  const go = useCallback((r: Route | string) => {
    location.hash = typeof r === "string" ? `#/${r}` : routeHash(r);
  }, []);
  return [route, go];
}
