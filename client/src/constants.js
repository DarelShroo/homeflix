// Mensajes de notificación
export const MENSAJES = {
    // Subidas
    SUBIDAS: {
        EXITO: (nombre) => `${nombre} subido exitosamente`,
        ERROR: (nombre) => `Error al subir ${nombre}`,
        EN_COLA: (count) => `${count} archivo(s) añadidos a la cola`,
        CANCELADA: 'Subida cancelada',
        INICIO: 'Iniciando subida...'
    },

    // Carpetas
    CARPETAS: {
        CREADA: 'Carpeta creada exitosamente',
        ERROR_CREAR: 'Error al crear la carpeta',
        EXISTE: 'La carpeta ya existe'
    },

    // Archivos
    ARCHIVOS: {
        ELIMINADOS: (count) => `Eliminados ${count} elementos`,
        ERROR_ELIMINAR: 'Error al eliminar elementos',
        RENOMBRADO: 'Renombrado exitosamente',
        ERROR_RENOMBRAR: 'Error al renombrar',
        MOVIDOS: (count) => `Movidos ${count} elementos`,
        ERROR_MOVER: 'Error al mover elementos',
        COPIADO_PORTAPAPELES: 'Enlace copiado al portapapeles'
    },

    // Conversión
    CONVERSION: {
        INICIADA: 'Conversión iniciada en segundo plano',
        ERROR: 'Error al iniciar la conversión'
    },

    // Búsqueda
    BUSQUEDA: {
        ERROR: 'Error en la búsqueda',
        SIN_RESULTADOS: 'No se encontraron resultados'
    },

    // Carga
    CARGA: {
        ERROR: 'Error al cargar los archivos'
    },

    // Login
    AUTH: {
        EXITO_LOGIN: 'Bienvenido de nuevo',
        ERROR_LOGIN: 'Credenciales inválidas',
        ERROR_CONEXION: 'Error de conexión con el servidor',
        ERROR_REGISTRO: 'Error en el registro',
        EXITO_REGISTRO: 'Cuenta creada exitosamente',
        CERRAR_SESION: 'Sesión cerrada'
    }
};

// Estados de subida
export const ESTADOS_SUBIDA = {
    EN_COLA: 'queued',
    SUBIENDO: 'uploading',
    PROCESANDO: 'processing',
    COMPLETADO: 'completed',
    FALLIDO: 'failed'
};

