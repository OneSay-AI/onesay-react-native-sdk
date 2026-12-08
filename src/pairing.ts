import {
  BROWSER_FORBIDDEN_CREDENTIAL_PREFIXES,
  BrowserControlClient,
  executeControlRequest,
  OneSayError,
  resolveBrowserToken,
  SDK_ENVIRONMENTS,
  ServerControlClient,
  type BrowserAuthConfig,
  type ControlRequestPlan,
  type FetchTransport,
  type SdkEnvironment,
  type TokenProvider,
} from "@onesay/sdk";

const CROCKFORD_USER_CODE_RE = /^[0-9A-HJKMNP-TV-Z]{6}$/;
const RAW_CODE_RE = /^[0-9A-Za-z-\s]{6,12}$/;
const DEVICE_STATUSES = new Set<HardwareDeviceStatus>(["provisioning", "active", "suspended", "revoked", "deleted"]);
const EXCLUDED_SECRET_FIELDS = new Set(["device_secret", "device_code", "provisioning_code", "secret_hash"]);
const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_TIMEOUT_MS = 60_000;
const MAX_RESPONSE_BYTES = 1024 * 1024;
const MAX_JSON_DEPTH = 32;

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

interface ExtractedBrowserControl {
  readonly auth: BrowserAuthConfig;
  readonly fetch?: FetchTransport | undefined;
  readonly signal?: AbortSignal | undefined;
}

function pairingInvalid(message: string): OneSayError {
  return new OneSayError("message_invalid", message, { retryable: false, type: "sdk.pairing_invalid" });
}

function responseInvalid(message: string): OneSayError {
  return new OneSayError("message_invalid", message, { retryable: false, type: "sdk.response_invalid" });
}

function isLoopbackHost(host: string): boolean {
  return host === "127.0.0.1" || host === "localhost" || host === "[::1]" || host === "::1";
}

function isPlatformCredential(value: string): boolean {
  return BROWSER_FORBIDDEN_CREDENTIAL_PREFIXES.some((prefix) => value.startsWith(prefix));
}

function normalizeApiV1BaseUrl(raw: unknown): string {
  if (typeof raw !== "string" || !raw.trim() || raw.length > 2048) {
    throw pairingInvalid("Invalid API baseUrl.");
  }
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw pairingInvalid("Invalid API baseUrl.");
  }
  const ok = parsed.protocol === "https:" || (parsed.protocol === "http:" && isLoopbackHost(parsed.hostname));
  if (!ok || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw pairingInvalid("API baseUrl must use https (or loopback http) without credentials, query, or fragment.");
  }
  const clean = parsed.toString().replace(/\/+$/, "");
  return /\/v1$/u.test(parsed.pathname.replace(/\/+$/, "")) ? clean : `${clean}/v1`;
}

function extractBrowserControl(value: unknown): ExtractedBrowserControl | null {
  if (!value || typeof value !== "object" || value instanceof ServerControlClient) return null;
  const rec = value as Record<string, unknown>;
  const auth = rec.auth as Record<string, unknown> | undefined;
  const hasBrowserAuth =
    Boolean(auth) && typeof auth === "object" && typeof auth.tokenProvider === "function" && !("apiKey" in auth);
  if (!hasBrowserAuth) return null;
  if (!(value instanceof BrowserControlClient)) {
    // Structural check for cross-bundle BrowserControlClient copies (survives minification without constructor.name).
    if (typeof rec.request !== "function" || !("options" in rec) || !("declaration" in rec)) return null;
  }
  const opts = (rec.options && typeof rec.options === "object" ? rec.options : {}) as Record<string, unknown>;
  return {
    auth: auth as unknown as BrowserAuthConfig,
    fetch: typeof opts.fetch === "function" ? (opts.fetch as FetchTransport) : undefined,
    signal: opts.signal instanceof AbortSignal ? opts.signal : undefined,
  };
}

