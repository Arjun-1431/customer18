// app/(customer)/pagefordetail/[customerNumber]/page.jsx
"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import OrderCard from "../../components/OrderCard";
import WelcomeScreen from "../../components/WelcomeScreen";
import { Badge } from "../../components/ui";
import DesignNotesBox from "../../components/DesignNotesBox"; // keep as-is

/* helpers */
const norm = (s) => (s || "").toLowerCase().replace(/\s+/g, " ").trim();
const isEmptyish = (v) => {
  if (v == null) return true;
  const s = String(v).trim().toLowerCase();
  return !s || s === "null" || s === "[]" || s === "undefined";
};
async function safeJson(res) {
  const text = await res.text();
  if (!text) return {};
  try { return JSON.parse(text); } catch { return {}; }
}
const toPreview = (file) =>
  new Promise((res) => {
    if (!file) return res("");
    const r = new FileReader();
    r.onload = () => res(String(r.result || ""));
    r.readAsDataURL(file);
  });

export const ALL_ICONS = ["Google","Instagram","Facebook","WhatsApp","YouTube","Twitter","UPI","Other"];

/* ---- simple theme to match your green/black look ---- */
const THEME = {
  ink: "#000000",
  border: "#6F86A3",
  panel: "#ffffff",
  bubbleBg: "#E6FFEF",       // soft green
  bubbleBorder: "#A7F3D0",   // emerald-300
  subtleText: "rgba(0,0,0,0.7)",
};

