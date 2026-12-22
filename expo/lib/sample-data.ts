import { Asset } from "expo-asset";

// Sample mode for store screenshots: a link with `lovable-sample-data=1` shows a sample scene in place of the
// live camera, `lovable-sample-data=0` turns it off. Held in memory only, so a restart turns it off.
let on = false;

export function applySampleParam(value: string | string[] | undefined): boolean {
  if (value === "1") on = true;
  else if (value === "0") on = false;
  return on;
}

const scenes = [
  require("../assets/sample/lake.jpg"),
  require("../assets/sample/plov.jpg"),
  require("../assets/sample/night.jpg"),
];

export const sampleSceneCount = scenes.length;

export interface SampleScene {
  uri: string;
  width: number;
  height: number;
}

export async function sampleScene(index: number): Promise<SampleScene> {
  const asset = Asset.fromModule(scenes[((index % scenes.length) + scenes.length) % scenes.length]);
  await asset.downloadAsync();
  return { uri: asset.localUri ?? asset.uri, width: asset.width ?? 3, height: asset.height ?? 4 };
}
