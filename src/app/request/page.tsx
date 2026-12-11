import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { IndividualSessionForm } from "@/components/individual-session-form";
import { PageContainer } from "@/components/page-container";
import { getCourses } from "@/data/courses";

export default async function Component({
  searchParams,
}: {
  searchParams: Promise<{ course?: string }>;
}) {
  const courses = await getCourses();
  const { course } = await searchParams;
  const initialCourseId = Number(course);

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
      <IndividualSessionForm
        courses={courses}
        initialCourseId={Number.isInteger(initialCourseId) ? initialCourseId : undefined}
      />
    </PageContainer>
  );
}
