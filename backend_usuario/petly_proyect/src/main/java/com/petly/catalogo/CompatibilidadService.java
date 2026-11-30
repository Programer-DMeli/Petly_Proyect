package com.petly.catalogo;

import com.petly.common.exception.ApiException;
import com.petly.perfiles.PerfilService;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;

/** Reglas explicables US-01/02. No decide ni predice una adopción. */
@Service
public class CompatibilidadService {
    public static final String VERSION = "petly-compat-v1";
    private final CatalogoService catalogo;
    private final PerfilService perfiles;
    private final ReglasCompatibilidadService reglas;

    public CompatibilidadService(CatalogoService catalogo, PerfilService perfiles,
            ReglasCompatibilidadService reglas) {
        this.catalogo = catalogo;
        this.perfiles = perfiles;
        this.reglas = reglas;
    }

    public Map<String, Object> listar(long userId, String search, String especie, String tamano,
            String temperamento, Integer min, Integer max, int page, int pageSize) {
        return listar(userId, search, especie, tamano, temperamento, min, max, page, pageSize, false);
    }

    public Map<String, Object> listar(long userId, String search, String especie, String tamano,
            String temperamento, Integer min, Integer max, int page, int pageSize, boolean incluirNoDisponibles) {
        return listar(userId, search, especie, tamano, temperamento, min, max, page, pageSize,
                incluirNoDisponibles, null);
    }

    public Map<String, Object> listar(long userId, String search, String especie, String tamano,
            String temperamento, Integer min, Integer max, int page, int pageSize,
            boolean incluirNoDisponibles, Long albergueId) {
        if (page < 1 || page > 1000000 || pageSize < 1 || pageSize > 100) throw new ApiException(400, "paginación inválida");
        Map<String, Object> profile = perfiles.get(userId);
        List<Map<String, Object>> items = new ArrayList<>();
        Map<String, Object> first = buscar(search, especie, tamano, temperamento, min, max, 1, albergueId);
        int catalogTotal = ((Number) first.get("total")).intValue();
        items.addAll((List<Map<String, Object>>) first.get("items"));
        for (int p = 2; items.size() < catalogTotal; p++) {
            Map<String, Object> next = buscar(search, especie, tamano, temperamento, min, max, p, albergueId);
            var batch = (List<Map<String, Object>>) next.get("items");
            if (batch.isEmpty()) break; // El catálogo puede reducirse durante la consulta.
            items.addAll(batch);
        }
        if (!incluirNoDisponibles) items.removeIf(item -> !"Disponible".equals(item.get("estado")));
        int total = items.size();
        ReglasCompatibilidadService.Reglas version = reglas.obtener();
        items.replaceAll(item -> withScore(item, profile, version));
        items.sort(Comparator
                .comparing((Map<String, Object> item) -> ((Map<?, ?>) item.get("compatibilidad")).get("porcentaje") == null)
                .thenComparing((a, b) -> {
                    Object sa = ((Map<?, ?>) a.get("compatibilidad")).get("porcentaje");
                    Object sb = ((Map<?, ?>) b.get("compatibilidad")).get("porcentaje");
                    return sa == null ? 0 : Integer.compare(((Number) sb).intValue(), ((Number) sa).intValue());
                })
                .thenComparingLong(item -> ((Number) item.get("id")).longValue()));
        int from = Math.min((page - 1) * pageSize, total);
        int to = Math.min(from + pageSize, total);
        return Map.of("items", items.subList(from, to), "page", page, "pageSize", pageSize, "total", total,
                "orden", "compatibilidad_desc_id_asc", "versionReglas", version.versionNombre());
    }

    private Map<String, Object> buscar(String search, String especie, String tamano, String temperamento,
            Integer min, Integer max, int page, Long albergueId) {
        return albergueId == null
                ? catalogo.search(search, especie, tamano, temperamento, min, max, page, 100)
                : catalogo.search(search, especie, tamano, temperamento, min, max, page, 100, albergueId);
    }

    public Map<String, Object> detalle(long userId, long mascotaId) {
        return withScore(catalogo.detail(mascotaId), perfiles.get(userId), reglas.obtener());
    }

    public Map<String, Object> detalleParaExplicacion(long userId, long mascotaId) {
        Map<String, Object> profile = perfiles.get(userId);
        Map<String, Object> detail = withScore(catalogo.detail(mascotaId), profile, reglas.obtener());
        Map<String, Object> household = new LinkedHashMap<>();
        for (String field : List.of("vivienda", "horasFuera", "tieneNinos", "tieneOtrasMascotas")) {
            if (profile.get(field) != null) household.put(field, profile.get(field));
        }
        detail.put("hogar", household);
        return detail;
    }

    static Map<String, Object> withScore(Map<String, Object> pet, Map<String, Object> profile) {
        return withScore(pet, profile, new ReglasCompatibilidadService.Reglas(30, 35, 35, 1));
    }

