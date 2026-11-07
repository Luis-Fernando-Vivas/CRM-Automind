/**
 * Movimiento de la interfaz: una sola curva y pocas duraciones.
 * Sin muelles ni rebotes; solo transform y opacity.
 */
export const EASE = [0.22, 1, 0.36, 1] as const;

export const motionFast = { duration: 0.16, ease: EASE };
export const motionMenu = { duration: 0.2, ease: EASE };
export const motionEnter = { duration: 0.36, ease: EASE };
