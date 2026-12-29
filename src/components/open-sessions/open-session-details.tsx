import { Banknote, CalendarDays, Clock, MapPin, Monitor, Users, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { OpenSessionListing } from "@/data/open-sessions";
import { formatAppClock, formatAppWeekdayDate } from "@/lib/app-time";
import {
  OPEN_SESSION_STATE_LABELS,
  formatPricePerPerson,
  formatSeats,
  isUpcomingState,
  type OpenSessionState,
} from "@/lib/open-session-rules";
import { formatDurationShort } from "@/lib/slot-groups";
import { cn } from "@/lib/utils";

const STATE_CLASSES: Record<OpenSessionState, string> = {
  open: "border-transparent bg-green-700 text-white hover:bg-green-700",
  full: "border-transparent bg-secondary text-secondary-foreground hover:bg-secondary",
  closed: "border-transparent bg-secondary text-secondary-foreground hover:bg-secondary",
  ongoing: "border-transparent bg-primary text-primary-foreground hover:bg-primary",
  finished: "text-muted-foreground",
  canceled: "border-transparent bg-destructive text-destructive-foreground hover:bg-destructive",
};

export function OpenSessionStateBadge({ state }: { state: OpenSessionState }) {
  return (
    <Badge variant="outline" className={cn("w-fit whitespace-nowrap", STATE_CLASSES[state])}>
      {OPEN_SESSION_STATE_LABELS[state]}
    </Badge>
  );
}

function Detail({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-2">
      <dt className="shrink-0">
        <Icon className="size-5 text-muted-foreground" aria-hidden />
        <span className="sr-only">{label}</span>
      </dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

/** Cuándo, dónde, cuánto cuesta y, hasta que empieza, cuántos cupos quedan. */
export function OpenSessionDetails({ session }: { session: OpenSessionListing }) {
  const end = new Date(session.startsAt.getTime() + session.duration * 60_000);
  return (
    <dl className="flex flex-col gap-2">
      <Detail icon={CalendarDays} label="Fecha">
        <span className="block font-semibold first-letter:uppercase">
          {formatAppWeekdayDate(session.startsAt)}
        </span>
      </Detail>
      <Detail icon={Clock} label="Hora">
        <span className="font-semibold">
          {formatAppClock(session.startsAt)} a {formatAppClock(end)}
        </span>{" "}
        <span className="text-muted-foreground">({formatDurationShort(session.duration)})</span>
      </Detail>
      {(session.online || session.place) && (
        <Detail icon={session.online ? Monitor : MapPin} label="Lugar">
          {session.online ? "Online" : session.place}
        </Detail>
      )}
      <Detail icon={Banknote} label="Precio">
        <span className="font-semibold">{formatPricePerPerson(session.price)}</span>
      </Detail>
      {isUpcomingState(session.state) && (
        <Detail icon={Users} label="Cupos">
          {formatSeats(session.seatsLeft, session.capacity)}
        </Detail>
      )}
    </dl>
  );
}
