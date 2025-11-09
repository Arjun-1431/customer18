import { NextResponse } from "next/server";
import db from "@/app/lib/db";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* ---------- AWS S3 Setup ---------- */
const s3 = new S3Client({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});
const s3Url = (key) =>
  `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/${key}`;

/* ---------- Config ---------- */
const TABLE = process.env.DB_TABLE_ORDERS_SHOPIFY || "nextjsdb.orders_shopify";

/* ---------- Helpers ---------- */
function sanitizeFilename(name = "") {
  return name.replace(/[^\w.\-]+/g, "_").slice(0, 120);
}

function safeJson(v, d = null) {
  try {
    return typeof v === "string" ? JSON.parse(v) : v ?? d;
  } catch {
    return d;
  }
}

async function runQuery(sql, params) {
  if (typeof db.query === "function") {
    const [rows] = await db.query(sql, params);
    return rows;
  }
  if (typeof db.execute === "function") {
    const [rows] = await db.execute(sql, params);
    return rows;
  }
  return await db(sql, params);
}

function parseDataUrl(dataUrl) {
  const m = /^data:([^;]+);base64,(.+)$/.exec(dataUrl || "");
  if (!m) return null;
  const [, mime, b64] = m;
  return { mime, buf: Buffer.from(b64, "base64") };
}

async function uploadDataUrlToS3(dataUrl, prefix, filenameHint = "image") {
  const parsed = parseDataUrl(dataUrl);
  if (!parsed) return null;
  const ext = (parsed.mime.split("/")[1] || "bin").split("+")[0];
  const key = `${prefix}-${Date.now()}-${sanitizeFilename(`${filenameHint}.${ext}`)}`;
  await s3.send(
    new PutObjectCommand({
      Bucket: process.env.S3_BUCKET_NAME,
      Key: key,
      Body: parsed.buf,
      ContentType: parsed.mime,
    })
  );
  return s3Url(key);
}

/* ---------- JSON Merge ---------- */
function toIconKV(existing) {
  const x = safeJson(existing, null);
  return x && typeof x === "object" && !Array.isArray(x) ? { ...x } : {};
}

