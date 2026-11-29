package com.petly.usuarios.dto;

import com.petly.usuarios.Usuario;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ActualizarRolRequest(
        @NotNull Usuario.Rol rol,
        @NotBlank @Size(max = 500) String motivo) {}
