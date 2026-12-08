import { BROWSER_FORBIDDEN_CREDENTIAL_PREFIXES, BrowserControlClient, executeControlRequest, OneSayError, resolveBrowserToken, SDK_ENVIRONMENTS, ServerControlClient, } from "@onesay/sdk";
const CROCKFORD_USER_CODE_RE = /^[0-9A-HJKMNP-TV-Z]{6}$/;
const RAW_CODE_RE = /^[0-9A-Za-z-\s]{6,12}$/;
const DEVICE_STATUSES = new Set(["provisioning", "active", "suspended", "revoked", "deleted"]);
const EXCLUDED_SECRET_FIELDS = new Set(["device_secret", "device_code", "provisioning_code", "secret_hash"]);
const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_TIMEOUT_MS = 60_000;
const MAX_RESPONSE_BYTES = 1024 * 1024;
const MAX_JSON_DEPTH = 32;
function pairingInvalid(message) {
    return new OneSayError("message_invalid", message, { retryable: false, type: "sdk.pairing_invalid" });
}
function responseInvalid(message) {
    return new OneSayError("message_invalid", message, { retryable: false, type: "sdk.response_invalid" });
}
function isLoopbackHost(host) {
    return host === "127.0.0.1" || host === "localhost" || host === "[::1]" || host === "::1";
}
function isPlatformCredential(value) {
    return BROWSER_FORBIDDEN_CREDENTIAL_PREFIXES.some((prefix) => value.startsWith(prefix));
}
function normalizeApiV1BaseUrl(raw) {
    if (typeof raw !== "string" || !raw.trim() || raw.length > 2048) {
        throw pairingInvalid("Invalid API baseUrl.");
    }
    let parsed;
    try {
        parsed = new URL(raw.trim());
    }
    catch {
        throw pairingInvalid("Invalid API baseUrl.");
    }
    const ok = parsed.protocol === "https:" || (parsed.protocol === "http:" && isLoopbackHost(parsed.hostname));
    if (!ok || parsed.username || parsed.password || parsed.search || parsed.hash) {
        throw pairingInvalid("API baseUrl must use https (or loopback http) without credentials, query, or fragment.");
    }
    const clean = parsed.toString().replace(/\/+$/, "");
    return /\/v1$/u.test(parsed.pathname.replace(/\/+$/, "")) ? clean : `${clean}/v1`;
}
function extractBrowserControl(value) {
    if (!value || typeof value !== "object" || value instanceof ServerControlClient)
        return null;
    const rec = value;
    const auth = rec.auth;
    const hasBrowserAuth = Boolean(auth) && typeof auth === "object" && typeof auth.tokenProvider === "function" && !("apiKey" in auth);
    if (!hasBrowserAuth)
        return null;
    if (!(value instanceof BrowserControlClient)) {
        // Structural check for cross-bundle BrowserControlClient copies (survives minification without constructor.name).
        if (typeof rec.request !== "function" || !("options" in rec) || !("declaration" in rec))
            return null;
    }
    const opts = (rec.options && typeof rec.options === "object" ? rec.options : {});
    return {
        auth: auth,
        fetch: typeof opts.fetch === "function" ? opts.fetch : undefined,
        signal: opts.signal instanceof AbortSignal ? opts.signal : undefined,
    };
}
function parseStrictPairingJson(wire) {
    if (wire.byteLength > MAX_RESPONSE_BYTES)
        throw responseInvalid("Pairing API response exceeds byte limit.");
    const text = new TextDecoder("utf-8", { fatal: true }).decode(wire);
    let cursor = 0;
    const ws = () => { while (cursor < text.length && /[ \t\r\n]/.test(text.charAt(cursor)))
        cursor++; };
    const readStr = () => {
        if (text[cursor] !== '"')
            throw responseInvalid("Invalid JSON string.");
        const start = cursor++;
        while (cursor < text.length) {
            const ch = text[cursor++];
            if (ch === "\\") {
                cursor++;
                continue;
            }
            if (ch === '"')
                return JSON.parse(text.slice(start, cursor));
        }
        throw responseInvalid("Unterminated JSON string.");
    };
    const scanValue = (depth) => {
        if (depth > MAX_JSON_DEPTH)
            throw responseInvalid("JSON depth limit exceeded.");
        ws();
        const ch = text[cursor];
        if (ch === "{") {
            cursor++;
            ws();
            const keys = new Set();
            if (text[cursor] === "}") {
                cursor++;
                return;
            }
            while (cursor < text.length) {
                ws();
                const key = readStr();
                if (keys.has(key))
                    throw responseInvalid("Duplicate JSON key in pairing response.");
                keys.add(key);
                ws();
                if (text[cursor++] !== ":")
                    throw responseInvalid("Expected colon in JSON object.");
                scanValue(depth + 1);
                ws();
                const sep = text[cursor++];
                if (sep === "}")
                    return;
                if (sep !== ",")
                    throw responseInvalid("Expected comma or closing brace in JSON object.");
            }
            throw responseInvalid("Unterminated JSON object.");
        }
        if (ch === "[") {
            cursor++;
            ws();
            if (text[cursor] === "]") {
                cursor++;
                return;
            }
            while (cursor < text.length) {
                scanValue(depth + 1);
                ws();
                const sep = text[cursor++];
                if (sep === "]")
                    return;
                if (sep !== ",")
                    throw responseInvalid("Expected comma or closing bracket in JSON array.");
            }
            throw responseInvalid("Unterminated JSON array.");
        }
        if (ch === '"') {
            readStr();
            return;
        }
        const start = cursor;
        while (cursor < text.length && !/[ \t\r\n,}\]]/.test(text.charAt(cursor)))
            cursor++;
        if (cursor === start)
            throw responseInvalid("Unexpected JSON token.");
    };
    scanValue(0);
    ws();
    if (cursor !== text.length)
        throw responseInvalid("Trailing characters in JSON response.");
    return JSON.parse(text);
}
function assertNoExcludedSecrets(value, depth = 0) {
    if (depth > MAX_JSON_DEPTH || value === null || typeof value !== "object")
        return;
    if (Array.isArray(value)) {
        for (const item of value)
            assertNoExcludedSecrets(item, depth + 1);
        return;
    }
    for (const [key, entry] of Object.entries(value)) {
        if (EXCLUDED_SECRET_FIELDS.has(key)) {
            throw responseInvalid(`Pairing API response must not include secret field ${key}.`);
        }
        assertNoExcludedSecrets(entry, depth + 1);
    }
}
function assertValidDeviceRecord(device) {
    if (!device || typeof device !== "object" || Array.isArray(device)) {
        throw responseInvalid("Device record is invalid.");
    }
    const rec = device;
    if (typeof rec.id !== "string" || !rec.id ||
        typeof rec.name !== "string" || !rec.name ||
        typeof rec.status !== "string" || !DEVICE_STATUSES.has(rec.status)) {
        throw responseInvalid("Device record does not match canonical DeviceResource.");
    }
}
/**
 * Normalizes a 6-character Crockford Base32 hardware pairing user code:
 * strips hyphens/spaces, uppercases, folds I/L -> 1 and O -> 0, and rejects U or wrong length.
 */
