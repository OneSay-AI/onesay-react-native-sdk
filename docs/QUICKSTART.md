# Quickstart: AI Agent call and hardware pairing in React Native

[English](QUICKSTART.md) | [简体中文](QUICKSTART.zh-CN.md)

Connect a React Native or Expo app to a OneSay AI Agent voice call using unmodified `@livekit/react-native` (`<LiveKitRoom>`, `useVoiceAssistant`, `<BarVisualizer>`), observe and update visitor content consent, and pair OneSay OS hardware via RFC 8628 QR codes.

## Prerequisites

- React Native 0.73+ and React 18.2+ (bare React Native or Expo prebuild / development build).
- Native permissions configured per the upstream `@livekit/react-native` guide (`NSMicrophoneUsageDescription` on iOS; `RECORD_AUDIO` and Android 14+ foreground service permissions on Android).
- A OneSay account and project with runtime Control API `baseUrl` configuration (`https://api.onesay.com/v1` for Production).
- For guest AI Agent calls: a 43-character `join_secret` minted by your backend or Agent Call Link.
- For hardware companion pairing: a short-lived user bearer token returned by your token provider (never an `osp_*` server API key).

## 1. Install dependencies

```bash
npm install git+https://github.com/OneSay-AI/onesay-react-native-sdk.git#v0.1.0 @livekit/react-native @livekit/react-native-webrtc livekit-client
```

`@onesay/sdk` is resolved automatically from `git+https://github.com/OneSay-AI/onesay-js-sdk.git#v0.3.1` over HTTPS.

## 2. Register WebRTC globals and manage `AudioSession`

Call `initializeOneSayReactNative` once at app startup, and bind `startOneSayAudioSession` / `stopOneSayAudioSession` to your call screen lifecycle:

```tsx
import * as LiveKitRN from "@livekit/react-native";
import {
  initializeOneSayReactNative,
  startOneSayAudioSession,
  stopOneSayAudioSession,
} from "@onesay/react-native";

initializeOneSayReactNative(LiveKitRN);
```

Never touch iOS `AVAudioSession` or Android `AudioManager` directly; LiveKit's `AudioSession` owns native mobile audio routing and hardware AEC.

## 3. Fetch credentials and connect with `<LiveKitRoom>`

```tsx
import { LiveKitRoom } from "@livekit/react-native";
import { createOneSayReactNativeTokenSource } from "@onesay/react-native";

const tokenSource = createOneSayReactNativeTokenSource({
  mode: "guest",
  baseUrl: apiBaseUrl,
  joinSecret,
  displayName: "Mobile Visitor",
});

const credentials = await tokenSource.fetch();
// Render <LiveKitRoom serverUrl={credentials.serverUrl} token={credentials.participantToken} connect={true} audio={true} video={false}>
```

You can also pass `tokenSource.toLiveKitTokenSource(TokenSource)` wherever upstream `livekit-client` or `@livekit/react-native` accepts a `TokenSource`.

## 4. Observe and update visitor content consent

Construct `OneSayVisitorConsentController` alongside `tokenSource`, subscribe to `onConsentChanged` before `attachRoom(room)`, and call `grant()` / `withdraw()` directly from your UI:

```tsx
import { OneSayVisitorConsentController } from "@onesay/react-native";

const consentController = new OneSayVisitorConsentController({
  baseUrl: apiBaseUrl,
  joinSecret,
  tokenSource,
});

const unsub = consentController.onConsentChanged(setConsent);
const detachRoom = consentController.attachRoom(room);

await consentController.grant({ noticeVersion: "v1" });
await consentController.withdraw();
```

## 5. End the call cleanly

On hangup or disconnect, dispose the consent controller, zeroize in-memory secrets, stop the audio session when leaving the call screen, and allocate fresh `tokenSource` + `consentController` instances for the next call:

```tsx
detachRoom();
unsub();
consentController.dispose();
tokenSource.clearSecrets();
await stopOneSayAudioSession(LiveKitRN);
```

## 6. Hardware companion QR pairing (RFC 8628)

```ts
import { OneSayHardwarePairingClient, parsePairingQrUrl } from "@onesay/react-native";

const parsed = parsePairingQrUrl(scannedQrUrl);
const pairing = new OneSayHardwarePairingClient({
  baseUrl: apiBaseUrl,
  tokenProvider: async () => fetchShortLivedUserBearerToken(),
});

const lookup = await pairing.lookupHardwarePairing(parsed.userCode);
const claimed = await pairing.confirmHardwarePairing({
  codeOrQrUrl: parsed.userCode,
  deviceName: "Desk Mosaico",
});
const devices = await pairing.listDevices();
```

## Troubleshooting

| Error / symptom | Meaning and action |
| --- | --- |
| `token_invalid` or `authentication_required` | A server `osp_*` API key, `ServerControlClient`, or missing bearer token was supplied — return a short-lived user token from `tokenProvider` |
| `grant_missing` (403) or `room_closed` (409) | Admission was refused or the Room closed — obtain fresh authorization instead of retrying |
| `pairing_code_invalid` (400) or `pairing_session_expired` (410) | The 6-character pairing code is invalid or expired — restart pairing on the hardware device |
| `device_already_claimed` (409) | The device is already bound to another owner — revoke or unbind it first |
| `TokenSource secrets have been cleared` | Expected after `clearSecrets()` — allocate a fresh `tokenSource` and `consentController` for the next call |

## Next

- [React Native starter app](../examples/agent-starter-react-native/README.md)
- [OneSay Developer Portal & API Reference](https://developers.onesay.com)
- [OneSay JavaScript SDK](https://github.com/OneSay-AI/onesay-js-sdk)
- [OneSay Swift SDK](https://github.com/OneSay-AI/onesay-swift-sdk)
- [OneSay Android SDK](https://github.com/OneSay-AI/onesay-android-sdk)
