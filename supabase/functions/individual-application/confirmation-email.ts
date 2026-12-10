import { formatIndividualApplicationDeadline } from "../_shared/individualApplicationDeadline.js";

type Bank = { name: string; branch: string; account: string; holder: string };
type Confirmation = {
  format: "branded-v1" | "branded-v2";
  name: string;
  companyName?: string;
  receptionNumber?: string;
  items: { label: string; amount: number }[];
  total: number;
  dueDate: string;
  bank: Bank | null;
  receiptUrl: string;
  logoUrl: string;
  contact: string;
  test: boolean;
};

const yen = (value: number) => `${value.toLocaleString("ja-JP")}円`;
const escapedCharacters: Record<string, string> = {
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
};
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => escapedCharacters[character]);

export function confirmationEmail({ format, name, companyName, receptionNumber, items, total, dueDate, bank, receiptUrl, logoUrl, contact, test }: Confirmation) {
  const revised = format === "branded-v2";
  const subject = `${test ? "【TEST】" : ""}【たて糸♾️よこ糸】お申込みありがとうございます｜お申込み完了と、お支払いのご案内`;
  const intro = [
    "このたびは、たて糸♾️よこ糸 BOOKにお申し込みいただき、誠にありがとうございます。",
    "大切な人生の歩みや想いを、ご家族や未来へつなぐお手伝いができることを、心より嬉しく思います。",
    revised
      ? "お申込みを承諾いたしました。\nお申込み内容とお支払いについて、以下のとおりご案内いたします。"
      : "お申込みを承諾いたしましたので、以下のとおりご案内いたします。",
  ];
  const paymentDetails = [
    ...(companyName ? [["契約名義", companyName]] : []),
    ["お支払い方法", bank ? "銀行振込" : "クレジットカード"],
    ["お支払い期限", formatIndividualApplicationDeadline(dueDate).replace(/\s*([日月火水木金土])曜日$/, "（$1）")],
  ];
  const bankDetails = bank && [
    ["お振込金額", yen(total)],
    ["金融機関", bank.name],
    ["支店", bank.branch],
    ["口座種別・番号", bank.account],
    ["口座名義", bank.holder],
  ];
  const paymentGuide = bank
    ? (revised ? "お申込みの控えは、以下のボタンからご確認いただけます。"
      : "詳しいお申込み内容とお振込先は、以下のボタンからもご確認いただけます。")
    : "お申込み時点ではカード決済は完了していません。支払期限までに、以下のボタンからお手続きください。";
  const contractNotice = "本メールがお客様に届いた時点で、ご契約が成立いたします。";
  const closing = [
    "ご不明な点がございましたら、お気軽にお問い合わせください。",
    "今後とも、どうぞよろしくお願いいたします。",
  ];
  const testNotice = "TEST用のメールです。実際のお支払いは不要です。";
  const buttonLabel = revised
    ? (bank ? "お申込みの控えを確認する" : "お申込み内容・お支払い手続き")
    : "お申込み内容・お支払いのご案内";
  const signature = revised ? ["たて糸♾️よこ糸", "家族の人生は、人生を照らす。", "", "運営会社：株式会社ソルトライト"]
    : ["たて糸♾️よこ糸", "家族の人生を、家族のチカラに。", "運営　株式会社ＳａｌｔＬｉｇｈｔ"];
  const contactLabel = revised ? "お問い合わせ：" : "お問い合わせ　";
  const greeting = companyName ? `${companyName}\n${name} 様` : `${name} 様`;
  const asLines = (pairs: string[][]) => pairs.map(([label, value]) => `${label}　${value}`).join("\n");
  const text = [
    ...(test ? [testNotice] : []),
    greeting, ...intro,
    ["お申込み内容", ...(receptionNumber ? [`受付番号　${receptionNumber}`] : []), ...items.map(({ label, amount }) => `${label}\n${yen(amount)}`),
      `お支払い合計（税込）　${yen(total)}`, asLines(paymentDetails)].join("\n\n"),
    ...(bankDetails ? [`お振込先\n${asLines(bankDetails)}\n銀行振込手数料はお客様のご負担となります。`] : []),
    paymentGuide, `${buttonLabel}\n${receiptUrl}`, contractNotice, ...closing, [...signature, `${contactLabel}${contact}`].join("\n"),
  ].join("\n\n");

  const paragraph = (value: string) =>
    `<p style="margin:0 0 16px;line-height:1.75">${escapeHtml(value).replaceAll("\n", "<br>")}</p>`;
  const heading = (value: string) =>
    `<h2 style="margin:0 0 12px;font-size:18px;line-height:1.5">${escapeHtml(value)}</h2>`;
  const detailRows = (pairs: string[][]) => pairs.map(([label, value]) =>
    `<p style="margin:6px 0;line-height:1.65"><strong>${escapeHtml(label)}</strong>　${escapeHtml(value)}</p>`).join("");
  const panel = "padding:16px;background:#f5f5ef;border:1px solid #dbe2d7;border-radius:12px";
  const html = `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;background:#f6f5ef">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f6f5ef">
    <tr><td align="center" style="padding:16px 12px">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fffefa;border:1px solid #e3e4da;border-radius:16px;color:#24483a;font:16px/1.65 -apple-system,BlinkMacSystemFont,'Hiragino Sans',Meiryo,sans-serif">
        <tr><td style="padding:22px">
          <p style="margin:0 0 20px;font-size:18px;font-weight:bold">
            <img src="${escapeHtml(logoUrl)}" width="34" height="34" alt="" style="vertical-align:middle;margin-right:8px">たて糸♾️よこ糸 BOOK
          </p>
          ${test ? paragraph(testNotice) : ""}
          ${revised ? "" : '<h1 style="margin:0 0 18px;font-size:23px;line-height:1.45">お申込みありがとうございます</h1>'}
          ${paragraph(greeting)}
          ${intro.map(paragraph).join("")}
          <div style="${panel};margin:20px 0">
            ${heading("お申込み内容")}${receptionNumber ? detailRows([["受付番号", receptionNumber]]) : ""}
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
              ${items.map(({ label, amount }) => `<tr>
                <td style="padding:8px 6px 8px 0;border-bottom:1px solid #dbe2d7;line-height:1.5">${escapeHtml(label)}</td>
                <td align="right" style="padding:8px 0;border-bottom:1px solid #dbe2d7;white-space:nowrap">${yen(amount)}</td>
              </tr>`).join("")}
              <tr><td style="padding:12px 6px 8px 0;font-weight:bold">お支払い合計（税込）</td>
                <td align="right" style="padding:12px 0 8px;font-size:23px;font-weight:bold;white-space:nowrap">${yen(total)}</td></tr>
            </table>
            ${detailRows(paymentDetails)}
          </div>
          ${bankDetails ? `<div style="${panel};margin:0 0 20px">
            ${heading("お振込先")}${detailRows(bankDetails)}
            <p style="margin:10px 0 0;font-size:15px">銀行振込手数料はお客様のご負担となります。</p>
          </div>` : ""}
          ${paragraph(paymentGuide)}
          <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 22px">
            <tr><td bgcolor="#24483a" style="border-radius:10px">
              <a href="${escapeHtml(receiptUrl)}" style="display:block;padding:13px 16px;color:#ffffff;font-weight:bold;text-align:center;text-decoration:none">${buttonLabel}</a>
            </td></tr>
          </table>
          ${revised ? `<p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#52645a">${contractNotice}</p>` : paragraph(contractNotice)}${closing.map(paragraph).join("")}
          <p style="margin:22px 0 0;padding-top:14px;border-top:1px solid #dbe2d7;font-size:15px">
            ${signature.join("<br>")}<br>${contactLabel}<a href="mailto:${escapeHtml(contact)}" style="color:#24483a">${escapeHtml(contact)}</a>
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
  return { subject, text, html };
}
