import React, { useEffect, useMemo, useState } from "react";
import { Button, SafeAreaView, StyleSheet, Text, TextInput, View } from "react-native";
import * as LiveKitRN from "@livekit/react-native";
import {
  BarVisualizer,
  LiveKitRoom,
  useRoomContext,
  useVoiceAssistant,
} from "@livekit/react-native";
import type { GuestVisitorContentConsent } from "@onesay/sdk";
import {
  createOneSayReactNativeTokenSource,
  initializeOneSayReactNative,
  OneSayHardwarePairingClient,
  OneSayVisitorConsentController,
  parsePairingQrUrl,
  startOneSayAudioSession,
  stopOneSayAudioSession,
} from "@onesay/react-native";

// Register WebRTC globals once through stock @livekit/react-native.
initializeOneSayReactNative(LiveKitRN);

export interface AgentStarterProps {
  /** Regional OneSay Control API base URL from runtime config (e.g. https://api.onesay.com/v1). */
  readonly apiBaseUrl: string;
  /** 43-character shareable guest agent call link secret (kept strictly in memory). */
  readonly joinSecret: string;
  /** Guest display name shown in the call. */
  readonly displayName: string;
  /** Optional short-lived user bearer token provider for companion hardware pairing. */
  readonly userTokenProvider?: () => Promise<string>;
}

function VoiceAgentStage({
  consentController,
  onHangUp,
}: {
  consentController: OneSayVisitorConsentController;
  onHangUp: () => void;
}) {
  const room = useRoomContext();
  const { state, audioTrack } = useVoiceAssistant();
  const [consent, setConsent] = useState<GuestVisitorContentConsent>(consentController.consent);
  const [consentError, setConsentError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = consentController.onConsentChanged(setConsent);
    const detachRoom = consentController.attachRoom(room);
    setConsent(consentController.consent);
    return () => {
      detachRoom();
      unsub();
    };
  }, [consentController, room]);

  const handleConsentChange = async (action: "grant" | "withdraw") => {
    try {
      setConsentError(null);
      if (action === "grant") await consentController.grant();
      else await consentController.withdraw();
    } catch (error) {
      setConsentError(error instanceof Error ? error.message : "Consent update failed.");
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Agent State: {state}</Text>
      <BarVisualizer state={state} trackRef={audioTrack} barCount={5} style={styles.visualizer} />
      <Text style={styles.meta}>
        Content Consent: {consent.state} (epoch {consent.epoch})
      </Text>
      {consentError ? <Text style={styles.error}>{consentError}</Text> : null}
      <View style={styles.row}>
        <Button title="Grant Consent" onPress={() => void handleConsentChange("grant")} />
        <Button title="Withdraw" onPress={() => void handleConsentChange("withdraw")} />
        <Button title="Hang Up" onPress={onHangUp} />
      </View>
    </View>
  );
}

function HardwarePairingPanel({
  apiBaseUrl,
  userTokenProvider,
}: {
  apiBaseUrl: string;
  userTokenProvider: () => Promise<string>;
}) {
  const [qrInput, setQrInput] = useState("");
  const [statusText, setStatusText] = useState("Scan QR or enter 6-char code from ESP-Mosaico / OneSay OS");
  const pairing = useMemo(
    () => new OneSayHardwarePairingClient({ baseUrl: apiBaseUrl, tokenProvider: userTokenProvider }),
    [apiBaseUrl, userTokenProvider],
  );

  const handlePair = async () => {
    try {
      const parsed = parsePairingQrUrl(qrInput);
      const claimed = await pairing.confirmHardwarePairing({ codeOrQrUrl: parsed.userCode });
      setStatusText(`Paired ${claimed.device.name} (${claimed.device.id}, ${claimed.device.status})`);
    } catch (error) {
      setStatusText(error instanceof Error ? error.message : "Hardware pairing failed.");
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>60s Hardware Pairing</Text>
      <TextInput
        style={styles.input}
        value={qrInput}
        onChangeText={setQrInput}
        placeholder="A7K901 or scanned QR URL"
        autoCapitalize="characters"
      />
      <Button title="Confirm Pairing" onPress={() => void handlePair()} />
      <Text style={styles.meta}>{statusText}</Text>
    </View>
  );
}

export default function App({
  apiBaseUrl,
  joinSecret,
  displayName,
  userTokenProvider,
}: AgentStarterProps) {
  const [callAttempt, setCallAttempt] = useState(0);
  const [credentials, setCredentials] = useState<{ serverUrl: string; participantToken: string } | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const tokenSource = useMemo(
    () =>
      createOneSayReactNativeTokenSource({
        mode: "guest",
        baseUrl: apiBaseUrl,
        joinSecret,
        displayName,
      }),
    [apiBaseUrl, callAttempt, displayName, joinSecret],
  );

  const consentController = useMemo(
    () =>
      new OneSayVisitorConsentController({
        baseUrl: apiBaseUrl,
        joinSecret,
        tokenSource,
      }),
    [apiBaseUrl, callAttempt, joinSecret, tokenSource],
  );

  useEffect(() => {
    void startOneSayAudioSession(LiveKitRN);
    return () => {
      void stopOneSayAudioSession(LiveKitRN);
    };
  }, []);

  useEffect(() => {
    return () => {
      consentController.dispose();
      tokenSource.clearSecrets();
    };
  }, [consentController, tokenSource]);

  const handleConnect = async () => {
    try {
      setErrorText(null);
      const next = await tokenSource.fetch();
      setCredentials({ serverUrl: next.serverUrl, participantToken: next.participantToken });
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "Failed to join call.");
    }
  };

  const handleHangUp = () => {
    setCredentials(null);
    consentController.dispose();
    tokenSource.clearSecrets();
    setCallAttempt((attempt) => attempt + 1);
  };

  return (
    <SafeAreaView style={styles.container}>
      {credentials ? (
        <LiveKitRoom
          serverUrl={credentials.serverUrl}
          token={credentials.participantToken}
          connect={true}
          audio={true}
          video={false}
          onDisconnected={handleHangUp}
        >
          <VoiceAgentStage consentController={consentController} onHangUp={handleHangUp} />
        </LiveKitRoom>
      ) : (
        <View style={styles.card}>
          <Text style={styles.title}>OneSay Voice Agent Starter</Text>
          <Button title="Start Voice Call" onPress={() => void handleConnect()} />
          {errorText ? <Text style={styles.error}>{errorText}</Text> : null}
        </View>
      )}
      {userTokenProvider ? <HardwarePairingPanel apiBaseUrl={apiBaseUrl} userTokenProvider={userTokenProvider} /> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, gap: 16 },
  card: { padding: 16, borderRadius: 12, gap: 12 },
  title: { fontSize: 18, fontWeight: "600" },
  meta: { fontSize: 13 },
  error: { fontSize: 13 },
  row: { flexDirection: "row", gap: 8 },
  visualizer: { height: 72, width: "100%" },
  input: { borderWidth: 1, borderRadius: 8, padding: 10 },
});
