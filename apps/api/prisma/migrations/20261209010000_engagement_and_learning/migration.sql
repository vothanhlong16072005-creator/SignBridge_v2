BEGIN;

CREATE TABLE "user_saved_lessons" (
    "user_id" UUID NOT NULL,
    "lesson_id" UUID NOT NULL,
    "saved_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_saved_lessons_pkey" PRIMARY KEY ("user_id","lesson_id")
);

CREATE INDEX "user_saved_lessons_user_id_saved_at_lesson_id_idx"
    ON "user_saved_lessons"("user_id", "saved_at" DESC, "lesson_id");

CREATE TABLE "user_learning_profiles" (
    "user_id" UUID NOT NULL,
    "daily_goal_xp" INTEGER NOT NULL DEFAULT 30,
    "level" TEXT NOT NULL DEFAULT 'beginner',
    "preferred_topics" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "placement_score" INTEGER,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_learning_profiles_pkey" PRIMARY KEY ("user_id")
);

ALTER TABLE "user_saved_lessons"
    ADD CONSTRAINT "user_saved_lessons_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "user_saved_lessons"
    ADD CONSTRAINT "user_saved_lessons_lesson_id_fkey"
    FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "user_learning_profiles"
    ADD CONSTRAINT "user_learning_profiles_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;

