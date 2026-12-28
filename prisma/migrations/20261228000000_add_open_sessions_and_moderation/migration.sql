-- Tutorías abiertas, cierre de reportes, suspensiones y motivo de cancelación.
-- Solo agrega tablas y columnas, y permite `session_reports.session_id` nulo:
-- el código desplegado antes de esta migración sigue funcionando con ella.

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "suspended_at" TIMESTAMP(3),
ADD COLUMN     "suspended_until" TIMESTAMP(3),
ADD COLUMN     "suspension_reason" TEXT;

-- AlterTable
ALTER TABLE "individual_sessions" ADD COLUMN     "cancel_reason" TEXT;

-- AlterTable
ALTER TABLE "session_reports" ADD COLUMN     "admin_notes" TEXT,
ADD COLUMN     "open_participant_id" INTEGER,
ADD COLUMN     "resolved_at" TIMESTAMP(3),
ADD COLUMN     "resolved_by_id" TEXT,
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'open',
ALTER COLUMN "session_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "open_sessions" (
    "id" SERIAL NOT NULL,
    "tutor_id" TEXT NOT NULL,
    "course_id" INTEGER NOT NULL,
    "starts_at" TIMESTAMP(3) NOT NULL,
    "duration" SMALLINT NOT NULL,
    "price" DECIMAL(5,2) NOT NULL,
    "capacity" SMALLINT NOT NULL,
    "topic" TEXT NOT NULL,
    "online" BOOLEAN NOT NULL,
    "place" TEXT,
    "meeting_url" TEXT,
    "status" TEXT NOT NULL DEFAULT 'published',
    "canceled_at" TIMESTAMP(3),
    "cancel_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "open_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "open_session_participants" (
    "id" SERIAL NOT NULL,
    "open_session_id" INTEGER NOT NULL,
    "student_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'joined',
    "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "left_at" TIMESTAMP(3),
    "student_rating" DECIMAL(2,1),
    "student_comment" TEXT,
    "tutor_rating" DECIMAL(2,1),
    "tutor_comment" TEXT,

    CONSTRAINT "open_session_participants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "open_session_dismissals" (
    "user_id" TEXT NOT NULL,
    "open_session_id" INTEGER NOT NULL,

    CONSTRAINT "open_session_dismissals_pkey" PRIMARY KEY ("user_id","open_session_id")
);

-- CreateIndex
CREATE INDEX "open_sessions_tutor_id_starts_at_idx" ON "open_sessions"("tutor_id", "starts_at");

-- CreateIndex
CREATE INDEX "open_sessions_course_id_starts_at_idx" ON "open_sessions"("course_id", "starts_at");

-- CreateIndex
CREATE INDEX "open_session_participants_student_id_joined_at_idx" ON "open_session_participants"("student_id", "joined_at");

-- CreateIndex
CREATE UNIQUE INDEX "open_session_participants_open_session_id_student_id_key" ON "open_session_participants"("open_session_id", "student_id");

-- CreateIndex
CREATE INDEX "session_reports_open_participant_id_idx" ON "session_reports"("open_participant_id");

-- AddForeignKey
ALTER TABLE "open_sessions" ADD CONSTRAINT "open_sessions_tutor_id_fkey" FOREIGN KEY ("tutor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "open_sessions" ADD CONSTRAINT "open_sessions_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "open_session_participants" ADD CONSTRAINT "open_session_participants_open_session_id_fkey" FOREIGN KEY ("open_session_id") REFERENCES "open_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "open_session_participants" ADD CONSTRAINT "open_session_participants_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "open_session_dismissals" ADD CONSTRAINT "open_session_dismissals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "open_session_dismissals" ADD CONSTRAINT "open_session_dismissals_open_session_id_fkey" FOREIGN KEY ("open_session_id") REFERENCES "open_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_reports" ADD CONSTRAINT "session_reports_open_participant_id_fkey" FOREIGN KEY ("open_participant_id") REFERENCES "open_session_participants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_reports" ADD CONSTRAINT "session_reports_resolved_by_id_fkey" FOREIGN KEY ("resolved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Prisma no declara CHECK en el esquema: estos solo viven aquí.

-- Un reporte es de una tutoría individual o de una inscripción, nunca de ambas.
ALTER TABLE "session_reports" ADD CONSTRAINT "session_reports_one_origin_check" CHECK (num_nonnulls("session_id", "open_participant_id") = 1);
ALTER TABLE "session_reports" ADD CONSTRAINT "session_reports_status_check" CHECK ("status" IN ('open', 'resolved', 'dismissed'));

ALTER TABLE "open_sessions" ADD CONSTRAINT "open_sessions_status_check" CHECK ("status" IN ('published', 'canceled'));
ALTER TABLE "open_sessions" ADD CONSTRAINT "open_sessions_capacity_check" CHECK ("capacity" >= 2);
ALTER TABLE "open_sessions" ADD CONSTRAINT "open_sessions_price_check" CHECK ("price" >= 0);
ALTER TABLE "open_sessions" ADD CONSTRAINT "open_sessions_duration_check" CHECK ("duration" > 0);

ALTER TABLE "open_session_participants" ADD CONSTRAINT "open_session_participants_status_check" CHECK ("status" IN ('joined', 'left'));
