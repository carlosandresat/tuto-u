-- La disponibilidad pasa de bloques de 2 horas a horas sueltas.
--
-- Hasta ahora cada fila de "tutor_availability" cubría "time_slot" y la hora
-- siguiente; desde esta versión cubre solo "time_slot". Para que nadie pierda
-- horas, esta migración añade a cada fila la segunda hora que ya cubría. El
-- horario de cada tutor queda igual que antes. No borra ni modifica ninguna fila.
--
-- - Los horarios están en UTC: después de las 23 viene la hora 0 del día
--   siguiente, y después del sábado (6), el domingo (0).
-- - Si la segunda hora ya estaba declarada, ON CONFLICT la deja como está.
-- - Solo se añaden horas que la app ofrece: de 08:00 a 24:00 en Ecuador, es
--   decir, de 13 a 23 y de 0 a 4 en UTC.
--
-- Debe ejecutarse UNA sola vez: una segunda vez alargaría otra hora cada franja.
-- Es una única sentencia, así que se aplica entera o no se aplica, y no lee las
-- filas que ella misma inserta. No cambia el esquema.
INSERT INTO "tutor_availability" ("tutor_id", "day_of_week", "time_slot")
SELECT "tutor_id", "next_hour" / 24, "next_hour" % 24
FROM (
  SELECT "tutor_id", ("day_of_week" * 24 + "time_slot" + 1) % 168 AS "next_hour"
  FROM "tutor_availability"
) AS "second_hours"
WHERE "next_hour" % 24 >= 13 OR "next_hour" % 24 <= 4
ON CONFLICT ("tutor_id", "day_of_week", "time_slot") DO NOTHING;
