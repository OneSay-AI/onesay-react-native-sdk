import {
  grantVisitorContentConsent,
  OneSayError,
  withdrawVisitorContentConsent,
  type FetchTransport,
  type GuestVisitorContentConsent,
  type OneSayTokenSource,
  type SessionConsentMutationOptions,
  type SessionGrantConsentOptions,
  type VisitorContentConsentResult,
  type VisitorContentConsentState,
} from "@onesay/sdk";

const CONSENT_ATTR_STATE = "onesay.consent.content_delivery";
const CONSENT_ATTR_EPOCH = "onesay.consent.epoch";
const PARTICIPANT_ATTRS_EVENT = "participantAttributesChanged";
const CONNECTED_EVENT = "connected";
const RECONNECTED_EVENT = "reconnected";
const CONSENT_STATES = new Set<VisitorContentConsentState>(["denied", "granted", "withdrawn"]);
const SECRET_RE = /^[A-Za-z0-9_-]{43}$/;
const MAX_LISTENERS = 32;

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

function isLoopbackHost(host: string): boolean {
  return host === "127.0.0.1" || host === "localhost" || host === "[::1]" || host === "::1";
}

function normalizeApiV1BaseUrl(raw: unknown): string {
  if (typeof raw !== "string" || !raw.trim() || raw.length > 2048) {
    throw new OneSayError("message_invalid", "Invalid API baseUrl.", { retryable: false, type: "sdk.consent_invalid" });
  }
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw new OneSayError("message_invalid", "Invalid API baseUrl.", { retryable: false, type: "sdk.consent_invalid" });
  }
  const ok = parsed.protocol === "https:" || (parsed.protocol === "http:" && isLoopbackHost(parsed.hostname));
  if (!ok || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new OneSayError(
      "message_invalid",
      "API baseUrl must be https (or loopback http) with no credentials, query, or fragment.",
      { retryable: false, type: "sdk.consent_invalid" },
    );
  }
  const clean = parsed.toString().replace(/\/+$/, "");
  return /\/v1$/u.test(parsed.pathname.replace(/\/+$/, "")) ? clean : `${clean}/v1`;
}

function validateSecret(value: unknown, label: string): string {
  if (typeof value !== "string" || !SECRET_RE.test(value)) {
    throw new OneSayError("message_invalid", `Invalid ${label}.`, { retryable: false, type: "sdk.consent_invalid" });
  }
  return value;
}

function parseConsentAttributes(
  attributes: Readonly<Record<string, string>> | undefined,
): GuestVisitorContentConsent | null {
  if (!attributes || typeof attributes !== "object") return null;
  const rawState = attributes[CONSENT_ATTR_STATE];
  const rawEpoch = attributes[CONSENT_ATTR_EPOCH];
  if (typeof rawState !== "string" || !CONSENT_STATES.has(rawState as VisitorContentConsentState)) return null;
  if (typeof rawEpoch !== "string" || !/^[1-9][0-9]{0,14}$/.test(rawEpoch)) return null;
  const epoch = Number(rawEpoch);
  if (!Number.isSafeInteger(epoch) || epoch < 1) return null;
  return Object.freeze({ state: rawState as VisitorContentConsentState, epoch });
}

function isSameLocalParticipant(
  local: LiveKitParticipantAttributesLike | undefined,
  target: LiveKitParticipantAttributesLike | undefined,
): boolean {
  if (!local) return false;
  if (target === undefined || target === local) return true;
  return (
    typeof target.identity === "string" &&
    target.identity.length > 0 &&
    typeof local.identity === "string" &&
    local.identity.length > 0 &&
    target.identity === local.identity
  );
}

/**
 * Non-intrusive visitor conversation content consent controller for stock LiveKit Rooms.
 * Calls POST {baseUrl}/v1/agent-calls/visitor-consent/{grant,withdraw} and observes
 * participant attributes monotonically by (state, epoch) without wrapping Room.
 */
