package com.petly.privacidad;

import java.time.LocalDateTime;
import java.util.Optional;
import java.util.UUID;

import com.petly.auth.RecuperacionTokenRepository;
import com.petly.auth.SesionRenovableService;
import com.petly.common.exception.ApiException;
import com.petly.usuarios.Usuario;
import com.petly.usuarios.UsuarioRepository;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.web.client.RestTemplate;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServiceUnavailable;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class PrivacidadExportacionPdfTest {
    @Test
    void enviaLosDatosDeLaCuentaAlGeneradorDjangoYRecibeElPdf() {
        var usuario = new Usuario("adoptante-prueba", "adoptante@example.test", "hash-de-prueba", Usuario.Rol.ADOPTANTE);
        usuario.setId(41L);
        usuario.setCreatedAt(LocalDateTime.of(2026, 11, 28, 9, 30));
        var usuarios = mock(UsuarioRepository.class);
        when(usuarios.findById(41L)).thenReturn(Optional.of(usuario));
        var operaciones = mock(SolicitudPrivacidadRepository.class);
        when(operaciones.save(any(SolicitudPrivacidad.class))).thenAnswer(invocacion -> invocacion.getArgument(0));
        var cliente = new RestTemplate();
        var servidor = MockRestServiceServer.bindTo(cliente).build();
        var servicio = new PrivacidadService(operaciones, usuarios,
                mock(RecuperacionTokenRepository.class), mock(SesionRenovableService.class),
                cliente, mock(JdbcTemplate.class), mock(PlatformTransactionManager.class),
                "http://django.test", "clave-de-prueba");
        var operacion = UUID.randomUUID();
        var pdf = new byte[] {'%', 'P', 'D', 'F', '-'};
        servidor.expect(requestTo("http://django.test/api/acceso/interno/privacidad/exportacion/pdf/"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("X-Internal-Secret", "clave-de-prueba"))
                .andExpect(jsonPath("$.usuario_spring_id").value(41))
                .andExpect(jsonPath("$.operacion_id").value(operacion.toString()))
                .andExpect(jsonPath("$.spring_boot.cuenta.id").value(41))
                .andExpect(jsonPath("$.spring_boot.cuenta.creada_en").exists())
                .andRespond(withSuccess(pdf, MediaType.APPLICATION_PDF));

        assertArrayEquals(pdf, servicio.exportarPdf(41L, operacion));
        servidor.verify();

        servidor.reset();
        servidor.expect(requestTo("http://django.test/api/acceso/interno/privacidad/exportacion/pdf/"))
                .andRespond(withServiceUnavailable());
        var error = assertThrows(ApiException.class, () -> servicio.exportarPdf(41L, UUID.randomUUID()));
        assertEquals(503, error.status);
        servidor.verify();
    }
}
