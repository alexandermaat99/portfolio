// Shared by the server page and the client app (which can't export helpers to the server).
export type Tab = "live" | "records" | "stats" | "drivers" | "cars" | "compete" | "schedule";

export const TAB_COOKIE = "racingTab";

export function parseTab(t: string | null | undefined): Tab | null {
  if (t === "nights") return "stats"; // the Nights tab became Stats (old links and cookies)
  if (t === "tonight") return "live";
  return t === "live" || t === "records" || t === "stats" || t === "drivers" || t === "cars" || t === "compete" || t === "schedule" ? t : null;
}

/** URL for a tab: /racing/tonight, /racing/records, ... Plain /racing shows the default tab. */
export function tabPath(t: Tab): string {
  return t === "live" ? "/racing/tonight" : `/racing/${t}`;
}

/** Tonight is only a tab while someone's on the sim, or for a few hours after the last lap of the night.
 *  (The PC's last snapshot can say a session is "open" for days if the PC was switched off.) */
export const LIVE_WINDOW_S = 30;
const TONIGHT_GRACE_S = 6 * 3600;
export function tonightOn(snap: {
  live: { connected: boolean; updated_at: number } | null;
  data: { session_id: number | null; recent_laps: { recorded_at: number }[] } | null;
  now: number;
}): boolean {
  const live = !!snap.live && snap.live.connected && snap.now - snap.live.updated_at < LIVE_WINDOW_S;
  const lastLap = Math.max(0, ...(snap.data?.recent_laps ?? []).map((l) => l.recorded_at));
  return live || (!!snap.data && snap.data.session_id != null && snap.now - lastLap < TONIGHT_GRACE_S);
}

/** While a competition is on (or finished in the last 3 days), it's the main thing: it opens first. */
export function competitionActive(comps: { attack_end: number | null; archived?: number | boolean }[] | undefined, now: number): boolean {
  return (comps ?? []).some((c) => !c.archived && (c.attack_end == null || c.attack_end + 3 * 86400 > now));
}
