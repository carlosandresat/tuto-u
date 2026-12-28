import type { Metadata } from "next";
import Link from "next/link";
import { ContactEmailLink, LegalDocument, type LegalSection } from "@/components/legal/legal-document";
import {
  LEGAL_CONTROLLER_DESCRIPTION,
  LEGAL_CONTROLLER_NAME,
  PRIVACY_LAST_UPDATED,
} from "@/lib/legal";
import { REPORT_CONTACT_RETENTION_DAYS } from "@/lib/account-deletion";
import { MAX_CAPACITY } from "@/lib/open-session-rules";
import { ACCOUNT_ROUTE } from "@/routes";

export const metadata: Metadata = {
  title: "Política de Privacidad | Tuto-U",
  description: "Qué datos personales trata Tuto-U, para qué, con quién los comparte y cómo ejercer tus derechos.",
};

// Cada afirmación de esta página describe lo que hace el código hoy. Si cambias
// qué datos se guardan, quién los ve o qué proveedores se usan, actualiza la
// sección correspondiente y PRIVACY_LAST_UPDATED (src/lib/legal.ts). Si el
// cambio es de fondo, cambia también TERMS_VERSION.
const sections: LegalSection[] = [
  {
    id: "responsable",
    title: "Responsable del tratamiento",
    content: (
      <p>
        El responsable del tratamiento de tus datos personales es <strong>{LEGAL_CONTROLLER_NAME}</strong>,{" "}
        {LEGAL_CONTROLLER_DESCRIPTION}. Puedes escribirnos para cualquier asunto sobre tus datos a{" "}
        <ContactEmailLink />.
      </p>
    ),
  },
  {
    id: "datos",
    title: "Qué datos tratamos",
    content: (
      <>
        <p>Tratamos solo los datos que necesitamos para que la plataforma funcione:</p>
        <ul>
          <li>
            <strong>Datos de cuenta:</strong> nombre, apellido, correo institucional, un nombre de usuario que
            generamos a partir de tu correo y tu contraseña. La contraseña se guarda transformada con un algoritmo
            de hash (bcrypt): nunca la guardamos ni la vemos en texto plano. También guardamos cuándo aceptaste los
            Términos y esta política, y qué versión.
          </li>
          <li>
            <strong>Datos de perfil que decides agregar:</strong> descripción, número de WhatsApp, foto de perfil y
            la modalidad en la que das tutorías (en línea, presencial o ambas).
          </li>
          <li>
            <strong>Si eres tutor:</strong> los cursos que dictas, tus horarios disponibles y tus tarifas por
            duración.
          </li>
          <li>
            <strong>Materias que sigues:</strong> cuáles y desde cuándo. Solo las ves tú.
          </li>
          <li>
            <strong>Tutorías:</strong> curso, fecha y hora, duración, precio acordado, modalidad, lugar o enlace de
            la videollamada, tema, estado de la solicitud, el motivo si alguien escribe uno al cancelar, y las
            calificaciones y comentarios que dejan las partes.
          </li>
          <li>
            <strong>Tutorías abiertas:</strong> esos mismos datos, el cupo, quién se unió o salió y cuándo, y las que
            ocultas en tu inicio.
          </li>
          <li>
            <strong>Reportes:</strong> quién reportó y sobre qué tutoría, lo que escribió, si el reporte se consideró
            válido o infundado, qué administrador lo cerró y cuándo, y sus notas internas.
          </li>
          <li>
            <strong>Suspensiones:</strong> si suspendemos tu cuenta, desde cuándo, hasta cuándo y por qué motivo.
          </li>
          <li>
            <strong>Mentorías y logros:</strong> si eres designado mentor en un periodo académico (lo hacemos con tu
            correo institucional) y los logros que obtienes en la plataforma.
          </li>
          <li>
            <strong>Datos de seguridad:</strong> códigos de verificación de correo (guardados como hash), enlaces
            para restablecer la contraseña y el registro de cuántos envíos se hicieron, para evitar abusos. Al
            iniciar sesión o eliminar tu cuenta también contamos los intentos por correo y dirección IP,
            guardados como hash con clave: ni tu correo ni tu IP quedan en texto.
          </li>
          <li>
            <strong>Datos técnicos:</strong> las cookies descritas en la sección de cookies y estadísticas
            agregadas de visitas.
          </li>
        </ul>
        <p>
          No te pedimos datos sensibles (salud, origen étnico, religión, orientación sexual, datos biométricos ni
          similares). Tuto-U no procesa pagos, así que tampoco tratamos datos de tarjetas ni de cuentas bancarias.
        </p>
      </>
    ),
  },
  {
    id: "finalidades",
    title: "Para qué los usamos",
    content: (
      <ul>
        <li>Crear y proteger tu cuenta, y verificar que perteneces a la comunidad universitaria.</li>
        <li>Mostrar a los tutores disponibles, con sus cursos, horarios y tarifas.</li>
        <li>
          Gestionar las solicitudes de tutoría y avisarte por correo de cada cambio, incluidas invitaciones de
          calendario.
        </li>
        <li>
          Gestionar las tutorías abiertas. Te escribimos cuando te unes a una, con el evento para tu calendario, y si
          el tutor la cancela. Al tutor no le escribimos cada vez que alguien se une o sale: lo ve en su inicio.
        </li>
        <li>Calcular las calificaciones promedio de los tutores y otorgar logros.</li>
        <li>
          Revisar los reportes, suspender cuentas cuando haga falta y mantener un espacio seguro y respetuoso. Los
          administradores reciben un correo cuando llega un reporte, sin nombres ni detalles, y quien reportó recibe
          otro cuando lo cerramos, sin el resultado.
        </li>
        <li>Gestionar el programa de mentores por periodo académico.</li>
        <li>Prevenir fraudes y abusos, y mantener la seguridad de la plataforma.</li>
        <li>
          Elaborar estadísticas <strong>agregadas y anónimas</strong> sobre el uso de la plataforma para mejorarla.
          Podemos compartir esas estadísticas con universidades, pero nunca permiten identificarte.
        </li>
      </ul>
    ),
  },
  {
    id: "base-legal",
    title: "Base legal",
    content: (
      <>
        <p>
          Tratamos tus datos conforme a la Ley Orgánica de Protección de Datos Personales del Ecuador (LOPDP) y su
          reglamento, con estas bases:
        </p>
        <ul>
          <li>
            <strong>La relación que aceptas al usar Tuto-U</strong> (nuestros Términos y Condiciones), para los datos
            de cuenta, de tutor y de tutorías, sin los cuales no podemos prestarte el servicio.
          </li>
          <li>
            <strong>Tu consentimiento</strong>, para los datos opcionales de perfil, como tu WhatsApp, tu descripción
            o tu foto. Puedes retirarlo en cualquier momento borrándolos desde tu perfil o escribiéndonos.
          </li>
          <li>
            <strong>Nuestro interés legítimo</strong> en mantener la plataforma segura y en mejorarla con
            estadísticas agregadas y anónimas.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "quien-ve",
    title: "Quién puede ver tus datos",
    content: (
      <ul>
        <li>
          <strong>Cualquier persona, sin iniciar sesión,</strong> puede ver el perfil público de un tutor: nombre,
          foto, descripción, cursos, tarifas, horarios, modalidad, calificación promedio, cantidad de calificaciones e
          insignia de mentor. Si no das ningún curso, tu perfil solo se ve con sesión iniciada.
        </li>
        <li>
          <strong>Los usuarios con sesión iniciada</strong> ven los nombres, fotos y datos de perfil de tutores y
          estudiantes dentro de la plataforma. De una tutoría abierta ven el tutor, el curso, el tema, la fecha, el
          precio, el lugar y cuántos cupos quedan. El enlace de la videollamada solo lo ven el tutor y los inscritos.
        </li>
        <li>
          <strong>Tu correo y tu WhatsApp nunca son públicos.</strong> Se comparten para que puedan coordinarse:
          <ul>
            <li>
              En una tutoría individual, los ve la otra persona solo cuando la solicitud fue{" "}
              <strong>aceptada</strong>.
            </li>
            <li>
              En una tutoría abierta, se comparten <strong>al instante</strong> cuando alguien se une, sin que nadie
              lo apruebe. El inscrito ve los del tutor y el tutor ve los de cada inscrito. Si publicas una, los verán
              todas las personas que se unan, hasta {MAX_CAPACITY} a la vez.
            </li>
            <li>La plataforma deja de mostrarlos si sales de la tutoría abierta o si la tutoría se cancela.</li>
          </ul>
        </li>
        <li>
          <strong>Quién se unió a una tutoría abierta</strong> solo lo ve el tutor; si hay un reporte, los
          administradores ven a sus dos partes. Los demás estudiantes, también los inscritos, ven cuántos cupos quedan,
          pero no quiénes son los otros. Si sales, el tutor ve que saliste.
        </li>
        <li>
          <strong>El motivo de una cancelación</strong> lo recibe por correo y lo ve en la plataforma la otra persona
          de la tutoría. En una abierta, todos los inscritos.
        </li>
        <li>
          <strong>Los administradores de Tuto-U</strong> pueden ver los datos de contacto de las partes de una sesión
          reportada, para revisar el reporte, y buscar cuentas por nombre o correo para gestionar suspensiones. Las
          notas internas y el resultado de un reporte solo los ven ellos. La plataforma no le avisa a la otra persona
          que la reportaron ni quién lo hizo.
        </li>
        <li>
          <strong>Quienes gestionan el programa de mentores</strong> ven el nombre y el correo de los mentores
          designados.
        </li>
        <li>
          <strong>El motivo de una suspensión</strong> lo ven los administradores y la persona suspendida, cuando
          intenta iniciar sesión.
        </li>
        <li>Los comentarios que dejas al calificar una sesión no se muestran en los perfiles.</li>
      </ul>
    ),
  },
  {
    id: "proveedores",
    title: "Proveedores y transferencias internacionales",
    content: (
      <>
        <p>
          No vendemos ni alquilamos tus datos. Para operar la plataforma usamos proveedores que los tratan solo por
          encargo nuestro y para prestarnos su servicio:
        </p>
        <ul>
          <li>
            <strong>Vercel Inc.</strong> (Estados Unidos): alojamiento de la aplicación, almacenamiento de las fotos
            de perfil y estadísticas agregadas de visitas.
          </li>
          <li>
            <strong>Neon</strong> (servidores de Amazon Web Services en Estados Unidos): la base de datos.
          </li>
          <li>
            <strong>Resend</strong> (Estados Unidos): el envío de correos de verificación y de notificaciones.
          </li>
        </ul>
        <p>
          Esto implica una transferencia internacional de datos a Estados Unidos. La hacemos para poder prestarte el
          servicio, y solo con proveedores que se comprometen por contrato a proteger los datos y a usarlos únicamente
          para lo que les encargamos.
        </p>
      </>
    ),
  },
  {
    id: "conservacion",
    title: "Cuánto tiempo los conservamos",
    content: (
      <ul>
        <li>Los datos de tu cuenta, mientras tu cuenta exista.</li>
        <li>
          Los códigos de verificación vencen a los 15 minutos y los enlaces para restablecer la contraseña, a la
          hora.
        </li>
        <li>
          Los contadores de intentos de contraseña dejan de usarse a los 15 minutos o a la hora, según el caso,
          y se borran con los siguientes inicios de sesión.
        </li>
        <li>La sesión en tu navegador vence tras 7 días sin uso.</li>
        <li>
          Si levantamos una suspensión, borramos su motivo y sus fechas. Si vence sola, los conservamos hasta que
          elimines tu cuenta o haya otra suspensión.
        </li>
        <li>
          Si eliminas tu cuenta, borramos o anonimizamos tus datos en ese momento. Conservamos, a nombre de «Cuenta
          eliminada», las tutorías individuales y abiertas que también forman parte del historial de otras personas,
          con las calificaciones de ambas partes y los comentarios que te dejaron. Borramos los comentarios que
          escribiste. En tus tutorías individuales y en las abiertas que publicaste, borramos también los motivos de
          cancelación y, salvo que la tutoría tenga un reporte, el lugar, el enlace y el tema, si lo escribiste tú.
        </li>
        <li>
          También conservamos los reportes: su texto, su resultado y las notas internas de los administradores.
        </li>
        <li>
          Si alguna de tus tutorías, individual o abierta, tuvo un reporte en los {REPORT_CONTACT_RETENTION_DAYS}{" "}
          días anteriores a eliminar tu cuenta, aunque ya lo hayamos revisado, los administradores conservan tu nombre
          y tu correo por {REPORT_CONTACT_RETENTION_DAYS} días más, solo para asuntos de ese reporte. También podemos
          conservar lo que nos exija una obligación legal.
        </li>
        <li>
          Las copias de seguridad de la base de datos pueden contener datos eliminados hasta que se reemplazan.
        </li>
      </ul>
    ),
  },
  {
    id: "derechos",
    title: "Tus derechos",
    content: (
      <>
        <p>Según la LOPDP, tienes derecho a:</p>
        <ul>
          <li>acceder a tus datos y saber cómo los tratamos;</li>
          <li>rectificarlos y actualizarlos;</li>
          <li>pedir que los eliminemos;</li>
          <li>oponerte a su tratamiento y pedir que lo suspendamos;</li>
          <li>recibirlos en un formato que puedas llevar a otro servicio (portabilidad);</li>
          <li>no ser objeto de decisiones basadas solo en tratamientos automatizados;</li>
          <li>retirar tu consentimiento cuando lo hayas dado.</li>
        </ul>
        <p>
          Puedes cambiar tu descripción, tu WhatsApp, tu modalidad, tus horarios, tus cursos y tus tarifas desde tu
          perfil. Desde{" "}
          <Link href={ACCOUNT_ROUTE} className="underline underline-offset-4">
            Tu cuenta y tus datos
          </Link>{" "}
          puedes descargar una copia de tus datos y eliminar tu cuenta. Para todo lo demás, incluido corregir tu
          nombre, escríbenos a <ContactEmailLink /> desde tu correo institucional. Responderemos dentro de los plazos
          que fija la LOPDP.
        </p>
        <p>
          Con la cuenta suspendida no puedes iniciar sesión, así que tampoco descargar tus datos ni eliminar la
          cuenta desde ahí. Escríbenos y atenderemos tu pedido.
        </p>
        <p>
          Si consideras que no atendimos tu pedido como corresponde, puedes acudir a la Superintendencia de
          Protección de Datos Personales.
        </p>
      </>
    ),
  },
  {
    id: "seguridad",
    title: "Seguridad",
    content: (
      <>
        <p>
          Toda la comunicación con Tuto-U viaja cifrada por HTTPS. Las contraseñas y los códigos de verificación se
          guardan como hash, cada acción comprueba quién la hace, y los datos de contacto solo se muestran a quien
          los necesita.
        </p>
        <p>
          Ningún sistema es infalible. Si ocurre un incidente que afecte tus datos, lo notificaremos a la autoridad
          y a las personas afectadas como exige la ley.
        </p>
      </>
    ),
  },
  {
    id: "menores",
    title: "Menores de edad",
    content: (
      <p>
        Tuto-U está pensado para estudiantes universitarios. Si eres menor de 18 años, necesitas la autorización de
        tu madre, padre o representante legal para usarlo, conforme a la ley.
      </p>
    ),
  },
  {
    id: "cookies",
    title: "Cookies y almacenamiento en tu navegador",
    content: (
      <>
        <p>Usamos solo lo estrictamente necesario para que la plataforma funcione:</p>
        <ul>
          <li>
            <strong>Cookie de sesión:</strong> te mantiene con la sesión iniciada. Vence tras 7 días sin uso o al
            cerrar sesión.
          </li>
          <li>
            <strong>Cookie de verificación:</strong> temporal, recuerda qué correo estás verificando durante el
            registro.
          </li>
          <li>
            <strong>Preferencia de tema:</strong> guardamos en tu navegador si prefieres el modo claro u oscuro.
          </li>
        </ul>
        <p>
          Las estadísticas de visitas (Vercel Web Analytics) no usan cookies ni nos permiten identificarte. No usamos
          cookies de publicidad ni de seguimiento entre sitios.
        </p>
      </>
    ),
  },
  {
    id: "cambios",
    title: "Cambios a esta política",
    content: (
      <p>
        Si cambiamos esta política, actualizaremos la fecha de arriba. Si el cambio es importante, te avisaremos por
        correo o con un aviso en la plataforma antes de que entre en vigencia.
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalDocument
      title="Política de Privacidad"
      lastUpdated={PRIVACY_LAST_UPDATED}
      intro={
        <p>
          Esta política explica qué datos personales trata Tuto-U, la plataforma de tutorías entre estudiantes, para
          qué los usamos, con quién los compartimos y cómo puedes ejercer tus derechos.
        </p>
      }
      sections={sections}
      related={{ href: "/terms", label: "página de Términos y Condiciones" }}
    />
  );
}
