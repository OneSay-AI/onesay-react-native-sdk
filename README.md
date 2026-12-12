<picture><source media="(prefers-color-scheme: dark) and (max-width: 600px)" srcset="assets/banner-dark-640.png"><source media="(prefers-color-scheme: light) and (max-width: 600px)" srcset="assets/banner-light-640.png"><source media="(prefers-color-scheme: dark)" srcset="assets/banner-dark-1280.png"><img alt="OneSay React Native SDK: realtime voice for React Native apps" src="assets/banner-light-1280.png" width="100%"></picture>

# OneSay React Native SDK

Add OneSay realtime voice and hardware companion workflows to React Native and Expo applications: pre-join `TokenSource` composition with unmodified upstream `@livekit/react-native`, visitor content consent, and RFC 8628 hardware pairing in TypeScript.

**Preview** · TypeScript · React Native 0.73+ / React 18.2+ · [English](README.md) | [简体中文](README.zh-CN.md)

> APIs may change while this SDK is in preview.

## Features

| Capability | Summary |
| --- | --- |
| LiveKit `TokenSource` bridge | `createOneSayReactNativeTokenSource` delegates to `@onesay/sdk`'s `createOneSayTokenSource` and bridges straight into `TokenSource.custom`, `<LiveKitRoom>`, `useVoiceAssistant`, `<BarVisualizer>`, and stock `Room` without wrapping or hiding native APIs |
| Pre-join admission modes | Guest Agent call links (`POST /v1/agent-calls/join` with automatic in-memory `rejoin_secret` rotation), authenticated Room admission (`POST /v1/rtc/connections` with HTTP 202 preparation retry), and device-initiated calls (`POST /v1/devices/{deviceId}/agent-calls`) |
| Native mobile audio hygiene | `initializeOneSayReactNative`, `startOneSayAudioSession`, and `stopOneSayAudioSession` delegate strictly to stock `@livekit/react-native` `registerGlobals` and `AudioSession`, keeping native OS audio routing and hardware AEC owned exclusively by LiveKit |
| Visitor content consent | `OneSayVisitorConsentController` attaches a non-intrusive monotonic `(state, epoch)` observer to a stock `Room` and performs direct-seat `grant()` / `withdraw()` updates using in-memory secrets only |
| Hardware companion pairing | `OneSayHardwarePairingClient`, `parsePairingQrUrl`, and `normalizePairingUserCode` implement RFC 8628 QR / 6-character Crockford Base32 lookup, claim, and device listing for OneSay OS / ESP-Mosaico companion apps |

## Requirements

- **React Native 0.73 or later** and **React 18.2 or later** (compatible with bare React Native and Expo prebuild / development builds).
- **Upstream LiveKit peer dependencies:** `@livekit/react-native >= 2.7.0`, `@livekit/react-native-webrtc >= 125.0.0`, and `livekit-client >= 2.22.0`.
- **OneSay JavaScript SDK (`@onesay/sdk`):** Declared automatically in `package.json` as `git+https://github.com/OneSay-AI/onesay-js-sdk.git#v0.4.0` over HTTPS (no npm registry publish required and no GitHub SSH key required).
- **OneSay account and project.** Supply the regional OneSay Control API `baseUrl` from runtime configuration (defaulting to `https://api.onesay.com/v1` for Production). Realtime SFU URLs (`serverUrl`) come dynamically from pre-join admission.

## Installation

Install directly from GitHub over HTTPS together with the LiveKit React Native peer dependencies:

```bash
npm install git+https://github.com/OneSay-AI/onesay-react-native-sdk.git#v0.2.0 @livekit/react-native @livekit/react-native-webrtc livekit-client
```

