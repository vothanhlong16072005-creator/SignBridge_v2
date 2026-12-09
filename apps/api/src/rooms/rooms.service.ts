import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { contracts } from "@signbridge/api-sdk";
import { z } from "zod";
import { Database } from "../auth/database.js";
import type { UserId } from "../auth/identity.js";
import { readConfig } from "../config.js";
import { ApiError } from "../http/api-error.js";
import { SignalingGateway } from "./signaling.gateway.js";

const ROOM_TTL_MS = 30 * 60_000;
const TURN_TTL_SECONDS = 300;

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function generateInviteCode(): string {
  return randomBytes(4).toString("hex").toUpperCase();
}

function safeHashEqual(expectedHex: string, candidate: string): boolean {
  const expectedBuf = Buffer.from(expectedHex, "hex");
  const candidateBuf = Buffer.from(sha256Hex(candidate.trim().toUpperCase()), "hex");
  if (expectedBuf.length !== candidateBuf.length) return false;
  return timingSafeEqual(expectedBuf, candidateBuf);
}

@Injectable()
export class RoomsService {
  constructor(private readonly db: Database, private readonly signaling: SignalingGateway) {}

  async createRoom(user_id: UserId) {
    const now = new Date();
    const expires_at = new Date(now.getTime() + ROOM_TTL_MS);
    const invite_code = generateInviteCode();
    const invite_code_hash = sha256Hex(invite_code);

    const room = await this.db.$transaction(async tx => {
      const created = await tx.room.create({
        data: {
          host_id: user_id,
          invite_code_hash,
          status: "waiting",
          created_at: now,
          expires_at,
        },
      });
      await tx.roomMember.create({
        data: {
          room_id: created.id,
          user_id,
          role: "host",
          joined_at: now,
        },
      });
      return created;
    });

    return {
      room_id: room.id,
      invite_code,
      host_id: room.host_id,
      status: room.status,
      created_at: room.created_at.toISOString(),
      expires_at: room.expires_at.toISOString(),
    };
  }

  async joinRoom(user_id: UserId, roomId: string, body: unknown, requestOrigin: string) {
    if (!z.uuid().safeParse(roomId).success) throw new ApiError(404, "NOT_FOUND", "Unknown room");
    const parsed = contracts.roomJoinInput.safeParse(body ?? {});
    if (!parsed.success) throw new ApiError(422, "INVALID_REQUEST", "Invalid room join payload");

    const now = new Date();
    const joined = await this.db.$transaction(async tx => {
      const rows = await tx.$queryRaw<
        { id: string; status: "waiting" | "active" | "ended"; expires_at: Date; invite_code_hash: string }[]
      >`SELECT id, status, expires_at, invite_code_hash FROM rooms WHERE id = ${roomId}::uuid FOR UPDATE`;
      const room = rows[0];
      if (!room) throw new ApiError(404, "NOT_FOUND", "Unknown room");
      if (room.status === "ended") throw new ApiError(410, "ROOM_ENDED", "Room has already ended");
      if (room.expires_at.getTime() <= now.getTime()) throw new ApiError(410, "ROOM_EXPIRED", "Room has expired");

      const members = await tx.roomMember.findMany({
        where: { room_id: roomId },
        orderBy: { joined_at: "asc" },
      });
      let currentMember = members.find(member => member.user_id === user_id);
      if (!currentMember) {
        if (members.length >= 2) {
          throw new ApiError(409, "ROOM_FULL", "Room already has two participants");
        }
        const providedCode = parsed.data.invite_code;
        if (!providedCode || !safeHashEqual(room.invite_code_hash, providedCode)) {
          throw new ApiError(403, "INVALID_INVITE", "Invalid room invite code");
        }
        currentMember = await tx.roomMember.create({
          data: { room_id: roomId, user_id, role: "guest", joined_at: now },
        });
        members.push(currentMember);
        if (room.status === "waiting") {
          await tx.room.update({ where: { id: roomId }, data: { status: "active" } });
        }
      }

      return {
        room_id: room.id,
        role: currentMember.role,
        expires_at: room.expires_at.toISOString(),
        participants: members.map(member => ({
          user_id: member.user_id,
          role: member.role,
          joined_at: member.joined_at.toISOString(),
        })),
      };
    });

    const ticket = this.signaling.issueTicket(joined.room_id, user_id, joined.role, now.getTime());
    const config = readConfig();
    const base = config.SIGNALING_PUBLIC_BASE_URL || requestOrigin;
    const wsBase = base.replace(/^http/i, "ws").replace(/\/$/, "");
    const signaling_url = `${wsBase}/api/v1/rooms/ws`;

    return {
      room_id: joined.room_id,
      role: joined.role,
      participants: joined.participants,
      signaling_url,
      signaling_ticket: ticket,
      expires_at: joined.expires_at,
    };
  }

  async issueIceServers(user_id: UserId, roomId: string) {
    if (!z.uuid().safeParse(roomId).success) throw new ApiError(404, "NOT_FOUND", "Unknown room");
    const room = await this.db.room.findUnique({
      where: { id: roomId },
      include: { members: { where: { user_id } } },
    });
    if (!room) throw new ApiError(404, "NOT_FOUND", "Unknown room");
    if (room.status === "ended") throw new ApiError(410, "ROOM_ENDED", "Room has already ended");
    if (room.expires_at.getTime() <= Date.now()) throw new ApiError(410, "ROOM_EXPIRED", "Room has expired");
    if (room.members.length === 0) throw new ApiError(403, "FORBIDDEN", "Only room participants may request ICE servers");

    const config = readConfig();
    const ice_servers: { urls: string[]; username?: string; credential?: string }[] = [];
    if (config.STUN_URLS.length > 0) {
      ice_servers.push({ urls: config.STUN_URLS });
    }
    const expiresAtMs = Date.now() + TURN_TTL_SECONDS * 1000;
    if (config.TURN_URLS.length > 0 && config.TURN_SHARED_SECRET.length > 0) {
      const unixExpiry = Math.floor(expiresAtMs / 1000);
      const nonce = randomBytes(6).toString("hex");
      const username = `${unixExpiry}:${nonce}`;
      const credential = createHmac("sha1", config.TURN_SHARED_SECRET).update(username).digest("base64");
      ice_servers.push({ urls: config.TURN_URLS, username, credential });
    }

    return {
      ice_servers,
      ttl_seconds: TURN_TTL_SECONDS,
      expires_at: new Date(expiresAtMs).toISOString(),
    };
  }

  async endRoom(user_id: UserId, roomId: string) {
    if (!z.uuid().safeParse(roomId).success) throw new ApiError(404, "NOT_FOUND", "Unknown room");
    const now = new Date();
    const ended = await this.db.$transaction(async tx => {
      const room = await tx.room.findUnique({
        where: { id: roomId },
        include: { members: { where: { user_id } } },
      });
      if (!room) throw new ApiError(404, "NOT_FOUND", "Unknown room");
      if (room.members.length === 0) throw new ApiError(403, "FORBIDDEN", "Only room participants may end the room");
      if (room.status === "ended" && room.ended_at) return room;
      return tx.room.update({
        where: { id: roomId },
        data: { status: "ended", ended_at: now },
      });
    });

    this.signaling.notifyRoomEnded(ended.id);
    return {
      room_id: ended.id,
      status: "ended" as const,
      ended_at: (ended.ended_at ?? now).toISOString(),
    };
  }
}

