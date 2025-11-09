// /app/api/design-notes/route.js
import { NextResponse } from "next/server";
import db from "@/app/lib/db";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* ---------- S3 config (robust) ---------- */
const S3_BUCKET =
  process.env.S3_BUCKET_NAME || process.env.AWS_S3_BUCKET || process.env.S3_BUCKET || "";
const S3_REGION =
  process.env.AWS_REGION || process.env.AWS_S3_REGION || process.env.S3_REGION || "";
const S3_PUBLIC_BASE =
  process.env.AWS_S3_PUBLIC_BASE ||
  (S3_BUCKET && S3_REGION ? `https://${S3_BUCKET}.s3.${S3_REGION}.amazonaws.com` : "");

// strategy:
//  - "private" or default: return presigned GET URLs (works with Block Public Access)
//  - "acl": upload with ACL public-read and return public URL
//  - "policy": assume bucket policy allows public read; return public URL
const S3_PUBLIC_STRATEGY = (process.env.S3_PUBLIC_STRATEGY || "private").toLowerCase();
const S3_SIGN_SECONDS = Number(process.env.S3_SIGN_SECONDS || 3600); // 1h

const S3_ENABLED =
  !!S3_BUCKET && !!S3_REGION && !!process.env.AWS_ACCESS_KEY_ID && !!process.env.AWS_SECRET_ACCESS_KEY;

const s3 = S3_ENABLED
  ? new S3Client({
      region: S3_REGION,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || "",
      },
    })
  : null;

/* ---------- tiny helpers ---------- */
const cleanDigits = (s = "") => String(s || "").replace(/\D/g, "");
const normPhone = (p = "") => {
  const d = cleanDigits(p);
  return { full: d, short: d.replace(/^91(?=\d{10,}$)/, "") };
};
const phoneFromLink = (link = "") => {
  try {
    const u = new URL(link);
    const tail = (u.pathname || "").split("/").filter(Boolean).pop() || "";
    const fromPath = cleanDigits(tail);
    if (fromPath) return fromPath;
  } catch {}
  const last = String(link || "").split("/").filter(Boolean).pop() || link;
  return cleanDigits(last);
};
const parseNotes = (v) => {
  try {
    if (!v) return [];
    if (typeof v === "string") return JSON.parse(v) || [];
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};

function assertIsJpgBlob(fileBlob) {
  const t = String(fileBlob?.type || "");
  if (!/image\/jpe?g/i.test(t)) throw new Error("Only JPG (.jpg / .jpeg) images are allowed.");
}

/* ---------- S3 helpers ---------- */
function objectKeyFor(phoneDigits) {
  return `design-notes/${phoneDigits}/${Date.now()}-${Math.random()
    .toString(36)
    .slice(2)}.jpg`;
}

async function putObjectJpgReturnKey(fileBlob, phoneDigits) {
  if (!S3_ENABLED) {
    throw new Error("Image upload not configured: S3 environment variables are missing.");
  }
  assertIsJpgBlob(fileBlob);

  const buf = Buffer.from(await fileBlob.arrayBuffer());
  if (buf.length > 5 * 1024 * 1024) throw new Error("Image too large (max 5MB).");

  const Key = objectKeyFor(phoneDigits);
  const base = {
    Bucket: S3_BUCKET,
    Key,
    Body: buf,
    ContentType: "image/jpeg",
  };
  const params =
    S3_PUBLIC_STRATEGY === "acl" ? { ...base, ACL: "public-read" } : base;

  try {
    await s3.send(new PutObjectCommand(params));
  } catch (err) {
    const msg = `${err?.name || ""} ${err?.message || ""}`;
    // retry without ACL if bucket blocks ACLs
    if (/AccessControlListNotSupported|does not allow ACLs/i.test(msg) && "ACL" in params) {
      await s3.send(new PutObjectCommand(base));
    } else {
      throw err;
    }
  }
  return Key;
}

async function viewUrlForKey(key) {
  if (!key) return "";
  if (S3_PUBLIC_STRATEGY === "acl" || S3_PUBLIC_STRATEGY === "policy") {
    return `${S3_PUBLIC_BASE}/${key}`;
  }
  // private (default): presign GET
  return await getSignedUrl(
    s3,
    new GetObjectCommand({ Bucket: S3_BUCKET, Key: key, ResponseContentType: "image/jpeg" }),
    { expiresIn: S3_SIGN_SECONDS }
  );
}

/* ---------- DB helpers ---------- */
async function findOrderByPhone(phone) {
  const { full, short } = normPhone(phone);
  const sql = `
    SELECT id, order_name, phone, design_notes
    FROM orders_shopify
    WHERE REPLACE(REPLACE(REPLACE(REPLACE(IFNULL(phone,''),'+',''),' ',''),'-',''),'(', '') IN (?, ?)
       OR REPLACE(REPLACE(REPLACE(REPLACE(IFNULL(phone,''),'+',''),' ',''),'-',''),'(', '') LIKE CONCAT('%', ?, '%')
    ORDER BY created_at DESC
    LIMIT 1
  `;
  const [rows] = await db.query(sql, [full, short, short || full]);
  return rows?.[0] || null;
}

/* ---------- GET: list notes (resolve presigned URLs) ---------- */
export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    const url = searchParams.get("url") || searchParams.get("link") || "";
    let phone = (searchParams.get("phone") || "").trim();
    if (!phone && url) phone = phoneFromLink(url);
    if (!phone) return NextResponse.json({ success: false, message: "phone or url is required" }, { status: 400 });

    const row = await findOrderByPhone(phone);
    if (!row) return NextResponse.json({ success: false, message: "No order found" }, { status: 404 });

    // Back-compat: entries may have only img_url; new ones keep img_key and we re-resolve img_url each GET.
    const raw = parseNotes(row.design_notes);
    const resolved = [];
    for (const n of raw) {
      if (n?.img_key) {
        const url = await viewUrlForKey(n.img_key);
        resolved.push({ ...n, img_url: url });
      } else {
        resolved.push(n);
      }
    }

    return NextResponse.json({
      success: true,
      data: resolved,
      order_id: row.id,
      order_name: row.order_name,
    });
  } catch (e) {
    return NextResponse.json({ success: false, message: e?.message || "Unexpected error" }, { status: 500 });
  }
}

