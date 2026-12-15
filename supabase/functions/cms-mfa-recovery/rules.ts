export function freshTotp(claims: { aal?: string; amr?: Array<{ method?: string; timestamp?: number }> }, now: number) {
  return claims.aal === "aal2" && Array.isArray(claims.amr) &&
    claims.amr.some(x => x.method === "totp" && typeof x.timestamp === "number" && Number.isFinite(x.timestamp) &&
     x.timestamp <= now + 5 && now - x.timestamp <= 300)
}
export const validAgentTarget = (actorId:string, targetId:string, active:boolean, role:string) =>
  targetId !== actorId && active === true && role === "agent";
