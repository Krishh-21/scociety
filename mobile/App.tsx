import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator, Pressable, RefreshControl, ScrollView, Share, StatusBar, StyleSheet, Text, TextInput,
  View, useColorScheme,
} from "react-native";
import * as SecureStore from "expo-secure-store";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

const SESSION = "jodo.session";
const origin = process.env.EXPO_PUBLIC_JODO_API_ORIGIN || (__DEV__ ? "http://10.0.2.2:3196" : "");
const tabs = ["Home", "Visitors", "Society", "Dues", "Account"] as const;
type Tab = typeof tabs[number] | "Helpdesk" | "Inbox";
type Mode = "system" | "light" | "dark";
type Visit = { id: string; visitorName: string; flat: string; kind: string; status: string };
type Account = { role: string; name: string; residency: { societyName: string; flat: string; status: string } | null };
type Row = { id: string; title?: string; body?: string; name?: string; description?: string; status?: string; month?: string; totalPaise?: number; paidOn?: string };
type Data = {
  visits?: Visit[]; notices?: Row[]; amenities?: Row[]; bills?: Row[]; complaints?: Row[]; notifications?: Row[];
  societies?: { id: string; name: string; locality: string }[];
  directory?: { id: string; flat: string; name: string }[];
};
type Config = { demoAccounts: { phone: string; label: string }[]; sms: boolean; captcha: boolean };
class ApiError extends Error { constructor(message: string, readonly status: number) { super(message); } }

async function api<T>(section: string, token?: string | null, body?: object): Promise<T> {
  const localPreview = process.env.EXPO_PUBLIC_JODO_LOCAL_PREVIEW === "1" && origin === "http://10.0.2.2:3196";
  if (!origin || (!__DEV__ && !localPreview && !origin.startsWith("https://"))) throw new Error("This build needs a JODO HTTPS server.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(origin.replace(/\/$/, "") + "/api/mobile?section=" + section, {
      method: body ? "POST" : "GET",
      signal: controller.signal,
      headers: { Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: "Bearer " + token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload) throw new ApiError(payload?.error ?? "JODO could not load this screen.", response.status);
    return payload as T;
  } finally { clearTimeout(timer); }
}

export default function App() {
  return <SafeAreaProvider><Jodo /></SafeAreaProvider>;
}

