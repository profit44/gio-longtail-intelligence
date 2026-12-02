export type ClaimKind = "FACT" | "ESTIMATE" | "OPINION";
export interface SourceRef { endpoint: string; via: string; fetchedAt: string; stale?: boolean }
export interface Claim { kind: ClaimKind; text: string; source?: SourceRef }
export interface ScoreComponent { key: string; label: string; weight: number; value: number | null; points: number; evidence: string; missing?: boolean }
export interface Score { score: number; components: ScoreComponent[]; method: string }
