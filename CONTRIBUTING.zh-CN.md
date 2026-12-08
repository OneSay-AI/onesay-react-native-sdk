# 参与贡献

[English](CONTRIBUTING.md) | [简体中文](CONTRIBUTING.zh-CN.md)

欢迎提交问题（issue）。预览期的规则如下：

- **问题：** 请写明复现步骤、SDK版本、React Native / Expo与`@livekit/react-native`版本、目标iOS/Android系统版本，以及`OneSayError`错误码。
- **SDK核心的合并请求（PR）在0.x期间暂不合并。** 请先在issue中说明问题或需求，由OneSay实现并在之后的版本中发布。
- **`dist/`由OneSay在发布时从`src/`生成；修改只改`src/`。**
- **保持上游LiveKit原样复用。** `@onesay/react-native`直接组合标准`@livekit/react-native`，不封装`Room`或`Session`，也不直接操作原生系统音频单例。
- **请签署提交。** 任何贡献都需要带上Developer Certificate of Origin（使用`git commit -s`），表示你有权提交这些内容。贡献内容采用Apache License 2.0。
- **不要在issue或日志中附上凭据或令牌。** 安全问题请按[SECURITY.zh-CN.md](SECURITY.zh-CN.md)私下报告。