async function getRow(whereSql, whereParam) {
  const rows = await runQuery(
    `SELECT id, order_name, icon, logo_url, confirm_img, business_name, customer_name
     FROM ${TABLE} WHERE ${whereSql} LIMIT 1`,
    [whereParam]
  );
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

/* Strict JPG check just for logo images */
function assertJPGDataUrlOrThrow(dataUrl) {
  const parsed = parseDataUrl(dataUrl);
  if (!parsed) throw new Error("Invalid image data.");
  if (!/^image\/jpeg$/i.test(parsed.mime)) throw new Error("Logo must be JPG.");
  return parsed;
}

/* =======================================================
   ===============   MAIN POST HANDLER   ==================
   ======================================================= */
export async function POST(req) {
  try {
    const ct = req.headers.get("content-type") || "";

    /* ========== JSON REQUEST ========== */
    if (ct.includes("application/json")) {
      const body = await req.json();

      const orderId = body.orderId || body.order_name;
      const businessName = body.businessName ?? body.business_name;
      const customerNames = body.customerNames;
      const products = Array.isArray(body.products) ? body.products : [];

      if (!orderId) {
        return NextResponse.json(
          { success: false, message: "orderId required" },
          { status: 400 }
        );
      }

      const row = await getRow("order_name = ?", orderId);
      if (!row) {
        return NextResponse.json(
          { success: false, message: "Order not found" },
          { status: 404 }
        );
      }

      let mergedKV = { ...toIconKV(row.icon) };
      let lastLogoUrl = "";
      let lastUpiUrl = "";

      // Pick first non-empty name from array
      let nameForCard = "";
      const arr = safeJson(customerNames, null);
      if (Array.isArray(arr)) {
        nameForCard = (arr.find((x) => (x ?? "").toString().trim() !== "") || "").toString().trim();
      }

      /* ---- Merge Product Data ---- */
      for (const p of products) {
        const pname = p?.product_name?.trim() || "default";
        const icons = safeJson(p?.icons, p?.icon) || [];

        // NEW: read quantity (default 1) without changing other logic
        const qtyRaw = p?.quantity ?? p?.qty;
        const qty = Number(qtyRaw) > 0 ? Number(qtyRaw) : 1;

        let finalLogo = "";
        let finalUpi = "";

        if (typeof p?.logo_url === "string" && p.logo_url.startsWith("data:")) {
          // Enforce JPG for logos
          assertJPGDataUrlOrThrow(p.logo_url);
          finalLogo = await uploadDataUrlToS3(p.logo_url, `logos/${orderId}`, "logo");
        }
        if (typeof p?.confirm_img === "string" && p.confirm_img.startsWith("data:")) {
          // UPI can be PNG/JPG; no restriction here
          finalUpi = await uploadDataUrlToS3(p.confirm_img, `upi/${orderId}`, "upi");
        }

        // ✅ Merge existing key instead of replacing all
        const prev = mergedKV[pname] && typeof mergedKV[pname] === "object" ? mergedKV[pname] : {};
        mergedKV[pname] = {
          icons: Array.isArray(icons) ? icons : prev.icons || [],
          logo_url: finalLogo || prev.logo_url || row?.logo_url || "",
          upi_url: finalUpi || prev.upi_url || row?.confirm_img || "",
          qty: Number.isFinite(qty) && qty > 0 ? qty : (Number(prev?.qty) > 0 ? Number(prev.qty) : 1), // << NEW
        };

        if (finalLogo) lastLogoUrl = finalLogo;
        if (finalUpi) lastUpiUrl = finalUpi;
      }

      /* ---- Update Query ---- */
      const sets = ["icon = ?"];
      const params = [JSON.stringify(mergedKV)];

      if (typeof businessName === "string") {
        sets.push("business_name = ?");
        params.push(businessName);
      }
      if (nameForCard) {
        sets.push("customer_name = ?");
        params.push(nameForCard);
      }
      if (lastLogoUrl) {
        sets.push("logo_url = ?");
        params.push(lastLogoUrl);
      }
      if (lastUpiUrl) {
        sets.push("confirm_img = ?");
        params.push(lastUpiUrl);
      }

      const sql = `UPDATE ${TABLE} SET ${sets.join(", ")} WHERE order_name = ? LIMIT 1`;
      const result = await runQuery(sql, [...params, orderId]);

      return NextResponse.json({
        success: true,
        affectedRows: result?.affectedRows ?? 0,
        logoUrl: lastLogoUrl || null,
        upiUrl: lastUpiUrl || null,
        iconKV: mergedKV, // now includes per-branch qty
      });
    }

    /* ========== MULTIPART REQUEST (for file uploads) ========== */
    if (ct.includes("multipart/form-data")) {
      const form = await req.formData();
      const orderId = form.get("orderId");
      const businessName = form.get("businessName") ?? "";

      if (!orderId)
        return NextResponse.json({ success: false, message: "orderId required" }, { status: 400 });

      let logoFile = null,
        upiFile = null;
      for (const [k, v] of form.entries()) {
        if (!(v instanceof File)) continue;
        if (!logoFile && k.startsWith("file_")) logoFile = v;
        if (!upiFile && k.startsWith("upi_")) upiFile = v;
        if (logoFile && upiFile) break;
      }

      // Enforce JPG for logo in multipart too
      if (logoFile && !/image\/jpeg/i.test(logoFile.type || "")) {
        return NextResponse.json({ success: false, message: "Logo must be JPG." }, { status: 400 });
      }

      let logoUrl = "",
        upiUrl = "";
      if (logoFile) {
        const key = `logos/${orderId}-${Date.now()}-${sanitizeFilename(logoFile.name)}`;
        const body = Buffer.from(await logoFile.arrayBuffer());
        await s3.send(
          new PutObjectCommand({
            Bucket: process.env.S3_BUCKET_NAME,
            Key: key,
            Body: body,
            ContentType: logoFile.type || "application/octet-stream",
          })
        );
        logoUrl = s3Url(key);
      }
      if (upiFile) {
        const key = `upi/${orderId}-${Date.now()}-${sanitizeFilename(upiFile.name)}`;
        const body = Buffer.from(await upiFile.arrayBuffer());
        await s3.send(
          new PutObjectCommand({
            Bucket: process.env.S3_BUCKET_NAME,
            Key: key,
            Body: body,
            ContentType: upiFile.type || "application/octet-stream",
          })
        );
        upiUrl = s3Url(key);
      }

      const icons = safeJson(form.get("icons") ?? "[]", []);
      const productName = (form.get("product_name") || "default").toString().trim();
      // NEW: read qty from multipart if provided
      const qtyRaw = form.get("quantity") ?? form.get("qty");
      const qty = Number(qtyRaw) > 0 ? Number(qtyRaw) : undefined;

      const row = await getRow("order_name = ?", orderId);

      const existingKV = toIconKV(row?.icon);
      const prev = existingKV[productName] || {};
      existingKV[productName] = {
        icons: Array.isArray(icons) ? icons : prev.icons || [],
        logo_url: logoUrl || prev.logo_url || row?.logo_url || "",
        upi_url: upiUrl || prev.upi_url || row?.confirm_img || "",
        ...(qty ? { qty } : (Number(prev?.qty) > 0 ? { qty: Number(prev.qty) } : { qty: 1 })), // << NEW
      };

      const sets = ["icon = ?", "business_name = ?"];
      const params = [JSON.stringify(existingKV), businessName];
      if (logoUrl) {
        sets.push("logo_url = ?");
        params.push(logoUrl);
      }
      if (upiUrl) {
        sets.push("confirm_img = ?");
        params.push(upiUrl);
      }

      const sql = `UPDATE ${TABLE} SET ${sets.join(", ")} WHERE order_name = ? LIMIT 1`;
      const result = await runQuery(sql, [...params, orderId]);

      return NextResponse.json({
        success: true,
        affectedRows: result?.affectedRows ?? 0,
        logoUrl: logoUrl || null,
        upiUrl: upiUrl || null,
        iconKV: existingKV, // now includes per-branch qty
      });
    }

    return NextResponse.json(
      { success: false, message: "Unsupported content-type" },
      { status: 415 }
    );
  } catch (err) {
    console.error("❌ update-business-shopify error:", err);
    return NextResponse.json(
      { success: false, message: err.message || "Server error" },
      { status: 500 }
    );
  }
}
