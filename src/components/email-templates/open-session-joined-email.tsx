import React from "react";
import {
  Body,
  Container,
  Head,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";

const OpenSessionJoinedEmail = ({
  studentName,
  tutorName,
  courseName,
  topic,
  sessionDate,
  sessionTime,
  duration,
  price,
  place,
  meetingUrl,
}: {
  studentName: string;
  tutorName: string;
  courseName: string;
  topic: string;
  /** Fecha, hora, duración y precio, ya formateados. */
  sessionDate: string;
  sessionTime: string;
  duration: string;
  price: string;
  place: string | null;
  meetingUrl: string | null;
}) => (
  <Html lang="es">
    <Head />
    <Preview>Te uniste a una tutoría abierta de {courseName}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={title}>
          Te uniste a la tutoría abierta de <strong>{courseName}</strong>.
        </Text>
        <Section style={section}>
          <Text style={text}>
            Hola <strong>{studentName}</strong>, tienes un cupo en la tutoría de{" "}
            <strong>{tutorName}</strong>.
          </Text>
          <Section style={infoSection}>
            <Text>
              <strong>Fecha:</strong> {sessionDate}
            </Text>
            <Text>
              <strong>Hora:</strong> {sessionTime}
            </Text>
            <Text>
              <strong>Duración:</strong> {duration}
            </Text>
            <Text>
              <strong>Tema:</strong> {topic}
            </Text>
            <Text>
              <strong>Precio:</strong> {price}
            </Text>
            {place ? (
              <Text>
                <strong>Lugar:</strong> {place}
              </Text>
            ) : null}
            {meetingUrl ? (
              <Text>
                <strong>Videollamada:</strong> <Link href={meetingUrl}>{meetingUrl}</Link>
              </Text>
            ) : null}
          </Section>
          <Text style={{ ...text, marginTop: "20px" }}>
            Adjuntamos la tutoría como evento: ábrelo para agregarla a tu calendario, con avisos 1
            día y 2 horas antes.
          </Text>
          <Text style={text}>
            Si no puedes ir, sal de la tutoría desde el inicio de Tuto-U para dejar tu cupo libre.
          </Text>
        </Section>
        <div style={buttonContainer}>
          <Link style={button} href="https://tutou.app/home">
            Ver en Tuto-U
          </Link>
        </div>
        <Text style={footer}>Tuto-U</Text>
      </Container>
    </Body>
  </Html>
);

export default OpenSessionJoinedEmail;

const main = {
  backgroundColor: "#ffffff",
  color: "#24292e",
  fontFamily:
    '-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif,"Apple Color Emoji","Segoe UI Emoji"',
};

const container = {
  maxWidth: "480px",
  margin: "0 auto",
  padding: "20px 0 48px",
};

const title = {
  fontSize: "24px",
  lineHeight: 1.25,
  textAlign: "center" as const,
};

const section = {
  padding: "24px",
  border: "solid 1px #dedede",
  borderRadius: "5px",
  textAlign: "center" as const,
};

const infoSection = {
  padding: "24px",
  border: "solid 1px #dedede",
  borderRadius: "5px",
  textAlign: "left" as const,
  marginTop: "20px",
};

const text = {
  margin: "0 0 10px 0",
  textAlign: "left" as const,
};

const buttonContainer = {
  textAlign: "center" as const,
  marginTop: "40px",
};

const button = {
  fontSize: "14px",
  backgroundColor: "#007bff",
  color: "#fff",
  lineHeight: 1.5,
  borderRadius: "0.5em",
  padding: "12px 24px",
  textDecoration: "none",
};

const footer = {
  color: "#6a737d",
  fontSize: "12px",
  textAlign: "center" as const,
  marginTop: "60px",
};