export function normalizePairingUserCode(raw) {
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
export function parsePairingQrUrl(input) {
    if (typeof input !== "string" || !input.trim() || input.length > 2048) {
        throw pairingInvalid("Invalid pairing QR input.");
    }
    const trimmed = input.trim();
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
        let parsed;
        try {
            parsed = new URL(trimmed);
        }
        catch {
            throw pairingInvalid("Invalid pairing QR URL.");
        }
        const protocolOk = parsed.protocol === "https:" || (parsed.protocol === "http:" && isLoopbackHost(parsed.hostname));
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
        const rawCode = codeParams[0] ?? userCodeParams[0];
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
function unwrapEnvelope(payload, label) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload) || !Object.hasOwn(payload, "data")) {
        throw responseInvalid(`${label} response is missing a data envelope.`);
    }
    assertNoExcludedSecrets(payload);
    return payload.data;
}
/**
 * Companion-app helper for the 60-second RFC 8628 QR / 6-char hardware pairing workflow
 * (lookup, claim, and canonical device listing) calling canonical Control API endpoints directly.
 */
export class OneSayHardwarePairingClient {
    apiV1Base;
    auth;
    fetchTransport;
    baseSignal;
    timeoutMs;
    constructor(options) {
        const directControl = extractBrowserControl(options);
        if (directControl) {
            this.apiV1Base = SDK_ENVIRONMENTS.production.controlApi;
            this.auth = directControl.auth;
            this.fetchTransport = directControl.fetch;
            this.baseSignal = directControl.signal;
            this.timeoutMs = DEFAULT_TIMEOUT_MS;
            return;
        }
        if (!options || typeof options !== "object" || options instanceof ServerControlClient || typeof options.request === "function") {
            throw pairingInvalid("OneSayHardwarePairingClient requires a BrowserControlClient or browser auth options.");
        }
        const opts = options;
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
        }
        else if (opts.environment !== undefined) {
            if (typeof opts.environment !== "string" || !Object.hasOwn(SDK_ENVIRONMENTS, opts.environment)) {
                throw pairingInvalid("Unknown OneSay environment.");
            }
            this.apiV1Base = SDK_ENVIRONMENTS[opts.environment].controlApi;
        }
        else {
            this.apiV1Base = SDK_ENVIRONMENTS.production.controlApi;
        }
        if (opts.control !== undefined) {
            const extracted = extractBrowserControl(opts.control);
            if (!extracted)
                throw pairingInvalid("control must be a BrowserControlClient.");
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
        const tokenProvider = opts.tokenProvider ?? (opts.token !== undefined ? async () => opts.token : undefined);
        if (typeof tokenProvider !== "function") {
            throw new OneSayError("authentication_required", "Hardware pairing client requires control, tokenProvider, or token.", {
                retryable: false,
            });
        }
        this.auth = { tokenProvider };
        this.fetchTransport = opts.fetch;
        this.baseSignal = undefined;
    }
    async callCanonical(input) {
        let bearer = await resolveBrowserToken(this.auth);
        const url = new URL(`${this.apiV1Base}${input.path}`);
        for (const [k, v] of Object.entries(input.query ?? {}))
            url.searchParams.set(k, v);
        const headers = {
            accept: "application/json",
            authorization: `Bearer ${bearer}`,
            ...(input.idempotencyKey !== undefined ? { "idempotency-key": input.idempotencyKey } : {}),
            ...(input.body !== undefined ? { "content-type": "application/json" } : {}),
        };
        bearer = "";
        const controller = new AbortController();
        let timedOut = false;
        const onAbort = () => controller.abort();
        const parents = [this.baseSignal, input.signal].filter((s) => s !== undefined);
        for (const p of parents) {
            if (p.aborted)
                controller.abort();
            else
                p.addEventListener("abort", onAbort, { once: true });
        }
        const timer = setTimeout(() => { timedOut = true; controller.abort(); }, this.timeoutMs);
        try {
            return await executeControlRequest({
                operationId: input.operationId,
                url: url.toString(),
                method: input.method,
                headers,
                ...(input.body !== undefined ? { body: JSON.stringify(input.body) } : {}),
                requiredGrants: [],
            }, {
                fetch: this.fetchTransport,
                signal: controller.signal,
                maxResponseBytes: MAX_RESPONSE_BYTES,
                decodeSuccessBody: (wire) => parseStrictPairingJson(wire),
            });
        }
        catch (err) {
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
        }
        finally {
            headers.authorization = "";
            clearTimeout(timer);
            for (const p of parents)
                p.removeEventListener("abort", onAbort);
        }
    }
    /** Resolves a scanned QR URL or 6-character pairing code before confirming ownership. */
    async lookupHardwarePairing(codeOrQrUrl, options = {}) {
        const parsed = parsePairingQrUrl(codeOrQrUrl);
        const response = await this.callCanonical({
            operationId: "lookupDevicePairingSession",
            method: "GET",
            path: "/device-pairings/lookup",
            query: { user_code: parsed.userCode },
            signal: options.signal,
        });
        const data = unwrapEnvelope(response, "Hardware pairing lookup");
        if (!data || typeof data !== "object" || typeof data.session_id !== "string") {
            throw responseInvalid("Hardware pairing lookup response is invalid.");
        }
        return data;
    }
    /** Claims a pending hardware pairing session into the personal default or a custom workspace. */
    async confirmHardwarePairing(input) {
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
        const body = {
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
        const data = unwrapEnvelope(response, "Hardware pairing claim");
        if (!data || typeof data !== "object" || typeof data.session_id !== "string") {
            throw responseInvalid("Hardware pairing claim response is invalid.");
        }
        assertValidDeviceRecord(data.device);
        return data;
    }
    /** Lists canonical paired devices visible across the signed-in user's workspaces. */
    async listDevices(options = {}) {
        const response = await this.callCanonical({
            operationId: "listMyDevices",
            method: "GET",
            path: "/me/devices",
            ...(options.includeRevoked !== undefined ? { query: { include_revoked: String(options.includeRevoked) } } : {}),
            signal: options.signal,
        });
        const data = unwrapEnvelope(response, "My devices list");
        if (!Array.isArray(data)) {
            throw responseInvalid("My devices response data must be an array.");
        }
        for (const item of data) {
            if (!item || typeof item !== "object")
                throw responseInvalid("My devices entry is invalid.");
            assertValidDeviceRecord(item.device);
        }
        return Object.freeze([...data]);
    }
}
