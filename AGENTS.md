# MyCam

- The phone app lives in `expo/` (Expo Router, NativeWind). There is no web app or backend.
- Scene analysis runs on the phone: `expo/lib/analyze.ts` is pure logic (tested with `bun test` from `expo/`), `expo/lib/frame.ts` feeds it pixels. Why: advice must be instant and work without an account.
- Advice rules (framing, zoom, filter) change in `expo/lib/analyze.ts` together with `expo/lib/analyze.test.ts`.
