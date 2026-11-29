package com.petly.asistente;

import java.text.Normalizer;
import java.util.Locale;
import java.util.Map;

/** Static Petly Web guidance for provider outages. Only the latest question selects a verified answer. */
final class ChatLocalGuide {
    private static final String PREFIX = "Guía local de Petly. La respuesta en línea no está disponible en este momento.\n\n";
    private static final Map<String, String> SHELTER = Map.of(
            "como registro una mascota",
            "En Petly Web, abre Mascotas registradas y elige Registrar mascota. Completa la ficha, revisa los campos obligatorios y guarda. Puedes revisar la ficha desde el listado.",
            "donde reviso las solicitudes",
            "En Petly Web, abre Solicitudes desde el menú lateral. Selecciona la solicitud para revisar la ficha y su estado.",
            "como actualizo los datos del albergue",
            "En Petly Web, abre Datos del albergue desde el menú lateral. Revisa la información institucional y guarda los cambios con Actualizar albergue.",
            "como redacto el perfil de una mascota",
            "En Petly Web, abre la ficha desde Mascotas registradas. Describe lo que el albergue ha observado sobre su carácter, rutina y convivencia. Indica qué datos quedan por confirmar.");
    private static final Map<String, String> ADOPTER = Map.of(
            "como empiezo una adopcion",
            "En Petly Web, abre Explorar mascotas, elige una mascota disponible y revisa su ficha. Desde ahí puedes empezar la solicitud. Consulta su avance en Mis solicitudes.",
            "como completo mi cuestionario",
            "En Petly Web, abre Mi cuestionario. Responde según tu situación actual. Puedes guardar un borrador y revisar tus respuestas antes de finalizar.",
            "donde veo mis solicitudes",
            "En Petly Web, abre Mis solicitudes desde el menú lateral. Selecciona una solicitud para consultar el estado y su historial.",
            "como preparo mi hogar para una mascota",
            "Prepara un lugar tranquilo y seguro con agua y un espacio de descanso. Consulta al albergue por la rutina y las necesidades conocidas de esa mascota antes de su llegada.");

    private ChatLocalGuide() {}

    static String reply(ChatRequest request, String role) {
        String question = request.messages().getLast().text().toLowerCase(Locale.ROOT);
        String normalized = Normalizer.normalize(question, Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .replaceAll("[^a-z0-9]+", " ")
                .strip();
        boolean shelter = "ALBERGUE".equals(role);
        var answers = shelter ? SHELTER : ADOPTER;
        String topics = shelter ? "registrar mascotas, revisar solicitudes o actualizar los datos del albergue"
                : "empezar una adopción, completar el cuestionario o revisar solicitudes";
        return PREFIX + answers.getOrDefault(normalized, "Puedo orientarte sobre cómo " + topics
                + ". Para otras preguntas, vuelve a consultar cuando esté disponible la respuesta en línea.");
    }
}