function Jodo() {
  const system = useColorScheme();
  const [mode, setMode] = useState<Mode>("system");
  const dark = mode === "dark" || (mode === "system" && system === "dark");
  const palette = dark
    ? { paper: "#121b30", card: "#1b2741", ink: "#edf2ff", muted: "#bbc9e4", line: "#344363", blue: "#3d64d9", accent: "#b2c5ff" }
    : { paper: "#f4f7fd", card: "#ffffff", ink: "#17223a", muted: "#52617d", line: "#d9e2f0", blue: "#2448c6", accent: "#1c38a2" };
  const [token, setToken] = useState<string | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const [data, setData] = useState<Data>({});
  const [tab, setTab] = useState<Tab>("Home");
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState(true);
  const [error, setError] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [name, setName] = useState("");
  const [flat, setFlat] = useState("");
  const [societyId, setSocietyId] = useState("");
  const [residentType, setResidentType] = useState("owner");
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [category, setCategory] = useState("Other");

  const clear = useCallback(async () => {
    await SecureStore.deleteItemAsync(SESSION);
    setToken(null); setAccount(null); setData({}); setSent(false); setCode(""); setTab("Home");
  }, []);

  useEffect(() => {
    let mounted = true;
    async function restore() {
      try {
        const savedMode = await SecureStore.getItemAsync("jodo.theme");
        if (savedMode === "dark" || savedMode === "light") setMode(savedMode);
        const saved = await SecureStore.getItemAsync(SESSION);
        if (saved) {
          try {
            const member = await api<Account>("account", saved);
            if (mounted) { setToken(saved); setAccount(member); }
          } catch (e) {
            if (!(e instanceof ApiError) || e.status !== 401) throw e;
            await clear();
          }
        }
      } catch (e) { if (mounted) setError(message(e)); }
      finally { if (mounted) setStarting(false); }
    }
    void restore();
    return () => { mounted = false; };
  }, [clear]);

  useEffect(() => {
    if (starting || token || config) return;
    let mounted = true;
    api<Config>("config").then(value => { if (mounted) setConfig(value); })
      .catch(e => { if (mounted) setError(message(e)); });
    return () => { mounted = false; };
  }, [starting, token, config]);

  const resident = account?.role === "resident" || account?.role === "secretary";
  const joining = resident && account?.residency?.status !== "verified";
  const section = joining ? "join" : account?.role === "guard" && tab !== "Account" ? "gate"
    : ({ Home: "home", Visitors: "gate", Society: "society", Dues: "dues", Account: "account", Helpdesk: "helpdesk", Inbox: "inbox" } as const)[tab];

  useEffect(() => {
    if (!token || section === "account") return;
    let current = true;
    setData({});
    api<Data>(section, token).then(value => { if (current) setData(value); }).catch(e => {
      if (!current) return;
      if (e instanceof ApiError && e.status === 401) void clear();
      setError(message(e));
    });
    return () => { current = false; };
  }, [section, token, clear]);

  async function perform(work: () => Promise<void>) {
    if (busy) return;
    setError(""); setBusy(true);
    try { await work(); }
    catch (e) {
      if (token && e instanceof ApiError && e.status === 401) await clear();
      setError(message(e));
    } finally { setBusy(false); }
  }

  const refresh = async () => {
    if (!token) return;
    setAccount(await api<Account>("account", token));
    if (section !== "account") setData(await api<Data>(section, token));
  };
  async function signIn(body: object) {
    const result = await api<{ token: string }>("account", null, body);
    const member = await api<Account>("account", result.token);
    await SecureStore.setItemAsync(SESSION, result.token);
    setToken(result.token); setAccount(member);
  }
  function action(body: object) { return perform(async () => { await api(section, token, body); await refresh(); }); }
  const label = (text: string) => <Text style={[styles.body, { color: palette.muted }]}>{text}</Text>;
  const titleText = (text: string) => <Text accessibilityRole="header" style={[styles.heading, { color: palette.ink }]}>{text}</Text>;
  const button = (text: string, press: () => void, primary = false) => (
    <Pressable accessibilityRole="button" disabled={busy} onPress={press} style={({ pressed }) => [styles.button, {
      backgroundColor: primary ? palette.blue : palette.card, borderColor: primary ? palette.blue : palette.line,
      opacity: pressed || busy ? 0.75 : 1,
    }]}>
      <Text style={[styles.buttonText, { color: primary ? "#ffffff" : palette.accent }]}>{text}</Text>
    </Pressable>
  );
  const field = (name: string, value: string, change: (text: string) => void, numeric = false) => (
    <View style={styles.field}>
      <Text style={[styles.label, { color: palette.ink }]}>{name}</Text>
      <TextInput accessibilityLabel={name} value={value} onChangeText={change} keyboardType={numeric ? "number-pad" : "default"}
        autoCapitalize={numeric ? "none" : "sentences"} style={[styles.input, { backgroundColor: palette.card, borderColor: palette.line, color: palette.ink }]} />
    </View>
  );
  const card = (key: string, heading: string, body: string, controls?: React.ReactNode) => (
    <View key={key} style={[styles.card, { backgroundColor: palette.card, borderColor: palette.line }]}>
      <Text style={[styles.cardTitle, { color: palette.ink }]}>{heading}</Text>
      {label(body)}{controls}
    </View>
  );
  const visitRows = (data.visits ?? []).map(visit => card(visit.id, visit.visitorName,
    `Flat ${visit.flat} · ${visit.kind} · ${visit.status.replaceAll("_", " ")}`,
    resident && visit.status === "pending" ? (
      <View style={styles.row}>
        {button("Approve entry", () => void action({ action: "decide", id: visit.id, decision: "approved" }), true)}
        {button("Deny entry", () => void action({ action: "decide", id: visit.id, decision: "denied" }))}
      </View>
    ) : account?.role === "guard" && ["approved", "checked_in"].includes(visit.status)
      ? button(visit.status === "approved" ? "Check in" : "Check out", () => void action({ action: "movement", id: visit.id, direction: visit.status === "approved" ? "in" : "out" }))
      : undefined,
  ));
  const renderRows = (rows: Row[] | undefined, empty: string) => rows?.length
    ? rows.map(row => card(row.id, row.title ?? row.name ?? row.month ?? "Update", row.body ?? row.description
      ?? (row.totalPaise !== undefined ? `₹${(row.totalPaise / 100).toFixed(2)} · ${row.paidOn ? "Paid" : "Outstanding"}` : row.status ?? "")))
    : label(empty);

  let content: React.ReactNode;
  if (starting) content = <ActivityIndicator color={palette.blue} accessibilityLabel="Opening JODO" />;
  else if (!account) content = <>
    {titleText(sent ? "Enter your code" : "Sign in to JODO")}
    {label(sent ? `We sent a six-digit code to +91 ${phone}.` : "Use your mobile number to open your society or request access to your flat.")}
    {sent ? field("SMS code", code, setCode, true) : field("Mobile number", phone, setPhone, true)}
    {config?.captcha && !sent && label("This server requires a browser security check for SMS. Native SMS is unavailable on this configuration.")}
    {(!config?.captcha || sent) && button(sent ? "Verify code" : "Send code", () => void perform(async () => {
      if (sent) await signIn({ action: "verify", phone, code });
      else { await api("account", null, { action: "send", phone }); setSent(true); }
    }), true)}
    {sent && button("Change number or resend", () => { setSent(false); setCode(""); })}
    {config?.demoAccounts.length ? <>
      <Text style={[styles.label, { color: palette.ink }]}>Local demo accounts</Text>
      {config.demoAccounts.map(item => <View key={item.phone}>{button(item.label, () => void perform(() => signIn({ action: "demo", phone: item.phone })))}</View>)}
    </> : null}
    {!config && button("Retry connection", () => void perform(async () => setConfig(await api<Config>("config"))))}
  </>;
  else if (joining && account.residency?.status === "pending") content = <>
    {titleText("Waiting for approval")}
    {label(`${account.residency.societyName} · Flat ${account.residency.flat}. Your committee will review your request.`)}
    {button("Check status", () => void perform(refresh))}
    {button("Sign out", () => void perform(async () => { await api("account", token, { action: "signout" }); await clear(); }))}
  </>;
  else if (joining) content = <>
    {titleText("Join your society")}
    {field("Full name", name, setName)}
    {label("Choose your society")}
    {data.societies?.map(item => <View key={item.id}>{button(`${item.name} · ${item.locality}`, () => setSocietyId(item.id), societyId === item.id)}</View>)}
    {field("Flat number", flat, setFlat)}
    <View style={styles.row}>{button("Owner", () => setResidentType("owner"), residentType === "owner")}{button("Tenant", () => setResidentType("tenant"), residentType === "tenant")}</View>
    {button("Request access", () => void action({ action: "claim", societyId, flat, name, type: residentType }), true)}
  </>;
  else if (tab === "Account" || (!resident && account.role !== "guard")) content = <>
    {titleText("Account")}
    {card("account", account.name, account.residency ? `${account.residency.societyName} · Flat ${account.residency.flat}` : account.role)}
    {label("Appearance")}
    <View style={styles.row}>{(["system", "light", "dark"] as const).map(choice => <View key={choice}>{button(choice[0].toUpperCase() + choice.slice(1), () => {
      setMode(choice); void SecureStore.setItemAsync("jodo.theme", choice).catch(e => setError(message(e)));
    }, mode === choice)}</View>)}</View>
    {button("Sign out", () => void perform(async () => { await api("account", token, { action: "signout" }); await clear(); }))}
  </>;
  else if (account.role === "guard") content = <>
    {titleText("Gate register")}
    {field("Visitor name", name, setName)}
    {label("Choose a flat")}
    <View style={styles.row}>{data.directory?.map(item => <View key={item.id}>{button(item.flat, () => setFlat(item.id), flat === item.id)}</View>)}</View>
    {button("Request entry", () => void action({ action: "arrival", residencyId: flat, name, kind: "guest" }), true)}
    {visitRows}
  </>;
  else if (tab === "Visitors") content = <>
    {titleText("Visitors")}
    {field("Guest name", name, setName)}
    {button("Create guest pass", () => void perform(async () => {
      const pass = await api<{ code: string }>("gate", token, { action: "pass", name });
      await Share.share({ message: `JODO guest pass for ${name}: ${pass.code}` });
    }))}
    {visitRows.length ? visitRows : label("No visits have been logged.")}
  </>;
  else if (tab === "Society") content = <>
    {titleText("Society")}{label("Notice board")}{renderRows(data.notices, "No notices yet.")}
    {label("Amenities")}{renderRows(data.amenities, "No amenities listed yet.")}
  </>;
  else if (tab === "Dues") content = <>{titleText("Dues")}{renderRows(data.bills, "No maintenance bills for this flat.")}</>;
  else if (tab === "Inbox") content = <>{titleText("Inbox")}{renderRows(data.notifications, "No updates yet.")}</>;
  else if (tab === "Helpdesk") content = <>
    {titleText("Helpdesk")}
    {field("Issue title", title, setTitle)}{field("Details", detail, setDetail)}
    <View style={styles.row}>{["Lift", "Water", "Electricity", "Parking", "Waste", "Security", "Other"].map(item =>
      <View key={item}>{button(item, () => setCategory(item), category === item)}</View>)}</View>
    {button("Report issue", () => void action({ action: "complaint", title, detail, category }), true)}
    {renderRows(data.complaints, "No issues reported.")}
  </>;
  else content = <>
    {titleText(`Hi, ${account.name.split(" ")[0]}`)}
    {visitRows.length > 0 && <>{label("Waiting at the gate")}{visitRows}</>}
    <View style={styles.row}>
      {button("Invite a guest", () => setTab("Visitors"))}
      {button("Helpdesk", () => setTab("Helpdesk"))}
      {button("Inbox", () => setTab("Inbox"))}
    </View>
    {label("Latest notices")}
    {renderRows(data.notices, "The committee hasn’t posted a notice yet.")}
  </>;

  const navigation = joining || !account ? [] : resident ? tabs : account.role === "guard" ? ["Visitors", "Account"] as const : [];
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar barStyle={dark ? "light-content" : "dark-content"} />
      <View style={[styles.header, { borderColor: palette.line }]}>
        <Text style={[styles.brand, { color: palette.accent }]}>JODO</Text>
        {account?.residency && <Text numberOfLines={1} style={[styles.context, { color: palette.muted }]}>
          {account.residency.societyName} · {account.residency.flat}
        </Text>}
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}
        refreshControl={token ? <RefreshControl refreshing={busy} onRefresh={() => void perform(refresh)} tintColor={palette.blue} /> : undefined}>
        {error !== "" && <Text accessibilityRole="alert" style={[styles.body, { color: dark ? "#ffadbd" : "#9d174d" }]}>{error}</Text>}
        {content}
      </ScrollView>
      {navigation.length > 0 && <View style={[styles.navigation, { backgroundColor: palette.card, borderColor: palette.line }]}>
        {navigation.map(item => {
          const selected = tab === item || (account?.role === "guard" && item === "Visitors" && tab === "Home");
          return <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected }} onPress={() => { setError(""); setTab(item); }} style={styles.tab}>
            <View style={[styles.tabIndicator, { backgroundColor: selected ? palette.blue : "transparent" }]} />
            <Text style={[styles.tabText, { color: selected ? palette.accent : palette.muted }]}>{item}</Text>
          </Pressable>;
        })}
      </View>}
    </SafeAreaView>
  );
}

