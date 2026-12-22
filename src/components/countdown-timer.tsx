"use client";
import { useSyncExternalStore } from "react";
import { APP_TIME_ZONE_LABEL } from "@/lib/app-time";
import { SEMESTER_START, SEMESTER_START_LABEL, getTimeRemaining } from "@/lib/semester-countdown";

const subscribe = (onTick: () => void) => {
  const timerInterval = setInterval(onTick, 1000);
  return () => clearInterval(timerInterval);
};
// Segundo actual: el valor debe ser estable entre renders del mismo tick.
const getNowSeconds = () => Math.floor(Date.now() / 1000);
// En el servidor (y al hidratar) aún no hay hora: la portada es estática.
const getServerNow = () => null;

/** Sección completa de la portada; desaparece cuando empieza el semestre. */
export const CountdownTimer = () => {
  const nowSeconds = useSyncExternalStore<number | null>(subscribe, getNowSeconds, getServerNow);
  const timeRemaining =
    nowSeconds === null ? null : getTimeRemaining(SEMESTER_START, nowSeconds * 1000);

  if (nowSeconds !== null && !timeRemaining) return null;

  return (
    <section className="w-full bg-secondary py-12 md:py-24 lg:py-32 mt-2">
      <div className="container px-4 md:px-6">
        <div className="flex flex-col items-center space-y-4 text-center">
          <div className="space-y-2">
            <h2 className="text-2xl font-bold tracking-tighter sm:text-3xl md:text-4xl">
              Cuenta Regresiva
            </h2>
            <p className="mx-auto max-w-xl text-gray-500 md:text-xl dark:text-gray-400">
              Inicio del Próximo Semestre
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-4">
              <div>
                <p className="text-5xl">{timeRemaining?.days ?? "--"}</p>
                <p className="text-muted-foreground">Días</p>
              </div>
              <div>
                <p className="text-5xl">{timeRemaining?.hours ?? "--"}</p>
                <p className="text-muted-foreground">Horas</p>
              </div>
              <div>
                <p className="text-5xl">{timeRemaining?.minutes ?? "--"}</p>
                <p className="text-muted-foreground">Minutos</p>
              </div>
              <div>
                <p className="text-5xl">{timeRemaining?.seconds ?? "--"}</p>
                <p className="text-muted-foreground">Segundos</p>
              </div>
            </div>
            <p className="mx-auto max-w-xl text-gray-500 md:text-xl dark:text-gray-400 pt-2 first-letter:uppercase">
              {SEMESTER_START_LABEL}
            </p>
            <p className="text-sm text-muted-foreground">{APP_TIME_ZONE_LABEL}</p>
          </div>
        </div>
      </div>
    </section>
  );
};
