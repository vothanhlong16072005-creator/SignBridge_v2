import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { WebSocket } from "ws";
import { integrationApp, integrationSkip } from "./helpers/integration.mjs";

function connectWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.once("open", () => resolve(ws));
    ws.once("error", reject);
  });
}

function nextMessage(ws) {
  return new Promise(resolve => {
    ws.once("message", data => resolve(JSON.parse(data.toString("utf8"))));
  });
}

test("Live Room enforces invite code, max 2 peers, ephemeral TURN HMAC, single-use WS ticket, event dedup, negotiation order and end",
  { skip: integrationSkip }, async t => {
    const prevTurnUrls = process.env.TURN_URLS;
    const prevTurnSecret = process.env.TURN_SHARED_SECRET;
    process.env.TURN_URLS = "turn:turn.example.test:3478?transport=udp";
    process.env.TURN_SHARED_SECRET = "wave4-super-secret-turn-key";
    t.after(() => {
      if (prevTurnUrls === undefined) delete process.env.TURN_URLS; else process.env.TURN_URLS = prevTurnUrls;
      if (prevTurnSecret === undefined) delete process.env.TURN_SHARED_SECRET; else process.env.TURN_SHARED_SECRET = prevTurnSecret;
    });

    const { account, request } = await integrationApp(t);
    const [host, guest, intruder] = await Promise.all([account(), account(), account()]);

    assert.equal((await request("/rooms", { method: "POST" })).status, 401);
    const room = await host.sdk.createRoom();
    assert.equal(room.status, "waiting");
    assert.ok(room.invite_code.length >= 6);

    // Non-member cannot join without matching invite code
    const wrongJoin = await guest.request(`/rooms/${room.room_id}/join`, { method: "POST", body: { invite_code: "BADCODE1" } });
    assert.equal(wrongJoin.status, 403);
    const nonMemberIce = await guest.request(`/rooms/${room.room_id}/ice-servers`, { method: "POST" });
    assert.equal(nonMemberIce.status, 403);

    const hostJoin = await host.sdk.joinRoom(room.room_id);
    const guestJoin = await guest.sdk.joinRoom(room.room_id, { invite_code: room.invite_code });
    assert.equal(hostJoin.role, "host");
    assert.equal(guestJoin.role, "guest");
    assert.equal(guestJoin.participants.length, 2);

    // 3rd user cannot join a full room
    const thirdJoin = await intruder.request(`/rooms/${room.room_id}/join`, { method: "POST", body: { invite_code: room.invite_code } });
    assert.equal(thirdJoin.status, 409);

    // ICE servers return Cache-Control: no-store and valid HMAC-SHA1 coturn credentials
    const iceResp = await guest.request(`/rooms/${room.room_id}/ice-servers`, { method: "POST" });
    assert.equal(iceResp.status, 200);
    assert.equal(iceResp.headers.get("cache-control"), "no-store");
    const iceJson = await iceResp.json();
    assert.equal(iceJson.ttl_seconds, 300);
    const turnServer = iceJson.ice_servers.find(s => s.username && s.credential);
    assert.ok(turnServer);
    const expectedHmac = createHmac("sha1", process.env.TURN_SHARED_SECRET).update(turnServer.username).digest("base64");
    assert.equal(turnServer.credential, expectedHmac);

    // Connect both peers over WebSocket using single-use tickets
    const hostWs = await connectWs(`${hostJoin.signaling_url}?ticket=${encodeURIComponent(hostJoin.signaling_ticket)}`);
    const guestWs = await connectWs(`${guestJoin.signaling_url}?ticket=${encodeURIComponent(guestJoin.signaling_ticket)}`);
    t.after(() => {
      hostWs.close();
      guestWs.close();
    });

    // Reusing the same single-use ticket is rejected
    await assert.rejects(connectWs(`${guestJoin.signaling_url}?ticket=${encodeURIComponent(guestJoin.signaling_ticket)}`));

    // Offer with active negotiation_id relays once (deduplicating repeated event_id)
    const offerId = randomUUID();
    const negCurrent = randomUUID();
    const negStale = randomUUID();
    const offerMsg = { room_id: room.room_id, event_id: offerId, kind: "offer", negotiation_id: negCurrent, payload: { sdp: "v=0-offer" } };
    const waitOffer = nextMessage(guestWs);
    hostWs.send(JSON.stringify(offerMsg));
    hostWs.send(JSON.stringify(offerMsg)); // duplicate event_id ignored
    const receivedOffer = await waitOffer;
    assert.equal(receivedOffer.event_id, offerId);
    assert.equal(receivedOffer.kind, "offer");

    // Stale negotiation_id answer must be dropped; matching negotiation_id must relay
    const waitAnswer = nextMessage(hostWs);
    guestWs.send(JSON.stringify({
      room_id: room.room_id, event_id: randomUUID(), kind: "answer", negotiation_id: negStale, payload: { sdp: "stale" },
    }));
    guestWs.send(JSON.stringify({
      room_id: room.room_id, event_id: randomUUID(), kind: "answer", negotiation_id: negCurrent, payload: { sdp: "fresh" },
    }));
    const receivedAnswer = await waitAnswer;
    assert.equal(receivedAnswer.negotiation_id, negCurrent);
    assert.deepEqual(receivedAnswer.payload, { sdp: "fresh" });

    // End room broadcasts leave and prevents new joins / ice requests
    const waitLeave = nextMessage(guestWs);
    const ended = await host.sdk.endRoom(room.room_id);
    assert.equal(ended.status, "ended");
    const leaveEvent = await waitLeave;
    assert.equal(leaveEvent.kind, "leave");
    await once(guestWs, "close");

    assert.equal((await guest.request(`/rooms/${room.room_id}/ice-servers`, { method: "POST" })).status, 410);
  });

