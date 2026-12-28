import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { IndividualSessionForm } from "@/components/individual-session-form";
import { PageContainer } from "@/components/page-container";
import { getCourses } from "@/data/courses";
import { countJoinableOpenSessions } from "@/data/open-sessions";

export default async function Component({
  searchParams,
}: {
  searchParams: Promise<{ course?: string }>;
}) {
  const courses = await getCourses();
  const { course } = await searchParams;
  const initialCourseId = Number(course);
  const initialCourse = courses.find(({ id }) => id === initialCourseId);
  const openCount = initialCourse ? await countJoinableOpenSessions(initialCourse.id) : 0;

  return (
    <PageContainer size="2xl" clearNavbar={false} className="flex flex-col gap-6 md:min-h-screen">
      <Button variant="link" className="px-0 self-start" asChild>
        <Link href="/home" >
          <ArrowLeft data-icon="inline-start" /> Regresar
        </Link>
      </Button>
      <div className="flex w-full max-w-2xl flex-col gap-1">
        <h1 className="scroll-m-20 text-3xl font-semibold tracking-tight">Solicitar tutoría</h1>
        <p className="text-muted-foreground">
          Elige un horario y te mostramos qué tutores están libres.
        </p>
      </div>
      {initialCourse && openCount > 0 && (
        <p className="w-full max-w-2xl rounded-md border p-4 text-sm">
          {openCount === 1
            ? "Hay 1 tutoría abierta"
            : `Hay ${openCount} tutorías abiertas`}{" "}
          de {initialCourse.name} con cupo.{" "}
          <Link
            href={`/home/open-sessions?course=${initialCourse.id}`}
            className="font-semibold underline underline-offset-4"
          >
            Unirme sin esperar respuesta
          </Link>
        </p>
      )}
      <IndividualSessionForm
        courses={courses}
        initialCourseId={Number.isInteger(initialCourseId) ? initialCourseId : undefined}
      />
    </PageContainer>
  );
}
