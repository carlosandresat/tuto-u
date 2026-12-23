"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { AlertCircle, Check, CheckCircle2, Copy, Plus, Trash2 } from "lucide-react";

import { updateUserAvailability } from "@/actions/user-configuration";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Toggle } from "@/components/ui/toggle";
import { toast } from "@/components/ui/use-toast";
import { formatAppHour, type WeeklySlot } from "@/lib/app-time";
import {
  WEEK_DAYS,
  addRange,
  changeRangeEnd,
  changeRangeStart,
  copyDay,
  createDraft,
  describeDays,
  describeRange,
  getEndOptions,
  getShortRangeHint,
  getStartOptions,
  isSameWeek,
  joinWords,
  proposeRange,
  removeRange,
  slotsToWeek,
  summarizeWeek,
  toggleDay,
  weekToSlots,
  type AvailabilityDraft,
  type RangeEdit,
} from "@/lib/availability-editor";
import { hoursToRanges, type HourRange } from "@/lib/hour-ranges";
import { cn } from "@/lib/utils";

const SAVED_MESSAGE_MS = 5000;

/** Aviso tras un cambio. Se anuncia siempre; con `day`, además se ve en ese día. */
type Notice = { text: string; day?: number };

const switchId = (day: number) => `disponibilidad-${day}`;
const copyButtonId = (day: number) => `disponibilidad-${day}-copiar`;
const copyTargetId = (day: number) => `disponibilidad-copiar-a-${day}`;
const selectId = (day: number, from: number, side: "desde" | "hasta") =>
  `disponibilidad-${day}-${side}-${from}`;

// Los botones usan `aria-disabled` y no `disabled`: así no pierden el foco al
// quedar inactivos. Cada acción comprueba por su cuenta si puede hacerse.
const ACTION_CLASS = "h-11 gap-2 aria-disabled:pointer-events-none aria-disabled:opacity-50";

