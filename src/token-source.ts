import {
  createOneSayTokenSource,
  OneSayError,
  type OneSayTokenSource,
  type OneSayTokenSourceAdmission,
  type OneSayTokenSourceFetchOptions,
  type OneSayTokenSourceOptions,
  type OneSayTokenSourceResponse,
} from "@onesay/sdk";

export type {
  OneSayTokenSource,
  OneSayTokenSourceAdmission,
  OneSayTokenSourceFetchOptions,
  OneSayTokenSourceOptions,
  OneSayTokenSourceResponse,
};

/** Stock LiveKit TokenSource factory surface (livekit-client / @livekit/react-native TokenSource.custom). */
export interface LiveKitTokenSourceFactoryLike<TCustom = unknown> {
  custom(
    fn: (options: OneSayTokenSourceFetchOptions) => Promise<OneSayTokenSourceResponse>,
  ): TCustom;
}

/**
 * Open LiveKit-native TokenSource for React Native apps.
 * Delegates all OneSay admission logic to @onesay/sdk and plugs directly into stock
 * LiveKit TokenSource.custom(...), <LiveKitRoom>, and Session without wrapping Room.
 */
export interface OneSayReactNativeTokenSource extends OneSayTokenSource {
  toLiveKitTokenSource<TCustom>(tokenSourceFactory: LiveKitTokenSourceFactoryLike<TCustom>): TCustom;
}

export function createOneSayReactNativeTokenSource(
  options: OneSayTokenSourceOptions,
): OneSayReactNativeTokenSource {
  const base = createOneSayTokenSource(options);
  return Object.freeze({
    fetch(
      requestOptions?: OneSayTokenSourceFetchOptions,
      force?: boolean,
    ): Promise<OneSayTokenSourceResponse> {
      return base.fetch(requestOptions, force);
    },
    clearSecrets(): void {
      base.clearSecrets();
    },
    getLastAdmission(): OneSayTokenSourceAdmission | null {
      return base.getLastAdmission();
    },
    getRejoinSecret(): string | null {
      return base.getRejoinSecret();
    },
    toLiveKitTokenSource<TCustom>(tokenSourceFactory: LiveKitTokenSourceFactoryLike<TCustom>): TCustom {
      if (!tokenSourceFactory || typeof tokenSourceFactory.custom !== "function") {
        throw new OneSayError(
          "message_invalid",
          "Expected stock LiveKit TokenSource factory with custom(fn).",
          { retryable: false, type: "sdk.rn_token_source_invalid" },
        );
      }
      return tokenSourceFactory.custom((requestOptions) => base.fetch(requestOptions));
    },
  });
}
