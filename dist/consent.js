import { grantVisitorContentConsent, OneSayError, withdrawVisitorContentConsent, } from "@onesay/sdk";
const CONSENT_ATTR_STATE = "onesay.consent.content_delivery";
const CONSENT_ATTR_EPOCH = "onesay.consent.epoch";
const PARTICIPANT_ATTRS_EVENT = "participantAttributesChanged";
const CONNECTED_EVENT = "connected";
const RECONNECTED_EVENT = "reconnected";
const CONSENT_STATES = new Set(["denied", "granted", "withdrawn"]);
const SECRET_RE = /^[A-Za-z0-9_-]{43}$/;
const MAX_LISTENERS = 32;
function isLoopbackHost(host) {
    return host === "127.0.0.1" || host === "localhost" || host === "[::1]" || host === "::1";
}
function normalizeApiV1BaseUrl(raw) {
    if (typeof raw !== "string" || !raw.trim() || raw.length > 2048) {
        throw new OneSayError("message_invalid", "Invalid API baseUrl.", { retryable: false, type: "sdk.consent_invalid" });
    }
    let parsed;
    try {
        parsed = new URL(raw.trim());
    }
    catch {
        throw new OneSayError("message_invalid", "Invalid API baseUrl.", { retryable: false, type: "sdk.consent_invalid" });
    }
    const ok = parsed.protocol === "https:" || (parsed.protocol === "http:" && isLoopbackHost(parsed.hostname));
    if (!ok || parsed.username || parsed.password || parsed.search || parsed.hash) {
        throw new OneSayError("message_invalid", "API baseUrl must be https (or loopback http) with no credentials, query, or fragment.", { retryable: false, type: "sdk.consent_invalid" });
    }
    const clean = parsed.toString().replace(/\/+$/, "");
    return /\/v1$/u.test(parsed.pathname.replace(/\/+$/, "")) ? clean : `${clean}/v1`;
}
function validateSecret(value, label) {
    if (typeof value !== "string" || !SECRET_RE.test(value)) {
        throw new OneSayError("message_invalid", `Invalid ${label}.`, { retryable: false, type: "sdk.consent_invalid" });
    }
    return value;
}
function parseConsentAttributes(attributes) {
    if (!attributes || typeof attributes !== "object")
        return null;
    const rawState = attributes[CONSENT_ATTR_STATE];
    const rawEpoch = attributes[CONSENT_ATTR_EPOCH];
    if (typeof rawState !== "string" || !CONSENT_STATES.has(rawState))
        return null;
    if (typeof rawEpoch !== "string" || !/^[1-9][0-9]{0,14}$/.test(rawEpoch))
        return null;
    const epoch = Number(rawEpoch);
    if (!Number.isSafeInteger(epoch) || epoch < 1)
        return null;
    return Object.freeze({ state: rawState, epoch });
}
function isSameLocalParticipant(local, target) {
    if (!local)
        return false;
    if (target === undefined || target === local)
        return true;
    return (typeof target.identity === "string" &&
        target.identity.length > 0 &&
        typeof local.identity === "string" &&
        local.identity.length > 0 &&
        target.identity === local.identity);
}
/**
 * Non-intrusive visitor conversation content consent controller for stock LiveKit Rooms.
 * Calls POST {baseUrl}/v1/agent-calls/visitor-consent/{grant,withdraw} and observes
 * participant attributes monotonically by (state, epoch) without wrapping Room.
 */
