import { z } from "zod";
import { MACRO_CATEGORIES } from "./parsers/category";

/**
 * Lead score 0–100 con dos perfiles:
 *
 *  - Perfil "privacidad" (fallo_privacidad, web_caida): premia el riesgo legal detectado
 *    (n_legales, problemas, rastreadores sin aviso, lentitud) y la contactabilidad.
 *  - Perfil "presencia" (sin_web, solo_red_social): no hay diagnóstico web, así que premia
 *    la contactabilidad, la presencia en redes y el valor de la categoría (argumento: hacerle la web).
 *
 * Cada factor aporta puntos hasta su tope y la suma se normaliza contra el máximo del perfil,
 * de modo que cualquier configuración de pesos produce 0–100.
 *
 * La misma definición genera computeLeadScore() (TS) y buildScoreSql() (recalculo masivo en SQL).
 */

export const LEAD_TYPES = ["fallo_privacidad", "web_caida", "solo_red_social", "sin_web"] as const;
export type LeadType = (typeof LEAD_TYPES)[number];

export const PRESENCE_TYPES: readonly LeadType[] = ["sin_web", "solo_red_social"];

const pts = z.number().min(0).max(100);
const capped = z.object({ perUnit: pts, max: pts });

export const presenceWeightsSchema = z.object({
  hasPhone: pts,
  hasEmail: pts,
  hasSocial: pts,
  hasAddress: pts,
  soloRedSocialBonus: pts,
  highValueMacros: z.array(z.enum(MACRO_CATEGORIES)),
  highValueMacroPoints: pts,
});

export const DEFAULT_PRESENCE_WEIGHTS: z.infer<typeof presenceWeightsSchema> = {
  hasPhone: 30,
  hasEmail: 25,
  hasSocial: 15,
  hasAddress: 5,
  soloRedSocialBonus: 5,
  highValueMacros: ["Salud", "Servicios profesionales", "Finanzas e inmobiliaria", "Belleza y bienestar", "Turismo", "Automoción"],
  highValueMacroPoints: 20,
};

export const scoreWeightsSchema = z.object({
  // Perfil privacidad
  nLegales: capped,
  problems: capped,
  trackersWithoutNotice: capped,
  slowness: z.object({ thresholdSec: z.number().min(0).max(60), perSecond: pts, max: pts }),
  hasEmail: pts,
  hasPhone: pts,
  leadType: z.object({ fallo_privacidad: pts, web_caida: pts, solo_red_social: pts, sin_web: pts }),
  // Perfil presencia (opcional en ajustes antiguos → valores por defecto)
  presence: presenceWeightsSchema.default(DEFAULT_PRESENCE_WEIGHTS),
});

export type ScoreWeights = z.infer<typeof scoreWeightsSchema>;
/** Pesos tal como pueden venir de Ajustes (el perfil presencia es opcional). */
export type ScoreWeightsInput = z.input<typeof scoreWeightsSchema>;
export type PresenceWeights = z.infer<typeof presenceWeightsSchema>;

export const DEFAULT_SCORE_WEIGHTS: ScoreWeights = {
  nLegales: { perUnit: 12, max: 30 },
  problems: { perUnit: 5, max: 20 },
  trackersWithoutNotice: { perUnit: 6, max: 18 },
  slowness: { thresholdSec: 3, perSecond: 2, max: 10 },
  hasEmail: 12,
  hasPhone: 8,
  leadType: { fallo_privacidad: 15, web_caida: 12, solo_red_social: 8, sin_web: 4 },
  presence: DEFAULT_PRESENCE_WEIGHTS,
};

export interface ScoreInput {
  nLegales: number | null;
  problemCount: number;
  trackersWithoutNoticeCount: number;
  loadTimeSec: number | null;
  hasEmail: boolean;
  hasPhone: boolean;
  leadType: LeadType | null;
  /** Solo perfil presencia (opcionales para compatibilidad). */
  hasSocial?: boolean;
  hasAddress?: boolean;
  macro?: string | null;
}

export type ScoreProfile = "privacy" | "presence";

export function profileFor(leadType: LeadType | null): ScoreProfile {
  return leadType && PRESENCE_TYPES.includes(leadType) ? "presence" : "privacy";
}

export function maxPossibleScore(w: ScoreWeights, profile: ScoreProfile = "privacy"): number {
  if (profile === "presence") {
    const p = w.presence;
    return p.hasPhone + p.hasEmail + p.hasSocial + p.hasAddress + p.soloRedSocialBonus + p.highValueMacroPoints;
  }
  return (
    w.nLegales.max + w.problems.max + w.trackersWithoutNotice.max + w.slowness.max + w.hasEmail + w.hasPhone +
    Math.max(...Object.values(w.leadType))
  );
}

export interface ScoreBreakdown {
  score: number;
  profile: ScoreProfile;
  parts: { factor: string; points: number; max: number }[];
}

