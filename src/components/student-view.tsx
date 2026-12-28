import { StudentSessionCard } from "@/components/student-session-card";
import { getStudentSessions } from "@/data/sessions";

export async function StudentView() {
  const studentSessions: {
    sessionId: number;
    tutorInitials: string;
    tutorEmail: string;
    tutorWhatsapp: string | null;
    status: string;
    tutorFullname: string;
    courseId: number;
    sessionCourse: string;
    place: string;
    duration: number;
    price: number;
    topic: string;
    rawDateTime: Date;
    rate: number | null;
    online: boolean;
    meetingUrl: string | null;
  }[] = await getStudentSessions();
  return (
    <>
      {studentSessions.length !== 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4  max-w-screen-2xl w-full pt-6">
          {studentSessions.map((row, index) => (
            <StudentSessionCard {...row} key={index}></StudentSessionCard>
          ))}
        </div>
      ) : (
        <p className="text-lg mt-6 border-b pb-2">
          No has solicitado ninguna tutoría
        </p>
      )}
    </>
  );
}