function parseStrictPairingJson(wire: Uint8Array): unknown {
  if (wire.byteLength > MAX_RESPONSE_BYTES) throw responseInvalid("Pairing API response exceeds byte limit.");
  const text = new TextDecoder("utf-8", { fatal: true }).decode(wire);
  let cursor = 0;
  const ws = (): void => { while (cursor < text.length && /[ \t\r\n]/.test(text.charAt(cursor))) cursor++; };
  const readStr = (): string => {
    if (text[cursor] !== '"') throw responseInvalid("Invalid JSON string.");
    const start = cursor++;
    while (cursor < text.length) {
      const ch = text[cursor++];
      if (ch === "\\") { cursor++; continue; }
      if (ch === '"') return JSON.parse(text.slice(start, cursor)) as string;
    }
    throw responseInvalid("Unterminated JSON string.");
  };
  const scanValue = (depth: number): void => {
    if (depth > MAX_JSON_DEPTH) throw responseInvalid("JSON depth limit exceeded.");
    ws();
    const ch = text[cursor];
    if (ch === "{") {
      cursor++;
      ws();
      const keys = new Set<string>();
      if (text[cursor] === "}") { cursor++; return; }
      while (cursor < text.length) {
        ws();
        const key = readStr();
        if (keys.has(key)) throw responseInvalid("Duplicate JSON key in pairing response.");
        keys.add(key);
        ws();
        if (text[cursor++] !== ":") throw responseInvalid("Expected colon in JSON object.");
        scanValue(depth + 1);
        ws();
        const sep = text[cursor++];
        if (sep === "}") return;
        if (sep !== ",") throw responseInvalid("Expected comma or closing brace in JSON object.");
      }
      throw responseInvalid("Unterminated JSON object.");
    }
    if (ch === "[") {
      cursor++;
      ws();
      if (text[cursor] === "]") { cursor++; return; }
      while (cursor < text.length) {
        scanValue(depth + 1);
        ws();
        const sep = text[cursor++];
        if (sep === "]") return;
        if (sep !== ",") throw responseInvalid("Expected comma or closing bracket in JSON array.");
      }
      throw responseInvalid("Unterminated JSON array.");
    }
    if (ch === '"') { readStr(); return; }
    const start = cursor;
    while (cursor < text.length && !/[ \t\r\n,}\]]/.test(text.charAt(cursor))) cursor++;
    if (cursor === start) throw responseInvalid("Unexpected JSON token.");
  };
  scanValue(0);
  ws();
  if (cursor !== text.length) throw responseInvalid("Trailing characters in JSON response.");
  return JSON.parse(text) as unknown;
}

function assertNoExcludedSecrets(value: unknown, depth = 0): void {
  if (depth > MAX_JSON_DEPTH || value === null || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) assertNoExcludedSecrets(item, depth + 1);
    return;
  }
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (EXCLUDED_SECRET_FIELDS.has(key)) {
      throw responseInvalid(`Pairing API response must not include secret field ${key}.`);
    }
    assertNoExcludedSecrets(entry, depth + 1);
  }
}

function assertValidDeviceRecord(device: unknown): asserts device is HardwareDeviceRecord {
  if (!device || typeof device !== "object" || Array.isArray(device)) {
    throw responseInvalid("Device record is invalid.");
  }
  const rec = device as Record<string, unknown>;
  if (
    typeof rec.id !== "string" || !rec.id ||
    typeof rec.name !== "string" || !rec.name ||
    typeof rec.status !== "string" || !DEVICE_STATUSES.has(rec.status as HardwareDeviceStatus)
  ) {
    throw responseInvalid("Device record does not match canonical DeviceResource.");
  }
}

/**
 * Normalizes a 6-character Crockford Base32 hardware pairing user code:
 * strips hyphens/spaces, uppercases, folds I/L -> 1 and O -> 0, and rejects U or wrong length.
 */
export function normalizePairingUserCode(raw: string): string {
  if (typeof raw !== "string" || !RAW_CODE_RE.test(raw.trim())) {
    throw pairingInvalid("Invalid hardware pairing user code.");
  }
  const normalized = raw
    .trim()
    .replace(/[-\s]+/g, "")
    .toUpperCase()
    .replace(/[IL]/g, "1")
    .replace(/O/g, "0");
  if (!CROCKFORD_USER_CODE_RE.test(normalized)) {
    throw pairingInvalid("Hardware pairing code must be 6 valid Crockford Base32 characters.");
  }
  return normalized;
}

