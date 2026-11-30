package com.petly.resenas;

import java.time.LocalDateTime;

import com.fasterxml.jackson.annotation.JsonProperty;

public record ResenaItem(
        Long id,
        TipoResena tipo,
        Integer calificacion,
        String comentario,
        @JsonProperty("respuesta_albergue") String respuestaAlbergue,
        @JsonProperty("creado_en") LocalDateTime creadoEn) {
}
