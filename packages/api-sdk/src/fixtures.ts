import type { z } from "zod";
import type { signDetail } from "./contracts.js";

export const MOCK_BASE_URL = "https://signbridge.test/api/v1";
export const PILOT_LESSON_ID = "e49fce12-bc78-440f-ae45-410dd37e3666";
export const PILOT_PACK_ID = "9c9b2aa8-3a33-4779-8da1-42ff618a0e77";
export const MOCK_MODEL = "wave0-pilot";
const vocabulary = [
  ["apple","táo","food"],["bird","chim","animals"],["book","sách","daily"],
  ["cat","mèo","animals"],["dog","chó","animals"],["drink","uống","daily"],
  ["eat","ăn","daily"],["fish","cá","animals"],["milk","sữa","food"],["water","nước","food"],
] as const;
export const pilotSigns: readonly z.infer<typeof signDetail>[] = vocabulary.map(([gloss,meaning_vi,topic],index) => ({
  id: "ab000000-0000-4000-8000-" + String(index + 1).padStart(12,"0"),
  gloss, meaning_vi, topic, poster_url: null, practice_available: true, content_revision: 1,
  instructions_vi: "Dữ liệu thử nghiệm cho giao diện.", media: [], variants: [],
}));
