<picture><source media="(prefers-color-scheme: dark) and (max-width: 600px)" srcset="assets/banner-dark-640.png"><source media="(prefers-color-scheme: light) and (max-width: 600px)" srcset="assets/banner-light-640.png"><source media="(prefers-color-scheme: dark)" srcset="assets/banner-dark-1280.png"><img alt="OneSay React Native SDK：面向React Native应用的实时语音" src="assets/banner-light-1280.png" width="100%"></picture>

# OneSay React Native SDK

为React Native与Expo应用接入OneSay实时语音与硬件伴侣能力：直接组合未修改上游`@livekit/react-native`的加入前`TokenSource`、访客内容同意及RFC 8628硬件配对，使用TypeScript编写。

**预览版** · TypeScript · React Native 0.73+ / React 18.2+ · [English](README.md) | [简体中文](README.zh-CN.md)

> 预览期间API可能变化。

## 功能

| 能力 | 说明 |
| --- | --- |
| LiveKit `TokenSource`桥接 | `createOneSayReactNativeTokenSource`直接委托`@onesay/sdk`的`createOneSayTokenSource`，无缝对接`TokenSource.custom`、`<LiveKitRoom>`、`useVoiceAssistant`、`<BarVisualizer>`与标准`Room`，不封装也不隐藏原生API |
| 加入前准入模式 | 支持访客Agent通话链接（`POST /v1/agent-calls/join`，内置内存态`rejoin_secret`轮换）、已认证房间准入（`POST /v1/rtc/connections`，内置HTTP 202准备态重试）及设备发起通话（`POST /v1/devices/{deviceId}/agent-calls`） |
| 移动端原生音频管理 | `initializeOneSayReactNative`、`startOneSayAudioSession`与`stopOneSayAudioSession`严格委托标准`@livekit/react-native`的`registerGlobals`与`AudioSession`，原生系统音频路由与硬件回声消除始终由LiveKit独占管理 |
| 访客内容同意 | `OneSayVisitorConsentController`向标准`Room`附加非侵入式单调`(state, epoch)`状态观察器，并仅使用内存态凭据执行直接席位`grant()` / `withdraw()`更新 |
| 硬件伴侣配对 | `OneSayHardwarePairingClient`、`parsePairingQrUrl`与`normalizePairingUserCode`支持OneSay OS / ESP-Mosaico伴侣应用的RFC 8628二维码与6位Crockford Base32查询、认领及设备列表 |

## 环境要求

- **React Native 0.73或更高版本**与**React 18.2或更高版本**（兼容标准React Native与Expo prebuild / development build工程）。
- **上游LiveKit对等依赖（peerDependencies）：** `@livekit/react-native >= 2.7.0`、`@livekit/react-native-webrtc >= 125.0.0`与`livekit-client >= 2.22.0`。
- **OneSay JavaScript SDK（`@onesay/sdk`）：** `package.json`已直接声明为`git+https://github.com/OneSay-AI/onesay-js-sdk.git#v0.3.1`（通过HTTPS拉取，无需npm仓库发布，也无需GitHub SSH密钥）。
- **OneSay账号和项目。** 请从运行时配置传入所在地域的OneSay中枢API `baseUrl`（生产环境默认`https://api.onesay.com/v1`）。实时SFU地址（`serverUrl`）由加入前准入响应动态下发。

## 安装

直接通过HTTPS从GitHub安装本包以及LiveKit React Native对等依赖：

```bash
npm install git+https://github.com/OneSay-AI/onesay-react-native-sdk.git#v0.1.0 @livekit/react-native @livekit/react-native-webrtc livekit-client
```

使用`git+https://`无需配置GitHub SSH密钥（npm简写`github:`通过SSH拉取）。

发布版本自带构建好的文件（`dist/`），安装时不会执行TypeScript构建。

这个包没有发布到npm。

## 快速入门

### 注册全局WebRTC并创建LiveKit `TokenSource`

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

// 直接对接标准 livekit-client / @livekit/react-native 的 TokenSource.custom：
const livekitSource = onesaySource.toLiveKitTokenSource(TokenSource);
const credentials = await livekitSource.fetch({});

// 挂断时：
onesaySource.clearSecrets();
await stopOneSayAudioSession(LiveKitRN);
```

### 硬件伴侣二维码配对（RFC 8628）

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

关键说明：

- **可配置的地域端点：** 从运行时应用配置传入目标地域的OneSay中枢API `baseUrl`（生产环境为`https://api.onesay.com/v1`）。
- **仅使用短期Token：** 移动应用切勿内嵌`osp_*`服务端API密钥。`createOneSayReactNativeTokenSource`与`OneSayHardwarePairingClient`均会拒绝`osp_*`凭据以及`ServerControlClient`。
- **服务端权威校验JWT过期：** SDK不在本地拿设备系统时钟比对JWT `exp`。
- **原生系统权限：** 请按照上游`@livekit/react-native`配置指南声明iOS（`NSMicrophoneUsageDescription`）与Android（`RECORD_AUDIO`及Android 14+麦克风前台服务）权限。

包含`<LiveKitRoom>`、`useVoiceAssistant`、`<BarVisualizer>`与`OneSayVisitorConsentController`的完整步骤请阅读[快速入门](docs/QUICKSTART.zh-CN.md)。

## 验证范围说明

- TypeScript预构建产物（`dist/`）、`createOneSayReactNativeTokenSource`、`OneSayVisitorConsentController`、`OneSayHardwarePairingClient`、`parsePairingQrUrl`的单元测试与契约校验，以及LiveKit组合静态门禁均已在Node.js 24上通过。
- 原生iOS / Android React Native工程打包、音频会话路由与真机硬件回声消除需要在React Native / Expo原生构建环境及移动真机上完成验证。

## 示例

| 示例 | 说明 |
| --- | --- |
| [`examples/agent-starter-react-native`](examples/agent-starter-react-native/README.md) | 完整的React Native参考应用，结合`initializeOneSayReactNative`、`AudioSession`、`<LiveKitRoom>`、`useVoiceAssistant`、`<BarVisualizer>`、`OneSayVisitorConsentController`与`OneSayHardwarePairingClient` |

## 文档

- [快速入门：在React Native中接入AI Agent通话与硬件配对](docs/QUICKSTART.zh-CN.md)
- [React Native示例说明（英文）](examples/agent-starter-react-native/README.md)
- [OneSay开发者文档与API参考](https://developers.onesay.com/zh-CN/)
- [更新日志](CHANGELOG.zh-CN.md)

## 安全

请假定SDK、JavaScript产物、协议及设备端处理的连接材料均可被不受信任的客户端观察和复现。客户端内的检查不授予任何权限，所有鉴权、用户同意、委托与额度检查均由OneSay服务端统一执行。

切勿在应用中嵌入平台或服务商密钥，也不要在日志中输出真实凭据。

报告安全漏洞请见[SECURITY.zh-CN.md](SECURITY.zh-CN.md)。

## 参与贡献

请见[CONTRIBUTING.zh-CN.md](CONTRIBUTING.zh-CN.md)。

## 联系方式

- SDK咨询：`sdk@onesay.com`
- 安全报告：`security@onesay.com`（见[SECURITY.zh-CN.md](SECURITY.zh-CN.md)）

## 许可证

OneSay自身源代码采用Apache License 2.0，详见[LICENSE](LICENSE)与[NOTICE](NOTICE)。

第三方软件包保留各自许可证（包括`@livekit/react-native`、`@livekit/react-native-webrtc`与`livekit-client`），列于[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