// Textos de UI
export const TEXTOS_UI = {
    // General
    APP_TITULO: 'HomeFlix',
    CERRAR: 'Cerrar',
    CANCELAR: 'Cancelar',
    ACEPTAR: 'Aceptar',
    GUARDAR: 'Guardar',

    // Dashboard
    SUBIDAS_PENDIENTES: 'Cola de Tareas',
    SUBIR: 'Subir',
    ELIMINAR: 'Eliminar',
    RENOMBRAR: 'Renombrar',
    MOVER: 'Mover',
    CONVERTIR: 'Convertir',
    CONVERTIR_SELECCIONADOS: 'Convertir Seleccionados',
    NUEVA_CARPETA: 'Nueva Carpeta',
    BUSCAR_PLACEHOLDER: 'Buscar archivos...',
    RUTA: 'Ruta actual',
    SUBIENDO: 'Subiendo...',
    BUSCANDO: 'Buscando...',
    CARGANDO: 'Cargando contenido...',
    SIN_ARCHIVOS: 'No hay archivos en esta carpeta',
    SUBIDAS_ACTIVAS: 'Tareas Activas',
    SELECCIONAR_TODO: 'Seleccionar todo',
    DESELECCIONAR: 'Deseleccionar',
    IR_A_CARPETA: 'Ir a carpeta',

    // Modal Subida
    ARRASTRAR_ARCHIVOS: 'Arrastra y suelta archivos aquí',
    CLIC_SELECCIONAR: 'o haz clic para seleccionar',
    INFO_SUBIDA: 'Los archivos se procesarán en segundo plano',
    SUELTA_AQUI: 'Suelta los archivos aquí...',
    SUBIENDO_A: 'Subiendo a:',

    // Login / Registro
    LOGIN_TITULO: 'Bienvenido',
    USUARIO: 'Usuario',
    CONTRASENA: 'Contraseña',
    RECORDARME: 'Recordarme',
    INICIAR_SESION: 'Iniciar Sesión',
    CREANDO_CUENTA: 'Creando cuenta...',
    REGISTRARSE: 'Registrarse',
    CREAR_CUENTA: 'Crear una cuenta',
    VOLVER_LOGIN: 'Volver al inicio de sesión',
    LOGOUT: 'Cerrar Sesión',
    REGISTRO_TITULO: 'Crear Cuenta',

    // Diálogos de confirmación
    CONFIRMACION_ELIMINAR: (count) => `¿Estás seguro de que deseas eliminar ${count} elemento(s)?`,
    CONFIRMACION_CONVERTIR: (count) => `¿Convertir ${count} video(s) a MP4?`,
    CONFIRMACION_CONVERSION_INDIVIDUAL: (nombre) => `¿Convertir ${nombre} a MP4?`,
    CONFIRMACION_TORRENT: {
        TITULO: 'Iniciar Descarga',
        MENSAJE: (nombre) => `¿Deseas añadir "${nombre}" a las descargas?`
    },
    PROMPT_NUEVA_CARPETA: 'Nombre de la nueva carpeta:',
    PROMPT_RENOMBRAR: (nombre) => `Nuevo nombre para "${nombre}":`,

    // Video Player
    REPRODUCIENDO: 'Reproduciendo',
    CALIDAD: 'Calidad',
    VELOCIDAD: 'Velocidad',
    MOVER_AQUI: 'Mover Aquí',

    // Descargas
    MODAL_DESCARGA: {
        TITULO: 'Descargar Video',
        DIRECT_URL: 'URL Directa',
        TORRENT: 'Torrent / Magnet',
        LABEL_URL: 'URL del Video',
        LABEL_TORRENT: 'Enlace Magnet / Archivo Torrent',
        DROP_TORRENT: 'Arrastra .torrent aquí o clic',
        PASTE_MAGNET: 'Pega el Enlace Magnet aquí...',
        LOCATION: 'Ubicación de Descarga',
        DEFAULT_LOCATION: 'Predeterminada (Almacenamiento Principal)',
        CHANGE: 'Cambiar',
        STARTING: 'Iniciando...',
        DOWNLOAD: 'Descargar',
        ERROR_URL: 'Por favor ingresa una URL',
        ERROR_TORRENT: 'Por favor ingresa un Magnet Link o selecciona un archivo .torrent',
        SUCCESS: 'Descarga iniciada',
        ERROR_START: 'Error al iniciar descarga'
    },

    PENDING_DOWNLOADS: {
        TITULO: 'Descargas Pendientes',
        NO_ACTIVE: 'No hay descargas activas',
        INITIALIZING: 'Iniciando...',
        PAUSE: 'Pausar',
        RESUME: 'Reanudar',
        CANCEL: 'Cancelar',
        CONFIRM_CANCEL: '¿Estás seguro de que deseas cancelar y eliminar esta descarga?',
        PEERS: 'pares'
    },

    PLAYER: {
        EMITIR: 'Emitir a dispositivo',
        BUSCANDO: 'Buscando dispositivos...',
        NO_DEVICES: 'No se encontraron dispositivos.',
        DISCONNECT: 'Desconectar',
        PLAY: 'Reproducir',
        PAUSE: 'Pausar',
        MUTE: 'Silenciar',
        UNMUTE: 'Activar sonido',
        CLOSE: 'Cerrar',
        CAST_ERROR: 'Error iniciando Google Cast. Asegúrate de usar Chrome.',
        CAST_NOT_INIT: 'Google Cast no esta inicializado.',
        NO_SUPPORT: 'Tu navegador no soporta el elemento de video.'
    },

    DASHBOARD_EXTRAS: {
        SERVER: 'Servidor:',
        LISTO: '✅ Listo',
        SELECCIONAR: '☑️ Seleccionar',
        SELECCIONAR_TODO: 'Seleccionar Todo',
        DESELECCIONAR_TODO: 'Deseleccionar Todo',
        DESCARGAS: '⬇️ Descargas',
        NUEVA_DESCARGA: '+ Descargar'
    },

    FOLDER_PICKER: {
        FILTER: 'Filtrar carpetas...',
        TITULO: 'Seleccionar Carpeta'
    }
};

// Configuración
export const CONFIG = {
    API_BASE: '/homeflix/api',
    INTERVALO_POLLING: 3000,
    DEBOUNCE_BUSQUEDA: 500
};
