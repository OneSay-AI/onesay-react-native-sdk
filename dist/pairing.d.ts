import { BrowserControlClient, type FetchTransport, type SdkEnvironment, type TokenProvider } from "@onesay/sdk";
export type HardwareDeviceStatus = "provisioning" | "active" | "suspended" | "revoked" | "deleted";
export type ParsedPairingQr = Readonly<{
    userCode: string;
    verificationUri: string | null;
    rawInput: string;
}>;
export interface HardwarePairingWorkspaceSummary {
    readonly organization_id: string;
    readonly organization_name: string;
    readonly is_personal: boolean;
    readonly project_id: string;
    readonly project_name: string;
    readonly environment_id: string;
    readonly environment_kind: "test" | "production";
}
export interface HardwarePairingLookupResult {
    readonly session_id: string;
    readonly status: "pending" | "claimed" | "delivered" | "expired" | "revoked";
    readonly board_family: string;
    readonly hardware_short_id: string;
    readonly model: string;
    readonly firmware_version?: string | null;
    readonly hardware_variant?: string | null;
    readonly ownership_state: "unclaimed" | "owned_by_caller" | "owned_by_other";
    readonly existing_device_id?: string | null;
    readonly existing_project_id?: string | null;
    readonly existing_environment_id?: string | null;
    readonly expires_at: string;
    readonly workspaces: readonly HardwarePairingWorkspaceSummary[];
}
/** Canonical OpenAPI DeviceResource shape (excludes secret fields). */
export interface HardwareDeviceRecord {
    readonly id: string;
    readonly project_id: string;
    readonly environment_id: string;
    readonly application_id: string;
    readonly name: string;
    readonly model: string;
    readonly status: HardwareDeviceStatus;
    readonly firmware_version: string;
    readonly sdk_version: string;
    readonly metadata: Readonly<Record<string, string>>;
    readonly created_at: string;
    readonly updated_at: string;
    readonly last_seen_at: string | null;
    readonly revoked_at: string | null;
}
export interface HardwarePairingClaimResult {
    readonly session_id: string;
    readonly status: "claimed" | "delivered";
    readonly device: HardwareDeviceRecord;
    readonly organization_id: string;
    readonly project_id: string;
    readonly environment_id: string;
    readonly application_id: string;
    readonly source_id?: string | null;
    readonly reused_existing_device: boolean;
    readonly standing_consent_required: boolean;
}
export interface MyHardwareDeviceSummary {
    readonly device: HardwareDeviceRecord;
    readonly organization_id: string;
    readonly organization_name: string;
    readonly project_name: string;
    readonly environment_kind: "test" | "production";
    readonly is_personal_workspace: boolean;
    readonly hardware_board_family: string | null;
    readonly hardware_short_id: string | null;
    readonly paired_by_user_id: string | null;
    readonly standing_delegation_active?: boolean;
}
export interface ConfirmHardwarePairingInput {
    /** Either a 6-character pairing code or a full scanned pairing QR URL. */
    readonly codeOrQrUrl?: string | undefined;
    /** Explicit 6-character pairing code when not passing codeOrQrUrl. */
    readonly userCode?: string | undefined;
    readonly workspaceMode?: "personal_default" | "custom" | undefined;
    readonly projectId?: string | undefined;
    readonly environmentId?: string | undefined;
    readonly deviceName?: string | undefined;
    readonly transferConfirmed?: boolean | undefined;
    readonly copyConfiguration?: boolean | undefined;
    readonly idempotencyKey?: string | undefined;
    readonly signal?: AbortSignal | undefined;
}
export interface ListHardwareDevicesOptions {
    readonly includeRevoked?: boolean | undefined;
    readonly signal?: AbortSignal | undefined;
}
export interface OneSayHardwarePairingClientOptions {
    readonly control?: BrowserControlClient | undefined;
    readonly baseUrl?: string | undefined;
    readonly environment?: SdkEnvironment | undefined;
    readonly token?: string | undefined;
    readonly tokenProvider?: TokenProvider | undefined;
    readonly timeoutMs?: number | undefined;
    readonly fetch?: FetchTransport | undefined;
}
/**
 * Normalizes a 6-character Crockford Base32 hardware pairing user code:
 * strips hyphens/spaces, uppercases, folds I/L -> 1 and O -> 0, and rejects U or wrong length.
 */
export declare function normalizePairingUserCode(raw: string): string;
/**
 * Parses an RFC 8628 hardware pairing QR URL (for example https://.../pair?code=A7K901)
 * or a plain 6-character pairing code displayed on an ESP-Mosaico / OneSay OS board.
 */
export declare function parsePairingQrUrl(input: string): ParsedPairingQr;
/**
 * Companion-app helper for the 60-second RFC 8628 QR / 6-char hardware pairing workflow
 * (lookup, claim, and canonical device listing) calling canonical Control API endpoints directly.
 */
export declare class OneSayHardwarePairingClient {
    private readonly apiV1Base;
    private readonly auth;
    private readonly fetchTransport;
    private readonly baseSignal;
    private readonly timeoutMs;
    constructor(options: OneSayHardwarePairingClientOptions | BrowserControlClient);
    private callCanonical;
    /** Resolves a scanned QR URL or 6-character pairing code before confirming ownership. */
    lookupHardwarePairing(codeOrQrUrl: string, options?: {
        readonly signal?: AbortSignal | undefined;
    }): Promise<HardwarePairingLookupResult>;
    /** Claims a pending hardware pairing session into the personal default or a custom workspace. */
    confirmHardwarePairing(input: ConfirmHardwarePairingInput): Promise<HardwarePairingClaimResult>;
    /** Lists canonical paired devices visible across the signed-in user's workspaces. */
    listDevices(options?: ListHardwareDevicesOptions): Promise<readonly MyHardwareDeviceSummary[]>;
}
