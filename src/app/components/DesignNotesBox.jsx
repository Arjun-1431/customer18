// /app/(customer)/DesignNotesBox.jsx
"use client";

import { useEffect, useMemo, useState } from "react";

/* --- small helpers --- */
const toPreview = (file) =>
  new Promise((res) => {
    if (!file) return res("");
    const r = new FileReader();
    r.onload = () => res(String(r.result || ""));
    r.readAsDataURL(file);
  });

const extractPhoneFromLink = (link = "") => {
  try {
    const u = new URL(link);
    const tail = (u.pathname || "").split("/").filter(Boolean).pop() || "";
    const fromPath = tail.replace(/\D/g, "");
    if (fromPath) return fromPath;
  } catch {}
  const last = String(link || "").split("/").filter(Boolean).pop() || link;
  return String(last).replace(/\D/g, "");
};

export default function DesignNotesBox({
  phone,         // optional: pass explicit phone; else auto-detect from URL
  author = "customer",
  orderName = "",
}) {
  const [noteText, setNoteText] = useState("");
  const [noteFile, setNoteFile] = useState(null);
  const [notePreview, setNotePreview] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [notes, setNotes] = useState([]);
  const [open, setOpen] = useState(false);

  const detectedPhone = useMemo(() => {
    if (phone) return String(phone);
    if (typeof window !== "undefined") return extractPhoneFromLink(window.location.href);
    return "";
  }, [phone]);

  // Load notes on mount / when phone changes
  useEffect(() => {
    if (!detectedPhone) return;
    (async () => {
      try {
        const r = await fetch(`/api/design-notes?phone=${encodeURIComponent(detectedPhone)}`, { cache: "no-store" });
        const j = await r.json();
        if (j?.success) setNotes(j.data || []);
      } catch {}
    })();
  }, [detectedPhone]);

  async function submitNote() {
    try {
      if (!noteText.trim() && !noteFile) {
        alert("Type a note or attach an image.");
        return;
      }
      setSubmitting(true);

      const fd = new FormData();
      fd.append("phone", detectedPhone);
      fd.append("note", noteText.trim());
      fd.append("author", author);
      fd.append("order_name", orderName);
      if (noteFile) fd.append("image", noteFile);

      const res = await fetch("/api/design-notes", { method: "POST", body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) throw new Error(json?.message || "Failed to save note");

      setNotes((arr) => [...arr, json.data]);
      setOpen(true); // pop the viewer after submit
      setNoteText("");
      setNoteFile(null);
      setNotePreview("");
    } catch (e) {
      alert(e?.message || String(e));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="rounded-xl border p-4" style={{ borderColor: "#6F86A3", background: "#fff", color: "#000" }}>
      <div className="mb-1 flex items-center justify-between">
        <div className="font-semibold text-sm">Any note for design team</div>
        <button type="button" onClick={() => setOpen(true)} className="text-xs underline opacity-80">
          View notes
        </button>
      </div>

      <textarea
        rows={3}
        value={noteText}
        onChange={(e) => setNoteText(e.target.value)}
        placeholder="Type instructions… (optional)"
        className="mt-2 w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none"
        style={{ borderColor: "#6F86A3" }}
      />

      <div className="mt-3 flex items-center gap-3">
        <label
          className="cursor-pointer rounded-lg border px-3 py-2 text-sm"
          style={{ borderColor: "#6F86A3", background: "#F8E8E8" }}
        >
          Attach reference image
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0] || null;
              setNoteFile(f);
              setNotePreview(f ? await toPreview(f) : "");
            }}
          />
        </label>

        <button
          type="button"
          onClick={submitNote}
          disabled={submitting || !detectedPhone}
          className="rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-60"
          style={{ color: "#fff", background: "#6F86A3", boxShadow: "0 4px 12px rgba(111,134,163,0.35)" }}
        >
          {submitting ? "Submitting…" : "Submit note"}
        </button>
      </div>

      {notePreview && (
        <div className="mt-3">
          <div className="text-xs opacity-70">preview</div>
          <img
            src={notePreview}
            alt="note-preview"
            className="mt-1 h-28 rounded-md border object-cover shadow-sm"
            style={{ borderColor: "#6F86A3" }}
          />
        </div>
      )}

      {/* Chat-style overlay */}
      {open && (
        <div className="fixed inset-0 z-[1000]">
          <div className="absolute inset-0 bg-black/30" onClick={() => setOpen(false)} />
          <div className="absolute left-1/2 top-1/2 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-white p-4 shadow-2xl">
            <div className="mb-2 flex items-center justify-between">
              <div className="font-semibold">Design Notes</div>
              <button type="button" className="text-xs opacity-70" onClick={() => setOpen(false)}>
                close
              </button>
            </div>
            <div className="max-h-[60vh] overflow-auto space-y-3 pr-1">
              {(notes || []).map((n, i) => (
                <div key={i} className="flex justify-end">
                  <div className="max-w-[80%] rounded-2xl border bg-[#e7f1ff] p-3" style={{ borderColor: "#6F86A3" }}>
                    {n.text ? <div className="text-sm whitespace-pre-wrap">{n.text}</div> : null}
                    {n.img_url ? (
                      <img
                        src={n.img_url}
                        alt="ref"
                        className="mt-2 max-h-64 w-full rounded-md object-contain border"
                        style={{ borderColor: "#6F86A3" }}
                      />
                    ) : null}
                    <div className="mt-1 text-[10px] opacity-60">{new Date(n.ts || Date.now()).toLocaleString()}</div>
                  </div>
                </div>
              ))}
              {!(notes || []).length && <div className="text-center text-sm opacity-70">No notes yet.</div>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
