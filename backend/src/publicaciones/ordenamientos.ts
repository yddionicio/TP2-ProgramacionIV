// ÚNICA fuente de verdad de los órdenes del tablero (GET /publicaciones?orden=...).
// De acá salen: el sort de Mongo, la validación del DTO y el tipo Orden.
// Para agregar un orden nuevo alcanza con sumarlo acá.
//
// Los últimos campos (createdAt y _id) son DESEMPATES: casi todas las publicaciones tienen
// el mismo contador (0), y sin un desempate su orden podría cambiar entre una consulta y
// otra; al paginar con skip/limit, una publicación aparecería repetida o faltaría.
// _id es único, así que con él el orden queda siempre totalmente definido.
export const ORDENAMIENTOS = {
  fecha: { createdAt: -1, _id: -1 },
  likes: { likesCount: -1, createdAt: -1, _id: -1 },
  guardados: { guardadosCount: -1, createdAt: -1, _id: -1 },
  compartidos: { compartidosCount: -1, createdAt: -1, _id: -1 },
} as const;

// 'fecha' | 'likes' | 'guardados' | 'compartidos', derivado de la constante
export type Orden = keyof typeof ORDENAMIENTOS;
