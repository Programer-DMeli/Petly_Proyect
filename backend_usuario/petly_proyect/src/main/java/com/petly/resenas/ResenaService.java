package com.petly.resenas;

import java.math.RoundingMode;
import java.util.List;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.util.UriComponentsBuilder;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.petly.common.exception.ApiException;

@Service
public class ResenaService {

    private static final String RUTA_ELEGIBILIDAD = "/api/contratos/resenas/eligibilidad/";

    private final ResenaRepository resenas;
    private final RestTemplate http;
    private final String djangoBaseUrl;
    private final String secretoInterno;

    public ResenaService(
            ResenaRepository resenas,
            RestTemplate http,
            @Value("${petly.django-api-base-url}") String djangoBaseUrl,
            @Value("${interno.api-secret}") String secretoInterno) {
        this.resenas = resenas;
        this.http = http;
        this.djangoBaseUrl = djangoBaseUrl.replaceAll("/+$", "");
        this.secretoInterno = secretoInterno;
    }

    @Transactional(readOnly = true)
    public ResumenResenasResponse obtener(long albergueId) {
        validarAlbergue(albergueId, false);
        return resumen(albergueId);
    }

    public ResumenResenasResponse crear(long adoptanteId, long albergueId, CrearResenaRequest request, TipoResena tipo) {
        validarAlbergue(albergueId, tipo == TipoResena.DIRECTA);
        if (resenas.propia(adoptanteId, albergueId, tipo) != null) {
            throw new ApiException(409, "Ya registraste una reseña de este tipo para este albergue.");
        }
        if (tipo == TipoResena.ADOPCION) validarInteraccion(adoptanteId, albergueId);
        try {
            resenas.crear(adoptanteId, albergueId, request, tipo);
        } catch (DuplicateKeyException ex) {
            throw new ApiException(409, "Ya registraste una reseña de este tipo para este albergue.");
        }
        return resumen(albergueId);
    }

    public EstadoResena estadoPropio(long adoptanteId, long albergueId, boolean consultarElegibilidad, TipoResena tipo) {
        validarAlbergue(albergueId, tipo == TipoResena.DIRECTA);
        var propia = resenas.propia(adoptanteId, albergueId, tipo);
        Boolean elegible = null;
        if (tipo == TipoResena.ADOPCION && consultarElegibilidad && propia == null) {
            try {
                validarInteraccion(adoptanteId, albergueId);
                elegible = true;
            } catch (ApiException ex) {
                if (ex.status != 403) {
                    throw ex;
                }
                elegible = false;
            }
        }
        return new EstadoResena(propia != null, propia == null ? null : propia.calificacion(), elegible,
                propia != null && tipo == TipoResena.DIRECTA ? propia.comentario() : null);
    }

    public record EstadoResena(boolean registrada, Integer calificacion,
            @JsonInclude(JsonInclude.Include.NON_NULL) Boolean elegible,
            @JsonInclude(JsonInclude.Include.NON_NULL) String comentario) {}

    private ResumenResenasResponse resumen(long albergueId) {
        var promedio = resenas.promedio(albergueId).setScale(2, RoundingMode.HALF_UP);
        return new ResumenResenasResponse(albergueId, promedio, resenas.contar(albergueId), resenas.listar(albergueId));
    }

    private void validarAlbergue(long albergueId, boolean soloActivo) {
        if (albergueId <= 0 || !resenas.existeAlbergue(albergueId, soloActivo)) {
            throw new ApiException(404, "No se encontró el albergue.");
        }
    }

    private void validarInteraccion(long adoptanteId, long albergueId) {
        String url = UriComponentsBuilder.fromUriString(djangoBaseUrl + RUTA_ELEGIBILIDAD)
                .queryParam("adoptante_id", adoptanteId)
                .queryParam("albergue_id", albergueId)
                .build()
                .toUriString();
        HttpHeaders headers = new HttpHeaders();
        headers.setAccept(List.of(MediaType.APPLICATION_JSON));
        headers.set("X-Internal-Secret", secretoInterno);

        try {
            var response = http.exchange(url, HttpMethod.GET, new HttpEntity<>(headers), ElegibilidadResenaResponse.class);
            if (response.getBody() == null || !response.getBody().elegible()) {
                throw new ApiException(403, "El albergue debe validar el cierre de tu adopción antes de que puedas reseñarlo.");
            }
        } catch (HttpStatusCodeException ex) {
            if (ex.getStatusCode().value() == 403 || ex.getStatusCode().value() == 404) {
                throw new ApiException(403, "El albergue debe validar el cierre de tu adopción antes de que puedas reseñarlo.");
            }
            if (ex.getStatusCode().is4xxClientError()) {
                throw new ApiException(400, "No se pudo validar la interacción con el albergue.");
            }
            throw new ApiException(503, "No se pudo validar la interacción con el albergue.");
        } catch (ResourceAccessException ex) {
            throw new ApiException(503, "El servicio de validación de adopciones no está disponible.");
        }
    }

}