export class OneSayVisitorConsentController {
    apiBase;
    joinSecret;
    rejoinSecret;
    tokenSource;
    protocolDigest;
    timeoutMs;
    fetchTransport;
    listeners = new Set();
    roomCleanups = new Set();
    hasAuthoritative = false;
    current = Object.freeze({ state: "denied", epoch: 0 });
    disposed = false;
    constructor(options) {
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
    get consent() {
        return this.current;
    }
    setRejoinSecret(rejoinSecret) {
        if (this.disposed) {
            throw new OneSayError("message_invalid", "Consent controller has been disposed.", {
                retryable: false,
                type: "sdk.consent_invalid",
            });
        }
        this.rejoinSecret = validateSecret(rejoinSecret, "rejoinSecret");
    }
    /** Syncs any consent observation carried by the paired TokenSource's latest admission. */
    syncFromAdmission() {
        if (this.disposed)
            return false;
        return this.observe(this.tokenSource?.getLastAdmission()?.consent ?? null);
    }
    /** Subscribes to monotonic consent state changes; returns an unsubscribe callback. */
    onConsentChanged(listener) {
        if (typeof listener !== "function") {
            throw new OneSayError("message_invalid", "Consent listener must be a function.", {
                retryable: false,
                type: "sdk.consent_invalid",
            });
        }
        if (this.disposed)
            return () => { };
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
    observe(next) {
        if (this.disposed || !next)
            return false;
        if (!CONSENT_STATES.has(next.state) || !Number.isSafeInteger(next.epoch) || next.epoch < 1)
            return false;
        const shouldAdvance = !this.hasAuthoritative ||
            next.epoch > this.current.epoch ||
            (next.epoch === this.current.epoch && next.state === "withdrawn" && this.current.state !== "withdrawn");
        if (!shouldAdvance)
            return false;
        this.hasAuthoritative = true;
        if (next.state === this.current.state && next.epoch === this.current.epoch)
            return false;
        this.current = Object.freeze({ state: next.state, epoch: next.epoch });
        for (const listener of [...this.listeners]) {
            try {
                listener(this.current);
            }
            catch {
                /* isolate listener exceptions */
            }
        }
        return true;
    }
    /**
     * Attaches a non-intrusive attribute observer to a stock LiveKit Room across initial attach,
     * connected, reconnected, and participantAttributesChanged events without wrapping Room.
     */
    attachRoom(room) {
        if (!room || typeof room.on !== "function" || typeof room.off !== "function") {
            throw new OneSayError("message_invalid", "Expected stock LiveKit Room with on()/off().", {
                retryable: false,
                type: "sdk.consent_invalid",
            });
        }
        if (this.disposed)
            return () => { };
        const syncRoom = () => {
            this.syncFromAdmission();
            this.observe(parseConsentAttributes(room.localParticipant?.attributes));
        };
        syncRoom();
        const onAttributesChanged = (changedAttributes, participant) => {
            const local = room.localParticipant;
            const target = participant;
            if (!isSameLocalParticipant(local, target))
                return;
            const merged = {
                ...(local?.attributes ?? {}),
                ...(changedAttributes && typeof changedAttributes === "object"
                    ? changedAttributes
                    : {}),
            };
            this.observe(parseConsentAttributes(merged));
        };
        room.on(PARTICIPANT_ATTRS_EVENT, onAttributesChanged);
        room.on(CONNECTED_EVENT, syncRoom);
        room.on(RECONNECTED_EVENT, syncRoom);
        let detached = false;
        const detach = () => {
            if (detached)
                return;
            detached = true;
            room.off(PARTICIPANT_ATTRS_EVENT, onAttributesChanged);
            room.off(CONNECTED_EVENT, syncRoom);
            room.off(RECONNECTED_EVENT, syncRoom);
            this.roomCleanups.delete(detach);
        };
        this.roomCleanups.add(detach);
        return detach;
    }
    resolveRejoinSecret() {
        if (this.disposed || !this.joinSecret) {
            throw new OneSayError("message_invalid", "Consent controller secrets have been cleared.", {
                retryable: false,
                type: "sdk.consent_invalid",
            });
        }
        const secret = this.rejoinSecret || this.tokenSource?.getRejoinSecret() || "";
        if (!secret) {
            throw new OneSayError("resource_state_invalid", "Visitor consent mutation requires an in-memory rejoinSecret from guest join.", { retryable: false, type: "sdk.consent_rejoin_missing" });
        }
        return validateSecret(secret, "rejoinSecret");
    }
    async grant(options = {}) {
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
    async withdraw(options = {}) {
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
    dispose() {
        this.disposed = true;
        this.joinSecret = "";
        this.rejoinSecret = "";
        for (const cleanup of [...this.roomCleanups])
            cleanup();
        this.roomCleanups.clear();
        this.listeners.clear();
    }
}
