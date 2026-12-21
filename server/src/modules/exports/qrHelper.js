import QRCode from 'qrcode';

export async function generateQrBuffer(url, width = 320) {
  return QRCode.toBuffer(url, {
    type: 'png',
    width,
    margin: 2,
    color: { dark: '#0F172A', light: '#FFFFFF' },
    errorCorrectionLevel: 'M',
  });
}

export async function generateQrDataUrl(url, width = 280) {
  return QRCode.toDataURL(url, {
    width,
    margin: 2,
    color: { dark: '#0F172A', light: '#FFFFFF' },
  });
}
