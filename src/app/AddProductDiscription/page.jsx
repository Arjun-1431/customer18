"use client";

import { useEffect, useMemo, useState } from "react";

const CATEGORIES = ["Card", "Standee", "Bundal", "Gift"];
const ICON_COUNT_OPTIONS = Array.from({ length: 20 }, (_, i) => i);

export default function AddProductDescription() {
  const [category, setCategory] = useState("");
  const [productName, setProductName] = useState("");
  const [customerNameFlag, setCustomerNameFlag] = useState("no");
  const [logo, setLogo] = useState("no");
  const [iconsCount, setIconsCount] = useState(0);
  const [bundleName, setBundleName] = useState("");
  const [availableProducts, setAvailableProducts] = useState([]);
  const [selectedProducts, setSelectedProducts] = useState([]);
  const [selectedProductId, setSelectedProductId] = useState("");

  useEffect(() => {
    if (category === "Bundal") {
      fetch("/api/products")
        .then((res) => res.json())
        .then((data) => setAvailableProducts(data || []))
        .catch((err) => console.error("Failed to load products", err));
    }
  }, [category]);

  const onCategoryChange = (val) => {
    setCategory(val);
    setProductName("");
    setCustomerNameFlag("no");
    setLogo("no");
    setIconsCount(0);
    setBundleName("");
    setSelectedProducts([]);
    setSelectedProductId("");
  };

  const addProductToBundle = () => {
    const product = availableProducts.find((p) => String(p.id) === selectedProductId);
    if (!product) return;
    if (selectedProducts.some((p) => p.id === product.id)) {
      alert("Already Added!");
      return;
    }
    setSelectedProducts([...selectedProducts, product]);
    setSelectedProductId("");
  };

  const removeProduct = (id) =>
    setSelectedProducts((prev) => prev.filter((p) => p.id !== id));

  const payload = useMemo(() => {
    if (category === "Gift") {
      return {
        category,
        product: {
          name: productName || "free",
          icons_count: "free",
          logo: "free",
          customer_name: "free",
        },
      };
    }

    if (category === "Bundal") {
      const iconsObj = Object.fromEntries(
        selectedProducts.map((p) => {
          let iconsParsed = {};
          try {
            iconsParsed = typeof p.icons === "string" ? JSON.parse(p.icons) : p.icons;
          } catch {}
          return [
            p.product_name,
            typeof iconsParsed === "object" ? Object.values(iconsParsed)?.[0] ?? 0 : 0,
          ];
        })
      );

      return {
        category,
        bundleName,
        bundle: selectedProducts.map((p) => ({
          name: p.product_name,
          icons_count: iconsObj[p.product_name],
          logo: p.logo,
        })),
        logo: selectedProducts.some((p) => p.logo === "yes") ? "yes" : "no",
      };
    }

    if (category === "Standee") {
      return {
        category,
        product: { name: productName, icons_count: iconsCount, logo },
      };
    }

    return {
      category,
      product: { name: productName, customer_name: customerNameFlag, logo },
    };
  }, [category, productName, customerNameFlag, iconsCount, logo, selectedProducts, bundleName]);

  const submit = async (e) => {
    e.preventDefault();

    if (!payload.category) return alert("Select category");

    if (payload.category === "Gift") {
      if (!payload.product.name || payload.product.name === "free") return alert("Product name required");
    } else if (payload.category === "Bundal") {
      if (!bundleName) return alert("Bundle name required");
      if (selectedProducts.length === 0) return alert("Add product in bundle");
    } else {
      if (!payload.product?.name) return alert("Product name required");

      if (payload.category === "Card") {
        if (payload.product.customer_name !== "yes")
          return alert('For Card, "Customer Name" must be YES');
        if (payload.product.logo !== "yes")
          return alert('For Card, "Logo" must be YES');
      }
    }

    const res = await fetch("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (!res.ok) return alert(data.error || "Failed!");

    alert("Saved Successfully ✅");
    onCategoryChange("");
  };

  return (
    <div className="mx-auto max-w-2xl p-6 text-white">
      <div className="rounded-lg border border-gray-700 p-4 backdrop-blur-md bg-transparent shadow-lg">
        <h2 className="text-lg mb-4 font-semibold">Add Product</h2>

        <form className="space-y-5" onSubmit={submit}>
          <label className="block">
            <span>Category</span>
            <select
              className="w-full mt-1 border border-gray-600 rounded px-2 py-2 bg-transparent text-white appearance-none focus:outline-none focus:ring-2 focus:ring-blue-500"
              value={category}
              onChange={(e) => onCategoryChange(e.target.value)}
            >
              <option value="">Select Category</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          {/* SHOW PRODUCT NAME FOR ALL NON-BUNDLE */}
          {category && category !== "Bundal" && (
            <>
              <input
                className="w-full border border-gray-600 rounded px-2 py-2 bg-transparent text-white placeholder-gray-400"
                placeholder="Product Name"
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
              />

              {category === "Card" && (
                <>
                  <label>
                    Customer Name
                    <select
                      className="w-full mt-1 border border-gray-600 rounded px-2 py-2 bg-transparent text-white appearance-none"
                      value={customerNameFlag}
                      onChange={(e) => setCustomerNameFlag(e.target.value)}
                    >
                      <option value="no">No</option>
                      <option value="yes">Yes</option>
                    </select>
                  </label>

                  <label>
                    Logo
                    <select
                      className="w-full mt-1 border border-gray-600 rounded px-2 py-2 bg-transparent text-white appearance-none"
                      value={logo}
                      onChange={(e) => setLogo(e.target.value)}
                    >
                      <option value="no">No</option>
                      <option value="yes">Yes</option>
                    </select>
                  </label>
                </>
              )}

              {category === "Standee" && (
                <>
                  <label>
                    Icons Count
                    <select
                      className="w-full mt-1 border border-gray-600 rounded px-2 py-2 bg-transparent text-white appearance-none"
                      value={iconsCount}
                      onChange={(e) => setIconsCount(Number(e.target.value))}
                    >
                      {ICON_COUNT_OPTIONS.map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    Logo
                    <select
                      className="w-full mt-1 border border-gray-600 rounded px-2 py-2 bg-transparent text-white appearance-none"
                      value={logo}
                      onChange={(e) => setLogo(e.target.value)}
                    >
                      <option value="no">No</option>
                      <option value="yes">Yes</option>
                    </select>
                  </label>
                </>
              )}
            </>
          )}

          {/* BUNDAL SECTION */}
          {category === "Bundal" && (
            <>
              <input
                className="w-full border border-gray-600 rounded px-2 py-2 bg-transparent text-white placeholder-gray-400"
                placeholder="Bundle Name"
                value={bundleName}
                onChange={(e) => setBundleName(e.target.value)}
              />

              <select
                className="w-full border border-gray-600 rounded px-2 py-2 bg-transparent text-white appearance-none"
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
              >
                <option value="">Select product</option>
                {availableProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.product_name} ({p.category})
                  </option>
                ))}
              </select>

              <button
                type="button"
                className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
                onClick={addProductToBundle}
              >
                Add
              </button>

              {selectedProducts.map((p) => (
                <div key={p.id} className="flex justify-between text-sm mt-2">
                  <span>
                    {p.product_name} - Logo: {p.logo}
                  </span>
                  <button
                    type="button"
                    className="text-red-400 hover:text-red-600"
                    onClick={() => removeProduct(p.id)}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </>
          )}

          <button
            type="submit"
            className="px-6 py-2 bg-green-600 text-white rounded font-semibold hover:bg-green-700"
          >
            Save
          </button>
        </form>
      </div>
    </div>
  );
}
