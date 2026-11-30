ALTER TABLE resenas_albergue ADD COLUMN tipo VARCHAR(10) NOT NULL DEFAULT 'ADOPCION';

ALTER TABLE resenas_albergue ADD CONSTRAINT chk_resena_tipo CHECK (tipo IN ('ADOPCION', 'DIRECTA'));

ALTER TABLE resenas_albergue ADD CONSTRAINT uq_resena_usuario_albergue_tipo UNIQUE (usuario_id, albergue_id, tipo);

ALTER TABLE resenas_albergue DROP CONSTRAINT uq_resena_usuario_albergue;
