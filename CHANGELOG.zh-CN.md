# 更新日志

[English](CHANGELOG.md) | [简体中文](CHANGELOG.zh-CN.md)

## 0.1.0（预览版）

OneSay React Native SDK（`@onesay/react-native`）首个预览版本。0.x期间API可能变化。

### 新增

- **LiveKit React Native初始化与音频会话辅助方法：** `initializeOneSayReactNative`、`startOneSayAudioSession`与`stopOneSayAudioSession`，直接委托标准`@livekit/react-native`的`registerGlobals`与`AudioSession`。
- **加入前`TokenSource`桥接：** `createOneSayReactNativeTokenSource`直接委托`@onesay/sdk`的`createOneSayTokenSource`（支持访客、带HTTP 202重试的已认证模式及设备模式），并通过`toLiveKitTokenSource(TokenSource)`直接对接标准`livekit-client`与`@livekit/react-native`。
- **访客内容同意控制器：** `OneSayVisitorConsentController`提供非侵入式的单调`(state, epoch)`房间属性观察（涵盖连接与重连同步），以及仅使用内存态凭据的直接席位`grant()`和`withdraw()`。
- **RFC 8628硬件伴侣配对：** `OneSayHardwarePairingClient`、`parsePairingQrUrl`与`normalizePairingUserCode`，支持60秒二维码与6位Crockford Base32查询、认领与设备列表。
- **React Native示例应用（`examples/agent-starter-react-native`）：** 结合`<LiveKitRoom>`、`useVoiceAssistant`、`<BarVisualizer>`、访客内容同意与硬件配对的完整参考应用。
- **预构建`dist/`与GitHub HTTPS依赖配置：** 发布标签自带编译后的`dist/`，并将`@onesay/sdk`依赖直接指向`git+https://github.com/OneSay-AI/onesay-js-sdk.git#v0.3.1`。

### 已知限制

- 未发布至npm；请通过HTTPS从GitHub安装本包及上游LiveKit React Native对等依赖。
- 预构建`dist/`、单元测试、契约检查与LiveKit组合静态门禁已在Node.js 24上验证；原生iOS / Android React Native打包与移动端真机音频验证需要在React Native / Expo原生构建环境及移动真机上执行。
