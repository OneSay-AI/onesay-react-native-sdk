import { type FetchTransport, type GuestVisitorContentConsent, type OneSayTokenSource, type SessionConsentMutationOptions, type SessionGrantConsentOptions, type VisitorContentConsentResult } from "@onesay/sdk";
/** Minimal structural shape of a stock LiveKit participant (no Room wrapping). */
export interface LiveKitParticipantAttributesLike {
    readonly identity?: string | undefined;
    readonly attributes?: Readonly<Record<string, string>> | undefined;
}
/** Minimal structural shape of a stock LiveKit Room observed non-intrusively. */
export interface LiveKitConsentRoomLike {
    readonly localParticipant?: LiveKitParticipantAttributesLike | undefined;
    on(event: string, listener: (...args: unknown[]) => void): unknown;
    off(event: string, listener: (...args: unknown[]) => void): unknown;
}
export interface OneSayVisitorConsentControllerOptions {
    readonly baseUrl: string;
    readonly joinSecret: string;
    readonly rejoinSecret?: string | undefined;
    readonly tokenSource?: Pick<OneSayTokenSource, "getRejoinSecret" | "getLastAdmission"> | undefined;
    readonly protocolDigest?: string | undefined;
    readonly timeoutMs?: number | undefined;
    readonly fetch?: FetchTransport | undefined;
    readonly initialConsent?: GuestVisitorContentConsent | undefined;
}
/**
 * Non-intrusive visitor conversation content consent controller for stock LiveKit Rooms.
 * Calls POST {baseUrl}/v1/agent-calls/visitor-consent/{grant,withdraw} and observes
 * participant attributes monotonically by (state, epoch) without wrapping Room.
 */
export declare class OneSayVisitorConsentController {
    private readonly apiBase;
    private joinSecret;
    private rejoinSecret;
    private readonly tokenSource;
    private readonly protocolDigest;
    private readonly timeoutMs;
    private readonly fetchTransport;
    private readonly listeners;
    private readonly roomCleanups;
    private hasAuthoritative;
    private current;
    private disposed;
    constructor(options: OneSayVisitorConsentControllerOptions);
    get consent(): GuestVisitorContentConsent;
    setRejoinSecret(rejoinSecret: string): void;
    /** Syncs any consent observation carried by the paired TokenSource's latest admission. */
    syncFromAdmission(): boolean;
    /** Subscribes to monotonic consent state changes; returns an unsubscribe callback. */
    onConsentChanged(listener: (consent: GuestVisitorContentConsent) => void): () => void;
    /**
     * Applies an observed (state, epoch) pair monotonically:
     * lower epochs are ignored; equal epochs only advance toward "withdrawn".
     */
    observe(next: GuestVisitorContentConsent | null): boolean;
    /**
     * Attaches a non-intrusive attribute observer to a stock LiveKit Room across initial attach,
     * connected, reconnected, and participantAttributesChanged events without wrapping Room.
     */
    attachRoom(room: LiveKitConsentRoomLike): () => void;
    private resolveRejoinSecret;
    grant(options?: SessionGrantConsentOptions): Promise<VisitorContentConsentResult>;
    withdraw(options?: SessionConsentMutationOptions): Promise<VisitorContentConsentResult>;
    /** Detaches all observed rooms, removes listeners, and zeroes in-memory secrets. */
    dispose(): void;
}
