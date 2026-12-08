# 快速入门：在React Native中接入AI Agent通话与硬件配对

[English](QUICKSTART.md) | [简体中文](QUICKSTART.zh-CN.md)

在React Native或Expo应用中通过未修改的`@livekit/react-native`（`<LiveKitRoom>`、`useVoiceAssistant`、`<BarVisualizer>`）接入OneSay AI Agent语音通话，观察并更新访客内容同意，以及使用RFC 8628二维码配对OneSay OS硬件设备。

## 准备工作

- React Native 0.73+与React 18.2+（标准React Native或Expo prebuild / development build）。
- 按上游`@livekit/react-native`指南配置原生权限（iOS：`NSMicrophoneUsageDescription`；Android：`RECORD_AUDIO`及Android 14+前台服务权限）。
- OneSay账号和项目，并从运行时配置提供中枢API `baseUrl`（生产环境为`https://api.onesay.com/v1`）。
- 访客AI Agent通话：由自有后端或通话链接签发的43位`join_secret`。
- 硬件伴侣配对：由Token提供器返回的短期用户Bearer Token（切勿使用`osp_*`服务端API密钥）。

## 1. 安装依赖

```bash
npm install git+https://github.com/OneSay-AI/onesay-react-native-sdk.git#v0.1.0 @livekit/react-native @livekit/react-native-webrtc livekit-client
```

依赖包`@onesay/sdk`会自动通过HTTPS从`git+https://github.com/OneSay-AI/onesay-js-sdk.git#v0.3.1`安装。

## 2. 注册WebRTC全局对象并管理`AudioSession`

在应用启动时调用一次`initializeOneSayReactNative`，并在通话界面生命周期中绑定`startOneSayAudioSession` / `stopOneSayAudioSession`：

```tsx
import * as LiveKitRN from "@livekit/react-native";
import {
  initializeOneSayReactNative,
  startOneSayAudioSession,
  stopOneSayAudioSession,
} from "@onesay/react-native";

initializeOneSayReactNative(LiveKitRN);
```

切勿直接操作iOS `AVAudioSession`或Android `AudioManager`；LiveKit的`AudioSession`独占管理移动端原生音频路由与硬件回声消除。

## 3. 获取加入凭据并通过`<LiveKitRoom>`连接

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
// 渲染 <LiveKitRoom serverUrl={credentials.serverUrl} token={credentials.participantToken} connect={true} audio={true} video={false}>
```

在任何支持上游`livekit-client`或`@livekit/react-native` `TokenSource`的接口中，也可以直接传入`tokenSource.toLiveKitTokenSource(TokenSource)`。

## 4. 观察与更新访客内容同意

与`tokenSource`一同创建`OneSayVisitorConsentController`，先订阅`onConsentChanged`再调用`attachRoom(room)`，并在UI操作中直接调用`grant()` / `withdraw()`：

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

## 5. 干净结束通话

挂断或断开时释放同意控制器、清空内存中的席位凭据、离开通话页面时停止音频会话，并为下一次通话创建新的`tokenSource`与`consentController`实例：

```tsx
detachRoom();
unsub();
consentController.dispose();
tokenSource.clearSecrets();
await stopOneSayAudioSession(LiveKitRN);
```

## 6. 硬件伴侣二维码配对（RFC 8628）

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

## 常见问题

| 错误 / 现象 | 含义与处理 |
| --- | --- |
| `token_invalid`或`authentication_required` | 传入了`osp_*`服务端API密钥、`ServerControlClient`或缺少Bearer Token——请由`tokenProvider`返回短期用户Token |
| `grant_missing`（403）或`room_closed`（409） | 准入被拒绝或房间已关闭——请先重新获取授权，不要直接重试 |
| `pairing_code_invalid`（400）或`pairing_session_expired`（410） | 6位配对码无效或已过期——请在硬件设备上重新发起配对 |
| `device_already_claimed`（409） | 设备已绑定其他所有者——需先解除绑定或撤销原设备 |
| 报错`TokenSource secrets have been cleared` | 调用`clearSecrets()`后的预期行为——请为下一次通话创建新的`tokenSource`与`consentController` |

## 下一步

- [React Native示例应用说明（英文）](../examples/agent-starter-react-native/README.md)
- [OneSay开发者文档与API参考](https://developers.onesay.com/zh-CN/)
- [OneSay JavaScript SDK](https://github.com/OneSay-AI/onesay-js-sdk)
- [OneSay Swift SDK](https://github.com/OneSay-AI/onesay-swift-sdk)
- [OneSay Android SDK](https://github.com/OneSay-AI/onesay-android-sdk)
