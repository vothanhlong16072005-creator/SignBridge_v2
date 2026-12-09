import assert from "node:assert/strict";
import test from "node:test";
import {
  attemptSchema, consentScopeMatches, mergeProgress, permissionForRole,
  canonicalAttempt, replayAttempts, mediaSchema, consentSchema,
  consentIsActive, roleSchema, progressSchema, savedSignSchema,
  signalingEventSchema, subtitleEventSchema
} from "../dist/index.js";

const sign = "94c97545-abba-4b36-bf1a-f46811e9c1c1";
const lesson = "e49fce12-bc78-440f-ae45-410dd37e3666";
const pilot = (index, overrides = {}) => ({
  attempt_id: "c134a010-72b9-4134-88fd-" + index.toString().padStart(12, "0"),
  sign_id: sign, lesson_id: lesson, lesson_revision: 1,
  skill: "expressive", outcome: "matched", assisted: false,
  occurred_at: "2026-12-05T08:31:00Z", model_version: "pilot-01", ...overrides
});

test("lesson and revision are required together, including explicit nulls for dictionary practice", () => {
  assert.ok(attemptSchema.safeParse(pilot(1)).success);
  assert.ok(attemptSchema.safeParse(pilot(1,{lesson_id:null,lesson_revision:null})).success);
  for (const attrs of [{lesson_id:null},{lesson_revision:null},{lesson_revision:undefined},{lesson_id:undefined},{lesson_revision:0},{user_id:sign}]) {
    assert.equal(attemptSchema.safeParse(pilot(1,attrs)).success,false);
  }
});

test("replaying one account's events is deterministic with retries and out-of-order delivery", () => {
  const a = pilot(1);
  const b = pilot(2,{occurred_at:"2026-12-06T08:31:00Z"});
  const c = pilot(3,{skill:"receptive",model_version:null,assisted:true});
  assert.deepEqual(replayAttempts([b,a,a,c]), replayAttempts([a,b,c]));
  const state = replayAttempts([b,a,a,c]);
  assert.equal(state.xp,25);
  assert.equal(state.reviews.find(x=>x.skill==="expressive").interval_days,6);
  assert.equal(state.reviews.find(x=>x.skill==="receptive").interval_days,1);
  assert.equal(state.reviews.find(x=>x.skill==="expressive").due_at,"2026-12-12T08:31:00.000Z");
  assert.throws(()=>replayAttempts([a,{...a,assisted:true}]),/conflicting/i);
});

test("canonical payload ignores key order, optional model version and UTC representation", () => {
  const a = pilot(1,{model_version:null});
  const b = Object.fromEntries(Object.entries(a).reverse());
  delete b.model_version;
  b.occurred_at = "2026-12-05T08:31:00.000Z";
  assert.equal(canonicalAttempt(a),canonicalAttempt(b));
});

test("insufficient signal and skipping have no learning effect; errors reset only the relevant skill", () => {
  assert.deepEqual(replayAttempts([pilot(1,{outcome:"skipped"}),pilot(2,{outcome:"insufficient_signal"})]),{xp:0,reviews:[]});
  const state = replayAttempts([pilot(2,{outcome:"incorrect"}),pilot(1)]);
  assert.equal(state.xp,10);
  assert.equal(state.reviews[0].repetitions,0);
  assert.equal(state.reviews[0].interval_days,1);
});

test("SM-2 intervals advance using previous ease and UTC timestamps across DST", () => {
  const three = replayAttempts([1,2,3].map(i=>pilot(i,{occurred_at:"2026-03-0"+(5+i)+"T10:00:00Z"})));
  const [card] = three.reviews;
  assert.equal(card.interval_days,16);
  assert.equal(card.due_at,"2026-03-24T10:00:00.000Z");
});

test("SM-2 caps intervals at 36,500 days and resets on incorrect attempt", () => {
  const streak = Array.from({ length: 30 }, (_, i) =>
    pilot(i + 1, { occurred_at: `2026-01-${String((i % 28) + 1).padStart(2, "0")}T10:00:00Z` })
  );
  const capped = replayAttempts(streak);
  assert.equal(capped.reviews[0].repetitions, 30);
  assert.equal(capped.reviews[0].interval_days, 36_500);
  assert.ok(Number.isFinite(Date.parse(capped.reviews[0].due_at)));
  const reset = replayAttempts([...streak, pilot(31, { occurred_at: "2026-02-01T10:00:00Z", outcome: "incorrect" })]);
  assert.equal(reset.reviews[0].repetitions, 0);
  assert.equal(reset.reviews[0].interval_days, 1);
});

