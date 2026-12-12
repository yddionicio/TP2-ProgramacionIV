import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Publicacion, PublicacionDocument } from './schemas/publicacion.schema';
import { Compartido, CompartidoDocument } from './schemas/compartido.schema';
import { User, UserDocument } from '../users/schemas/user.schema';
import { AUTOR_RESERVA, PublicacionGuardada } from './guardados.service';

// Datos públicos de un usuario (nunca correo, nombre real ni contraseña)
type UsuarioPublico = { _id: Types.ObjectId | null; nombreUsuario: string; imagenPerfil: string | null };

// Un ítem de la pantalla Compartidos: la publicación (misma forma que GET /publicaciones)
// más quién(es) la compartieron con el usuario y cuántos son en total
export type PublicacionCompartida = PublicacionGuardada & {
  compartidoPor: { usuario: UsuarioPublico; fecha: Date }[];
  totalCompartidores: number;
};

// Así salen los ítems de la aggregation: en compartidoPor todavía hay solo ids
type ItemCrudo = Omit<PublicacionCompartida, 'compartidoPor'> & {
  compartidoPor: { usuario: Types.ObjectId; fecha: Date }[];
};

const MAX_COMPARTIDORES = 5; // cuántos remitentes se muestran por publicación
const CAMPOS_PUBLICOS = '_id nombreUsuario imagenPerfil';

// Ojo: este servicio usa solo los MODELOS, nunca PublicacionesService ni UsersService.
// Así ningún servicio depende "en círculo" de otro.
@Injectable()
export class CompartidosService {
  constructor(
    @InjectModel(Publicacion.name) private readonly pubModel: Model<PublicacionDocument>,
    @InjectModel(Compartido.name) private readonly compartidoModel: Model<CompartidoDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
  ) {}

  // deId sale del TOKEN (quién comparte); paraId sale del body (a quién se le comparte)
  async compartir(publicacionId: string, deId: string, paraId: string) {
    // 1) No tiene sentido compartirse algo a uno mismo
    if (deId === paraId) {
      throw new BadRequestException('No podés compartirte una publicación a vos mismo/a'); // 400
    }

    // 2) La publicación tiene que existir y estar activa (no dada de baja)
    const existePub = await this.pubModel.exists({ _id: publicacionId, activa: true });
    if (!existePub) throw new NotFoundException('La publicación no existe'); // 404

    // 3) El destinatario tiene que existir y estar habilitado.
    //    { $ne: false } también acepta usuarios viejos que no tengan el campo "activo".
    const existeDestinatario = await this.userModel.exists({ _id: paraId, activo: { $ne: false } });
    if (!existeDestinatario) {
      throw new NotFoundException('El usuario no existe o no está disponible'); // 404
    }

    // 4) Insertamos PRIMERO: si el índice único detecta un duplicado, el contador NO se toca
    try {
      await this.compartidoModel.create({
        de: new Types.ObjectId(deId),
        para: new Types.ObjectId(paraId),
        publicacion: new Types.ObjectId(publicacionId),
      });
    } catch (e: any) {
      // 11000 = el índice único detectó un duplicado
      if (e?.code === 11000) {
        throw new ConflictException('Ya compartiste esta publicación con ese usuario'); // 409
      }
      throw e; // cualquier otro error se propaga
    }

    // 5) Recién ahora sumamos 1 al contador
    const pub = await this.pubModel.findByIdAndUpdate(
      publicacionId,
      { $inc: { compartidosCount: 1 } },
      { new: true },
    );
    return { compartida: true, compartidosCount: pub?.compartidosCount ?? 0 };
  }

