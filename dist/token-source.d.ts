import { type OneSayTokenSource, type OneSayTokenSourceAdmission, type OneSayTokenSourceFetchOptions, type OneSayTokenSourceOptions, type OneSayTokenSourceResponse } from "@onesay/sdk";
export type { OneSayTokenSource, OneSayTokenSourceAdmission, OneSayTokenSourceFetchOptions, OneSayTokenSourceOptions, OneSayTokenSourceResponse, };
/** Stock LiveKit TokenSource factory surface (livekit-client / @livekit/react-native TokenSource.custom). */
export interface LiveKitTokenSourceFactoryLike<TCustom = unknown> {
    custom(fn: (options: OneSayTokenSourceFetchOptions) => Promise<OneSayTokenSourceResponse>): TCustom;
}
/**
 * Open LiveKit-native TokenSource for React Native apps.
 * Delegates all OneSay admission logic to @onesay/sdk and plugs directly into stock
 * LiveKit TokenSource.custom(...), <LiveKitRoom>, and Session without wrapping Room.
 */
export interface OneSayReactNativeTokenSource extends OneSayTokenSource {
    toLiveKitTokenSource<TCustom>(tokenSourceFactory: LiveKitTokenSourceFactoryLike<TCustom>): TCustom;
}
export declare function createOneSayReactNativeTokenSource(options: OneSayTokenSourceOptions): OneSayReactNativeTokenSource;