test("role mapping and drafts preserve separation of review", () => {
  assert.equal(roleSchema.safeParse("staff").success,false);
  assert.equal(permissionForRole("editor","publish"),false);
  assert.equal(permissionForRole("reviewer","edit"),false);
  assert.equal(permissionForRole("admin","publish"),true);
  assert.equal(permissionForRole("learner","edit"),false);
});

test("progress remains monotonic and locked to revision", () => {
  const start={locked_revision:1,current_position:1,status:"in_progress"};
  const done={...start,current_position:3,status:"completed"};
  assert.deepEqual(mergeProgress(done,start,3),done);
  assert.deepEqual(mergeProgress(null,done,3),done);
  assert.throws(()=>mergeProgress(start,{...start,locked_revision:2},3),/revision/i);
  assert.throws(()=>mergeProgress(start,{...done,current_position:2},3),/position/i);
  assert.throws(()=>mergeProgress(done,{...start,current_position:3},3),/position/i);
  assert.equal(progressSchema.safeParse({...start,current_position:-1}).success,false);
});

test("app consent scopes, expiry, revocation and terms are independent", () => {
  assert.equal(consentScopeMatches("camera","account"),false);
  assert.equal(consentScopeMatches("camera",lesson),true);
  assert.equal(consentScopeMatches("reverse_landmarks",lesson),false);
  assert.equal(consentScopeMatches("training_contribution","account"),true);
  assert.ok(consentSchema.safeParse({scope_key:"account",granted:false,terms_version:"v1"}).success);
  const record={purpose:"reverse_landmarks",scope_key:"account",terms_version:"v1",granted_at:"2026-01-01T00:00:00Z",revoked_at:null,expires_at:"2027-01-01T00:00:00Z"};
  const query={purpose:record.purpose,scope_key:"account",terms_version:"v1",at:"2026-12-05T00:00:00Z"};
  assert.ok(consentIsActive(record,query));
  assert.equal(consentIsActive(record,{...query,purpose:"training_contribution"}),false);
  assert.equal(consentIsActive(record,{...query,terms_version:"v2"}),false);
  assert.equal(consentIsActive(record,{...query,at:record.expires_at}),false);
  assert.equal(consentIsActive({...record,revoked_at:query.at},query),false);
});

test("retains distinct media kind, variant and saved-sign identity", () => {
  assert.ok(savedSignSchema.safeParse({sign_id:sign,saved_at:"2026-12-05T00:00:00Z"}).success);
  assert.ok(mediaSchema.safeParse({kind:"video",variant_label:"default",is_primary:true,object_key:"signs/water.mp4",source:"pilot",rights_scope:"internal"}).success);
  assert.equal(mediaSchema.safeParse({kind:"audio"}).success,false);
});

test("validates Wave 4 Live Room signaling and monotonic sequence_id subtitle events", () => {
  const room = "9c9b2aa8-3a33-4779-8da1-42ff618a0e77";
  const event = "c134a010-72b9-4134-88fd-000000000001";
  assert.ok(signalingEventSchema.safeParse({
    room_id: room, event_id: event, kind: "offer", negotiation_id: "neg-1", payload: { sdp: "v=0" },
  }).success);
  assert.ok(subtitleEventSchema.safeParse({
    type: "subtitle", room_id: room, stream_id: event, sender_id: sign,
    sequence_id: 1, source: "sign_recognition", text: "WATER", is_final: true, created_at: "2026-12-09T00:00:00Z",
  }).success);
  assert.equal(subtitleEventSchema.safeParse({
    type: "subtitle", room_id: room, stream_id: event, sender_id: sign,
    sequence_id: 0, source: "stt", text: "bad", is_final: false, created_at: "2026-12-09T00:00:00Z",
  }).success, false);
});
