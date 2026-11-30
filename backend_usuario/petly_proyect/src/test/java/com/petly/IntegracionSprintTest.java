package com.petly;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import static org.junit.jupiter.api.Assertions.*;
import java.util.*;
import java.time.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.SimpleMailMessage;
import org.mockito.ArgumentCaptor;
import static org.mockito.Mockito.*;
import com.petly.auth.*;
import com.petly.usuarios.*;
import com.petly.perfiles.PerfilService;
import org.springframework.security.crypto.password.PasswordEncoder;
import com.fasterxml.jackson.databind.ObjectMapper;
@SpringBootTest @AutoConfigureMockMvc @ActiveProfiles("test")
class IntegracionSprintTest {
 @Autowired MockMvc mvc; @Autowired JdbcTemplate db; @Autowired UsuarioRepository users;
 @Autowired PasswordEncoder encoder; @Autowired JwtService jwt; @Autowired PerfilService perfil;
 @MockitoBean JavaMailSender mail;
 ObjectMapper json=new ObjectMapper();
 String token(String role) {
  Usuario u=users.save(new Usuario("test_"+UUID.randomUUID(),UUID.randomUUID()+"@example.test",encoder.encode("password123"),Usuario.Rol.valueOf(role)));
  return jwt.generarToken(u);
 }
 long uid(String token) {return Long.parseLong(jwt.validarToken(token).getSubject());}
 @BeforeEach void fixtures() {
  db.update("DELETE FROM autorizaciones_consulta");db.update("DELETE FROM mascotas_mascota");db.update("DELETE FROM albergues");db.update("DELETE FROM acceso_user");
  db.update("UPDATE mascotas_reglacompatibilidad SET peso_vivienda=30,peso_rutina=35,peso_convivencia=35,version_reglas=1,actualizado_por_spring_id=NULL WHERE id=1");
  db.update("INSERT INTO acceso_user (id, usuario_spring_id) VALUES (100,100)");
  db.update("INSERT INTO albergues VALUES (100,'Refugio ejemplo','Lima',100,TRUE)");
  for(int i=1;i<=4;i++) db.update("INSERT INTO mascotas_mascota VALUES (?,?,'PERRO','MEDIANO',2,0,'POR_EVALUAR','MEDIA','Descripción',100,'DISPONIBLE','mascotas/luna.png')",i,"Luna "+i);
 }
 @Test void partialAndFinalPersistAndFalseIsNotNull() throws Exception {
  String t=token("ADOPTANTE");
  String header=new String(java.util.Base64.getUrlDecoder().decode(t.split("\\.")[0]));
  assertTrue(header.contains("HS256"));
  mvc.perform(patch("/api/perfil").header("Authorization","Bearer "+t).contentType(MediaType.APPLICATION_JSON).content("{\"tieneNinos\":false}"))
   .andExpect(status().isOk()).andExpect(jsonPath("$.tieneNinos").value(false)).andExpect(jsonPath("$.tieneOtrasMascotas").isEmpty());
  mvc.perform(patch("/api/perfil").header("Authorization","Bearer "+t).contentType(MediaType.APPLICATION_JSON).content("{\"finalizado\":true}"))
   .andExpect(status().isBadRequest()).andExpect(jsonPath("$.campos.vivienda").exists());
  mvc.perform(patch("/api/perfil").header("Authorization","Bearer "+t).contentType(MediaType.APPLICATION_JSON).content("{\"vivienda\":\"Departamento\",\"horasFuera\":8.5,\"presupuesto\":150.25,\"tieneOtrasMascotas\":false,\"finalizado\":true}"))
   .andExpect(status().isOk()).andExpect(jsonPath("$.finalizado").value(true));
  assertEquals(false,perfil.get(uid(t)).get("tieneNinos"));
  mvc.perform(get("/api/perfil").header("Authorization","Bearer "+token("ADOPTANTE")))
   .andExpect(status().isOk()).andExpect(jsonPath("$.vivienda").isEmpty());
  mvc.perform(patch("/api/perfil").header("Authorization","Bearer "+t).contentType(MediaType.APPLICATION_JSON).content("{\"usuarioId\":1}"))
   .andExpect(status().isBadRequest());
 }
 @Test void validationAndRoleDenied() throws Exception {
  String t=token("ADOPTANTE");
  for(String body:List.of("{\"horasFuera\":24.01}","{\"presupuesto\":-1}","{\"tieneNinos\":\"false\"}","{\"presupuesto\":1.234}"))
   mvc.perform(patch("/api/perfil").header("Authorization","Bearer "+t).contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isBadRequest());
  mvc.perform(get("/api/perfil").header("Authorization","Bearer "+token("ALBERGUE"))).andExpect(status().isForbidden());
 }
 @Test void catalogRealCombinationPaginationAndStatus() throws Exception {
  String t=token("ADOPTANTE");
  mvc.perform(get("/api/catalogo").param("especie","Perro").param("tamano","Mediano").param("temperamento","Por evaluar").param("edadMinimaMeses","24").param("edadMaximaMeses","24").param("page","2").param("pageSize","2").header("Authorization","Bearer "+t))
   .andExpect(status().isOk()).andExpect(jsonPath("$.total").value(4)).andExpect(jsonPath("$.items[0].id").value(3));
  db.update("UPDATE mascotas_mascota SET estado='ADOPTADO' WHERE id=1");
  mvc.perform(get("/api/catalogo/1").header("Authorization","Bearer "+t)).andExpect(jsonPath("$.estado").value("Adoptado")).andExpect(jsonPath("$.edadMeses").value(24));
  mvc.perform(get("/api/catalogo").param("edadMinimaMeses","25").param("edadMaximaMeses","24").header("Authorization","Bearer "+t)).andExpect(status().isBadRequest());
  mvc.perform(get("/api/catalogo").param("search","%'").header("Authorization","Bearer "+t)).andExpect(status().isOk()).andExpect(jsonPath("$.total").value(0));
 }
 @Test void catalogoDeAlbergueAislaBusquedaPaginacionYFotos() throws Exception {
  String auth = "Bearer " + token("ADOPTANTE");
  db.update("INSERT INTO albergues VALUES (101,'Segundo refugio','Lima',100,TRUE)");
  db.update("UPDATE mascotas_mascota SET albergue_id=101, foto_principal='mascotas/otro.png' WHERE id IN (2,4)");
  db.update("UPDATE mascotas_mascota SET estado='EN_PROCESO' WHERE id=3");

  for (int albergueId : List.of(100, 101)) {
   String url = "/api/catalogo/albergues/" + albergueId + "/mascotas";
   mvc.perform(get(url).param("search", "Luna").param("pageSize", "1").header("Authorization", auth))
       .andExpect(status().isOk())
       .andExpect(jsonPath("$.total").value(albergueId == 100 ? 1 : 2))
       .andExpect(jsonPath("$.items[0].albergueId").value(albergueId))
       .andExpect(jsonPath("$.items[0].id").value(albergueId == 100 ? 1 : 2))
       .andExpect(jsonPath("$.items[0].fotografiaUrl").value(
           org.hamcrest.Matchers.endsWith(albergueId == 100 ? "/luna.png" : "/otro.png")));
   var secondPage = mvc.perform(get(url).param("search", "Luna").param("pageSize", "1").param("page", "2")
       .header("Authorization", auth)).andExpect(status().isOk());
   if (albergueId == 100) secondPage.andExpect(jsonPath("$.items").isEmpty());
   else secondPage.andExpect(jsonPath("$.items[0].id").value(4))
       .andExpect(jsonPath("$.items[0].albergueId").value(101));
  }

  mvc.perform(get("/api/catalogo/albergues/100/mascotas").param("search", "Luna 2").header("Authorization", auth))
      .andExpect(status().isOk()).andExpect(jsonPath("$.total").value(0));
  mvc.perform(get("/api/catalogo/albergues/100/mascotas")).andExpect(status().isUnauthorized());
 }
 @Test void selectorCuentaMascotasPresentesYDisponiblesSoloCuandoSeSolicita() throws Exception {
  String auth = "Bearer " + token("ADOPTANTE");
  db.update("INSERT INTO albergues VALUES (101,'Z Refugio vacío','Lima',100,TRUE)");
  db.update("INSERT INTO albergues VALUES (102,'Refugio inactivo','Lima',100,FALSE)");
  db.update("UPDATE mascotas_mascota SET estado='EN_PROCESO' WHERE id=2");
  db.update("UPDATE mascotas_mascota SET estado='ADOPTADO' WHERE id=3");
  db.update("UPDATE mascotas_mascota SET albergue_id=102 WHERE id=4");

  mvc.perform(get("/api/catalogo/albergues").param("incluirConteos", "true").header("Authorization", auth))
      .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(2))
      .andExpect(jsonPath("$[0].id").value(100))
      .andExpect(jsonPath("$[0].mascotas_disponibles").value(1))
      .andExpect(jsonPath("$[0].mascotas_en_albergue").value(2))
      .andExpect(jsonPath("$[1].id").value(101))
      .andExpect(jsonPath("$[1].mascotas_disponibles").value(0))
      .andExpect(jsonPath("$[1].mascotas_en_albergue").value(0));
  mvc.perform(get("/api/catalogo/albergues").header("Authorization", auth))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$[0].mascotas_en_albergue").doesNotExist());
 }
 @Test void portadaPublicaSoloExponeTarjetasDisponiblesDeAlberguesActivos() throws Exception {
  db.update("UPDATE mascotas_mascota SET estado='EN_PROCESO' WHERE id=2");
  db.update("UPDATE mascotas_mascota SET estado='ADOPTADO' WHERE id=3");
  db.update("INSERT INTO albergues VALUES (101,'Refugio inactivo','Lima',100,FALSE)");
  db.update("UPDATE mascotas_mascota SET albergue_id=101 WHERE id=4");
  mvc.perform(get("/api/catalogo/destacadas"))
   .andExpect(status().isOk())
   .andExpect(jsonPath("$.length()").value(1))
   .andExpect(jsonPath("$[0].length()").value(5))
   .andExpect(jsonPath("$[0].id").value(1))
   .andExpect(jsonPath("$[0].nombre").value("Luna 1"))
   .andExpect(jsonPath("$[0].edadMeses").value(24))
   .andExpect(jsonPath("$[0].descripcion").value("Descripción"))
   .andExpect(jsonPath("$[0].fotografiaUrl").value(org.hamcrest.Matchers.endsWith("/mascotas/luna.png")));
  mvc.perform(get("/api/catalogo")).andExpect(status().isUnauthorized());
  mvc.perform(get("/api/catalogo/1")).andExpect(status().isUnauthorized());
 }
 @Test void compatibilityIsRecalculatedAfterProfileUpdate() throws Exception {
  String t=token("ADOPTANTE"); long id=uid(t);
  db.update("UPDATE mascotas_mascota SET especie='PERRO',tamanio='GRANDE',energia='BAJA',temperamento='SOCIABLE' WHERE id=1");
  String auth="Bearer "+t;
  mvc.perform(patch("/api/perfil").header("Authorization",auth).contentType(MediaType.APPLICATION_JSON)
    .content("{\"vivienda\":\"Casa\",\"horasFuera\":3,\"presupuesto\":100,\"tieneNinos\":false,\"tieneOtrasMascotas\":false,\"finalizado\":true}"))
   .andExpect(status().isOk());
  mvc.perform(get("/api/catalogo").header("Authorization",auth))
   .andExpect(status().isOk()).andExpect(jsonPath("$.items[0].id").value(1))
   .andExpect(jsonPath("$.items[0].compatibilidad.porcentaje").value(77));

  mvc.perform(patch("/api/perfil").header("Authorization",auth).contentType(MediaType.APPLICATION_JSON)
    .content("{\"vivienda\":\"Departamento\"}"))
   .andExpect(status().isOk());
  mvc.perform(get("/api/catalogo").header("Authorization",auth))
   .andExpect(status().isOk()).andExpect(jsonPath("$.items[0].compatibilidad.porcentaje").value(65));
  assertEquals("Departamento",perfil.get(id).get("vivienda"));
 }
 @Test void adminCanVersionWeightsAndCatalogUsesThePersistedConfiguration() throws Exception {
  String admin=token("ADMIN"), adopter=token("ADOPTANTE");
  db.update("UPDATE mascotas_mascota SET especie='PERRO',tamanio='GRANDE',energia='BAJA',temperamento='SOCIABLE' WHERE id=1");
  mvc.perform(patch("/api/perfil").header("Authorization","Bearer "+adopter).contentType(MediaType.APPLICATION_JSON)
    .content("{\"vivienda\":\"Casa\",\"horasFuera\":3,\"presupuesto\":100,\"tieneNinos\":false,\"tieneOtrasMascotas\":false,\"finalizado\":true}"))
   .andExpect(status().isOk());

  mvc.perform(put("/api/admin/compatibilidad/reglas").header("Authorization","Bearer "+admin)
    .contentType(MediaType.APPLICATION_JSON).content("{\"pesos\":{\"vivienda\":40,\"rutina\":30,\"convivencia\":30}}"))
   .andExpect(status().isOk()).andExpect(jsonPath("$.pesos.vivienda").value(40))
   .andExpect(jsonPath("$.versionReglas").value("petly-compat-v2"));
  mvc.perform(get("/api/catalogo").header("Authorization","Bearer "+adopter))
   .andExpect(status().isOk()).andExpect(jsonPath("$.versionReglas").value("petly-compat-v2"))
   .andExpect(jsonPath("$.items[0].compatibilidad.porcentaje").value(81));

  mvc.perform(put("/api/admin/compatibilidad/reglas").header("Authorization","Bearer "+admin)
    .contentType(MediaType.APPLICATION_JSON).content("{\"pesos\":{\"vivienda\":50,\"rutina\":30,\"convivencia\":30}}"))
   .andExpect(status().isBadRequest());
  mvc.perform(put("/api/admin/compatibilidad/reglas").header("Authorization","Bearer "+adopter)
    .contentType(MediaType.APPLICATION_JSON).content("{\"pesos\":{\"vivienda\":40,\"rutina\":30,\"convivencia\":30}}"))
   .andExpect(status().isForbidden());
 }
 @Test void weightsRejectFractionsAndSheltersAndKeepAudit() throws Exception {
  String admin=token("ADMIN");
  for(String role:List.of("ADOPTANTE","ALBERGUE")) {
   String auth="Bearer "+token(role);
   mvc.perform(get("/api/admin/compatibilidad/reglas").header("Authorization",auth)).andExpect(status().isForbidden());
   mvc.perform(put("/api/admin/compatibilidad/reglas").header("Authorization",auth).contentType(MediaType.APPLICATION_JSON)
    .content("{\"pesos\":{\"vivienda\":40,\"rutina\":30,\"convivencia\":30}}")).andExpect(status().isForbidden());
   if(role.equals("ALBERGUE")) mvc.perform(get("/api/v1/matches/mascota/1").header("Authorization",auth)).andExpect(status().isForbidden());
  }
  for(String body:List.of("{\"vivienda\":30.5,\"rutina\":35,\"convivencia\":34.5}",
    "{\"vivienda\":-1,\"rutina\":50,\"convivencia\":51}","{\"vivienda\":null,\"rutina\":50,\"convivencia\":50}")) {
   mvc.perform(put("/api/admin/compatibilidad/reglas").header("Authorization","Bearer "+admin)
    .contentType(MediaType.APPLICATION_JSON).content("{\"pesos\":"+body+"}")).andExpect(status().isBadRequest());
  }
  assertEquals(1,db.queryForObject("SELECT version_reglas FROM mascotas_reglacompatibilidad WHERE id=1",Integer.class));
  mvc.perform(put("/api/admin/compatibilidad/reglas").header("Authorization","Bearer "+admin).contentType(MediaType.APPLICATION_JSON)
   .content("{\"pesos\":{\"vivienda\":40,\"rutina\":30,\"convivencia\":30}}")).andExpect(status().isOk());
  assertEquals(uid(admin),db.queryForObject("SELECT actualizado_por_spring_id FROM mascotas_reglacompatibilidad WHERE id=1",Long.class));
  assertNotNull(db.queryForObject("SELECT actualizado_en FROM mascotas_reglacompatibilidad WHERE id=1",java.sql.Timestamp.class));
 }
 @Test void matchEndpointUsesOwnProfileAndInvalidSaveKeepsPreviousScore() throws Exception {
  String a=token("ADOPTANTE"), b=token("ADOPTANTE");
  db.update("UPDATE mascotas_mascota SET tamanio='GRANDE',energia='ALTA',temperamento='SOCIABLE' WHERE id=1");
  mvc.perform(patch("/api/perfil").header("Authorization","Bearer "+a).contentType(MediaType.APPLICATION_JSON)
   .content("{\"vivienda\":\"Casa\",\"horasFuera\":3,\"presupuesto\":100,\"tieneNinos\":false,\"tieneOtrasMascotas\":false,\"finalizado\":true}")).andExpect(status().isOk());
  mvc.perform(get("/api/v1/matches/mascota/1").header("Authorization","Bearer "+a)).andExpect(status().isOk())
   .andExpect(jsonPath("$.compatibilidad.porcentaje").value(100)).andExpect(jsonPath("$.compatibilidad.criterios.length()").value(3))
   .andExpect(jsonPath("$.compatibilidad.versionReglas").value("petly-compat-v1"));
  mvc.perform(patch("/api/perfil").header("Authorization","Bearer "+a).contentType(MediaType.APPLICATION_JSON)
   .content("{\"horasFuera\":25}")).andExpect(status().isBadRequest());
  mvc.perform(get("/api/v1/matches/mascota/1").header("Authorization","Bearer "+a)).andExpect(jsonPath("$.compatibilidad.porcentaje").value(100));
  mvc.perform(get("/api/v1/matches/mascota/1").header("Authorization","Bearer "+b)).andExpect(jsonPath("$.compatibilidad.porcentaje").isEmpty());
 }
 @Test void consentSpecificAndRevoked() throws Exception {
  String adopt=token("ADOPTANTE"), shelter=token("ALBERGUE"), other=token("ALBERGUE");
  db.update("UPDATE acceso_user SET usuario_spring_id=? WHERE id=100",uid(shelter));
  String path="/api/albergue/perfiles/"+uid(adopt);
  mvc.perform(get(path).header("Authorization","Bearer "+shelter)).andExpect(status().isForbidden());
  mvc.perform(post("/api/autorizaciones").header("Authorization","Bearer "+adopt).contentType(MediaType.APPLICATION_JSON).content("{\"albergueId\":100}")).andExpect(status().isCreated());
  mvc.perform(get(path).header("Authorization","Bearer "+shelter)).andExpect(status().isOk());
  mvc.perform(get("/api/albergue/perfiles").header("Authorization","Bearer "+shelter))
   .andExpect(status().isOk()).andExpect(jsonPath("$[0].adoptanteId").value(uid(adopt)));
  mvc.perform(get("/api/albergue/perfiles").header("Authorization","Bearer "+other))
   .andExpect(status().isOk()).andExpect(jsonPath("$").isEmpty());
  mvc.perform(get(path).header("Authorization","Bearer "+other)).andExpect(status().isForbidden());
  mvc.perform(delete("/api/autorizaciones/100").header("Authorization","Bearer "+adopt)).andExpect(status().isOk());
  mvc.perform(get(path).header("Authorization","Bearer "+shelter)).andExpect(status().isForbidden());
  mvc.perform(get("/api/albergue/perfiles").header("Authorization","Bearer "+shelter)).andExpect(jsonPath("$").isEmpty());
 }
 @Test void resetSingleUseExpiryAndOldSessionRejected() throws Exception {
  String t=token("ADOPTANTE");Usuario u=users.findById(uid(t)).orElseThrow();
  mvc.perform(post("/api/auth/password/reset").contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of("correo",u.getCorreo())))).andExpect(status().isOk());
  var captor=ArgumentCaptor.forClass(SimpleMailMessage.class);verify(mail).send(captor.capture());
  String reset=captor.getValue().getText().split("token=")[1].split("\n")[0];
  String body=json.writeValueAsString(Map.of("token",reset,"nuevaPassword","newpassword123","nuevaPasswordConfirm","newpassword123"));
  mvc.perform(post("/api/auth/password/reset/confirm").contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isOk());
  mvc.perform(post("/api/auth/password/reset/confirm").contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isBadRequest());
  mvc.perform(get("/api/auth/me").header("Authorization","Bearer "+t)).andExpect(status().isUnauthorized());
  assertTrue(encoder.matches("newpassword123",users.findById(u.getId()).orElseThrow().getPasswordHash()));
  db.update("INSERT INTO tokens_recuperacion (usuario_id,token_hash,expira_en,usado_en,created_at) VALUES (?,?,?,?,?)",u.getId(),AuthService.hash("expired"),java.sql.Timestamp.from(Instant.now().minusSeconds(1)),null,java.sql.Timestamp.from(Instant.now()));
  mvc.perform(post("/api/auth/password/reset/confirm").contentType(MediaType.APPLICATION_JSON).content(body.replace(reset,"expired"))).andExpect(status().isBadRequest());
 }
 @Test void unicodePasswordBeyondBcryptLimitIsRejected() throws Exception {
  mvc.perform(post("/api/auth/registro").with(r->{r.setRemoteAddr("10.9.1.1");return r;})
   .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of("username","unicode","correo","unicode@example.test","password","é".repeat(37)))))
   .andExpect(status().isBadRequest()).andExpect(jsonPath("$.campos.password").exists());
 }
 @Test void recoveryResponseDoesNotRevealAccountPresence() throws Exception {
  String t=token("ADOPTANTE");String correo=users.findById(uid(t)).orElseThrow().getCorreo();
  String real=mvc.perform(post("/api/auth/password/reset").with(r->{r.setRemoteAddr("10.9.1.2");return r;})
   .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of("correo",correo))))
   .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
  String absent=mvc.perform(post("/api/auth/password/reset").with(r->{r.setRemoteAddr("10.9.1.3");return r;})
   .contentType(MediaType.APPLICATION_JSON).content("{\"correo\":\"absent@example.test\"}"))
   .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
  assertEquals(real,absent);
 }

 @Test void recoveryWebLinkAndInvalidChannel() throws Exception {
  String t=token("ADOPTANTE");String correo=users.findById(uid(t)).orElseThrow().getCorreo();
  mvc.perform(post("/api/auth/password/reset").param("canal","web").with(r->{r.setRemoteAddr("10.9.1.4");return r;})
   .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of("correo",correo)))).andExpect(status().isOk());
  var captor=ArgumentCaptor.forClass(SimpleMailMessage.class);verify(mail).send(captor.capture());
  assertTrue(captor.getValue().getText().contains("http://localhost:5173/recuperacion?token="));
  mvc.perform(post("/api/auth/password/reset").param("canal","other").with(r->{r.setRemoteAddr("10.9.1.5");return r;})
   .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of("correo",correo)))).andExpect(status().isBadRequest());
 }
 @Test void adminShelterAccountsAndRoleDenied() throws Exception {
  String shelter=token("ALBERGUE"), admin=token("ADMIN"), adopt=token("ADOPTANTE");
  mvc.perform(get("/api/admin/cuentas-albergue/"+uid(shelter)).header("Authorization","Bearer "+admin))
   .andExpect(status().isOk()).andExpect(jsonPath("$.id").value(uid(shelter))).andExpect(jsonPath("$.rol").value("ALBERGUE"))
   .andExpect(jsonPath("$.passwordHash").doesNotExist()).andExpect(jsonPath("$.tokenVersion").doesNotExist());
  mvc.perform(get("/api/admin/cuentas-albergue").header("Authorization","Bearer "+shelter)).andExpect(status().isForbidden());
  mvc.perform(get("/api/admin/cuentas-albergue/"+uid(adopt)).header("Authorization","Bearer "+admin)).andExpect(status().isNotFound());
 }
 @Test void loginLockPersistsAndReportsRemainingAcrossRequests() throws Exception {
  String initial=token("ADOPTANTE");Usuario u=users.findById(uid(initial)).orElseThrow();
  String bad=json.writeValueAsString(Map.of("correo",u.getCorreo(),"password","x"));
  var ip="10.8.0.1";
  mvc.perform(post("/api/auth/login").with(r->{r.setRemoteAddr(ip);return r;}).contentType(MediaType.APPLICATION_JSON).content(bad))
   .andExpect(status().isUnauthorized());
  assertEquals(1,users.findById(u.getId()).orElseThrow().getIntentosFallidos());
  // El segundo fallo informa inmediatamente el bloqueo persistido de un minuto.
  mvc.perform(post("/api/auth/login").with(r->{r.setRemoteAddr(ip);return r;}).contentType(MediaType.APPLICATION_JSON).content(bad))
   .andExpect(status().isLocked()).andExpect(header().string("Retry-After","60"))
   .andExpect(jsonPath("$.reintentarEnSegundos").value(60));
  Usuario locked=users.findById(u.getId()).orElseThrow();assertEquals(2,locked.getIntentosFallidos());assertNotNull(locked.getBloqueadoHasta());
  // Otro cliente no evade el bloqueo: ni con la clave correcta entra.
  mvc.perform(post("/api/auth/login").with(r->{r.setRemoteAddr("10.8.0.2");return r;}).contentType(MediaType.APPLICATION_JSON)
   .content(json.writeValueAsString(Map.of("correo",u.getCorreo(),"password","password123"))))
   .andExpect(status().isLocked()).andExpect(jsonPath("$.status").value(423));
  db.update("UPDATE usuarios SET bloqueado_hasta=? WHERE id=?",java.sql.Timestamp.valueOf(LocalDateTime.now().minusSeconds(1)),u.getId());
  mvc.perform(post("/api/auth/login").with(r->{r.setRemoteAddr(ip);return r;}).contentType(MediaType.APPLICATION_JSON)
   .content(json.writeValueAsString(Map.of("correo",u.getCorreo(),"password","password123"))))
   .andExpect(status().isOk());
  assertEquals(0,users.findById(u.getId()).orElseThrow().getIntentosFallidos());
 }
 @Test void rateLimitHasRetryHeaderAndDoesNotLockUnknownAccount() throws Exception {
  for(int i=0;i<10;i++) mvc.perform(post("/api/auth/login").with(r->{r.setRemoteAddr("10.8.0.3");return r;})
   .contentType(MediaType.APPLICATION_JSON).content("{\"correo\":\"missing@example.test\",\"password\":\"x\"}"))
   .andExpect(status().isUnauthorized());
  mvc.perform(post("/api/auth/login").with(r->{r.setRemoteAddr("10.8.0.3");return r;})
   .contentType(MediaType.APPLICATION_JSON).content("{\"correo\":\"missing@example.test\",\"password\":\"x\"}"))
   .andExpect(status().isTooManyRequests()).andExpect(header().exists("Retry-After"))
   .andExpect(jsonPath("$.codigo").value("LIMITE_PETICIONES"))
   .andExpect(jsonPath("$.reintentarEnSegundos").value(org.hamcrest.Matchers.lessThanOrEqualTo(60)));
  assertTrue(users.findByCorreo("missing@example.test").isEmpty());
 }
 @Test void malformedEmailDoesNotIncrementRegisteredAccount() throws Exception {
  String t=token("ADOPTANTE");long id=uid(t);
  mvc.perform(post("/api/auth/login").with(r->{r.setRemoteAddr("10.8.0.4");return r;})
   .contentType(MediaType.APPLICATION_JSON).content("{\"correo\":\"nombre@gmail\",\"password\":\"x\"}"))
   .andExpect(status().isBadRequest());
  assertEquals(0,users.findById(id).orElseThrow().getIntentosFallidos());
 }

 @Test void favoritosPersistenSinDuplicadosYSonDelTitular() throws Exception {
  String a=token("ADOPTANTE"), b=token("ADOPTANTE");
  for(int n=0;n<2;n++) mvc.perform(put("/api/perfil/favoritos/1").header("Authorization","Bearer "+a)).andExpect(status().isNoContent());
  mvc.perform(get("/api/perfil/favoritos").header("Authorization","Bearer "+a)).andExpect(jsonPath("$.length()").value(1));
  mvc.perform(get("/api/perfil/favoritos").header("Authorization","Bearer "+b)).andExpect(jsonPath("$.length()").value(0));
  db.update("UPDATE mascotas_mascota SET estado='ADOPTADO' WHERE id=1");
  mvc.perform(get("/api/perfil/favoritos").header("Authorization","Bearer "+a)).andExpect(jsonPath("$[0].estado").value("Adoptado"));
  mvc.perform(delete("/api/perfil/favoritos/1").header("Authorization","Bearer "+a)).andExpect(status().isNoContent());
  mvc.perform(get("/api/perfil/favoritos").header("Authorization","Bearer "+token("ALBERGUE"))).andExpect(status().isForbidden());
 }
 @Test void disponibilidadInvalidaNoReemplazaLaGuardada() throws Exception {
  String a=token("ADOPTANTE"), b=token("ADOPTANTE");
  String franja="{\"diaSemana\":\"Lunes\",\"horaInicio\":\"09:00\",\"horaFin\":\"11:00\",\"descripcion\":\"Visita\"}";
  mvc.perform(post("/api/perfil/disponibilidad").header("Authorization","Bearer "+a).contentType(MediaType.APPLICATION_JSON).content("["+franja+"]")).andExpect(status().isOk());
  mvc.perform(post("/api/perfil/disponibilidad").header("Authorization","Bearer "+a).contentType(MediaType.APPLICATION_JSON).content("["+franja+","+franja+"]")).andExpect(status().isBadRequest());
  mvc.perform(get("/api/perfil/disponibilidad").header("Authorization","Bearer "+a)).andExpect(jsonPath("$.length()").value(1));
  mvc.perform(get("/api/perfil/disponibilidad").header("Authorization","Bearer "+b)).andExpect(jsonPath("$.length()").value(0));
 }
}
