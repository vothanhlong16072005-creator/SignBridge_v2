import type { Database } from "../auth/database.js";

export async function purgeExpired(db: Database, cutoff = new Date()) {
  const [requests, consents, rooms] = await db.$transaction([
    db.reverseRequest.deleteMany({ where: { expires_at: { lte: cutoff } } }),
    db.userConsent.deleteMany({ where: { purge_at: { lte: cutoff } } }),
    db.room.deleteMany({ where: { expires_at: { lte: cutoff } } }),
  ]);
  return { requests: requests.count, consents: consents.count, rooms: rooms.count };
}
