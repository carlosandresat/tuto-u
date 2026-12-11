import { MapPin, Monitor, Shuffle, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { SESSION_MODALITY_LABELS, type SessionModality } from "@/lib/session-modality";
import { cn } from "@/lib/utils";

const MODALITY_ICONS: Record<SessionModality, LucideIcon> = {
  ONLINE: Monitor,
  IN_PERSON: MapPin,
  BOTH: Shuffle,
};

const MODALITY_TITLES: Record<SessionModality, string> = {
  ONLINE: "Este tutor solo ofrece tutorías por videollamada",
  IN_PERSON: "Este tutor solo ofrece tutorías en persona",
  BOTH: "Puedes elegir si la tutoría es online o presencial",
};

/** Etiqueta con la modalidad de las tutorías de un tutor. */
export function ModalityBadge({
  modality,
  className,
}: {
  modality: SessionModality;
  className?: string;
}) {
  const Icon = MODALITY_ICONS[modality];
  return (
    <Badge
      variant="outline"
      className={cn("gap-1 whitespace-nowrap", className)}
      title={MODALITY_TITLES[modality]}
    >
      <Icon className="size-3.5" aria-hidden />
      {SESSION_MODALITY_LABELS[modality]}
    </Badge>
  );
}