export class OneSayVisitorConsentController {
  private readonly apiBase: string;
  private joinSecret: string;
  private rejoinSecret: string;
  private readonly tokenSource: Pick<OneSayTokenSource, "getRejoinSecret" | "getLastAdmission"> | undefined;
  private readonly protocolDigest: string | undefined;
  private readonly timeoutMs: number | undefined;
  private readonly fetchTransport: FetchTransport | undefined;
  private readonly listeners = new Set<(consent: GuestVisitorContentConsent) => void>();
  private readonly roomCleanups = new Set<() => void>();
  private hasAuthoritative = false;
  private current: GuestVisitorContentConsent = Object.freeze({ state: "denied", epoch: 0 });
  private disposed = false;

  constructor(options: OneSayVisitorConsentControllerOptions) {
    if (!options || typeof options !== "object") {
      throw new OneSayError("message_invalid", "Invalid OneSayVisitorConsentController options.", {
        retryable: false,
        type: "sdk.consent_invalid",
      });
    }
    this.apiBase = normalizeApiV1BaseUrl(options.baseUrl);
    this.joinSecret = validateSecret(options.joinSecret, "joinSecret");
    this.rejoinSecret = options.rejoinSecret === undefined ? "" : validateSecret(options.rejoinSecret, "rejoinSecret");
    this.tokenSource = options.tokenSource;
    this.protocolDigest = options.protocolDigest;
    this.timeoutMs = options.timeoutMs;
    this.fetchTransport = options.fetch;
    const seeded = options.initialConsent ?? options.tokenSource?.getLastAdmission()?.consent ?? null;
    if (seeded && CONSENT_STATES.has(seeded.state) && Number.isSafeInteger(seeded.epoch) && seeded.epoch >= 1) {
      this.hasAuthoritative = true;
      this.current = Object.freeze({ state: seeded.state, epoch: seeded.epoch });
    }
  }

  get consent(): GuestVisitorContentConsent {
    return this.current;
  }

  setRejoinSecret(rejoinSecret: string): void {
    if (this.disposed) {
      throw new OneSayError("message_invalid", "Consent controller has been disposed.", {
        retryable: false,
        type: "sdk.consent_invalid",
      });
    }
    this.rejoinSecret = validateSecret(rejoinSecret, "rejoinSecret");
  }

  /** Syncs any consent observation carried by the paired TokenSource's latest admission. */
  syncFromAdmission(): boolean {
    if (this.disposed) return false;
    return this.observe(this.tokenSource?.getLastAdmission()?.consent ?? null);
  }