  // Pantalla "Compartidos": las publicaciones que OTROS le compartieron a este usuario,
  // agrupadas (una tarjeta por publicación aunque te la hayan compartido varias personas).
  async listarRecibidos(usuarioId: string, offset: number, limit: number) {
    const [resultado] = await this.compartidoModel.aggregate<{
      items: ItemCrudo[];
      total: { n: number }[];
    }>([
      // 1) Solo lo compartido CON este usuario. Las aggregations no convierten string → ObjectId.
      { $match: { para: new Types.ObjectId(usuarioId) } },
      // 2) Del más reciente al más viejo. Usa el índice { para: 1, createdAt: -1 }.
      { $sort: { createdAt: -1, _id: -1 } },
      // 3) Una fila por publicación. Como $push recorre los documentos en el orden del $sort
      //    anterior, compartidoPor queda del remitente más reciente al más antiguo.
      {
        $group: {
          _id: '$publicacion',
          ultimaFecha: { $max: '$createdAt' },
          compartidoPor: { $push: { usuario: '$de', fecha: '$createdAt' } },
        },
      },
      // 4) $group NO conserva el orden: volvemos a ordenar (lo último compartido primero)
      { $sort: { ultimaFecha: -1, _id: -1 } },
      // 5) Traemos la publicación y descartamos las dadas de baja ANTES de paginar
      {
        $lookup: {
          from: this.pubModel.collection.name,
          localField: '_id',
          foreignField: '_id',
          as: 'pub',
        },
      },
      { $unwind: '$pub' },
      { $match: { 'pub.activa': true } },
      // 6) Cuántos la compartieron en total, y solo los 5 más recientes para mostrar.
      //    En $addFields las dos expresiones leen el arreglo ORIGINAL (el $size cuenta todos).
      {
        $addFields: {
          totalCompartidores: { $size: '$compartidoPor' },
          compartidoPor: { $slice: ['$compartidoPor', MAX_COMPARTIDORES] },
        },
      },
      // 7) Dos ramas: la página pedida y el total de PUBLICACIONES (no de compartidos)
      {
        $facet: {
          items: [
            { $skip: offset },
            { $limit: limit },
            // Recién ahora el autor de cada publicación: solo de los ítems de esta página
            {
              $lookup: {
                from: this.userModel.collection.name,
                localField: 'pub.autor',
                foreignField: '_id',
                pipeline: [{ $project: { _id: 1, nombreUsuario: 1, imagenPerfil: 1 } }],
                as: 'autorDoc',
              },
            },
            { $unwind: { path: '$autorDoc', preserveNullAndEmptyArrays: true } },
            // El ítem pasa a ser la publicación, con "autor" poblado, más los datos del grupo
            {
              $replaceRoot: {
                newRoot: {
                  $mergeObjects: [
                    '$pub',
                    {
                      autor: { $ifNull: ['$autorDoc', AUTOR_RESERVA] },
                      compartidoPor: '$compartidoPor',
                      totalCompartidores: '$totalCompartidores',
                    },
                  ],
                },
              },
            },
          ],
          total: [{ $count: 'n' }],
        },
      },
    ]);

    const crudos = resultado?.items ?? [];
    const total = resultado?.total[0]?.n ?? 0; // sin resultados, $count devuelve []

    return { items: await this.resolverRemitentes(crudos), total };
  }

  // Cambia cada { usuario: id } por { usuario: { _id, nombreUsuario, imagenPerfil } }.
  // UNA sola consulta para todos los remitentes de la página (sin N+1).
  private async resolverRemitentes(items: ItemCrudo[]): Promise<PublicacionCompartida[]> {
    if (items.length === 0) return []; // nada que resolver: ni consultamos

    // Ids sin repetir (la misma persona puede haberte compartido varias publicaciones)
    const ids = [
      ...new Map(
        items.flatMap((i) => i.compartidoPor.map((c) => [c.usuario.toString(), c.usuario] as const)),
      ).values(),
    ];

    const usuarios = await this.userModel
      .find({ _id: { $in: ids } }) // incluye deshabilitados: te la compartieron igual
      .select(CAMPOS_PUBLICOS)
      .lean();
    const porId = new Map(usuarios.map((u) => [u._id.toString(), u]));

    return items.map((i) => ({
      ...i,
      compartidoPor: i.compartidoPor.map((c) => {
        const u = porId.get(c.usuario.toString());
        return {
          usuario: u
            ? { _id: u._id, nombreUsuario: u.nombreUsuario, imagenPerfil: u.imagenPerfil ?? null }
            : AUTOR_RESERVA, // el remitente ya no existe
          fecha: c.fecha,
        };
      }),
    }));
  }
}
