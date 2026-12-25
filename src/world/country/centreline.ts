/**
 * Builds a centre line from its start on a heading (facing (sin h, cos h)): straight on to a point, or round an arc
 * that turns the heading by `deg` degrees (positive turns left: south towards east, west towards south) in `steps`
 * equal chords. The vertices are kept to the millimetre, so an arc's end meets the straight after it exactly.
 */
export class Centreline {
  readonly pts: number[];
  readonly radii: number[] = [];
  private h: number;

  constructor(x: number, z: number, heading: number) {
    this.pts = [x, z];
    this.h = heading;
  }

  to(x: number, z: number): this {
    const [px, pz] = this.last();
    this.h = Math.atan2(x - px, z - pz);
    this.pts.push(x, z);
    this.radii.push(Infinity);
    return this;
  }

  arc(r: number, deg: number, steps: number): this {
    const [x0, z0] = this.last();
    const h0 = this.h;
    const turn = (deg * Math.PI) / 180;
    const k = Math.sign(deg) / r;
    for (let i = 1; i <= steps; i++) {
      const h = h0 + (turn * i) / steps;
      this.pts.push(mm(x0 + (Math.cos(h0) - Math.cos(h)) / k), mm(z0 + (Math.sin(h) - Math.sin(h0)) / k));
      this.radii.push(r);
    }
    this.h = h0 + turn;
    return this;
  }

  /**
   * Rounds the corner at (x, z) on the way on to (nx, nz): straight on to where an arc of radius r that touches both legs
   * begins, then round it in equal chords of 20-30 m turning 10 degrees or less each. The corner's legs must be long enough
   * for its tangents (r tan(turn / 2) each).
   */
  corner(x: number, z: number, r: number, nx: number, nz: number): this {
    const [px, pz] = this.last();
    const h0 = Math.atan2(x - px, z - pz);
    const out = Math.atan2(nx - x, nz - z) - h0;
    const turn = Math.atan2(Math.sin(out), Math.cos(out));
    const t = r * Math.tan(Math.abs(turn) / 2);
    this.to(mm(x - Math.sin(h0) * t), mm(z - Math.cos(h0) * t));
    return this.arc(r, (turn * 180) / Math.PI, Math.max(Math.ceil((Math.abs(turn) * 18) / Math.PI), Math.ceil((r * Math.abs(turn)) / 30)));
  }

  private last(): [number, number] {
    return [this.pts[this.pts.length - 2]!, this.pts[this.pts.length - 1]!];
  }
}

const mm = (v: number) => Math.round(v * 1000) / 1000;
