import type { Advice } from "./analyze";

export interface Shot {
  uri: string;
  width: number;
  height: number;
  advice: Advice | null;
  /** Zoom the photo was taken at, in ×. */
  zoom: number;
  source: "camera" | "gallery";
}

// The photo just taken or picked, handed from the viewfinder to the result screen.
let current: Shot | null = null;

export function setShot(shot: Shot) {
  current = shot;
}

export function getShot(): Shot | null {
  return current;
}