export function ProfileAvailabilityForm({
  initialAvailability,
  pricedDurations,
}: {
  initialAvailability: WeeklySlot[];
  /** Duraciones con precio del tutor, en minutos. */
  pricedDurations: number[];
}) {
  // Solo al montar: guardar otra sección recarga la página y no debe borrar los
  // cambios sin guardar de esta.
  const [saved, setSaved] = useState(() => slotsToWeek(initialAvailability));
  const [draft, setDraft] = useState(() => createDraft(saved));
  const [notice, setNotice] = useState<Notice | null>(null);
  const [copyingDay, setCopyingDay] = useState<number | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [isPending, startTransition] = useTransition();

  // El elemento que debe recibir el foco puede no existir hasta el próximo render.
  const pendingFocus = useRef<string | null>(null);
  useEffect(() => {
    if (!pendingFocus.current) return;
    document.getElementById(pendingFocus.current)?.focus();
    pendingFocus.current = null;
  });

  useEffect(() => {
    if (!justSaved) return;
    const timer = setTimeout(() => setJustSaved(false), SAVED_MESSAGE_MS);
    return () => clearTimeout(timer);
  }, [justSaved]);

  const { week } = draft;
  const isDirty = !isSameWeek(week, saved);
  const showSaved = justSaved && !isDirty;
  const isIdle = !isDirty || isPending;

  function change(next: AvailabilityDraft, nextNotice: Notice | null = null) {
    setDraft(next);
    setNotice(nextNotice);
    setJustSaved(false);
  }

  function applyRangeEdit(day: number, edit: RangeEdit, side: "desde" | "hasta") {
    pendingFocus.current = selectId(day, edit.range.from, side);
    change(
      edit.draft,
      edit.merged
        ? { day, text: `Las franjas se tocan y ahora son una: ${describeRange(edit.range)}.` }
        : null
    );
  }

  function handleToggleDay(day: number) {
    if (copyingDay === day) setCopyingDay(null);
    change(toggleDay(draft, day));
  }

  function handleAdd(day: number) {
    const edit = addRange(draft, day);
    if (edit) applyRangeEdit(day, edit, "desde");
  }

  function handleRemove(day: number, range: HourRange) {
    if (copyingDay === day) setCopyingDay(null);
    pendingFocus.current = switchId(day);
    change(removeRange(draft, day, range), {
      text: `Se quitó la franja de ${describeRange(range)} del ${WEEK_DAYS[day].name.toLowerCase()}.`,
    });
  }

  function openCopy(day: number) {
    pendingFocus.current = copyTargetId(day === 0 ? 1 : 0);
    setCopyingDay(day);
    setNotice(null);
  }

  function closeCopy(day: number) {
    pendingFocus.current = copyButtonId(day);
    setCopyingDay(null);
  }

  function handleCopy(day: number, targets: number[]) {
    closeCopy(day);
    change(copyDay(draft, day, targets), { day, text: `Copiado a ${describeDays(targets)}.` });
  }

  function handleDiscard() {
    if (isIdle) return;
    setCopyingDay(null);
    change(createDraft(saved), { text: "Se descartaron los cambios." });
  }

  function handleSave() {
    if (isIdle) return;
    setNotice(null);
    startTransition(async () => {
      let error: string | undefined;
      try {
        const result = await updateUserAvailability(weekToSlots(week));
        if ("error" in result) error = result.error;
      } catch {
        error = "No se pudo guardar el horario. Revisa tu conexión e inténtalo de nuevo.";
      }
      if (error) {
        toast({ variant: "destructive", title: error });
        return;
      }
      setSaved(week);
      setCopyingDay(null);
      setJustSaved(true);
    });
  }

  return (
    <div className="flex flex-col gap-6">
      {/* El margen evita que el foco quede bajo la barra de navegación o la de guardar. */}
      <div className="flex flex-col border-t [&_button]:scroll-mb-48 [&_button]:scroll-mt-28 md:[&_button]:scroll-mb-4">
        {WEEK_DAYS.map(({ name }, day) => {
          const hours = week[day];
          const ranges = hoursToRanges(hours);
          const isOn = ranges.length > 0;
          const isCopying = copyingDay === day;
          const lowerName = name.toLowerCase();

          return (
            <div
              key={name}
              role="group"
              aria-label={name}
              className="flex flex-col gap-3 border-b py-2 md:py-3"
            >
              <div className="flex flex-col gap-2 md:flex-row md:items-start md:gap-4">
                <div className="flex items-center justify-between md:w-48 md:shrink-0">
                  <div className="flex items-center">
                    <Switch
                      id={switchId(day)}
                      checked={isOn}
                      onCheckedChange={() => handleToggleDay(day)}
                      // El pseudoelemento amplía el área táctil a 44 px.
                      className="relative after:absolute after:-inset-x-1 after:-inset-y-3 after:content-[''] data-[state=unchecked]:bg-muted-foreground"
                    />
                    <Label
                      htmlFor={switchId(day)}
                      className="flex min-h-11 cursor-pointer items-center pl-3 pr-2 text-base"
                    >
                      {name}
                    </Label>
                  </div>
                  <span
                    className={cn("text-sm text-muted-foreground", !isOn && "md:hidden")}
                  >
                    {isOn ? `${hours.length} h` : "No disponible"}
                  </span>
                </div>

                {isOn ? (
                  <div className="flex flex-1 flex-col gap-2">
                    {ranges.map((range, index) => (
                      <RangeRow
                        key={range.from}
                        day={day}
                        hours={hours}
                        range={range}
                        label={`${name}, franja ${index + 1}`}
                        hint={getShortRangeHint(range, pricedDurations)}
                        onStartChange={(from) =>
                          applyRangeEdit(day, changeRangeStart(draft, day, range, from), "desde")
                        }
                        onEndChange={(to) =>
                          applyRangeEdit(day, changeRangeEnd(draft, day, range, to), "hasta")
                        }
                        onRemove={() => handleRemove(day, range)}
                      />
                    ))}
                    {/* Junto a las franjas: más abajo lo taparía la barra de guardar en móvil. */}
                    {notice?.day === day && <p className="text-sm">{notice.text}</p>}
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        aria-label={`Añadir franja el ${lowerName}`}
                        aria-disabled={proposeRange(hours) === null}
                        onClick={() => handleAdd(day)}
                        className={cn(ACTION_CLASS, "flex-1 px-2 md:flex-none md:px-3")}
                      >
                        <Plus aria-hidden="true" className="h-4 w-4 shrink-0" />
                        Añadir franja
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        id={copyButtonId(day)}
                        aria-label={`Copiar a otros días el horario del ${lowerName}`}
                        aria-expanded={isCopying}
                        onClick={() => (isCopying ? closeCopy(day) : openCopy(day))}
                        className={cn(ACTION_CLASS, "flex-1 px-2 md:flex-none md:px-3")}
                      >
                        <Copy aria-hidden="true" className="h-4 w-4 shrink-0" />
                        <span className="md:hidden">Copiar a…</span>
                        <span className="hidden md:inline">Copiar a otros días</span>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="hidden text-sm leading-[2.75rem] text-muted-foreground md:block">
                    No disponible
                  </p>
                )}
              </div>

              {isCopying && (
                <CopyPanel
                  day={day}
                  ranges={ranges}
                  onCancel={() => closeCopy(day)}
                  onCopy={(targets) => handleCopy(day, targets)}
                />
              )}
            </div>
          );
        })}
      </div>

      {/*
        En móvil la barra acompaña a la pantalla mientras hay algo que guardar.
        `sticky` le conserva su sitio al final: nunca tapa la última fila.
      */}
      <div
        className={cn(
          "flex flex-col gap-3 rounded-md border bg-card p-4 md:flex-row md:items-center md:justify-between md:gap-4",
          isDirty && "border-primary",
          (isDirty || showSaved) && "max-md:sticky max-md:bottom-0 max-md:z-10 max-md:shadow-lg"
        )}
      >
        <div className="flex flex-col gap-1.5">
          <p className="text-lg font-semibold leading-6">{summarizeWeek(week)}</p>
          {week.every((hours) => hours.length === 0) && (
            <p className="text-sm">Sin horas marcadas, nadie puede reservar contigo.</p>
          )}
          {isDirty ? (
            <SaveState icon={<AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0" />}>
              Tienes cambios sin guardar
            </SaveState>
          ) : showSaved ? (
            <SaveState icon={<CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />}>
              Horario guardado
            </SaveState>
          ) : (
            <p className="text-sm text-muted-foreground">No hay cambios por guardar</p>
          )}
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            aria-disabled={isIdle}
            onClick={handleDiscard}
            className={cn(ACTION_CLASS, "flex-1 md:flex-none")}
          >
            Descartar
          </Button>
          <Button
            type="button"
            aria-disabled={isIdle}
            onClick={handleSave}
            className={cn(ACTION_CLASS, "flex-1 md:flex-none")}
          >
            {isPending ? "Guardando…" : "Guardar"}
          </Button>
        </div>
        <div role="status" className="sr-only">
          {notice?.text ?? (showSaved ? "Horario guardado" : "")}
        </div>
      </div>
    </div>
  );
}

function SaveState({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-sm">
      {icon}
      {children}
    </p>
  );
}

function RangeRow({
  day,
  hours,
  range,
  label,
  hint,
  onStartChange,
  onEndChange,
  onRemove,
}: {
  day: number;
  hours: number[];
  range: HourRange;
  label: string;
  hint: string | null;
  onStartChange: (from: number) => void;
  onEndChange: (to: number) => void;
  onRemove: () => void;
}) {
  const hintId = `disponibilidad-${day}-aviso-${range.from}`;
  const describedBy = hint ? hintId : undefined;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-end gap-2 md:items-center md:gap-3">
        <HourSelect
          id={selectId(day, range.from, "desde")}
          text="Desde"
          label={`${label}, desde`}
          describedBy={describedBy}
          value={range.from}
          options={getStartOptions(hours, range)}
          onChange={onStartChange}
        />
        <HourSelect
          id={selectId(day, range.from, "hasta")}
          text="Hasta"
          label={`${label}, hasta`}
          describedBy={describedBy}
          value={range.to}
          options={getEndOptions(hours, range)}
          onChange={onEndChange}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Quitar ${WEEK_DAYS[day].name.toLowerCase()}, ${describeRange(range)}`}
          onClick={onRemove}
          className="h-11 w-11 shrink-0"
        >
          <Trash2 aria-hidden="true" className="h-4 w-4" />
        </Button>
      </div>
      {hint && (
        <p id={hintId} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}

function HourSelect({
  id,
  text,
  label,
  describedBy,
  value,
  options,
  onChange,
}: {
  id: string;
  text: string;
  label: string;
  describedBy?: string;
  value: number;
  options: number[];
  onChange: (hour: number) => void;
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1 md:flex-none md:flex-row md:items-center md:gap-2">
      <Label htmlFor={id} className="font-normal leading-5 text-muted-foreground">
        {text}
      </Label>
      <Select value={String(value)} onValueChange={(hour) => onChange(Number(hour))}>
        <SelectTrigger
          id={id}
          aria-label={label}
          aria-describedby={describedBy}
          className="h-11 text-base md:w-24"
        >
          <SelectValue>{formatAppHour(value)}</SelectValue>
        </SelectTrigger>
        <SelectContent className="max-h-72">
          {options.map((hour) => (
            <SelectItem key={hour} value={String(hour)} className="min-h-11 text-base md:min-h-9">
              {formatAppHour(hour)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function CopyPanel({
  day,
  ranges,
  onCancel,
  onCopy,
}: {
  day: number;
  ranges: HourRange[];
  onCancel: () => void;
  onCopy: (targets: number[]) => void;
}) {
  const [targets, setTargets] = useState<number[]>([]);

  return (
    <div
      role="group"
      aria-label="Copiar a otros días"
      onKeyDown={(event) => {
        if (event.key === "Escape") onCancel();
      }}
      className="flex flex-col gap-3 rounded-md border border-primary p-4"
    >
      <p className="text-sm">
        Copiar el horario del {WEEK_DAYS[day].name.toLowerCase()} (
        {joinWords(ranges.map(describeRange))}) a estos días:
      </p>
      <div className="grid grid-cols-3 gap-2 md:grid-cols-6">
        {WEEK_DAYS.map(({ name, short }, target) => {
          if (target === day) return null;
          const isChosen = targets.includes(target);
          return (
            <Toggle
              key={name}
              id={copyTargetId(target)}
              variant="outline"
              aria-label={name}
              pressed={isChosen}
              onPressedChange={() =>
                setTargets((current) =>
                  current.includes(target)
                    ? current.filter((other) => other !== target)
                    : [...current, target]
                )
              }
              className="h-11 gap-2 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
            >
              <span
                aria-hidden="true"
                className="flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border border-current"
              >
                {isChosen && <Check className="h-3 w-3" strokeWidth={3} />}
              </span>
              {short}
            </Toggle>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Se reemplazan las horas que ya tengan esos días.
        </p>
        <div className="flex w-full gap-2 md:w-auto">
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            className={cn(ACTION_CLASS, "flex-1 md:flex-none")}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            aria-disabled={targets.length === 0}
            onClick={() => {
              if (targets.length > 0) onCopy(targets);
            }}
            className={cn(ACTION_CLASS, "flex-1 md:flex-none")}
          >
            Copiar
          </Button>
        </div>
      </div>
    </div>
  );
}
