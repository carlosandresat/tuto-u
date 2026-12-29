import { RATING_PROMPT_DAYS } from "@/lib/booking-rules";
import {
  JOIN_DEADLINE_HOURS,
  JOIN_LIMIT,
  JOIN_LIMIT_WINDOW_HOURS,
  MAX_CAPACITY,
  MAX_PUBLISH_DAYS,
  MIN_CAPACITY,
  MIN_PUBLISH_HOURS,
} from "@/lib/open-session-rules";

export const faq = [
    {
      section: "Uso General",
      questions: [
        {
          questionTitle: "¿Cómo me registro en Tuto-U?",
          answer: "Para registrarte, visita nuestra página de inicio y haz clic en \"Registrarse\". Completa el formulario con tu información personal y dirección de correo institucional."
        },
        {
          questionTitle: "¿Es necesario tener una dirección de correo institucional para usar Tuto-U?",
          answer: "Sí, necesitas una dirección de correo institucional para garantizar que eres parte de la comunidad educativa de Yachay Tech y para mantener un entorno seguro."
        },
        {
          questionTitle: "¿Cómo actualizo mi perfil?",
          answer: "Accede a Tuto-U y selecciona \"Mi perfil\" para actualizar tu información personal, configuración como tutor o ver tus logros."
        },
        {
          questionTitle: "¿Tuto-U tiene una app móvil?",
          answer: "Actualmente, Tuto-U solo está disponible como aplicación web, pero puede que a futuro trabajemos en una versión móvil."
        }
      ]
    },
    {
      section: "Tutorías y Sesiones",
      questions: [
        {
          questionTitle: "¿Cómo puedo solicitar una tutoría?",
          answer: "En la sección \"Inicio\", da click en el botón de \"Solicitar Tutoría\" de cualquiera de las asignaturas, elige la fecha, la hora y el tutor disponible, y envía tu solicitud."
        },
        {
          questionTitle: "¿Qué es una tutoría abierta?",
          answer: `Es una sesión que un tutor publica para varias personas, de ${MIN_CAPACITY} a ${MAX_CAPACITY}. Antes de unirte ves la materia, el tema, la hora, el lugar, el precio y cuántos cupos quedan. El precio es por persona.`
        },
        {
          questionTitle: "¿Cómo me uno a una tutoría abierta?",
          answer: `En "Tutorías abiertas", elige una y pulsa "Unirme". Entras al instante, sin esperar respuesta, y te enviamos un correo con el evento para tu calendario. La inscripción cierra ${JOIN_DEADLINE_HOURS} horas antes del inicio. Puedes unirte a ${JOIN_LIMIT} cada ${JOIN_LIMIT_WINDOW_HOURS} horas, contando las que dejaste.`
        },
        {
          questionTitle: "¿Puedo salir de una tutoría abierta?",
          answer: `Sí, desde la sección "Inicio", hasta la hora en que empieza y sin penalización. Tu cupo queda libre. Si sales en las últimas ${JOIN_DEADLINE_HOURS} horas, ya no podrás volver.`
        },
        {
          questionTitle: "¿Cómo publico una tutoría abierta?",
          answer: `Primero agrega en "Mi perfil" las materias que das. Después, en "Tutorías abiertas", pulsa "Publicar" y elige la materia, el tema, la hora, el lugar o enlace, el cupo y el precio por persona. Se publica entre ${MIN_PUBLISH_HOURS} horas y ${MAX_PUBLISH_DAYS} días antes. Si es presencial, comprueba que el lugar tenga aforo para todos: Tuto-U no lo reserva.`
        },
        {
          questionTitle: "¿Quién ve mi correo y mi WhatsApp?",
          answer: "En una tutoría individual, la otra persona, solo cuando la solicitud es aceptada. En una abierta, el tutor y cada inscrito ven el contacto del otro desde que alguien se une, pero los inscritos no ven quiénes son los demás. Si hay un reporte, los administradores también pueden verlos para revisarlo."
        },
        {
          questionTitle: "¿Qué debo hacer si mi tutor no se presenta?",
          answer: "Puedes reportar la inasistencia desde la sección \"Inicio\" y considerar reprogramar la tutoría."
        },
        {
          questionTitle: "¿Puedo cancelar una tutoría solicitada?",
          answer: "Sí, puedes cancelar una tutoría antes de que esta comience desde la sección de \"Inicio\". Si quieres, escribe el motivo: la otra persona lo verá."
        },
        {
          questionTitle: "¿Cómo funciona el sistema de calificación?",
          answer: `Cuando termina la sesión puedes calificar a tu tutor o estudiante y dejar un comentario, hasta ${RATING_PROMPT_DAYS} días después de su inicio. Los perfiles muestran el promedio, no los comentarios.`
        },
        {
          questionTitle: "¿Qué pasa si tengo un problema durante una sesión?",
          answer: "Desde que empieza la sesión puedes usar la función \"Reportar\" para contarnos cualquier inconveniente, aunque ya la hayas calificado. Te avisaremos por correo cuando revisemos tu reporte."
        }
      ]
    },
    {
      section: "Problemas Técnicos",
      questions: [
        {
          questionTitle: "¿Qué hago si olvido mi contraseña?",
          answer: "Usa la opción \"Olvidé mi contraseña\" en la pantalla de inicio de sesión para recibir instrucciones sobre cómo restablecerla."
        },
        {
          questionTitle: "¿Cómo reporto un error técnico en la plataforma?",
          answer: "Puedes reportar errores técnicos a través de nuestras redes sociales o al correo: carlos.arevalo@yachaytech.edu.ec proporcionando detalles específicos sobre el problema."
        },
        {
          questionTitle: "¿Es seguro usar Tuto-U?",
          answer: "Absolutamente, empleamos protocolos de seguridad modernos para proteger tus datos y la interacción en nuestra plataforma."
        },
        {
          questionTitle: "¿Puedo acceder a Tuto-U desde cualquier dispositivo?",
          answer: "Sí, nuestra plataforma es compatible con la mayoría de los navegadores modernos en dispositivos móviles y de escritorio."
        },
        {
          questionTitle: "¿Qué debo hacer si no recibo correos de notificaciones de Tuto-U?",
          answer: "Verifica tu carpeta de spam y asegúrate de que los correos de Tuto-U no estén bloqueados."
        }
      ]
    }
  ];