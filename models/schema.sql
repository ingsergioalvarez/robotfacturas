-- ============================================================
-- Robot Pago a Proveedores — Schema MySQL
-- ============================================================

CREATE DATABASE IF NOT EXISTS robot_pagos CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE robot_pagos;

-- ------------------------------------------------------------
-- Catálogo de proveedores
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS proveedores (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    rfc             VARCHAR(13) NOT NULL UNIQUE,
    nombre          VARCHAR(255) NOT NULL,
    email           VARCHAR(255),
    area            VARCHAR(100) COMMENT 'Área interna responsable (ej: Operaciones, IT)',
    email_aprobador VARCHAR(255) COMMENT 'Correo del aprobador VoBo para este proveedor',
    regimen_fiscal  VARCHAR(10)  COMMENT 'Clave régimen SAT (ej: 612, 606, 601)',
    activo          TINYINT(1) DEFAULT 1,
    notas           TEXT,
    created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- ------------------------------------------------------------
-- Facturas recibidas y procesadas
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS facturas (
    id                  INT AUTO_INCREMENT PRIMARY KEY,
    uuid                VARCHAR(36) NOT NULL UNIQUE COMMENT 'Folio fiscal del CFDI',
    rfc_emisor          VARCHAR(13) NOT NULL,
    nombre_emisor       VARCHAR(255),
    rfc_receptor        VARCHAR(13) NOT NULL,
    nombre_receptor     VARCHAR(255),
    fecha_emision       DATE,
    fecha_timbrado      DATETIME,
    serie               VARCHAR(25),
    folio               VARCHAR(40),
    subtotal            DECIMAL(15,2) DEFAULT 0,
    descuento           DECIMAL(15,2) DEFAULT 0,
    iva_trasladado      DECIMAL(15,2) DEFAULT 0,
    retencion_isr       DECIMAL(15,2) DEFAULT 0,
    retencion_iva       DECIMAL(15,2) DEFAULT 0,
    total               DECIMAL(15,2) DEFAULT 0,
    moneda              VARCHAR(10)  DEFAULT 'MXN',
    tipo_cambio         DECIMAL(15,6) DEFAULT 1.0,
    metodo_pago         VARCHAR(5)   COMMENT 'PUE o PPD',
    forma_pago          VARCHAR(5)   COMMENT 'Clave SAT: 01=Efectivo, 03=Transferencia, etc.',
    uso_cfdi            VARCHAR(5)   COMMENT 'Clave SAT uso CFDI receptor',
    tipo_comprobante    CHAR(1)      DEFAULT 'I' COMMENT 'I=Ingreso, E=Egreso, N=Nómina, T=Traslado',
    regimen_fiscal_emisor VARCHAR(10),
    descripcion_conceptos TEXT        COMMENT 'Concatenación de conceptos para búsqueda',

    -- Control de archivos
    archivo_xml         VARCHAR(500),
    archivo_pdf         VARCHAR(500),
    fuente_extraccion   ENUM('xml','pdf_ia','pdf_ocr') DEFAULT 'xml',

    -- Validación SAT
    sat_status          ENUM('vigente','cancelado','no_encontrado','sin_validar') DEFAULT 'sin_validar',
    sat_validado_at     DATETIME,
    sat_notas           TEXT,

    -- Validación retenciones
    retencion_valida    TINYINT(1) COMMENT '1=correcta, 0=error, NULL=no aplica/no validado',
    retencion_alerta    TEXT        COMMENT 'Descripción de problema en retención',

    -- Flujo de trabajo
    status              ENUM('recibida','validada','con_alerta','vobo_pendiente','vobo_aprobada',
                              'programada','pagada','rechazada','cancelada') DEFAULT 'recibida',
    email_origen        VARCHAR(255) COMMENT 'Correo desde donde llegó la factura',
    proveedor_id        INT,

    created_at          DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at          DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    FOREIGN KEY (proveedor_id) REFERENCES proveedores(id) ON UPDATE CASCADE
);

CREATE INDEX idx_facturas_rfc_emisor ON facturas(rfc_emisor);
CREATE INDEX idx_facturas_status ON facturas(status);
CREATE INDEX idx_facturas_fecha_emision ON facturas(fecha_emision);

-- ------------------------------------------------------------
-- Conciliación con reporte One Facture
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS conciliaciones (
    id                  INT AUTO_INCREMENT PRIMARY KEY,
    factura_id          INT NOT NULL,
    one_facture_status  VARCHAR(50)  COMMENT 'Status que reporta One Facture',
    one_facture_ref     VARCHAR(100) COMMENT 'Referencia interna One Facture',
    fecha_archivo       DATE         COMMENT 'Fecha del reporte CSV procesado',
    conciliado_at       DATETIME DEFAULT CURRENT_TIMESTAMP,
    diferencia_total    DECIMAL(15,2) DEFAULT 0 COMMENT 'Diferencia encontrada vs One Facture',
    notas               TEXT,
    FOREIGN KEY (factura_id) REFERENCES facturas(id) ON UPDATE CASCADE
);

-- ------------------------------------------------------------
-- Solicitudes de VoBo (Visto Bueno)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS vobo_solicitudes (
    id                  INT AUTO_INCREMENT PRIMARY KEY,
    factura_id          INT NOT NULL,
    email_aprobador     VARCHAR(255) NOT NULL,
    nombre_aprobador    VARCHAR(255),
    token               VARCHAR(64) UNIQUE COMMENT 'Token único para respuesta por email',
    status              ENUM('enviada','aprobada','rechazada','vencida') DEFAULT 'enviada',
    fecha_envio         DATETIME DEFAULT CURRENT_TIMESTAMP,
    fecha_respuesta     DATETIME,
    comentarios         TEXT,
    correo_enviado_id   VARCHAR(100) COMMENT 'Message-ID del correo enviado',
    FOREIGN KEY (factura_id) REFERENCES facturas(id) ON UPDATE CASCADE
);

-- ------------------------------------------------------------
-- Anomalías detectadas
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS anomalias (
    id                  INT AUTO_INCREMENT PRIMARY KEY,
    factura_id          INT NOT NULL,
    tipo                ENUM('variacion_monto','variacion_concepto','retencion_incorrecta',
                              'uuid_duplicado','rfc_receptor_incorrecto','cfdi_cancelado',
                              'variacion_iva','nuevo_proveedor') NOT NULL,
    descripcion         TEXT NOT NULL,
    variacion_pct       DECIMAL(8,2) COMMENT 'Porcentaje de variación si aplica',
    valor_anterior      DECIMAL(15,2),
    valor_actual        DECIMAL(15,2),
    severidad           ENUM('info','alerta','critica') DEFAULT 'alerta',
    notificado          TINYINT(1) DEFAULT 0,
    notificado_at       DATETIME,
    resuelta            TINYINT(1) DEFAULT 0,
    resuelta_at         DATETIME,
    created_at          DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (factura_id) REFERENCES facturas(id) ON UPDATE CASCADE
);

-- ------------------------------------------------------------
-- Log de procesamiento (auditoría)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS procesamiento_log (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    factura_id      INT,
    email_mensaje_id VARCHAR(255),
    evento          VARCHAR(100) NOT NULL,
    detalle         TEXT,
    nivel           ENUM('info','warning','error') DEFAULT 'info',
    created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (factura_id) REFERENCES facturas(id) ON UPDATE CASCADE
);

-- ------------------------------------------------------------
-- Vista resumen para reportes
-- ------------------------------------------------------------
CREATE OR REPLACE VIEW v_facturas_resumen AS
SELECT
    f.id,
    f.uuid,
    f.rfc_emisor,
    f.nombre_emisor,
    f.fecha_emision,
    f.total,
    f.moneda,
    f.status,
    f.sat_status,
    f.retencion_valida,
    f.metodo_pago,
    p.area,
    p.email_aprobador,
    vs.status            AS vobo_status,
    vs.fecha_envio       AS vobo_enviado,
    vs.fecha_respuesta   AS vobo_respondido,
    c.one_facture_status AS of_status,
    (SELECT COUNT(*) FROM anomalias a WHERE a.factura_id = f.id AND a.resuelta = 0) AS anomalias_abiertas
FROM facturas f
LEFT JOIN proveedores p    ON f.proveedor_id = p.id
LEFT JOIN vobo_solicitudes vs ON vs.factura_id = f.id
LEFT JOIN conciliaciones c ON c.factura_id = f.id;
