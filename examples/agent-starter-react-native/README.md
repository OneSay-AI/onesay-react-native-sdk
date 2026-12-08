# OneSay Voice Agent Starter (React Native)

Minimal React Native voice agent starter modeled directly on `livekit-examples/agent-starter-react-native`.

## What This Starter Shows

1. Registering WebRTC globals through stock `@livekit/react-native` (`initializeOneSayReactNative`).
2. Managing native mobile audio exclusively via stock `@livekit/react-native` `AudioSession` (`startOneSayAudioSession` / `stopOneSayAudioSession`).
3. Fetching pre-join room credentials via `createOneSayReactNativeTokenSource` and connecting directly with stock `<LiveKitRoom>`, `useVoiceAssistant`, and `<BarVisualizer>`.
4. Observing and updating visitor conversation content consent with `OneSayVisitorConsentController` attached non-intrusively to the stock `Room`.
5. Optional 60-second RFC 8628 QR / 6-character hardware pairing for ESP-Mosaico / OneSay OS companion apps via `OneSayHardwarePairingClient`.

## Prerequisites

Install peer dependencies in your React Native or Expo prebuild app:

```bash
npm install git+https://github.com/OneSay-AI/onesay-react-native-sdk.git#v0.1.0 @livekit/react-native @livekit/react-native-webrtc livekit-client
```

Configure standard iOS (`NSMicrophoneUsageDescription`) and Android (`RECORD_AUDIO`, foreground service with `microphone|connectedDevice` on Android 14+) permissions per the upstream `@livekit/react-native` setup guide.

## Usage

Render `<App>` from [App.tsx](App.tsx) with runtime configuration:

```tsx
<App
  apiBaseUrl="https://api.onesay.com/v1"
  joinSecret={callLinkJoinSecret}
  displayName="Mobile Visitor"
  userTokenProvider={async () => shortLivedUserBearerToken}
/>
```

Do not embed long-lived server credentials (`osp_*`) in mobile apps.
