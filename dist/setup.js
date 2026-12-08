import { OneSayError } from "@onesay/sdk";
function resolveAudioSession(target) {
    if (!target || typeof target !== "object") {
        throw new OneSayError("message_invalid", "Expected @livekit/react-native module or AudioSession.", {
            retryable: false,
            type: "sdk.rn_setup_invalid",
        });
    }
    const session = "AudioSession" in target && target.AudioSession ? target.AudioSession : target;
    if (typeof session.startAudioSession !== "function" ||
        typeof session.stopAudioSession !== "function") {
        throw new OneSayError("message_invalid", "Expected stock @livekit/react-native AudioSession with startAudioSession() and stopAudioSession().", { retryable: false, type: "sdk.rn_setup_invalid" });
    }
    return session;
}
/**
 * Registers WebRTC globals through stock @livekit/react-native registerGlobals().
 * Call once during React Native app entry before creating any LiveKit Room.
 */
export function initializeOneSayReactNative(livekitRn) {
    if (!livekitRn || typeof livekitRn.registerGlobals !== "function") {
        throw new OneSayError("message_invalid", "Expected stock @livekit/react-native module with registerGlobals().", { retryable: false, type: "sdk.rn_setup_invalid" });
    }
    livekitRn.registerGlobals();
}
/**
 * Starts the native mobile audio session strictly through stock @livekit/react-native AudioSession.
 * Never overrides native OS audio categories or hardware AEC routing directly.
 */
export async function startOneSayAudioSession(livekitRn) {
    await resolveAudioSession(livekitRn).startAudioSession();
}
/**
 * Stops the native mobile audio session strictly through stock @livekit/react-native AudioSession.
 */
export async function stopOneSayAudioSession(livekitRn) {
    await resolveAudioSession(livekitRn).stopAudioSession();
}
