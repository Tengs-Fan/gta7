import { describe, expect, it } from "vitest";
import { EAST_ELM, FOOTPRINT, onEastElm } from "../../src/world/eastElm";
import { localX, localZ, toWorld } from "../../src/world/frame";
import { shopDoors } from "../../src/world/shopDoors";
import { mapPlaces } from "../../src/ui/cityMap";
import { makeSim, teleport, world } from "./helpers";

describe("East Elm on the Lakefront", () => {
  const w = world();
  it("keeps the deli, the hospital approach and the street between its two rows", () => {
    expect(w.eastElm.size).toBe(10);
    expect(mapPlaces(w).some((p) => p.text === EAST_ELM)).toBe(true);
    expect(w.places.behind("354:N:0")).toBeTruthy();
    const hospital = w.layout.pois.find((p) => p.kind === "hospital")!;
    expect(w.isFree(hospital.x, hospital.z, 0.36)).toBe(true);
    const doors = shopDoors(w);
    for (const [key, front] of w.eastElm) {
      const f = front.frame;
      expect(onEastElm(w.layout, f.x, f.z)).toBe(true);
      expect(w.places.behind(key)).toBeFalsy();
      expect(
        doors.some(
          (d) =>
            Math.abs(localZ(f, d.x, d.z)) < 0.1 &&
            Math.abs(localX(f, d.x, d.z)) < front.width / 2,
        ),
      ).toBe(false);
      for (const [kind, x] of front.stands) {
        const centre = toWorld(f, x, FOOTPRINT[kind][1] / 2 + 0.13);
        expect(w.isFree(centre.x, centre.z, 0.2), front.name).toBe(false);
        const path = toWorld(f, x, 2.1);
        expect(w.isFree(path.x, path.z, 0.36), front.name).toBe(true);
        expect(w.isOnRoad(path.x, path.z)).toBe(false);
      }
    }
  });

  it("serves a free meal once a day per player, only when hurt", () => {
    const sim = makeSim();
    const counter = sim.interactions.markers.find((m) => m.kind === "kitchen")!;
    expect(w.isFree(counter.x, counter.z, 0.36)).toBe(true);
    teleport(sim, counter.x, counter.z);
    const p = sim.player;
    sim.interactions.interact();
    p.health = 30;
    expect(sim.interactions.prompt()).toMatch(/free hot meal/);
    sim.interactions.interact();
    expect(p.health).toBe(70);
    sim.interactions.interact();
    expect(p.health).toBe(70);
    const other = sim.addPlayer(counter.x, counter.z);
    other.character.health = 10;
    sim.interactions.interact(other);
    expect(other.character.health).toBe(50);
    sim.clock.advance(24);
    sim.interactions.interact();
    expect(p.health).toBe(p.maxHealth);
  });

  it("places residents by the walls, clear of the shelters", () => {
    const sim = makeSim({ ambient: true, streetCrime: true });
    teleport(sim, 222, -162);
    sim.populate();
    const residents = sim.characters.filter(
      (c) =>
        !c.removed &&
        onEastElm(w.layout, c.pos.x, c.pos.z) &&
        (c.act === "lean" || c.act === "smoke"),
    );
    expect(residents.length).toBeGreaterThanOrEqual(3);
    for (const c of residents)
      expect(w.isFree(c.pos.x, c.pos.z, 0.33)).toBe(true);
  });
});
