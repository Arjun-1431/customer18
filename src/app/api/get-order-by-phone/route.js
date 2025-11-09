import { NextResponse } from "next/server";
import db from "@/app/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* ----------------------- small helpers ----------------------- */
const isEmptyish = (v) =>
  v == null ||
  String(v).trim() === "" ||
  String(v).trim().toLowerCase() === "null" ||
  String(v).trim() === "[]";

const safeParse = (v) => {
  try {
    if (v == null) return null;
    if (typeof v !== "string") return v;
    const s = v.trim();
    if (!s || s === "null" || s === "undefined") return null;
    return JSON.parse(s);
  } catch {
    return null;
  }
};

// sleep helper for retry backoff
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Query with a one-time retry for transient errors (e.g., ECONNRESET).
 */
async function queryWithRetry(sql, params = [], { retries = 1, backoffMs = 150 } = {}) {
  try {
    return await db.query(sql, params);
  } catch (err) {
    // Only retry on transient socket errors / pool hiccups
    const transient = err && (err.code === "ECONNRESET" || err.code === "PROTOCOL_CONNECTION_LOST");
    if (retries > 0 && transient) {
      await delay(backoffMs);
      return queryWithRetry(sql, params, { retries: retries - 1, backoffMs: backoffMs * 2 });
    }
    throw err;
  }
}

/**
 * Try to introspect columns. If it fails, return null and caller will assume "missing".
 */
async function getColumnsSafe() {
  try {
    const [cols] = await queryWithRetry("SHOW COLUMNS FROM nextjsdb.orders_shopify");
    return Array.isArray(cols) ? cols : null;
  } catch {
    return null;
  }
}

const cleanDigits = (s) => String(s || "").replace(/\D/g, "");

/* --------------------------- route --------------------------- */
export async function POST(req) {
  try {
    const { phone } = await req.json();
    if (!phone) {
      return NextResponse.json(
        { success: false, message: "Phone is required" },
        { status: 400 }
      );
    }

    // normalize/matching variants
    const phoneRaw = String(phone).trim();
    const phoneDigits = cleanDigits(phoneRaw);
    const last10 = phoneDigits.slice(-10);

    // 1) Introspect columns (safe)
    const cols = await getColumnsSafe();
    const has = (name) => Array.isArray(cols) && cols.some((c) => c.Field === name);

    // 2) Build column list (include product_img explicitly!)
    const baseCols = [
      "id",
      "order_name",
      "customer_name",
      "email",
      "phone",
      "business_name",
      "product_name",
      "quantity",
      "product_image_url",
      "product_img",             // <-- IMPORTANT for per-product qty
      "total_price",
      "discount",
      "payment_status",
      "partially_paid_amount",
      "fulfillment_status",
      "icon",
      "logo_url",
      "confirm_img",
      "created_at",
    ];

    if (has && has("category")) baseCols.push("category");

    let selectList = baseCols.join(",\n         ");

    // Optional JSON columns with fallback aliases
    if (has && (has("bundle_children_json") || has("bundle_children"))) {
      selectList +=
        ",\n         " +
        (has("bundle_children_json") ? "bundle_children_json" : "bundle_children") +
        " AS bundle_children_json";
    } else {
      selectList += ",\n         NULL AS bundle_children_json";
    }

    if (has && (has("bundle_qty_json") || has("bundle_qty_map"))) {
      selectList +=
        ",\n         " +
        (has("bundle_qty_json") ? "bundle_qty_json" : "bundle_qty_map") +
        " AS bundle_qty_json";
    } else {
      selectList += ",\n         NULL AS bundle_qty_json";
    }

    // 3) Phone matching:
    //    - exact match
    //    - cleaned LIKE %last10%
    //    - cleaned LIKE %fulldigits% (covers formats with spaces/dashes/+)
    //
    //    REPLACE chains clean the phone column at query time.
    const CLEAN = "REPLACE(REPLACE(REPLACE(REPLACE(phone,'+',''),'-',''),' ',''), '(', '')";
    const sql = `
      SELECT
         ${selectList}
      FROM nextjsdb.orders_shopify
      WHERE
         phone = ?
         OR (${CLEAN}) LIKE ?
         OR (${CLEAN}) LIKE ?
      ORDER BY created_at DESC
    `;

    const likeLast10 = last10 ? `%${last10}%` : "__never__";
    const likeFull   = phoneDigits ? `%${phoneDigits}%` : "__never__";

    const [rows] = await queryWithRetry(sql, [phoneRaw, likeLast10, likeFull]);

    const normalized = (rows || []).map((r) => ({
      ...r,
      bundle_children_json: safeParse(r.bundle_children_json),
      bundle_qty_json: safeParse(r.bundle_qty_json),
    }));

    // Filter out Gift products
    const filterGiftProducts = (orders) =>
      orders.filter((order) => {
        if (order.category === "Gift") return false;
        if (order.product_name && String(order.product_name).toLowerCase().includes("gift")) return false;
        return true;
      });

    const openOrders = filterGiftProducts(normalized.filter((r) => isEmptyish(r.logo_url)));
    const submittedOrders = filterGiftProducts(normalized.filter((r) => !isEmptyish(r.logo_url)));

    return NextResponse.json(
      { success: true, phone: phoneRaw, openOrders, submittedOrders },
      { status: 200 }
    );
  } catch (e) {
    console.error("get-order-by-phone error:", e);
    return NextResponse.json(
      { success: false, message: "Server error" },
      { status: 500 }
    );
  }
}
