# Changelog

[English](CHANGELOG.md) | [简体中文](CHANGELOG.zh-CN.md)

## 0.3.0 (preview)

### Changed

- **Upgraded direct `@onesay/sdk` dependency to `v0.5.0`.** Exported `package.json` now pins `@onesay/sdk` to `git+https://github.com/OneSay-AI/onesay-js-sdk.git#v0.5.0`, bringing `v0.5.0` fixes to apps that use `@onesay/react-native` alongside `@onesay/sdk`: `createConsentRequest`, `getConsentRequest`, and `decideConsentRequest` now accept and honor `region` in `ConsentClientContext`, and `ERROR_CODES` includes published `sandbox_not_configured` (HTTP 503, non-retryable).
- **Peer dependency requirements unchanged.** `@livekit/react-native >= 2.7.0`, `@livekit/react-native-webrtc >= 125.0.0`, `livekit-client >= 2.22.0`, `react >= 18.2.0`, and `react-native >= 0.73.0`.

## 0.2.0 (preview)

### Changed

- **Upgraded direct `@onesay/sdk` dependency to `v0.4.0`.** Exported `package.json` now pins `@onesay/sdk` to `git+https://github.com/OneSay-AI/onesay-js-sdk.git#v0.4.0`, bringing `v0.4.0` capabilities to `createOneSayReactNativeTokenSource` and `OneSayHardwarePairingClient`: optional Production `region` selection (`SDK_REGIONS` `"primary"` / `"cell2"`), authenticated-mode `agent: { mode: "realtime" }` option, Device-mode default `agentProfile: "call"` (replacing `voice.realtime.v1`), `@deprecated` annotations on ignored fetch-level LiveKit agent fields, opt-in Contract Protocols 7 and 8 identities, and removal of client-clock expiry refusals.
- **Peer dependency requirements unchanged.** `@livekit/react-native >= 2.7.0`, `@livekit/react-native-webrtc >= 125.0.0`, `livekit-client >= 2.22.0`, `react >= 18.2.0`, and `react-native >= 0.73.0`.

## 0.1.0 (preview)

The initial preview release of OneSay React Native SDK (`@onesay/react-native`). APIs may change during 0.x.

### Added

- **LiveKit React Native setup & audio session helpers:** `initializeOneSayReactNative`, `startOneSayAudioSession`, and `stopOneSayAudioSession` delegating directly to stock `@livekit/react-native` `registerGlobals` and `AudioSession`.
- **Pre-join `TokenSource` bridge:** `createOneSayReactNativeTokenSource` delegating to `@onesay/sdk`'s `createOneSayTokenSource` (guest, authenticated with HTTP 202 retry, and device modes) with `toLiveKitTokenSource(TokenSource)` for direct composition with stock `livekit-client` and `@livekit/react-native`.
- **Visitor content consent controller:** `OneSayVisitorConsentController` providing non-intrusive monotonic `(state, epoch)` Room attribute observation (across connect and reconnect) plus direct-seat `grant()` and `withdraw()` calls using in-memory secrets only.
- **RFC 8628 hardware companion pairing:** `OneSayHardwarePairingClient`, `parsePairingQrUrl`, and `normalizePairingUserCode` for 60-second QR / 6-character Crockford Base32 lookup, claim, and device listing.
- **React Native starter example (`examples/agent-starter-react-native`):** Complete `<LiveKitRoom>`, `useVoiceAssistant`, `<BarVisualizer>`, visitor consent, and hardware pairing starter app.
- **Prebuilt `dist/` and GitHub HTTPS dependency wiring:** Release tags include compiled `dist/` files and reference `@onesay/sdk` directly via `git+https://github.com/OneSay-AI/onesay-js-sdk.git#v0.3.1`.

### Known limits

- Not published on npm; install over HTTPS from GitHub together with the upstream LiveKit React Native peer dependencies.
- Compiled `dist/` output, unit tests, contract checks, and static LiveKit hygiene guards are verified on Node.js 24. Native iOS and Android React Native builds and physical mobile device audio verification require a React Native / Expo native build environment.
