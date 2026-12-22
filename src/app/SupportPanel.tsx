import { useState } from "react";
import { pickBestLocation, validateTicket, type DirectoryLocation } from "../lib/autopick";

// Auto-pick (load-balanced) + support tickets. Needs backend URL + account
// number; nothing is sent anywhere else. Honest when no real servers exist.
export default function SupportPanel() {
  const [backend, setBackend] = useState(() => localStorage.getItem("wicked-backend") ?? "");
  const [account, setAccount] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [out, setOut] = useState("");
  const base = () => backend.replace(/\/$/, "");
  async function autoPick() {
    if (!base()) return setOut("Enter backend URL first.");
    try {
      const r = await (await fetch(base() + "/directory/best")).json();
      if (r.ok) return setOut(`Best server: ${r.server.city}, ${r.server.country} (${r.status}, score ${r.score})`);
      const d = await (await fetch(base() + "/directory")).json();
      const best = pickBestLocation((d.locations ?? []) as DirectoryLocation[]);
      setOut(best ? `Best server: ${best.city}, ${best.country}` : "No healthy real server yet — sample locations can't be auto-picked.");
    } catch (e) { setOut("Backend unreachable: " + (e as Error).message); }
  }
  async function sendTicket() {
    const err = validateTicket(subject, message);
    if (err) return setOut(err);
    if (!base() || !account) return setOut("Backend URL + account number required.");
    try {
      const r = await (await fetch(base() + "/support/ticket", { method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accountNumber: account, subject, message }) })).json();
      setOut(r.ok ? `Ticket ${r.ticket.id} opened — admin sees it in the panel.` : r.error);
      if (r.ok) { setSubject(""); setMessage(""); }
    } catch (e) { setOut("Backend unreachable: " + (e as Error).message); }
  }
  async function myTickets() {
    if (!base() || !account) return setOut("Backend URL + account number required.");
    try {
      const r = await (await fetch(base() + "/support/tickets", { method: "POST",
        headers: { "content-type": "application/json" }, body: JSON.stringify({ accountNumber: account }) })).json();
      setOut(r.ok ? (r.tickets.length ? r.tickets.map((t: {id:string;status:string;subject:string}) => `${t.id} [${t.status}] ${t.subject}`).join("\n") : "No tickets.") : r.error);
    } catch (e) { setOut("Backend unreachable: " + (e as Error).message); }
  }
  return <section className="panel"><h3>Auto-pick &amp; support</h3>
    <label>Backend URL <input value={backend} placeholder="https://your-backend.example"
      onChange={(e) => { setBackend(e.target.value); localStorage.setItem("wicked-backend", e.target.value); }} /></label>
    <button onClick={autoPick}>Pick best server (load-balanced)</button>
    <label>Account number <input value={account} onChange={(e) => setAccount(e.target.value)} autoComplete="off" /></label>
    <label>Ticket subject <input value={subject} maxLength={120} onChange={(e) => setSubject(e.target.value)} /></label>
    <label>Message <textarea value={message} maxLength={4000} onChange={(e) => setMessage(e.target.value)} /></label>
    <button onClick={sendTicket}>Open support ticket</button>
    <button onClick={myTickets}>My tickets</button>
    {out && <pre>{out}</pre>}
  </section>;
}
