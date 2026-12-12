export type CategoriaPublicacion = 'idea' | 'proyecto' | 'consejo' | 'solucion';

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
