package com.petly.auth;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.Date;
import java.util.UUID;
import java.util.concurrent.Executors;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.petly.usuarios.SincronizarRolDjango;
import com.petly.usuarios.Usuario;
import com.petly.usuarios.UsuarioRepository;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.verify;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {"petly.session.cookie-secure=true"})
@AutoConfigureMockMvc
@ActiveProfiles("test")
class SesionRenovableTest {
    private static final String ORIGIN = "http://localhost:5173";
    private static final String PASSWORD = "una-clave-de-prueba-123";
    private final ObjectMapper json = new ObjectMapper();

    @Autowired MockMvc mvc;
    @Autowired UsuarioRepository usuarios;
    @Autowired PasswordEncoder passwords;
    @Autowired JwtService jwt;
    @Autowired org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired RecuperacionTokenRepository recuperaciones;
    @MockitoBean SincronizarRolDjango sincronizadorRol;
    @Autowired SesionRenovableService sesiones;
    @Value("${spring.jwt.secret}") String key;

    private Usuario usuario() {
        String id = UUID.randomUUID().toString();
        return usuarios.saveAndFlush(new Usuario(id, id + "@petly.test", passwords.encode(PASSWORD), Usuario.Rol.ADOPTANTE));
    }

    @Test
    void renuevaAccesoVencidoYRotaConElMismoResultadoAntePerdidaDeRespuesta() throws Exception {
        Usuario usuario = usuario();
        var login = sesiones.iniciar(usuario);
        var vencido = Jwts.builder().issuer("petly-spring").audience().add("petly-django").and()
                .subject(usuario.getId().toString()).claim("type", "access").claim("version", 0)
                .expiration(Date.from(Instant.now().minusSeconds(10)))
                .signWith(Keys.hmacShaKeyFor(key.getBytes(StandardCharsets.UTF_8)), Jwts.SIG.HS256).compact();
        mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + vencido))
                .andExpect(status().isUnauthorized());

        String operation = UUID.randomUUID().toString();
        JsonNode first = refresh(login.renovacion(), operation, 200);
        JsonNode repeated = refresh(login.renovacion(), operation, 200);
        String rotated = first.get("refreshToken").asText();
        assertNotEquals(login.renovacion(), rotated);
        assertEquals(rotated, repeated.get("refreshToken").asText());
        refresh(login.renovacion(), UUID.randomUUID().toString(), 401);
        var claims = jwt.validarToken(first.get("token").asText());
        assertEquals(3600L, (claims.getExpiration().getTime() - claims.getIssuedAt().getTime()) / 1000);
        assertTrue(claims.getAudience().contains("petly-django"));
        mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + first.get("token").asText()))
                .andExpect(status().isOk());
    }

    @Test
    void concurrentesConLaMismaOperacionCompartenLaRotacion() throws Exception {
        String token = sesiones.iniciar(usuario()).renovacion();
        String operation = UUID.randomUUID().toString();
        try (var workers = Executors.newFixedThreadPool(2)) {
            var one = workers.submit(() -> sesiones.renovar(token, operation).renovacion());
            var two = workers.submit(() -> sesiones.renovar(token, operation).renovacion());
            assertEquals(one.get(), two.get());
        }
    }

    @Test
    void cookieWebProtegidaYLogoutRevocaElJwtActivo() throws Exception {
        Usuario usuario = usuario();
        var login = mvc.perform(post("/api/auth/login")
                .header("Origin", ORIGIN).header(SesionWeb.CANAL, "web")
                .contentType(APPLICATION_JSON).content(json.writeValueAsBytes(
                        java.util.Map.of("correo", usuario.getCorreo(), "password", PASSWORD))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.refreshToken").doesNotExist())
                .andExpect(header().string("Set-Cookie", containsString("HttpOnly")))
                .andExpect(header().string("Set-Cookie", containsString("Secure")))
                .andExpect(header().string("Set-Cookie", containsString("SameSite=Lax")))
                .andExpect(header().string("Access-Control-Allow-Credentials", "true"))
                .andReturn().getResponse();
        String value = login.getHeader("Set-Cookie").split(";", 2)[0].split("=", 2)[1];
        Cookie cookie = new Cookie(SesionWeb.COOKIE, value);
        String access = json.readTree(login.getContentAsByteArray()).get("token").asText();

        mvc.perform(post("/api/auth/refresh").cookie(cookie).header("Origin", ORIGIN)
                .contentType(APPLICATION_JSON).content("{}")).andExpect(status().isForbidden());
        mvc.perform(post("/api/auth/logout").cookie(cookie).header("Origin", "https://otro.example")
                .header(SesionWeb.CANAL, "web").contentType(APPLICATION_JSON).content("{}"))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/auth/logout").cookie(cookie).header("Origin", ORIGIN)
                .header(SesionWeb.CANAL, "web").contentType(APPLICATION_JSON).content("{}"))
                .andExpect(status().isNoContent()).andExpect(header().string("Set-Cookie", containsString("Max-Age=0")));
        mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + access))
                .andExpect(status().isUnauthorized());
        refresh(value, UUID.randomUUID().toString(), 401);
    }

    @Test
    void cambiarPasswordInvalidaTodasLasSesiones() throws Exception {
        Usuario usuario = usuario();
        var primera = sesiones.iniciar(usuario);
        var segunda = sesiones.iniciar(usuario);
        mvc.perform(post("/api/auth/password/change").header("Authorization", "Bearer " + primera.acceso().getToken())
                .contentType(APPLICATION_JSON).content(json.writeValueAsBytes(java.util.Map.of(
                        "passwordActual", PASSWORD, "nuevaPassword", "nueva-123456",
                        "nuevaPasswordConfirm", "nueva-123456")))).andExpect(status().isNoContent());
        refresh(primera.renovacion(), UUID.randomUUID().toString(), 401);
        refresh(segunda.renovacion(), UUID.randomUUID().toString(), 401);
    }

    @Test
    void rechazaUnaRenovacionVencida() throws Exception {
        var login = sesiones.iniciar(usuario());
        jdbc.update("UPDATE sesiones_renovables SET expira_en = ? WHERE id = ?",
                LocalDateTime.now().minusDays(1), login.renovacion().substring(0, 36));
        refresh(login.renovacion(), UUID.randomUUID().toString(), 401);
    }

    @Test
    void losPermisosAdministrativosSiguenElRolAsignado() throws Exception {
        Usuario cuenta = usuario();
        var sesionAnterior = sesiones.iniciar(cuenta);
        String autorizacionAnterior = "Bearer " + sesionAnterior.acceso().getToken();
        String alias = UUID.randomUUID().toString();
        Usuario admin = usuarios.saveAndFlush(
                new Usuario(alias, alias + "@petly.test", passwords.encode(PASSWORD), Usuario.Rol.ADMIN));
        String autorizacionAdmin = "Bearer " + sesiones.iniciar(admin).acceso().getToken();
        String ruta = "/api/admin/usuarios/" + cuenta.getId() + "/rol";
        String nuevoRol = "{\"rol\":\"ALBERGUE\",\"motivo\":\"Corrección confirmada\"}";

        mvc.perform(get("/api/admin/usuarios").header("Authorization", autorizacionAnterior))
                .andExpect(status().isForbidden());
        mvc.perform(patch(ruta).header("Authorization", autorizacionAnterior)
                .contentType(APPLICATION_JSON).content(nuevoRol)).andExpect(status().isForbidden());
        mvc.perform(patch(ruta).header("Authorization", autorizacionAdmin).contentType(APPLICATION_JSON)
                .content("{\"rol\":\"ALBERGUE\"}")).andExpect(status().isBadRequest());
        mvc.perform(patch(ruta).header("Authorization", autorizacionAdmin).contentType(APPLICATION_JSON)
                .content("{\"rol\":\"ADMIN\",\"motivo\":\"Solicitud de prueba\"}")).andExpect(status().isForbidden());
        mvc.perform(patch(ruta).header("Authorization", autorizacionAdmin)
                .contentType(APPLICATION_JSON).content(nuevoRol))
                .andExpect(status().isOk()).andExpect(jsonPath("$.rol").value("ALBERGUE"));
        verify(sincronizadorRol).sincronizar(argThat(usuario -> cuenta.getId().equals(usuario.getId())
                && usuario.getRol() == Usuario.Rol.ALBERGUE));
        String detalle = jdbc.queryForObject(
                "SELECT detalle FROM auditoria_evento WHERE actor_usuario_id = ? AND accion = ? AND recurso_id = ?",
                String.class, admin.getId(), "USUARIO_ROL_ACTUALIZADO", cuenta.getId().toString());
        org.junit.jupiter.api.Assertions.assertEquals("ADOPTANTE → ALBERGUE. Motivo: Corrección confirmada", detalle);

        mvc.perform(get("/api/admin/usuarios").header("Authorization", autorizacionAnterior))
                .andExpect(status().isUnauthorized());
        refresh(sesionAnterior.renovacion(), UUID.randomUUID().toString(), 401);
        Usuario actualizado = usuarios.findById(cuenta.getId()).orElseThrow();
        String autorizacionNueva = "Bearer " + sesiones.iniciar(actualizado).acceso().getToken();
        mvc.perform(get("/api/admin/usuarios").header("Authorization", autorizacionNueva))
                .andExpect(status().isForbidden());
    }

    @Test
    void soloElAdminSuspendeRevocaLaSesionYConsultaLaAuditoria() throws Exception {
        Usuario cuenta = usuario();
        var sesionCuenta = sesiones.iniciar(cuenta);
        String autorizacionCuenta = "Bearer " + sesionCuenta.acceso().getToken();
        String alias = UUID.randomUUID().toString();
        Usuario admin = new Usuario(alias, alias + "@petly.test", passwords.encode(PASSWORD), Usuario.Rol.ADMIN);
        admin.setFirstName("Ana");
        admin.setLastName("Prueba");
        usuarios.saveAndFlush(admin);
        String autorizacionAdmin = "Bearer " + sesiones.iniciar(admin).acceso().getToken();
        String ruta = "/api/admin/usuarios/" + cuenta.getId() + "/suspension";
        String motivo = "{\"motivo\":\"Incumplimiento de prueba\"}";

        mvc.perform(patch(ruta).header("Authorization", autorizacionCuenta)
                .contentType(APPLICATION_JSON).content(motivo)).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/auditoria").header("Authorization", autorizacionCuenta))
                .andExpect(status().isForbidden());
        mvc.perform(patch(ruta).header("Authorization", autorizacionAdmin)
                .contentType(APPLICATION_JSON).content(motivo)).andExpect(status().isOk());
        assertTrue(usuarios.findById(cuenta.getId()).orElseThrow().isCuentaSuspendida());
        assertEquals("Incumplimiento de prueba",
                usuarios.findById(cuenta.getId()).orElseThrow().getMotivoSuspension());
        mvc.perform(get("/api/auth/me").header("Authorization", autorizacionCuenta))
                .andExpect(status().isUnauthorized());
        refresh(sesionCuenta.renovacion(), UUID.randomUUID().toString(), 401);
        mvc.perform(post("/api/auth/login").contentType(APPLICATION_JSON)
                .content(json.writeValueAsBytes(java.util.Map.of("correo", cuenta.getCorreo(), "password", PASSWORD))))
                .andExpect(status().isLocked());
        mvc.perform(get("/api/admin/auditoria").header("Authorization", autorizacionAdmin)
                .param("actorId", admin.getId().toString()).param("accion", "USUARIO_SUSPENSION_APLICADA"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(1))
                .andExpect(jsonPath("$.content[0].actorNombre").value("Ana Prueba"))
                .andExpect(jsonPath("$.content[0].actorRol").value("ADMIN"))
                .andExpect(jsonPath("$.content[0].recursoId").value(cuenta.getId().toString()))
                .andExpect(jsonPath("$.content[0].ocurridoEn").exists());

        String reactivacion = "/api/admin/usuarios/" + cuenta.getId() + "/reactivacion";
        String autorizacionSinRolAdmin = "Bearer " + sesiones.iniciar(usuario()).acceso().getToken();
        mvc.perform(patch(reactivacion).header("Authorization", autorizacionSinRolAdmin))
                .andExpect(status().isForbidden());
        mvc.perform(patch(reactivacion).header("Authorization", autorizacionAdmin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.cuentaSuspendida").value(false));
        mvc.perform(patch(reactivacion).header("Authorization", autorizacionAdmin))
                .andExpect(status().isOk());
        mvc.perform(get("/api/auth/me").header("Authorization", autorizacionCuenta))
                .andExpect(status().isUnauthorized());
        mvc.perform(post("/api/auth/login").contentType(APPLICATION_JSON)
                .content(json.writeValueAsBytes(java.util.Map.of("correo", cuenta.getCorreo(), "password", PASSWORD))))
                .andExpect(status().isOk());
        mvc.perform(get("/api/admin/auditoria").header("Authorization", autorizacionAdmin)
                .param("actorId", admin.getId().toString()).param("accion", "USUARIO_SUSPENSION_LEVANTADA"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(1))
                .andExpect(jsonPath("$.content[0].recursoId").value(cuenta.getId().toString()));
    }

    @Test
    void soloAdminDaDeBajaOtraCuentaYRevocaSusAccesos() throws Exception {
        Usuario cuenta = usuario();
        jdbc.update("INSERT INTO acceso_user (id, usuario_spring_id) VALUES (?, ?)", -cuenta.getId(), cuenta.getId());
        var sesionCuenta = sesiones.iniciar(cuenta);
        String autorizacionCuenta = "Bearer " + sesionCuenta.acceso().getToken();
        String alias = UUID.randomUUID().toString();
        Usuario admin = usuarios.saveAndFlush(
                new Usuario(alias, alias + "@petly.test", passwords.encode(PASSWORD), Usuario.Rol.ADMIN));
        String autorizacionAdmin = "Bearer " + sesiones.iniciar(admin).acceso().getToken();
        String ruta = "/api/admin/usuarios/" + cuenta.getId();

        mvc.perform(delete(ruta).header("Authorization", autorizacionCuenta)).andExpect(status().isForbidden());
        mvc.perform(delete("/api/admin/usuarios/" + admin.getId()).header("Authorization", autorizacionAdmin))
                .andExpect(status().isConflict());
        for (int intento = 0; intento < 2; intento++) {
            mvc.perform(delete(ruta).header("Authorization", autorizacionAdmin)).andExpect(status().isNoContent());
        }

        assertTrue(usuarios.findById(cuenta.getId()).orElseThrow().isCuentaEliminada());
        assertEquals(Boolean.FALSE, jdbc.queryForObject("SELECT is_active FROM acceso_user WHERE usuario_spring_id = ?",
                Boolean.class, cuenta.getId()));
        mvc.perform(get("/api/admin/usuarios").header("Authorization", autorizacionAdmin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == " + cuenta.getId() + ")]").isEmpty());
        mvc.perform(get("/api/auth/me").header("Authorization", autorizacionCuenta)).andExpect(status().isUnauthorized());
        refresh(sesionCuenta.renovacion(), UUID.randomUUID().toString(), 401);
        mvc.perform(post("/api/auth/login").contentType(APPLICATION_JSON)
                .content(json.writeValueAsBytes(java.util.Map.of("correo", cuenta.getCorreo(), "password", PASSWORD))))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/admin/auditoria").header("Authorization", autorizacionAdmin)
                .param("actorId", admin.getId().toString()).param("accion", "USUARIO_BAJA_ADMINISTRATIVA"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(1))
                .andExpect(jsonPath("$.content[0].recursoId").value(cuenta.getId().toString()));
    }

    @Test
    void listadoYResumenDeUsuariosExcluyenLasBajas() throws Exception {
        String alias = UUID.randomUUID().toString();
        Usuario admin = usuarios.saveAndFlush(
                new Usuario(alias, alias + "@petly.test", passwords.encode(PASSWORD), Usuario.Rol.ADMIN));
        String autorizacion = "Bearer " + sesiones.iniciar(admin).acceso().getToken();
        String ruta = "/api/admin/usuarios/resumen";
        var inicial = mvc.perform(get(ruta).header("Authorization", autorizacion))
                .andExpect(status().isOk()).andReturn();
        long totalInicial = json.readTree(inicial.getResponse().getContentAsByteArray()).get("total").asLong();

        Usuario activa = usuario();
        Usuario suspendida = usuario();
        suspendida.setCuentaSuspendida(true);
        usuarios.saveAndFlush(suspendida);
        Usuario baja = usuario();
        baja.setCuentaEliminada(true);
        usuarios.saveAndFlush(baja);

        mvc.perform(get(ruta).header("Authorization", autorizacion))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(totalInicial + 2))
                .andExpect(jsonPath("$.recientes[0].id").value(suspendida.getId()))
                .andExpect(jsonPath("$.recientes[1].id").value(activa.getId()));
        mvc.perform(get("/api/admin/usuarios").header("Authorization", autorizacion))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(totalInicial + 2))
                .andExpect(jsonPath("$[?(@.id == " + activa.getId() + " && @.cuentaSuspendida == false)]").isNotEmpty())
                .andExpect(jsonPath("$[?(@.id == " + suspendida.getId() + " && @.cuentaSuspendida == true)]").isNotEmpty())
                .andExpect(jsonPath("$[?(@.id == " + baja.getId() + ")]").isEmpty());
        mvc.perform(get(ruta).param("pagina", "1000000").header("Authorization", autorizacion))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(totalInicial + 2))
                .andExpect(jsonPath("$.recientes").isEmpty());
    }

    @Test
    void configuracionAdminSeReflejaEnLaConsultaDeImagenYEnSesionesNuevas() throws Exception {
        String alias = UUID.randomUUID().toString();
        Usuario admin = usuarios.saveAndFlush(
                new Usuario(alias, alias + "@petly.test", passwords.encode(PASSWORD), Usuario.Rol.ADMIN));
        Usuario cuenta = usuario();
        var sesion = sesiones.iniciar(cuenta);
        String autorizacionAdmin = "Bearer " + sesiones.iniciar(admin).acceso().getToken();
        String autorizacionCuenta = "Bearer " + sesion.acceso().getToken();
        String rutaAdmin = "/api/admin/configuracion-global";
        String rutaLimite = "/api/configuracion/limite-imagen";
        String valores = "{\"maxImagenMb\":8,\"expiracionSesionDias\":2}";

        mvc.perform(get(rutaLimite)).andExpect(status().isUnauthorized());
        mvc.perform(put(rutaAdmin).header("Authorization", autorizacionCuenta)
                .contentType(APPLICATION_JSON).content(valores)).andExpect(status().isForbidden());
        try {
            mvc.perform(put(rutaAdmin).header("Authorization", autorizacionAdmin)
                    .contentType(APPLICATION_JSON).content(valores)).andExpect(status().isOk());
            mvc.perform(get(rutaLimite).header("Authorization", autorizacionCuenta))
                    .andExpect(status().isOk())
                    .andExpect(header().string("Cache-Control", "no-store"))
                    .andExpect(jsonPath("$.maxImagenMb").value(8))
                    .andExpect(jsonPath("$.expiracionSesionDias").doesNotHaveJsonPath());
            Instant inicio = Instant.now();
            Instant vencimiento = sesiones.iniciar(cuenta).expiraEn();
            assertFalse(vencimiento.isBefore(inicio.plus(2, ChronoUnit.DAYS)));
            assertFalse(vencimiento.isAfter(Instant.now().plus(2, ChronoUnit.DAYS)));
        } finally {
            jdbc.update("UPDATE configuracion_global SET max_imagen_mb = 5, expiracion_sesion_dias = 30 WHERE clave = 'GLOBAL'");
        }
    }

    @Test
    void confirmarRestablecimientoRevocaRenovacionYAcceso() throws Exception {
        Usuario usuario = usuario();
        var login = sesiones.iniciar(usuario);
        String codigo = UUID.randomUUID().toString();
        recuperaciones.saveAndFlush(new RecuperacionToken(usuario.getId(), AuthService.hash(codigo),
                LocalDateTime.now().plusMinutes(10)));
        mvc.perform(post("/api/auth/password/reset/confirm").contentType(APPLICATION_JSON)
                .content(json.writeValueAsBytes(java.util.Map.of("token", codigo,
                        "nuevaPassword", "nueva-123456", "nuevaPasswordConfirm", "nueva-123456"))))
                .andExpect(status().isOk());
        refresh(login.renovacion(), UUID.randomUUID().toString(), 401);
        mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + login.acceso().getToken()))
                .andExpect(status().isUnauthorized());
    }

    private JsonNode refresh(String token, String operation, int statusCode) throws Exception {
        var result = mvc.perform(post("/api/auth/refresh").contentType(APPLICATION_JSON)
                .content(json.writeValueAsBytes(java.util.Map.of("refreshToken", token, "requestId", operation))))
                .andExpect(status().is(statusCode)).andReturn().getResponse();
        return json.readTree(result.getContentAsByteArray());
    }
}
