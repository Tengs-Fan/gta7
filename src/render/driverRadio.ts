// The tuner shares its little atlas with the silkscreened keys and knobs.
// Keep a single upload per station change, even on the long drives.
import * as THREE from 'three';

const width = 512, height = 256;
const label = '700 60px "Rajdhani", "Noto Sans TC Subset", "PingFang TC", sans-serif';

export class DriverRadio {
  readonly texture: THREE.CanvasTexture;
  private readonly c: CanvasRenderingContext2D;
  private readonly colour: string;
  private station = '';

  constructor(lamp: number) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    this.c = canvas.getContext('2d')!;
    this.colour = new THREE.Color(lamp).getStyle();
    this.keys();
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.name = 'driver-stereo';
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
  }

  private keys(): void {
    const c = this.c;
    c.fillStyle = '#181a1e';
    c.fillRect(0, 160, width, 96);
    c.fillStyle = this.colour;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '700 38px Rajdhani, sans-serif';
    for (let i = 1; i <= 6; i++) c.fillText(String(i), i * 64 + 32, 186);
    for (const dir of [-1, 1]) {
      const x = 256 + 224 * dir;
      c.beginPath();
      c.moveTo(x - dir * 10, 173);
      c.lineTo(x - dir * 10, 195);
      c.lineTo(x + dir * 6, 184);
      c.fill();
      c.fillRect(x + dir * 9 - 2, 173, 4, 22);
    }
    for (const [i, name] of ['A/C', 'AUTO', '°C', 'P', 'R', 'N', 'D', 'S'].entries()) c.fillText(name, i * 64 + 32, 234, 55);
  }

  sync(station: string): void {
    if (station === this.station) return;
    this.station = station;
    this.tune(station);
    // The radio HUD and the tuner use the same lazy-loaded Chinese type.
    if (/[\u4e00-\u9fff]/.test(station) && document.fonts && !document.fonts.check(label, station)) {
      void document.fonts.load(label, station).then(() => {
        if (this.station === station) this.tune(station);
      }, () => {}); // keep the system face
    }
  }

  private tune(station: string): void {
    const c = this.c;
    const parts = /^(.*) (\d+(?:\.\d+)?)( AM)?$/.exec(station);
    const wash = c.createLinearGradient(0, 0, 0, 160);
    wash.addColorStop(0, '#152929');
    wash.addColorStop(0.46, '#08191a');
    wash.addColorStop(1, '#091316');
    c.fillStyle = wash;
    c.fillRect(0, 0, width, 160);
    c.fillStyle = this.colour;
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    if (parts) {
      c.font = '700 48px Rajdhani, sans-serif';
      c.fillText(parts[3] ? 'AM' : 'FM', 17, 50);
      c.font = '700 92px Rajdhani, sans-serif';
      c.fillText(parts[2]!, 108, 52, 246);
      for (let i = 0; i < 5; i++) c.fillRect(379 + i * 23, 63 - i * 11, 15, 11 + i * 11);
      c.font = label;
      c.fillText(parts[1]!, 16, 124, 481);
    } else {
      c.font = label;
      c.textAlign = 'center';
      c.fillText(station, 256, 82, 468);
    }
    c.fillStyle = 'rgba(0, 0, 0, 0.16)';
    for (let i = 0; i < 160; i += 4) c.fillRect(0, i, width, 1);
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.station = '';
    this.texture.dispose();
  }
}
