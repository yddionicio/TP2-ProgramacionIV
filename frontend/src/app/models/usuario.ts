// Lo único que se ve de OTRO usuario al buscarlo (sin correo ni datos personales)
export interface UsuarioBusqueda {
  _id: string;
  nombreUsuario: string;
  imagenPerfil?: string;
}

export interface Usuario {
  _id: string;
  nombre: string;
  apellido: string;
  correo: string;
  nombreUsuario: string;
  fechaNacimiento: string;
  descripcion: string;
  imagenPerfil?: string;
  perfil: 'usuario' | 'administrador';
  activo?: boolean;
  sesionExpiraEn?: number;
}