export default function PageForDetail() {
  const { customerNumber } = useParams();
  const phone = decodeURIComponent(customerNumber || "");

  const [openOrders, setOpenOrders] = useState([]);
  const [submittedOrders, setSubmittedOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [catalogMap, setCatalogMap] = useState({});
  const [forms, setForms] = useState({});
  const [expanded, setExpanded] = useState({});
  const [unknownByOrder, setUnknownByOrder] = useState({});

  // Inline notes (for submitted-only view)
  const [notes, setNotes] = useState([]);
  const [notesLoading, setNotesLoading] = useState(false);
  const [noteText, setNoteText] = useState("");
  const [noteFile, setNoteFile] = useState(null);
  const [notePreview, setNotePreview] = useState("");
  const [noteSending, setNoteSending] = useState(false);

  const updateForm = (orderName, updater) =>
    setForms((prev) => ({ ...prev, [orderName]: updater(prev[orderName]) }));

  async function loadAll() {
    setLoading(true);
    try {
      // 1) orders by phone
      const res = await fetch("/api/get-order-by-phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
        cache: "no-store",
      });
      const data = res.ok ? await safeJson(res) : {};
      const orders = Array.isArray(data?.openOrders) || Array.isArray(data?.submittedOrders)
        ? [...(data.openOrders || []), ...(data.submittedOrders || [])]
        : Array.isArray(data?.orders) ? data.orders : [];

      const open = (data?.openOrders ?? orders.filter((r) => isEmptyish(r.logo_url))) || [];
      const submitted = (data?.submittedOrders ?? orders.filter((r) => !isEmptyish(r.logo_url))) || [];

      setOpenOrders(open);
      setSubmittedOrders(submitted);

      // 2) product names (from open + submitted to build catalog map)
      const productNames = new Set();
      const collectNames = (arr) => {
        for (const o of arr) {
          const parts = String(o.product_name || "")
            .split(",").map((s) => s.trim()).filter(Boolean);
          for (const p of parts) productNames.add(p);
        }
      };
      collectNames(open);
      collectNames(submitted);

      // 3) catalog details
      const map = {};
      for (const name of productNames) {
        try {
          const resp = await fetch(`/api/product-by-name?name=${encodeURIComponent(name)}`);
          const info = await safeJson(resp);
          if (info?.success && info.product) {
            const p = info.product;
            map[norm(p.name)] = {
              name: p.name,
              category: p.category,
              iconsCount: Number(p.iconsCount || 0),
              logoRequired: !!p.logoRequired,
            };
          }
        } catch {}
      }
      setCatalogMap(map);

      // 4) init forms for open + submitted (existing logic kept; submitted start collapsed)
      const init = {};
      const expandInit = {};
      const unknownMap = {};

      const seedForms = (arr, expandFirst = false) => {
        arr.forEach((o, idx) => {
          const products = String(o.product_name || "")
            .split(",").map((s) => s.trim()).filter(Boolean);

          const iconsInit = products.map((p) => {
            const n = map[norm(p)]?.iconsCount ?? 0;
            return n > 0 ? Array(n).fill("") : [];
          });

          products.forEach((p) => {
            if (!map[norm(p)]) (unknownMap[o.order_name] ||= []).push(p);
          });

          init[o.order_name] = {
            biz: o.business_name || "",
            products,
            quantity: o.quantity || 1,
            iconsSelected: iconsInit,
            customerNames: products.map(() => ""),
            done: false,
          };

          if (expandFirst) expandInit[o.order_name] = idx === 0; // only first OPEN expanded
        });
      };

      seedForms(open, true);
      seedForms(submitted, false);

      setForms(init);
      setExpanded(expandInit);
      setUnknownByOrder(unknownMap);
    } catch (e) {
      setOpenOrders([]); setSubmittedOrders([]);
      setForms({}); setExpanded({}); setUnknownByOrder({});
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadAll(); /* initial */ }, [phone]);

  const noOpenButSubmitted = useMemo(
    () => openOrders.length === 0 && submittedOrders.length > 0,
    [openOrders.length, submittedOrders.length]
  );

  // Load notes inline only when details are submitted (banner state)
  useEffect(() => {
    if (!noOpenButSubmitted) return;
    let stop = false;
    (async () => {
      try {
        setNotesLoading(true);
        const r = await fetch(`/api/design-notes?phone=${encodeURIComponent(phone)}`, { cache: "no-store" });
        const j = await r.json();
        if (!stop && j?.success) setNotes(j.data || []);
      } catch {
        if (!stop) setNotes([]);
      } finally {
        if (!stop) setNotesLoading(false);
      }
    })();
    return () => { stop = true; };
  }, [noOpenButSubmitted, phone]);

  const handleAfterSubmit = () => {
    // reload everything so the just-submitted order moves to submittedOrders
    loadAll();
  };

  async function submitInlineNote() {
    try {
      if (!noteText.trim() && !noteFile) {
        alert("Type a note or attach a JPG image.");
        return;
      }
      if (noteFile && noteFile.type !== "image/jpeg") {
        alert("Only JPG images are allowed.");
        return;
      }
      setNoteSending(true);

      const fd = new FormData();
      fd.append("phone", phone);
      fd.append("note", noteText.trim());
      fd.append("author", "customer");
      if (submittedOrders?.[0]?.order_name) fd.append("order_name", submittedOrders[0].order_name);
      if (noteFile) fd.append("image", noteFile);

      const res = await fetch("/api/design-notes", { method: "POST", body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) throw new Error(json?.message || "Failed to save note");

      setNotes((p) => [...p, json.data]);
      setNoteText("");
      setNoteFile(null);
      setNotePreview("");
    } catch (e) {
      alert(e?.message || String(e));
    } finally {
      setNoteSending(false);
    }
  }

  if (loading) {
    return (
      <>
        <WelcomeScreen customerNumber={customerNumber} />
        <div className="p-6 text-gray-600 text-center">Loading orders…</div>
      </>
    );
  }

  return (
    <>
      <WelcomeScreen customerNumber={customerNumber} />

      <div className="mx-auto max-w-5xl py-8">
        <div className="flex justify-between items-center mb-6">
          <h1 className="text-2xl font-bold">Your Orders</h1>
          <Badge>{openOrders.length} open orders</Badge>
        </div>

        {/* === Submitted-only banner + inline notes feed + sender === */}
        {noOpenButSubmitted && (
          <>
            <div className="mb-4 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-emerald-900">
              <div className="font-semibold">You are submitted your detail.</div>
              <div className="text-sm opacity-80">
                If you want to update anything, please contact support.
              </div>
            </div>

            {/* Inline notes feed (existing notes + images) */}
            <div
              className="mb-6 rounded-xl border p-4"
              style={{ borderColor: THEME.border, background: THEME.panel, color: THEME.ink }}
            >
              <div className="mb-2 font-semibold" style={{ color: THEME.ink }}>
                Your design notes
              </div>

              <div className="max-h-[45vh] overflow-auto space-y-3 pr-1">
                {notesLoading ? (
                  <div className="text-sm" style={{ color: THEME.subtleText }}>Loading notes…</div>
                ) : (notes || []).length ? (
                  notes.map((n, i) => (
                    <div key={i} className="flex justify-end">
                      <div
                        className="max-w-[80%] rounded-2xl border p-3"
                        style={{ background: THEME.bubbleBg, borderColor: THEME.bubbleBorder, color: THEME.ink }}
                      >
                        {n.text ? <div className="text-sm whitespace-pre-wrap">{n.text}</div> : null}
                        {n.img_url ? (
                          <img
                            src={n.img_url}
                            alt="ref"
                            className="mt-2 max-h-64 w-full rounded-md object-contain border"
                            style={{ borderColor: THEME.bubbleBorder }}
                          />
                        ) : null}
                        <div className="mt-1 text-[10px]" style={{ color: THEME.subtleText }}>
                          {new Date(n.ts || Date.now()).toLocaleString()}
                        </div>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-sm" style={{ color: THEME.subtleText }}>No notes yet.</div>
                )}
              </div>

              {/* Send note (JPG only) */}
              <div className="mt-4">
                <label className="block text-sm font-semibold" style={{ color: THEME.ink }}>
                  Add a note
                </label>
                <textarea
                  rows={3}
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="Type instructions… (optional)"
                  className="mt-2 w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none"
                  style={{ borderColor: THEME.border, color: THEME.ink }}
                />
                <div className="mt-3 flex items-center gap-3">
                  <label
                    className="cursor-pointer rounded-lg border px-3 py-2 text-sm"
                    style={{ borderColor: THEME.border, background: THEME.bubbleBg, color: THEME.ink }}
                  >
                    Attach JPG image
                    <input
                      type="file"
                      accept=".jpg,.jpeg,image/jpeg"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0] || null;
                        if (f && f.type !== "image/jpeg") {
                          alert("Only JPG images are allowed.");
                          e.target.value = "";
                          return;
                        }
                        setNoteFile(f);
                        setNotePreview(f ? await toPreview(f) : "");
                      }}
                    />
                  </label>

                  <button
                    type="button"
                    onClick={submitInlineNote}
                    disabled={noteSending}
                    className="rounded-lg px-4 py-2 text-sm font-semibold text-white"
                    style={{ background: THEME.border, boxShadow: "0 4px 12px rgba(111,134,163,0.35)" }}
                  >
                    {noteSending ? "Submitting…" : "Submit note"}
                  </button>
                </div>

                {notePreview && (
                  <div className="mt-3">
                    <div className="text-xs" style={{ color: THEME.subtleText }}>preview</div>
                    <img
                      src={notePreview}
                      alt="note-preview"
                      className="mt-1 h-28 rounded-md border object-cover shadow-sm"
                      style={{ borderColor: THEME.border }}
                    />
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {/* If NOT in submitted-only state, keep your existing notes box position */}
        {!noOpenButSubmitted && (
          <div className="mb-8">
            <DesignNotesBox phone={phone} orderName={submittedOrders?.[0]?.order_name || ""} />
          </div>
        )}

        {/* === Open Orders (existing behavior) === */}
        {openOrders.map((o) => {
          const isExpanded = !!expanded[o.order_name];
          const toggleExpanded = () =>
            setExpanded((prev) => ({ ...prev, [o.order_name]: !prev[o.order_name] }));

          return (
            <OrderCard
              key={o.order_name}
              order={o}
              form={forms[o.order_name]}
              unknownProducts={unknownByOrder[o.order_name] || []}
              expanded={isExpanded}
              toggleExpanded={toggleExpanded}
              onBizChange={(v) => updateForm(o.order_name, (f) => ({ ...f, biz: v }))}
              onAfterSubmit={handleAfterSubmit}
            />
          );
        })}
      </div>
    </>
  );
}
