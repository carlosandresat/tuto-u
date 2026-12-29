"use client";

import { AvatarImage, AvatarFallback, Avatar } from "@/components/ui/avatar";
import {
  CardTitle,
  CardDescription,
  CardHeader,
  CardContent,
  CardFooter,
  Card,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn, capitalizeMonth } from "@/lib/utils";
import { formatAppClock, formatAppDate } from "@/lib/app-time";
import {
  getDisplayStatus,
  getSessionStatusLabel,
  hasSessionEnded,
  RESPONSE_DEADLINE_LABEL,
} from "@/lib/session-status";

import {
  Calendar,
  Clock1,
  MapPin,
  Video,
  CalendarPlus,
  LibraryBig,
  Hourglass,
  Banknote,
  Mail,
  MessageSquare,
  Phone,
} from "lucide-react";
import { CancelDialog } from "@/components/cancel-dialog";
import { RejectDialog } from "@/components/reject-dialog";
import { AcceptDialog } from "@/components/accept-dialog";
import { SessionFeedback } from "@/components/session-feedback";

export function TutorSessionCard({
  sessionId,
  tutorInitials,
  status,
  tutorFullname,
  tutorEmail,
  studentWhatsapp,
  sessionCourse,
  place,
  online,
  meetingUrl,
  topic,
  duration,
  price,
  rawDateTime,
  rate,
  reported,
  cancelReason,
}: {
  sessionId: number;
  tutorInitials: string;
  tutorEmail: string;
  studentWhatsapp: string | null;
  status: string;
  tutorFullname: string;
  sessionCourse: string;
  place: string;
  online: boolean;
  meetingUrl: string | null;
  duration: number;
  price: number;
  topic: string;
  rawDateTime: Date;
  rate: number | null;
  reported: boolean;
  cancelReason: string | null;
}) {
  const displayStatus = getDisplayStatus(status, rawDateTime);

  return (
    <Card>
      <CardHeader>
        <Badge
          className={cn(
            "bg-green-500 w-fit mb-2",
            displayStatus === "unanswered"
              ? "bg-muted text-muted-foreground hover:bg-muted"
              : status === "accepted"
              ? "bg-green-500"
              : status === "requested"
              ? "bg-yellow-500"
              : status === "canceled" || status === "rejected"
              ? "bg-destructive dark:text-foreground hover:dark:text-background"
              : ""
          )}
        >
          {getSessionStatusLabel(displayStatus)}
        </Badge>

        <div className="flex items-center space-x-2">
          <Avatar>
            <AvatarImage
              src={`/photos/${tutorEmail.split("@")[0]}.jpg`}
              className=" object-cover"
            />
            <AvatarFallback>{tutorInitials}</AvatarFallback>
          </Avatar>
          <CardTitle className="rounded-md bg-background/40">
            {tutorFullname}
          </CardTitle>
        </div>
        <CardDescription className="text-base text-foreground backdrop-blur-sm rounded-md w-fit px-2 bg-background/40">
          {sessionCourse}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 py-2  rounded-md bg-background/40 mb-2">
        <div className="flex space-x-2">
          <Calendar />
          <p>
            {capitalizeMonth(
              formatAppDate(rawDateTime)
            )}
          </p>
        </div>
        <div className="flex space-x-2">
          <Clock1 />
          <p>
            {" "}
            {formatAppClock(rawDateTime)}
          </p>
        </div>
        <div className="flex space-x-2">
          <MapPin />
          <p>{online ? "Online" : place}</p>
        </div>
        {online && meetingUrl && (
          <div className="flex space-x-2">
            <Video />
            <a
              href={meetingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="break-all hover:border-b border-foreground"
            >
              Unirse a la videollamada
            </a>
          </div>
        )}
        {status === "accepted" && rawDateTime > new Date() && (
          <div className="flex space-x-2">
            <CalendarPlus />
            <a
              href={`/home/sessions/${sessionId}/calendar`}
              download
              className="hover:border-b border-foreground"
            >
              Agregar a mi calendario
            </a>
          </div>
        )}
        <div className="flex space-x-2">
          <LibraryBig />
          <p>{topic}</p>
        </div>
        {cancelReason && (
          <div className="flex space-x-2">
            <MessageSquare className="shrink-0" />
            <p className="min-w-0 whitespace-pre-line [overflow-wrap:anywhere]">
              Motivo de la cancelación: {cancelReason}
            </p>
          </div>
        )}
        <div className="flex space-x-2">
          <Hourglass />
          <p>{duration === 30 ? "30 min" : `${duration / 60}h`.replace(".0", "")}</p>
        </div>
        <div className="flex space-x-2">
          <Banknote /> <p>{price != 0 ? `$${price.toFixed(2)}` : "Gratuita"}</p>
        </div>
        <div className="flex space-x-2">
          {studentWhatsapp ? (
            <>
              <Phone />
              <p className="break-all">
                <a
                  href={`https://wa.me/${studentWhatsapp.substring(1)}`}
                  target="_blank"
                  className=" hover:border-b border-foreground"
                >
                  {studentWhatsapp}
                </a>
              </p>
            </>
          ) : tutorEmail ? (
            <>
              <Mail />
              <p className="break-all">
                <a
                  href={`mailto:${tutorEmail}`}
                  className=" hover:border-b border-foreground"
                >
                  {tutorEmail}
                </a>
              </p>
            </>
          ) : null}
        </div>
      </CardContent>
      <CardFooter className="flex justify-between items-center space-x-2">
        {status === "accepted" && rawDateTime > new Date() ? (
          <CancelDialog sessionId={sessionId} />
        ) : status === "accepted" ? (
          <SessionFeedback
            sessionId={sessionId}
            role="tutor"
            rate={rate}
            reported={reported}
            ended={hasSessionEnded(rawDateTime, duration)}
          />
        ) : displayStatus === "requested" ? (
          <>
            <RejectDialog sessionId={sessionId} />
            <AcceptDialog sessionId={sessionId} online={online} place={place} />
          </>
        ) : displayStatus === "unanswered" ? (
          <p className="text-sm text-muted-foreground">
            El plazo para responder terminó {RESPONSE_DEADLINE_LABEL} antes de la
            tutoría. Si tus horarios cambiaron, actualízalos en tu perfil.
          </p>
        ) : null}
      </CardFooter>
    </Card>
  );
}
