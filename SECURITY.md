# Security

## Reporting a vulnerability

Report it privately to `security@onesay.com`. Please do not open a public issue.

Include the SDK version, the React Native / Expo and `@livekit/react-native` versions, the steps to reproduce, and the impact. Do not send credentials, join secrets, or access tokens. OneSay acknowledges receipt within 3 working days.

## Supported versions

During the preview, security fixes go to the latest published version only.

| Version | Security fixes |
| --- | --- |
| Latest published version | Yes |
| Earlier versions | No |

## What this SDK assumes

- **The client is public.** Anything in a React Native JavaScript bundle or mobile binary can be inspected and modified. Every authorization is checked on OneSay's servers, also for a client that bypasses this SDK.
- **No long-lived secret belongs in client code.** Issue short-lived user tokens from your own backend and never embed `osp_*` API keys in mobile apps.
- **Zeroize call secrets on hangup.** Call `consentController.dispose()` and `tokenSource.clearSecrets()` when a call ends and allocate fresh instances for the next call.
- **Treat logs with care.** Do not log tokens, join secrets, rejoin secrets, connection material, or user content.

## Dependencies

This SDK depends on `@onesay/sdk` (`git+https://github.com/OneSay-AI/onesay-js-sdk.git#v0.3.1`) and expects the application to provide peer dependencies `@livekit/react-native`, `@livekit/react-native-webrtc`, `livekit-client`, `react`, and `react-native`, listed in `THIRD_PARTY_NOTICES.md`. Your app's lockfile records the exact versions resolved for your build. If you find a problem that you believe lies in a dependency, report it to OneSay as above; you may also report it to its maintainers.

## Your responsibilities

Your backend's credential issuing, your app's secure storage (Keychain / Android Keystore), your native permission prompts, and your users' data are yours.
