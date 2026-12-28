import React from "react";
import { Body, Container, Head, Html, Preview, Text } from "@react-email/components";

/** Aviso a quien reportó. No dice el resultado ni de qué tutoría se trata. */
const ReportReviewedEmail = ({ userName }: { userName: string }) => (
  <Html lang="es">
    <Head />
    <Preview>El equipo de Tuto-U revisó tu reporte</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={title}>Revisamos tu reporte</Text>
        <Text>Hola, {userName}:</Text>
        <Text>
          El equipo de Tuto-U revisó el reporte que enviaste. Por la privacidad de todas las
          personas, no compartimos el resultado.
        </Text>
        <Text>Gracias por avisarnos.</Text>
        <Text style={footer}>Tuto-U</Text>
      </Container>
    </Body>
  </Html>
);

export default ReportReviewedEmail;

const main = {
  backgroundColor: "#ffffff",
  color: "#24292e",
  fontFamily: '-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif',
};

const container = { maxWidth: "480px", margin: "0 auto", padding: "20px 0 48px" };

const title = { fontSize: "24px", lineHeight: 1.25 };

const footer = { color: "#6a737d", fontSize: "12px", marginTop: "40px" };
