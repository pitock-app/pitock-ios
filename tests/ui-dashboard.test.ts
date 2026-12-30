import { describe, expect, it } from "vitest";
import { monotonePath } from "../src/ui/ticks";

describe("monotonePath", () => {
  it("passa per i punti senza sovraelongazioni", () => {
    const d = monotonePath([[0, 0], [3, 3], [6, 3], [9, 0]]);
    const numbers = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
    const ys = numbers.filter((_, i) => i % 2 === 1);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ys)).toBeLessThanOrEqual(3);
    expect(d.startsWith("M 0 0 C ")).toBe(true);
    expect(d.endsWith(" 9 0")).toBe(true);
  });
  it("con due punti è una retta", () => {
    expect(monotonePath([[0, 0], [3, 3]])).toBe("M 0 0 C 1 1 2 2 3 3");
  });
});
