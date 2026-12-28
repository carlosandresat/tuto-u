import Link from "next/link";
import { FollowCourseButton } from "@/components/follow-course-button";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { FollowedCourse } from "@/data/course-follows";

/** Sección «Materias que sigues» del inicio. Sin ninguna, invita a seguir una. */
export function FollowedCourses({ courses }: { courses: FollowedCourse[] }) {
  return (
    <section aria-labelledby="followed-courses" className="mt-24 w-full">
      <h2
        id="followed-courses"
        className="scroll-m-20 border-b pb-2 text-3xl font-semibold tracking-tight w-full text-left"
      >
        Materias que sigues
      </h2>
      {courses.length === 0 ? (
        <p className="mt-6 text-muted-foreground">
          Todavía no sigues ninguna. Toca «Seguir» en{" "}
          <Link href="#asignaturas" className="text-foreground underline underline-offset-4">
            tus asignaturas
          </Link>{" "}
          para tenerlas siempre a mano.
        </p>
      ) : (
        <ul className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {courses.map((course) => (
            <li key={course.id}>
              <Card className="flex h-full flex-col justify-between gap-4 p-4">
                <p className="font-semibold">{course.name}</p>
                <div className="flex flex-wrap gap-2">
                  <Button asChild className="flex-1">
                    <Link href={`/request?course=${course.id}`}>Solicitar tutoría</Link>
                  </Button>
                  <FollowCourseButton
                    courseId={course.id}
                    courseName={course.name}
                    isFollowing
                    className="flex-1"
                  />
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