/* ---------- POST: append a note (text and/or JPG image) ---------- */
export async function POST(req) {
  try {
    const type = req.headers.get("content-type") || "";
    let phone = "";
    let note = "";
    let author = "customer";
    let order_name = "";
    let imgKey = "";
    let imgUrl = "";

    if (type.startsWith("multipart/form-data")) {
      const form = await req.formData();
      phone = String(form.get("phone") || "").trim();
      const url = form.get("url") || form.get("link");
      if (!phone && url) phone = phoneFromLink(String(url));
      note = String(form.get("note") || "").trim();
      author = String(form.get("author") || "customer").trim();
      order_name = String(form.get("order_name") || "").trim();

      const img = form.get("image");
      if (img && typeof img === "object" && "arrayBuffer" in img) {
        imgKey = await putObjectJpgReturnKey(img, normPhone(phone).full || "unknown");
        imgUrl = await viewUrlForKey(imgKey);
      }
    } else {
      // JSON body supports text-only notes
      const body = await req.json().catch(() => ({}));
      const url = body?.url || body?.link || "";
      phone = String(body?.phone || "").trim();
      if (!phone && url) phone = phoneFromLink(url);
      note = String(body?.note || "").trim();
      author = String(body?.author || "customer").trim();
      order_name = String(body?.order_name || "").trim();
    }

    if (!phone) return NextResponse.json({ success: false, message: "phone or url is required" }, { status: 400 });
    if (!note && !imgUrl)
      return NextResponse.json({ success: false, message: "Provide note text or a JPG image" }, { status: 400 });
    if (note && note.length > 2000)
      return NextResponse.json({ success: false, message: "note too long (max 2000 chars)" }, { status: 400 });

    const row = await findOrderByPhone(phone);
    if (!row) return NextResponse.json({ success: false, message: "No order found" }, { status: 404 });

    const entry = {
      ts: new Date().toISOString(),
      by: author || "customer",
      text: note || "",
      img_key: imgKey || "",          // <-- stored to DB
      img_url: imgUrl || "",          // <-- convenient for immediate echo
      order_name: order_name || row.order_name || "",
      phone: normPhone(phone).full,
      source: "customer-notes-widget",
    };

    const next = [...parseNotes(row.design_notes), entry];
    await db.query(`UPDATE orders_shopify SET design_notes = ? WHERE id = ?`, [JSON.stringify(next), row.id]);

    return NextResponse.json({ success: true, data: entry, order_id: row.id });
  } catch (e) {
    return NextResponse.json({ success: false, message: e?.message || "Unexpected error" }, { status: 500 });
  }
}