function message(error: unknown) { return error instanceof Error ? error.message : "JODO couldn’t complete that request."; }

const styles = StyleSheet.create({
  header: { minHeight: 58, paddingHorizontal: 20, flexDirection: "row", alignItems: "center", gap: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  brand: { fontSize: 23, fontWeight: "800", letterSpacing: -0.7 },
  context: { flex: 1, fontSize: 13, textAlign: "right" },
  content: { padding: 20, gap: 14, width: "100%", maxWidth: 680, alignSelf: "center" },
  heading: { fontWeight: "700", fontSize: 30, letterSpacing: -0.7 },
  label: { fontWeight: "600", fontSize: 15 },
  body: { fontSize: 15, lineHeight: 22 },
  field: { gap: 7 },
  input: { minHeight: 50, fontSize: 16, paddingHorizontal: 13, borderRadius: 11, borderWidth: 1 },
  button: { minHeight: 47, justifyContent: "center", alignItems: "center", paddingHorizontal: 13, paddingVertical: 9, borderRadius: 11, borderWidth: 1 },
  buttonText: { fontSize: 14, fontWeight: "700", textAlign: "center" },
  card: { borderRadius: 14, borderWidth: 1, padding: 15, gap: 8 },
  cardTitle: { fontWeight: "700", fontSize: 17 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  navigation: { flexDirection: "row", borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 6 },
  tab: { minHeight: 58, flex: 1, justifyContent: "center", alignItems: "center", gap: 6, paddingVertical: 6 },
  tabIndicator: { width: 17, height: 3, borderRadius: 2 },
  tabText: { fontSize: 11, fontWeight: "700" },
});
