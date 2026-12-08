import { createOneSayTokenSource, OneSayError, } from "@onesay/sdk";
export function createOneSayReactNativeTokenSource(options) {
    const base = createOneSayTokenSource(options);
    return Object.freeze({
        fetch(requestOptions, force) {
            return base.fetch(requestOptions, force);
        },
        clearSecrets() {
            base.clearSecrets();
        },
        getLastAdmission() {
            return base.getLastAdmission();
        },
        getRejoinSecret() {
            return base.getRejoinSecret();
        },
        toLiveKitTokenSource(tokenSourceFactory) {
            if (!tokenSourceFactory || typeof tokenSourceFactory.custom !== "function") {
                throw new OneSayError("message_invalid", "Expected stock LiveKit TokenSource factory with custom(fn).", { retryable: false, type: "sdk.rn_token_source_invalid" });
            }
            return tokenSourceFactory.custom((requestOptions) => base.fetch(requestOptions));
        },
    });
}
