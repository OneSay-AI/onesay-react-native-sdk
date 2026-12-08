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
/**
 * Registers WebRTC globals through stock @livekit/react-native registerGlobals().
 * Call once during React Native app entry before creating any LiveKit Room.
 */
export declare function initializeOneSayReactNative(livekitRn: LiveKitReactNativeModuleLike): void;
/**
 * Starts the native mobile audio session strictly through stock @livekit/react-native AudioSession.
 * Never overrides native OS audio categories or hardware AEC routing directly.
 */
export declare function startOneSayAudioSession(livekitRn: LiveKitReactNativeModuleLike | LiveKitReactNativeAudioSessionLike): Promise<void>;
/**
 * Stops the native mobile audio session strictly through stock @livekit/react-native AudioSession.
 */
export declare function stopOneSayAudioSession(livekitRn: LiveKitReactNativeModuleLike | LiveKitReactNativeAudioSessionLike): Promise<void>;
