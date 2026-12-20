import { describe, it, expect } from "vitest";
import {
  buildWatermarkFilters,
  resolveWatermark,
  resolveWatermarkFont,
  resolveWatermarkModel,
  resolveWatermarkPosition,
  sanitizeWatermarkText,
} from "../watermark";

describe("watermark settings", () => {
  it("has no filters when the creator leaves the text empty", () => {
    expect(buildWatermarkFilters({ watermarkText: "   " }, 1080, 1920)).toEqual([]);
  });

  it("falls back to safe defaults for unknown values", () => {
    const settings = resolveWatermark({ watermarkText: "BD", watermarkFont: "Comic", watermarkModel: "x", watermarkPosition: "middle" });
    expect(settings.font.name).toBe("Geist");
    expect(settings.model).toBe("model1");
    expect(settings.position).toBe("top-left");
    expect(settings.size).toBe(3);
    expect(settings.opacity).toBe(65);
    expect(settings.margin).toBe(2);
    expect(resolveWatermarkModel("model3")).toBe("model3");
    expect(resolveWatermarkPosition("bottom-right")).toBe("bottom-right");
    expect(resolveWatermarkFont("DejaVu Serif").ffmpegFile).toBe("bd-dejavu-serif.ttf");
  });

  it("clamps size, opacity and margin to the supported ranges", () => {
    const settings = resolveWatermark({ watermarkText: "BD", watermarkSize: 99, watermarkOpacity: 1, watermarkMargin: -4 });
    expect(settings.size).toBe(8);
    expect(settings.opacity).toBe(10);
    expect(settings.margin).toBe(1);
  });

  it("draws model 2 with a plate and model 3 with a signature shadow", () => {
    const [model2] = buildWatermarkFilters({ watermarkText: "Studio", watermarkModel: "model2" }, 1080, 1920);
    expect(model2).toContain("box=1");
    const [model3] = buildWatermarkFilters({ watermarkText: "Studio", watermarkModel: "model3" }, 1080, 1920);
    expect(model3).toContain("shadowcolor=black@0.55");
  });

  it("keeps control characters out of the text and limits its length", () => {
    expect(sanitizeWatermarkText("a\u0000b")).toBe("a b");
    expect(sanitizeWatermarkText("x".repeat(80))).toHaveLength(40);
  });
});
