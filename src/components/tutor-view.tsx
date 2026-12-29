import { getTutorSessions } from "@/data/sessions";
import { TutorSessionCard } from "@/components/tutor-session-card";

export async function TutorView() {
  const tutorSessions: {
    sessionId: number;
    tutorInitials: string;
    tutorEmail: string;
    studentWhatsapp: string | null;
    status: string;
    tutorFullname: string;
    sessionCourse: string;
    place: string;
    duration: number;
    price: number;
    topic: string;
    rawDateTime: Date;
    rate: number | null;
    reported: boolean;
    cancelReason: string | null;
    online: boolean;
    meetingUrl: string | null;
  }[] = await getTutorSessions();
  return (
    <>
      {tutorSessions.length !== 0 ? (
        <>
          <h2 className="scroll-m-20 border-b pb-2 text-3xl font-semibold tracking-tight first:mt-0 pt-24">
            Tus Tutorías (Tutor)
          </h2>
          <p className="text-lg text-muted-foreground mt-2">
            Estas son tus solicitudes de tutorías recibidas
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4  max-w-screen-2xl w-full pt-6">
            {tutorSessions.map((row) => (
              <TutorSessionCard {...row} key={row.sessionId}></TutorSessionCard>
            ))}
          </div>
        </>
      ) : null}
    </>
  );
}
