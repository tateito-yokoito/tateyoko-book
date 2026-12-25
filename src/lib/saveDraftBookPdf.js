export default function saveDraftBookPdf(pdf) {
  if (Object.prototype.toString.call(pdf) !== "[object Blob]" || pdf.type !== "application/pdf" || !pdf.size) {
    throw new Error("PDFを作成できませんでした。");
  }
  const objectUrl = URL.createObjectURL(pdf);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = "たて糸♾️よこ糸BOOK-校正用-入稿不可.pdf";
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
  }
}
