-- Elimina disponibilidades duplicadas antes de crear el índice único.
-- Los duplicados son filas idénticas (mismo tutor, día y franja), así que
-- conservar la de menor id no pierde información.
DELETE FROM "tutor_availability" a
USING "tutor_availability" b
WHERE a."tutor_id" = b."tutor_id"
  AND a."day_of_week" = b."day_of_week"
  AND a."time_slot" = b."time_slot"
  AND a."id" > b."id";

-- CreateIndex
CREATE UNIQUE INDEX "tutor_availability_tutor_id_day_of_week_time_slot_key" ON "tutor_availability"("tutor_id", "day_of_week", "time_slot");

-- Elimina cursos de tutor duplicados antes de crear el índice único.
-- Los duplicados son filas idénticas (mismo tutor y curso), así que
-- conservar la de menor id no pierde información.
DELETE FROM "tutor_courses" a
USING "tutor_courses" b
WHERE a."tutor_id" = b."tutor_id"
  AND a."course_id" = b."course_id"
  AND a."id" > b."id";

-- CreateIndex
CREATE UNIQUE INDEX "tutor_courses_tutor_id_course_id_key" ON "tutor_courses"("tutor_id", "course_id");
