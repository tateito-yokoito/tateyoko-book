import { useEffect, useState } from "react";

const postalShards = import.meta.glob("./data/japan-postal/[0-9].json", {
  eager: true,
  query: "?url",
  import: "default",
});

const shippingFields = [
  ["recipient_name", "お名前", "shipping name"],
  ["postal_code", "郵便番号", "shipping postal-code"],
  ["prefecture", "都道府県", "shipping address-level1"],
  ["city", "市区町村・町名", "shipping address-level2"],
  ["line1", "番地", "shipping address-line1"],
  ["line2", "建物名・部屋番号（任意）", "shipping address-line2"],
];

const normalizePostalCode = value => value.normalize("NFKC").replace(/[\s\-−‐‑]/g, "");

export default function BookShippingFields({ address, setAddress, previewOnly = false }) {
  const [request, setRequest] = useState(null);
  const [result, setResult] = useState(null);

  const applyAddress = (target, [prefecture, city, town]) => {
    setAddress(current => {
      if (normalizePostalCode(current.postal_code || "") !== target.code
        || current.prefecture !== target.prefecture || current.city !== target.city) return current;
      return { ...current, prefecture, city: city + town };
    });
    setResult(null);
  };

  useEffect(() => {
    if (previewOnly || !request) return undefined;
    const controller = new AbortController();
    const search = async () => {
      try {
        const url = postalShards[`./data/japan-postal/${request.code[0]}.json`];
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error("Postal data unavailable");
        const addresses = (await response.json())[request.code] || [];
        if (controller.signal.aborted) return;
        if (addresses.length === 1) applyAddress(request, addresses[0]);
        else setResult({ candidates: addresses });
      } catch {
        if (!controller.signal.aborted) setResult({ unavailable: true });
      }
    };
    search();
    return () => controller.abort();
  }, [request, setAddress, previewOnly]);

  const update = (key, value) => {
    setAddress(current => ({ ...current, [key]: value }));
    if (key === "postal_code") {
      const code = normalizePostalCode(value);
      setResult(null);
      setRequest(/^\d{7}$/.test(code) ? { code, prefecture: address.prefecture, city: address.city } : null);
    } else if (key === "prefecture" || key === "city") {
      setRequest(null);
      setResult(null);
    }
  };

  // No form controls in the operator preview, including autofill targets.
  if (previewOnly) return <div className="book-finishing__shipping-fields">
    {shippingFields.map(([key, label]) => (
      <span key={key} className="quiet-input flex items-center">{label}</span>
    ))}
  </div>;

  return <div className="book-finishing__shipping-fields">
    {shippingFields.map(([key, label, autoComplete]) => (
      <input key={key} type="text" value={address[key]} onChange={event => update(key, event.target.value)}
        name={key} autoComplete={autoComplete} inputMode={key === "postal_code" ? "numeric" : undefined}
        aria-label={label} placeholder={label} className="quiet-input" />
    ))}
    {result?.candidates?.length > 1 && <select className="quiet-input" aria-label="郵便番号に該当する住所"
      value="" onChange={event => {
        if (event.target.value !== "") applyAddress(request, result.candidates[Number(event.target.value)]);
      }}>
      <option value="">該当する住所を選択</option>
      {result.candidates.map((entry, index) => <option key={entry.join()} value={index}>{entry.join("")}</option>)}
    </select>}
    {(result?.unavailable || result?.candidates?.length === 0) && <p role="status" className="text-xs">
      住所を自動入力できませんでした。お届け先を入力してください。
    </p>}
  </div>;
}
