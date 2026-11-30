package com.petly.usuarios;

import java.util.List;
import java.util.UUID;

import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.petly.auth.SesionRenovableService;
import com.petly.common.exception.ApiException;
import com.petly.auditoria.AuditoriaService;
import com.petly.usuarios.dto.ActualizarRolRequest;
import com.petly.usuarios.dto.AplicarSuspensionRequest;
import com.petly.usuarios.dto.UsuarioAdministracionResponse;
import com.petly.usuarios.dto.ResumenUsuariosResponse;

@Service
public class AdministracionUsuariosService {

    private final UsuarioRepository usuarios;
    private final SincronizarRolDjango sincronizadorDjango;
    private final AuditoriaService auditoria;
    private final SesionRenovableService sesiones;
    private final JdbcTemplate jdbc;

    public AdministracionUsuariosService(
            UsuarioRepository usuarios,
            SincronizarRolDjango sincronizadorDjango,
            AuditoriaService auditoria,
            SesionRenovableService sesiones, JdbcTemplate jdbc) {
        this.usuarios = usuarios;
        this.sincronizadorDjango = sincronizadorDjango;
        this.auditoria = auditoria;
        this.sesiones = sesiones;
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    public List<UsuarioAdministracionResponse> listar() {
        return usuarios.findByCuentaEliminadaFalseOrderByIdAsc().stream()
                .map(UsuarioAdministracionResponse::desde)
                .toList();
    }

    @Transactional(readOnly = true)
    public ResumenUsuariosResponse resumen(int pagina) {
        if (pagina < 1 || pagina > 1_000_000) {
            throw new ApiException(400, "El número de página no es válido.");
        }
        int tamano = 3;
        var cuentas = usuarios.findByCuentaEliminadaFalseOrderByCreatedAtDescIdDesc(PageRequest.of(pagina - 1, tamano));
        var recientes = cuentas.stream()
                .map(usuario -> {
                    String nombres = usuario.getFirstName() == null ? "" : usuario.getFirstName();
                    String apellidos = usuario.getLastName() == null ? "" : usuario.getLastName();
                    String nombre = (nombres.strip() + " " + apellidos.strip()).strip();
                    return new ResumenUsuariosResponse.UsuarioReciente(usuario.getId(), nombre, usuario.getCreatedAt());
                })
                .toList();
        return new ResumenUsuariosResponse(cuentas.getTotalElements(), recientes);
    }

    @Transactional
    public UsuarioAdministracionResponse actualizarRol(long actorId, long usuarioId, ActualizarRolRequest request) {
        if (actorId <= 0) {
            throw new ApiException(401, "La sesión no identifica una cuenta válida.");
        }
        if (usuarioId <= 0) {
            throw new ApiException(400, "El identificador del usuario debe ser positivo.");
        }
        if (request == null || request.rol() == null) {
            throw new ApiException(400, "Selecciona un rol válido para la cuenta.");
        }
        if (request.motivo() == null || request.motivo().isBlank() || request.motivo().length() > 500) {
            throw new ApiException(400, "Indica un motivo de hasta 500 caracteres.");
        }
        if (request.rol() == Usuario.Rol.ADMIN) {
            throw new ApiException(403, "El rol ADMIN se asigna mediante el procedimiento interno.");
        }

        // Serializa los cambios de administradores para evitar que dos peticiones
        // simultáneas retiren el último rol ADMIN.
        List<Usuario> administradores = usuarios.bloquearPorRol(Usuario.Rol.ADMIN);
        Usuario actor = administradores.stream().filter(admin -> admin.getId().equals(actorId) && !admin.isCuentaEliminada()).findFirst()
                .orElseThrow(() -> new ApiException(403, "Solo ADMIN puede cambiar roles."));
        Usuario objetivo = usuarios.bloquearPorId(usuarioId)
                .filter(usuario -> !usuario.isCuentaEliminada())
                .orElseThrow(() -> new ApiException(404, "No se encontró la cuenta."));
        Usuario.Rol rolActual = objetivo.getRol();
        Usuario.Rol rolNuevo = request.rol();

        if (actorId == usuarioId && rolActual != rolNuevo) {
            throw new ApiException(409, "No puedes cambiar tu propio rol.");
        }
        if (rolActual == Usuario.Rol.ADMIN && rolNuevo != Usuario.Rol.ADMIN
                && administradores.stream().filter(admin -> !admin.isCuentaEliminada()).count() <= 1) {
            throw new ApiException(409, "Debe permanecer al menos una cuenta ADMIN.");
        }

        if (rolActual != rolNuevo) {
            objetivo.setRol(rolNuevo);
            objetivo.setTokenVersion(objetivo.getTokenVersion() + 1);
            usuarios.saveAndFlush(objetivo);
            sincronizadorDjango.sincronizar(objetivo);
            sesiones.revocarTodas(usuarioId);
            auditoria.registrarConDetalle(
                    actorId,
                    actor.getRol().name(),
                    "USUARIO_ROL_ACTUALIZADO",
                    "USUARIO",
                    Long.toString(usuarioId),
                    rolActual.name() + " → " + rolNuevo.name() + ". Motivo: " + request.motivo().strip());
        }
        return UsuarioAdministracionResponse.desde(objetivo);
    }

    @Transactional
    public UsuarioAdministracionResponse suspenderCuenta(
            long actorId, long usuarioId, AplicarSuspensionRequest request) {
        if (actorId <= 0 || usuarioId <= 0) {
            throw new ApiException(400, "Los identificadores de cuenta deben ser positivos.");
        }
        if (request == null || request.motivo() == null || request.motivo().isBlank()
                || request.motivo().length() > 500) {
            throw new ApiException(400, "Indica un motivo de suspensión de hasta 500 caracteres.");
        }

        var ahora = java.time.LocalDateTime.now();
        if (request.hasta() != null && !request.hasta().isAfter(ahora)) {
            throw new ApiException(400, "La fecha de vencimiento debe ser futura.");
        }
        Usuario actor = usuarios.findById(actorId)
                .orElseThrow(() -> new ApiException(401, "La sesión no identifica una cuenta válida."));
        if (actor.getRol() != Usuario.Rol.ADMIN || actor.isCuentaEliminada()) {
            throw new ApiException(403, "Solo ADMIN puede suspender cuentas.");
        }
        if (actorId == usuarioId) {
            throw new ApiException(409, "No puedes suspender tu propia cuenta.");
        }

        // Serializa las suspensiones de administradores y evita dejar la plataforma sin uno activo.
        List<Usuario> administradores = usuarios.bloquearPorRol(Usuario.Rol.ADMIN);
        Usuario objetivo = usuarios.bloquearPorId(usuarioId)
                .filter(usuario -> !usuario.isCuentaEliminada())
                .orElseThrow(() -> new ApiException(404, "No se encontró la cuenta."));
        if (objetivo.getRol() == Usuario.Rol.ADMIN && administradores.stream()
                .filter(admin -> !admin.getId().equals(usuarioId))
                .noneMatch(admin -> !admin.isCuentaEliminada() && !admin.tieneSuspensionVigente(ahora))) {
            throw new ApiException(409, "Debe permanecer al menos una cuenta ADMIN activa.");
        }

        objetivo.setCuentaSuspendida(true);
        objetivo.setMotivoSuspension(request.motivo().trim());
        objetivo.setSuspendidaEn(ahora);
        objetivo.setSuspensionHasta(request.hasta());
        objetivo.setSuspendidaPorId(actorId);
        objetivo.setTokenVersion(objetivo.getTokenVersion() + 1);
        usuarios.saveAndFlush(objetivo);
        sesiones.revocarTodas(usuarioId);
        auditoria.registrar(actorId, actor.getRol().name(), "USUARIO_SUSPENSION_APLICADA", "USUARIO",
                Long.toString(usuarioId));
        return UsuarioAdministracionResponse.desde(objetivo);
    }

    @Transactional
    public UsuarioAdministracionResponse reactivarCuenta(long actorId, long usuarioId) {
        if (actorId <= 0 || usuarioId <= 0) {
            throw new ApiException(400, "Los identificadores de cuenta deben ser positivos.");
        }

        var ahora = java.time.LocalDateTime.now();
        Usuario actor = usuarios.bloquearPorRol(Usuario.Rol.ADMIN).stream()
                .filter(admin -> admin.getId().equals(actorId)
                        && !admin.isCuentaEliminada() && !admin.tieneSuspensionVigente(ahora))
                .findFirst()
                .orElseThrow(() -> new ApiException(403, "Solo ADMIN puede reactivar cuentas."));
        Usuario objetivo = usuarios.bloquearPorId(usuarioId)
                .filter(usuario -> !usuario.isCuentaEliminada())
                .orElseThrow(() -> new ApiException(404, "No se encontró la cuenta."));

        if (objetivo.isCuentaSuspendida()) {
            objetivo.setCuentaSuspendida(false);
            objetivo.setMotivoSuspension("");
            objetivo.setSuspendidaEn(null);
            objetivo.setSuspensionHasta(null);
            objetivo.setSuspendidaPorId(null);
            objetivo.setTokenVersion(objetivo.getTokenVersion() + 1);
            usuarios.saveAndFlush(objetivo);
            sesiones.revocarTodas(usuarioId);
            auditoria.registrar(actorId, actor.getRol().name(), "USUARIO_SUSPENSION_LEVANTADA", "USUARIO",
                    Long.toString(usuarioId));
        }
        return UsuarioAdministracionResponse.desde(objetivo);
    }

    @Transactional
    public void darDeBaja(long actorId, long usuarioId) {
        if (actorId <= 0 || usuarioId <= 0) {
            throw new ApiException(400, "Los identificadores de cuenta deben ser positivos.");
        }
        var ahora = java.time.LocalDateTime.now();
        Usuario actor = usuarios.bloquearPorRol(Usuario.Rol.ADMIN).stream()
                .filter(admin -> admin.getId().equals(actorId)
                        && !admin.isCuentaEliminada() && !admin.tieneSuspensionVigente(ahora))
                .findFirst()
                .orElseThrow(() -> new ApiException(403, "Solo ADMIN puede dar de baja cuentas."));
        if (actorId == usuarioId) {
            throw new ApiException(409, "No puedes dar de baja tu propia cuenta.");
        }
        Usuario objetivo = usuarios.bloquearPorId(usuarioId)
                .orElseThrow(() -> new ApiException(404, "No se encontró la cuenta."));
        if (objetivo.isCuentaEliminada()) return;

        objetivo.setCuentaEliminada(true);
        objetivo.setPasswordHash("!" + UUID.randomUUID());
        objetivo.setTokenVersion(objetivo.getTokenVersion() + 1);
        usuarios.saveAndFlush(objetivo);
        jdbc.update("UPDATE acceso_user SET is_active = FALSE WHERE usuario_spring_id = ?", usuarioId);
        sesiones.revocarTodas(usuarioId);
        auditoria.registrar(actorId, actor.getRol().name(), "USUARIO_BAJA_ADMINISTRATIVA", "USUARIO",
                Long.toString(usuarioId));
    }
}