  /** Subscribes to monotonic consent state changes; returns an unsubscribe callback. */
  onConsentChanged(listener: (consent: GuestVisitorContentConsent) => void): () => void {
    if (typeof listener !== "function") {
      throw new OneSayError("message_invalid", "Consent listener must be a function.", {
        retryable: false,
        type: "sdk.consent_invalid",
      });
    }
    if (this.disposed) return () => {};
    if (this.listeners.size >= MAX_LISTENERS && !this.listeners.has(listener)) {
      throw new OneSayError("message_invalid", "Consent listener limit reached.", {
        retryable: false,
        type: "sdk.consent_invalid",
      });
    }
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Applies an observed (state, epoch) pair monotonically:
   * lower epochs are ignored; equal epochs only advance toward "withdrawn".
   */
  observe(next: GuestVisitorContentConsent | null): boolean {
    if (this.disposed || !next) return false;
    if (!CONSENT_STATES.has(next.state) || !Number.isSafeInteger(next.epoch) || next.epoch < 1) return false;
    const shouldAdvance =
      !this.hasAuthoritative ||
      next.epoch > this.current.epoch ||
      (next.epoch === this.current.epoch && next.state === "withdrawn" && this.current.state !== "withdrawn");
    if (!shouldAdvance) return false;
    this.hasAuthoritative = true;
    if (next.state === this.current.state && next.epoch === this.current.epoch) return false;
    this.current = Object.freeze({ state: next.state, epoch: next.epoch });
    for (const listener of [...this.listeners]) {
      try {
        listener(this.current);
      } catch {
        /* isolate listener exceptions */
      }
    }
    return true;
  }

  /**
   * Attaches a non-intrusive attribute observer to a stock LiveKit Room across initial attach,
   * connected, reconnected, and participantAttributesChanged events without wrapping Room.
   */
  attachRoom(room: LiveKitConsentRoomLike): () => void {
    if (!room || typeof room.on !== "function" || typeof room.off !== "function") {
      throw new OneSayError("message_invalid", "Expected stock LiveKit Room with on()/off().", {
        retryable: false,
        type: "sdk.consent_invalid",
      });
    }
    if (this.disposed) return () => {};
    const syncRoom = (): void => {
      this.syncFromAdmission();
      this.observe(parseConsentAttributes(room.localParticipant?.attributes));
    };
    syncRoom();
    const onAttributesChanged = (changedAttributes: unknown, participant: unknown): void => {
      const local = room.localParticipant;
      const target = participant as LiveKitParticipantAttributesLike | undefined;
      if (!isSameLocalParticipant(local, target)) return;
      const merged: Record<string, string> = {
        ...(local?.attributes ?? {}),
        ...(changedAttributes && typeof changedAttributes === "object"
          ? (changedAttributes as Record<string, string>)
          : {}),
      };
      this.observe(parseConsentAttributes(merged));
    };
    room.on(PARTICIPANT_ATTRS_EVENT, onAttributesChanged);
    room.on(CONNECTED_EVENT, syncRoom);
    room.on(RECONNECTED_EVENT, syncRoom);
    let detached = false;
    const detach = (): void => {
      if (detached) return;
      detached = true;
      room.off(PARTICIPANT_ATTRS_EVENT, onAttributesChanged);
      room.off(CONNECTED_EVENT, syncRoom);
      room.off(RECONNECTED_EVENT, syncRoom);
      this.roomCleanups.delete(detach);
    };
    this.roomCleanups.add(detach);
    return detach;
  }

  private resolveRejoinSecret(): string {
    if (this.disposed || !this.joinSecret) {
      throw new OneSayError("message_invalid", "Consent controller secrets have been cleared.", {
        retryable: false,
        type: "sdk.consent_invalid",
      });
    }
    const secret = this.rejoinSecret || this.tokenSource?.getRejoinSecret() || "";
    if (!secret) {
      throw new OneSayError(
        "resource_state_invalid",
        "Visitor consent mutation requires an in-memory rejoinSecret from guest join.",
        { retryable: false, type: "sdk.consent_rejoin_missing" },
      );
    }
    return validateSecret(secret, "rejoinSecret");
  }

  async grant(options: SessionGrantConsentOptions = {}): Promise<VisitorContentConsentResult> {
    const rejoinSecret = this.resolveRejoinSecret();
    const result = await grantVisitorContentConsent({
      baseUrl: this.apiBase,
      joinSecret: this.joinSecret,
      rejoinSecret,
      noticeVersion: options.noticeVersion,
      protocolDigest: options.protocolDigest ?? this.protocolDigest,
      idempotencyKey: options.idempotencyKey,
      timeoutMs: options.timeoutMs ?? this.timeoutMs,
      signal: options.signal,
      fetch: this.fetchTransport,
    });
    this.observe({ state: result.state, epoch: result.consentEpoch });
    return result;
  }

  async withdraw(options: SessionConsentMutationOptions = {}): Promise<VisitorContentConsentResult> {
    const rejoinSecret = this.resolveRejoinSecret();
    const result = await withdrawVisitorContentConsent({
      baseUrl: this.apiBase,
      joinSecret: this.joinSecret,
      rejoinSecret,
      protocolDigest: options.protocolDigest ?? this.protocolDigest,
      idempotencyKey: options.idempotencyKey,
      timeoutMs: options.timeoutMs ?? this.timeoutMs,
      signal: options.signal,
      fetch: this.fetchTransport,
    });
    this.observe({ state: result.state, epoch: result.consentEpoch });
    return result;
  }

  /** Detaches all observed rooms, removes listeners, and zeroes in-memory secrets. */
  dispose(): void {
    this.disposed = true;
    this.joinSecret = "";
    this.rejoinSecret = "";
    for (const cleanup of [...this.roomCleanups]) cleanup();
    this.roomCleanups.clear();
    this.listeners.clear();
  }
}
