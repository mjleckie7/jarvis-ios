import React, { useEffect, useState, useRef } from "react";
import { SafeAreaView, View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, Image, Modal, StatusBar } from "react-native";
import { Audio } from "expo-av";

const SERVER_URL = "http://192.168.1" + ".251:8080";
const DEVICE_TOKEN = "7b5906b6fa01158de2bc7543b848817d";

export default function App() {
  const [tab, setTab] = useState<"core" | "devices" | "cameras">("core");
  const [messages, setMessages] = useState<{ role: "user" | "jarvis"; text: string }[]>([
    { role: "jarvis", text: "At your service, Sir. Local systems online." }
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [urgent, setUrgent] = useState<any>(null);
  const [rooms, setRooms] = useState<Record<string, any[]>>({});
  const [activeRoom, setActiveRoom] = useState("");
  const [cameras, setCameras] = useState<any[]>([]);
  const [camToken, setCamToken] = useState("");
  const [camTick, setCamTick] = useState(Date.now());
  const [selectedDev, setSelectedDev] = useState<any>(null);
  const [selectedCam, setSelectedCam] = useState<any>(null);
  const scrollRef = useRef<ScrollView>(null);
  const authQuery = "user_role=michael&device_token=" + DEVICE_TOKEN;

  useEffect(() => {
    pollUrgent();
    const id = setInterval(pollUrgent, 30000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (tab !== "cameras") return;
    const id = setInterval(() => setCamTick(Date.now()), 2000);
    return () => clearInterval(id);
  }, [tab]);

  async function pollUrgent() {
    try {
      const r = await fetch(SERVER_URL + "/api/agent_reports?" + authQuery);
      if (!r.ok) return;
      const d = await r.json();
      const u = (d.reports || []).find((x: any) => x.needs_michael && !x.acknowledged);
      setUrgent(u || null);
    } catch {}
  }

  async function ackUrgent(id: number) {
    await fetch(SERVER_URL + "/api/agent_reports/" + id + "/ack?" + authQuery, { method: "POST" });
    setUrgent(null);
  }

  async function sendChat() {
    const msg = input.trim();
    if (!msg || sending) return;
    setInput("");
    setMessages(prev => [...prev, { role: "user", text: msg }]);
    setSending(true);
    try {
      const r = await fetch(SERVER_URL + "/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: msg, user_role: "michael", device_token: DEVICE_TOKEN, speak: false })
      });
      const d = await r.json();
      const reply = d.reply || "Done, Sir.";
      setMessages(prev => [...prev, { role: "jarvis", text: reply }]);
      playTts(reply);
    } catch {
      setMessages(prev => [...prev, { role: "jarvis", text: "Unable to reach local core on home Wi-Fi, Sir." }]);
    } finally {
      setSending(false);
    }
  }

  async function playTts(text: string) {
    try {
      const r = await fetch(SERVER_URL + "/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text })
      });
      if (!r.ok) return;
      const blob = await r.blob();
      const reader = new FileReader();
      reader.onloadend = async () => {
        const uri = reader.result as string;
        const { sound } = await Audio.Sound.createAsync({ uri });
        await sound.playAsync();
      };
      reader.readAsDataURL(blob);
    } catch {}
  }

  async function loadHouse() {
    try {
      const r = await fetch(SERVER_URL + "/api/devices?" + authQuery);
      if (!r.ok) return;
      const d = await r.json();
      setRooms(d.rooms || {});
      setCameras((d.cameras || []).filter((c: any) => !c.id.endsWith("_clear")));
      setCamToken(d.cam_token || "");
      const keys = Object.keys(d.rooms || {}).sort();
      if (keys.length && (!activeRoom || !d.rooms[activeRoom])) setActiveRoom(keys[0]);
    } catch {}
  }

  async function controlDevice(entity_id: string, service: string, data: any = {}) {
    await fetch(SERVER_URL + "/api/control", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entity_id, service, data, user_role: "michael", device_token: DEVICE_TOKEN })
    });
    setTimeout(loadHouse, 500);
  }

  const roomKeys = Object.keys(rooms).sort();
  const roomDevices = rooms[activeRoom] || [];

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <Text style={styles.title}>J.A.R.V.I.S.</Text>
        <View style={styles.tabs}>
          {(["core", "devices", "cameras"] as const).map(t => (
            <TouchableOpacity key={t} style={[styles.tabBtn, tab === t && styles.tabBtnActive]} onPress={() => { setTab(t); if (t !== "core") loadHouse(); }}>
              <Text style={[styles.tabTxt, tab === t && styles.tabTxtActive]}>{t === "core" ? "Core HUD" : t === "devices" ? "Devices" : "Cameras"}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
      {urgent && (
        <View style={styles.urgentBar}>
          <Text style={styles.urgentTxt}>{urgent.agent_name}: {urgent.summary}</Text>
          <TouchableOpacity style={styles.ackBtn} onPress={() => ackUrgent(urgent.id)}><Text style={styles.ackTxt}>Ack</Text></TouchableOpacity>
        </View>
      )}
      {tab === "core" && (
        <View style={styles.body}>
          <View style={styles.reactorWrap}>
            <View style={[styles.reactorOuter, sending && styles.reactorThinking]}>
              <View style={styles.reactorInner}><Text style={styles.reactorLabel}>{sending ? "PROCESSING" : "ONLINE"}</Text></View>
            </View>
          </View>
          <ScrollView ref={scrollRef} style={styles.chatBox} onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}>
            {messages.map((m, i) => (
              <View key={i} style={[styles.bubble, m.role === "user" ? styles.userBubble : styles.jarvisBubble]}>
                <Text style={styles.bubbleTxt}>{m.text}</Text>
              </View>
            ))}
          </ScrollView>
          <View style={styles.inputRow}>
            <TextInput style={styles.input} placeholder="Message J.A.R.V.I.S..." placeholderTextColor="#64748b" value={input} onChangeText={setInput} onSubmitEditing={sendChat} />
            <TouchableOpacity style={styles.sendBtn} onPress={sendChat}><Text style={styles.sendTxt}>Send</Text></TouchableOpacity>
          </View>
        </View>
      )}
      {tab === "devices" && (
        <View style={styles.body}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.roomBar}>
            {roomKeys.map(rm => (
              <TouchableOpacity key={rm} style={[styles.roomPill, activeRoom === rm && styles.roomPillActive]} onPress={() => setActiveRoom(rm)}>
                <Text style={styles.roomPillTxt}>{rm}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <ScrollView style={styles.devList}>
            {roomDevices.map((d: any) => {
              const isGroup = Array.isArray(d.sub_controls) && d.sub_controls.length > 0;
              return (
                <TouchableOpacity key={d.id} style={[styles.devCard, d.offline && { opacity: 0.55 }]} onPress={() => setSelectedDev(d)}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.devName}>{d.name}</Text>
                    <Text style={styles.devState}>{d.state}</Text>
                  </View>
                  {isGroup ? (
                    <View style={styles.ctrlBtn}><Text style={styles.ctrlTxt}>Controls ({d.sub_controls.length})</Text></View>
                  ) : !d.offline && !d.id.startsWith("sensor.") ? (
                    <TouchableOpacity style={styles.ctrlBtn} onPress={() => controlDevice(d.id, "toggle")}><Text style={styles.ctrlTxt}>Toggle</Text></TouchableOpacity>
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}
      {tab === "cameras" && (
        <ScrollView style={styles.devList}>
          {cameras.map((c: any) => (
            <TouchableOpacity key={c.id} style={styles.camCard} onPress={() => setSelectedCam(c)}>
              <Image source={{ uri: SERVER_URL + "/api/camera/" + c.id + "?device_token=" + camToken + "&t=" + camTick }} style={styles.camImg} />
              <Text style={styles.camName}>{c.name.replace(" Fluent", "")}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
      <Modal visible={!!selectedDev} transparent animationType="slide">
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <View style={styles.modalHdr}>
              <Text style={styles.modalTitle}>{selectedDev?.name}</Text>
              <TouchableOpacity onPress={() => setSelectedDev(null)}><Text style={styles.closeTxt}>X</Text></TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 420 }}>
              {selectedDev?.sub_controls?.length > 0 ? selectedDev.sub_controls.map((sc: any) => (
                <View key={sc.id} style={styles.subRow}>
                  <View style={{ flex: 1 }}><Text style={styles.devName}>{sc.name}</Text><Text style={styles.devState}>{sc.state}</Text></View>
                  <TouchableOpacity style={styles.ctrlBtn} onPress={() => controlDevice(sc.id, sc.dom === "button" ? "press" : "toggle")}>
                    <Text style={styles.ctrlTxt}>{sc.dom === "button" ? "Press" : "Toggle"}</Text>
                  </TouchableOpacity>
                </View>
              )) : (
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <TouchableOpacity style={[styles.ctrlBtn, { flex: 1 }]} onPress={() => { controlDevice(selectedDev.id, "turn_on"); setSelectedDev(null); }}><Text style={styles.ctrlTxt}>Turn On</Text></TouchableOpacity>
                  <TouchableOpacity style={[styles.ctrlBtn, { flex: 1 }]} onPress={() => { controlDevice(selectedDev.id, "turn_off"); setSelectedDev(null); }}><Text style={styles.ctrlTxt}>Turn Off</Text></TouchableOpacity>
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
      <Modal visible={!!selectedCam} transparent animationType="fade">
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <View style={styles.modalHdr}>
              <Text style={styles.modalTitle}>{selectedCam?.name?.replace(" Fluent", "")}</Text>
              <TouchableOpacity onPress={() => setSelectedCam(null)}><Text style={styles.closeTxt}>X</Text></TouchableOpacity>
            </View>
            {selectedCam && <Image source={{ uri: SERVER_URL + "/api/camera/" + selectedCam.id + "?device_token=" + camToken + "&t=" + camTick }} style={{ width: "100%", height: 240, borderRadius: 12, backgroundColor: "#000" }} />}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#020612" },
  header: { padding: 14, borderBottomWidth: 1, borderBottomColor: "rgba(56,189,248,0.2)" },
  title: { color: "#38bdf8", fontSize: 18, fontWeight: "700", letterSpacing: 2, marginBottom: 10, textAlign: "center" },
  tabs: { flexDirection: "row", gap: 8 },
  tabBtn: { flex: 1, paddingVertical: 8, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.06)", alignItems: "center" },
  tabBtnActive: { backgroundColor: "rgba(56,189,248,0.25)", borderWidth: 1, borderColor: "#38bdf8" },
  tabTxt: { color: "#94a3b8", fontWeight: "600", fontSize: 13 },
  tabTxtActive: { color: "#f0f9ff" },
  urgentBar: { flexDirection: "row", alignItems: "center", backgroundColor: "rgba(245,158,11,0.2)", padding: 10, margin: 10, borderRadius: 10, borderWidth: 1, borderColor: "#fbbf24" },
  urgentTxt: { color: "#fef3c7", fontSize: 12, flex: 1 },
  ackBtn: { backgroundColor: "#f59e0b", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  ackTxt: { color: "#020612", fontWeight: "700", fontSize: 12 },
  body: { flex: 1, padding: 12 },
  reactorWrap: { alignItems: "center", marginVertical: 10 },
  reactorOuter: { width: 110, height: 110, borderRadius: 55, borderWidth: 3, borderColor: "#38bdf8", alignItems: "center", justifyContent: "center", backgroundColor: "rgba(56,189,248,0.08)" },
  reactorThinking: { borderColor: "#fbbf24" },
  reactorInner: { width: 76, height: 76, borderRadius: 38, borderWidth: 2, borderColor: "#7dd3fc", alignItems: "center", justifyContent: "center" },
  reactorLabel: { color: "#e0f2fe", fontSize: 10, fontWeight: "700", letterSpacing: 1 },
  chatBox: { flex: 1, marginVertical: 8 },
  bubble: { padding: 12, borderRadius: 14, marginBottom: 8, maxWidth: "85%" },
  userBubble: { alignSelf: "flex-end", backgroundColor: "rgba(56,189,248,0.25)", borderWidth: 1, borderColor: "rgba(56,189,248,0.5)" },
  jarvisBubble: { alignSelf: "flex-start", backgroundColor: "rgba(255,255,255,0.08)" },
  bubbleTxt: { color: "#f0f9ff", fontSize: 14, lineHeight: 20 },
  inputRow: { flexDirection: "row", gap: 8, paddingTop: 6 },
  input: { flex: 1, backgroundColor: "rgba(255,255,255,0.08)", color: "#f0f9ff", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, borderColor: "rgba(56,189,248,0.3)" },
  sendBtn: { backgroundColor: "#0284c7", borderRadius: 12, paddingHorizontal: 18, justifyContent: "center" },
  sendTxt: { color: "#fff", fontWeight: "700" },
  roomBar: { maxHeight: 42, marginBottom: 10 },
  roomPill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.07)", marginRight: 8 },
  roomPillActive: { backgroundColor: "rgba(56,189,248,0.3)", borderWidth: 1, borderColor: "#38bdf8" },
  roomPillTxt: { color: "#f0f9ff", fontSize: 13, fontWeight: "600" },
  devList: { flex: 1, paddingHorizontal: 12 },
  devCard: { flexDirection: "row", alignItems: "center", backgroundColor: "rgba(255,255,255,0.07)", padding: 14, borderRadius: 14, marginBottom: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  devName: { color: "#f0f9ff", fontSize: 15, fontWeight: "600" },
  devState: { color: "#7dd3fc", fontSize: 12, marginTop: 2 },
  ctrlBtn: { backgroundColor: "rgba(56,189,248,0.22)", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: "#38bdf8", alignItems: "center" },
  ctrlTxt: { color: "#e0f2fe", fontWeight: "600", fontSize: 13 },
  camCard: { backgroundColor: "rgba(255,255,255,0.07)", borderRadius: 14, marginBottom: 12, overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,255,255,0.14)" },
  camImg: { width: "100%", height: 190, backgroundColor: "#000" },
  camName: { color: "#f0f9ff", padding: 12, fontSize: 14, fontWeight: "600" },
  modalBg: { flex: 1, backgroundColor: "rgba(0,0,0,0.75)", justifyContent: "center", padding: 16 },
  modalCard: { backgroundColor: "#0a1628", borderRadius: 18, padding: 16, borderWidth: 1, borderColor: "#38bdf8" },
  modalHdr: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  modalTitle: { color: "#f0f9ff", fontSize: 17, fontWeight: "700" },
  closeTxt: { color: "#94a3b8", fontSize: 20, paddingHorizontal: 6 },
  subRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.08)" }
});