    static Map<String, Object> withScore(Map<String, Object> pet, Map<String, Object> profile,
            ReglasCompatibilidadService.Reglas rules) {
        Map<String, Object> item = new LinkedHashMap<>(pet);
        List<Map<String, Object>> criteria = new ArrayList<>();
        boolean finalized = Boolean.TRUE.equals(profile.get("finalizado"));
        add(criteria, "vivienda", "Vivienda", rules.vivienda(),
                finalized && profile.get("vivienda") instanceof String home && !home.isBlank()
                        && pet.get("tamano") != null && List.of("Pequeño", "Mediano", "Grande").contains(pet.get("tamano"))
                        && pet.get("especie") != null,
                housing(profile, pet), "Compara el tipo de vivienda y espacio con el tamaño de la mascota.");
        add(criteria, "rutina", "Rutina", rules.rutina(),
                finalized && profile.get("horasFuera") instanceof Number && knownEnergy(pet.get("energia")),
                routine(profile, pet), "Compara las horas fuera de casa con el nivel de energía.");
        add(criteria, "convivencia", "Convivencia", rules.convivencia(),
                finalized && profile.get("tieneNinos") instanceof Boolean
                        && profile.get("tieneOtrasMascotas") instanceof Boolean && knownTemperament(pet.get("temperamento")),
                coexistence(profile, pet), "Considera las respuestas del hogar y el temperamento registrado.");
        int coverage = criteria.stream().filter(c -> c.get("puntaje") != null)
                .mapToInt(c -> ((Number) c.get("peso")).intValue()).sum();
        boolean insufficient = coverage < 100;
        Integer score = null;
        if (!insufficient) {
            BigDecimal weighted = criteria.stream().filter(c -> c.get("puntaje") != null)
                    .map(c -> BigDecimal.valueOf(((Number) c.get("puntaje")).intValue())
                    .multiply(BigDecimal.valueOf(((Number) c.get("peso")).intValue()))
                    .divide(BigDecimal.valueOf(100)))
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            score = weighted.setScale(0, RoundingMode.HALF_UP).intValue();
        }
        String message = !finalized ? "Completa tu perfil para calcular compatibilidad."
                : insufficient ? "Información insuficiente para calcular compatibilidad." : "Puntaje orientativo; el albergue decide cada adopción.";
        Map<String, Object> compatibility = new LinkedHashMap<>();
        compatibility.put("porcentaje", score); compatibility.put("puntaje", score);
        compatibility.put("cobertura", coverage); compatibility.put("datosInsuficientes", insufficient);
        compatibility.put("mensaje", message); compatibility.put("versionReglas", rules.versionNombre());
        compatibility.put("criterios", criteria);
        item.put("compatibilidad", compatibility);
        return item;
    }

    private static void add(List<Map<String, Object>> out, String id, String nombre, int weight,
            boolean known, int score, String explanation) {
        Map<String, Object> criterion = new LinkedHashMap<>();
        criterion.put("id", id); criterion.put("nombre", nombre); criterion.put("peso", weight);
        criterion.put("puntaje", known ? score : null);
        criterion.put("aporte", known ? BigDecimal.valueOf(score * weight).divide(BigDecimal.valueOf(100)).setScale(2, RoundingMode.HALF_UP) : null);
        criterion.put("explicacion", explanation);
        out.add(criterion);
    }

    static int housing(Map<String, Object> p, Map<String, Object> pet) {
        String home = String.valueOf(p.get("vivienda")).toLowerCase();
        boolean apartment = home.contains("depart") || home.contains("apartamento");
        boolean largeDog = "Perro".equals(pet.get("especie")) && "Grande".equals(pet.get("tamano"));
        return apartment && largeDog ? 60 : 100;
    }

    private static boolean knownEnergy(Object value) { return value != null && List.of("Baja", "Media", "Alta").contains(value); }
    private static boolean knownTemperament(Object value) {
        return value != null && List.of("Sociable", "Tranquilo", "Juguetón", "Activo", "Independiente", "Tímido").contains(value);
    }

    private static int routine(Map<String, Object> p, Map<String, Object> pet) {
        // Los perfiles parciales y los registros previos pueden no tener horasFuera.
        // El criterio ya se marcará como desconocido; evita que calcular el catálogo
        // convierta esa falta de datos en un error 500.
        Object rawHours = p.get("horasFuera");
        if (!(rawHours instanceof Number number)) return 0;
        double hours = number.doubleValue();
        int timeBand = hours <= 4 ? 0 : hours <= 8 ? 1 : 2;
        String energy = String.valueOf(pet.get("energia"));
        int needBand = "Alta".equals(energy) ? 0 : "Media".equals(energy) ? 1 : 2;
        int distance = Math.abs(timeBand - needBand);
        return distance == 0 ? 100 : distance == 1 ? 70 : 35;
    }

    private static int coexistence(Map<String, Object> p, Map<String, Object> pet) {
        String temperament = String.valueOf(pet.get("temperamento"));
        int score = switch (temperament) {
            case "Sociable" -> 100; case "Tranquilo" -> 90; case "Juguetón" -> 80;
            case "Activo" -> 75; case "Independiente" -> 70; default -> 60;
        };
        if (Boolean.TRUE.equals(p.get("tieneNinos")) && "Tímido".equals(temperament)) score = 45;
        if (Boolean.TRUE.equals(p.get("tieneOtrasMascotas")) && "Activo".equals(temperament)) score = 65;
        return score;
    }
}
