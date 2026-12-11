import { Star } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { MentorBadge, formatSessionPrice } from "@/components/mentor-badge";
import { ModalityBadge } from "@/components/modality-badge";
import { formatRating, type TutorOption } from "@/lib/slot-groups";
import { cn } from "@/lib/utils";

export function TutorAvatar({
  image,
  initials,
  className,
}: {
  image: string | null;
  initials: string;
  className?: string;
}) {
  return (
    <Avatar className={cn("size-12", className)}>
      <AvatarImage
        src={
          image
            ? `${process.env.NEXT_PUBLIC_BLOB_STORAGE_URL}/profile-pictures/${image}`
            : undefined
        }
        alt=""
        className="object-cover"
      />
      <AvatarFallback>{initials}</AvatarFallback>
    </Avatar>
  );
}

/** "★ 4,8 (12)", o "Sin calificaciones" para un tutor nuevo. */
export function TutorRating({ rating, reviews }: { rating: number | null; reviews: number }) {
  if (rating === null) {
    return <span className="text-sm text-muted-foreground">Sin calificaciones</span>;
  }
  return (
    <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
      <Star className="size-3.5 fill-amber-400 text-amber-400" aria-hidden />
      <span>
        {formatRating(rating)}
        <span className="sr-only"> de 5,</span> ({reviews}
        <span className="sr-only"> {reviews === 1 ? "calificación" : "calificaciones"}</span>)
      </span>
    </span>
  );
}

/** Precio más bajo del tutor, para comparar de un vistazo. */
export function lowestPrice(tutor: Pick<TutorOption, "pricing">): string | null {
  if (tutor.pricing.length === 0) return null;
  const lowest = Math.min(...tutor.pricing.map((p) => Number(p.price)));
  return lowest === 0 ? "Gratis" : `desde ${formatSessionPrice(lowest)}`;
}

/** Tarjeta seleccionable de un tutor libre en la hora elegida. */
export function TutorOptionCard({
  tutor,
  selected,
  onSelect,
}: {
  tutor: TutorOption;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        "flex w-full items-center gap-3 rounded-lg border bg-card p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        selected ? "border-primary ring-1 ring-primary" : "hover:bg-accent"
      )}
    >
      <TutorAvatar image={tutor.image} initials={tutor.nameInitials} />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-1.5 font-semibold">
          {tutor.name}
          {tutor.isMentor && <MentorBadge />}
        </span>
        <TutorRating rating={tutor.rating} reviews={tutor.reviews} />
        <ModalityBadge modality={tutor.sessionModality} className="self-start" />
      </span>
      <span className="shrink-0 text-sm font-semibold">{lowestPrice(tutor)}</span>
    </button>
  );
}
