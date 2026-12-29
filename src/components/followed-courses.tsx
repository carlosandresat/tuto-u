import Link from "next/link";
import { FollowCourseButton } from "@/components/follow-course-button";
import { DismissButton } from "@/components/open-sessions/action-dialogs";
import { JoinFooter } from "@/components/open-sessions/join-footer";
import { OpenSessionCard, OpenSessionGrid } from "@/components/open-sessions/open-session-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { FollowedCourse } from "@/data/course-follows";
import type { OpenSessionListing } from "@/data/open-sessions";
import { APP_TIME_ZONE_LABEL } from "@/lib/app-time";

/**
 * Sección «Materias que sigues» del inicio, con las tutorías abiertas de esas
 * materias a las que la persona todavía se puede unir. Sin ninguna, invita a seguir una.
 */
export function FollowedCourses({
  courses,
  openSessions,
}: {
  courses: FollowedCourse[];
  openSessions: OpenSessionListing[];
}) {
  return (
    <section aria-labelledby="followed-courses" className="mt-24 w-full">
      <h2
        id="followed-courses"
        className="scroll-m-20 border-b pb-2 text-3xl font-semibold tracking-tight w-full text-left"
      >
        Materias que sigues
      </h2>
      {openSessions.length > 0 && (
        <div className="mt-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-xl font-semibold">Tutorías abiertas con cupo</h3>
            <span className="text-xs text-muted-foreground">{APP_TIME_ZONE_LABEL}</span>
          </div>
          <OpenSessionGrid>
            {openSessions.map((session) => (
              <li key={session.id}>
                <OpenSessionCard
                  session={session}
                  corner={
                    <DismissButton openSessionId={session.id} courseName={session.courseName} />
                  }
                  footer={<JoinFooter session={{ ...session, viewer: "none" }} />}
                />
              </li>
            ))}
          </OpenSessionGrid>
        </div>
      )}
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