/**
 * Parses an RFC 8628 hardware pairing QR URL (for example https://.../pair?code=A7K901)
 * or a plain 6-character pairing code displayed on an ESP-Mosaico / OneSay OS board.
 */
export function parsePairingQrUrl(input: string): ParsedPairingQr {
  if (typeof input !== "string" || !input.trim() || input.length > 2048) {
    throw pairingInvalid("Invalid pairing QR input.");
  }
  const trimmed = input.trim();
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw pairingInvalid("Invalid pairing QR URL.");
    }
    const protocolOk =
      parsed.protocol === "https:" || (parsed.protocol === "http:" && isLoopbackHost(parsed.hostname));
    if (!protocolOk || parsed.username || parsed.password) {
      throw pairingInvalid("Pairing QR URL must use https (or loopback http) with no embedded credentials.");
    }
    const codeParams = parsed.searchParams.getAll("code");
    const userCodeParams = parsed.searchParams.getAll("user_code");
    if (codeParams.length + userCodeParams.length === 0) {
      throw pairingInvalid("Pairing QR URL is missing the code query parameter.");
    }
    if (codeParams.length + userCodeParams.length > 1) {
      throw pairingInvalid("Pairing QR URL must not contain duplicate code parameters.");
    }
    const rawCode = codeParams[0] ?? userCodeParams[0]!;
    const userCode = normalizePairingUserCode(rawCode);
    const verificationUri = `${parsed.origin}${parsed.pathname}`;
    return Object.freeze({ userCode, verificationUri, rawInput: trimmed });
  }
  return Object.freeze({
    userCode: normalizePairingUserCode(trimmed),
    verificationUri: null,
    rawInput: trimmed,
  });
}

function unwrapEnvelope<T>(payload: unknown, label: string): T {
  if (!payload || typeof payload !== "object" || Array.isArray(payload) || !Object.hasOwn(payload, "data")) {
    throw responseInvalid(`${label} response is missing a data envelope.`);
  }
  assertNoExcludedSecrets(payload);
  return (payload as { data: T }).data;
}

/**
 * Companion-app helper for the 60-second RFC 8628 QR / 6-char hardware pairing workflow
 * (lookup, claim, and canonical device listing) calling canonical Control API endpoints directly.
 */
export class OneSayHardwarePairingClient {
  private readonly apiV1Base: string;
  private readonly auth: BrowserAuthConfig;
  private readonly fetchTransport: FetchTransport | undefined;
  private readonly baseSignal: AbortSignal | undefined;
  private readonly timeoutMs: number;

