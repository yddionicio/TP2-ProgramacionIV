export type CategoriaPublicacion = 'idea' | 'proyecto' | 'consejo' | 'solucion';

// Órdenes del tablero. Tiene que coincidir con ORDENAMIENTOS del backend
// (si se manda otro valor, el servidor responde 400).
export type OrdenPublicaciones = 'fecha' | 'likes' | 'guardados' | 'compartidos';

export interface Publicacion {
  _id: string;
  titulo: string;
  mensaje: string;
  categoria?: CategoriaPublicacion;
  imagenUrl?: string;
  autor: { _id: string; nombreUsuario: string; imagenPerfil?: string };
  likesCount: number;
  comentariosCount?: number;
  meGusta: boolean;
  guardada: boolean;
  guardadosCount: number;
  compartidosCount: number;
  createdAt: string;
}

// Lo que responde el servidor al compartir
export interface RespuestaCompartir {
  compartida: boolean;
  compartidosCount: number;
}

// Lo que responde el servidor al guardar o quitar de guardados
export interface EstadoGuardado {
  guardada: boolean;
  guardadosCount: number;
}

export interface PaginaPublicaciones {
  items: Publicacion[];
  total: number;
  offset: number;
  limit: number;
}

// Una persona que te compartió una publicación, y cuándo.
// _id null = el usuario ya no existe ("Usuario eliminado").
export interface Compartidor {
  usuario: { _id: string | null; nombreUsuario: string; imagenPerfil?: string | null };
  fecha: string;
}

// Ítem de la pantalla Compartidos: una publicación normal + quiénes te la compartieron
export interface PublicacionCompartida extends Publicacion {
  compartidoPor: Compartidor[]; // los 5 más recientes, del más nuevo al más viejo
  totalCompartidores: number; // cuántas personas te la compartieron en total
}

export interface PaginaCompartidas {
  items: PublicacionCompartida[];
  total: number;
  offset: number;
  limit: number;
}

export interface RankingItem {
  posicion: number;
  puntos: number;
  publicacion: {
    _id: string;
    titulo: string;
    mensaje: string;
    categoria: CategoriaPublicacion;
    imagenUrl?: string;
    createdAt: string;
    likesCount?: number;
    autor: {
      _id: string;
      nombreUsuario: string;
      imagenPerfil?: string;
    };
  };
}

export interface RankingRespuesta {
  periodo: 'semana' | 'mes' | 'total';
  items: RankingItem[];
}
