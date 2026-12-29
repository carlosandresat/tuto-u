import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PublishForm } from "@/components/open-sessions/publish-form";
import { PageContainer } from "@/components/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getPublishOptions } from "@/data/open-sessions";
import { MAX_PUBLISH_DAYS, listPublishableStarts } from "@/lib/open-session-rules";
import { buildSlotDays } from "@/lib/slot-groups";

export default async function NewOpenSession() {
  const options = await getPublishOptions();
  const now = new Date();
  const starts = listPublishableStarts(now).map((start) => ({ start: start.toISOString() }));

  return (
    <PageContainer size="xl" className="min-h-screen gap-6">
      <div className="flex w-full max-w-2xl flex-col gap-2">
        <Button variant="link" className="self-start px-0" asChild>
          <Link href="/home/open-sessions">
            <ArrowLeft className="mr-2 size-4" aria-hidden /> Tutorías abiertas
          </Link>
        </Button>
        <h1 className="scroll-m-20 border-b pb-2 text-3xl font-semibold tracking-tight">
          Publicar una tutoría abierta
        </h1>
        <p className="text-muted-foreground">
          Una misma sesión para varias personas. Se unen al instante, hasta llenar el cupo.
        </p>
      </div>
      {options.courses.length === 0 ? (
        <Card className="w-full max-w-2xl">
          <CardContent className="flex flex-col items-start gap-4 pt-6">
            <p>Para publicar, primero agrega en tu perfil las materias que das.</p>
            <Button asChild>
              <Link href="/home/myprofile">Ir a mi perfil</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        // El último día publicable cae MAX_PUBLISH_DAYS después de hoy: hay uno más.
        <PublishForm {...options} days={buildSlotDays(starts, now, MAX_PUBLISH_DAYS + 1)} />
      )}
    </PageContainer>
  );
}