export function scoreBreakdown(input: ScoreInput, weights: ScoreWeightsInput = DEFAULT_SCORE_WEIGHTS): ScoreBreakdown {
  const w = scoreWeightsSchema.parse(weights);
  const profile = profileFor(input.leadType);
  let parts: ScoreBreakdown["parts"];

  if (profile === "presence") {
    const p = w.presence;
    const highValue = !!input.macro && (p.highValueMacros as string[]).includes(input.macro);
    parts = [
      { factor: "hasPhone", points: input.hasPhone ? p.hasPhone : 0, max: p.hasPhone },
      { factor: "hasEmail", points: input.hasEmail ? p.hasEmail : 0, max: p.hasEmail },
      { factor: "hasSocial", points: input.hasSocial ? p.hasSocial : 0, max: p.hasSocial },
      { factor: "hasAddress", points: input.hasAddress ? p.hasAddress : 0, max: p.hasAddress },
      { factor: "soloRedSocial", points: input.leadType === "solo_red_social" ? p.soloRedSocialBonus : 0, max: p.soloRedSocialBonus },
      { factor: "highValueMacro", points: highValue ? p.highValueMacroPoints : 0, max: p.highValueMacroPoints },
    ];
  } else {
    const slowSec = input.loadTimeSec == null ? 0 : Math.max(0, input.loadTimeSec - w.slowness.thresholdSec);
    parts = [
      { factor: "nLegales", points: Math.min(w.nLegales.max, (input.nLegales ?? 0) * w.nLegales.perUnit), max: w.nLegales.max },
      { factor: "problems", points: Math.min(w.problems.max, input.problemCount * w.problems.perUnit), max: w.problems.max },
      {
        factor: "trackersWithoutNotice",
        points: Math.min(w.trackersWithoutNotice.max, input.trackersWithoutNoticeCount * w.trackersWithoutNotice.perUnit),
        max: w.trackersWithoutNotice.max,
      },
      { factor: "slowness", points: Math.min(w.slowness.max, slowSec * w.slowness.perSecond), max: w.slowness.max },
      { factor: "hasEmail", points: input.hasEmail ? w.hasEmail : 0, max: w.hasEmail },
      { factor: "hasPhone", points: input.hasPhone ? w.hasPhone : 0, max: w.hasPhone },
      { factor: "leadType", points: input.leadType ? w.leadType[input.leadType] : 0, max: Math.max(...Object.values(w.leadType)) },
    ];
  }
  const total = parts.reduce((a, x) => a + x.points, 0);
  const max = maxPossibleScore(w, profile);
  const score = max <= 0 ? 0 : Math.max(0, Math.min(100, Math.round((total / max) * 100)));
  return { score, profile, parts };
}

export function computeLeadScore(input: ScoreInput, w: ScoreWeightsInput = DEFAULT_SCORE_WEIGHTS): number {
  return scoreBreakdown(input, w).score;
}

/** Banda de color para el badge en la UI. */
export function scoreBand(score: number): "hot" | "warm" | "mild" | "cold" {
  if (score >= 70) return "hot";
  if (score >= 45) return "warm";
  if (score >= 25) return "mild";
  return "cold";
}

const n = (x: number) => {
  if (!Number.isFinite(x)) throw new Error("Peso no numérico");
  return x.toString();
};

/**
 * Expresión SQL equivalente a computeLeadScore(), sobre las columnas de `leads`.
 * Solo interpola números y macro-categorías validados por Zod (sin riesgo de inyección).
 */
export function buildScoreSql(weights: ScoreWeightsInput): string {
  const w = scoreWeightsSchema.parse(weights);
  const lt = w.leadType;
  const p = w.presence;
  const maxPriv = maxPossibleScore(w, "privacy");
  const maxPres = maxPossibleScore(w, "presence");

  const privacy =
    maxPriv <= 0
      ? "0"
      : `(
      LEAST(${n(w.nLegales.max)}, COALESCE(n_legales, 0) * ${n(w.nLegales.perUnit)})
    + LEAST(${n(w.problems.max)}, COALESCE(cardinality(problemas), 0) * ${n(w.problems.perUnit)})
    + LEAST(${n(w.trackersWithoutNotice.max)}, COALESCE(cardinality(rastreadores_sin_aviso), 0) * ${n(w.trackersWithoutNotice.perUnit)})
    + LEAST(${n(w.slowness.max)}, GREATEST(0, COALESCE(tiempo_carga, 0) - ${n(w.slowness.thresholdSec)}) * ${n(w.slowness.perSecond)} * (tiempo_carga IS NOT NULL)::int)
    + CASE WHEN email IS NOT NULL THEN ${n(w.hasEmail)} ELSE 0 END
    + CASE WHEN telefono_e164 IS NOT NULL THEN ${n(w.hasPhone)} ELSE 0 END
    + CASE tipo_lead WHEN 'fallo_privacidad' THEN ${n(lt.fallo_privacidad)} WHEN 'web_caida' THEN ${n(lt.web_caida)}
                     WHEN 'solo_red_social' THEN ${n(lt.solo_red_social)} WHEN 'sin_web' THEN ${n(lt.sin_web)} ELSE 0 END
  )::numeric / ${n(maxPriv)} * 100`;

  // Las macros vienen de un enum cerrado sin comillas; se escapan igualmente por seguridad.
  const macros = p.highValueMacros.map((m) => `'${m.replace(/'/g, "''")}'`).join(", ");
  const presence =
    maxPres <= 0
      ? "0"
      : `(
      CASE WHEN telefono_e164 IS NOT NULL THEN ${n(p.hasPhone)} ELSE 0 END
    + CASE WHEN email IS NOT NULL THEN ${n(p.hasEmail)} ELSE 0 END
    + CASE WHEN facebook_url IS NOT NULL OR instagram_url IS NOT NULL THEN ${n(p.hasSocial)} ELSE 0 END
    + CASE WHEN direccion IS NOT NULL THEN ${n(p.hasAddress)} ELSE 0 END
    + CASE WHEN tipo_lead = 'solo_red_social' THEN ${n(p.soloRedSocialBonus)} ELSE 0 END
    + ${macros ? `CASE WHEN macro_categoria IN (${macros}) THEN ${n(p.highValueMacroPoints)} ELSE 0 END` : "0"}
  )::numeric / ${n(maxPres)} * 100`;

  return `GREATEST(0, LEAST(100, ROUND(CASE WHEN tipo_lead IN ('sin_web', 'solo_red_social') THEN ${presence} ELSE ${privacy} END)))::smallint`;
}
