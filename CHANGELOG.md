# Changelog

[English](CHANGELOG.md) | [简体中文](CHANGELOG.zh-CN.md)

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
