// app/racing/lib/poll.ts: "Up for another cup?" on the Compete tab. One vote per driver (picked from the driver
// list), kept on the website (Upstash). The browser that votes gets a token back: only it (or the organiser) can
// change that driver's vote, so nobody can vote twice or overwrite someone else. Everyone can see who voted.
// Feedback (optional) is private: only the organiser (signed in on the admin page) sees it.

import { randomBytes, timingSafeEqual } from "crypto";
import { hashAll, hashSet } from "./store";

export const POLL = {
  id: "next-cup-2027",
  question: "Up for another cup?",
  interest: [
    { key: "yes", label: "I'm in" },
    { key: "maybe", label: "Maybe" },
    { key: "no", label: "Not this time" },
  ],
  // Favourites for GT / sports cars on iRacing (lap times that suit hot-seat nights). Pick as many as you like.
  tracks: [
    { key: "spa", label: "Spa" },
    { key: "suzuka", label: "Suzuka" },
    { key: "road_atlanta", label: "Road Atlanta" },
    { key: "road_america", label: "Road America" },
    { key: "cota", label: "Circuit of the Americas" },
    { key: "watkins_glen", label: "Watkins Glen" },
    { key: "laguna_seca", label: "Laguna Seca" },
    { key: "bathurst", label: "Mount Panorama (Bathurst)" },
    { key: "nurburgring_gp", label: "Nürburgring GP" },
    { key: "imola", label: "Imola" },
    { key: "silverstone", label: "Silverstone" },
    { key: "interlagos", label: "Interlagos" },
    { key: "monza", label: "Monza" },
    { key: "sebring", label: "Sebring" },
    { key: "zandvoort", label: "Zandvoort" },
    { key: "brands_hatch", label: "Brands Hatch" },
    { key: "other", label: "Other" },
    { key: "any", label: "No preference" },
  ],
} as const;

export type Interest = (typeof POLL.interest)[number]["key"];
export type TrackPick = (typeof POLL.tracks)[number]["key"];
export interface Vote { driver_id: number; interest: Interest; tracks: TrackPick[]; other: string | null; at: number; token?: string; feedback?: string | null }
export type PublicVote = Omit<Vote, "token" | "feedback">;
export const FEEDBACK_MAX = 600;

const KEY = `racing:poll:${POLL.id}`;
const pub = ({ token: _t, feedback: _f, ...v }: Vote): PublicVote => { void _t; void _f; return v; };

export async function loadVotes(): Promise<PublicVote[]> {
  return (await allVotes()).map(pub);
}

/** The organiser's view: feedback, newest first (private). */
export async function loadFeedback(): Promise<{ driver_id: number; feedback: string; at: number }[]> {
  return (await allVotes()).filter((v) => v.feedback).map((v) => ({ driver_id: v.driver_id, feedback: v.feedback as string, at: v.at }))
    .sort((a, b) => b.at - a.at);
}

async function allVotes(): Promise<Vote[]> {
  const h = await hashAll(KEY);
  return Object.values(h).flatMap((v) => {
    try {
      const x = JSON.parse(v) as Vote & { track?: TrackPick | null };
      return [{ ...x, tracks: x.tracks ?? (x.track ? [x.track] : []) }];
    } catch { return []; }
  })
    .sort((a, b) => a.at - b.at);
}

const INTERESTS = new Set<string>(POLL.interest.map((x) => x.key));
const TRACKS = new Set<string>(POLL.tracks.map((x) => x.key));

/** Vote, or change your vote (with the token from the first time, or as the organiser). Returns the token. */
export async function vote(input: { driver_id: number; interest: string; tracks?: unknown; other?: string | null; feedback?: string | null },
  token: string | null, admin: boolean): Promise<string> {
  if (!INTERESTS.has(input.interest)) throw new Error("Pick yes, maybe or no");
  const interest = input.interest as Interest;
  let tracks: TrackPick[] = [];
  let other: string | null = null;
  if (interest !== "no") {
    const raw = Array.isArray(input.tracks) ? input.tracks : [];
    tracks = [...new Set(raw.filter((t): t is TrackPick => typeof t === "string" && TRACKS.has(t)))];
    if (tracks.includes("any")) tracks = ["any"];   // no preference means just that
    if (!tracks.length) throw new Error("Pick at least one track (or no preference)");
    if (tracks.includes("other")) {
      other = (input.other ?? "").replace(/\s+/g, " ").trim().slice(0, 40) || null;
      if (!other) throw new Error("Which other track?");
    }
  }
  const existing = (await hashAll(KEY))[String(input.driver_id)];
  let keep: string | null = null;
  let oldFeedback: string | null = null;
  if (existing) {
    const old = JSON.parse(existing) as Vote;
    const ok = !!token && !!old.token && token.length === old.token.length && timingSafeEqual(Buffer.from(token), Buffer.from(old.token));
    if (!ok && !admin) throw new Error("That driver has already voted. Only the device they voted from can change it (or ask Alex).");
    keep = old.token ?? null;
    oldFeedback = old.feedback ?? null;
  }
  const t = keep ?? randomBytes(16).toString("hex");
  // (changing a vote with the box left empty keeps what they wrote before: the form can't show it back to them)
  const feedback = (input.feedback ?? "").trim().slice(0, FEEDBACK_MAX) || oldFeedback;
  const v: Vote = { driver_id: input.driver_id, interest, tracks, other, at: Date.now() / 1000, token: t, feedback };
  await hashSet(KEY, String(input.driver_id), JSON.stringify(v));
  return t;
}
