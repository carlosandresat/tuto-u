"use client";

import { useTransition } from "react";
import { BookmarkCheck, BookmarkPlus } from "lucide-react";
import { setCourseFollow } from "@/actions/course-follows";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";

/**
 * El estado llega del servidor: tras guardar, la acción revalida /home y el
 * botón cambia solo. No se adelanta al resultado.
 */
export function FollowCourseButton({
  courseId,
  courseName,
  isFollowing,
  className,
}: {
  courseId: number;
  courseName: string;
  isFollowing: boolean;
  className?: string;
}) {
  const [isPending, startTransition] = useTransition();
  const Icon = isFollowing ? BookmarkCheck : BookmarkPlus;

  function onClick() {
    startTransition(async () => {
      const result = await setCourseFollow({ courseId, follow: !isFollowing });
      if ("error" in result) {
        toast({
          variant: "destructive",
          title: "No se guardó el cambio",
          description: result.error,
        });
      }
    });
  }

  return (
    <Button
      type="button"
      variant="outline"
      className={cn("gap-2", className)}
      disabled={isPending}
      onClick={onClick}
      aria-label={isFollowing ? `Dejar de seguir ${courseName}` : `Seguir ${courseName}`}
    >
      <Icon className="size-4" aria-hidden />
      {isFollowing ? "Dejar de seguir" : "Seguir"}
    </Button>
  );
}