  constructor(options: OneSayHardwarePairingClientOptions | BrowserControlClient) {
    const directControl = extractBrowserControl(options);
    if (directControl) {
      this.apiV1Base = SDK_ENVIRONMENTS.production.controlApi;
      this.auth = directControl.auth;
      this.fetchTransport = directControl.fetch;
      this.baseSignal = directControl.signal;
      this.timeoutMs = DEFAULT_TIMEOUT_MS;
      return;
    }
    if (!options || typeof options !== "object" || options instanceof ServerControlClient || typeof (options as { request?: unknown }).request === "function") {
      throw pairingInvalid("OneSayHardwarePairingClient requires a BrowserControlClient or browser auth options.");
    }
    const opts = options as OneSayHardwarePairingClientOptions;
    if ("apiKey" in opts) {
      throw new OneSayError("authentication_required", "Hardware pairing client rejects apiKey.", { retryable: false });
    }
    const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    if (typeof timeoutMs !== "number" || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > MAX_TIMEOUT_MS) {
      throw pairingInvalid("timeoutMs must be an integer between 1 and 60000.");
    }
    this.timeoutMs = timeoutMs;
    if (opts.baseUrl !== undefined) {
      this.apiV1Base = normalizeApiV1BaseUrl(opts.baseUrl);
    } else if (opts.environment !== undefined) {
      if (typeof opts.environment !== "string" || !Object.hasOwn(SDK_ENVIRONMENTS, opts.environment)) {
        throw pairingInvalid("Unknown OneSay environment.");
      }
      this.apiV1Base = SDK_ENVIRONMENTS[opts.environment].controlApi;
    } else {
      this.apiV1Base = SDK_ENVIRONMENTS.production.controlApi;
    }
    if (opts.control !== undefined) {
      const extracted = extractBrowserControl(opts.control);
      if (!extracted) throw pairingInvalid("control must be a BrowserControlClient.");
      this.auth = extracted.auth;
      this.fetchTransport = opts.fetch ?? extracted.fetch;
      this.baseSignal = extracted.signal;
      return;
    }
    if (opts.token !== undefined) {
      if (typeof opts.token !== "string" || !opts.token.trim()) {
        throw new OneSayError("authentication_required", "token must be a non-empty string.", { retryable: false });
      }
      if (isPlatformCredential(opts.token.trim())) {
        throw new OneSayError("token_invalid", "Hardware pairing client rejects Platform credentials.", { retryable: false });
      }
    }
    const tokenProvider = opts.tokenProvider ?? (opts.token !== undefined ? async () => opts.token! : undefined);
    if (typeof tokenProvider !== "function") {
      throw new OneSayError("authentication_required", "Hardware pairing client requires control, tokenProvider, or token.", {
        retryable: false,
      });
    }
    this.auth = { tokenProvider };
    this.fetchTransport = opts.fetch;
    this.baseSignal = undefined;
  }

