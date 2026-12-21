// app/racing/[[...tab]]/page.tsx: /racing (Tonight) and /racing/records, /stats, /drivers, /compete.
// One optional catch-all route, so switching tabs keeps the same page mounted.
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import RacingApp from "../RacingApp";
import { competitionActive, parseTab, tabPath, tonightOn } from "../lib/tabs";
import { loadSnapshot } from "../lib/store";
import type { RacingSnapshot } from "../lib/types";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ tab?: string[] }> };

const title = "Sim Racing Leaderboard | Alex Maat";
const description =
  "Live lap times and leaderboards from hot-seat iRacing nights, recorded automatically by SimStats, an app Alex Maat built.";

// The preview card (app/racing/opengraph-image.tsx). Listed explicitly because this page's
// openGraph settings would otherwise replace it.
const image = { url: "/racing/opengraph-image", width: 1200, height: 630, alt: "SimStats: sim racing leaderboard" };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const seg = (await params).tab?.[0];
  const tab = parseTab(seg);
  const url = tab ? tabPath(tab) : "/racing";
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}

export default async function RacingPage({ params }: Props) {
  // Old ?tab= links and the remembered tab for plain /racing are redirected in proxy.ts.
  const segs = (await params).tab ?? [];
  if (segs.length === 1 && segs[0] === "live") redirect("/racing/tonight");
  if (segs.length === 1 && segs[0] === "nights") redirect("/racing/stats"); // Nights became Stats
  const named = segs.length ? parseTab(segs[0]) : null;
  // /racing/stats/<id>: a past competition's results and stats (first published at /racing/compete/<id>)
  if (segs.length === 2 && named === "compete" && /^\d+$/.test(segs[1])) redirect(`/racing/stats/${segs[1]}`);
  const compId = segs.length === 2 && named === "stats" && /^\d+$/.test(segs[1]) ? Number(segs[1]) : null;
  if ((segs.length > 1 && compId == null) || segs.length > 2 || (segs.length === 1 && !named)) notFound();
  let initial: RacingSnapshot;
  try {
    initial = await loadSnapshot();
  } catch {
    initial = { live: null, data: null, now: Date.now() / 1000 };
  }
  // Plain /racing: the competition while one is on, else Tonight if racing tonight, else Records.
  const tab = named ?? (competitionActive(initial.data?.competitions, initial.now) ? "compete" : tonightOn(initial) ? "live" : "records");
  return <RacingApp initial={initial} initialTab={tab} initialCompId={compId} />;
}
