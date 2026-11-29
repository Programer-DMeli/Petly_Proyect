package com.petly.usuarios.dto;

import java.time.LocalDateTime;
import java.util.List;

public record ResumenUsuariosResponse(long total, List<UsuarioReciente> recientes) {
    public record UsuarioReciente(long id, String nombre, LocalDateTime creadoEn) {}
}
