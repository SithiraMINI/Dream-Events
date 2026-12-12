// QR codes for tickets (rendered as SVG, no network needed).
import qrcode from "qrcode-generator";

export function qrSvg(text, { margin = 2 } = {}) {
  const qr = qrcode(0, "M");
  qr.addData(String(text));
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin, scalable: true });
}