  private async callCanonical(input: {
    operationId: string;
    method: "GET" | "POST";
    path: string;
    query?: Readonly<Record<string, string>>;
    idempotencyKey?: string;
    body?: Record<string, unknown>;
    signal?: AbortSignal | undefined;
  }): Promise<unknown> {
    let bearer = await resolveBrowserToken(this.auth);
    const url = new URL(`${this.apiV1Base}${input.path}`);
    for (const [k, v] of Object.entries(input.query ?? {})) url.searchParams.set(k, v);
    const headers: Record<string, string> = {
      accept: "application/json",
      authorization: `Bearer ${bearer}`,
      ...(input.idempotencyKey !== undefined ? { "idempotency-key": input.idempotencyKey } : {}),
      ...(input.body !== undefined ? { "content-type": "application/json" } : {}),
    };
    bearer = "";
    const controller = new AbortController();
    let timedOut = false;
    const onAbort = () => controller.abort();
    const parents = [this.baseSignal, input.signal].filter((s): s is AbortSignal => s !== undefined);
    for (const p of parents) {
      if (p.aborted) controller.abort();
      else p.addEventListener("abort", onAbort, { once: true });
    }
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, this.timeoutMs);
    try {
      return await executeControlRequest(
        {
          operationId: input.operationId,
          url: url.toString(),
          method: input.method,
          headers,
          ...(input.body !== undefined ? { body: JSON.stringify(input.body) } : {}),
          requiredGrants: [],
        } as unknown as ControlRequestPlan,
        {
          fetch: this.fetchTransport,
          signal: controller.signal,
          maxResponseBytes: MAX_RESPONSE_BYTES,
          decodeSuccessBody: (wire) => parseStrictPairingJson(wire),
        },
      );
    } catch (err) {
      if (parents.some((p) => p.aborted)) {
        throw new OneSayError("client_network_unavailable", "Hardware pairing request was cancelled.", {
          retryable: false,
          type: "sdk.request_aborted",
        });
      }
      if (timedOut || controller.signal.aborted) {
        throw new OneSayError("client_network_unavailable", "Hardware pairing request timed out.", {
          retryable: true,
          type: "sdk.request_timeout",
        });
      }
      throw err;
    } finally {
      headers.authorization = "";
      clearTimeout(timer);
      for (const p of parents) p.removeEventListener("abort", onAbort);
    }
  }

  /** Resolves a scanned QR URL or 6-character pairing code before confirming ownership. */
  async lookupHardwarePairing(
    codeOrQrUrl: string,
    options: { readonly signal?: AbortSignal | undefined } = {},
  ): Promise<HardwarePairingLookupResult> {
    const parsed = parsePairingQrUrl(codeOrQrUrl);
    const response = await this.callCanonical({
      operationId: "lookupDevicePairingSession",
      method: "GET",
      path: "/device-pairings/lookup",
      query: { user_code: parsed.userCode },
      signal: options.signal,
    });
    const data = unwrapEnvelope<HardwarePairingLookupResult>(response, "Hardware pairing lookup");
    if (!data || typeof data !== "object" || typeof data.session_id !== "string") {
      throw responseInvalid("Hardware pairing lookup response is invalid.");
    }
    return data;
  }

  /** Claims a pending hardware pairing session into the personal default or a custom workspace. */
  async confirmHardwarePairing(input: ConfirmHardwarePairingInput): Promise<HardwarePairingClaimResult> {
    if (!input || typeof input !== "object") {
      throw pairingInvalid("Invalid confirmHardwarePairing input.");
    }
    const source = input.codeOrQrUrl ?? input.userCode;
    if (!source) {
      throw pairingInvalid("confirmHardwarePairing requires codeOrQrUrl or userCode.");
    }
    const { userCode } = parsePairingQrUrl(source);
    const workspaceMode = input.workspaceMode ?? "personal_default";
    if (workspaceMode !== "personal_default" && workspaceMode !== "custom") {
      throw pairingInvalid("workspaceMode must be personal_default or custom.");
    }
    if (workspaceMode === "custom" && (!input.projectId || !input.environmentId)) {
      throw pairingInvalid("workspaceMode custom requires both projectId and environmentId.");
    }
    const idempotencyKey = input.idempotencyKey ?? globalThis.crypto?.randomUUID?.();
    if (!idempotencyKey) {
      throw pairingInvalid("A valid idempotencyKey is required.");
    }
    const body: Record<string, unknown> = {
      user_code: userCode,
      workspace_mode: workspaceMode,
      ...(input.projectId !== undefined ? { project_id: input.projectId } : {}),
      ...(input.environmentId !== undefined ? { environment_id: input.environmentId } : {}),
      ...(input.deviceName !== undefined ? { device_name: input.deviceName } : {}),
      ...(input.transferConfirmed !== undefined ? { transfer_confirmed: input.transferConfirmed } : {}),
      ...(input.copyConfiguration !== undefined ? { copy_configuration: input.copyConfiguration } : {}),
    };
    const response = await this.callCanonical({
      operationId: "claimDevicePairingSession",
      method: "POST",
      path: "/device-pairings/claim",
      idempotencyKey,
      body,
      signal: input.signal,
    });
    const data = unwrapEnvelope<HardwarePairingClaimResult>(response, "Hardware pairing claim");
    if (!data || typeof data !== "object" || typeof data.session_id !== "string") {
      throw responseInvalid("Hardware pairing claim response is invalid.");
    }
    assertValidDeviceRecord(data.device);
    return data;
  }

  /** Lists canonical paired devices visible across the signed-in user's workspaces. */
  async listDevices(options: ListHardwareDevicesOptions = {}): Promise<readonly MyHardwareDeviceSummary[]> {
    const response = await this.callCanonical({
      operationId: "listMyDevices",
      method: "GET",
      path: "/me/devices",
      ...(options.includeRevoked !== undefined ? { query: { include_revoked: String(options.includeRevoked) } } : {}),
      signal: options.signal,
    });
    const data = unwrapEnvelope<MyHardwareDeviceSummary[]>(response, "My devices list");
    if (!Array.isArray(data)) {
      throw responseInvalid("My devices response data must be an array.");
    }
    for (const item of data) {
      if (!item || typeof item !== "object") throw responseInvalid("My devices entry is invalid.");
      assertValidDeviceRecord((item as MyHardwareDeviceSummary).device);
    }
    return Object.freeze([...data]);
  }
}
