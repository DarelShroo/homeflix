// Mensajes de error
const MENSAJES_ERROR = {
    // Autenticación
    AUTH: {
        TOKEN_REQUERIDO: 'Token de autenticación requerido',
        TOKEN_INVALIDO: 'Token de autenticación inválido',
        CREDENCIALES_INVALIDAS: 'Credenciales inválidas',
        ACCESO_DENEGADO: 'Acceso denegado',
        NO_AUTORIZADO: 'No autorizado'
    },

    // Archivos
    ARCHIVOS: {
        NO_ENCONTRADO: 'Archivo no encontrado',
        RUTA_INVALIDA: 'Ruta inválida',
        DIRECTORIO_NO_EXISTE: 'El directorio no existe',
        ARCHIVO_YA_EXISTE: 'El archivo ya existe',
        NOMBRE_REQUERIDO: 'Nombre de archivo requerido',
        NO_SUBIDO: 'No se subió ningún archivo',
        ERROR_SUBIDA: 'Error al subir el archivo',
        ERROR_ELIMINAR: 'Error al eliminar el archivo',
        ERROR_RENOMBRAR: 'Error al renombrar el archivo',
        ERROR_MOVER: 'Error al mover el archivo',
        ERROR_LEER: 'Error al leer el archivo',
        TIPO_NO_PERMITIDO: 'Tipo de archivo no permitido',
        ERROR_PROCESAR: 'Error al procesar el archivo'
    },

    // Carpetas
    CARPETAS: {
        NOMBRE_REQUERIDO: 'Nombre de carpeta requerido',
        YA_EXISTE: 'La carpeta ya existe',
        ERROR_CREAR: 'Error al crear la carpeta',
        ERROR_LEER: 'Error al leer el contenido de la carpeta'
    },

    // Subidas
    SUBIDAS: {
        NO_ENCONTRADA: 'Subida no encontrada',
        ERROR_ESTADO: 'Error al obtener el estado de la subida',
        ERROR_COLA: 'Error al añadir a la cola'
    },

    // Sistema
    SISTEMA: {
        ERROR_CONFIG: 'Error al obtener la configuración',
        ERROR_SERVIDOR: 'Error interno del servidor',
        RECURSO_NO_ENCONTRADO: 'Recurso no encontrado'
    },

    // General
    GENERAL: {
        ERROR_SERVIDOR: 'Error del servidor',
        LISTA_INVALIDA: 'Lista inválida',
        DATOS_FALTANTES: 'Datos faltantes',
        SOLICITUD_INVALIDA: 'Solicitud inválida'
    }
};

// Mensajes de éxito
const MENSAJES_EXITO = {
    ARCHIVOS: {
        SUBIDO: 'Archivo subido exitosamente',
        EN_COLA: 'Subida en cola',
        RENOMBRADO: 'Renombrado exitosamente',
        ELIMINADO: (count) => `Eliminados ${count} elementos`,
        MOVIDO: (count) => `Movidos ${count} elementos`
    },

    CARPETAS: {
        CREADA: 'Carpeta creada exitosamente'
    },

    CONVERSION: {
        INICIADA: 'Conversión iniciada en segundo plano',
        COMPLETADA: 'Conversión completada'
    }
};

// Códigos de estado HTTP
const HTTP_STATUS = {
    OK: 200,
    CREATED: 201,
    BAD_REQUEST: 400,
    UNAUTHORIZED: 401,
    FORBIDDEN: 403,
    NOT_FOUND: 404,
    INTERNAL_SERVER_ERROR: 500
};

// Estados de subida
const ESTADOS_SUBIDA = {
    EN_COLA: 'queued',
    PROCESANDO: 'processing',
    COMPLETADO: 'completed',
    FALLIDO: 'failed'
};

// Extensiones de video permitidas
const EXTENSIONES_VIDEO = ['.mp4', '.mkv', '.avi', '.mov', '.webm'];

// Estados de chunk
const ESTADOS_CHUNK = {
    PENDIENTE: 'pending',
    COMPLETADO: 'completed',
    FALLIDO: 'failed'
};

// Configuración
const CONFIG = {
    EXPIRACION_REDIS: 86400, // 24 horas en segundos
    PUERTO_DEFECTO: 3001
};

module.exports = {
    MENSAJES_ERROR,
    MENSAJES_EXITO,
    HTTP_STATUS,
    ESTADOS_SUBIDA,
    EXTENSIONES_VIDEO,
    ESTADOS_CHUNK,
    CONFIG
};
