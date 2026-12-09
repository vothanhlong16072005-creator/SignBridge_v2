import { randomBytes } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { Injectable, type OnApplicationShutdown, type OnModuleInit } from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";
import type { ExpressAdapter } from "@nestjs/platform-express";
import { signalingEventSchema, type RoomRole, type SignalingEvent } from "@signbridge/shared-domain";
import { WebSocket, WebSocketServer } from "ws";

interface TicketEntry {
  room_id: string;
  user_id: string;
  role: RoomRole;
  expires_at_ms: number;
}

interface RoomSocket {
  ws: WebSocket;
  user_id: string;
  role: RoomRole;
}

interface RoomChannelState {
  peers: Set<RoomSocket>;
  seenEvents: Set<string>;
  latestNegotiationId: string | null;
}

const WS_PATH_PATTERN = /^\/api\/v1\/rooms\/(?:[0-9a-f-]+\/)?ws\/?$/i;
const TICKET_TTL_MS = 60_000;
const MAX_SIGNALING_MESSAGE_BYTES = 64 * 1024;
const MAX_SEEN_EVENTS = 500;

@Injectable()
export class SignalingGateway implements OnModuleInit, OnApplicationShutdown {
  private readonly tickets = new Map<string, TicketEntry>();
  private readonly rooms = new Map<string, RoomChannelState>();
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: MAX_SIGNALING_MESSAGE_BYTES });
  private upgradeHandler: ((req: IncomingMessage, socket: Duplex, head: Buffer) => void) | null = null;
  private attachedServer: { removeListener: (ev: string, fn: (...args: any[]) => void) => void } | null = null;

  constructor(private readonly adapterHost: HttpAdapterHost<ExpressAdapter>) {}

  onModuleInit(): void {
    const server = this.adapterHost.httpAdapter?.getHttpServer();
    if (!server || typeof server.on !== "function" || this.upgradeHandler) return;
    this.upgradeHandler = (req, socket, head) => {
      this.handleUpgrade(req, socket, head);
    };
    server.on("upgrade", this.upgradeHandler);
    this.attachedServer = server;
  }

  onApplicationShutdown(): void {
    if (this.attachedServer && this.upgradeHandler) {
      this.attachedServer.removeListener("upgrade", this.upgradeHandler);
    }
    this.upgradeHandler = null;
    this.attachedServer = null;
    for (const room of this.rooms.values()) {
      for (const peer of room.peers) {
        try {
          peer.ws.terminate();
        } catch {
          // ignore close errors during shutdown
        }
      }
      room.peers.clear();
    }
    this.rooms.clear();
    this.tickets.clear();
    this.wss.close();
  }

  issueTicket(room_id: string, user_id: string, role: RoomRole, now = Date.now()): string {
    for (const [key, entry] of this.tickets) {
      if (entry.expires_at_ms <= now) this.tickets.delete(key);
    }
    const ticket = randomBytes(24).toString("base64url");
    this.tickets.set(ticket, { room_id, user_id, role, expires_at_ms: now + TICKET_TTL_MS });
    return ticket;
  }

  notifyRoomEnded(room_id: string): void {
    const room = this.rooms.get(room_id);
    if (!room) return;
    const leaveEvent: SignalingEvent = {
      room_id,
      event_id: crypto.randomUUID(),
      kind: "leave",
    };
    const serialized = JSON.stringify(leaveEvent);
    for (const peer of [...room.peers]) {
      try {
        if (peer.ws.readyState === WebSocket.OPEN) {
          peer.ws.send(serialized);
        }
        peer.ws.close(1000, "Room ended");
      } catch {
        // ignore closed sockets
      }
    }
    this.rooms.delete(room_id);
  }

  private handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (!WS_PATH_PATTERN.test(url.pathname)) {
      socket.write("HTTP/1.1 404 Not Found\r\n\r\n");
      socket.destroy();
      return;
    }
    const ticket = url.searchParams.get("ticket");
    const entry = ticket ? this.tickets.get(ticket) : undefined;
    if (ticket) this.tickets.delete(ticket);
    if (!entry || entry.expires_at_ms <= Date.now()) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
      return;
    }

    this.wss.handleUpgrade(req, socket, head, ws => {
      this.registerPeer(entry, ws);
    });
  }

  private registerPeer(entry: TicketEntry, ws: WebSocket): void {
    let state = this.rooms.get(entry.room_id);
    if (!state) {
      state = { peers: new Set(), seenEvents: new Set(), latestNegotiationId: null };
      this.rooms.set(entry.room_id, state);
    }
    // Replace prior socket for the same user on reconnect within the same room.
    for (const existing of [...state.peers]) {
      if (existing.user_id === entry.user_id) {
        state.peers.delete(existing);
        try {
          existing.ws.close(1000, "Superseded connection");
        } catch {
          // ignore
        }
      }
    }

    const peer: RoomSocket = { ws, user_id: entry.user_id, role: entry.role };
    state.peers.add(peer);

    ws.on("message", data => {
      this.handleMessage(entry.room_id, peer, data);
    });
    ws.on("close", () => {
      const current = this.rooms.get(entry.room_id);
      if (!current) return;
      current.peers.delete(peer);
      if (current.peers.size === 0) {
        this.rooms.delete(entry.room_id);
      }
    });
  }

  private handleMessage(roomId: string, sender: RoomSocket, rawData: unknown): void {
    const state = this.rooms.get(roomId);
    if (!state) return;
    let parsedJson: unknown;
    try {
      const text = typeof rawData === "string" ? rawData : Buffer.isBuffer(rawData) ? rawData.toString("utf8") : "";
      parsedJson = JSON.parse(text);
    } catch {
      sender.ws.close(1003, "Invalid JSON");
      return;
    }

    const parsed = signalingEventSchema.safeParse(parsedJson);
    if (!parsed.success || parsed.data.room_id !== roomId) {
      sender.ws.close(1008, "Invalid signaling event");
      return;
    }

    const event = parsed.data;
    if (state.seenEvents.has(event.event_id)) {
      return;
    }
    state.seenEvents.add(event.event_id);
    if (state.seenEvents.size > MAX_SEEN_EVENTS) {
      const first = state.seenEvents.values().next().value;
      if (first) state.seenEvents.delete(first);
    }

    if (event.kind === "offer" || event.kind === "stream_reset") {
      if (event.negotiation_id) {
        state.latestNegotiationId = event.negotiation_id;
      }
    } else if ((event.kind === "answer" || event.kind === "ice_candidate") && event.negotiation_id) {
      if (state.latestNegotiationId && event.negotiation_id !== state.latestNegotiationId) {
        return;
      }
    }

    const payload = JSON.stringify(event);
    for (const peer of state.peers) {
      if (peer !== sender && peer.ws.readyState === WebSocket.OPEN) {
        peer.ws.send(payload);
      }
    }
  }
}

