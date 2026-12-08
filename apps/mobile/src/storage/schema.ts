export const OFFLINE_SCHEMA_SQL = `
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS active_packs (
  firebase_uid TEXT NOT NULL,
  pack_id TEXT NOT NULL,
  active_revision INTEGER NOT NULL,
  pack_dir_uri TEXT NOT NULL,
  model_version TEXT NOT NULL,
  model_uri TEXT,
  labels_uri TEXT,
  manifest_json TEXT NOT NULL,
  activated_at TEXT NOT NULL,
  PRIMARY KEY (firebase_uid, pack_id)
);

CREATE TABLE IF NOT EXISTS cached_lessons (
  firebase_uid TEXT NOT NULL,
  lesson_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  pack_id TEXT NOT NULL,
  title TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (firebase_uid, lesson_id, revision)
);

CREATE TABLE IF NOT EXISTS cached_signs (
  firebase_uid TEXT NOT NULL,
  sign_id TEXT NOT NULL,
  content_revision INTEGER NOT NULL,
  gloss TEXT NOT NULL,
  meaning_vi TEXT NOT NULL,
  topic TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  local_video_uri TEXT,
  local_poster_uri TEXT,
  PRIMARY KEY (firebase_uid, sign_id)
);

CREATE TABLE IF NOT EXISTS lesson_progress (
  firebase_uid TEXT NOT NULL,
  lesson_id TEXT NOT NULL,
  locked_revision INTEGER NOT NULL,
  current_position INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('in_progress', 'completed')),
  updated_at TEXT NOT NULL,
  dirty INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (firebase_uid, lesson_id)
);

CREATE TABLE IF NOT EXISTS attempt_outbox (
  attempt_id TEXT NOT NULL,
  firebase_uid TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending', 'sent', 'rejected')),
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (firebase_uid, attempt_id)
);

CREATE INDEX IF NOT EXISTS idx_outbox_uid_status
  ON attempt_outbox (firebase_uid, status, created_at);

CREATE TABLE IF NOT EXISTS cached_consents (
  firebase_uid TEXT NOT NULL,
  purpose TEXT NOT NULL,
  scope_key TEXT NOT NULL,
  granted INTEGER NOT NULL,
  terms_version TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  dirty INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (firebase_uid, purpose, scope_key)
);
`;

