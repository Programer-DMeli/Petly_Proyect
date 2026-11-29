package com.petly.notificaciones;

import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * Canales habilitados para las alertas de un usuario (US-45).
 * Los nulos permiten detectar campos omitidos en el PUT.
 */
public record PreferenciaNotificacion(
        Boolean email, Boolean whatsapp, Boolean push,
        @JsonProperty(access = JsonProperty.Access.READ_ONLY) Boolean configuradas) {
    public PreferenciaNotificacion(Boolean email, Boolean whatsapp, Boolean push) {
        this(email, whatsapp, push, true);
    }

    public static PreferenciaNotificacion porDefecto() {
        return new PreferenciaNotificacion(true, true, true, false);
    }

    public boolean completa() {
        return email != null && whatsapp != null && push != null;
    }
}
