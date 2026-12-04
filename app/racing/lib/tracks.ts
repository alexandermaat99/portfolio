// app/racing/lib/tracks.ts: extra info for competition tracks, and tracks that can be picked for a
// competition before anyone has driven them (SimStats corrects the iRacing ID from the first lap).

/** A numbered turn: where its apex is (lap fraction from the start/finish line, from SimStats' outline of the
 *  track) and iRacing's track limit there, if the track rules give one. Same data as SimStats' trackrules.py. */
export interface TurnInfo {
  n: number;
  at: number;
  dir: "left" | "right";
  limit?: string;
}

export interface TrackInfo {
  name: string;
  layout: string;
  location: string;
  lengthKm: number;
  lengthMi: number;
  turns: number;
  map?: string; // light-background image; shown inverted on the dark site
  logo?: string; // black-on-transparent; shown inverted
  corners?: string;
  history: string;
  tips: string;
  turnList?: TurnInfo[];
  limitsRule?: string; // iRacing's general track-limits rule for the track
}

export const KNOWN_TRACKS = [{ track_id: 403, track_config: "Grand Prix", track_name: "Red Bull Ring" }];

const INFO: TrackInfo[] = [
  {
    name: "Red Bull Ring",
    layout: "Grand Prix",
    location: "Spielberg, Styria, Austria",
    lengthKm: 4.31,
    lengthMi: 2.68,
    turns: 10,
    map: "/racing/tracks/red-bull-ring-map.png",
    logo: "/racing/tracks/red-bull-ring-logo.png",
    corners: "T1 Niki Lauda · T4 Rauch · T9 Jochen Rindt",
    history:
      "Opened in 1969 as the Österreichring and home of the Austrian Grand Prix until 1987. Rebuilt as the shorter A1-Ring " +
      "in the 1990s (F1 from 1997 to 2003), then rebuilt again by Red Bull, which brought Formula 1 back in 2014. In 2020 " +
      "it opened the F1 season with back-to-back races, a first.",
    tips:
      "Short and punchy: three big stops (Turns 1, 3 and 4) are where most of the lap time is, and the fast final two " +
      "corners are easy to run wide. Staying inside the white lines there is what makes a lap count.",
    // iRacing's track rules for the Red Bull Ring (saved by the organiser, Dec 2026), in iRacing's numbering.
    limitsRule:
      "A car is within track limits if half the car is within the track's boundaries. The exceptions are the turns " +
      "below: there it's only off track with all 4 wheels past the edge given, and you must rejoin before the end " +
      "of that kerb.",
    turnList: [
      { n: 1, at: 0.1, dir: "right", limit: "On the exit, the edge of the red/white kerb. Careful: the yellow sausage kerb next to it can upset the car." },
      { n: 2, at: 0.25, dir: "left", limit: "The edge of the red/white kerb on the exit, which is on the inside here: don't cut the kink." },
      { n: 3, at: 0.318, dir: "right" },
      { n: 4, at: 0.51, dir: "right" },
      { n: 5, at: 0.555, dir: "right", limit: "The edge of the red/white kerb on the exit, which is on the inside here: don't cut the bend." },
      { n: 6, at: 0.625, dir: "left" },
      { n: 7, at: 0.7, dir: "left", limit: "At the apex, the edge of the red/white kerb. On the exit, the edge of the red/white kerb." },
      { n: 8, at: 0.75, dir: "right", limit: "On the exit, the edge of the green/white kerb." },
      { n: 9, at: 0.875, dir: "right", limit: "On the exit, the edge of the green/white kerb." },
      { n: 10, at: 0.925, dir: "right" },
    ],
  },
];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Info for a track by name + layout (so it still matches after SimStats corrects the ID). */
export function trackInfo(trackName: string, layout: string): TrackInfo | undefined {
  const n = norm(trackName);
  return INFO.find((t) => (n.includes(norm(t.name)) || norm(t.name).includes(n)) && norm(t.layout) === norm(layout));
}
