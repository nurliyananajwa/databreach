import type { IncidentType } from "./incidents";

// The seven breach types folded into four plain groups, for a small chart
// where seven colours would be too many. Never red: red means late.
export const KIND_GROUPS = [
  { key: "mistake", label: "Sent or shared by mistake" },
  { key: "lost", label: "Lost or stolen" },
  { key: "attack", label: "Hacking or malware" },
  { key: "other", label: "Insider misuse or other" },
] as const;
export type KindGroup = (typeof KIND_GROUPS)[number]["key"];

export const KIND_GROUP: Record<IncidentType | string, KindGroup> = {
  wrong_recipient: "mistake", accidental_disclosure: "mistake",
  lost_stolen: "lost",
  unauthorised_access: "attack", malware: "attack",
  insider_misuse: "other", other: "other",
};
