// All offsets are ASCII bytes. User input is always a hex string (UTF-16BE).
export function receiptPdf(row, test, duplicate = false) {
  const r = row.receipt;
  let content = "0.10 0.23 0.20 rg 0.2 0.4 0.33 RG 0.7 w\n";
  function line(y) {
    content += "55 " + y + " m 540 " + y + " l S\n";
  }
  function text(x, y, size, value) {
    const str = String(value);
    const hex = str
      .split("")
      .map((ch) => ch.charCodeAt(0).toString(16).padStart(4, "0"))
      .join("");
    const pt = Math.min(size, (540 - x) / str.length);
    content +=
      "BT /J " +
      pt.toFixed(2) +
      " Tf " +
      x +
      " " +
      y +
      " Td <" +
      hex +
      "> Tj ET\n";
  }
  const yen = (n) => n.toLocaleString("ja-JP") + " 円";
  const d = row.details,
    p = d.rates;
  text(55, 780, 12, "たて糸 ∞ よこ糸");
  text(386, 780, 11, "No. " + r.number);
  line(762);
  text(
    55,
    702,
    27,
    (test ? "【TEST見本】" : "") + "領 収 書" + (duplicate ? "（再発行）" : ""),
  );
  text(385, 720, 10, "発行日　" + r.issued);
  text(385, 700, 10, "受領日　" + row.paid_on);
  text(55, 628, 19, r.name + " 様");
  line(610);
  text(55, 553, 12, "領収金額（税込）");
  text(205, 548, 28, yen(row.amount));
  line(528);
  text(55, 495, 13, "但し　" + r.reason);
  text(55, 467, 12, "上記の金額を現金にて領収いたしました。");
  text(55, 406, 12, "ご注文の内訳");
  text(379, 406, 10, "受注番号　C-" + row.number);
  line(393);
  let y = 366;
  function item(title, amount) {
    text(55, y, 11, title);
    text(410, y, 11, yen(amount));
    y -= 24;
  }
  item(
    (d.edition === "premium" ? "プレミアム" : "スタンダード") + "BOOK（１冊）",
    p[d.edition + "_bundle_v2"],
  );
  item("おまかせプラン（聞き取り・制作サポート）", p.interview_support_v1);
  if (d.standard)
    item(
      "スタンダード追加冊子 × " + d.standard,
      p.standard_extra_v2 * d.standard,
    );
  if (d.premium)
    item("プレミアム追加冊子 × " + d.premium, p.premium_extra_v2 * d.premium);
  if (d.discount) item("お値引き", -d.discount);
  line(245);
  text(
    55,
    220,
    11,
    "10％対象（税込） " +
      yen(row.amount) +
      "　　うち消費税額 " +
      yen(Math.floor(row.amount / 11)),
  );
  text(55, 148, 15, "株式会社ＳａｌｔＬｉｇｈｔ");
  text(55, 122, 10, r.address);
  text(55, 100, 10, r.phone + "　　sugawara@saltlight.co.jp");
  if (r.registration) text(55, 78, 10, "登録番号　" + r.registration);
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /J 4 0 R >> >> /Contents 7 0 R >>",
    "<< /Type /Font /Subtype /Type0 /BaseFont /HeiseiMin-W3 /Encoding /UniJIS-UTF16-H /DescendantFonts [5 0 R] >>",
    "<< /Type /Font /Subtype /CIDFontType0 /BaseFont /HeiseiMin-W3 /CIDSystemInfo << /Registry (Adobe) /Ordering (Japan1) /Supplement 6 >> /FontDescriptor 6 0 R /DW 1000 /W [1 95 500] >>",
    "<< /Type /FontDescriptor /FontName /HeiseiMin-W3 /Flags 6 /FontBBox [-123 -257 1001 910] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 718 /StemV 80 >>",
    "<< /Length " + content.length + " >>\nstream\n" + content + "endstream",
  ];
  let pdf = "%PDF-1.7\n",
    xref = "xref\n0 8\n0000000000 65535 f \n";
  objects.forEach((o, i) => {
    xref += String(pdf.length).padStart(10, "0") + " 00000 n \n";
    pdf += i + 1 + " 0 obj\n" + o + "\nendobj\n";
  });
  return (
    pdf +
    xref +
    "trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n" +
    pdf.length +
    "\n%%EOF\n"
  );
}
