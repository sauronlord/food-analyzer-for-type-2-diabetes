// Barcode and QR scanning that works on iOS Safari and Android Chrome.
// Android Chrome: native BarcodeDetector (fast, hardware). iOS Safari and others: ZXing on canvas frames.
// Camera needs HTTPS (or localhost) and a tap to start, which is why start() is only called from a button.

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "qr_code", "code_128", "code_39", "itf", "data_matrix"];
let zxingReady;

function loadZXing() {
  if (window.ZXing) return Promise.resolve(window.ZXing);
  if (!zxingReady) zxingReady = new Promise((ok, fail) => {
    const s = document.createElement("script");
    s.src = "vendor/zxing-library-0.21.3.min.js"; s.async = true;
    s.onload = () => (window.ZXing ? ok(window.ZXing) : fail(new Error("Scanner library failed")));
    s.onerror = () => { zxingReady = null; fail(new Error("Scanner library could not load")); };
    document.head.appendChild(s);
  });
  return zxingReady;
}

async function nativeDetector() {
  if (!("BarcodeDetector" in window)) return null;
  try {
    const sup = await window.BarcodeDetector.getSupportedFormats();
    const f = FORMATS.filter((x) => sup.includes(x));
    return f.length ? new window.BarcodeDetector({ formats: f }) : null;
  } catch { return null; }
}

function zxingReader(Z) {
  const hints = new Map();
  const F = Z.BarcodeFormat;
  hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.QR_CODE, F.CODE_128, F.CODE_39, F.ITF, F.DATA_MATRIX]);
  hints.set(Z.DecodeHintType.TRY_HARDER, true);
  const r = new Z.MultiFormatReader(); r.setHints(hints); return r;
}
function zxingDecode(Z, reader, canvas) {
  try {
    const src = new Z.HTMLCanvasElementLuminanceSource(canvas);
    const res = reader.decodeWithState(new Z.BinaryBitmap(new Z.HybridBinarizer(src)));
    return { text: res.getText(), format: Z.BarcodeFormat[res.getBarcodeFormat()] || "" };
  } catch { return null; } finally { reader.reset(); }
}

export const cameraSupport = () => {
  if (!window.isSecureContext) return "This page is not on HTTPS, so the browser blocks the camera. Use the photo option below, or open the site over HTTPS.";
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return "This browser does not give web pages camera access here. Use the photo option below.";
  return "";
};

export class Scanner {
  constructor(video, onResult, onStatus) {
    this.video = video; this.onResult = onResult; this.onStatus = onStatus || (() => {});
    this.stream = null; this.running = false; this.canvas = document.createElement("canvas");
    this.ctx = this.canvas.getContext("2d", { willReadFrequently: true });
  }
  async start(deviceId) {
    const why = cameraSupport(); if (why) throw new Error(why);
    this.stop();
    const constraints = { audio: false, video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } };
    try { this.stream = await navigator.mediaDevices.getUserMedia(constraints); }
    catch (e) {
      if (e.name === "NotAllowedError" || e.name === "SecurityError") throw new Error("Camera permission was blocked. Allow camera for this site in your browser settings, or use the photo option.");
      if (e.name === "NotFoundError" || e.name === "OverconstrainedError") throw new Error("No camera found on this device.");
      throw new Error("Could not start the camera (" + e.name + ").");
    }
    const v = this.video;
    v.setAttribute("playsinline", ""); v.setAttribute("muted", ""); v.muted = true; v.autoplay = true;
    v.srcObject = this.stream;
    await v.play().catch(() => {});
    this.track = this.stream.getVideoTracks()[0];
    this.detector = await nativeDetector();
    if (!this.detector) { this.onStatus("Loading scanner…"); this.Z = await loadZXing(); this.reader = zxingReader(this.Z); }
    this.running = true; this.onStatus("Point at a barcode or QR code");
    this.loop();
    return this;
  }
  get torchSupported() {
    try { return !!(this.track && this.track.getCapabilities && this.track.getCapabilities().torch); } catch { return false; }
  }
  async torch(on) { try { await this.track.applyConstraints({ advanced: [{ torch: on }] }); return true; } catch { return false; } }
  async cameras() {
    try { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput"); } catch { return []; }
  }
  stop() {
    this.running = false; clearTimeout(this.timer);
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    this.stream = null; if (this.video) this.video.srcObject = null;
  }
  async loop() {
    if (!this.running) return;
    const v = this.video;
    if (v.readyState >= 2 && v.videoWidth) {
      let hit = null;
      if (this.detector) {
        try { const r = await this.detector.detect(v); if (r && r.length) hit = { text: r[0].rawValue, format: r[0].format }; } catch { /* keep trying */ }
      } else {
        // decode the centre band, where the on-screen frame is; alternate full frame for QR codes
        const w = v.videoWidth, h = v.videoHeight; this.flip = !this.flip;
        const sw = this.flip ? w : Math.round(w * 0.8), sh = this.flip ? h : Math.round(h * 0.5);
        const scale = Math.min(1, 960 / sw);
        this.canvas.width = Math.round(sw * scale); this.canvas.height = Math.round(sh * scale);
        this.ctx.drawImage(v, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, this.canvas.width, this.canvas.height);
        hit = zxingDecode(this.Z, this.reader, this.canvas);
      }
      if (hit && hit.text) { this.stop(); try { navigator.vibrate && navigator.vibrate(60); } catch { /* ignore */ } this.onResult(hit); return; }
    }
    this.timer = setTimeout(() => this.loop(), this.detector ? 120 : 160);
  }
}

// Decode a still photo (works everywhere, including where live camera is blocked).
export async function decodeImageFile(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error("Could not read that image")); i.src = url; });
    const det = await nativeDetector();
    if (det) { try { const r = await det.detect(img); if (r.length) return { text: r[0].rawValue, format: r[0].format }; } catch { /* fall through */ } }
    const Z = await loadZXing(); const reader = zxingReader(Z);
    const c = document.createElement("canvas"); const ctx = c.getContext("2d", { willReadFrequently: true });
    for (const max of [1600, 1000, 2400]) {
      for (const rot of [0, 90]) {
        const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
        c.width = rot ? h : w; c.height = rot ? w : h;
        ctx.save(); if (rot) { ctx.translate(h, 0); ctx.rotate(Math.PI / 2); } ctx.drawImage(img, 0, 0, w, h); ctx.restore();
        const r = zxingDecode(Z, reader, c); if (r) return r;
      }
    }
    return null;
  } finally { URL.revokeObjectURL(url); }
}

export async function lookupProduct(code) {
  const fields = "code,product_name,product_name_en,brands,quantity,image_front_small_url,nutriments,ingredients_text,ingredients_text_en,nova_group,nutriscore_grade,categories_tags,serving_size,serving_quantity,nutrition_data_per";
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 9000);
  try {
    const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${fields}`, { signal: ctl.signal });
    if (res.status === 404) return { notFound: true };
    if (!res.ok) throw new Error("Lookup failed (" + res.status + ")");
    const j = await res.json();
    if (!j || j.status === 0 || !j.product) return { notFound: true };
    return { product: j.product };
  } finally { clearTimeout(t); }
}