Using `git+https://` avoids requiring a GitHub SSH key (npm's shorter `github:` syntax fetches over SSH).

The release carries its prebuilt files (`dist/`), so installing runs no TypeScript build step.

The package is not published on npm.

## Quick start

### Register globals and create a LiveKit `TokenSource`

```tsx
import * as LiveKitRN from "@livekit/react-native";
import { TokenSource } from "livekit-client";
import {
  createOneSayReactNativeTokenSource,
  initializeOneSayReactNative,
  startOneSayAudioSession,
  stopOneSayAudioSession,
} from "@onesay/react-native";

initializeOneSayReactNative(LiveKitRN);
await startOneSayAudioSession(LiveKitRN);

const onesaySource = createOneSayReactNativeTokenSource({
  mode: "guest",
  baseUrl: "https://api.onesay.com/v1",
  joinSecret,
  displayName: "Mobile Visitor",
});

// Plug directly into stock livekit-client / @livekit/react-native TokenSource.custom:
const livekitSource = onesaySource.toLiveKitTokenSource(TokenSource);
const credentials = await livekitSource.fetch({});

// On hangup:
onesaySource.clearSecrets();
await stopOneSayAudioSession(LiveKitRN);
```

### Hardware companion QR pairing (RFC 8628)

```ts
import { OneSayHardwarePairingClient, parsePairingQrUrl } from "@onesay/react-native";

const parsed = parsePairingQrUrl(scannedQrUrl);
const pairing = new OneSayHardwarePairingClient({
  baseUrl: "https://api.onesay.com/v1",
  tokenProvider: async () => fetchShortLivedUserBearerToken(),
});

const lookup = await pairing.lookupHardwarePairing(parsed.userCode);
const claimed = await pairing.confirmHardwarePairing({
  codeOrQrUrl: parsed.userCode,
  deviceName: "Desk Mosaico",
});
const devices = await pairing.listDevices();
```

Key notes:

- **Configurable regional endpoints:** Pass your regional OneSay Control API `baseUrl` from runtime configuration (`https://api.onesay.com/v1` for Production).
- **Short-lived tokens only:** Mobile apps must never embed `osp_*` server API keys. Both `createOneSayReactNativeTokenSource` and `OneSayHardwarePairingClient` reject `osp_*` credentials and `ServerControlClient`.
- **Server-authoritative JWT expiry:** The SDK never compares JWT `exp` claims against the local device wall clock.
- **Native permissions:** Configure standard iOS (`NSMicrophoneUsageDescription`) and Android (`RECORD_AUDIO`, microphone foreground service on Android 14+) permissions per the upstream `@livekit/react-native` setup guide.

For a full walkthrough including `<LiveKitRoom>`, `useVoiceAssistant`, `<BarVisualizer>`, and `OneSayVisitorConsentController`, see the [Quickstart](docs/QUICKSTART.md).

## Verification scope

- TypeScript compilation (`dist/`), unit and contract checks for `createOneSayReactNativeTokenSource`, `OneSayVisitorConsentController`, `OneSayHardwarePairingClient`, `parsePairingQrUrl`, and static LiveKit composition hygiene guards pass on Node.js 24.
- Native iOS and Android React Native builds, audio session routing, and hardware AEC require a React Native / Expo native build environment and physical mobile devices.

## Examples

| Example | Shows |
| --- | --- |
| [`examples/agent-starter-react-native`](examples/agent-starter-react-native/README.md) | Complete React Native starter combining `initializeOneSayReactNative`, `AudioSession`, `<LiveKitRoom>`, `useVoiceAssistant`, `<BarVisualizer>`, `OneSayVisitorConsentController`, and `OneSayHardwarePairingClient` |

## Documentation

- [Quickstart: AI Agent call and hardware pairing in React Native](docs/QUICKSTART.md)
- [React Native starter example](examples/agent-starter-react-native/README.md)
- [OneSay Developer Portal & API Reference](https://developers.onesay.com)
- [Changelog](CHANGELOG.md)

## Security

Assume the SDK, JavaScript bundle, protocols, and any connection material handled on device can be inspected and reproduced by untrusted clients. Client-side checks grant no authority; OneSay enforces all authorization, consent, delegation, and quota checks on the server.

Never embed platform or provider secrets in an application, and never log real credentials.

To report a vulnerability, see [SECURITY.md](SECURITY.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Contact

- SDK questions: `sdk@onesay.com`
- Security reports: `security@onesay.com` (see [SECURITY.md](SECURITY.md))

## License

OneSay's own source code is licensed under the Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).

Third-party packages retain their own licenses (including `@livekit/react-native`, `@livekit/react-native-webrtc`, and `livekit-client`) and are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
