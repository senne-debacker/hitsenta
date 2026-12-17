// Takes square photos for the cover shoot. Everything is redrawn onto a small
// canvas, which also strips location and other data out of the file.
const SIZE = 520;

function square(source, w, h, mirror) {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const g = c.getContext('2d'), side = Math.min(w, h);
  if (mirror) { g.translate(SIZE, 0); g.scale(-1, 1); }
  g.drawImage(source, (w - side) / 2, (h - side) / 2, side, side, 0, 0, SIZE, SIZE);
  let q = 0.78, out = c.toDataURL('image/jpeg', q);
  while (out.length > 260000 && q > 0.3) out = c.toDataURL('image/jpeg', (q -= 0.12));
  return out;
}

export class Camera {
  constructor(video) { this.video = video; this.facing = 'environment'; }

  static get supported() { return !!navigator.mediaDevices?.getUserMedia; }

  async start() {
    this.stop();
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: this.facing, width: { ideal: 1280 }, height: { ideal: 1280 } } });
    const real = this.stream.getVideoTracks()[0]?.getSettings?.().facingMode;
    this.mirror = real ? real === 'user' : this.facing === 'user' || !matchMedia('(pointer: coarse)').matches;
    this.video.srcObject = this.stream;
    this.video.classList.toggle('mirror', this.mirror);
    await this.video.play();
  }

  async flip() { this.facing = this.facing === 'user' ? 'environment' : 'user'; await this.start(); }

  snap() { return square(this.video, this.video.videoWidth, this.video.videoHeight, this.mirror); }

  stop() { this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; this.video.srcObject = null; }

  static async fromFile(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return square(img, img.naturalWidth, img.naturalHeight, false);
    } finally { URL.revokeObjectURL(url); }
  }
}
