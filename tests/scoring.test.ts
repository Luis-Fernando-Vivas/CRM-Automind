import { describe, expect, it } from "vitest";
import {
  buildScoreSql,
  computeLeadScore,
  DEFAULT_SCORE_WEIGHTS,
  maxPossibleScore,
  scoreBand,
  scoreBreakdown,
  type ScoreInput,
} from "@/lib/scoring";

const base: ScoreInput = {
  nLegales: null,
  problemCount: 0,
  trackersWithoutNoticeCount: 0,
  loadTimeSec: null,
  hasEmail: false,
  hasPhone: false,
  leadType: "web_caida",
};

describe("lead score", () => {
  it("lead mínimo de perfil privacidad (sin contacto) es frío", () => {
    const s = computeLeadScore(base);
    expect(s).toBeGreaterThanOrEqual(0);
    expect(s).toBeLessThan(25);
    expect(scoreBand(s)).toBe("cold");
  });

  it("lead con todos los factores al máximo = 100", () => {
    const s = computeLeadScore({
      nLegales: 5, problemCount: 6, trackersWithoutNoticeCount: 5, loadTimeSec: 30,
      hasEmail: true, hasPhone: true, leadType: "fallo_privacidad",
    });
    expect(s).toBe(100);
  });

  it("caso real: dentista con 2 problemas legales, GA + Meta Pixel sin aviso, 6.1 s", () => {
    const input: ScoreInput = {
      nLegales: 2, problemCount: 3, trackersWithoutNoticeCount: 2, loadTimeSec: 6.1,
      hasEmail: true, hasPhone: true, leadType: "fallo_privacidad",
    };
    const { score, parts } = scoreBreakdown(input);
    // 24 + 15 + 12 + 6.2 + 12 + 8 + 15 = 92.2 / 113 → 82
    expect(parts.find((p) => p.factor === "slowness")?.points).toBeCloseTo(6.2);
    expect(score).toBe(82);
    expect(scoreBand(score)).toBe("hot");
  });

  it("cada factor suma de forma monótona", () => {
    const a = computeLeadScore(base);
    const b = computeLeadScore({ ...base, hasEmail: true });
    const c = computeLeadScore({ ...base, hasEmail: true, hasPhone: true });
    const d = computeLeadScore({ ...base, hasEmail: true, hasPhone: true, leadType: "fallo_privacidad", nLegales: 1 });
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(b);
    expect(d).toBeGreaterThan(c);
  });

  it("respeta los topes por factor", () => {
    const one = scoreBreakdown({ ...base, nLegales: 2 }).parts.find((p) => p.factor === "nLegales")!;
    const many = scoreBreakdown({ ...base, nLegales: 50 }).parts.find((p) => p.factor === "nLegales")!;
    expect(one.points).toBe(24);
    expect(many.points).toBe(DEFAULT_SCORE_WEIGHTS.nLegales.max);
  });

  it("la lentitud solo puntúa por encima del umbral", () => {
    const fast = scoreBreakdown({ ...base, loadTimeSec: 2 }).parts.find((p) => p.factor === "slowness")!;
    expect(fast.points).toBe(0);
  });

  it("pesos personalizados siempre normalizan a 0–100", () => {
    const w = { ...DEFAULT_SCORE_WEIGHTS, hasEmail: 80, hasPhone: 0 };
    const s = computeLeadScore({ ...base, hasEmail: true, leadType: null }, w);
    expect(s).toBe(Math.round((80 / maxPossibleScore(w)) * 100));
    const zero = {
      nLegales: { perUnit: 0, max: 0 }, problems: { perUnit: 0, max: 0 }, trackersWithoutNotice: { perUnit: 0, max: 0 },
      slowness: { thresholdSec: 0, perSecond: 0, max: 0 }, hasEmail: 0, hasPhone: 0,
      leadType: { fallo_privacidad: 0, web_caida: 0, solo_red_social: 0, sin_web: 0 },
    };
    expect(computeLeadScore(base, zero)).toBe(0);
  });

  it("buildScoreSql solo admite números validados", () => {
    const sql = buildScoreSql(DEFAULT_SCORE_WEIGHTS);
    expect(sql).toContain("n_legales");
    expect(sql).toContain("/ 113");
    expect(() => buildScoreSql({ ...DEFAULT_SCORE_WEIGHTS, hasEmail: "1; DROP TABLE leads" as unknown as number })).toThrow();
  });
});

describe("perfil presencia (sin_web / solo_red_social)", () => {
  const pres = { ...base, leadType: "sin_web" as const };

  it("usa el perfil de presencia para leads sin web", () => {
    expect(scoreBreakdown(pres).profile).toBe("presence");
    expect(scoreBreakdown({ ...pres, leadType: "fallo_privacidad" }).profile).toBe("privacy");
  });

  it("dentista sin web con teléfono, email y dirección es caliente", () => {
    const s = computeLeadScore({ ...pres, hasPhone: true, hasEmail: true, hasAddress: true, macro: "Salud" });
    // 30 + 25 + 5 + 20 = 80 / 100
    expect(s).toBe(80);
    expect(scoreBand(s)).toBe("hot");
  });

  it("restaurante sin web y sin contacto es frío", () => {
    expect(computeLeadScore({ ...pres, hasAddress: true, macro: "Restaurantes" })).toBe(5);
  });

  it("solo red social suma presencia y bonus", () => {
    const s = computeLeadScore({ ...pres, leadType: "solo_red_social", hasSocial: true, hasPhone: true });
    expect(s).toBe(50);
  });

  it("ajustes antiguos sin perfil presencia reciben los valores por defecto", () => {
    const { presence: _omit, ...legacy } = DEFAULT_SCORE_WEIGHTS;
    expect(computeLeadScore({ ...pres, hasPhone: true }, legacy as never)).toBe(30);
  });

  it("el SQL incluye ambos perfiles", () => {
    const sql = buildScoreSql(DEFAULT_SCORE_WEIGHTS);
    expect(sql).toContain("tipo_lead IN ('sin_web', 'solo_red_social')");
    expect(sql).toContain("'Salud'");
  });
});
