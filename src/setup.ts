import { OneSayError } from "@onesay/sdk";

/** Stock @livekit/react-native AudioSession subset delegated to unmodified upstream code. */
export interface LiveKitReactNativeAudioSessionLike {
  startAudioSession(): Promise<void>;
  stopAudioSession(): Promise<void>;
}

/** Stock @livekit/react-native module surface consumed without wrapping Room or native audio. */
export interface LiveKitReactNativeModuleLike {
  registerGlobals(): void;
  readonly AudioSession?: LiveKitReactNativeAudioSessionLike | undefined;
}

function resolveAudioSession(
  target: LiveKitReactNativeModuleLike | LiveKitReactNativeAudioSessionLike,
): LiveKitReactNativeAudioSessionLike {
  if (!target || typeof target !== "object") {
    throw new OneSayError("message_invalid", "Expected @livekit/react-native module or AudioSession.", {
      retryable: false,
      type: "sdk.rn_setup_invalid",
    });
  }
  const session = "AudioSession" in target && target.AudioSession ? target.AudioSession : target;
  if (
    typeof (session as LiveKitReactNativeAudioSessionLike).startAudioSession !== "function" ||
    typeof (session as LiveKitReactNativeAudioSessionLike).stopAudioSession !== "function"
  ) {
    throw new OneSayError(
      "message_invalid",
      "Expected stock @livekit/react-native AudioSession with startAudioSession() and stopAudioSession().",
      { retryable: false, type: "sdk.rn_setup_invalid" },
    );
  }
  return session as LiveKitReactNativeAudioSessionLike;
}

/**
 * Registers WebRTC globals through stock @livekit/react-native registerGlobals().
 * Call once during React Native app entry before creating any LiveKit Room.
 */
export function initializeOneSayReactNative(livekitRn: LiveKitReactNativeModuleLike): void {
  if (!livekitRn || typeof livekitRn.registerGlobals !== "function") {
    throw new OneSayError(
      "message_invalid",
      "Expected stock @livekit/react-native module with registerGlobals().",
      { retryable: false, type: "sdk.rn_setup_invalid" },
    );
  }
  livekitRn.registerGlobals();
}

/**
 * Starts the native mobile audio session strictly through stock @livekit/react-native AudioSession.
 * Never overrides native OS audio categories or hardware AEC routing directly.
 */
export async function startOneSayAudioSession(
  livekitRn: LiveKitReactNativeModuleLike | LiveKitReactNativeAudioSessionLike,
): Promise<void> {
  await resolveAudioSession(livekitRn).startAudioSession();
}

/**
 * Stops the native mobile audio session strictly through stock @livekit/react-native AudioSession.
 */
export async function stopOneSayAudioSession(
  livekitRn: LiveKitReactNativeModuleLike | LiveKitReactNativeAudioSessionLike,
): Promise<void> {
  await resolveAudioSession(livekitRn).stopAudioSession();
}
