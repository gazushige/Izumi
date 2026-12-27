import { describe, expect, it } from "vitest";
import { mulberry32, pickWeighted, resolveCost } from "../../server/services/gacha";

describe("gacha pure logic", () => {
  describe("mulberry32", () => {
    it("is deterministic for the same seed", () => {
      const a = mulberry32(123456);
      const b = mulberry32(123456);
      const seqA = [a(), a(), a(), a(), a()];
      const seqB = [b(), b(), b(), b(), b()];
      expect(seqA).toEqual(seqB);
      for (const n of seqA) {
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThan(1);
      }
    });

    it("produces different sequences for different seeds", () => {
      const a = mulberry32(1);
      const b = mulberry32(2);
      expect([a(), a(), a()]).not.toEqual([b(), b(), b()]);
    });
  });

  describe("pickWeighted", () => {
    it("picks the only item when there is one", () => {
      const rnd = mulberry32(42);
      const picked = pickWeighted([{ itemId: "sword", quantity: 1, weight: 10 }], rnd);
      expect(picked.itemId).toBe("sword");
    });

    it("respects weights over many draws (deterministic seed)", () => {
      const items = [
        { itemId: "common", quantity: 1, weight: 90 },
        { itemId: "rare", quantity: 1, weight: 10 },
      ];
      const rnd = mulberry32(0xdeadbeef);
      const counts: Record<string, number> = { common: 0, rare: 0 };
      const total = 1000;
      for (let i = 0; i < total; i++) {
        counts[pickWeighted(items, rnd).itemId]++;
      }
      // Rough bounds: common should dominate clearly.
      expect(counts.common).toBeGreaterThan(800);
      expect(counts.rare).toBeGreaterThan(20);
      expect(counts.common + counts.rare).toBe(total);
    });

    it("throws when there are no positive weights", () => {
      expect(() => pickWeighted([{ itemId: "x", quantity: 1, weight: 0 }], () => 0)).toThrow(
        "bundle has no positive weight items",
      );
    });
  });

  describe("resolveCost", () => {
    const baseGacha = {
      singleCost: 100,
      multiCosts: JSON.stringify([
        { count: 10, cost: 900 },
        { count: 5, cost: 450 },
      ]),
    } as any;

    it("returns singleCost for pullCount=1", () => {
      expect(resolveCost(baseGacha, 1)).toBe(100);
    });

    it("returns matching multi cost option", () => {
      expect(resolveCost(baseGacha, 10)).toBe(900);
      expect(resolveCost(baseGacha, 5)).toBe(450);
    });

    it("rejects unsupported pullCount", () => {
      expect(() => resolveCost(baseGacha, 3)).toThrow("unsupported pullCount for this gacha");
    });

    it("rejects invalid pullCount", () => {
      expect(() => resolveCost(baseGacha, 0)).toThrow("invalid pullCount");
      expect(() => resolveCost(baseGacha, -1)).toThrow("invalid pullCount");
      expect(() => resolveCost(baseGacha, 1.5)).toThrow("invalid pullCount");
    });
  });
});
