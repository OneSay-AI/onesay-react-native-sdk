# 安全

## 报告漏洞

请私下发送到`security@onesay.com`，不要提交公开的issue。

请写明SDK版本、React Native / Expo与`@livekit/react-native`版本、复现步骤和影响。不要发送凭据、join secret或访问令牌。OneSay会在3个工作日内确认收到。

## 支持的版本

预览期间，安全修复只提供给最新发布的版本。

| 版本 | 安全修复 |
| --- | --- |
| 最新发布的版本 | 提供 |
| 更早的版本 | 不提供 |

## 本SDK的安全前提

- **客户端是公开的。** React Native JavaScript包体或移动应用二进制中的任何内容都可能被检查和修改。所有授权都在OneSay服务器端检查，对绕过本SDK的客户端也一样。
- **客户端代码中不放长期密钥。** 请由你自己的后端签发短期用户凭据，切勿在移动应用中嵌入`osp_*` API密钥。
- **挂断时清空通话凭据。** 通话结束时请调用`consentController.dispose()`与`tokenSource.clearSecrets()`，并为下一次通话创建新的实例。
- **谨慎对待日志。** 不要记录令牌、join secret、rejoin secret、连接材料或用户内容。

## 依赖

本SDK依赖`@onesay/sdk`（`git+https://github.com/OneSay-AI/onesay-js-sdk.git#v0.5.0`），并由应用提供对等依赖`@livekit/react-native`、`@livekit/react-native-webrtc`、`livekit-client`、`react`与`react-native`，均列于`THIRD_PARTY_NOTICES.md`。应用自身的锁文件记录实际构建版本。如果你认为问题出在某个依赖中，请按上述方式告诉OneSay，也可以向其维护者报告。

## 你的责任

后端的凭据签发、应用的安全存储（Keychain / Android Keystore）、原生权限申请以及用户数据由你负责。
