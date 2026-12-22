import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import decode from "jpeg-js/lib/decoder";

import { analyzeFrame, type Advice } from "./analyze";

declare function atob(data: string): string;

/** Shrinks a photo to a few thousand pixels on the phone and reads the scene from them. Nothing leaves the device. */
export async function readScene(uri: string, tiltDeg = 0): Promise<Advice> {
  const small = await manipulateAsync(uri, [{ resize: { width: 48 } }], {
    base64: true,
    compress: 0.8,
    format: SaveFormat.JPEG,
  });
  if (!small.base64) throw new Error("no pixels");
  const binary = atob(small.base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const image = decode(bytes, { useTArray: true, formatAsRGBA: true });
  return analyzeFrame(image.data, image.width, image.height, tiltDeg);
}
