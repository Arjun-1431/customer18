// app/(customer)/OrderCard.jsx
"use client";

import { useEffect, useMemo, useState } from "react";

/* ============== externals you already have ============== */
export const ALL_ICONS = [
  "Google","Instagram","Facebook","WhatsApp","YouTube","Twitter","UPI","Other",
];

/* ================= tiny helpers ================= */
const _norm = (s) => (s || "").toLowerCase().replace(/\s+/g, " ").trim();
const toDataUrl = (file) =>
  new Promise((resolve) => {
    if (!file) return resolve("");
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ""));
    r.readAsDataURL(file);
  });

/* robust URL/type helpers */
const isDataUrl = (s) => typeof s === "string" && s.startsWith("data:");
const isHttpUrl = (s) => typeof s === "string" && /^https?:\/\//i.test(s);
const isBlobUrl = (s) => typeof s === "string" && /^blob:/i.test(s);
const looksJpgUrl = (s) => typeof s === "string" && /\.(jpe?g)(?:[?#]|$)/i.test(s);
const isJpgDataUrl = (s) => typeof s === "string" && /^data:image\/jpe?g;/.test(s || "");
const isJpgFile = (f) => !!f && /^image\/jpe?g$/i.test(f.type || "");

/* parse JSON safely */
const J = (v, d = null) => {
  try {
    if (v == null) return d;
    if (typeof v === "string") return JSON.parse(v);
    return v;
  } catch {
    return d;
  }
};

/* ===== parse product_img to get qty/url ===== */
const asObj = (v) => {
  if (v == null) return null;
  if (typeof v === "string") {
    try { return JSON.parse(v); } catch {}
  }
  return v;
};
const buildProductImgMap = (product_img) => {
  const raw = asObj(product_img);
  if (!raw || Array.isArray(raw) || typeof raw !== "object") return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    const vv = asObj(v);
    let qty = 0, url = "";
    if (typeof vv === "number") qty = vv;
    else if (typeof vv === "string") {
      const m = vv.match(/\b(\d+)\b/);
      if (m) qty = Number(m[1]) || 0;
      if (/^https?:\/\//i.test(vv) || vv.startsWith("data:image/")) url = vv;
    } else if (vv && typeof vv === "object") {
      qty = Number(vv.qty ?? vv.quantity ?? vv.count ?? 0) || 0;
      url = vv.url || vv.image_url || vv.image || vv.src || "";
    }
    out[k] = { qty, url };
  }
  return out;
};

/* ===== icon config from order.icon ===== */
const parseIconMap = (iconJson) => {
  const raw = J(iconJson, {});
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
};
const matchIconKey = (iconMap, name, biz) => {
  if (!iconMap || !name) return null;
  const keys = Object.keys(iconMap);
  const byNorm = new Map(keys.map((k) => [_norm(k), k]));
  const exact = byNorm.get(_norm(name));
  if (exact) return { key: exact, value: iconMap[exact] };
  const withBiz = `${name} - ${biz || ""}`.trim();
  const joint = byNorm.get(_norm(withBiz));
  if (joint) return { key: joint, value: iconMap[joint] };
  const nn = _norm(name);
  const bb = _norm(biz || "");
  for (const k of keys) {
    const kk = _norm(k);
    if (kk.includes(nn) && (!bb || kk.includes(bb))) return { key: k, value: iconMap[k] };
  }
  return null;
};

/* ============ small UI atoms ============ */
const Note = ({ children }) => (
  <p className="text-sm opacity-80" style={{ color: "var(--ink)" }}>
    {children}
  </p>
);
const Pill = ({ children }) => (
  <span
    className="inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium"
    style={{ color: "var(--ink)", background: "var(--c4)", borderColor: "var(--c2)" }}
  >
    {children}
  </span>
);

/* icons + Other field */
function IconSlot({ value, onChange, custom, onCustomChange, disabled, label }) {
  const showCustom = value === "Other" || (!!value && !ALL_ICONS.includes(value));
  return (
    <div className="flex flex-col gap-2">
      <label className="text-xs font-medium" style={{ color: "var(--ink)" }}>
        {label}
      </label>
      <select
        value={
          value && ALL_ICONS.includes(value)
            ? value
            : value === "" || showCustom
            ? value === "" ? "" : "Other"
            : value
        }
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className="w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none transition hover:shadow-sm disabled:bg-slate-100"
        style={{ color: "var(--ink)", borderColor: "var(--c2)" }}
      >
        <option value="">Select icon</option>
        {ALL_ICONS.map((ic) => (
          <option key={ic} value={ic}>
            {ic}
          </option>
        ))}
      </select>

      {showCustom && (
        <input
          type="text"
          value={custom || ""}
          onChange={(e) => onCustomChange(e.target.value)}
          placeholder="Enter custom icon name"
          disabled={disabled}
          className="w-full rounded-lg border px-3 py-2 text-sm outline-none transition placeholder:opacity-70"
          style={{ color: "var(--ink)", background: "var(--c4)", borderColor: "var(--c2)" }}
        />
      )}
    </div>
  );
}

/* JPG-only picker with preview */
function FilePicker({ label, onPick, preview, disabled, dashed = true }) {
  return (
    <div className="mt-2">
      <label className="mb-1 block text-sm font-medium" style={{ color: "var(--ink)" }}>
        {label} (JPG only)
      </label>
      <label
        className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-3 text-sm transition"
        style={{
          color: "var(--ink)",
          background: "var(--c4)",
          borderColor: "var(--c2)",
          borderStyle: dashed ? "dashed" : "solid",
        }}
      >
        <span>Choose JPG</span>
        <input
          type="file"
          accept=".jpg,.jpeg,image/jpeg"
          onChange={onPick}
          disabled={disabled}
          className="hidden"
        />
        <span style={{ opacity: 0.6 }}>Browse</span>
      </label>
      {preview ? (
        <div className="mt-2">
          <div className="text-xs opacity-70" style={{ color: "var(--ink)" }}>
            preview
          </div>
          <img
            src={preview}
            alt="preview"
            className="mt-1 h-24 w-24 rounded-md border object-cover shadow-sm"
            style={{ borderColor: "var(--c2)" }}
          />
        </div>
      ) : null}
    </div>
  );
}

/* ====================== editor states ====================== */
const mkItem = (slots) => ({
  businessName: "",
  qty: 1,
  icons: Array(slots).fill(""),
  custom: Array(slots).fill(""),
  logoFile: null,
  logoPreview: "",
  upiFile: null,
  upiPreview: "",
});
const createSingleState = (slots) => ({
  icons: Array(slots).fill(""),
  custom: Array(slots).fill(""),
  logoFile: null,
  logoPreview: "",
  upiFile: null,
  upiPreview: "",
});
const createEditor = (slots) => ({ mode: "same", same: createSingleState(slots), items: [mkItem(slots)] });

/* ===== validations ===== */
const isFilled = (v) => String(v || "").trim().length > 0;
const iconsFilled = (icons = [], slots = 0) =>
  Array.from({ length: slots }).every((_, i) => isFilled(icons[i]));
const hasImg = (file, preview) =>
  !!file ||
  (typeof preview === "string" &&
    (isDataUrl(preview) || isHttpUrl(preview) || isBlobUrl(preview)));

function validateJpgImage(label, file, preview) {
  const ok =
    (file && isJpgFile(file)) ||
    (isDataUrl(preview) && isJpgDataUrl(preview)) ||
    (isHttpUrl(preview) && looksJpgUrl(preview)) ||
    isBlobUrl(preview);
  if (!ok) throw new Error(`${label}: must be JPG (.jpg or .jpeg).`);
}
function validateBlock(
  { icons, slots, logoFile, logoPreview, upiFile, upiPreview },
  label,
  { logoRequired = true, isCard = false } = {}
) {
  if (!isCard && slots > 0 && !iconsFilled(icons, slots))
    throw new Error(`${label}: Please select all ${slots} icons.`);

  if (logoRequired) {
    if (!hasImg(logoFile, logoPreview))
      throw new Error(`${label}: Logo image is required.`);
    validateJpgImage(`${label} Logo`, logoFile, logoPreview);
  } else if (hasImg(logoFile, logoPreview)) {
    validateJpgImage(`${label} Logo`, logoFile, logoPreview);
  }

  if (!isCard && (icons || []).includes("UPI")) {
    if (!hasImg(upiFile, upiPreview))
      throw new Error(`${label}: UPI selected — please upload UPI QR image (JPG).`);
    validateJpgImage(`${label} UPI QR`, upiFile, upiPreview);
  }
}

/* materialize & safety */
const materializeIcons = (values = [], customs = []) =>
  values.map((v, idx) =>
    v === "Other"
      ? (customs?.[idx] || "").trim() || "Other"
      : !ALL_ICONS.includes(v)
      ? (v || "").trim()
      : v
  );
const dropUPIIfNoImage = (icons, upiPreview) =>
  !upiPreview ? icons.filter((ic) => ic !== "UPI") : icons;

/* skip gifts */
const hasGiftProduct = (name, category) => {
  if (category === "Gift") return true;
  return String(name || "").toLowerCase().includes("gift");
};
const isUnknownProduct = (name, meta) => !meta;

/* ---------- per-item key helper (to mirror ops page) ---------- */
const perItemKey = (baseName, isCard, idxOneBased) =>
  `${baseName} - ${isCard ? "card" : "item"} ${idxOneBased}#`;

/* ========== Mode switch & Items editor (Cards supported) ========== */
function ModeGrid({ current, onPick, quantity }) {
  const opts = [
    { key: "same", title: "Same for all", desc: `Apply one logo & details to all ${Math.max(1, quantity)}` },
    { key: "items", title: "Different per item", desc: "Split quantity and set details per piece" },
  ];
  return (
    <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
      {opts.map((opt) => (
        <button
          key={opt.key}
          type="button"
          onClick={() => onPick(opt.key)}
          className="rounded-xl border p-3 text-left transition"
          style={{
            color: "var(--ink)",
            borderColor: "var(--c2)",
            background: current === opt.key ? "#f7fbff" : "#f9fafb",
            boxShadow: current === opt.key ? "0 0 0 2px rgba(59,130,246,0.15) inset" : "none",
          }}
        >
          <div className="font-semibold text-sm">{opt.title}</div>
          <div className="text-xs opacity-70">{opt.desc}</div>
        </button>
      ))}
    </div>
  );
}

function ItemsEditor({
  quantity,
  slots,
  items,
  onChangeItem,
  onAddItem,
  onRemoveItem,
  disabled,
  isCard = false,
}) {
  const totalUsed = (items || []).reduce((a, b) => a + Math.max(1, Number(b?.qty || 1)), 0);
  const remaining = Math.max(0, Number(quantity || 0) - totalUsed);
  const maxForIndex = (idx) => {
    const others = (items || []).reduce(
      (a, b, i) => a + (i === idx ? 0 : Math.max(1, Number(b?.qty || 1))),
      0
    );
    return Math.max(1, Number(quantity || 0) - others);
  };
  return (
    <div className="space-y-6">
      <div
        className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm"
        style={{ borderColor: "var(--c2)", background: "#f8fafc" }}
      >
        <div>
          Remaining quantity: <b>{remaining}</b> / {quantity}
        </div>
        <button
          type="button"
          onClick={onAddItem}
          disabled={disabled || remaining <= 0}
          className="rounded-md border px-3 py-1.5 text-xs font-medium"
          style={{
            borderColor: "var(--c2)",
            background: remaining > 0 ? "#eef6ff" : "#f1f5f9",
            color: "#0f172a",
          }}
        >
          + Add Item
        </button>
      </div>

      {(items || []).map((s, idx) => {
        const _hasUPI = (s.icons || []).includes("UPI");
        const maxSel = maxForIndex(idx);
        const currentQty = Math.max(1, Number(s.qty || 1));
        const options = Array.from({ length: maxSel }, (_, i) => i + 1);
        return (
          <div
            key={idx}
            className="rounded-xl border p-4"
            style={{ borderColor: "var(--c2)", background: "#ffffff" }}
          >
            <div className="mb-2 flex items-center justify-between">
              <div className="text-sm font-semibold">Item {idx + 1}</div>
              <button
                type="button"
                onClick={() => onRemoveItem(idx)}
                className="rounded-md border px-2.5 py-1 text-xs"
                style={{ borderColor: "#fecaca", background: "#fef2f2", color: "#991b1b" }}
                disabled={disabled || items.length <= 1}
                title="Remove this item"
              >
                Remove
              </button>
            </div>

            <div className="mb-3 grid gap-2 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: "var(--ink)" }}>
                  {isCard ? "Business Name (for this item) *" : "Business Name (for this item)"}
                </label>
                <input
                  type="text"
                  value={s.businessName || ""}
                  onChange={(e) => onChangeItem(idx, { businessName: e.target.value })}
                  placeholder="e.g., Branch A"
                  disabled={disabled}
                  className="w-full rounded-md border px-2 py-1.5 text-sm"
                  style={{ borderColor: "var(--c2)", background: "white", color: "var(--ink)" }}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: "var(--ink)" }}>
                  Quantity for this item
                </label>
                <select
                  className="w-full rounded-md border px-2 py-1.5 text-sm"
                  style={{ borderColor: "var(--c2)" }}
                  value={currentQty}
                  onChange={(e) =>
                    onChangeItem(idx, { qty: Math.max(1, Number(e.target.value) || 1) })
                  }
                  disabled={disabled}
                >
                  {options.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
                <div className="mt-1 text-[11px] text-gray-500">
                  Max selectable for this item right now: {maxSel}
                </div>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FilePicker
                label="Logo (JPG)"
                dashed
                disabled={disabled}
                preview={s.logoPreview}
                onPick={async (e) => {
                  const f = e.target.files?.[0] || null;
                  if (f && !isJpgFile(f)) {
                    alert("Please choose a JPG (.jpg or .jpeg) file.");
                    return;
                  }
                  const d = f ? await toDataUrl(f) : "";
                  if (d && !isJpgDataUrl(d)) {
                    alert("Logo must be a JPG image.");
                    return;
                  }
                  onChangeItem(idx, { logoFile: f, logoPreview: d });
                }}
              />
              {!isCard && _hasUPI && (
                <FilePicker
                  label="UPI QR (JPG)"
                  dashed
                  disabled={disabled}
                  preview={s.upiPreview}
                  onPick={async (e) => {
                    const f = e.target.files?.[0] || null;
                    if (f && !isJpgFile(f)) {
                      alert("Please choose a JPG (.jpg or .jpeg) file.");
                      return;
                    }
                    const d = f ? await toDataUrl(f) : "";
                    if (d && !isJpgDataUrl(d)) {
                      alert("UPI QR must be JPG.");
                      return;
                    }
                    onChangeItem(idx, { upiFile: f, upiPreview: d });
                  }}
                />
              )}
            </div>

            {!isCard && slots > 0 && (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {Array.from({ length: slots }).map((_, ii) => (
                  <IconSlot
                    key={ii}
                    label={`Icon slot ${ii + 1}`}
                    value={s.icons[ii] || ""}
                    custom={s.custom[ii] || ""}
                    disabled={disabled}
                    onChange={(val) => {
                      const n = s.icons.slice();
                      n[ii] = val;
                      onChangeItem(idx, { icons: n });
                    }}
                    onCustomChange={(txt) => {
                      const n = s.custom.slice();
                      n[ii] = txt;
                      onChangeItem(idx, { custom: n });
                    }}
                  />
                ))}
              </div>
            )}

            {isCard && (
              <div className="mt-2 text-[11px] text-slate-600">
                Icons will be saved as this business name for each card piece.
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ======================= SingleEditor ======================= */
function SingleEditor({ slots, state, onChange, disabled, showCardHelper = false }) {
  const _hasUPI = (state.icons || []).includes("UPI");
  return (
    <div className="rounded-xl border p-4" style={{ borderColor: "var(--c2)", background: "var(--c4)" }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <FilePicker
            label="Logo (JPG)"
            dashed
            disabled={disabled}
            preview={state.logoPreview}
            onPick={async (e) => {
              const file = e.target.files?.[0] || null;
              if (file && !isJpgFile(file)) {
                alert("Please choose a JPG (.jpg or .jpeg) file.");
                return;
              }
              const preview = file ? await toDataUrl(file) : "";
              if (preview && !isJpgDataUrl(preview)) {
                alert("Logo must be a JPG image.");
                return;
              }
              onChange?.({ logoFile: file, logoPreview: preview });
            }}
          />
        </div>
        <div>
          {_hasUPI && (
            <FilePicker
              label="UPI QR (JPG only)"
              dashed
              disabled={disabled}
              preview={state.upiPreview}
              onPick={async (e) => {
                const file = e.target.files?.[0] || null;
                if (file && !isJpgFile(file)) {
                  alert("Please choose a JPG (.jpg or .jpeg) file for UPI.");
                  return;
                }
                const preview = file ? await toDataUrl(file) : "";
                if (preview && !isJpgDataUrl(preview)) {
                  alert("UPI QR must be a JPG image.");
                  return;
                }
                onChange?.({ upiFile: file, upiPreview: preview });
              }}
            />
          )}
          {showCardHelper && (
            <div className="text-xs mt-2 opacity-80" style={{ color: "var(--ink)" }}>
              Icons will be set to your Card Business Name below. Upload JPG logo (required).
            </div>
          )}
        </div>
      </div>

      {slots > 0 && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {Array.from({ length: slots }).map((_, ii) => (
            <IconSlot
              key={ii}
              label={`Icon slot ${ii + 1}`}
              value={state.icons[ii] || ""}
              custom={state.custom[ii] || ""}
              disabled={disabled}
              onChange={(val) => {
                const next = state.icons.slice();
                next[ii] = val;
                onChange?.({ icons: next });
              }}
              onCustomChange={(txt) => {
                const next = state.custom.slice();
                next[ii] = txt;
                onChange?.({ custom: next });
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/* ======================= MAIN ======================= */
export default function OrderCard({
  order,
  form,
  onBizChange,
  onAfterSubmit,
  alsoCompleteAndAssign = false,
}) {
  if (!form) return null;

  const globalQty = Number(order.quantity || form.quantity || 1);
  const products = form.products || [];

  // Default business name (only if empty)
  useEffect(() => {
    if (!form?.biz) {
      const fallback =
        (order?.business_name || order?.shipping_name || order?.customer_name || "").trim();
      if (fallback) onBizChange(fallback);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* qty via order.icon / product_img fallbacks */
  const productImgMap = useMemo(
    () => buildProductImgMap(order?.product_img),
    [order?.product_img]
  );
  const hasAnyImgQty = useMemo(
    () => Object.values(productImgMap).some((v) => (v?.qty || 0) > 0),
    [productImgMap]
  );
  const qtyFromImg = (name) => {
    if (!name) return 0;
    if (productImgMap[name]?.qty) return productImgMap[name].qty;
    const ci = Object.keys(productImgMap).find((k) => _norm(k) === _norm(name));
    if (ci && productImgMap[ci]?.qty) return productImgMap[ci].qty;
    const nn = _norm(name);
    const fuzzy = Object.entries(productImgMap).find(([k, v]) => {
      const kk = _norm(k);
      return kk.length >= 5 && (nn.includes(kk) || kk.includes(nn)) && (v?.qty || 0) > 0;
    });
    return fuzzy ? fuzzy[1].qty : 0;
  };

  const iconMap = useMemo(() => parseIconMap(order?.icon), [order?.icon]);

  /* === Qty distribution parity with Edit-All page === */
  const qtyFromNameSuffix = (name) => {
    const m = String(name || "").match(/-\s*(\d+)\s*$/);
    return m ? Math.max(1, Number(m[1]) || 1) : 0;
  };
  function buildBranchQtyMapLocal() {
    const out = new Map();
    const kv = J(order?.icon);
    if (!kv || typeof kv !== "object" || Array.isArray(kv)) return out;

    const groups = {};
    const keys = Object.keys(kv).filter((k) => _norm(k) !== "default");
    for (const k of keys) {
      const base = String(k).split(" - ")[0].trim();
      if (!groups[base]) groups[base] = [];
      groups[base].push(k);
    }
    const baseQtyLookup = (baseName) => {
      const q = qtyFromImg(baseName);
      if (q > 0) return q;
      if (_norm(baseName) === _norm(order?.product_name || ""))
        return Number(order?.quantity || 0) || 0;
      return 0;
    };

    for (const base of Object.keys(groups)) {
      const arr = groups[base];

      const explicit = new Map();
      for (const k of arr) {
        const v = kv?.[k];
        const q = Number(v?.qty ?? v?.quantity);
        if (q > 0) explicit.set(k, q);
      }
      if (explicit.size > 0) {
        for (const k of arr) {
          if (explicit.has(k)) out.set(k, explicit.get(k));
          else out.set(k, qtyFromNameSuffix(k) || 1);
        }
        continue;
      }

      const total = baseQtyLookup(base);
      if (total <= 0) {
        arr.forEach((k) => out.set(k, 1));
        continue;
      }

      const exacts = new Map();
      for (const k of arr) {
        const suf = qtyFromNameSuffix(k);
        if (suf > 0) exacts.set(k, suf);
      }
      const exactSum = Array.from(exacts.values()).reduce((a, b) => a + b, 0);
      const remainingKeys = arr.filter((k) => !exacts.has(k));

      if (exacts.size === 0) {
        const baseEach = Math.floor(total / arr.length);
        let rem = total - baseEach * arr.length;
        arr.forEach((k, i) => out.set(k, baseEach + (i < rem ? 1 : 0)));
      } else {
        let remTotal = Math.max(0, total - exactSum);
        if (remainingKeys.length === 0) {
          for (const [k, v] of exacts) out.set(k, v);
        } else {
          const baseEach = Math.floor(remTotal / remainingKeys.length);
          let rem = remTotal - baseEach * remainingKeys.length;
          remainingKeys.forEach((k, i) => {
            const give = baseEach + (i < rem ? 1 : 0);
            out.set(k, Math.max(1, give || 1));
          });
          for (const [k, v] of exacts) out.set(k, v);
        }
      }
    }
    return out;
  }
  function distributedQtyFor(name, fallback = 1) {
    const kv = J(order?.icon);
    if (kv && typeof kv === "object" && !Array.isArray(kv) && Object.prototype.hasOwnProperty.call(kv, name)) {
      const map = buildBranchQtyMapLocal();
      const q = Number(map.get(name) || 0);
      if (q > 0) return q;
    }
    const qImg = qtyFromImg(name);
    return qImg > 0 ? qImg : Math.max(1, Number(fallback) || 1);
  }
  const qtyForProduct = (name) => distributedQtyFor(name, hasAnyImgQty ? 1 : globalQty);
  const qtyForChild = (_childName, parentQty) => parentQty; // keep parent-based

  /* filter out gifts */
  const filteredProducts = products.filter((p) => !hasGiftProduct(p, order.category));

  /* fetch meta (children, iconsCount, logoRequired) */
  const [prodMeta, setProdMeta] = useState(() => Array(filteredProducts.length).fill(null));
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const results = await Promise.all(
        filteredProducts.map(async (name) => {
          try {
            const r = await fetch(`/api/product-by-name?name=${encodeURIComponent(name)}`, {
              cache: "no-store",
            });
            const j = await r.json();
            return j?.success ? j.product : null;
          } catch {
            return null;
          }
        })
      );
      if (!cancelled) setProdMeta(results);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(filteredProducts)]);

  /* per-product editors (same/items) */
  const [prodEditors, setProdEditors] = useState(() =>
    filteredProducts.map((_, pi) => {
      const slots = 4; // temp until meta arrives; will sync below
      return createEditor(slots);
    })
  );
  const setEditorPatch = (pi, patch) =>
    setProdEditors((prev) => prev.map((e, i) => (i === pi ? { ...e, ...patch } : e)));

  // keep editors in sync with slots
  useEffect(() => {
    setProdEditors((prev) =>
      filteredProducts.map((_, pi) => {
        const old = prev[pi];
        const isCard = (meta) => (meta?.category || "").toLowerCase() === "card";
        const slots =
          (isCard(prodMeta?.[pi]) ? 0 : Number(prodMeta?.[pi]?.iconsCount ?? 4)) || 0;
        if (!old) return createEditor(slots);

        const padArr = (arr = [], len) =>
          arr.slice(0, len).concat(Array(Math.max(0, len - (arr.length || 0))).fill(""));
        const same = {
          ...old.same,
          icons: padArr(old.same?.icons, slots),
          custom: padArr(old.same?.custom, slots),
        };
        const items = (old.items || []).map((it) => ({
          ...it,
          icons: padArr(it.icons, slots),
          custom: padArr(it.custom, slots),
        }));
        return { ...old, same, items: items.length ? items : [mkItem(slots)] };
      })
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(prodMeta), JSON.stringify(filteredProducts)]);

  /* per-child editors for bundles */
  const [childEditors, setChildEditors] = useState({});
  useEffect(() => {
    setChildEditors((prev) => {
      const next = { ...prev };
      prodMeta.forEach((meta, pi) => {
        if (!meta || !Array.isArray(meta.children) || !meta.children.length) return;
        const arr = prev[pi] || [];
        next[pi] = meta.children.map((ch, ci) => {
          const slots = (String(ch?.category || "").toLowerCase() === "card" ? 0 : Number(ch.iconsCount || 0)) || 0;
          const old = arr[ci];
          if (!old) return createEditor(slots);
          const padArr = (arr = [], len) =>
            arr.slice(0, len).concat(Array(Math.max(0, len - (arr.length || 0))).fill(""));
          const same = { ...old.same, icons: padArr(old.same?.icons, slots), custom: padArr(old.same?.custom, slots) };
          const items = (old.items || []).map((it) => ({
            ...it,
            icons: padArr(it.icons, slots),
            custom: padArr(it.custom, slots),
          }));
          return { ...old, same, items: items.length ? items : [mkItem(slots)] };
        });
      });
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(prodMeta)]);

  /* Load existing buttons -> populate SAME block */
  const applyConfigToSingle = (state, config, slots, isCardLike) => {
    const icons = Array(slots).fill("");
    if (!isCardLike && Array.isArray(config?.icons)) {
      for (let i = 0; i < Math.min(slots, config.icons.length); i++)
        icons[i] = String(config.icons[i] || "");
    }
    const logo = config?.logo_url || config?.logo || config?.image || "";
    const upi = config?.upi_url || config?.confirm_img || "";
    return {
      ...state,
      icons,
      custom: Array(slots).fill(""),
      logoFile: null,
      logoPreview: logo || state.logoPreview,
      upiFile: null,
      upiPreview: upi || state.upiPreview,
    };
  };
  const isCardMeta = (meta) => (meta?.category || "").toLowerCase() === "card";
  const loadExistingForProduct = (pi) => {
    const prodName = filteredProducts[pi];
    const meta = prodMeta[pi];
    const card = isCardMeta(meta);
    const slots = card ? 0 : Number(meta?.iconsCount ?? 4) || 0;
    const hit = matchIconKey(iconMap, prodName, form.biz);
    if (!hit) return;
    setProdEditors((prev) =>
      prev.map((ed, i) => (i === pi ? { ...ed, same: applyConfigToSingle(ed.same, hit.value, slots, card) } : ed))
    );
  };

  /* saving */
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");

  // ----- submit
  async function handleSave() {
    try {
      setSaving(true);
      setToast("");

      const businessName = (form.biz || "").trim();
      const orderId = order.order_name;

      let anyRemaining = false;

      for (let pi = 0; pi < filteredProducts.length; pi++) {
        const prodName = filteredProducts[pi];
        const meta = prodMeta[pi];
        if (hasGiftProduct(prodName, order.category) || isUnknownProduct(prodName, meta)) continue;

        const qty = qtyForProduct(prodName);
        const card = isCardMeta(meta);
        const slots = card ? 0 : Number(meta?.iconsCount ?? 4) || 0;
        const logoRequired = card ? true : meta?.logoRequired !== false;

        const E = prodEditors[pi] || createEditor(slots);

        // >>> Cards now support items-mode
        if (E.mode === "items" && qty > 1) {
          const used = (E.items || []).reduce((a, b) => a + Math.max(1, Number(b?.qty || 1)), 0);
          if (used < qty) anyRemaining = true;

          (E.items || []).forEach((it, idx) => {
            if (card && !isFilled(it?.businessName))
              throw new Error(`${prodName} — Item #${idx + 1}: Business Name is required.`);
            validateBlock(
              { ...it, slots },
              `${prodName} — Item #${idx + 1}`,
              { logoRequired, isCard: card }
            );
          });
        } else {
          if (card && !businessName) throw new Error(`${prodName}: Please enter Business Name.`);
          validateBlock({ ...E.same, slots }, prodName, { logoRequired, isCard: card });
        }

        // children
        if (Array.isArray(meta?.children) && meta.children.length > 0) {
          const CE = childEditors[pi] || [];
          for (let ci = 0; ci < meta.children.length; ci++) {
            const child = meta.children[ci];
            if (hasGiftProduct(child.name, child.category)) continue;
            const cCard = String(child?.category || "").toLowerCase() === "card";
            const cSlots = cCard ? 0 : Number(child.iconsCount || 0);
            const CH = CE[ci] || createEditor(cSlots);
            const parentQty = qty;
            if (CH.mode === "items" && parentQty > 1) {
              const used = (CH.items || []).reduce((a, b) => a + Math.max(1, Number(b?.qty || 1)), 0);
              if (used < parentQty) anyRemaining = true;

              (CH.items || []).forEach((it, idx) => {
                if (cCard && !isFilled(it?.businessName))
                  throw new Error(`${child.name} — Item #${idx + 1}: Business Name is required.`);
                validateBlock(
                  { ...it, slots: cSlots },
                  `${child.name} — Item #${idx + 1}`,
                  { logoRequired: cLogoReq, isCard: cCard }
                );
              });
            } else {
              const cLogoReq = cCard ? true : child?.logoRequired !== false;
              if (cCard && !businessName) throw new Error(`${child.name}: Please enter Business Name.`);
              validateBlock({ ...CH.same, slots: cSlots }, child.name, { logoRequired: cLogoReq, isCard: cCard });
            }
          }
        }
      }

      if (anyRemaining) {
        setToast("Allocate remaining quantities to enable Save.");
        return;
      }

      const payload = { orderId, businessName, customerNames: form.customerNames || [], products: [] };
      const pickImageString = async (file, preview) =>
        file ? await toDataUrl(file) : (isDataUrl(preview) || isHttpUrl(preview) ? preview : "");

      for (let pi = 0; pi < filteredProducts.length; pi++) {
        const prodName = filteredProducts[pi];
        const meta = prodMeta[pi];
        if (hasGiftProduct(prodName, order.category) || isUnknownProduct(prodName, meta)) continue;

        const qty = qtyForProduct(prodName);
        const card = isCardMeta(meta);
        const slots = card ? 0 : Number(meta?.iconsCount ?? 4) || 0;
        const E = prodEditors[pi] || createEditor(slots);

        // ---------- MAIN PRODUCTS ----------
        if (E.mode === "items" && qty > 1) {
          for (let ii = 0; ii < (E.items || []).length; ii++) {
            const it = E.items[ii];
            const q = Math.max(1, Number(it.qty || 1));
            const logo_url = await pickImageString(it.logoFile, it.logoPreview);
            const upi_img  = await pickImageString(it.upiFile,  it.upiPreview);

            // 🔑 per-item key (desired format)
            const keyName = perItemKey(prodName, card, ii + 1);

            if (card) {
              const bn = (it.businessName || businessName).trim();
              payload.products.push({
                product_name: keyName,
                business_name: bn || businessName,
                icons: [bn || businessName],
                ...(logo_url ? { logo_url } : {}),
                ...(q > 1 ? { quantity: q } : {}),
              });
            } else {
              const iconsRaw = materializeIcons(it.icons, it.custom);
              const icons = dropUPIIfNoImage(iconsRaw, upi_img);
              payload.products.push({
                product_name: keyName,
                business_name: businessName,
                icons,
                ...(logo_url ? { logo_url } : {}),
                ...(upi_img  ? { confirm_img: upi_img } : {}),
                ...(q > 1 ? { quantity: q } : {}),
              });
            }
          }
        } else {
          // SAME mode (unchanged: single key with quantity)
          const logo_url = await pickImageString(E.same.logoFile, E.same.logoPreview);
          const upi_img = await pickImageString(E.same.upiFile, E.same.upiPreview);

          if (card) {
            const icons = [businessName];
            payload.products.push({
              product_name: prodName,
              business_name: businessName,
              icons,
              ...(logo_url ? { logo_url } : {}),
              ...(qty > 1 ? { quantity: qty } : {}),
            });
          } else {
            const iconsRaw = materializeIcons(E.same.icons, E.same.custom);
            const icons = dropUPIIfNoImage(iconsRaw, upi_img);
            payload.products.push({
              product_name: prodName,
              business_name: businessName,
              icons,
              ...(logo_url ? { logo_url } : {}),
              ...(upi_img ? { confirm_img: upi_img } : {}),
              ...(qty > 1 ? { quantity: qty } : {}),
            });
          }
        }

        // ---------- BUNDLE CHILDREN ----------
        if (Array.isArray(meta?.children) && meta.children.length > 0) {
          const CE = childEditors[pi] || [];
          for (let ci = 0; ci < meta.children.length; ci++) {
            const child = meta.children[ci];
            if (hasGiftProduct(child.name, child.category)) continue;
            const childQty = qtyForChild(child.name, qty);
            const childCard = String(child?.category || "").toLowerCase() === "card";
            const cSlots = childCard ? 0 : Number(child.iconsCount || 0);
            const CH = CE[ci] || createEditor(cSlots);

            if (CH.mode === "items" && childQty > 1) {
              for (let ii = 0; ii < (CH.items || []).length; ii++) {
                const it = CH.items[ii];
                const q = Math.max(1, Number(it.qty || 1));
                const logo_url = await pickImageString(it.logoFile, it.logoPreview);
                const upi_img  = await pickImageString(it.upiFile,  it.upiPreview);

                // 🔑 per-item key for child
                const keyName = perItemKey(child.name, childCard, ii + 1);

                if (childCard) {
                  const bn = (it.businessName || businessName).trim();
                  payload.products.push({
                    product_name: keyName,
                    business_name: bn || businessName,
                    icons: [bn || businessName],
                    ...(logo_url ? { logo_url } : {}),
                    ...(q > 1 ? { quantity: q } : {}),
                  });
                } else {
                  const iconsRaw = materializeIcons(it.icons, it.custom);
                  const icons = dropUPIIfNoImage(iconsRaw, upi_img);
                  payload.products.push({
                    product_name: keyName,
                    business_name: businessName,
                    icons,
                    ...(logo_url ? { logo_url } : {}),
                    ...(upi_img  ? { confirm_img: upi_img } : {}),
                    ...(q > 1 ? { quantity: q } : {}),
                  });
                }
              }
            } else {
              // SAME for child (single key with quantity)
              const logo_url = await pickImageString(CH.same.logoFile, CH.same.logoPreview);
              const upi_img = await pickImageString(CH.same.upiFile, CH.same.upiPreview);

              if (childCard) {
                payload.products.push({
                  product_name: child.name,
                  business_name: businessName,
                  icons: [businessName],
                  ...(logo_url ? { logo_url } : {}),
                  ...(childQty > 1 ? { quantity: childQty } : {}),
                });
              } else {
                const iconsRaw = materializeIcons(CH.same.icons, CH.same.custom);
                const icons = dropUPIIfNoImage(iconsRaw, upi_img);
                payload.products.push({
                  product_name: child.name,
                  business_name: businessName,
                  icons,
                  ...(logo_url ? { logo_url } : {}),
                  ...(upi_img ? { confirm_img: upi_img } : {}),
                  ...(childQty > 1 ? { quantity: childQty } : {}),
                });
              }
            }
          }
        }
      }

      const res = await fetch("/api/update-business-shopify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) throw new Error(json?.message || "Failed to save");

      setToast("Saved ✅");
      if (typeof onAfterSubmit === "function") onAfterSubmit();
    } catch (e) {
      setToast(`Failed to save: ${e?.message || e}`);
    } finally {
      setSaving(false);
      setTimeout(() => setToast(""), 5000);
    }
  }

  const anyCardProduct = useMemo(
    () => filteredProducts.some((p, i) => (prodMeta?.[i]?.category || "").toLowerCase() === "card"),
    [filteredProducts, prodMeta]
  );

  // global "any remaining" gate (disables Save)
  const anyRemaining = useMemo(() => {
    for (let pi = 0; pi < filteredProducts.length; pi++) {
      const qty = qtyForProduct(filteredProducts[pi]);
      const E = prodEditors[pi];
      if (E?.mode === "items" && qty > 1) {
        const used = (E.items || []).reduce((a, b) => a + Math.max(1, Number(b?.qty || 1)), 0);
        if (used < qty) return true;
      }
      const meta = prodMeta[pi];
      if (meta && Array.isArray(meta.children) && meta.children.length > 0) {
        const CE = childEditors[pi] || [];
        for (let ci = 0; ci < meta.children.length; ci++) {
          const childQty = qtyForChild(meta.children[ci].name, qty);
          const CH = CE[ci];
          if (CH?.mode === "items" && childQty > 1) {
            const used = (CH.items || []).reduce((a, b) => a + Math.max(1, Number(b?.qty || 1)), 0);
            if (used < childQty) return true;
          }
        }
      }
    }
    return false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(prodEditors), JSON.stringify(childEditors), JSON.stringify(prodMeta)]);

  return (
    <div
      className="rounded-2xl border overflow-hidden"
      style={{
        ["--c1"]: "#A9CED6",
        ["--c2"]: "#6F86A3",
        ["--c3"]: "#EDC6C6",
        ["--c4"]: "#F8E8E8",
        ["--ink"]: "#000000",
        color: "var(--ink)",
        borderColor: "var(--c2)",
        background: "white",
        boxShadow: "0 10px 24px rgba(111,134,163,0.08)",
      }}
    >
      {/* Title */}
      <div className="px-4 sm:px-6 py-4 border-b" style={{ borderColor: "var(--c2)" }}>
        <h3 className="text-base sm:text-lg font-bold" style={{ color: "var(--ink)" }}>
          Product Details
        </h3>
        <Note>Same for all / Different per item — with remaining quantity tracking (Cards included).</Note>
      </div>

      <div className="px-4 sm:px-6 pb-6 pt-4">
        {/* global business name only if there is NO card product */}
        {!anyCardProduct && (
          <div className="mb-6">
            <label className="mb-1 block text-sm font-medium" style={{ color: "var(--ink)" }}>
              Business Name (Printed / used for Card icon)
            </label>
            <input
              type="text"
              value={form.biz}
              onChange={(e) => onBizChange(e.target.value)}
              disabled={saving}
              placeholder="Your shop / clinic / brand name"
              className="w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none transition disabled:bg-slate-100"
              style={{ borderColor: "var(--c2)", color: "var(--ink)" }}
            />
          </div>
        )}

        {/* Products */}
        <div className="space-y-10">
          {filteredProducts.map((prod, pi) => {
            const meta = prodMeta[pi];
            const hasChildren = meta && Array.isArray(meta?.children) && meta.children.length > 0;

            const isGift = hasGiftProduct(prod, order.category);
            const isUnknown = isUnknownProduct(prod, meta);
            const thisQty = qtyForProduct(prod);
            const cardLike = (meta?.category || "").toLowerCase() === "card";

            const slotsForNormal =
              (cardLike ? 0 : Number(meta?.iconsCount ?? 4)) || 0;
            const E = prodEditors[pi] || createEditor(slotsForNormal);

            if (isGift || isUnknown) return null;

            return (
              <div key={pi} className="pt-6 first:pt-0 border-t first:border-0" style={{ borderColor: "var(--c2)" }}>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <div className="text-base font-semibold" style={{ color: "var(--ink)" }}>
                    {prod} {thisQty ? <span className="text-sm font-normal opacity-70">(Qty: {thisQty})</span> : null}
                  </div>
                  <div className="flex items-center gap-2">
                    <Pill>{cardLike ? "Card · Icon = Business Name" : hasChildren ? "Bundle" : "Standee / Product"}</Pill>
                    <button
                      type="button"
                      onClick={() => loadExistingForProduct(pi)}
                      className="rounded-md border px-2 py-1 text-xs"
                      style={{ borderColor: "var(--c2)", background: "var(--c4)", color: "var(--ink)" }}
                    >
                      Load existing product data
                    </button>
                  </div>
                </div>

                {cardLike && (
                  <div className="mb-3 text-xs" style={{ color: "var(--ink)" }}>
                    Icons will be set from the Card Business Name. Upload JPG logo (required).
                  </div>
                )}

                {/* Mode switch — now shown for Cards too when qty>1 */}
                {thisQty > 1 && (
                  <ModeGrid
                    current={E.mode}
                    quantity={thisQty}
                    onPick={(key) => setEditorPatch(pi, { mode: key })}
                  />
                )}

                {/* SAME editor */}
                {(E.mode === "same" || thisQty <= 1) && (
                  <SingleEditor
                    slots={cardLike ? 0 : slotsForNormal}
                    state={E.same}
                    disabled={saving}
                    showCardHelper={cardLike}
                    onChange={(patch) => setEditorPatch(pi, { same: { ...E.same, ...patch } })}
                  />
                )}

                {/* ITEMS editor — works for Cards as well */}
                {E.mode === "items" && thisQty > 1 && (
                  <ItemsEditor
                    quantity={thisQty}
                    slots={cardLike ? 0 : slotsForNormal}
                    items={E.items}
                    isCard={cardLike}
                    onChangeItem={(idx, patch) => {
                      setProdEditors((prev) => {
                        const next = [...prev];
                        const cur = { ...(next[pi] || E) };
                        const arr = cur.items.slice();
                        arr[idx] = { ...arr[idx], ...patch };
                        if (typeof patch?.qty !== "undefined") {
                          const others = arr.reduce(
                            (a, b, i) => a + (i === idx ? 0 : Math.max(1, Number(b?.qty || 1))),
                            0
                          );
                          const maxForIdx = Math.max(1, Number(thisQty || 0) - others);
                          arr[idx].qty = Math.min(maxForIdx, Math.max(1, Number(arr[idx].qty || 1)));
                        }
                        cur.items = arr;
                        next[pi] = cur;
                        return next;
                      });
                    }}
                    onAddItem={() => {
                      setProdEditors((prev) => {
                        const next = [...prev];
                        const cur = { ...(next[pi] || E) };
                        const used = (cur.items || []).reduce(
                          (a, b) => a + Math.max(1, Number(b?.qty || 1)),
                          0
                        );
                        if (used < thisQty) cur.items = [...cur.items, mkItem(cardLike ? 0 : slotsForNormal)];
                        next[pi] = cur;
                        return next;
                      });
                    }}
                    onRemoveItem={(idx) => {
                      setProdEditors((prev) => {
                        const next = [...prev];
                        const cur = { ...(next[pi] || E) };
                        if ((cur.items || []).length > 1)
                          cur.items = cur.items.filter((_, i) => i !== idx);
                        next[pi] = cur;
                        return next;
                      });
                    }}
                    disabled={saving}
                  />
                )}

                {/* Bundle children */}
                {hasChildren && (
                  <div className="mt-6 space-y-6">
                    {(meta.children || []).map((child, ci) => {
                      const childQty = qtyForChild(child.name, thisQty);
                      const childIsCard = String(child?.category || "").toLowerCase() === "card";
                      const cSlots = childIsCard ? 0 : Number(child.iconsCount || 0);
                      const CH = (childEditors[pi] || [])[ci] || createEditor(cSlots);

                      return (
                        <div
                          key={ci}
                          className="rounded-xl border p-4"
                          style={{ borderColor: "var(--c2)", background: "var(--c4)" }}
                        >
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <div className="font-semibold" style={{ color: "var(--ink)" }}>
                              {child.name}{" "}
                              {childQty ? (
                                <span className="text-xs opacity-70">(Qty: {childQty})</span>
                              ) : null}
                            </div>
                            <div className="flex items-center gap-2 text-xs">
                              <Pill>Icons: {cSlots}</Pill>
                            </div>
                          </div>

                          {childQty > 1 && (
                            <ModeGrid
                              current={CH.mode}
                              quantity={childQty}
                              onPick={(key) =>
                                setChildEditors((prev) => {
                                  const arr = (prev[pi] || []).slice();
                                  arr[ci] = { ...CH, mode: key };
                                  return { ...prev, [pi]: arr };
                                })
                              }
                            />
                          )}

                          {(CH.mode === "same" || childQty <= 1) && (
                            <SingleEditor
                              slots={childIsCard ? 0 : cSlots}
                              state={CH.same}
                              disabled={saving}
                              showCardHelper={childIsCard}
                              onChange={(patch) =>
                                setChildEditors((prev) => {
                                  const arr = (prev[pi] || []).slice();
                                  arr[ci] = { ...CH, same: { ...CH.same, ...patch } };
                                  return { ...prev, [pi]: arr };
                                })
                              }
                            />
                          )}

                          {CH.mode === "items" && childQty > 1 && (
                            <ItemsEditor
                              quantity={childQty}
                              slots={childIsCard ? 0 : cSlots}
                              items={CH.items}
                              isCard={childIsCard}
                              onChangeItem={(idx, patch) => {
                                setChildEditors((prev) => {
                                  const arr = (prev[pi] || []).slice();
                                  const cur = { ...(arr[ci] || CH) };
                                  const list = cur.items.slice();
                                  list[idx] = { ...list[idx], ...patch };
                                  if (typeof patch?.qty !== "undefined") {
                                    const others = list.reduce(
                                      (a, b, i) => a + (i === idx ? 0 : Math.max(1, Number(b?.qty || 1))),
                                      0
                                    );
                                    const maxForIdx = Math.max(1, Number(childQty || 0) - others);
                                    list[idx].qty = Math.min(
                                      maxForIdx,
                                      Math.max(1, Number(list[idx].qty || 1))
                                    );
                                  }
                                  cur.items = list;
                                  arr[ci] = cur;
                                  return { ...prev, [pi]: arr };
                                });
                              }}
                              onAddItem={() => {
                                setChildEditors((prev) => {
                                  const arr = (prev[pi] || []).slice();
                                  const cur = { ...(arr[ci] || CH) };
                                  const used = (cur.items || []).reduce(
                                    (a, b) => a + Math.max(1, Number(b?.qty || 1)),
                                    0
                                  );
                                  if (used < childQty)
                                    cur.items = [...cur.items, mkItem(childIsCard ? 0 : cSlots)];
                                  arr[ci] = cur;
                                  return { ...prev, [pi]: arr };
                                });
                              }}
                              onRemoveItem={(idx) => {
                                setChildEditors((prev) => {
                                  const arr = (prev[pi] || []).slice();
                                  const cur = { ...(arr[ci] || CH) };
                                  if ((cur.items || []).length > 1)
                                    cur.items = cur.items.filter((_, i) => i !== idx);
                                  arr[ci] = cur;
                                  return { ...prev, [pi]: arr };
                                });
                              }}
                              disabled={saving}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* footer actions */}
        {anyRemaining && (
          <div
            className="mt-4 rounded-md border px-3 py-2 text-xs"
            style={{ borderColor: "#fecaca", background: "#fef2f2", color: "#991b1b" }}
          >
            <b>Allocate remaining quantities to enable Save.</b>
          </div>
        )}
        <div className="mt-8 flex items-center justify-between">
          <div className="text-sm opacity-80" style={{ color: "var(--ink)" }}>
            {toast}
          </div>
          <div className="flex gap-3">
            <button
              type="button"
              disabled={saving}
              className="px-5 py-2 rounded-lg font-semibold border"
              style={{ color: "var(--ink)", background: "white", borderColor: "var(--c2)" }}
              onClick={() => window.history.back?.()}
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={saving || anyRemaining}
              className="px-5 py-2 rounded-lg font-semibold disabled:opacity-60"
              style={{ color: "#fff", background: "var(--c2)", boxShadow: "0 4px 12px rgba(111,134,163,0.35)" }}
              title={anyRemaining ? "Please allocate all remaining quantities" : "Save"}
            >
              {saving ? "Saving..." : anyRemaining ? "Allocate remaining qty" : "Save changes"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
