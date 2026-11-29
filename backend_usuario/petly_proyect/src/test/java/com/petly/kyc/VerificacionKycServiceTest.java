package com.petly.kyc;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.sql.ResultSet;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;

class VerificacionKycServiceTest {
    @Test
    void compruebaElDniGuardadoConFechaYUbigeoSinFotos() throws Exception {
        var jdbc = mock(JdbcTemplate.class);
        var proveedor = mock(ReniecClient.class);
        var fila = mock(ResultSet.class);
        var emision = LocalDate.of(2024, 3, 12);
        when(fila.getString("dni")).thenReturn("12345678");
        when(fila.getString("nombres")).thenReturn("Ana");
        when(fila.getString("apellidos")).thenReturn("Pérez");
        when(fila.getString("estado")).thenReturn("PENDIENTE");
        when(fila.getObject("fecha_emision", LocalDate.class)).thenReturn(emision);
        when(fila.getString("codigo_ubigeo")).thenReturn("010101");
        when(jdbc.query(anyString(), any(RowMapper.class), eq(1L), eq(7L))).thenAnswer(call -> {
            RowMapper<?> mapper = call.getArgument(1);
            return List.of(mapper.mapRow(fila, 0));
        });
        when(proveedor.consultar("12345678", "Ana", "Pérez")).thenReturn(new ReniecResponse(true, "ref"));
        when(proveedor.getProvider()).thenReturn("API Perú");
        when(jdbc.update(anyString(), eq("VERIFICADO"), eq(true), eq("API Perú"), eq("ref"),
                eq(1L), eq(7L), eq("12345678"), eq("Ana"), eq("Pérez"), eq(emision), eq("010101")))
                .thenReturn(1);
        when(jdbc.queryForObject(anyString(), any(RowMapper.class), eq(1L)))
                .thenReturn(LocalDateTime.of(2026, 11, 28, 15, 0));

        var resultado = new VerificacionKycService(jdbc, proveedor).verificar(1L, 7L);

        assertEquals("VERIFICADO", resultado.get("estado"));
        assertEquals(true, resultado.get("coincide"));
    }

    @Test
    void trataLasDecisionesAutomaticasYManualesComoEstadosFinales() {
        assertTrue(VerificacionKycService.estadoTerminal("VERIFICADO"));
        assertTrue(VerificacionKycService.estadoTerminal("APROBADO_MANUAL"));
        assertTrue(VerificacionKycService.estadoTerminal("RECHAZADO_MANUAL"));
    }

    @Test
    void permiteContinuarSoloLosEstadosPendientes() {
        assertFalse(VerificacionKycService.estadoTerminal("PENDIENTE"));
        assertFalse(VerificacionKycService.estadoTerminal("PENDIENTE_REVISION"));
        org.junit.jupiter.api.Assertions.assertTrue(VerificacionKycService.estadoPendienteRevision("PENDIENTE_REVISION"));
        org.junit.jupiter.api.Assertions.assertFalse(VerificacionKycService.estadoPendienteRevision("PENDIENTE"));
    }
}
