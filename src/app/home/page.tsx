import { StudentView } from "@/components/student-view";
import { TutorView } from "@/components/tutor-view";
import { CourseListWithFilter } from "@/components/course-list-with-filter";
import { TutorsCarousel } from "@/components/tutors-carousel";
import { PageContainer } from "@/components/page-container";
import { Footer } from "@/components/footer";
import { PendingRatings } from "@/components/pending-ratings";
import { FollowedCourses } from "@/components/followed-courses";
import { MyOpenSessions } from "@/components/open-sessions/my-open-sessions";
import { getFollowedCourses } from "@/data/course-follows";
import { canPublishOpenSessions, getFollowedOpenSessions } from "@/data/open-sessions";

export default async function Home() {
  const [followedCourses, followedOpenSessions, canPublish] = await Promise.all([
    getFollowedCourses(),
    getFollowedOpenSessions(),
    canPublishOpenSessions(),
  ]);
  const asignaturas = [
    { id: 17, name: "Nivelación: Fundamentos de Matemáticas", school: "yt" },
    { id: 18, name: "Nivelación: Física", school: "yt" },
    { id: 19, name: "Nivelación: Química", school: "yt" },
    { id: 20, name: "Nivelación: Redacción", school: "yt" },
    { id: 1, name: "Cálculo 1", school: "mate" },
    { id: 2, name: "Cálculo 2", school: "mate" },
    { id: 3, name: "Cálculo 3", school: "mate" },
    { id: 4, name: "Algebra Lineal", school: "mate" },
    { id: 5, name: "Química 1", school: "quim" },
    { id: 6, name: "Química 2", school: "quim" },
    { id: 7, name: "Física 1", school: "fis" },
    { id: 8, name: "Física 2", school: "fis" },
    { id: 9, name: "Biología 1", school: "bio" },
    { id: 10, name: "Biología 2", school: "bio" },
    { id: 11, name: "Ciencias de la Tierra", school: "geo" },
    { id: 12, name: "Probabilidad y Estadística", school: "mate" },
    { id: 13, name: "Introducción a la Programación", school: "mate" },
    { id: 14, name: "Ecuaciones Diferenciales", school: "mate" },
    { id: 15, name: "Métodos Numéricos", school: "mate" },
    { id: 16, name: "Inglés", school: "lan" },
    { id: 21, name: "Aplicaciones Web", school: "mate" },
  ];

  return (
    <>
      <PageContainer size="2xl" className="justify-between min-h-screen">
        <h1 className="scroll-m-20 border-b pb-2 text-3xl font-semibold tracking-tight first:mt-0 w-full text-left">
          Tus Tutorías
        </h1>
        <p className="text-lg text-muted-foreground mt-2 w-full text-left">
          Estas son las tutorías que has solicitado
        </p>

        <PendingRatings />

        <StudentView></StudentView>

        <TutorView></TutorView>

        <MyOpenSessions canPublish={canPublish} />

        <FollowedCourses courses={followedCourses} openSessions={followedOpenSessions} />

        <h2
          id="asignaturas"
          className="scroll-mt-28 border-b pb-2 text-3xl font-semibold tracking-tight first:mt-0 mt-24 w-full text-left"
        >
          Asignaturas
        </h2>

        <div className="mt-6 w-full">
          <CourseListWithFilter
            asignaturas={asignaturas}
            followedCourseIds={followedCourses.map(({ id }) => id)}
          />
        </div>
        <h2 className="scroll-m-20 border-b pb-2 text-3xl font-semibold tracking-tight first:mt-0 mt-24 w-full text-left">
          Top Tutores
        </h2>
        <TutorsCarousel></TutorsCarousel>
      </PageContainer>
      <Footer size="2xl" />
    </>
  );
}
